import { decodeLink, hasLink, loadSaved, save, savedText, type Saved, type Sheet } from '../core';
import { byId } from './dom';
import type { Editor } from './editor';
import type { Tape } from './tape';

interface KeeperEvents {
  /** Puts a machine on the table with nothing to undo. */
  show: (sheet: Sheet) => void;
  /** The banner came or went, so there is more or less room on the paper. */
  resized: () => void;
}

/** As exact as a link keeps an angle. */
const halfDegrees = (angle: number): number => ((Math.round((angle * 360) / Math.PI) % 720) + 720) % 720;

const sameDrawing = (a: Sheet, b: Sheet): boolean => {
  const shape = ({ machine: m }: Sheet): string => {
    const at = new Map(m.states.map((s, i) => [s.id, i]));
    return JSON.stringify([
      m.name,
      m.states.map((s) => [s.name, s.x, s.y, s.acc]),
      m.edges.map((e) => [at.get(e.from), at.get(e.to), e.label, e.from === e.to ? halfDegrees(e.ang) : e.bend]),
      m.start && [at.get(m.start.id), halfDegrees(m.start.ang)],
    ]);
  };
  return shape(a) === shape(b);
};

/** Why the machine on the table is not the saved one, and what the banner says about it. */
const CHOICES = {
  link: {
    text: 'This machine came from a link. Your own is still saved. Changes here are not saved until you keep it.',
    back: 'Back to mine',
    kept: 'Kept. Undo brings your earlier machine back.',
  },
  tab: {
    text: 'Another tab has saved a different machine. Changes here are not saved until you keep this one.',
    back: 'Open the other',
    kept: 'Kept. Undo brings the other machine back.',
  },
};

/**
 * Saves in this browser after every change, and guards what is saved: a machine from a share
 * link, or one that another tab has saved over, is not stored until the visitor chooses it.
 */
export class Keeper {
  private readonly banner = byId('shared', HTMLElement);
  private readonly text = byId('choiceText', HTMLElement);
  private readonly backButton = byId('backToMine', HTMLButtonElement);
  /** Set while the visitor has to choose between this machine and the saved one. */
  private choice: keyof typeof CHOICES | null = null;
  /** What this tab last read or wrote. Anything else in its place came from another tab. */
  private seen: string | null = null;
  private warned = false;

  constructor(
    private readonly editor: Editor,
    private readonly tape: Tape,
    private readonly events: KeeperEvents,
  ) {
    byId('keepShared', HTMLButtonElement).addEventListener('click', () => { this.keep(); });
    this.backButton.addEventListener('click', () => { this.goBack(); });
    // Short messages sit above the banner, never on its buttons.
    const toast = byId('toast', HTMLElement);
    new ResizeObserver(() => {
      toast.style.bottom = this.choice ? `${this.bannerHeight + 14}px` : '';
    }).observe(this.banner);
    addEventListener('hashchange', () => {
      if (hasLink(location.hash)) this.openLink();
    });
  }

  /** Room the banner takes at the bottom of the paper. */
  get bannerHeight(): number {
    return this.choice ? this.banner.offsetHeight + 14 : 0;
  }

  /** Shows what the address or this browser holds. Returns false when there is neither. */
  start(): boolean {
    const saved = this.load();
    if (saved) this.events.show(saved);
    if (saved?.notices.length) {
      this.save(); // From now on it is saved the new way, so this is said once.
      this.editor.say(saved.notices.join(' '));
    }
    return hasLink(location.hash) ? this.openLink() || saved !== null : saved !== null;
  }

  private load(): Saved | null {
    const saved = loadSaved();
    this.seen = savedText();
    return saved;
  }

  private openLink(): boolean {
    const shared = decodeLink(location.hash);
    if (!shared) {
      this.clearAddress();
      this.editor.say('That link is damaged or too large, so its machine could not be opened.');
      return false;
    }
    const mine = this.load();
    const ask = mine !== null && mine.machine.states.length > 0 && !sameDrawing(mine, shared);
    this.choose(ask ? 'link' : null);
    this.events.show(shared);
    if (!ask) {
      this.clearAddress();
      this.save();
    }
    return true;
  }

  save(): void {
    if (this.choice) return;
    if (this.otherTabSaved()) {
      this.choose('tab');
      this.events.resized();
      return;
    }
    if (save(this.editor.machine, this.tape.word)) {
      this.seen = savedText();
      return;
    }
    if (this.warned) return;
    this.warned = true;
    this.editor.say('This browser is not letting the page save. Use Save, Machine file, to keep your work.');
  }

  /** Whether saving now would replace a different drawing that this tab has never shown. */
  private otherTabSaved(): boolean {
    const text = savedText();
    if (text === null || text === this.seen) return false;
    const other = this.load();
    return other !== null && other.machine.states.length > 0
      && !sameDrawing(other, { machine: this.editor.machine, word: this.tape.word });
  }

  private keep(): void {
    const { kept: message } = CHOICES[this.choice ?? 'link'];
    const kept: Sheet = { machine: structuredClone(this.editor.machine), word: this.tape.word };
    const mine = this.load();
    this.choose(null);
    this.clearAddress();
    if (mine) {
      this.events.show(mine);
      this.editor.open(kept.machine);
      this.tape.word = kept.word;
    }
    this.save();
    this.events.resized();
    this.editor.say(message);
  }

  private goBack(): void {
    const mine = this.load();
    this.choose(null);
    this.clearAddress();
    if (mine) this.events.show(mine);
  }

  private choose(choice: keyof typeof CHOICES | null): void {
    this.choice = choice;
    this.banner.hidden = !choice;
    if (!choice) return;
    this.text.textContent = CHOICES[choice].text;
    this.backButton.textContent = CHOICES[choice].back;
  }

  private clearAddress(): void {
    history.replaceState(null, '', location.pathname + location.search);
  }
}
