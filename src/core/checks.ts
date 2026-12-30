import { alphabet, arrowsByLetter, hasEpsilon, reachable, stateName } from './machine';
import { letters, list } from './text';
import type { Machine } from './types';

export interface Check {
  kind: 'good' | 'bad' | 'info';
  text: string;
  /** The state or arrow it is about. */
  id?: string;
}

const MOST_LISTED = 8;

const listLetters = (missing: readonly string[]): string =>
  missing.length > MOST_LISTED
    ? `${missing.slice(0, MOST_LISTED).join(', ')} and ${missing.length - MOST_LISTED} more letters`
    : list(missing, 'or');

/** What is wrong or worth knowing, most serious first. */
export function checks(m: Machine): Check[] {
  if (!m.states.length) {
    return [{ kind: 'info', text: 'Nothing drawn yet. Double-click the paper, or pick State and tap.' }];
  }
  const out = problems(m);
  const alpha = alphabet(m);
  const arrows = arrowsByLetter(m);
  const choices: { id: string; letter: string }[] = [];
  const gaps: Check[] = [];

  for (const s of m.states) {
    const missing: string[] = [];
    for (const letter of alpha) {
      const count = arrows.get(s.id)?.get(letter)?.length ?? 0;
      if (count > 1) choices.push({ id: s.id, letter });
      if (count === 0) missing.push(letter);
    }
    if (missing.length) {
      gaps.push({
        kind: 'info',
        text: `${s.name || 'A state'} has no arrow for ${listLetters(missing)}. A word stops there.`,
        id: s.id,
      });
    }
  }

  const choice = choices[0];
  if (choice) {
    out.push({
      kind: 'info',
      text: `Not deterministic: ${stateName(m, choice.id)} has more than one arrow for ${choice.letter}. The ring splits.`,
      id: choice.id,
    });
  } else if (hasEpsilon(m)) {
    out.push({ kind: 'info', text: 'Not deterministic: it has ε arrows. The ring splits.' });
  } else if (gaps.length) {
    out.push(...gaps);
  } else if (alpha.length && !out.length) {
    out.push({ kind: 'good', text: 'Complete: every state has exactly one arrow for each letter.' });
  }
  if (!alpha.length && !out.length) {
    out.push({ kind: 'info', text: 'No letters yet. Pull an arrow between two states.' });
  }
  return out;
}

function problems(m: Machine): Check[] {
  const out: Check[] = [];
  if (!m.start) out.push({ kind: 'bad', text: 'No start state. Select a state and press Start.' });
  if (!m.states.some((s) => s.acc)) {
    out.push({ kind: 'bad', text: 'No accept state, so every word is rejected.' });
  }
  for (const e of m.edges) {
    if (!letters(e.label).length) {
      const text = `The arrow from ${stateName(m, e.from)} to ${stateName(m, e.to)} has no letter.`;
      out.push({ kind: 'bad', text, id: e.id });
    }
  }
  if (m.start) {
    const found = reachable(m);
    for (const s of m.states) {
      if (!found.has(s.id)) {
        out.push({ kind: 'bad', text: `${s.name || 'A state'} cannot be reached from the start.`, id: s.id });
      }
    }
  }
  return out;
}
