// The view onto the world: a middle point and a zoom. It follows what matters
// (the flying shot, else the snail in play) unless the viewer drags it, and
// then it stays where it was put for a few seconds.

import { WORLD_H, WORLD_W } from '../sim/config';

const FREE_MS = 5_000;

export class Camera {
  x = WORLD_W / 2;
  y = WORLD_H / 2;
  zoom = 1;
  width = 1;
  height = 1;
  private targetX = this.x;
  private targetY = this.y;
  private freeUntil = 0;
  private zoomSet = false;

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    if (!this.zoomSet) this.zoom = this.defaultZoom();
    this.zoom = Math.max(this.minZoom(), Math.min(this.maxZoom(), this.zoom));
  }

  minZoom(): number {
    return Math.min(this.width / WORLD_W, this.height / (WORLD_H * 0.75));
  }

  maxZoom(): number {
    return 2.5 * Math.max(1, this.height / 500);
  }

  defaultZoom(): number {
    return Math.max(this.minZoom(), Math.min(this.maxZoom(), this.height / 420));
  }

  /** Where the camera should go, unless the viewer moved it. */
  follow(x: number, y: number, now: number) {
    if (now < this.freeUntil) return;
    this.targetX = x;
    this.targetY = y;
  }

  jumpTo(x: number, y: number) {
    this.targetX = this.x = x;
    this.targetY = this.y = y;
    this.clamp();
  }

  pan(dx: number, dy: number, now: number) {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.targetX = this.x;
    this.targetY = this.y;
    this.freeUntil = now + FREE_MS;
    this.clamp();
  }

  zoomAt(factor: number, sx: number, sy: number, now: number) {
    const [wx, wy] = this.toWorld(sx, sy);
    this.zoom = Math.max(this.minZoom(), Math.min(this.maxZoom(), this.zoom * factor));
    this.zoomSet = true;
    // Keep the point under the finger where it was.
    this.x = wx - (sx - this.width / 2) / this.zoom;
    this.y = wy - (sy - this.height / 2) / this.zoom;
    this.targetX = this.x;
    this.targetY = this.y;
    this.freeUntil = now + FREE_MS;
    this.clamp();
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 4);
    this.x += (this.targetX - this.x) * k;
    this.y += (this.targetY - this.y) * k;
    this.clamp();
  }

  private clamp() {
    const halfW = this.width / 2 / this.zoom;
    const halfH = this.height / 2 / this.zoom;
    const margin = 60;
    this.x = halfW * 2 >= WORLD_W + margin * 2 ? WORLD_W / 2 : Math.max(halfW - margin, Math.min(WORLD_W + margin - halfW, this.x));
    this.y = Math.max(halfH - 260, Math.min(WORLD_H - halfH, this.y));
  }

  toWorld(sx: number, sy: number): [number, number] {
    return [this.x + (sx - this.width / 2) / this.zoom, this.y + (sy - this.height / 2) / this.zoom];
  }

  apply(ctx: CanvasRenderingContext2D, dpr: number) {
    ctx.setTransform(dpr * this.zoom, 0, 0, dpr * this.zoom, dpr * (this.width / 2 - this.x * this.zoom), dpr * (this.height / 2 - this.y * this.zoom));
  }
}
