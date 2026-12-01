// The game screen around the canvas: the teams and their health, the wind and
// the clock over the canvas, the result at the end, and, during the viewer's
// own turn, the weapons and the buttons for a phone. The canvas itself lives
// in #pz-stage, which src/game/screen.ts fills; lit-html never touches it.

import { html, nothing } from 'lit-html';
import { choose, touch } from '../game/screen';
import { TEAM_COLORS } from '../game/renderer';
import { abandoned } from '../model/lobby';
import { liveSeat, seatOf, type Game } from '../model/table';
import { SNAIL_HP, WIND_MAX } from '../sim/config';
import { DOWN, FIRE, JUMP, LEFT, RIGHT, UP } from '../sim/input';
import { snailsPerTeam, GRENADE, TELEPORT, WEAPONS } from '../sim/world';
import { askResign, openHelp, playAgain, showLobby } from '../store/actions';
import { unsent } from '../store/live';
import { state } from '../store/state';
import { ui } from '../words';
import { button, iconButton, notice, playerName, presenceDot, snailIcon } from './common';
import { icon, type IconName } from './icons';

const WEAPON_WORDS = ['weaponRocket', 'weaponGrenade', 'weaponDynamite', 'weaponTeleport', 'weaponSkip'] as const;
const WEAPON_ICONS: IconName[] = ['fire', 'bolt', 'warning', 'arrowsPointing', 'forward'];

function teams(game: Game) {
  const hud = state.hud?.g === game.g ? state.hud : null;
  const full = snailsPerTeam(game.players.length) * SNAIL_HP;
  const upTeam = hud ? hud.team : (game.turn?.team ?? -1);
  return html`<ul class="pz-teams" id="teams">
    ${game.players.map((_, seat) => {
      const info = game.teams[seat];
      const hp = hud?.hp[seat] ?? info?.hp ?? 0;
      const gone = info?.out || !info?.alive;
      return html`<li class="pz-team ${upTeam === seat && game.phase === 'playing' ? 'pz-team-up' : ''} ${gone ? 'pz-team-gone' : ''}" id="team-${seat}">
        ${snailIcon(seat)}
        <span class="pz-team-name">${playerName(game, seat)}</span>
        ${presenceDot(game.players[seat].id)}
        <span class="pz-team-bar" aria-hidden="true"
          >${gone ? nothing : html`<span style="width:${Math.round((hp / full) * 100)}%;background:${TEAM_COLORS[seat]}"></span>`}</span
        >
        <span class="pz-team-hp">${info?.out ? ui.t('teamLeft') : hp}</span>
      </li>`;
    })}
  </ul>`;
}

function wind(value: number) {
  const bars = Math.ceil((Math.abs(value) / WIND_MAX) * 4);
  const arrow = value < 0 ? '◀' : '▶';
  return html`<span class="pz-wind" id="wind" title=${ui.t('wind')}>
    <span class="pz-muted">${ui.t('wind')}</span>
    ${bars === 0 ? html`<span>—</span>` : html`<span class="pz-wind-arrows">${arrow.repeat(bars)}</span>`}
  </span>`;
}

function overlay(game: Game) {
  const t = ui.t;
  const hud = state.hud?.g === game.g ? state.hud : null;
  if (game.phase === 'over') {
    const result = game.result;
    const mySeat = seatOf(game, state.me?.id ?? null);
    const text = !result || result.winner === null ? t('statusDraw') : result.winner === mySeat ? t('statusYouWon') : t('statusWin', { name: playerName(game, result.winner) });
    return html`<div class="pz-result" id="result">
      <span class="pz-result-icon" aria-hidden="true">${icon('trophy', 'size-6')}</span>
      <strong>${text}</strong>
      ${result?.reason === 'left' ? html`<span class="pz-hint">${t('reasonLeft')}</span>` : nothing}
    </div>`;
  }
  if (!hud) return nothing;
  const mine = hud.team === seatOf(game, state.me?.id ?? null);
  return html`<div class="pz-hud" id="hud">
    <span class="pz-hud-turn" style="--team:${TEAM_COLORS[hud.team] ?? '#888'}">
      ${mine ? t('statusYourTurn') : t('statusTurnOf', { name: playerName(game, hud.team) })}${hud.behind ? html` <span class="pz-muted">· ${t('catchingUp')}</span>` : nothing}
    </span>
    ${wind(hud.wind)}
    <span class="pz-clock ${hud.seconds <= 10 && hud.seconds > 0 ? 'pz-clock-low' : ''}" id="clock">${hud.seconds > 0 ? hud.seconds : '…'}</span>
  </div>`;
}

function hold(bit: number, label: string, id: string, className = '') {
  const down = (event: PointerEvent) => {
    event.preventDefault();
    touch(bit, true);
    try {
      // Keeps the button held when the finger slides off it.
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // Not every pointer can be captured; the button works without it.
    }
  };
  const up = () => touch(bit, false);
  return html`<button
    type="button"
    class="pz-pad ${className}"
    id=${id}
    aria-label=${label}
    @pointerdown=${down}
    @pointerup=${up}
    @pointercancel=${up}
    @lostpointercapture=${up}
    @contextmenu=${(event: Event) => event.preventDefault()}
  >
    ${label}
  </button>`;
}

