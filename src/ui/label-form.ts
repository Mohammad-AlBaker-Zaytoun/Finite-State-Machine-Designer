import {
  alphabet, clamp, EPS, findEdge, freeAngle, letters, LIMITS, pretty, R, type Edge, type State,
} from '../core';
import type { Camera } from './camera';
import { button, byId, html } from './dom';
import type { Editor } from './editor';
import type { SheetView } from './sheet';

const EDGE = 8;
const START_ANGLES = [4, -2, 2, -3, 3, 0].map((n) => (n * Math.PI) / 4);

/** Letters worth offering as buttons, so an arrow can be labelled without a keyboard. */
function suggestedLetters(used: readonly string[]): string[] {
  const usual = used.length > 1 ? [] : !used[0] ? ['0', '1', 'a', 'b'] : /\d/.test(used[0]) ? ['0', '1'] : ['a', 'b'];
  return [...[...new Set([...used, ...usual])].sort().slice(0, 8), EPS];
}

/** The small form beside the selected state or arrow. */
export class LabelForm {
  private readonly form = byId('labelForm', HTMLFormElement);

  constructor(
    private readonly editor: Editor,
    private readonly sheet: SheetView,
    private readonly camera: Camera,
    /** How far the lamp hangs over the top of the paper. */
    private readonly lampDepth: () => number,
  ) {
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const id = editor.selection?.id;
      editor.select(null);
      if (id) sheet.focus(id);
    });
    visualViewport?.addEventListener('resize', () => { this.place(); });
    visualViewport?.addEventListener('scroll', () => { this.place(); });
  }

  close(): void {
    if (this.form.hidden) return;
    const active = document.activeElement;
    // Leaving the field first lets its unfinished change be saved.
    if (active instanceof HTMLElement && this.form.contains(active)) active.blur();
    this.form.hidden = true;
  }

  open(focus: boolean): void {
    this.close();
    const { editor } = this;
    const state = editor.selectedState;
    const edge = findEdge(editor.machine, editor.selection?.id);
    if (!state && !edge) return;
    const field = html('input', {
      id: 'labelText', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', enterkeyhint: 'done',
    });
    const row = html('div', { class: 'row' });
    if (state) this.fillForState(state, field, row);
    else if (edge) this.fillForArrow(edge, field, row);
    this.form.replaceChildren(
      html('label', { for: 'labelText' }, state ? 'State name' : 'Letters it reads, such as 0, 1'), field, row,
    );
    this.form.hidden = false;
    this.place();
    if (focus) {
      field.focus({ preventScroll: true });
      field.select();
    }
  }

  private removeButton(id: string): HTMLButtonElement {
    return button('Delete', () => { this.editor.remove(id); }, { class: 'remove' });
  }

  private fillForState(state: State, field: HTMLInputElement, row: HTMLElement): void {
    const { editor } = this;
    field.maxLength = LIMITS.name;
    field.defaultValue = state.name;
    field.addEventListener('input', () => {
      const text = pretty(field.value);
      if (text !== field.value) field.value = text;
      editor.touch();
      state.name = text.trim();
      editor.redraw();
    });
    field.addEventListener('change', () => { editor.commit(); });
    const isStart = (): boolean => editor.machine.start?.id === state.id;
    const start = button('Start', () => {
      editor.setStart(isStart() ? null : state.id, freeAngle(editor.machine, state.id, 'start', START_ANGLES));
      show();
    });
    const accept = button('Accept', () => {
      editor.toggleAccept(state.id);
      show();
    });
    const show = (): void => {
      start.setAttribute('aria-pressed', String(isStart()));
      accept.setAttribute('aria-pressed', String(state.acc));
    };
    show();
    row.append(start, accept, button('Arrow to…', () => {
      editor.startArrow(state.id);
      this.sheet.focus(state.id);
    }), this.removeButton(state.id));
  }

  private fillForArrow(edge: Edge, field: HTMLInputElement, row: HTMLElement): void {
    const { editor } = this;
    const tidy = (list: readonly string[]): string => list.join(', ');
    field.maxLength = LIMITS.label;
    field.defaultValue = tidy(letters(edge.label));
    const toggle = (letter: string): void => {
      const now = letters(edge.label);
      editor.touch();
      edge.label = tidy(now.includes(letter) ? now.filter((l) => l !== letter) : [...now, letter]);
      field.value = edge.label;
      editor.commit();
      show();
    };
    const chips = suggestedLetters(alphabet(editor.machine)).map((letter) => ({
      letter,
      node: button(letter, () => { toggle(letter); }, {
        'aria-label': letter === EPS ? 'epsilon, move without reading' : letter,
      }),
    }));
    const show = (): void => {
      for (const { letter, node } of chips) node.setAttribute('aria-pressed', String(letters(edge.label).includes(letter)));
    };
    field.addEventListener('input', () => {
      editor.touch();
      edge.label = field.value;
      editor.redraw();
      show();
    });
    field.addEventListener('change', () => {
      edge.label = tidy(letters(edge.label));
      field.value = edge.label;
      editor.commit();
    });
    show();
    row.append(...chips.map((chip) => chip.node), this.removeButton(edge.id));
  }

  /** Under the item if it fits, otherwise above or beside it, and never behind the on-screen keyboard. */
  place(): void {
    const { form, camera, editor } = this;
    if (form.hidden || !editor.selection) return;
    const state = editor.selectedState;
    const edge = findEdge(editor.machine, editor.selection.id);
    const [x, y] = state ? [state.x, state.y] : edge ? this.sheet.shapeOf(edge).label : [0, 0];
    const at = camera.toScreen(x, y);
    const gap = (state ? R + 16 : R + 8) * camera.view.k + 4;
    const { offsetWidth: w, offsetHeight: h } = form;
    const width = camera.width;
    const height = this.visibleHeight();
    const highest = Math.max(EDGE, Math.min(this.lampDepth(), height - h - EDGE));
    let left = at.x - w / 2;
    let top = at.y + gap;
    if (top + h > height - EDGE) top = at.y - gap - h;
    if (top < highest) {
      top = clamp(at.y - h / 2, highest, Math.max(highest, height - h - EDGE));
      left = at.x + gap + w < width - EDGE ? at.x + gap : at.x - gap - w;
    }
    form.style.left = `${clamp(left, EDGE, Math.max(EDGE, width - w - EDGE))}px`;
    form.style.top = `${top}px`;
  }

  private visibleHeight(): number {
    const { height } = this.camera;
    if (!visualViewport || visualViewport.scale > 1.01) return height;
    const bottom = visualViewport.offsetTop + visualViewport.height - this.sheet.svg.getBoundingClientRect().top;
    return Math.min(height, Math.max(120, bottom));
  }
}
