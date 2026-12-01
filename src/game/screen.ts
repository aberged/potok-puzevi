// The game on screen. A fixed step of 60 ticks a second moves a world of its
// own, the view, through the game's turns with the very functions the fold
// uses, so it always ends a turn in the world the fold reached:
//
// - The viewer's own turn is played live: every tick takes the buttons held,
//   records them, and moves the view. Every 3 s, and at the shot, the record
//   so far goes out as a piece (store/live.ts); the last piece has `end`.
//   Every tenth of a second the same ticks go to the app's live room too
//   (store/room.ts), never stored, so the others see them at once.
// - Anyone else's turn plays back tick by tick (game/ticklog.ts): from the
//   live room as it comes, a few ticks behind, and from the pieces, which
//   are the record and fill in whatever the room missed. Without the room,
//   the pieces alone, about 3 s behind.
// - Then the view settles, the turn closes with what the fold says (who
//   leaves), and the next turn starts. A view more than two turns behind,
//   or on a turn the game no longer has, jumps to the turn in play.
//
// The DOM around the canvas (HUD, buttons) is lit-html's; this module only
// writes the numbers it shows into `state.hud`.

import { CHARGE_TICKS, FUSE_MAX, FUSE_MIN, RETREAT_TICKS, TICKS_PER_SECOND, TURN_TICKS } from '../sim/config';
import { FP } from '../sim/fixed';
import { append, encode, tickCount, type Token } from '../sim/input';
import { piecesTokens } from '../sim/replay';
import { applyChoice, closeTurn, endInput, playTokens, settleStep, stepTick } from '../sim/turn';
import { hashWorld, teamHp, TELEPORT, type SimEvent, type World } from '../sim/world';
import { seatOf, skipDeadline, worldAt, type Game } from '../model/table';
import { simCache, timeOf } from '../store/data';
import { pendingPieces, queuePiece } from '../store/live';
import { onLive, recentLive, sendLive } from '../store/room';
import { state, update, type Hud } from '../store/state';
import { personName } from '../views/names';
import { Camera } from './camera';
import { Controls, type Choice } from './controls';
import { Renderer } from './renderer';
import { TickLog } from './ticklog';

const STEP_MS = 1000 / TICKS_PER_SECOND;
/** A piece of the viewer's turn goes out every 3 s. */
const PIECE_TICKS = 3 * TICKS_PER_SECOND;
/** And a live message every tenth of a second. */
const LIVE_TICKS = 6;
/** Playback of a turn starts once this many ticks wait, so an uneven stream plays evenly. */
const START_BUFFER = 9;

type Stage = 'input' | 'settle' | 'closing' | 'over';

type Recorder = {
  n: number;
  /** The next piece's number, its tokens so far and their ticks. */
  k: number;
  tokens: Token[];
  ticks: number;
  cutAtShot: boolean;
  ended: boolean;
  /** Ticks of the turn so far, and the live message on its way: from which tick, and its tokens. */
  total: number;
  liveFrom: number;
  liveTokens: Token[];
};

export class GameScreen {
  readonly g: string;
  readonly controls = new Controls();
  private host: HTMLElement;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private renderer = new Renderer();
  private camera = new Camera();
  private abort = new AbortController();
  private frame = 0;
  private lastTime = 0;
  private acc = 0;
  private dpr = 1;

  private view: World | null = null;
  private events: SimEvent[] = [];
  private turnSig = '';
  private stage: Stage = 'input';
  /** Watching: the ticks of the turn known so far, and how many are played. */
  private log = new TickLog();
  private played = 0;
  /** The number of the turn on screen. */
  private turnN = -1;
  /** Live messages of turns the screen has not reached yet, by turn. */
  private backlog = new Map<number, { s: number; d: string }[]>();
  private unlive: () => void;
  private settleTicks = 0;
  private recorder: Recorder | null = null;
  private target: [number, number] | null = null;
  private startHash = '';
  private hudKey = '';

