import type { Machine } from './types';

/**
 * Past and future sheets as plain values. Each step returns a new history and changes nothing.
 * Sheets are kept as text: small, comparable, and safe from later edits.
 */
export interface Steps {
  readonly past: readonly string[];
  readonly now: string;
  readonly future: readonly string[];
}

const MAX_STEPS = 200;

export const startSteps = (now: string): Steps => ({ past: [], now, future: [] });

export const commitStep = (h: Steps, now: string): Steps =>
  now === h.now ? h : { past: [...h.past, h.now].slice(-MAX_STEPS), now, future: [] };

export function undoStep(h: Steps): Steps {
  const now = h.past.at(-1);
  return now === undefined ? h : { past: h.past.slice(0, -1), now, future: [h.now, ...h.future] };
}

export function redoStep(h: Steps): Steps {
  const [now, ...future] = h.future;
  return now === undefined ? h : { past: [...h.past, h.now], now, future };
}

/** The steps above, holding the current place. */
export class History {
  private steps: Steps;

  constructor(machine: Machine) {
    this.steps = startSteps(JSON.stringify(machine));
  }

  /** Remembers the machine as a new step. False when nothing changed. */
  commit(machine: Machine): boolean {
    const before = this.steps;
    this.steps = commitStep(before, JSON.stringify(machine));
    return this.steps !== before;
  }

  /** Updates the current step without adding one, for changes nobody would want to undo. */
  amend(machine: Machine): void {
    this.steps = { ...this.steps, now: JSON.stringify(machine) };
  }

  /** The machine one step back, or null at the beginning. */
  undo(): Machine | null {
    return this.move(undoStep);
  }

  redo(): Machine | null {
    return this.move(redoStep);
  }

  /** A fresh copy of the last remembered machine, to give up a half finished drag. */
  current(): Machine {
    return JSON.parse(this.steps.now) as Machine;
  }

  reset(machine: Machine): void {
    this.steps = startSteps(JSON.stringify(machine));
  }

  get canUndo(): boolean {
    return this.steps.past.length > 0;
  }

  get canRedo(): boolean {
    return this.steps.future.length > 0;
  }

  private move(step: (h: Steps) => Steps): Machine | null {
    const before = this.steps;
    this.steps = step(before);
    return this.steps === before ? null : this.current();
  }
}
