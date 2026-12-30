import { R, startShape, type Machine } from '../core';
import type { Camera, View } from './camera';
import { byId } from './dom';
import { isCompact, layout } from './screen';
import type { SheetView } from './sheet';
import { placeStamp, stampHeight, type Obstacle, type StampPlace } from './stamp-place';

const THUD = 520;
/** Largest size first. The smallest is still readable: its big word is about 25 px tall. */
const SIZES = { wide: [1, 0.85, 0.7], upright: [0.62, 0.52, 0.42], sideways: [0.5, 0.42, 0.36] } as const;

function obstacles(machine: Machine, sheet: SheetView, camera: Camera, view: View): Obstacle[] {
  const at = (x: number, y: number, r: number): Obstacle => ({ ...camera.toScreen(x, y, view), r: r * view.k });
  const found = machine.states.map((s) => at(s.x, s.y, R + 6));
  for (const edge of machine.edges) {
    const { points, label } = sheet.shapeOf(edge);
    points.forEach(([x, y], i) => {
      if (i % 4 === 0) found.push(at(x, y, 7));
    });
    found.push(at(label[0], label[1], 16));
  }
  const start = startShape(machine);
  start?.points.forEach(([x, y], i) => {
    if (i % 4 === 0) found.push(at(x, y, 7));
  });
  if (start) found.push(at(start.label[0], start.label[1], 24));
  return found;
}

export class Stamp {
  private readonly node = byId('stamp', HTMLElement);
  private readonly sheetNode = byId('sheet', HTMLElement);
  private readonly verdict = this.node.querySelector('b');
  private readonly reason = this.node.querySelector('i');

  constructor(
    private readonly sheet: SheetView,
    private readonly camera: Camera,
    /** Paper that the lamp and the link banner cover. */
    private readonly covered: () => { top: number; bottom: number },
  ) {}

  /** Brings the stamp down on free paper. If there is none, the drawing moves up to make room. */
  land(machine: Machine, ok: boolean, why: string): StampPlace {
    const { camera } = this;
    const sizes = SIZES[layout()];
    const { top, bottom } = this.covered();
    const find = (view: View): StampPlace => {
      const inTheWay = obstacles(machine, this.sheet, camera, view).map((o) => ({ ...o, y: o.y - top }));
      const place = placeStamp(camera.width, camera.height - top - bottom, inTheWay, sizes);
      return { ...place, y: place.y + top };
    };
    let place = find(camera.view);
    if (!place.clear && !camera.chosen) {
      for (const size of sizes) {
        const view = camera.fitted(machine, bottom + stampHeight(size));
        const better = find(view);
        if (!better.clear) continue;
        place = better;
        camera.glideTo(view);
        break;
      }
    }
    this.show(place, ok, why);
    return place;
  }

  private show(place: StampPlace, ok: boolean, why: string): void {
    const { node } = this;
    node.style.left = `${place.x}px`;
    node.style.top = `${place.y}px`;
    node.style.scale = String(place.scale);
    node.className = ok ? 'stamp ok' : 'stamp';
    if (this.verdict) this.verdict.textContent = ok ? 'Accepted' : 'Rejected';
    if (this.reason) this.reason.textContent = isCompact() ? '' : why;
    node.hidden = false;
    node.getBoundingClientRect(); // Restarts the animation when a word is run again.
    node.classList.add('hit');
    this.sheetNode.classList.add('thud');
    setTimeout(() => { this.sheetNode.classList.remove('thud'); }, THUD);
  }

  clear(): void {
    this.node.hidden = true;
  }
}
