import { clamp, distance, edgeShape } from './geometry';
import { findState, newId } from './machine';
import { usualName } from './text';
import { LIMITS, R, type Edge, type Machine, type State } from './types';

/* These change the machine they are given. Remembering steps is the job of History. */

const QUARTER = Math.PI / 4;
const LOOP_ANGLES = [-2, -1, -3, 2, 1, 3, 0, 4].map((n) => n * QUARTER);
/** Middles of two states are kept at least this far apart. */
export const MIN_GAP = R * 2 + 12;

/** The first free name of S₀, S₁, S₂ and so on. */
export function nextName(m: Machine): string {
  const taken = new Set(m.states.map((s) => s.name));
  for (let i = 0; ; i++) {
    const name = usualName(i);
    if (!taken.has(name)) return name;
  }
}

/** Moves a state off any state it covers, as little as it can. */
export function settle(m: Machine, state: State): void {
  const covered = (x: number, y: number): State | undefined =>
    m.states.find((s) => s !== state && distance(s.x, s.y, x, y) < MIN_GAP);

  const other = covered(state.x, state.y);
  if (!other) return;
  const { x, y } = state;
  const away = Math.atan2(y - other.y, x - other.x);
  // First straight away from the state it covers, then rings that grow until there is room.
  const tries: [number, number][] = [
    [other.x + Math.cos(away) * (MIN_GAP + 2), other.y + Math.sin(away) * (MIN_GAP + 2)],
  ];
  for (let ring = 1; ; ring++) {
    for (let i = 0; i < ring * 8; i++) {
      const angle = away + (i / (ring * 8)) * Math.PI * 2;
      tries.push([x + Math.cos(angle) * ring * 24, y + Math.sin(angle) * ring * 24]);
    }
    const free = tries.map(([a, b]) => [Math.round(a), Math.round(b)] as const).find(([a, b]) => !covered(a, b));
    if (free) {
      [state.x, state.y] = free;
      return;
    }
    tries.length = 0;
  }
}

/** Adds a state; the first one becomes the start. Null when the sheet is full. */
export function addState(m: Machine, x: number, y: number): State | null {
  if (m.states.length >= LIMITS.states) return null;
  const place = (v: number): number => Math.round(clamp(v, -LIMITS.reach, LIMITS.reach));
  const state: State = { id: newId(), name: nextName(m), x: place(x), y: place(y), acc: false };
  m.states.push(state);
  settle(m, state);
  m.start ??= { id: state.id, ang: Math.PI };
  return state;
}

/** Of the offered directions, the one furthest from the arrows already at this state. */
export function freeAngle(
  m: Machine,
  stateId: string,
  /** An arrow id, or 'start', that does not count. */
  skip: string | null,
  options: readonly number[],
): number {
  const state = findState(m, stateId);
  const first = options[0] ?? 0;
  if (!state) return first;
  const used: number[] = [];
  for (const e of m.edges) {
    if (e.id === skip) continue;
    if (e.from === stateId && e.to === stateId) used.push(e.ang);
    else if (e.from === stateId || e.to === stateId) {
      const { points } = edgeShape(m, e);
      const end = e.from === stateId ? points[0] : points.at(-1);
      if (end) used.push(Math.atan2(end[1] - state.y, end[0] - state.x));
    }
  }
  if (m.start?.id === stateId && skip !== 'start') used.push(m.start.ang);

  let best = first;
  let widest = -1;
  for (const angle of options) {
    const room = Math.min(9, ...used.map((u) => Math.abs(Math.atan2(Math.sin(angle - u), Math.cos(angle - u)))));
    if (room > widest + 0.05) {
      widest = room;
      best = angle;
    }
  }
  return best;
}

/** Whether a straight arrow between two states would run through a third. */
function isBlocked(m: Machine, a: State, b: State): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  return m.states.some((s) => {
    if (s === a || s === b) return false;
    const along = ((s.x - a.x) * dx + (s.y - a.y) * dy) / length ** 2;
    const off = Math.abs((s.x - a.x) * dy - (s.y - a.y) * dx) / length;
    return along > 0 && along < 1 && off < R + 14;
  });
}

/**
 * Draws an arrow between two states, or finds the one that is there: two states have at most one
 * arrow each way, which can carry many letters. Null when a state is missing or the sheet is full.
 */
export function link(m: Machine, from: string, to: string, ang?: number): { edge: Edge; existed: boolean } | null {
  const old = m.edges.find((e) => e.from === from && e.to === to);
  if (old) return { edge: old, existed: true };
  const a = findState(m, from);
  const b = findState(m, to);
  if (!a || !b || m.edges.length >= LIMITS.edges) return null;

  const edge: Edge = { id: newId(), from, to, label: '', bend: 0, ang: -Math.PI / 2 };
  if (a === b) edge.ang = ang ?? freeAngle(m, from, null, LOOP_ANGLES);
  else {
    if (isBlocked(m, a, b)) edge.bend = 84;
    const back = m.edges.find((e) => e.from === to && e.to === from);
    if (back) {
      if (Math.abs(back.bend) < 12) back.bend = 32;
      if (!edge.bend) edge.bend = back.bend > 0 ? Math.min(32, back.bend) : 48 - back.bend;
    }
  }
  m.edges.push(edge);
  return { edge, existed: false };
}

/** Removes a state with its arrows, an arrow, or the start arrow ('start'). */
export function removeItem(m: Machine, id: string): void {
  if (id === 'start') {
    m.start = null;
    return;
  }
  m.states = m.states.filter((s) => s.id !== id);
  m.edges = m.edges.filter((e) => e.id !== id && e.from !== id && e.to !== id);
  if (!findState(m, m.start?.id)) m.start = null;
}

