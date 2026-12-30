import {
  addState, findEdge, findState, History, link, removeItem, type Machine, type State,
} from '../core';
import { Emitter } from './emitter';

export type Tool = 'move' | 'state' | 'arrow' | 'erase';

export interface Selection {
  type: 'state' | 'edge';
  id: string;
}

interface EditorEvents {
  /** The person is about to change the machine by hand. */
  edit: null;
  /** Something on the sheet looks different. */
  draw: null;
  /** A change is finished: worth checking, describing and, unless it was only opened, saving. */
  commit: { save: boolean };
  /** Undo or redo put another version on the table. */
  travel: null;
  /** Another item, or none, is selected. `focus` asks for the caret in its label. */
  select: { focus: boolean };
  /** A state or arrow was added here. */
  added: { x: number; y: number };
  say: string;
}

const PICK_TARGET = 'Now pick the state it goes to. Pick the same one for a loop.';
const FULL = 'This sheet is full.';

/** The machine being drawn, what is selected, the tool in hand, and undo. */
export class Editor extends Emitter<EditorEvents> {
  machine: Machine;
  tool: Tool = 'move';
  selection: Selection | null = null;
  /** The state a new arrow will leave from, while the other end is still open. */
  pending: string | null = null;
  private readonly history: History;

  constructor(machine: Machine) {
    super();
    this.machine = machine;
    this.history = new History(machine);
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get selectedState(): State | undefined {
    return this.selection?.type === 'state' ? findState(this.machine, this.selection.id) : undefined;
  }

  /** Call before every change made by hand. */
  touch(): void {
    this.emit('edit', null);
    this.machine.note = '';
  }

  redraw(): void {
    this.emit('draw', null);
  }

  commit(): void {
    this.history.commit(this.machine);
    this.emit('draw', null);
    this.emit('commit', { save: true });
  }

  /** Keeps a change that undo should not stop at, such as the list of words tried. */
  amend(): void {
    this.history.amend(this.machine);
    this.emit('commit', { save: true });
  }

  /** Drops an unfinished drag. */
  revert(): void {
    this.machine = this.history.current();
    this.redraw();
  }

  undo(): void {
    this.travel(() => this.history.undo());
  }

  redo(): void {
    this.travel(() => this.history.redo());
  }

  private travel(step: () => Machine | null): void {
    this.history.commit(this.machine);
    const machine = step();
    if (!machine) return;
    this.emit('edit', null);
    this.replace(machine);
    this.emit('travel', null);
  }

  /** Puts another machine on the table. Undo brings the old one back. */
  open(machine: Machine): void {
    this.emit('edit', null);
    this.history.commit(this.machine);
    this.history.commit(machine);
    this.replace(machine);
  }

  /** Starts over with this machine and nothing to undo. */
  reset(machine: Machine): void {
    this.emit('edit', null);
    this.history.reset(machine);
    this.replace(machine, false);
  }

  private replace(machine: Machine, save = true): void {
    this.machine = machine;
    this.pending = null;
    const id = this.selection?.id;
    if (!findState(machine, id) && !findEdge(machine, id)) this.selection = null;
    this.emit('select', { focus: false });
    this.emit('draw', null);
    this.emit('commit', { save });
  }

  select(id: string | null, focus = false): void {
    this.selection = id === null ? null : this.find(id);
    this.pending = null;
    this.emit('draw', null);
    this.emit('select', { focus });
  }

  private find(id: string): Selection | null {
    if (findState(this.machine, id)) return { type: 'state', id };
    return findEdge(this.machine, id) ? { type: 'edge', id } : null;
  }

  setTool(tool: Tool): void {
    this.tool = tool;
    this.pending = null;
    if (tool !== 'move') this.select(null);
    this.emit('draw', null);
    if (tool === 'arrow') this.say('Drag from one state to another, or tap one and then the other.');
    if (tool === 'state') this.say('Tap the paper where the state should go.');
  }

  say(text: string): void {
    this.emit('say', text);
  }

  addState(x: number, y: number, focus = false): State | null {
    this.touch();
    const state = addState(this.machine, x, y);
    if (!state) {
      this.say(FULL);
      return null;
    }
    this.commit();
    this.emit('added', state);
    this.select(state.id, focus);
    return state;
  }

  /** Waits for the state the new arrow should go to. */
  startArrow(from: string): void {
    this.select(null);
    this.pending = from;
    this.redraw();
    this.say(PICK_TARGET);
  }

  cancelArrow(): void {
    this.pending = null;
    this.redraw();
  }

  /** Draws an arrow, or selects the one already there. */
  link(from: string, to: string, { angle, focus = true }: { angle?: number | undefined; focus?: boolean } = {}): void {
    const known = this.machine.edges.some((e) => e.from === from && e.to === to);
    if (!known) this.touch();
    const made = link(this.machine, from, to, angle);
    if (!made) {
      this.say(FULL);
      return;
    }
    this.say('');
    if (!made.existed) this.commit();
    this.select(made.edge.id, focus);
    const end = findState(this.machine, to);
    if (end && !made.existed) this.emit('added', end);
  }

  /** An arrow pulled to empty paper makes the state it needs. One undo removes both. */
  linkToNew(from: string, x: number, y: number, focus: boolean): void {
    this.touch();
    const state = addState(this.machine, x, y);
    if (state) this.link(from, state.id, { focus });
    else this.say(FULL);
  }

  toggleAccept(id: string): void {
    const state = findState(this.machine, id);
    if (!state) return;
    this.touch();
    state.acc = !state.acc;
    this.commit();
  }

  setStart(id: string | null, angle = Math.PI): void {
    this.touch();
    this.machine.start = id === null ? null : { id, ang: angle };
    this.commit();
  }

  remove(id: string): void {
    this.touch();
    removeItem(this.machine, id);
    this.select(null);
    this.commit();
  }
}
