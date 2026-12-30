import { findState } from './machine';
import { letters } from './text';
import { R, type Edge, type Machine, type Point, type State } from './types';

export interface Shape {
  points: Point[];
  /** Middle of the label. */
  label: Point;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LOOP_RADIUS = R * 0.8;
/** From the middle of the state to the middle of the loop. */
const LOOP_REACH = R * 1.42;
/** Two opposite arrows are kept at least this far apart. */
const PAIR_GAP = 24;
const START_LENGTH = 72;
/** Half the width of the word "start" next to its arrow. */
const START_LABEL_HALF = 22;
const EIGHTH = Math.PI / 8;

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

export const distance = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);

/** The same direction, between minus and plus half a turn. */
export const wrapAngle = (angle: number): number =>
  Math.abs(angle) <= Math.PI ? angle : Math.atan2(Math.sin(angle), Math.cos(angle));

/** Turns lightly toward the nearest eighth of a half circle, so loops and start arrows line up. */
export function snapAngle(angle: number): number {
  const near = Math.round(angle / EIGHTH) * EIGHTH;
  return Math.abs(angle - near) < 0.1 ? near : angle;
}

/* ---------- the hand-drawn line ---------- */

/** The same id always gives the same wobble, so nothing shivers between two drawings. */
export function seedOf(id: string): number {
  let v = 7;
  for (let i = 0; i < id.length; i++) v = (v * 31 + id.charCodeAt(i)) % 9973;
  return v;
}

const wobble = (seed: number, t: number): number =>
  Math.sin(seed + t * 5.1) * 0.6 + Math.sin(seed * 1.7 + t * 11.3) * 0.4;

/** Pushes a line sideways a little, as a hand would. The ends stay where they are. */
export function rough(points: readonly Point[], seed: number, amount: number): Point[] {
  const last = points.length - 1;
  return points.map((p, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    if (!before || !after) return p;
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const length = Math.hypot(dx, dy) || 1;
    const push = wobble(seed, i / last) * amount * Math.sin((Math.PI * i) / last);
    return [p[0] - (dy / length) * push, p[1] + (dx / length) * push];
  });
}

export const toPath = (points: readonly Point[]): string =>
  points.length ? `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}` : '';

/** A circle drawn in one stroke that runs a bit past its own beginning. */
export function wobblyCircle(x: number, y: number, r: number, seed: number, over = 0.28): string {
  const from = -2 + (seed % 3) * 0.4;
  const points: Point[] = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const angle = from + t * (Math.PI * 2 + over);
    const radius = r + wobble(seed, t * 1.3) * 0.9 + t * 1.1 - 0.5;
    points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]);
  }
  return toPath(points);
}

/** The filled head at the end of a line. */
export function arrowTip(points: readonly Point[]): string {
  const end = points.at(-1);
  const before = points[Math.max(0, points.length - 7)];
  if (!end || !before) return '';
  const angle = Math.atan2(end[1] - before[1], end[0] - before[0]);
  const back = (r: number, turn: number): Point => [
    end[0] - Math.cos(angle + turn) * r,
    end[1] - Math.sin(angle + turn) * r,
  ];
  return `${toPath([end, back(13, 0.4), back(9.5, 0), back(13, -0.4)])}Z`;
}

/** The point a share `t` (0 to 1) of the way along a line. */
export function pointAlong(points: readonly Point[], t: number): Point {
  let total = 0;
  const marks = points.map((p, i) => {
    const before = points[i - 1];
    if (before) total += distance(p[0], p[1], before[0], before[1]);
    return total;
  });
  const goal = clamp(t, 0, 1) * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const from = marks[i - 1] ?? 0;
    const to = marks[i] ?? 0;
    if (a && b && to >= goal && to > from) {
      const k = (goal - from) / (to - from);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
  }
  return points.at(-1) ?? [0, 0];
}

/* ---------- arrows ---------- */

/** Width of an arrow's label as drawn. */
export function labelWidth(edge: Edge): number {
  const count = letters(edge.label).length;
  return count ? count * 11 + (count - 1) * 11 : 0;
}

/** The bend that is drawn: an arrow and its way back never lie on top of each other. */
export function drawnBend(m: Machine, edge: Edge): number {
  if (edge.from === edge.to) return 0;
  const back = m.edges.find((e) => e.from === edge.to && e.to === edge.from);
  const gap = back ? edge.bend + back.bend : 0;
  return back && Math.abs(gap) < PAIR_GAP ? edge.bend + (PAIR_GAP - gap) / 2 : edge.bend;
}

/** An arrow as exact mathematics, before the hand-drawn wobble. */
export type Curve =
  | { kind: 'loop'; centre: Point; radius: number; from: number; to: number }
  | { kind: 'bend'; from: Point; control: Point; to: Point };

