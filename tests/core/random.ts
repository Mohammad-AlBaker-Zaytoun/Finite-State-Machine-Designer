import { blankMachine, EPS } from '../../src/core';

export type Random = () => number;

/** The same seed always gives the same numbers, so a failure can be repeated. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const below = (r: Random, n: number): number => Math.floor(r() * n);

export type Move = readonly [from: number, to: number, symbol: string];

/** A random machine, once as the app holds it and once as a bare list of moves. */
export function randomMachine(r: Random, kind: 'dfa' | 'nfa') {
  const count = 1 + below(r, 7);
  const symbols = ['a', 'b', 'c'].slice(0, 1 + below(r, 3));
  const moves: Move[] = [];
  for (let from = 0; from < count; from++) {
    for (const symbol of kind === 'nfa' ? [...symbols, EPS] : symbols) {
      if (kind === 'dfa') {
        if (r() < 0.85) moves.push([from, below(r, count), symbol]);
      } else for (let to = 0; to < count; to++) if (r() < 0.22) moves.push([from, to, symbol]);
    }
  }
  const accepting = new Set(Array.from({ length: count }, (_, i) => i).filter(() => r() < 0.35));
  const start = below(r, count);

  const m = blankMachine();
  for (let i = 0; i < count; i++) {
    m.states.push({ id: `q${i}`, name: `S${i}`, x: below(r, 900), y: below(r, 600), acc: accepting.has(i) });
  }
  const labels = new Map<string, string[]>();
  for (const [from, to, symbol] of moves) {
    const key = `q${from} q${to}`;
    labels.set(key, [...(labels.get(key) ?? []), symbol]);
  }
  for (const [key, read] of labels) {
    const [from = '', to = ''] = key.split(' ');
    m.edges.push({ id: key, from, to, label: read.join(r() < 0.5 ? ', ' : ''), bend: below(r, 200) - 100, ang: r() * 6 - 3 });
  }
  m.start = { id: `q${start}`, ang: r() * 6 - 3 };
  const word = Array.from({ length: below(r, 9) }, () => symbols[below(r, symbols.length)] ?? 'a');
  return { machine: m, moves, accepting, start, word };
}
