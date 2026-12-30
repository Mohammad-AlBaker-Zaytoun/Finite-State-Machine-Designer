import { findState, reads, stateName } from './machine';
import { list, shorten, show, wordLetters } from './text';
import { EPS, type Machine } from './types';

/** One movement: rings that walk an arrow, rings that wait, rings that fall off. */
export interface Phase {
  /** Arrow ids, or 'start' for the start arrow. */
  move: string[];
  stay: string[];
  drop: string[];
  /** The letter being read; absent for the start arrow. */
  letter?: string;
}

export interface Frame {
  /** The states the machine is in once this frame is over. */
  at: Set<string>;
  phases: Phase[];
}

export interface Trace {
  letters: string[];
  /** The first frame is the start; after that there is one for each letter read. */
  frames: Frame[];
  ok: boolean;
  why: string;
  /** Position of the letter that had no arrow, or -1. */
  stuck: number;
}

/** Follows ε arrows until nothing new turns up, one phase for each round. */
function followEpsilon(m: Machine, from: Iterable<string>): Frame {
  const at = new Set(from);
  const phases: Phase[] = [];
  let edge = new Set(at);
  while (edge.size) {
    const move: string[] = [];
    const next = new Set<string>();
    for (const e of m.edges) {
      if (edge.has(e.from) && !at.has(e.to) && reads(e, EPS)) {
        move.push(e.id);
        next.add(e.to);
      }
    }
    if (move.length) phases.push({ move, stay: [...at], drop: [], letter: EPS });
    for (const id of next) at.add(id);
    edge = next;
  }
  return { at, phases };
}

function readLetter(m: Machine, here: Set<string>, letter: string): Frame {
  // ε on an arrow means "read nothing", so it never matches a typed character.
  const used = letter === EPS ? [] : m.edges.filter((e) => here.has(e.from) && reads(e, letter));
  const left = new Set(used.map((e) => e.from));
  const after = followEpsilon(m, used.map((e) => e.to));
  const step: Phase = {
    move: used.map((e) => e.id),
    stay: [],
    drop: [...here].filter((id) => !left.has(id)),
    letter,
  };
  return { at: after.at, phases: [step, ...after.phases] };
}

/** Runs a word from the start state. Without a start state there is nothing to run: null. */
export function trace(m: Machine, word: string): Trace | null {
  if (!m.start || !findState(m, m.start.id)) return null;
  const input = wordLetters(word);
  const first = followEpsilon(m, [m.start.id]);
  const frames: Frame[] = [
    { at: first.at, phases: [{ move: ['start'], stay: [], drop: [] }, ...first.phases] },
  ];
  let here = first.at;
  for (const letter of input) {
    const before = here;
    const frame = readLetter(m, before, letter);
    frames.push(frame);
    here = frame.at;
    if (!here.size) {
      return { letters: input, frames, ok: false, why: whyStuck(m, before, letter), stuck: frames.length - 2 };
    }
  }
  const accepting = [...here].filter((id) => findState(m, id)?.acc);
  const names = [...(accepting.length ? accepting : here)].map((id) => stateName(m, id));
  const ok = accepting.length > 0;
  const why = ok
    ? `${input.length ? `“${shorten(word)}”` : 'The empty word'} ends in ${list(names)}`
    : `Ends in ${list(names)}, ${notAccepting(names.length)}`;
  return { letters: input, frames, ok, why, stuck: -1 };
}

function whyStuck(m: Machine, before: Set<string>, letter: string): string {
  if (letter === EPS) return '“ε” stands for no letter, so it cannot be read. Leave it out of the word';
  return `No arrow for “${show(letter)}” out of ${list([...before].map((id) => stateName(m, id)), 'or')}`;
}

function notAccepting(count: number): string {
  if (count === 1) return 'not an accept state';
  return count === 2 ? 'neither an accept state' : 'none an accept state';
}
