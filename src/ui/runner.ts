import {
  clamp, findEdge, findState, LIMITS, list, show, startShape, stateName, trace, type Machine,
} from '../core';
import type { Camera } from './camera';
import { byId, svg } from './dom';
import type { Editor } from './editor';
import type { Lamp } from './lamp';
import type { Loop } from './loop';
import type { Notes } from './notes';
import { Player } from './player';
import { ringPoses, type Places, type RingPose } from './rings';
import { isCalm } from './screen';
import type { SheetView } from './sheet';
import type { Stamp } from './stamp';
import type { Tape } from './tape';

const PLAY_ICON = 'M8 4.5v15L20 12z';
const PAUSE_ICON = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';
const NOTHING: ReadonlySet<string> = new Set();

interface RingNode {
  group: SVGGElement;
  shadow: SVGCircleElement;
  metal: SVGCircleElement;
  inner: SVGCircleElement;
  outer: SVGCircleElement;
}

interface Parts {
  editor: Editor;
  sheet: SheetView;
  camera: Camera;
  lamp: Lamp;
  loop: Loop;
  notes: Notes;
  stamp: Stamp;
  tape: Tape;
}

/** Runs the word: buttons, status line, brass rings and what they light up. */
export class Runner {
  private player: Player | null = null;
  private shownPhase = '';
  private readonly rings: RingNode[] = [];
  private readonly ringLayer = byId('ringLayer', SVGGElement);
  private readonly status = byId('status', HTMLElement);
  private readonly speed = byId('speed', HTMLInputElement);
  private readonly backButton = byId('back', HTMLButtonElement);
  private readonly stepButton = byId('step', HTMLButtonElement);
  private readonly playIcon = byId('playIcon', SVGPathElement);
  private readonly playText = byId('playText', HTMLElement);