function controls(game: Game) {
  const t = ui.t;
  const hud = state.hud!;
  const pending = unsent(game.g);
  return html`<section class="pz-controls" id="controls">
    <div class="pz-weapons" role="radiogroup" aria-label=${t('weapons')}>
      ${WEAPONS.map((_, id) => {
        const ammo = hud.ammo[id] ?? 0;
        const empty = ammo === 0;
        return html`<button
          type="button"
          role="radio"
          aria-checked=${hud.weapon === id ? 'true' : 'false'}
          class="pz-weapon ${hud.weapon === id ? 'pz-weapon-on' : ''}"
          id="weapon-${id}"
          ?disabled=${empty || hud.retreat}
          @click=${() => choose({ k: 'weapon', id })}
        >
          ${icon(WEAPON_ICONS[id], 'size-4')}
          <span>${t(WEAPON_WORDS[id])}</span>
          <span class="pz-ammo">${ammo < 0 ? '∞' : ammo}</span>
        </button>`;
      })}
    </div>
    <div class="pz-weapon-row">
      ${hud.weapon === GRENADE
        ? html`<span class="pz-fuse" id="fuse">
            ${iconButton('minusCircle', t('fuseShorter'), () => choose({ k: 'fuse', delta: -1 }), { id: 'fuse-minus' })}
            <span>${t('fuse', { n: hud.fuse })}</span>
            ${iconButton('plusCircle', t('fuseLonger'), () => choose({ k: 'fuse', delta: 1 }), { id: 'fuse-plus' })}
          </span>`
        : nothing}
      ${hud.weapon === TELEPORT ? html`<span class="pz-hint" id="teleport-hint">${hud.teleportTarget ? t('teleportReady') : t('teleportPick')}</span>` : nothing}
      ${hud.retreat ? html`<span class="pz-hint" id="retreat-hint">${t('retreat')}</span>` : nothing}
      ${hud.charge > 0 ? html`<span class="pz-charge" aria-label=${t('power')}><span style="width:${hud.charge}%"></span></span>` : nothing}
      ${pending > 2 ? html`<span class="pz-hint pz-pulse">${t('sending')}</span>` : nothing}
    </div>
    <div class="pz-pads">
      <div class="pz-pad-group">
        ${hold(LEFT, '◀', 'pad-left')} ${hold(RIGHT, '▶', 'pad-right')}
        ${hold(JUMP, t('jump'), 'pad-jump', 'pz-pad-wide')}
      </div>
      <div class="pz-pad-group">
        ${hold(UP, '▲', 'pad-up')} ${hold(DOWN, '▼', 'pad-down')}
        ${hold(FIRE, t('fire'), 'pad-fire', 'pz-pad-fire')}
      </div>
    </div>
    <p class="pz-hint pz-keys">${t('keysHint')}</p>
  </section>`;
}

/** The player of the turn has left the app: the others learn when the turn may be skipped. */
function awayNotice(game: Game) {
  const t = ui.t;
  const turn = game.turn;
  const player = turn ? game.players[turn.team] : undefined;
  if (!state.room || game.phase !== 'playing' || !player || player.id === state.me?.id || player.id in state.present) return nothing;
  const hud = state.hud?.g === game.g ? state.hud : null;
  const seconds = hud?.skipIn ?? null;
  const when = seconds !== null && seconds > 0 ? t('skipIn', { n: seconds }) : t('skipSoon');
  return notice(`${t('awayTurn', { name: playerName(game, turn!.team) })} ${when}`, 'warning', 'away');
}

export function gameView(game: Game) {
  const t = ui.t;
  const me = state.me?.id ?? null;
  const live = liveSeat(game, me) !== null;
  const hud = state.hud?.g === game.g ? state.hud : null;
  const actions = [];
  if (live) actions.push(button(t('resign'), () => askResign(game.g), { kind: 'secondary', icon: 'flag', id: 'resign' }));
  if (game.phase === 'over' && seatOf(game, me) !== null) actions.push(button(t('playAgain'), () => playAgain(game.g), { kind: 'primary', icon: 'plus', id: 'play-again' }));
  if (game.phase === 'over') actions.push(button(t('back'), showLobby, { kind: 'secondary', icon: 'back', id: 'game-back' }));
  actions.push(button(t('howToPlay'), openHelp, { kind: 'text', icon: 'info', id: 'game-help' }));

  return html`<section class="pz-game" id="game">
    ${teams(game)}
    <div class="pz-stage-wrap">
      <div class="pz-stage" id="pz-stage" data-g=${game.g}></div>
      ${overlay(game)}
    </div>
    ${abandoned(game, state.now) ? notice(t('abandonedHint'), 'warning', 'abandoned') : nothing}
    ${awayNotice(game)}
    ${hud?.live ? controls(game) : seatOf(game, me) === null && game.phase === 'playing' ? html`<p class="pz-hint pz-center" id="spectating">${icon('eye', 'size-4')} ${t('spectating')}</p>` : nothing}
    ${import.meta.env.DEV && hud ? html`<p class="pz-hint pz-center" id="dev-hash">dev · turn hash ${hud.hash}</p>` : nothing}
    <div class="pz-actions pz-actions-start" id="game-actions">${actions}</div>
  </section>`;
}