/** Middle of a chord, its direction across, and its length. */
function chord(a: State, b: State): { mid: Point; across: Point; length: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  return {
    mid: [(a.x + b.x) / 2, (a.y + b.y) / 2],
    across: length ? [dy / length, -dx / length] : [0, -1],
    length,
  };
}

const quadratic = (a: Point, c: Point, b: Point, t: number): Point => {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
    u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
  ];
};

/** The point where a curve from inside a circle to outside it crosses the edge. */
function crossing(inside: number, outside: number, isInside: (t: number) => boolean): number {
  for (let i = 0; i < 30; i++) {
    const mid = (inside + outside) / 2;
    if (isInside(mid)) inside = mid;
    else outside = mid;
  }
  return outside;
}

/** The visible part of an arrow: from the rim of one state to just before the rim of the next. */
export function edgeCurve(m: Machine, edge: Edge): Curve | null {
  const a = findState(m, edge.from);
  const b = findState(m, edge.to);
  if (!a || !b) return null;

  if (a === b) {
    // Half the opening of the loop, from the triangle of the state, the loop and their crossing.
    const rim = R + 1.5;
    const half = Math.acos((LOOP_REACH ** 2 + LOOP_RADIUS ** 2 - rim ** 2) / (2 * LOOP_REACH * LOOP_RADIUS));
    return {
      kind: 'loop',
      centre: [a.x + Math.cos(edge.ang) * LOOP_REACH, a.y + Math.sin(edge.ang) * LOOP_REACH],
      radius: LOOP_RADIUS,
      from: edge.ang + Math.PI + half,
      to: edge.ang + Math.PI * 3 - half,
    };
  }

  const { mid, across } = chord(a, b);
  const bend = drawnBend(m, edge);
  const A: Point = [a.x, a.y];
  const B: Point = [b.x, b.y];
  const C: Point = [mid[0] + across[0] * 2 * bend, mid[1] + across[1] * 2 * bend];
  const near = (p: Point, r: number) => (t: number) => {
    const q = quadratic(A, C, B, t);
    return distance(q[0], q[1], p[0], p[1]) < r;
  };
  const t0 = crossing(0, 0.5, near(A, R + 1));
  const t1 = crossing(1, 0.5, near(B, R + 4));
  // States that overlap leave no room for an arrow; draw it from middle to middle.
  if (t1 - t0 < 0.001) return { kind: 'bend', from: A, control: C, to: B };
  // Control point of the part between t0 and t1.
  const blend = (i: 0 | 1): number =>
    (1 - t0) * (1 - t1) * A[i] + (t0 * (1 - t1) + t1 * (1 - t0)) * C[i] + t0 * t1 * B[i];
  return { kind: 'bend', from: quadratic(A, C, B, t0), control: [blend(0), blend(1)], to: quadratic(A, C, B, t1) };
}

function sample(curve: Curve): Point[] {
  const steps = 72;
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = i / steps;
    if (curve.kind === 'bend') return quadratic(curve.from, curve.control, curve.to, t);
    const angle = curve.from + (curve.to - curve.from) * t;
    return [curve.centre[0] + Math.cos(angle) * curve.radius, curve.centre[1] + Math.sin(angle) * curve.radius];
  });
}

function edgeLabel(m: Machine, edge: Edge): Point {
  const a = findState(m, edge.from);
  const b = findState(m, edge.to);
  if (!a || !b) return [0, 0];
  const half = labelWidth(edge) / 2;
  if (a === b) {
    const out = LOOP_REACH + LOOP_RADIUS + 20;
    const x = Math.cos(edge.ang);
    const y = Math.sin(edge.ang);
    return [a.x + x * (out + Math.max(0, half - 6)), a.y + y * out];
  }
  const { mid, across } = chord(a, b);
  const bend = drawnBend(m, edge);
  // Outside the curve; above a straight arrow, or to the left of an upright one.
  const below = across[1] > 0 || (across[1] === 0 && across[0] < 0);
  const side = bend ? Math.sign(bend) : below ? -1 : 1;
  const off = bend + side * (21 + Math.abs(across[0]) * Math.max(0, half - 7));
  return [mid[0] + across[0] * off, mid[1] + across[1] * off];
}

export function edgeShape(m: Machine, edge: Edge): Shape {
  const curve = edgeCurve(m, edge);
  const label = edgeLabel(m, edge);
  if (!curve) return { points: [], label };
  return { points: rough(sample(curve), seedOf(edge.id), curve.kind === 'loop' ? 1.1 : 1.3), label };
}

