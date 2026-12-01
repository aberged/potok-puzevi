// Draws a world on a canvas: the sky, the ground (kept in its own canvas and
// redrawn only where an explosion changed it), the creek, the snails with
// their shells in their team's colors, what flies, and the effects. Nothing
// here changes the world, and drawing may use any math it likes.

import { CHARGE_TICKS, SNAIL_R, WATER_Y, WORLD_H, WORLD_W } from '../sim/config';
import { FP } from '../sim/fixed';
import { cosDeg, ONE, sinDeg } from '../sim/trig';
import { charges } from '../sim/weapons';
import { TELEPORT, type SimEvent, type World } from '../sim/world';
import type { Camera } from './camera';

export const TEAM_COLORS = ['#e5484d', '#3e7bfa', '#30a46c', '#f5a524'];
const TEAM_DARK = ['#9b2226', '#1d4ed8', '#1b6b45', '#a16207'];

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; gravity: number };
type Boom = { x: number; y: number; r: number; age: number };
type Floater = { x: number; y: number; text: string; color: string; age: number };

export type DrawInfo = {
  /** Show the aim of the snail in play. */
  aiming: boolean;
  names: string[];
  now: number;
  /** A teleport target picked but not used yet, in pixels. */
  target: [number, number] | null;
};

/** A little noise for the ground's texture, the same for a pixel every time. */
function grain(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y + 0x9e37, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export class Renderer {
  private ground = document.createElement('canvas');
  private groundCtx: CanvasRenderingContext2D;
  private image: ImageData;
  private cells: Uint8Array | null = null;
  private particles: Particle[] = [];
  private booms: Boom[] = [];
  private floaters: Floater[] = [];
  private shake = 0;

  constructor() {
    this.ground.width = WORLD_W;
    this.ground.height = WORLD_H;
    this.groundCtx = this.ground.getContext('2d')!;
    this.image = this.groundCtx.createImageData(WORLD_W, WORLD_H);
  }

  /** Paints the ground columns from x0 to x1 into the ground canvas. */
  private paintColumns(world: World, x0: number, x1: number) {
    const { w, h, cells } = world.terrain;
    const data = this.image.data;
    const from = Math.max(0, x0);
    const to = Math.min(w - 1, x1);
    for (let x = from; x <= to; x++) {
      let depth = 0;
      for (let y = 0; y < h; y++) {
        const i = (y * w + x) * 4;
        if (cells[y * w + x] !== 1) {
          depth = 0;
          data[i + 3] = 0;
          continue;
        }
        depth++;
        const n = grain(x, y);
        let r: number;
        let g: number;
        let b: number;
        if (depth <= 3) {
          // Grass on every surface that faces the sky.
          r = 92 + n * 18;
          g = 160 + n * 22;
          b = 60 + n * 10;
        } else if (depth <= 7) {
          r = 96 + n * 12;
          g = 112 + n * 10;
          b = 52;
        } else {
          const dark = Math.min(46, depth / 7);
          r = 142 - dark + n * 22;
          g = 98 - dark * 0.8 + n * 14;
          b = 60 - dark * 0.6 + n * 8;
          // Pebbles, here and there.
          if (n > 0.992) {
            r = 168;
            g = 150;
            b = 128;
          }
        }
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
    this.groundCtx.putImageData(this.image, 0, 0, from, 0, to - from + 1, h);
  }

  /** Takes in what happened in the world since the last frame. */
  takeEvents(world: World, events: SimEvent[]) {
    if (world.terrain.cells !== this.cells) {
      this.cells = world.terrain.cells;
      this.paintColumns(world, 0, WORLD_W - 1);
    }
    for (const event of events) {
      if (event.k === 'boom') {
        this.paintColumns(world, event.x - event.r - 1, event.x + event.r + 1);
        this.booms.push({ x: event.x, y: event.y, r: event.r, age: 0 });
        this.shake = Math.min(14, this.shake + event.r / 5);
        for (let i = 0; i < event.r; i++) {
          const a = Math.random() * Math.PI * 2;
          const v = 1 + Math.random() * 4;
          this.particles.push({
            x: event.x,
            y: event.y,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v - 2,
            life: 0,
            max: 40 + Math.random() * 40,
            color: i % 3 ? '#7a5230' : '#5c9e3a',
            size: 1.5 + Math.random() * 2.5,
            gravity: 0.15,
          });
        }
      } else if (event.k === 'hurt') {
        const s = world.snails[event.snail];
        if (s) this.floaters.push({ x: s.x / FP, y: s.y / FP - 24, text: `-${event.dmg}`, color: TEAM_COLORS[s.team], age: 0 });
      } else if (event.k === 'splash') {
        for (let i = 0; i < 24; i++) {
          this.particles.push({
            x: event.x + (Math.random() - 0.5) * 10,
            y: WATER_Y,
            vx: (Math.random() - 0.5) * 3,
            vy: -2 - Math.random() * 4,
            life: 0,
            max: 50,
            color: '#cfe8ff',
            size: 2,
            gravity: 0.18,
          });
        }
      } else if (event.k === 'die') {
        const s = world.snails[event.snail];
        if (s) this.puff(s.x / FP, s.y / FP, '#d9d2c3');
      } else if (event.k === 'teleport') {
        const s = world.snails[event.snail];
        if (s) this.puff(s.x / FP, s.y / FP, '#b794f4');
      }
    }
  }

  private puff(x: number, y: number, color: string) {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      this.particles.push({ x, y, vx: Math.cos(a) * 1.5, vy: Math.sin(a) * 1.5, life: 0, max: 45, color, size: 3, gravity: 0 });
    }
  }

  /** Moves the effects on by one frame. */
  private age(world: World) {
    for (const p of this.particles) {
      p.life++;
      p.vy += p.gravity;
      p.vx += world.turn.wind * 0.004;
      p.x += p.vx;
      p.y += p.vy;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const b of this.booms) b.age++;
    this.booms = this.booms.filter((b) => b.age < 24);
    for (const f of this.floaters) f.age++;
    this.floaters = this.floaters.filter((f) => f.age < 90);
    this.shake *= 0.85;
  }

  draw(ctx: CanvasRenderingContext2D, world: World, camera: Camera, dpr: number, info: DrawInfo) {
    this.age(world);
    const { width, height } = camera;

    // Sky.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#8ec5ff');
    sky.addColorStop(1, '#e6f4ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const shakeX = (Math.random() - 0.5) * this.shake;
    const shakeY = (Math.random() - 0.5) * this.shake;
    camera.apply(ctx, dpr);
    ctx.translate(shakeX / camera.zoom, shakeY / camera.zoom);

    this.drawBackdrop(ctx, info.now, world.turn.wind);
    ctx.drawImage(this.ground, 0, 0);
    this.drawWater(ctx, info.now, true);

    world.snails.forEach((s, index) => {
      if (s.alive) this.drawSnail(ctx, world, index, info);
    });
    for (const p of world.projectiles) this.drawProjectile(ctx, p.kind, p.x / FP, p.y / FP, p.vx, p.vy, p.fuse, info.now);
    if (info.aiming) this.drawAim(ctx, world, info);
    this.drawEffects(ctx);
    this.drawWater(ctx, info.now, false);
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, now: number, wind: number) {
    // Far hills and drifting clouds, behind the ground.
    for (const [base, height, alpha, phase] of [
      [500, 46, 0.16, 0],
      [560, 30, 0.22, 2.1],
    ]) {
      ctx.fillStyle = `rgba(96, 150, 120, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(-600, WATER_Y);
      for (let x = -600; x <= WORLD_W + 600; x += 40) ctx.lineTo(x, base + Math.sin(x / 230 + phase) * height + Math.sin(x / 81 + phase) * height * 0.3);
      ctx.lineTo(WORLD_W + 600, WATER_Y);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    const drift = (now / 1000) * (6 + wind * 2);
    for (let i = 0; i < 7; i++) {
      const span = WORLD_W + 800;
      const x = ((((i * 397 + drift) % span) + span) % span) - 400;
      const y = 80 + ((i * 131) % 160);
      ctx.beginPath();
      ctx.ellipse(x, y, 60, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 40, y - 10, 40, 16, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 35, y + 2, 34, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWater(ctx: CanvasRenderingContext2D, now: number, back: boolean) {
    const t = now / 1000;
    ctx.fillStyle = back ? 'rgba(46, 117, 182, 0.55)' : 'rgba(64, 140, 210, 0.45)';
    ctx.beginPath();
    const top = WATER_Y + (back ? -2 : 3);
    ctx.moveTo(-600, WORLD_H + 300);
    for (let x = -600; x <= WORLD_W + 600; x += 16) ctx.lineTo(x, top + Math.sin(x / 40 + t * (back ? 1.6 : -2.1)) * 3);
    ctx.lineTo(WORLD_W + 600, WORLD_H + 300);
    ctx.fill();
  }

  private drawSnail(ctx: CanvasRenderingContext2D, world: World, index: number, info: DrawInfo) {
    const s = world.snails[index];
    const x = s.x / FP;
    const y = s.y / FP;
    const f = s.facing;
    const active = world.turn.snail === index && !world.turn.inputOver;
    const color = TEAM_COLORS[s.team] ?? '#888';
    const dark = TEAM_DARK[s.team] ?? '#444';

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(f, 1);

    // Body: a soft foot along the ground, the head raised at the front.
    ctx.fillStyle = '#e3cf9f';
    ctx.strokeStyle = '#8a7350';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-9, 6);
    ctx.quadraticCurveTo(-10, 3, -6, 3);
    ctx.lineTo(5, 3);
    ctx.quadraticCurveTo(7, -4, 9, -3);
    ctx.quadraticCurveTo(12, -2, 10, 3);
    ctx.quadraticCurveTo(10, 6, 7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eye stalks.
    const sway = Math.sin(info.now / 300 + index) * 0.6;
    ctx.strokeStyle = '#8a7350';
    ctx.beginPath();
    ctx.moveTo(8, -3);
    ctx.lineTo(9 + sway, -9);
    ctx.moveTo(10, -2);
    ctx.lineTo(12.5 + sway, -7.5);
    ctx.stroke();
    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath();
    ctx.arc(9 + sway, -9.5, 1.3, 0, Math.PI * 2);
    ctx.arc(12.5 + sway, -8, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Shell with a spiral.
    ctx.fillStyle = color;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-2, -1, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 4; a += 0.3) {
      const r = 5.5 - a * 0.42;
      const px = -2 + Math.cos(a) * r;
      const py = -1 + Math.sin(a) * r;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Name and health.
    const name = info.names[s.team] ?? '';
    const label = `${s.hp}`;
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const top = y - SNAIL_R - 16;
    const wLabel = Math.max(ctx.measureText(label).width, 14) + 6;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, x - wLabel / 2, top - 5.5, wLabel, 11, 4);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillText(label, x, top);
    if (name) {
      ctx.font = '8px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(20,20,20,0.75)';
      ctx.fillText(name.slice(0, 14), x, top - 10);
    }

    if (active) {
      const bob = Math.sin(info.now / 180) * 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, top - 17 + bob);
      ctx.lineTo(x - 5, top - 25 + bob);
      ctx.lineTo(x + 5, top - 25 + bob);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawAim(ctx: CanvasRenderingContext2D, world: World, info: DrawInfo) {
    const turn = world.turn;
    const s = world.snails[turn.snail];
    if (!s?.alive || turn.fired) return;
    const x = s.x / FP;
    const y = s.y / FP;

    if (turn.weapon === TELEPORT) {
      if (info.target) {
        const [tx, ty] = info.target;
        ctx.strokeStyle = '#7c3aed';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(tx, ty, SNAIL_R + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      return;
    }
    if (!charges(turn.weapon)) return;

    const dx = (s.facing * cosDeg(s.aim)) / ONE;
    const dy = -sinDeg(s.aim) / ONE;
    const cx = x + dx * 38;
    const cy = y + dy * 38;
    ctx.strokeStyle = 'rgba(200, 30, 30, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx - 2, cy);
    ctx.moveTo(cx + 2, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx, cy - 2);
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx, cy + 7);
    ctx.stroke();

    if (turn.charging) {
      const k = Math.min(1, turn.charge / CHARGE_TICKS);
      for (let i = 0; i < 12; i++) {
        const t = (i + 1) / 12;
        if (t > k) break;
        ctx.fillStyle = `hsl(${50 - t * 50}, 95%, 50%)`;
        ctx.beginPath();
        ctx.arc(x + dx * (10 + t * 26), y + dy * (10 + t * 26), 1.5 + t * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, vx: number, vy: number, fuse: number, now: number) {
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'rocket') {
      ctx.rotate(Math.atan2(vy, vx));
      ctx.fillStyle = '#5b6470';
      roundRect(ctx, -6, -2.5, 11, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.moveTo(5, -2.5);
      ctx.lineTo(9, 0);
      ctx.lineTo(5, 2.5);
      ctx.fill();
      if (Math.random() < 0.8) {
        this.particles.push({ x: x - Math.cos(Math.atan2(vy, vx)) * 7, y: y - Math.sin(Math.atan2(vy, vx)) * 7, vx: 0, vy: -0.2, life: 0, max: 30, color: 'rgba(200,200,200,0.7)', size: 2.5, gravity: 0 });
      }
    } else if (kind === 'grenade') {
      ctx.fillStyle = '#3f6212';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a2e05';
      ctx.fillRect(-1.5, -6, 3, 2.5);
      this.drawFuse(ctx, fuse, now);
    } else {
      ctx.fillStyle = '#c0262d';
      ctx.fillRect(-3, -7, 6, 12);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(-3, -2, 6, 2);
      ctx.strokeStyle = '#444';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.quadraticCurveTo(3, -10, 1, -12);
      ctx.stroke();
      this.drawFuse(ctx, fuse, now);
    }
    ctx.restore();
  }

  private drawFuse(ctx: CanvasRenderingContext2D, fuse: number, now: number) {
    if (Math.floor(now / 120) % 2 === 0) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(1, -12, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    if (fuse > 0) {
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#111';
      ctx.fillText(String(Math.ceil(fuse / 60)), 0, -17);
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D) {
    for (const b of this.booms) {
      const k = b.age / 24;
      ctx.fillStyle = `rgba(255, ${200 - k * 120}, 60, ${0.85 * (1 - k)})`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (0.6 + k * 0.7), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 255, 220, ${0.9 * (1 - k * 2)})`;
      if (k < 0.5) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.5 * (1 - k), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.max(0, 1 - f.age / 90);
      ctx.fillStyle = '#fff';
      ctx.fillText(f.text, f.x + 1, f.y - f.age * 0.4 + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - f.age * 0.4);
    }
    ctx.globalAlpha = 1;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
