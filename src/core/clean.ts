import { clamp, wrapAngle } from './geometry';
import { newId } from './machine';
import { cleanText } from './text';
import { LIMITS, type Edge, type Machine, type Sheet, type State } from './types';

type Fields = Record<string, unknown>;

export const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

export const cleanNumber = (v: unknown, fallback: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, -max, max) : fallback;

export const cleanWord = (v: unknown): string => cleanText(v, LIMITS.word);

const cleanAngle = (v: unknown, fallback: number): number => wrapAngle(cleanNumber(v, fallback, 1e6));

/**
 * Everything from a file, a link or storage passes through here. Gives a machine that keeps every
 * rule of the model, with fresh ids, or null when the value is not a machine at all.
 */
export function cleanMachine(value: unknown): Machine | null {
  if (!isObject(value) || !Array.isArray(value.states) || !Array.isArray(value.edges)) return null;

  const ids = new Map<string, string>();
  const states: State[] = [];
  for (const s of (value.states as unknown[]).slice(0, LIMITS.states)) {
    if (!isObject(s) || typeof s.id !== 'string' || ids.has(s.id)) continue;
    const id = newId();
    ids.set(s.id, id);
    states.push({
      id,
      name: cleanText(s.name, LIMITS.name),
      x: cleanNumber(s.x, 0, LIMITS.reach),
      y: cleanNumber(s.y, 0, LIMITS.reach),
      acc: s.acc === true,
    });
  }

  const known = (v: unknown): string | undefined => (typeof v === 'string' ? ids.get(v) : undefined);
  const pairs = new Map<string, Edge>();
  for (const e of (value.edges as unknown[]).slice(0, LIMITS.edges)) {
    if (!isObject(e)) continue;
    const from = known(e.from);
    const to = known(e.to);
    if (!from || !to || pairs.has(`${from}>${to}`)) continue;
    pairs.set(`${from}>${to}`, {
      id: newId(),
      from,
      to,
      label: cleanText(e.label, LIMITS.label),
      bend: cleanNumber(e.bend, 0, LIMITS.bend),
      ang: cleanAngle(e.ang, -Math.PI / 2),
    });
  }

  const start = isObject(value.start) ? value.start : null;
  const startId = known(start?.id);
  return {
    name: cleanText(value.name, LIMITS.title) || 'Untitled machine',
    note: cleanText(value.note, LIMITS.note),
    states,
    edges: [...pairs.values()],
    start: startId ? { id: startId, ang: cleanAngle(start?.ang, Math.PI) } : null,
    tests: (Array.isArray(value.tests) ? (value.tests as unknown[]) : [])
      .filter((t) => typeof t === 'string')
      .slice(0, LIMITS.tests)
      .map(cleanWord),
  };
}

export function cleanSheet(machine: unknown, word: unknown): Sheet | null {
  const clean = cleanMachine(machine);
  return clean && { machine: clean, word: cleanWord(word) };
}
