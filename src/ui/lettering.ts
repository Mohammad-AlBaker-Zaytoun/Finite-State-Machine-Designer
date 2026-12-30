import { svg } from './dom';
import { DRAWN_CHARACTERS } from './drawn-characters';

const drawn = new Set(DRAWN_CHARACTERS);

export interface LetterRun {
  text: string;
  /** True when the drafting alphabet has no drawing for these letters. */
  foreign: boolean;
}

/** Splits text where it leaves or re-enters the drafting alphabet. Joined scripts stay in one piece. */
export function letterRuns(text: string): LetterRun[] {
  const runs: LetterRun[] = [];
  for (const char of text) {
    const foreign = !drawn.has(char);
    const last = runs.at(-1);
    if (last?.foreign === foreign) last.text += char;
    else runs.push({ text: char, foreign });
  }
  return runs;
}

/** Puts text on the drawing; letters outside the alphabet are gone over with the same round pen. */
export function writeLetters(node: SVGTextElement, text: string): void {
  if (node.textContent === text) return;
  node.replaceChildren(
    ...letterRuns(text).map((run) => (run.foreign ? svg('tspan', { class: 'traced' }, run.text) : run.text)),
  );
}
