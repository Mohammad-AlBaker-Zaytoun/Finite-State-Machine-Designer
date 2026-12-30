import { clamp, pointAlong, R, type Point } from '../core';
import type { Player } from './player';

interface Spot {
  x: number;
  y: number;
}

export interface RingPose extends Spot {
  r: number;
  opacity: number;
}

export interface Walk {
  /** Nothing for the start arrow. */
  from: Spot | null;
  points: readonly Point[];
  to: Spot;
}

export interface Places {
  state: (id: string) => Spot;
  arrow: (id: string) => Walk;
}

const AROUND = R + 5;
const WALKING = 9;
const LEAVE = 0.2;
const ARRIVE = 0.8;

const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** The ring tightens as it leaves a state, walks the arrow, and opens around the next state. */
function walkingRing({ from, points, to }: Walk, t: number): RingPose {
  const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
  if (from && t < LEAVE) {
    const k = ease(t / LEAVE);
    const [x, y] = pointAlong(points, 0);
    return { x: mix(from.x, x, k), y: mix(from.y, y, k), r: mix(AROUND, WALKING, k), opacity: 1 };
  }
  if (t > ARRIVE) {
    const k = ease((t - ARRIVE) / (1 - ARRIVE));
    const [x, y] = pointAlong(points, 1);
    return { x: mix(x, to.x, k), y: mix(y, to.y, k), r: mix(WALKING, AROUND, k), opacity: 1 };
  }
  const [x, y] = pointAlong(points, clamp(from ? (t - LEAVE) / (ARRIVE - LEAVE) : t / ARRIVE, 0, 1));
  return { x, y, r: WALKING, opacity: 1 };
}

/** Every ring on the table at this moment. More than one when the machine tries several ways at once. */
export function ringPoses(player: Player, places: Places, t = player.t): RingPose[] {
  const around = (id: string, opacity: number): RingPose => {
    const { x, y } = places.state(id);
    return { x, y, r: AROUND, opacity };
  };
  const phase = player.currentPhase;
  if (phase) {
    return [
      ...phase.move.map((id) => walkingRing(places.arrow(id), t)),
      ...phase.stay.map((id) => around(id, 1)),
      ...phase.drop.map((id) => {
        const { x, y } = places.state(id);
        return { x, y: y + t * 10, r: AROUND * (1 - t * 0.5), opacity: 1 - t };
      }),
    ];
  }
  const { at } = player.frame;
  if (at.size) return [...at].map((id) => around(id, 1));
  // The word got stuck: faint rings show where it stood last.
  return [...(player.trace.frames[player.index - 1]?.at ?? [])].map((id) => around(id, 0.45));
}
