import {
  checks, describe, EPS, LIMITS, stateName, trace, transitionTable, type Machine, type TransitionTable,
} from '../core';
import { button, byId, html } from './dom';
import type { Editor } from './editor';
import { isCompact } from './screen';

const CHECKS_SHOWN = 6;

interface NotesEvents {
  /** Warm these arrows on the drawing while their cell is pointed at. */
  light: (edgeIds: readonly string[]) => void;
  /** Run a word from the list again. */
  run: (word: string) => void;
}

/** The right-hand column: name, table, checks, words tried and the machine in words. A drawer on phones. */
export class Notes {
  private readonly panel = byId('notes', HTMLElement);
  private readonly opener = byId('notesButton', HTMLButtonElement);
  private readonly closer = byId('closeNotes', HTMLButtonElement);
  private readonly sheet = byId('sheet', HTMLElement);
  private readonly nameInput = byId('machineName', HTMLInputElement);
  private readonly note = byId('machineNote', HTMLElement);
  private readonly table = byId('table', HTMLElement);
  private readonly checkList = byId('checks', HTMLElement);
  private readonly testList = byId('tests', HTMLElement);
  private readonly inWords = byId('inWords', HTMLElement);
  private litCells: Element[] = [];

  constructor(
    private readonly editor: Editor,
    private readonly events: NotesEvents,
  ) {
    this.nameInput.maxLength = LIMITS.title;
    this.nameInput.addEventListener('input', () => { editor.machine.name = this.nameInput.value; });
    this.nameInput.addEventListener('change', () => {
      editor.machine.name = this.nameInput.value.trim() || 'Untitled machine';
      this.nameInput.value = editor.machine.name;
      editor.commit();
    });
    this.nameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.nameInput.blur();
    });
    this.opener.addEventListener('click', () => { this.toggle(!this.isOpen); });
    this.closer.addEventListener('click', () => { this.toggle(false); });
    document.addEventListener('pointerdown', ({ target }) => {
      if (!this.isOpen || !(target instanceof Element) || target.closest('#notes, #notesButton')) return;
      this.toggle(false);
    });
  }

  get isOpen(): boolean {
    return this.panel.classList.contains('open');
  }

  /** Opens or closes the drawer. On wide screens the notes are always there and this changes nothing you see. */
  toggle(open: boolean): void {
    if (open === this.isOpen) return;
    const hadFocus = this.panel.contains(document.activeElement);
    this.panel.classList.toggle('open', open);
    this.sheet.classList.toggle('drawer-open', open);
    this.opener.setAttribute('aria-expanded', String(open));
    if (open) this.closer.focus();
    else if (hadFocus && isCompact()) this.opener.focus();
  }

  showNote(): void {
    this.note.textContent = this.editor.machine.note;
  }

  update(): void {
    const { machine } = this.editor;
    if (document.activeElement !== this.nameInput) this.nameInput.value = machine.name;
    this.showNote();
    this.writeTable(machine, transitionTable(machine));
    this.writeChecks(machine);
    this.writeTests(machine);
    this.inWords.replaceChildren(...describe(machine).map((line) => html('p', {}, line)));
  }

  private pick(id: string): void {
    this.toggle(false);
    this.editor.select(id);
  }

  private writeTable(machine: Machine, found: TransitionTable | null): void {
    this.litCells = [];
    if (!found) {
      this.table.replaceChildren(html('p', {}, 'This machine is too large for a table.'));
      return;
    }
    const { columns, rows } = found;
    if (!rows.length || !columns.length) {
      this.table.replaceChildren(html('p', {}, rows.length
        ? 'Put letters on the arrows and the table fills itself in.'
        : 'Empty until you draw.'));
      return;
    }
    const mark = (text = ''): HTMLElement => html('span', { class: 'mark' }, text);
    const head = html('tr', {},
      html('th', { scope: 'col' }, mark(), 'State'),
      ...columns.map((letter) => html('th', { scope: 'col' }, letter)));
    const body = rows.map(({ state, isStart, cells }) => html('tr', {},
      html('th', { scope: 'row' }, mark(isStart ? '→' : ''), html('span', state.acc ? { class: 'accepts' } : {}, state.name || '–')),
      ...cells.map(({ letter, edges }) => {
        const cell = html('td', { 'data-from': state.id, 'data-letter': letter });
        const [first] = edges;
        if (!first) cell.append(letter === EPS ? '' : '–');
        else cell.append(this.cellButton(machine, state.name, letter, edges.map((e) => e.id), edges.map((e) => e.to)));
        return cell;
      })));
    this.table.replaceChildren(html('table', {}, html('thead', {}, head), html('tbody', {}, ...body)));
  }

  private cellButton(
    machine: Machine, from: string, letter: string, edgeIds: readonly string[], targets: readonly string[],
  ): HTMLButtonElement {
    const names = targets.map((id) => stateName(machine, id));
    const cell = button(names.join(', '), () => { this.pick(edgeIds[0] ?? ''); }, {
      'aria-label': `${from || 'unnamed'} on ${letter} goes to ${names.join(' and ')}. Show the arrow.`,
    });
    for (const event of ['pointerenter', 'focus']) cell.addEventListener(event, () => { this.events.light(edgeIds); });
    for (const event of ['pointerleave', 'blur']) cell.addEventListener(event, () => { this.events.light([]); });
    return cell;
  }

  private writeChecks(machine: Machine): void {
    const found = checks(machine);
    const lines = found.slice(0, CHECKS_SHOWN).map(({ kind, text, id }) =>
      html('li', { class: kind }, id ? button(text, () => { this.pick(id); }) : text));
    if (found.length > CHECKS_SHOWN) lines.push(html('li', {}, `${found.length - CHECKS_SHOWN} more`));
    this.checkList.replaceChildren(...lines);
  }

  private writeTests(machine: Machine): void {
    if (!machine.tests.length) {
      this.testList.replaceChildren(html('li', {}, 'Words you run are kept here and checked again after each change.'));
      return;
    }
    this.testList.replaceChildren(...machine.tests.map((word) => {
      const result = trace(machine, word);
      const again = button('', () => {
        this.toggle(false);
        this.events.run(word);
      }, { class: 'again', title: 'Run this word again' });
      again.append(
        html('span', { class: 'word' }, word || '(empty word)'),
        html('span', { class: result?.ok ? 'result ok' : 'result' },
          result ? (result.ok ? '✓ accepted' : '× rejected') : 'no start state'),
      );
      const forget = button('×', () => {
        machine.tests = machine.tests.filter((w) => w !== word);
        this.editor.commit();
      }, { class: 'forget', 'aria-label': `Remove ${word || 'the empty word'}` });
      return html('li', {}, again, forget);
    }));
  }

  /** Warms the table cells the machine is using right now. */
  lightCells(letter: string | null, from: readonly string[]): void {
    for (const cell of this.litCells) cell.classList.remove('lit');
    this.litCells = letter === null ? [] : [...this.table.querySelectorAll<HTMLElement>('td')]
      .filter(({ dataset }) => dataset.letter === letter && from.includes(dataset.from ?? ''));
    for (const cell of this.litCells) cell.classList.add('lit');
  }
}
