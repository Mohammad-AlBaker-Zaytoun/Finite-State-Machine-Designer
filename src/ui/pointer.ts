import {
  bendToward, clamp, distance, findEdge, findState, hitTest, R, settle, snapAngle, wobblyCircle,
  type Hit, type State,
} from '../core';
import type { Camera, View } from './camera';
import { dropFocus } from './dom';
import type { Editor } from './editor';
import type { Lamp } from './lamp';
import type { SheetView } from './sheet';

interface Spot {
  /** On the screen, from the corner of the drawing. */
  sx: number;
  sy: number;
  /** On the paper. */
  x: number;
  y: number;
}

type Target = Hit | { type: 'handle'; id: string };

interface Drag {
  mode: 'pan' | 'erase' | 'link' | 'state' | 'edge' | 'start';
  start: Spot;
  now: Spot;
  target: Target | null;
  touch: boolean;
  moved: boolean;
  view: View;
  /** From the grabbed point to the middle of the state. */
  grab: { x: number; y: number };
  /** For a pulled arrow: where it leaves from. Nothing when it began on empty paper. */
  from: string | null;
  to: string | null;
  /** How far the pull went, and which way, to tell a loop from a slip. */
  reach: number;
  angle: number | null;
}

const DOUBLE_TAP = 380;
const TRUE_UP = -Math.PI / 2;
/** Fingers get bigger targets than the mouse. */
const SLACK = {
  touch: { start: 9, state: 7, line: 20, handle: 24, drop: 16, double: 26 },
  mouse: { start: 4, state: 2.5, line: 10, handle: 16, drop: 8, double: 8 },
} as const;