  constructor(g: string, host: HTMLElement) {
    this.g = g;
    this.host = host;
    this.ctx = this.canvas.getContext('2d')!;
    this.canvas.className = 'pz-canvas';
    this.canvas.setAttribute('aria-label', 'game');
    host.append(this.canvas);

    const signal = this.abort.signal;
    this.controls.attach(signal);
    this.attachPointer(signal);
    // A tab going away (switched, closed, reloaded) sends what was played so far.
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'hidden' && this.recorder && !this.recorder.ended) this.cut(false);
      },
      { signal },
    );
    this.unlive = onLive((msg, from) => this.takeLive(msg, from));
    // What the room sent of the turn in play before this screen opened.
    for (const { msg, from } of recentLive(g)) this.takeLive(msg, from);
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(host);
    signal.addEventListener('abort', () => resize.disconnect());
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
  }

  destroy() {
    // What was played of the viewer's turn goes out, so it is not lost.
    if (this.recorder && !this.recorder.ended) this.cut(false);
    this.unlive();
    this.abort.abort();
    cancelAnimationFrame(this.frame);
    this.canvas.remove();
    this.controls.release();
  }

  // --- The loop ---

  private loop = (time: number) => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(250, time - (this.lastTime || time));
    this.lastTime = time;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP_MS && steps < 8) {
      this.tick();
      this.acc -= STEP_MS;
      steps++;
    }
    if (steps === 8) this.acc = 0;
    this.render(dt / 1000);
  };

  private resize() {
    const rect = this.host.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.camera.resize(rect.width, rect.height);
  }

  private tick() {
    const game = state.games[this.g];
    if (!game || !game.startSig || game.phase === 'open' || game.phase === 'cancelled') return;
    if (!this.view || !this.inSync(game)) this.jump(game);
    const view = this.view;
    if (!view) return;

    const mine = this.isMine(game);
    this.controls.active = mine && this.stage === 'input' && !this.recorder?.ended;

    switch (this.stage) {
      case 'input':
        if (view.turn.inputOver) this.toSettle();
        else if (mine) this.liveTick(game, view);
        else this.watchTick(game, view);
        break;
      case 'settle': {
        // Faster when the game is already further on.
        const steps = game.turn && game.turn.sig !== this.turnSig ? 2 : 1;
        for (let i = 0; i < steps && this.stage === 'settle'; i++) {
          if (settleStep(view, this.settleTicks)) this.settleTicks++;
          else this.stage = 'closing';
        }
        break;
      }
      case 'closing':
        this.close(game, view);
        break;
      case 'over':
        break;
    }
  }

  /** The view shows the turn in play, one the game still has close behind it, or the end. */
  private inSync(game: Game): boolean {
    if (this.stage === 'over') return game.phase === 'over' && game.sig === this.turnSig;
    if (game.turn?.sig === this.turnSig) return true;
    const index = game.done.findIndex((turn) => turn.sig === this.turnSig);
    return index >= 0 && index >= game.done.length - 2;
  }

  private jump(game: Game) {
    const sig = game.phase === 'over' ? game.sig : game.turn?.sig;
    if (!sig) return;
    const world = worldAt(game, sig, simCache(this.g));
    if (!world) return;
    this.view = world;
    this.events = [];
    world.events = this.events;
    this.startTurn(sig);
    if (game.phase === 'over') this.stage = 'over';
    const s = world.snails[world.turn.snail] ?? world.snails.find((snail) => snail.alive);
    if (s) this.camera.jumpTo(s.x / FP, s.y / FP);
  }

  private startTurn(sig: string) {
    this.turnSig = sig;
    this.stage = 'input';
    this.log = new TickLog();
    this.played = 0;
    this.settleTicks = 0;
    this.recorder = null;
    this.target = null;
    this.turnN = this.view?.turn.n ?? -1;
    // What the room sent of this turn while the screen was still on an earlier one.
    for (const msg of this.backlog.get(this.turnN) ?? []) this.log.addLive(msg.s, msg.d);
    for (const n of [...this.backlog.keys()]) if (n <= this.turnN) this.backlog.delete(n);
    if (import.meta.env.DEV && this.view) this.startHash = hashWorld(this.view);
  }

  /** A live message from the room: the ticks of the turn in play, from its player only. */
  private takeLive(msg: { g: string; n: number; s: number; d: string }, from: number) {
    if (msg.g !== this.g) return;
    const game = state.games[this.g];
    const turn = game?.turn;
    if (!game || !turn || msg.n !== turn.n || game.players[turn.team]?.id !== from) return;
    if (msg.n === this.turnN) {
      if (this.stage === 'input' && !this.recorder && this.log.addLive(msg.s, msg.d, this.played)) this.replayStored(game);
    } else if (msg.n > this.turnN) {
      const kept = this.backlog.get(msg.n) ?? [];
      if (kept.length < 1_000) kept.push({ s: msg.s, d: msg.d });
      this.backlog.set(msg.n, kept);
    }
  }

  private isMine(game: Game): boolean {
    const me = state.me?.id;
    return game.phase === 'playing' && !!game.turn && game.turn.sig === this.turnSig && game.turn.team === seatOf(game, me);
  }

  private toSettle() {
    if (this.view) endInput(this.view);
    this.stage = 'settle';
    this.settleTicks = 0;
  }

  /** The turn on screen is over in the game too: close it as the fold did, and go on. */
  private close(game: Game, view: World) {
    const done = game.done.find((turn) => turn.sig === this.turnSig);
    if (!done) return;
    closeTurn(view, done.record.out);
    const expected = worldAt(game, done.endSig, simCache(this.g));
    if (expected && hashWorld(expected) !== hashWorld(view)) {
      // Should never happen; if it does, the fold is right.
      console.warn('[puzevi] the view drifted from the game; taking the game’s world', done.n);
      this.view = expected;
      expected.events = this.events;
    }
    this.startTurn(done.endSig);
    if (game.phase === 'over' && game.sig === done.endSig) this.stage = 'over';
  }

  // --- Watching ---

  private watchTick(game: Game, view: World) {
    let pieces: string[];
    let closed: boolean;
    if (game.turn?.sig === this.turnSig) {
      pieces = game.turn.pieces;
      closed = false;
    } else {
      const done = game.done.find((turn) => turn.sig === this.turnSig);
      if (!done) return;
      pieces = done.record.pieces;
      closed = true;
    }
    if (this.log.addPieces(pieces, this.played)) this.replayStored(game);

    const ahead = this.log.ahead(this.played);
    // An uneven stream plays evenly from a few ticks back.
    if (this.played === 0 && !closed && ahead < START_BUFFER) return;
    const steps = ahead > 240 ? 4 : ahead > 60 ? 2 : 1;
    for (let i = 0; i < steps; i++) {
      if (view.turn.inputOver) return;
      if (!this.nextTick(view)) {
        if (closed && this.played >= this.log.storedEnd) this.toSettle();
        return;
      }
    }
  }

  /** Plays the next tick (and the choices before it); false if it is not known yet. */
  private nextTick(view: World): boolean {
    const entry = this.log.get(this.played);
    if (!entry) return false;
    for (const choice of entry.choices) applyChoice(view, choice);
    stepTick(view, entry.mask);
    this.played++;
    return true;
  }

  /**
   * A tick already played turned out otherwise (a piece or a live message
   * after the player reloaded): the turn is played again, at once, from its
   * start, with the ticks as they are known now.
   */
  private replayStored(game: Game) {
    const world = worldAt(game, this.turnSig, simCache(this.g));
    if (!world) return;
    world.events = this.events;
    this.view = world;
    const target = this.played;
    this.played = 0;
    while (this.played < target && !world.turn.inputOver && this.nextTick(world));
  }

  // --- The viewer's own turn ---

  private beginLive(game: Game) {
    const turn = game.turn!;
    // Pieces already written, or on their way (after a reload, or a trip to the lobby).
    const known = [...turn.pieces];
    for (const piece of pendingPieces(this.g, turn.n).sort((a, b) => a.k - b.k)) if (piece.k === known.length) known.push(piece.d);
    if (known.length > 0 || this.played > 0) {
      const world = worldAt(game, turn.sig, simCache(this.g));
      if (world) {
        world.events = this.events;
        playTokens(world, piecesTokens(known));
        this.view = world;
      }
    }
    const total = tickCount(piecesTokens(known));
    this.recorder = {
      n: turn.n,
      k: known.length,
      tokens: [],
      ticks: 0,
      cutAtShot: this.view?.turn.fired ?? false,
      ended: false,
      total,
      liveFrom: total,
      liveTokens: [],
    };
  }

  private liveTick(game: Game, view: World) {
    if (!this.recorder || this.recorder.n !== game.turn!.n) this.beginLive(game);
    const rec = this.recorder!;
    const world = this.view ?? view;
    if (rec.ended) return;

    for (const choice of this.controls.take()) {
      const token = this.tokenOf(choice, world);
      applyChoice(world, token);
      append(rec.tokens, token);
      append(rec.liveTokens, token);
    }
    const mask = this.controls.mask();
    append(rec.tokens, { k: 'tick', mask, n: 1 });
    append(rec.liveTokens, { k: 'tick', mask, n: 1 });
    stepTick(world, mask);
    rec.ticks++;
    rec.total++;
    if (rec.total - rec.liveFrom >= LIVE_TICKS || world.turn.fired || world.turn.inputOver) this.flushLive();

    if (world.turn.inputOver) {
      // The last piece; when the shot ended the input at once, it carries the shot too.
      this.cut(true);
      rec.ended = true;
      this.controls.release();
      this.toSettle();
    } else if (world.turn.fired && !rec.cutAtShot) {
      // The shot goes out at once, so the others see it soon.
      rec.cutAtShot = true;
      this.cut(false);
    } else if (rec.ticks >= PIECE_TICKS) this.cut(false);
  }

  private tokenOf(choice: Choice, world: World): Exclude<Token, { k: 'tick' }> {
    if (choice.k === 'weapon') return { k: 'weapon', id: choice.id };
    if (choice.k === 'fuse') return { k: 'fuse', s: Math.max(FUSE_MIN, Math.min(FUSE_MAX, world.turn.fuse + choice.delta)) };
    return { k: 'target', x: choice.x, y: choice.y };
  }

  /** Sends the ticks since the last live message to the room. */
  private flushLive() {
    const rec = this.recorder;
    if (!rec || rec.liveTokens.length === 0) return;
    sendLive({ g: this.g, n: rec.n, s: rec.liveFrom, d: encode(rec.liveTokens) });
    rec.liveFrom = rec.total;
    rec.liveTokens = [];
  }

  /** Sends what was recorded since the last piece. */
  private cut(end: boolean) {
    const rec = this.recorder;
    if (!rec || (!end && rec.tokens.length === 0)) return;
    queuePiece({ g: this.g, n: rec.n, k: rec.k, d: encode(rec.tokens), end });
    rec.k++;
    rec.tokens = [];
    rec.ticks = 0;
  }

  // --- Drawing ---

  private render(dt: number) {
    const view = this.view;
    const game = state.games[this.g];
    const ctx = this.ctx;
    if (!view || !game) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#cfe6fb';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      return;
    }

    const now = performance.now();
    const flying = view.projectiles[0];
    const active = view.snails[view.turn.snail];
    const falling = view.snails.find((s) => s.alive && !s.grounded);
    const focus = flying ?? (active?.alive && this.stage === 'input' ? active : (falling ?? active));
    if (focus) this.camera.follow(focus.x / FP, focus.y / FP - 40, now);
    this.camera.update(dt);

    this.renderer.takeEvents(view, this.events);
    this.events.length = 0;
    const names = game.players.map((player) => personName(player.id, player.name));
    this.renderer.draw(ctx, view, this.camera, this.dpr, {
      aiming: this.stage === 'input' && !view.turn.inputOver,
      names,
      now,
      target: this.target,
    });
    this.writeHud(game, view);
  }

  private writeHud(game: Game, view: World) {
    const turn = view.turn;
    const inPlay = this.stage === 'input' && !turn.inputOver;
    const hud: Hud = {
      g: this.g,
      team: turn.team,
      live: this.isMine(game) && inPlay,
      seconds: inPlay ? Math.max(0, Math.ceil((turn.fired ? RETREAT_TICKS - turn.sinceFire : TURN_TICKS - turn.inputTicks) / TICKS_PER_SECOND)) : 0,
      retreat: turn.fired,
      wind: turn.wind,
      weapon: turn.weapon,
      fuse: turn.fuse,
      charge: turn.charging ? Math.round((Math.min(turn.charge, CHARGE_TICKS) / CHARGE_TICKS) * 20) * 5 : 0,
      ammo: [...(view.teams[turn.team]?.ammo ?? [])],
      hp: view.teams.map((_, index) => teamHp(view, index)),
      behind: this.behind(game),
      hash: this.startHash,
      teleportTarget: this.target !== null,
      skipIn: this.skipIn(game),
    };
    const key = JSON.stringify(hud);
    if (key === this.hudKey) return;
    this.hudKey = key;
    update((s) => (s.hud = hud));
  }

  /** Seconds until the turn in play may be skipped; values that came live count from when this tab saw them. */
  private skipIn(game: Game): number | null {
    const turn = game.turn;
    if (!turn) return null;
    const deadline = skipDeadline(game, {
      ...turn,
      startAt: turn.startAt ?? timeOf(turn.startId),
      activity: turn.activity && { ...turn.activity, at: turn.activity.at ?? timeOf(turn.activity.id) },
    });
    return deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  }

  /** The game has finished at least one more turn than the one on screen. */
  private behind(game: Game): boolean {
    const index = game.done.findIndex((turn) => turn.sig === this.turnSig);
    return index >= 0 && index < game.done.length - 1;
  }

  // --- Pointer: drag to look around, pinch or wheel to zoom, tap to pick a teleport target ---

  private attachPointer(signal: AbortSignal) {
    const canvas = this.canvas;
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    const local = (event: PointerEvent | WheelEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    canvas.addEventListener(
      'pointerdown',
      (event) => {
        canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, local(event));
        moved = 0;
        if (pointers.size === 2) pinch = spread(pointers);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        const before = pointers.get(event.pointerId);
        if (!before) return;
        const at = local(event);
        pointers.set(event.pointerId, at);
        const now = performance.now();
        if (pointers.size === 2) {
          const next = spread(pointers);
          if (pinch > 0) {
            const [a, b] = [...pointers.values()];
            this.camera.zoomAt(next / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2, now);
          }
          pinch = next;
          moved = 99;
          return;
        }
        moved += Math.abs(at.x - before.x) + Math.abs(at.y - before.y);
        if (moved > 6) this.camera.pan(at.x - before.x, at.y - before.y, now);
      },
      { signal },
    );
    const end = (event: PointerEvent) => {
      const at = pointers.get(event.pointerId);
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (event.type === 'pointerup' && at && moved <= 6) this.tap(at.x, at.y);
    };
    canvas.addEventListener('pointerup', end, { signal });
    canvas.addEventListener('pointercancel', end, { signal });
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const at = local(event);
        this.camera.zoomAt(Math.exp(-event.deltaY * 0.0015), at.x, at.y, performance.now());
      },
      { signal, passive: false },
    );
  }

  private tap(sx: number, sy: number) {
    const view = this.view;
    if (!view || !this.controls.active || view.turn.weapon !== TELEPORT || view.turn.fired) return;
    const [wx, wy] = this.camera.toWorld(sx, sy);
    const x = Math.round(wx);
    const y = Math.round(wy);
    this.target = [x, y];
    this.controls.choose({ k: 'target', x, y });
  }
}

function spread(pointers: Map<number, { x: number; y: number }>): number {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// --- The one game screen of the app ---

let current: GameScreen | null = null;

/** After every render: a game screen for the stage on the page, or none. */
export function syncGameScreen() {
  const host = document.getElementById('pz-stage');
  const g = host?.dataset.g ?? null;
  if (current && (current.g !== g || !host?.contains(document.querySelector('.pz-canvas')))) {
    current.destroy();
    current = null;
  }
  if (!current && host && g) current = new GameScreen(g, host);
  // For the console and for tests: the screen and its world.
  if (import.meta.env.DEV) (window as unknown as { pzScreen: GameScreen | null }).pzScreen = current;
}

export function touch(bit: number, on: boolean) {
  current?.controls.setTouch(bit, on);
}

export function choose(choice: Choice) {
  current?.controls.choose(choice);
}
