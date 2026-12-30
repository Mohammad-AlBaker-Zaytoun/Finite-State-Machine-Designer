import { bounds, clamp, type Machine } from '../core';
import { isCalm, layout } from './screen';

export interface View {
  x: number;
  y: number;
  /** Zoom. */
  k: number;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 3;
const GLIDE_SECONDS = 0.2;

/** Room kept free around the drawing when it is fitted: the lamp above, words below. */
const MARGINS = {
  wide: { top: 62, bottom: 30, side: 46, largest: 1.55 },
  upright: { top: 84, bottom: 30, side: 14, largest: 1.2 },
  sideways: { top: 40, bottom: 12, side: 30, largest: 1.2 },
} as const;

/** Where the paper lies under the window. Paper coordinates times `k`, plus `x` and `y`, give the screen. */
export class Camera {
  view: View = { x: 0, y: 0, k: 1 };
  /** True once the person has panned or zoomed; the page then stops choosing the view. */
  chosen = false;
  /** Paper at the bottom that a hint or a banner covers. */
  private coveredBelow = 0;
  private glide: { from: View; to: View; t: number } | null = null;

  constructor(
    private readonly stage: HTMLElement,
    private readonly moved: () => void,
  ) {}

  get width(): number {
    return this.stage.clientWidth;
  }

  get height(): number {
    return this.stage.clientHeight;
  }

  toPaper(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.view.x) / this.view.k, y: (sy - this.view.y) / this.view.k };
  }

  toScreen(x: number, y: number, view = this.view): { x: number; y: number } {
    return { x: x * view.k + view.x, y: y * view.k + view.y };
  }

  /** The person moves the paper. */
  set(view: View): void {
    this.glide = null;
    this.view = { ...view, k: clamp(view.k, MIN_ZOOM, MAX_ZOOM) };
    this.chosen = true;
    this.moved();
  }

  pan(dx: number, dy: number): void {
    this.set({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
  }

  /** Zooms while the paper under this screen point stays where it is. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const p = this.toPaper(sx, sy);
    const k = clamp(this.view.k * factor, MIN_ZOOM, MAX_ZOOM);
    this.set({ k, x: sx - p.x * k, y: sy - p.y * k });
  }

  fitted(machine: Machine, coveredBelow = this.coveredBelow): View {
    const { top, bottom, side, largest } = MARGINS[layout()];
    const box = bounds(machine);
    const { width, height } = this;
    if (!box) return { k: 1, x: width / 2, y: height / 2 };
    const room = Math.max(40, height - top - bottom - coveredBelow);
    const k = clamp(Math.min((width - 2 * side) / box.w, room / box.h), MIN_ZOOM, largest);
    return { k, x: width / 2 - (box.x + box.w / 2) * k, y: top + room / 2 - (box.y + box.h / 2) * k };
  }

  fit(machine: Machine, coveredBelow = this.coveredBelow): void {
    this.glide = null;
    this.coveredBelow = coveredBelow;
    this.view = this.fitted(machine);
    this.chosen = false;
    this.moved();
  }

  /** Whether the drawing is in sight: all of it, or any of it once the person has chosen the view. */
  shows(machine: Machine): boolean {
    const box = bounds(machine);
    if (!box) return true;
    const a = this.toScreen(box.x, box.y);
    const b = this.toScreen(box.x + box.w, box.y + box.h);
    return this.chosen
      ? b.x > 0 && b.y > 0 && a.x < this.width && a.y < this.height
      : a.x >= 0 && a.y >= 0 && b.x <= this.width && b.y <= this.height;
  }

  glideTo(view: View): void {
    if (isCalm()) {
      this.view = view;
      this.moved();
    } else this.glide = { from: this.view, to: view, t: 0 };
  }

  /** Brings a paper point into sight, moving no more than needed. */
  reveal(x: number, y: number, room = 60): void {
    const p = this.toScreen(x, y);
    const dx = clamp(p.x, room, Math.max(room, this.width - room)) - p.x;
    const dy = clamp(p.y, room, Math.max(room, this.height - room)) - p.y;
    if (dx || dy) this.pan(dx, dy);
  }

  advance(seconds: number): boolean {
    if (!this.glide) return false;
    const { from, to } = this.glide;
    const t = Math.min(1, this.glide.t + seconds / GLIDE_SECONDS);
    this.glide = t < 1 ? { from, to, t } : null;
    const eased = 1 - (1 - t) ** 3;
    const mix = (a: number, b: number): number => a + (b - a) * eased;
    this.view = { x: mix(from.x, to.x), y: mix(from.y, to.y), k: mix(from.k, to.k) };
    this.moved();
    return t < 1;
  }
}