/** The start arrow, from its tail to the state. */
export function startShape(m: Machine): Shape | null {
  const state = findState(m, m.start?.id);
  if (!m.start || !state) return null;
  const x = Math.cos(m.start.ang);
  const y = Math.sin(m.start.ang);
  const line = Array.from({ length: 21 }, (_, i): Point => {
    const r = R + START_LENGTH - ((START_LENGTH - 4) * i) / 20;
    return [state.x + x * r, state.y + y * r];
  });
  const tail = line[0] ?? [state.x, state.y];
  return { points: rough(line, seedOf(state.id), 1.4), label: [tail[0] + x * 24, tail[1] + y * 14] };
}

/** The bend that takes the middle of an arrow as close as possible to a point. */
export function bendToward(m: Machine, edge: Edge, x: number, y: number): number {
  const a = findState(m, edge.from);
  const b = findState(m, edge.to);
  if (!a || !b) return edge.bend;
  const { mid, across } = chord(a, b);
  const bend = Math.round(clamp((x - mid[0]) * across[0] + (y - mid[1]) * across[1], -500, 500));
  return Math.abs(bend) < 9 ? 0 : bend;
}

/* ---------- names ---------- */

const isWide = (char: string): boolean => /[\p{Extended_Pictographic}\p{sc=Han}\p{sc=Hangul}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(char);

/** Makes a name fit in its circle: smaller letters first, then a shorter name. */
export function fitName(name: string, acc: boolean): { text: string; size: number } {
  const LARGEST = 22;
  const SMALLEST = 9.5;
  const CHAR = 0.54;
  const chars = Array.from(name);
  const width = (list: string[]): number => list.reduce((sum, c) => sum + (isWide(c) ? 1 : CHAR), 0);
  const room = 2 * (acc ? R - 9 : R - 5);
  const size = clamp(room / (width(chars) || 1), SMALLEST, LARGEST);
  if (width(chars) * size <= room + 2) return { text: name, size };
  while (chars.length && (width(chars) + CHAR) * size > room) chars.pop();
  return { text: `${chars.join('')}…`, size };
}

/* ---------- the whole drawing ---------- */

/** The box around everything drawn, labels included. Null for an empty sheet. */
export function bounds(m: Machine): Box | null {
  if (!m.states.length) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = ([x, y]: Point, rx: number, ry = rx): void => {
    left = Math.min(left, x - rx);
    top = Math.min(top, y - ry);
    right = Math.max(right, x + rx);
    bottom = Math.max(bottom, y + ry);
  };
  for (const s of m.states) add([s.x, s.y], R + 4);
  for (const e of m.edges) {
    const { points, label } = edgeShape(m, e);
    for (const p of points) add(p, 3);
    add(label, Math.max(14, labelWidth(e) / 2 + 4), 14);
  }
  const start = startShape(m);
  if (start) {
    for (const p of start.points) add(p, 3);
    add(start.label, START_LABEL_HALF, 14);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export interface Hit {
  type: 'state' | 'edge' | 'start';
  /** 'start' for the start arrow. */
  id: string;
}

export interface HitOptions {
  /** Extra room around a state. */
  pad?: number;
  /** How far from a line still counts. */
  reach?: number;
  /** Shapes already worked out for the drawing, to save time. */
  shapeOf?: (edge: Edge) => Shape;
}

function distanceToLine(points: readonly Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, distance(x, y, a[0] + dx * t, a[1] + dy * t));
  }
  return best;
}

/** What is under a point: the topmost state, else the nearest line or label. */
export function hitTest(m: Machine, x: number, y: number, options: HitOptions = {}): Hit | null {
  const { pad = 2.5, reach = 10, shapeOf = (e: Edge) => edgeShape(m, e) } = options;
  const state = m.states.findLast((s) => distance(x, y, s.x, s.y) < R + pad);
  if (state) return { type: 'state', id: state.id };

  let best: Hit | null = null;
  let nearest = reach;
  const offer = (away: number, hit: Hit): void => {
    if (away < nearest) {
      nearest = away;
      best = hit;
    }
  };
  for (const e of m.edges) {
    const { points, label } = shapeOf(e);
    offer(distanceToLine(points, x, y), { type: 'edge', id: e.id });
    // On a label counts as close to the line, but a line right under the pointer wins.
    const onLabel = Math.abs(x - label[0]) < labelWidth(e) / 2 + reach && Math.abs(y - label[1]) < 10 + reach / 2;
    if (onLabel) offer(reach * 0.6, { type: 'edge', id: e.id });
  }
  const start = startShape(m);
  if (start) offer(distanceToLine(start.points, x, y), { type: 'start', id: 'start' });
  return best;
}
