import { clamp, findEdge, findState, wrapAngle } from '../core';
import type { Camera } from './camera';
import { byId, dropFocus, isTyping } from './dom';
import type { Editor, Tool } from './editor';
import type { Notes } from './notes';
import type { PointerInput } from './pointer';
import type { Runner } from './runner';
import type { SheetView } from './sheet';

const TOOLS: readonly Tool[] = ['move', 'state', 'arrow', 'erase'];
const ARROWS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const EIGHTH_TURN = Math.PI / 8;
const PAN = 60;
const ZOOM = 1.2;

/** Right after drawing, the label has the focus but holds nothing of its own to undo. */
function isUntouchedLabel(): boolean {
  const field = document.activeElement;
  return field instanceof HTMLInputElement && field.id === 'labelText' && field.value === field.defaultValue;
}

interface Parts {
  editor: Editor;
  sheet: SheetView;
  camera: Camera;
  notes: Notes;
  pointer: PointerInput;
  runner: Runner;
  closeMenus: () => boolean;
  fit: () => void;
}

/** Everything the mouse can do on the paper, from the keyboard. */
export class Keyboard {
  private readonly help = byId('helpBox', HTMLDialogElement);

  constructor(private readonly parts: Parts) {
    addEventListener('keydown', (event) => {
      if (!this.help.open && !event.isComposing && this.handle(event)) event.preventDefault();
    });
    parts.sheet.svg.addEventListener('focusin', () => { this.showFocused(); });
  }

  private get focusedId(): string | null {
    return document.activeElement?.closest<SVGElement>('#draw [data-id]')?.dataset.id ?? null;
  }

  /** Brings an item reached with Tab into sight. */
  private showFocused(): void {
    const id = this.focusedId;
    const { editor, camera, sheet } = this.parts;
    if (!id || !sheet.group(id)?.matches(':focus-visible')) return;
    const edge = findEdge(editor.machine, id);
    const state = findState(editor.machine, id === 'start' ? editor.machine.start?.id : id);
    const [x, y] = edge ? sheet.shapeOf(edge).label : [state?.x ?? 0, state?.y ?? 0];
    camera.reveal(x, y);
  }

  /** Returns true when the key was used. */
  private handle(event: KeyboardEvent): boolean {
    const { editor, runner } = this.parts;
    const { key } = event;
    const command = event.ctrlKey || event.metaKey;
    if (key === 'Escape') {
      this.escape();
      return true;
    }
    if (command && !event.altKey && isUntouchedLabel()) return this.undoKeys(event);
    if (isTyping() || event.altKey) return false;
    if (command) return this.undoKeys(event);
    const id = this.focusedId;
    if (id && this.onItem(event, id)) return true;
    if (key === 'Delete' || key === 'Backspace') return this.remove(id ?? editor.selection?.id ?? null);
    const onButton = document.activeElement?.closest('button, summary, a, #notes') ?? null;
    if (!id && !editor.selection) {
      const tool = /^[1-4]$/.test(key) ? TOOLS[Number(key) - 1] : undefined;
      if (tool) {
        editor.setTool(tool);
        document.querySelector<HTMLElement>(`button[data-tool="${tool}"]`)?.focus();
        return true;
      }
      if (this.moveView(key)) return true;
    }
    if (onButton) return false;
    if (key === ' ') {
      runner.play();
      return true;
    }
    return this.typeOnItem(key, id);
  }

  private undoKeys(event: KeyboardEvent): boolean {
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return false;
    if (key === 'y' || event.shiftKey) this.parts.editor.redo();
    else this.parts.editor.undo();
    return true;
  }

  /** Steps back out of whatever is open, one thing at a time. */
  private escape(): void {
    const { editor, notes, pointer, runner, sheet, closeMenus } = this.parts;
    if (closeMenus()) return;
    if (notes.isOpen) notes.toggle(false);
    else if (pointer.dragging) pointer.cancel();
    else if (editor.pending) editor.cancelArrow();
    else if (editor.selection) {
      const { id } = editor.selection;
      editor.select(null);
      sheet.focus(id);
    } else if (runner.active) runner.stop();
    else dropFocus();
  }

  private onItem(event: KeyboardEvent, id: string): boolean {
    const { editor, sheet } = this.parts;
    const isState = findState(editor.machine, id) !== undefined;
    if (event.key === 'Enter') {
      if (editor.pending && isState) editor.link(editor.pending, id);
      else if (editor.tool === 'arrow' && isState) {
        editor.startArrow(id);
        editor.say('Now go to the other state and press Enter.');
        sheet.focus(id);
      } else if (editor.tool === 'erase') this.remove(id);
      else if (id === 'start') editor.say('Arrow keys turn the start arrow. Delete removes it.');
      else editor.select(id, true);
      return true;
    }
    const direction = ARROWS[event.key];
    if (!direction) return false;
    this.nudge(id, direction, event.shiftKey ? 4 : 24);
    return true;
  }

  /** Moves a state, bends an arrow, or turns a loop or the start arrow. */
  private nudge(id: string, [dx, dy]: readonly [number, number], step: number): void {
    const { editor, camera, sheet } = this.parts;
    const { machine } = editor;
    editor.touch();
    const state = findState(machine, id);
    const edge = findEdge(machine, id);
    const turn = (dx || dy) * EIGHTH_TURN;
    if (state) {
      state.x += dx * step;
      state.y += dy * step;
    } else if (edge && edge.from === edge.to) edge.ang = wrapAngle(edge.ang + turn);
    else if (edge) edge.bend = clamp(edge.bend + (dx || -dy) * 12, -500, 500);
    else if (id === 'start' && machine.start) machine.start.ang = wrapAngle(machine.start.ang + turn);
    editor.commit();
    sheet.render();
    if (state) camera.reveal(state.x, state.y);
  }

  private remove(id: string | null): boolean {
    if (!id) return false;
    const { editor, sheet } = this.parts;
    const hadFocus = sheet.group(id) === document.activeElement;
    editor.remove(id);
    sheet.render();
    // Keep the keyboard on the paper instead of dropping it at the top of the page.
    if (hadFocus) {
      const next = sheet.svg.querySelector<SVGElement>('[data-id]') ?? document.querySelector<HTMLElement>('[data-tool="state"]');
      next?.focus({ preventScroll: true });
    }
    return true;
  }

  private moveView(key: string): boolean {
    const { camera, fit } = this.parts;
    if (document.activeElement?.closest('#notes')) return false;
    const direction = ARROWS[key];
    if (direction) camera.pan(-direction[0] * PAN, -direction[1] * PAN);
    else if (key === '+' || key === '=') camera.zoomAt(camera.width / 2, camera.height / 2, ZOOM);
    else if (key === '-') camera.zoomAt(camera.width / 2, camera.height / 2, 1 / ZOOM);
    else if (key === '0') fit();
    else return false;
    return true;
  }

  /** As in the first version: with something selected, just type its label. */
  private typeOnItem(key: string, id: string | null): boolean {
    const { editor } = this.parts;
    const target = editor.selection?.id ?? id;
    if (Array.from(key).length === 1 && target && target !== 'start') editor.select(target, true);
    // The key itself still goes to the field that has just taken the focus.
    return false;
  }
}