/** Mouse and touch on the paper: drawing, pulling arrows, bending, moving, panning and pinching. */
export class PointerInput {
  private readonly pointers = new Map<number, Spot>();
  private drag: Drag | null = null;
  private pinch: { distance: number; k: number; x: number; y: number } | null = null;
  private lastTap: { time: number; sx: number; sy: number; id: string | null } | null = null;
  private hovered: string | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly sheet: SheetView,
    private readonly camera: Camera,
    private readonly lamp: Lamp,
    private readonly closeForm: () => void,
  ) {
    const { svg } = sheet;
    svg.addEventListener('pointerdown', (e) => { this.down(e); });
    svg.addEventListener('pointermove', (e) => { this.move(e); });
    svg.addEventListener('pointerup', (e) => { this.up(e); });
    svg.addEventListener('pointercancel', (e) => {
      this.release(e);
      this.cancel();
    });
    svg.addEventListener('pointerleave', () => { this.setHovered(null); });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const at = this.spot(e);
      const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 30 : 1;
      camera.zoomAt(at.sx, at.sy, Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0014)));
    }, { passive: false });
  }

  get dragging(): boolean {
    return this.drag !== null;
  }

  private spot(event: MouseEvent): Spot {
    const { left, top } = this.lamp.stage;
    const sx = event.clientX - left;
    const sy = event.clientY - top;
    return { sx, sy, ...this.camera.toPaper(sx, sy) };
  }

  private find(at: Spot, touch: boolean): Target | null {
    const slack = touch ? SLACK.touch : SLACK.mouse;
    const { k } = this.camera.view;
    const handle = this.sheet.handleAt();
    if (handle && distance(at.x, at.y, handle.x, handle.y) < slack.handle / Math.min(1, k)) {
      return { type: 'handle', id: handle.from };
    }
    return hitTest(this.editor.machine, at.x, at.y, {
      pad: slack.state / k, reach: slack.line / k, shapeOf: this.sheet.shapeOf,
    });
  }

  private down(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this.sheet.svg.setPointerCapture(event.pointerId);
    const at = this.spot(event);
    this.pointers.set(event.pointerId, at);
    dropFocus();
    if (this.pointers.size === 2) {
      this.cancel();
      this.startPinch();
      return;
    }
    if (this.pointers.size > 2) return;
    const touch = event.pointerType !== 'mouse';
    const target = this.find(at, touch);
    const state = target?.type === 'state' ? findState(this.editor.machine, target.id) : undefined;
    this.drag = {
      ...this.modeFor(target, event.shiftKey),
      start: at, now: at, target, touch, moved: false, view: this.camera.view,
      grab: { x: (state?.x ?? at.x) - at.x, y: (state?.y ?? at.y) - at.y },
      to: null, reach: 0, angle: null,
    };
  }

  private modeFor(target: Target | null, shift: boolean): Pick<Drag, 'mode' | 'from'> {
    if (target?.type === 'handle') return { mode: 'link', from: target.id };
    if (this.editor.tool === 'arrow' || shift) {
      if (target?.type === 'state') return { mode: 'link', from: target.id };
      if (!target) return { mode: 'link', from: null };
    }
    if (this.editor.tool === 'erase') return { mode: 'erase', from: null };
    return { mode: target?.type ?? 'pan', from: null };
  }

  private startPinch(): void {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return;
    const middle = this.camera.toPaper((a.sx + b.sx) / 2, (a.sy + b.sy) / 2);
    this.pinch = { distance: Math.max(1, distance(a.sx, a.sy, b.sx, b.sy)), k: this.camera.view.k, ...middle };
  }

  private movePinch(): void {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b || !this.pinch) return;
    const k = clamp((this.pinch.k * distance(a.sx, a.sy, b.sx, b.sy)) / this.pinch.distance, 0.2, 3);
    this.camera.set({ k, x: (a.sx + b.sx) / 2 - this.pinch.x * k, y: (a.sy + b.sy) / 2 - this.pinch.y * k });
  }

  private move(event: PointerEvent): void {
    if (!this.pointers.has(event.pointerId)) {
      if (event.pointerType === 'mouse') this.hover(event);
      return;
    }
    const at = this.spot(event);
    this.pointers.set(event.pointerId, at);
    if (this.pinch) {
      if (this.pointers.size === 2) this.movePinch();
      return;
    }
    const { drag } = this;
    if (!drag) return;
    drag.now = at;
    if (!drag.moved) {
      const slack = drag.touch ? SLACK.touch : SLACK.mouse;
      if (distance(at.sx, at.sy, drag.start.sx, drag.start.sy) < slack.start) return;
      drag.moved = true;
      this.sheet.clearAids();
      this.sheet.dragging = true;
      this.closeForm();
      if (drag.mode !== 'pan' && drag.mode !== 'erase' && drag.mode !== 'link') this.editor.touch();
    }
    this.follow(drag);
  }

  private follow(drag: Drag): void {
    const { machine } = this.editor;
    const { now, start } = drag;
    switch (drag.mode) {
      case 'pan':
        this.camera.set({ ...drag.view, x: drag.view.x + now.sx - start.sx, y: drag.view.y + now.sy - start.sy });
        return;
      case 'state': {
        const state = findState(machine, drag.target?.id);
        if (state) this.moveState(state, now.x + drag.grab.x, now.y + drag.grab.y);
        break;
      }
      case 'edge': {
        const edge = findEdge(machine, drag.target?.id);
        const from = findState(machine, edge?.from);
        if (!edge || !from) break;
        if (edge.from === edge.to) edge.ang = snapAngle(Math.atan2(now.y - from.y, now.x - from.x));
        else edge.bend = bendToward(machine, edge, now.x, now.y);
        break;
      }
      case 'start': {
        const state = findState(machine, machine.start?.id);
        if (state && machine.start) machine.start.ang = snapAngle(Math.atan2(now.y - state.y, now.x - state.x));
        break;
      }
      case 'link':
        this.pull(drag);
        return;
      case 'erase':
        return;
    }
    this.editor.redraw();
  }

  private moveState(state: State, x: number, y: number): void {
    state.x = Math.round(x);
    state.y = Math.round(y);
    const near = 8 / this.camera.view.k;
    const aligned = (['x', 'y'] as const).flatMap((axis) => {
      const [closest] = this.editor.machine.states
        .filter((s) => s !== state && Math.abs(s[axis] - state[axis]) < near)
        .sort((a, b) => Math.abs(a[axis] - state[axis]) - Math.abs(b[axis] - state[axis]));
      if (!closest) return [];
      state[axis] = closest[axis];
      return [{ axis, id: closest.id }];
    });
    this.sheet.guides(state, aligned);
    this.lamp.leanTo(state.x, state.y);
  }

  /** Shows the arrow being pulled, and which state it would reach. */
  private pull(drag: Drag): void {
    const { machine } = this.editor;
    const { now } = drag;
    const slack = drag.touch ? SLACK.touch : SLACK.mouse;
    const over = machine.states.findLast((s) => distance(now.x, now.y, s.x, s.y) < R + slack.drop);
    drag.to = over?.id ?? null;
    this.sheet.light(over ? [over.id] : []);
    const from = findState(machine, drag.from);
    if (!from) {
      this.sheet.ghostLine([drag.start.x, drag.start.y], [now.x, now.y]);
      return;
    }
    const away = distance(now.x, now.y, from.x, from.y);
    if (away > drag.reach) {
      drag.reach = away;
      if (away > R) drag.angle = Math.atan2(now.y - from.y, now.x - from.x);
    }
    if (over === from) {
      const angle = drag.angle ?? TRUE_UP;
      this.sheet.ghost(wobblyCircle(
        from.x + Math.cos(angle) * R * 1.42, from.y + Math.sin(angle) * R * 1.42, R * 0.8, 1, 0,
      ));
      return;
    }
    const goal = over ?? now;
    const heading = Math.atan2(goal.y - from.y, goal.x - from.x);
    const stop = over ? R : 0;
    this.sheet.ghostLine(
      [from.x + Math.cos(heading) * R, from.y + Math.sin(heading) * R],
      [goal.x - Math.cos(heading) * stop, goal.y - Math.sin(heading) * stop],
    );
  }

  /** Forgets this pointer. Returns true when it was only part of a pinch. */
  private release(event: PointerEvent): boolean {
    this.pointers.delete(event.pointerId);
    if (!this.pinch) return false;
    if (!this.pointers.size) this.pinch = null;
    return true;
  }

  private up(event: PointerEvent): void {
    if (this.release(event)) return;
    const { drag } = this;
    this.drag = null;
    this.sheet.dragging = false;
    if (!drag) return;
    if (!drag.moved) {
      this.tap(drag);
      return;
    }
    this.lastTap = null;
    this.sheet.clearAids();
    if (drag.mode === 'link') this.finishPull(drag);
    else if (drag.mode === 'state') {
      const state = findState(this.editor.machine, drag.target?.id);
      if (state) settle(this.editor.machine, state);
      this.editor.commit();
    } else if (drag.mode === 'edge' || drag.mode === 'start') this.editor.commit();
    else this.editor.redraw();
  }

  /** Gives up the current drag and puts everything back. */
  cancel(): void {
    const { drag } = this;
    this.drag = null;
    this.sheet.dragging = false;
    if (!drag) return;
    this.sheet.clearAids();
    if (drag.moved && ['state', 'edge', 'start'].includes(drag.mode)) this.editor.revert();
    else this.editor.redraw();
  }

  private finishPull({ from, to, start, now, reach, angle, touch }: Drag): void {
    const { editor } = this;
    const focus = !touch;
    if (from === null) {
      const state = findState(editor.machine, to);
      if (state) editor.setStart(state.id, Math.atan2(start.y - state.y, start.x - state.x));
      else {
        editor.redraw();
        editor.say('A start arrow has to end on a state.');
      }
    } else if (to === from) {
      if (reach > R) editor.link(from, from, { angle: angle === null ? undefined : snapAngle(angle), focus });
      else editor.select(from);
    } else if (to) editor.link(from, to, { focus });
    else editor.linkToNew(from, now.x, now.y, focus);
  }

  private isDouble({ start, target, touch }: Drag): boolean {
    const now = performance.now();
    const last = this.lastTap;
    const id = target?.id ?? null;
    const double = last !== null && now - last.time < DOUBLE_TAP && last.id === id
      && distance(start.sx, start.sy, last.sx, last.sy) < (touch ? SLACK.touch : SLACK.mouse).double;
    this.lastTap = double ? null : { time: now, sx: start.sx, sy: start.sy, id };
    return double;
  }

  private tap(drag: Drag): void {
    const { editor } = this;
    const { target, start, touch } = drag;
    const double = this.isDouble(drag);
    if (editor.tool === 'erase') {
      if (target && target.type !== 'handle') editor.remove(target.id);
      return;
    }
    switch (target?.type) {
      case 'handle':
        editor.startArrow(target.id);
        return;
      case 'state':
        if (editor.pending) editor.link(editor.pending, target.id, { focus: !touch });
        else if (editor.tool === 'arrow') editor.startArrow(target.id);
        else {
          if (double) editor.toggleAccept(target.id);
          editor.select(target.id);
        }
        return;
      case 'edge':
        editor.select(target.id, !touch);
        return;
      case 'start':
        editor.select(null);
        editor.say('Drag the start arrow to turn it. Pick Erase and tap it to remove it.');
        return;
      case undefined:
        if (editor.pending) editor.cancelArrow();
        else if (editor.tool === 'state' || (double && editor.tool === 'move')) {
          editor.addState(start.x, start.y, !touch);
          // On a phone the label form would lie where the next state should go.
          if (touch && editor.tool === 'state') editor.select(null);
        } else editor.select(null);
    }
  }

  private hover(event: PointerEvent): void {
    const target = this.find(this.spot(event), false);
    this.sheet.svg.classList.toggle('over-item', this.editor.tool === 'move' && target !== null);
    this.setHovered(target?.type === 'edge' && this.editor.tool !== 'state' ? target.id : null);
  }

  private setHovered(id: string | null): void {
    if (this.hovered === id) return;
    if (this.hovered) this.sheet.group(this.hovered)?.classList.remove('lit');
    if (id) this.sheet.group(id)?.classList.add('lit');
    this.hovered = id;
  }
}
