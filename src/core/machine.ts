import { letters, list } from './text';
import { EPS, type Edge, type Machine, type State } from './types';

export const blankMachine = (): Machine => ({
  name: 'Untitled machine',
  note: '',
  states: [],
  edges: [],
  start: null,
  tests: [],
});

export const newId = (): string => Math.random().toString(36).slice(2, 11).padEnd(9, '0');

export const findState = (m: Machine, id: string | null | undefined): State | undefined =>
  m.states.find((s) => s.id === id);

export const findEdge = (m: Machine, id: string | null | undefined): Edge | undefined =>
  m.edges.find((e) => e.id === id);

/** What to call a state in a sentence, even when it has no name. */
export function stateName(m: Machine, id: string): string {
  const state = findState(m, id);
  return state && state.name !== '' ? state.name : 'unnamed';
}

export const reads = (edge: Edge, letter: string): boolean => letters(edge.label).includes(letter);

export const hasEpsilon = (m: Machine): boolean => m.edges.some((e) => reads(e, EPS));

/** Every letter on the arrows, sorted, without ε. */
export const alphabet = (m: Machine): string[] =>
  [...new Set(m.edges.flatMap((e) => letters(e.label)))].filter((c) => c !== EPS).sort();

/** The states a word could ever get to. Arrows without a letter lead nowhere. */
export function reachable(m: Machine): Set<string> {
  const found = new Set<string>();
  const waiting = m.start ? [m.start.id] : [];
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (found.has(id)) continue;
    found.add(id);
    for (const e of m.edges) if (e.from === id && letters(e.label).length) waiting.push(e.to);
  }
  return found;
}

/** For each state, the arrows that leave it by each letter. */
export function arrowsByLetter(m: Machine): Map<string, Map<string, Edge[]>> {
  const found = new Map(m.states.map((s) => [s.id, new Map<string, Edge[]>()]));
  for (const e of m.edges) {
    const here = found.get(e.from);
    if (!here) continue;
    for (const letter of letters(e.label)) {
      const same = here.get(letter);
      if (same) same.push(e);
      else here.set(letter, [e]);
    }
  }
  return found;
}

/** Nobody reads a larger table, and drawing one can freeze the page. */
const LARGEST_TABLE = 5000;

export interface TableCell {
  letter: string;
  /** Arrows that read this letter here. None means the word stops, more than one means a choice. */
  edges: Edge[];
  /** Names of the states they lead to. */
  targets: string[];
}

export interface TransitionTable {
  /** The alphabet, with ε last when it is used. */
  columns: string[];
  rows: { state: State; isStart: boolean; cells: TableCell[] }[];
}

/** Null when the machine is too large for a table. */
export function transitionTable(m: Machine): TransitionTable | null {
  const columns = hasEpsilon(m) ? [...alphabet(m), EPS] : alphabet(m);
  if (columns.length * m.states.length > LARGEST_TABLE) return null;
  const arrows = arrowsByLetter(m);
  return {
    columns,
    rows: m.states.map((state) => ({
      state,
      isStart: m.start?.id === state.id,
      cells: columns.map((letter) => {
        const edges = arrows.get(state.id)?.get(letter) ?? [];
        return { letter, edges, targets: edges.map((e) => stateName(m, e.to)) };
      }),
    })),
  };
}

/** The whole drawing in sentences, for people who cannot see it. */
export function describe(m: Machine): string[] {
  if (!m.states.length) return ['The sheet is empty.'];
  const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  const accepting = m.states.filter((s) => s.acc).map((s) => stateName(m, s.id));
  const out = [
    `${count(m.states.length, 'state')} and ${count(m.edges.length, 'arrow')}.`,
    m.start ? `It starts in ${stateName(m, m.start.id)}.` : 'It has no start state.',
    accepting.length ? `It accepts in ${list(accepting, 'or')}.` : 'It has no accept state.',
  ];
  for (const s of m.states) {
    const from = stateName(m, s.id);
    const moves = m.edges
      .filter((e) => e.from === s.id)
      .map((e) => {
        const read = letters(e.label).map((c) => (c === EPS ? 'epsilon' : c));
        return `${list(read, 'or') || 'no letter'} to ${e.to === s.id ? 'itself' : stateName(m, e.to)}`;
      });
    out.push(moves.length ? `From ${from}: ${moves.join('; ')}.` : `No arrows leave ${from}.`);
  }
  return out;
}