  constructor(private readonly parts: Parts) {
    byId('play', HTMLButtonElement).addEventListener('click', () => { this.play(); });
    this.stepButton.addEventListener('click', () => { this.step(); });
    this.backButton.addEventListener('click', () => { this.back(); });
    parts.tape.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      this.play();
    });
    this.showControls();
    this.idle();
  }

  get active(): boolean {
    return this.player !== null;
  }

  play(): void {
    if (this.player && !this.player.done) this.player.toggle();
    else {
      this.stop();
      this.begin(false);
    }
    this.parts.loop.wake();
  }

  private step(): void {
    if (this.player) this.player.stepForward();
    else this.begin(true);
    this.parts.loop.wake();
  }

  private back(): void {
    this.liftStamp();
    this.player?.stepBack();
    this.parts.loop.wake();
  }

  private begin(once: boolean): void {
    const { editor, tape } = this.parts;
    const { machine } = editor;
    const found = trace(machine, tape.word);
    if (!found) {
      editor.say(machine.states.length
        ? 'It needs a start state first. Select a state and press Start.'
        : 'Draw a state first: double-click the paper, or pick State and tap.');
      return;
    }
    editor.select(null);
    editor.say('');
    this.player = new Player(found, tape.word, {
      frame: () => { this.showFrame(); },
      state: () => { this.showControls(); },
      finish: () => { this.finish(); },
    }, { once });
    this.shownPhase = '';
    document.body.classList.add('running');
    this.showFrame();
    this.showControls();
  }

  /** Clears the table for editing. */
  stop(): void {
    if (!this.player) return;
    this.player = null;
    document.body.classList.remove('running');
    this.liftStamp();
    this.parts.tape.follow(null);
    this.setRings([]);
    this.parts.sheet.markRun(NOTHING, NOTHING, NOTHING);
    this.parts.notes.lightCells(null, []);
    this.parts.lamp.rest();
    this.showControls();
    this.idle();
    this.parts.loop.wake();
  }

  private liftStamp(): void {
    const { stamp, lamp, camera, editor } = this.parts;
    stamp.clear();
    lamp.release();
    if (!camera.chosen) camera.fit(editor.machine);
  }

  private idle(): void {
    this.status.textContent = 'Press Play to run the word.';
  }

  private showControls(): void {
    const { player } = this;
    const rolling = player?.rolling ?? false;
    this.playIcon.setAttribute('d', rolling ? PAUSE_ICON : PLAY_ICON);
    this.playText.textContent = rolling ? 'Pause' : player?.done ? 'Again' : player ? 'Go on' : 'Play';
    this.backButton.disabled = !player || (player.index === 0 && !player.done);
    this.stepButton.disabled = player?.done ?? false;
  }

  private showFrame(): void {
    const { player } = this;
    if (!player) return;
    this.parts.tape.follow(player);
    this.showControls();
    const here = [...player.frame.at].map((id) => stateName(this.parts.editor.machine, id));
    const { index } = player;
    const { letters } = player.trace;
    this.status.textContent = index === 0
      ? `At the start: ${list(here)}.`
      : `Letter ${index} of ${letters.length}, “${show(letters[index - 1] ?? '')}”: ${here.length ? `to ${list(here)}` : 'no arrow'}.`;
  }

  private finish(): void {
    const { player } = this;
    if (!player) return;
    const { editor, tape, stamp } = this.parts;
    const { machine } = editor;
    const { ok, why } = player.trace;
    this.status.textContent = `${ok ? 'Accepted' : 'Rejected'}. ${why}.`;
    if (!machine.tests.includes(player.word)) {
      machine.tests = [player.word, ...machine.tests].slice(0, LIMITS.tests);
      editor.amend();
    }
    tape.follow(player);
    this.showControls();
    this.paint(player);
    const place = stamp.land(machine, ok, why);
    this.lightVerdict(player, machine, place);
    this.parts.loop.wake();
  }

  /** Widens the light so that both the last state and the stamp are in it. */
  private lightVerdict(player: Player, machine: Machine, place: { x: number; y: number }): void {
    const { camera, lamp } = this.parts;
    const spot = camera.toPaper(place.x, place.y);
    const ended = player.frame.at.size ? player.frame : player.trace.frames[player.index - 1];
    const last = findState(machine, [...(ended?.at ?? [])][0]) ?? spot;
    const apart = Math.hypot(spot.x - last.x, spot.y - last.y) * camera.view.k;
    lamp.hold((spot.x + last.x) / 2, (spot.y + last.y) / 2, Math.max(300, apart * 0.62 + 150));
  }

  advance(seconds: number): boolean {
    const { player } = this;
    if (!player) return false;
    const playing = player.advance(seconds, Number(this.speed.value));
    if (this.player) this.paint(player);
    return playing;
  }

  private readonly places: Places = {
    state: (id) => findState(this.parts.editor.machine, id) ?? { x: 0, y: 0 },
    arrow: (id) => {
      const { machine } = this.parts.editor;
      if (id === 'start') {
        return { from: null, points: startShape(machine)?.points ?? [], to: this.places.state(machine.start?.id ?? '') };
      }
      const edge = findEdge(machine, id);
      return edge
        ? { from: this.places.state(edge.from), points: this.parts.sheet.shapeOf(edge).points, to: this.places.state(edge.to) }
        : { from: null, points: [], to: { x: 0, y: 0 } };
    },
  };

  private paint(player: Player): void {
    const phase = `${player.index}/${player.phase}`;
    if (phase !== this.shownPhase) {
      this.shownPhase = phase;
      this.lightPhase(player);
    }
    // With reduced motion the ring stands where each move ends instead of walking there.
    const poses = ringPoses(player, this.places, isCalm() ? 1 : player.t);
    this.setRings(poses);
    this.lightRings(poses);
  }

  /** Brass on the arrows walked so far, on the one being walked, and on its place in the table. */
  private lightPhase(player: Player): void {
    const { machine } = this.parts.editor;
    const phase = player.currentPhase;
    const taken = new Set<string>();
    player.trace.frames.slice(0, player.index + 1).forEach((frame, i) => {
      frame.phases.forEach((past, j) => {
        if (i < player.index || !phase || j < player.phase) past.move.forEach((id) => taken.add(id));
      });
    });
    this.parts.sheet.markRun(new Set(phase?.move), taken, phase ? NOTHING : player.frame.at);
    const from = phase?.move.flatMap((id) => findEdge(machine, id)?.from ?? []) ?? [];
    this.parts.notes.lightCells(phase?.letter ?? null, from);
  }

  private lightRings(poses: readonly RingPose[]): void {
    const strong = poses.filter((p) => p.opacity > 0.4);
    const lit = strong.length ? strong : poses;
    if (!lit.length) return;
    const x = lit.reduce((sum, p) => sum + p.x, 0) / lit.length;
    const y = lit.reduce((sum, p) => sum + p.y, 0) / lit.length;
    const spread = Math.max(...lit.map((p) => Math.hypot(p.x - x, p.y - y)));
    const { lamp, camera } = this.parts;
    lamp.follow(x, y, (170 + spread) * clamp(camera.view.k, 0.6, 1.4));
  }

  private newRing(): RingNode {
    const shadow = svg('circle', { class: 'ring-shadow' });
    const metal = svg('circle', { class: 'ring-metal' });
    const inner = svg('circle', { class: 'ring-rim' });
    const outer = svg('circle', { class: 'ring-rim' });
    const group = svg('g', {}, shadow, metal, inner, outer);
    this.ringLayer.append(group);
    return { group, shadow, metal, inner, outer };
  }

  private setRings(poses: readonly RingPose[]): void {
    while (this.rings.length < poses.length) this.rings.push(this.newRing());
    while (this.rings.length > poses.length) this.rings.pop()?.group.remove();
    const { lamp, camera } = this.parts;
    const shade = camera.toPaper(lamp.pose.headX - lamp.stage.left, lamp.pose.headY - lamp.stage.top);
    poses.forEach((pose, i) => {
      const ring = this.rings[i];
      if (!ring) return;
      const small = pose.r < 20;
      const width = small ? 8 : 7.5;
      const dx = pose.x - shade.x;
      const dy = pose.y - shade.y;
      const lift = (small ? 9 : 5) / (Math.hypot(dx, dy) || 1);
      ring.group.setAttribute('opacity', String(pose.opacity));
      ring.group.setAttribute('transform', `translate(${pose.x.toFixed(2)} ${pose.y.toFixed(2)})`);
      for (const circle of [ring.shadow, ring.metal]) {
        circle.setAttribute('r', pose.r.toFixed(2));
        circle.setAttribute('stroke-width', String(width));
      }
      ring.inner.setAttribute('r', (pose.r - width / 2).toFixed(2));
      ring.outer.setAttribute('r', (pose.r + width / 2).toFixed(2));
      ring.shadow.setAttribute('cx', (dx * lift).toFixed(2));
      ring.shadow.setAttribute('cy', (dy * lift).toFixed(2));
    });
  }
}
