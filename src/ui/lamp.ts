import { clamp } from '../core';
import type { Camera } from './camera';
import { byId } from './dom';
import { isCalm, isCompact, layout } from './screen';

/** Everything the light needs to know, in CSS pixels of the window. */
export interface LampPose {
  /** Middle of the pool of light. */
  x: number;
  y: number;
  radius: number;
  /** Light left in the rest of the room. */
  room: number;
  /** The shade. */
  headX: number;
  headY: number;
}

interface Target {
  x: number;
  y: number;
  radius: number;
}

const ROOM_LIT = 0.74;
const ROOM_DIM = 0.665;
/** From the middle of the shade to a little under its rim, before scaling. */
const SHADE = 30;
const FOLLOW = 6;
const DRIFT = 3.2;
const HEAD = {
  wide: { y: 44, scale: 0.92, edge: [330, 430], offset: 90 },
  upright: { y: 84, scale: 0.56, edge: [70, 70], offset: 0 },
  sideways: { y: 48, scale: 0.42, edge: [140, 140], offset: 0 },
} as const;

/** The green lamp: hangs over the table, leans toward new ink, follows the ring during a run. */
export class Lamp {
  readonly pose: LampPose = { x: 0, y: 0, radius: 600, room: ROOM_LIT, headX: 0, headY: 0 };
  /** Where the sheet is in the window. */
  stage = new DOMRect(0, 0, 1, 1);
  private target: Target | null = null;
  private held = false;
  private leaning: { x: number; y: number } | null = null;
  private settled = false;
  private readonly head = byId('lampHead', SVGGElement);
  private readonly lower = byId('rodLower', SVGPathElement);
  private readonly upper = byId('rodUpper', SVGPathElement);
  private readonly elbow = byId('elbow', SVGCircleElement);

  constructor(private readonly camera: Camera) {}

  /** How much of the paper's top edge the shade hangs over. */
  get depth(): number {
    const { y, scale } = HEAD[layout()];
    return Math.max(0, y + SHADE * scale - this.stage.top);
  }

  /** Follows a paper point while a word runs. */
  follow(x: number, y: number, radius: number): void {
    if (!this.held) this.target = { x, y, radius };
  }

  /** Stays here until released, so the stamp and the last state are both lit. */
  hold(x: number, y: number, radius: number): void {
    this.target = { x, y, radius };
    this.held = true;
  }

  release(): void {
    this.held = false;
  }

  /** The room lights up again. */
  rest(): void {
    this.held = false;
    this.target = null;
  }

  leanTo(x: number, y: number): void {
    this.leaning = { x, y };
  }

  private goal(): LampPose {
    const { stage, camera } = this;
    const kind = HEAD[layout()];
    let pool: Target;
    if (this.target) {
      const p = camera.toScreen(this.target.x, this.target.y);
      pool = { x: stage.left + p.x, y: stage.top + p.y, radius: this.target.radius };
    } else {
      pool = {
        x: stage.left + stage.width * 0.52,
        y: stage.top + stage.height * 0.5,
        radius: Math.max(stage.width * 0.62, stage.height * 0.8),
      };
      if (this.leaning) {
        const p = camera.toScreen(this.leaning.x, this.leaning.y);
        pool.x += (stage.left + p.x - pool.x) * 0.45;
        pool.y += (stage.top + p.y - pool.y) * 0.45;
      }
    }
    const middle = stage.left + stage.width / 2;
    return {
      ...pool,
      room: this.target ? ROOM_DIM : ROOM_LIT,
      headX: clamp(middle + (pool.x - middle) * 0.72 + kind.offset, kind.edge[0], innerWidth - kind.edge[1]),
      headY: kind.y,
    };
  }

  advance(seconds: number): boolean {
    const goal = this.goal();
    const jump = isCalm() || !this.settled;
    const share = jump ? 1 : 1 - Math.exp(-seconds * (this.target ? FOLLOW : DRIFT));
    this.settled = true;
    let left = 0;
    for (const key of ['x', 'y', 'radius', 'headX', 'headY', 'room'] as const) {
      this.pose[key] += (goal[key] - this.pose[key]) * share;
      left = Math.max(left, Math.abs(goal[key] - this.pose[key]) * (key === 'room' ? 300 : 1));
    }
    this.hang();
    return left > 0.4;
  }

  /** Tilts the shade toward the light and joins the rods to it. */
  private hang(): void {
    const { x, y, headX, headY } = this.pose;
    const { scale } = HEAD[layout()];
    const tilt = clamp(Math.atan2(x - headX, y - headY + 160) * -38, -32, 32);
    const turn = (tilt * Math.PI) / 180;
    this.head.setAttribute('transform',
      `translate(${headX.toFixed(1)} ${headY.toFixed(1)}) rotate(${tilt.toFixed(2)}) scale(${scale})`);
    const neck = { x: headX + Math.sin(turn) * 56 * scale, y: headY - Math.cos(turn) * 56 * scale };
    const hook = isCompact() ? { x: innerWidth * 0.5, y: -40 } : { x: innerWidth * 0.62, y: -260 };
    const length = Math.hypot(hook.x - neck.x, hook.y - neck.y) || 1;
    const bend = isCompact() ? 0 : 70;
    const ex = ((neck.x + hook.x) / 2 + ((hook.y - neck.y) / length) * bend).toFixed(1);
    const ey = ((neck.y + hook.y) / 2 - ((hook.x - neck.x) / length) * bend).toFixed(1);
    this.lower.setAttribute('d', `M${neck.x.toFixed(1)} ${neck.y.toFixed(1)}L${ex} ${ey}`);
    this.upper.setAttribute('d', `M${ex} ${ey}L${hook.x} ${hook.y}`);
    this.elbow.setAttribute('cx', ex);
    this.elbow.setAttribute('cy', ey);
  }
}
