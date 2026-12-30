import {
  arrowTip, edgeShape, findState, fitName, freeAngle, letters, list, R, rough, seedOf, startShape, stateName,
  toPath, wobblyCircle, type Edge, type Machine, type Point, type Shape, type State,
} from '../core';
import type { Camera } from './camera';
import { byId, setAttr, svg } from './dom';
import type { Editor } from './editor';
import { writeLetters } from './lettering';
import { isCalm } from './screen';

const EIGHTH_TURN = Math.PI / 4;
const HANDLE_ANGLES = [-1, -3, 0, 4, -2].map((n) => n * EIGHTH_TURN);
const HANDLE_GAP = R + 25;
const DRAWN_IN = 900;

interface StateNode {
  group: SVGGElement;
  inner: SVGPathElement;
  label: SVGTextElement;
}

interface ArrowNode {
  group: SVGGElement;
  glow: SVGPathElement;
  line: SVGPathElement;
  again: SVGPathElement;
  tip: SVGPathElement;
  label: SVGTextElement;
}

const pairKey = (from: string, to: string): string => `${from}>${to}`;

/** Keeps the SVG drawing in step with the machine, touching only what changed. */
export class SheetView {
  readonly svg = byId('draw', SVGSVGElement);
  private readonly world = byId('world', SVGGElement);
  private readonly edgeLayer = byId('edgeLayer', SVGGElement);
  private readonly startLayer = byId('startLayer', SVGGElement);
  private readonly stateLayer = byId('stateLayer', SVGGElement);
  private readonly handleLayer = byId('handleLayer', SVGGElement);
  private readonly guideLayer = byId('guideLayer', SVGGElement);
  private readonly states = new Map<string, StateNode>();
  private readonly arrows = new Map<string, ArrowNode>();
  private start: ArrowNode | null = null;
  private readonly shapes = new Map<string, { key: string; shape: Shape }>();
  private stale = true;
  /** Off while the page opens, so a saved machine is simply there. */
  drawIn = false;
  /** While something is being dragged, the handle stays out of the way. */
  dragging = false;

  constructor(
    private readonly editor: Editor,
    private readonly camera: Camera,
  ) {}

  /** Asks for a new drawing at the next `render`. */
  invalidate(): void {
    this.stale = true;
  }

  /** Moves the paper to where the camera is. */
  place(): void {
    const { x, y, k } = this.camera.view;
    setAttr(this.world, 'transform', `translate(${x} ${y}) scale(${k})`);
  }

  group(id: string): SVGGElement | undefined {
    return id === 'start' ? this.start?.group : (this.states.get(id) ?? this.arrows.get(id))?.group;
  }

  focus(id: string): void {
    this.render();
    this.group(id)?.focus({ preventScroll: true });
  }

  /** The curve of an arrow, worked out again only when one of its ends, its bend or its label changes. */
  readonly shapeOf = (edge: Edge): Shape => {
    this.render();
    return this.shapes.get(edge.id)?.shape ?? edgeShape(this.editor.machine, edge);
  };

  render(): void {
    if (!this.stale) return;
    this.stale = false;
    const { machine } = this.editor;
    const byPair = new Map(machine.edges.map((e) => [pairKey(e.from, e.to), e]));
    const stateById = new Map(machine.states.map((s) => [s.id, s]));
    const leaving = new Map<string, Edge[]>(machine.states.map((s) => [s.id, []]));
    for (const edge of machine.edges) {
      leaving.get(edge.from)?.push(edge);
      this.drawArrow(machine, edge, stateById, byPair.get(pairKey(edge.to, edge.from)));
    }
    for (const state of machine.states) this.drawState(machine, state, leaving.get(state.id) ?? []);
    this.drawStart(machine);
    this.dropMissing(this.states, stateById);
    this.dropMissing(this.arrows, new Map(machine.edges.map((e) => [e.id, e])));
    if (!this.dragging) this.drawHandle();
  }

  private dropMissing(nodes: Map<string, { group: SVGGElement }>, kept: ReadonlyMap<string, unknown>): void {
    for (const [id, { group }] of nodes) {
      if (kept.has(id)) continue;
      group.remove();
      nodes.delete(id);
      this.shapes.delete(id);
    }
  }

