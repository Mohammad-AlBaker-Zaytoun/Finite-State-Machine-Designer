import type { Frame, Phase, Trace } from '../core';

/** Seconds for one move of the ring at speed 1. */
const WALK = 1.15;
const ENTER = 0.6;
const VANISH = 0.5;
const REST = 0.16;

export interface PlayerEvents {
  /** A new letter is being read, or an old one shown again. */
  frame: () => void;
  /** Playing, pausing or stopping changed. */
  state: () => void;
  finish: () => void;
}

/** Walks through a trace in time. Knows nothing about the page. */
export class Player {
  /** The frame on show: 0 is the start, n is after n letters. */
  index = 0;
  /** The part of the frame being played, or -1 at rest. */
  phase = 0;
  /** How far through that part, 0 to 1. */
  t = 0;
  playing = true;
  done = false;
  private once: boolean;
  private wait = 0;

  constructor(
    readonly trace: Trace,
    readonly word: string,
    private readonly events: PlayerEvents,
    { once = false } = {},
  ) {
    this.once = once;
  }

  get frame(): Frame {
    const frame = this.trace.frames[this.index];
    if (!frame) throw new RangeError('The player left its trace.');
    return frame;
  }

  get currentPhase(): Phase | null {
    return this.frame.phases[this.phase] ?? null;
  }

  /** Running on its own, not just finishing one step. */
  get rolling(): boolean {
    return this.playing && !this.done && !this.once;
  }

  /** The letter under the cursor. */
  get letterIndex(): number {
    if (!this.done) return Math.max(0, this.index - 1);
    return this.trace.stuck >= 0 ? this.trace.stuck : this.trace.letters.length - 1;
  }

  toggle(): void {
    // Pressed during a single step, Play means "go on", not "stop".
    this.playing = !this.rolling;
    this.once = false;
    this.events.state();
  }

  stepForward(): void {
    if (this.done) return;
    if (this.phase >= 0) {
      this.once = true;
      this.endFrame();
    } else {
      this.once = this.nextFrame();
      this.playing = this.once;
    }
    this.events.state();
  }

  stepBack(): void {
    this.done = false;
    this.playing = false;
    this.once = false;
    this.index = Math.max(0, this.index - 1);
    this.phase = -1;
    this.t = 0;
    this.events.frame();
    this.events.state();
  }

  /** Returns true while there is more to play. */
  advance(seconds: number, speed: number): boolean {
    if (!this.playing) return false;
    const phase = this.currentPhase;
    if (!phase) {
      this.wait -= seconds * speed;
      if (this.wait <= 0) this.nextFrame();
      return this.playing;
    }
    const duration = !phase.move.length ? VANISH : phase.move[0] === 'start' ? ENTER : WALK;
    this.t += (seconds * speed) / duration;
    if (this.t >= 1) {
      this.t = 0;
      if (this.phase < this.frame.phases.length - 1) this.phase++;
      else this.endFrame();
    }
    return this.playing;
  }

  private endFrame(): void {
    this.phase = -1;
    this.t = 0;
    if (this.index >= this.trace.frames.length - 1) this.finish();
    else if (this.once) {
      this.playing = false;
      this.once = false;
      this.events.state();
    } else this.wait = REST;
  }

  /** Returns false when there was nothing left to read. */
  private nextFrame(): boolean {
    if (this.index >= this.trace.frames.length - 1) {
      this.finish();
      return false;
    }
    this.index++;
    this.phase = 0;
    this.t = 0;
    this.events.frame();
    return true;
  }

  private finish(): void {
    this.done = true;
    this.playing = false;
    this.phase = -1;
    this.events.finish();
  }
}
