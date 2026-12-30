import { clamp, LIMITS, show, wordLetters } from '../core';
import { byId, html } from './dom';
import type { Player } from './player';

const CELL = 40;

/** The word on the ruler: an ordinary input with one drawn cell for each letter behind it. */
export class Tape {
  readonly input = byId('word', HTMLInputElement);
  private readonly tape = byId('tape', HTMLElement);
  private readonly cells = byId('cells', HTMLElement);
  private readonly cursor = byId('cursor', HTMLElement);
  private player: Player | null = null;

  constructor(changed: () => void) {
    this.input.maxLength = LIMITS.word;
    this.input.addEventListener('input', () => {
      changed();
      this.write();
    });
    this.input.addEventListener('scroll', () => { this.scroll(); });
    new ResizeObserver(() => { this.scroll(); }).observe(this.tape);
  }

  get word(): string {
    return this.input.value;
  }

  set word(word: string) {
    this.input.value = word;
    this.input.scrollLeft = 0;
    this.write();
  }

  private write(): void {
    this.cells.replaceChildren(...wordLetters(this.word).map((letter) => html('span', {}, show(letter))));
    this.scroll();
  }

  /** Greys what has been read, marks the letter that stopped the word, and moves the brass frame. */
  follow(player: Player | null): void {
    this.player = player;
    const read = !player ? 0 : player.done ? player.index : player.index - 1;
    const stuck = player?.done ? player.trace.stuck : -1;
    Array.from(this.cells.children).forEach((cell, i) => {
      cell.className = i === stuck ? 'stuck' : i < read ? 'done' : '';
    });
    if (player) this.keepInView(player.letterIndex * CELL);
    this.scroll();
  }

  private keepInView(x: number): void {
    const width = this.tape.clientWidth;
    const from = this.input.scrollLeft;
    if (x > from + width - CELL * 2 || x < from) this.input.scrollLeft = Math.max(0, x - width / 2);
  }

  private scroll(): void {
    const left = this.input.scrollLeft;
    this.cells.style.transform = `translateX(${-left}px)`;
    this.tape.style.setProperty('--slide', `${-(left % CELL)}px`);
    const last = (this.player?.trace.letters.length ?? 0) - 1;
    this.cursor.hidden = last < 0;
    if (this.player) this.cursor.style.left = `${clamp(this.player.letterIndex, 0, Math.max(0, last)) * CELL - left}px`;
  }
}