  private drawInSlowly(group: SVGGElement): void {
    if (!this.drawIn || isCalm()) return;
    group.classList.add('fresh');
    setTimeout(() => {
      group.classList.remove('fresh');
    }, DRAWN_IN);
  }

  private newState(id: string): StateNode {
    const seed = seedOf(id);
    const inner = svg('path', { class: 'ink', pathLength: 1 });
    const label = svg('text', { class: 'lbl' });
    const group = svg(
      'g', { class: 'state', tabindex: 0, role: 'button', 'data-id': id },
      svg('circle', { class: 'wash', r: R }),
      svg('circle', { class: 'halo', r: R + 7 }),
      svg('path', { class: 'ink', pathLength: 1, d: wobblyCircle(0, 0, R, seed) }),
      svg('path', { class: 'ink-again', pathLength: 1, d: wobblyCircle(0.4, 0.6, R - 0.3, seed + 4, 0.1) }),
      inner, label,
    );
    this.stateLayer.append(group);
    this.drawInSlowly(group);
    const node = { group, inner, label };
    this.states.set(id, node);
    return node;
  }

  private newArrow(id: string, kind: 'edge' | 'start', layer: SVGGElement): ArrowNode {
    const glow = svg('path', { class: 'glow' });
    const line = svg('path', { class: 'ink', pathLength: 1 });
    const again = svg('path', { class: 'ink-again', pathLength: 1 });
    const tip = svg('path', { class: 'tip' });
    const label = svg('text', { class: 'lbl' });
    const group = svg(
      'g', { class: kind, tabindex: 0, role: 'button', 'data-id': id }, glow, line, again, tip, label,
    );
    layer.append(group);
    this.drawInSlowly(group);
    return { group, glow, line, again, tip, label };
  }

  private drawState(machine: Machine, state: State, leaving: readonly Edge[]): void {
    const { group, inner, label } = this.states.get(state.id) ?? this.newState(state.id);
    setAttr(group, 'transform', `translate(${state.x} ${state.y})`);
    setAttr(inner, 'd', state.acc ? wobblyCircle(0, 0, R - 6.5, seedOf(state.id) + 9, 0.2) : '');
    const { text, size } = fitName(state.name, state.acc);
    writeLetters(label, text);
    label.style.fontSize = `${size}px`;
    const ways = leaving.map((e) => {
      const target = e.to === state.id ? 'itself' : stateName(machine, e.to);
      return `${letters(e.label).join(' or ') || 'no letter'} to ${target}`;
    });
    const start = machine.start?.id === state.id ? ', start' : '';
    setAttr(group, 'aria-label',
      `State ${state.name || 'without a name'}${start}${state.acc ? ', accept' : ''}. `
      + (ways.length ? `Arrows: ${ways.join('; ')}.` : 'No arrows out.'));
    group.classList.toggle('sel', this.editor.selection?.id === state.id);
    group.classList.toggle('pend', this.editor.pending === state.id);
  }

  private drawArrow(
    machine: Machine, edge: Edge, stateById: ReadonlyMap<string, State>, back: Edge | undefined,
  ): void {
    const a = stateById.get(edge.from);
    const b = stateById.get(edge.to);
    if (!a || !b) return;
    let node = this.arrows.get(edge.id);
    if (!node) {
      node = this.newArrow(edge.id, 'edge', this.edgeLayer);
      this.arrows.set(edge.id, node);
    }
    const key = [a.x, a.y, b.x, b.y, edge.bend, edge.ang, back?.bend, edge.label].join('|');
    if (this.shapes.get(edge.id)?.key !== key) {
      const shape = edgeShape(machine, edge);
      this.shapes.set(edge.id, { key, shape });
      this.inkArrow(node, shape, seedOf(edge.id) + 3, 1.2);
      writeLetters(node.label, letters(edge.label).join(', ') || '?');
    }
    const target = edge.from === edge.to ? 'itself' : stateName(machine, edge.to);
    const reading = list(letters(edge.label), 'or') || 'no letter yet';
    setAttr(node.group, 'aria-label', `Arrow from ${stateName(machine, edge.from)} to ${target}, ${reading}`);
    node.group.classList.toggle('sel', this.editor.selection?.id === edge.id);
  }

