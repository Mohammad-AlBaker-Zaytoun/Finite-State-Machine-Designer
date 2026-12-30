import { byId } from './dom';

const SHORTEST = 4200;
const PER_LETTER = 70;

export class Toast {
  private readonly node = byId('toast', HTMLElement);
  private timer = 0;

  say(text: string): void {
    clearTimeout(this.timer);
    this.node.textContent = text;
    if (!text) return;
    this.timer = window.setTimeout(() => {
      this.node.textContent = '';
    }, Math.max(SHORTEST, text.length * PER_LETTER));
  }
}
