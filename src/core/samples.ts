import { blankMachine } from './machine';
import type { Edge, Machine, State } from './types';

export interface Sample {
  key: string;
  title: string;
  blurb: string;
  word: string;
}

interface Drawing {
  states: State[];
  edges: Edge[];
  tests: string[];
}

const state = (id: string, name: string, x: number, y: number, acc = false): State => ({ id, name, x, y, acc });
const edge = (from: string, to: string, label: string, shape: Partial<Pick<Edge, 'bend' | 'ang'>> = {}): Edge => ({
  id: from + to, from, to, label, bend: 0, ang: -Math.PI / 2, ...shape,
});

const ENTRIES: readonly (Sample & Drawing)[] = [
  {
    key: 'ends',
    title: 'Ends in 01',
    blurb: 'Reads 0s and 1s, says yes when the last two are 01.',
    word: '110101',
    tests: ['01', '110', '0010'],
    states: [state('a', 'S₀', 0, 0), state('b', 'S₁', 240, 0), state('c', 'S₂', 480, 0, true)],
    edges: [
      edge('a', 'a', '1'),
      edge('a', 'b', '0'),
      edge('b', 'b', '0'),
      edge('b', 'c', '1', { bend: 34 }),
      edge('c', 'b', '0', { bend: 34 }),
      edge('c', 'a', '1', { bend: 140 }),
    ],
  },
  {
    key: 'three',
    title: 'Divides by three',
    blurb: 'Reads a binary number, says yes when it divides by 3.',
    word: '10010',
    tests: ['11', '111', '1001'],
    states: [state('a', 'r₀', 0, 0, true), state('b', 'r₁', 240, 0), state('c', 'r₂', 480, 0)],
    edges: [
      edge('a', 'a', '0'),
      edge('a', 'b', '1', { bend: 34 }),
      edge('b', 'a', '1', { bend: 34 }),
      edge('b', 'c', '0', { bend: 34 }),
      edge('c', 'b', '0', { bend: 34 }),
      edge('c', 'c', '1'),
    ],
  },
  {
    key: 'aba',
    title: 'Has aba inside',
    blurb: 'Two arrows share a letter here, so the ring splits and tries both.',
    word: 'abababb',
    tests: ['aba', 'abba', 'aabab'],
    states: [
      state('a', 'q₀', 0, 0),
      state('b', 'q₁', 192, -120),
      state('c', 'q₂', 384, 0),
      state('d', 'q₃', 576, -120, true),
    ],
    edges: [
      edge('a', 'a', 'a, b', { ang: Math.PI / 2 }),
      edge('a', 'b', 'a'),
      edge('b', 'c', 'b'),
      edge('c', 'd', 'a'),
      edge('d', 'd', 'a, b'),
    ],
  },
  {
    key: 'gate',
    title: 'Turnstile',
    blurb: 'c is a coin, p is a push. It should end the day locked.',
    word: 'cpccp',
    tests: ['cp', 'cpc', 'ppp'],
    states: [state('a', 'Locked', 0, 0, true), state('b', 'Open', 312, 0)],
    edges: [
      edge('a', 'a', 'p'),
      edge('a', 'b', 'c', { bend: 52 }),
      edge('b', 'a', 'p', { bend: 52 }),
      edge('b', 'b', 'c'),
    ],
  },
  { key: 'blank', title: 'Blank sheet', blurb: '', word: '', tests: [], states: [], edges: [] },
];

export const SAMPLES: readonly Sample[] = ENTRIES.map(({ key, title, blurb, word }) => ({ key, title, blurb, word }));

/** A fresh copy of a sample; a blank machine for an unknown key. On a tall sheet it is turned to run downward. */
export function sampleMachine(key: string, tall = false): Machine {
  const entry = ENTRIES.find((e) => e.key === key);
  const first = entry?.states[0];
  if (!entry || !first) return blankMachine();
  const m: Machine = {
    name: entry.title,
    note: `Sample. ${entry.blurb}`,
    states: structuredClone(entry.states),
    edges: structuredClone(entry.edges),
    start: { id: first.id, ang: Math.PI },
    tests: [...entry.tests],
  };
  if (tall) {
    const squeeze = m.states.length > 3 ? 0.85 : 0.8;
    for (const s of m.states) [s.x, s.y] = [-s.y, s.x * squeeze];
    for (const e of m.edges) e.ang += Math.PI / 2;
    m.start = { id: first.id, ang: -Math.PI / 2 };
  }
  return m;
}