  private inkArrow(node: ArrowNode, { points, label }: Shape, seed: number, amount: number): void {
    const line = toPath(points);
    setAttr(node.glow, 'd', line);
    setAttr(node.line, 'd', line);
    setAttr(node.again, 'd', toPath(rough(points, seed, amount)));
    setAttr(node.tip, 'd', arrowTip(points));
    setAttr(node.label, 'x', label[0].toFixed(1));
    setAttr(node.label, 'y', label[1].toFixed(1));
  }

  private drawStart(machine: Machine): void {
    const shape = startShape(machine);
    if (!shape || !machine.start) {
      this.start?.group.remove();
      this.start = null;
      return;
    }
    this.start ??= this.newArrow('start', 'start', this.startLayer);
    this.inkArrow(this.start, shape, 5, 1);
    writeLetters(this.start.label, 'start');
    setAttr(this.start.group, 'aria-label', `Start arrow, points to ${stateName(machine, machine.start.id)}`);
  }

  /** Where the brass dot of the selected state sits: on its emptiest side. */
  handleAt(): { x: number; y: number; angle: number; from: string } | null {
    const state = this.editor.selectedState;
    if (!state || this.editor.pending) return null;
    const angle = freeAngle(this.editor.machine, state.id, null, HANDLE_ANGLES);
    return {
      x: state.x + Math.cos(angle) * HANDLE_GAP,
      y: state.y + Math.sin(angle) * HANDLE_GAP,
      angle,
      from: state.id,
    };
  }

  private drawHandle(): void {
    const at = this.handleAt();
    if (!at) {
      this.handleLayer.replaceChildren();
      return;
    }
    const turn = (at.angle * 180) / Math.PI;
    this.handleLayer.replaceChildren(svg(
      'g', { class: 'handle', transform: `translate(${at.x} ${at.y}) rotate(${turn})` },
      svg('circle', { r: 13 / Math.min(1, this.camera.view.k) }),
      svg('path', { d: 'M-6 0H6M1.5-4.5 6 0 1.5 4.5' }),
    ));
  }

  /** The dashed arrow that follows a pull. */
  ghost(path: string): void {
    this.handleLayer.replaceChildren(svg('path', { class: 'ghost', d: path }));
  }

  ghostLine(from: Point, to: Point): void {
    this.ghost(toPath([from, to]) + arrowTip([from, to]));
  }

  /** Thin lines that show which states the dragged one lines up with. */
  guides(moving: State, aligned: readonly { axis: 'x' | 'y'; id: string }[]): void {
    this.guideLayer.replaceChildren(...aligned.flatMap(({ axis, id }) => {
      const other = findState(this.editor.machine, id);
      if (!other) return [];
      const d = axis === 'x'
        ? `M${other.x} ${Math.min(other.y, moving.y) - 60}V${Math.max(other.y, moving.y) + 60}`
        : `M${Math.min(other.x, moving.x) - 60} ${other.y}H${Math.max(other.x, moving.x) + 60}`;
      return [svg('path', { class: 'guide', d })];
    }));
  }

  /** Takes away everything that only helps while dragging. */
  clearAids(): void {
    this.guideLayer.replaceChildren();
    this.handleLayer.replaceChildren();
    this.light([]);
    this.invalidate();
  }

  /** Warms these items with brass, and no others. */
  light(ids: readonly string[]): void {
    for (const nodes of [this.states, this.arrows]) {
      for (const [id, { group }] of nodes) group.classList.toggle('lit', ids.includes(id));
    }
  }

  markRun(next: ReadonlySet<string>, taken: ReadonlySet<string>, at: ReadonlySet<string>): void {
    for (const [id, { group }] of this.arrows) {
      group.classList.toggle('next', next.has(id));
      group.classList.toggle('taken', taken.has(id) && !next.has(id));
    }
    for (const [id, { group }] of this.states) group.classList.toggle('lit', at.has(id));
  }
}
