import { byId } from './dom';
import type { Editor, Tool } from './editor';

/** The two drop-down menus. Only one is open at a time, and a press elsewhere closes it. */
export class Menus {
  private readonly menus = [byId('sheetsMenu', HTMLDetailsElement), byId('saveMenu', HTMLDetailsElement)];

  constructor() {
    for (const menu of this.menus) {
      menu.addEventListener('toggle', () => {
        if (menu.open) for (const other of this.menus) if (other !== menu) other.open = false;
      });
      menu.addEventListener('focusout', ({ relatedTarget }) => {
        if (relatedTarget instanceof Node && !menu.contains(relatedTarget)) menu.open = false;
      });
    }
    document.addEventListener('pointerdown', ({ target }) => {
      for (const menu of this.menus) if (!(target instanceof Node && menu.contains(target))) menu.open = false;
    });
  }

  /** Returns true when one was open. */
  readonly close = (): boolean => {
    const open = this.menus.filter((menu) => menu.open);
    for (const menu of open) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
    return open.length > 0;
  };
}

export function bindTools(editor: Editor, addInMiddle: () => void): () => void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('.tools [data-tool]')];
  for (const tool of buttons) {
    tool.addEventListener('click', (event) => {
      const name = tool.dataset.tool as Tool;
      editor.setTool(name);
      // A click without a pointer comes from the keyboard, which cannot tap the paper.
      if (name === 'state' && event.detail === 0 && tool.matches(':focus-visible')) addInMiddle();
    });
  }
  return () => {
    for (const tool of buttons) tool.setAttribute('aria-pressed', String(tool.dataset.tool === editor.tool));
  };
}

export function bindHelp(): void {
  const box = byId('helpBox', HTMLDialogElement);
  byId('help', HTMLButtonElement).addEventListener('click', () => {
    box.showModal();
    box.scrollTop = 0; // The focus goes to Close, at the end, and takes a short screen with it.
  });
  box.addEventListener('click', (event) => {
    if (event.target === box) box.close();
  });
}
