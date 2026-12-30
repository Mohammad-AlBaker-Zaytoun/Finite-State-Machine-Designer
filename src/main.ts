import { blankMachine, SAMPLES, sampleMachine, type Sheet } from './core';
import { Camera } from './ui/camera';
import { button, byId, html } from './ui/dom';
import { Editor } from './ui/editor';
import { Files } from './ui/files';
import { Keeper } from './ui/keeper';
import { Keyboard } from './ui/keyboard';
import { LabelForm } from './ui/label-form';
import { Lamp } from './ui/lamp';
import { Light } from './ui/light';
import { Loop } from './ui/loop';
import { bindHelp, bindTools, Menus } from './ui/menus';
import { Notes } from './ui/notes';
import { PointerInput } from './ui/pointer';
import { answerTapsAtOnce } from './ui/quick-tap';
import { Runner } from './ui/runner';
import { isTouchScreen, layout } from './ui/screen';
import { SheetView } from './ui/sheet';
import { Stamp } from './ui/stamp';
import { Tape } from './ui/tape';
import { Toast } from './ui/toast';

const FIRST_SAMPLE = 'ends';
/** On a tall, narrow sheet the samples are turned a quarter so they fill it. */
const TALL = 1.15;
const HINT_ROOM = { wide: 48, upright: 62, sideways: 0 };

const stage = byId('stage', HTMLElement);
const sheetNode = byId('sheet', HTMLElement);
const hint = byId('hint', HTMLElement);
const undoButton = byId('undo', HTMLButtonElement);
const redoButton = byId('redo', HTMLButtonElement);

const loop = new Loop();
const toast = new Toast();
const editor = new Editor(blankMachine());
const camera: Camera = new Camera(stage, () => {
  sheet.place();
  labelForm.place();
  loop.wake();
});
const sheet = new SheetView(editor, camera);
const labelForm = new LabelForm(editor, sheet, camera, () => lamp.depth);
const lamp: Lamp = new Lamp(camera);
const light = new Light(() => { loop.wake(); });
const menus = new Menus();
const tape: Tape = new Tape(() => {
  runner.stop();
  keeper.save();
});
const notes = new Notes(editor, {
  light: (ids) => { sheet.light(ids); },
  run: (word) => {
    runner.stop();
    tape.word = word;
    keeper.save();
    runner.play();
  },
});
const stamp = new Stamp(sheet, camera, () => ({ top: lamp.depth, bottom: keeper.bannerHeight }));
const runner = new Runner({ editor, sheet, camera, lamp, loop, notes, stamp, tape });
const pointer = new PointerInput(editor, sheet, camera, lamp, () => { labelForm.close(); });
const keeper = new Keeper(editor, tape, {
  show: (opened) => {
    editor.reset(opened.machine);
    tape.word = opened.word;
    if (opened.machine.states.length) hint.hidden = true;
    else showHint();
    fit();
  },
  resized: () => { if (!camera.chosen) fit(); },
});

function fit(): void {
  const forHint = hint.hidden ? 0 : HINT_ROOM[layout()];
  camera.fit(editor.machine, Math.max(forHint, keeper.bannerHeight));
  sheet.invalidate();
  loop.wake();
}

function measure(): void {
  lamp.stage = stage.getBoundingClientRect();
  light.resize();
}

function addInMiddle(): void {
  const { x, y } = camera.toPaper(camera.width / 2, camera.height / 2);
  editor.addState(x, y, true);
}

function showHint(): void {
  const lines = isTouchScreen()
    ? ['Tap a state, then pull its brass dot', 'to another state to draw an arrow.']
    : ['Double-click the paper to draw a state.', 'Pull the brass dot on a state to draw an arrow.'];
  hint.replaceChildren(lines[0] ?? '', html('br'), lines[1] ?? '');
  hint.hidden = false;
}

function openSheet({ machine, word }: Sheet): void {
  editor.select(null);
  editor.open(machine);
  tape.word = word;
  keeper.save();
  hint.hidden = true;
}

function sample(key: string): Sheet {
  const word = SAMPLES.find((s) => s.key === key)?.word ?? '';
  return { machine: sampleMachine(key, stage.clientHeight > stage.clientWidth * TALL), word };
}

const showTools = bindTools(editor, addInMiddle);

editor.on('edit', () => {
  runner.stop();
  hint.hidden = true;
});
editor.on('draw', () => {
  sheet.invalidate();
  sheet.svg.dataset.tool = editor.tool;
  showTools();
  notes.showNote();
  loop.wake();
});
editor.on('commit', ({ save }) => {
  notes.update();
  undoButton.disabled = !editor.canUndo;
  redoButton.disabled = !editor.canRedo;
  if (save) keeper.save();
});
editor.on('travel', () => { if (!camera.shows(editor.machine)) fit(); });
editor.on('select', ({ focus }) => {
  if (editor.selection) runner.stop();
  labelForm.open(focus);
});
editor.on('added', ({ x, y }) => { lamp.leanTo(x, y); });
editor.on('say', (text) => { toast.say(text); });

loop.add((seconds) => camera.advance(seconds));
loop.add(() => {
  sheet.render();
  labelForm.place();
  return false;
});
loop.add((seconds) => runner.advance(seconds));
loop.add((seconds) => {
  const moving = lamp.advance(seconds);
  light.paint({ lamp: lamp.pose, stage: lamp.stage, sheet: sheetNode.getBoundingClientRect(), view: camera.view });
  return moving;
});

undoButton.addEventListener('click', () => { editor.undo(); });
redoButton.addEventListener('click', () => { editor.redo(); });
byId('fit', HTMLButtonElement).addEventListener('click', fit);
byId('sheetList', HTMLElement).append(...SAMPLES.map(({ key, title, blurb }) => {
  const item = button(title, () => {
    menus.close();
    openSheet(sample(key));
    if (key === 'blank') showHint();
    fit();
    editor.say('New sheet. Undo brings the old one back.');
  });
  item.append(html('small', {}, blurb || 'Start from nothing.'));
  return item;
}));
bindHelp();
answerTapsAtOnce();
new Files(editor, tape, (opened) => {
  openSheet(opened);
  fit();
}, menus.close);
new Keyboard({ editor, sheet, camera, notes, pointer, runner, closeMenus: menus.close, fit });

new ResizeObserver(() => {
  measure();
  if (camera.chosen) labelForm.place();
  else fit();
  loop.wake();
}).observe(stage);
addEventListener('resize', () => {
  measure();
  loop.wake();
});

measure();
if (!keeper.start()) {
  const first = sample(FIRST_SAMPLE);
  editor.reset(first.machine);
  tape.word = first.word;
  showHint();
  fit();
}
sheet.render();
sheet.drawIn = true;
