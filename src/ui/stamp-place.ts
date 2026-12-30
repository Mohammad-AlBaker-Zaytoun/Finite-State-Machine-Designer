import { clamp } from '../core';

/** Something the stamp must not cover: a circle on the screen. */
export interface Obstacle {
  x: number;
  y: number;
  r: number;
}

export interface StampPlace {
  x: number;
  y: number;
  scale: number;
  /** False when the drawing leaves no free spot. */
  clear: boolean;
}

/** Half the size of the turned stamp, with a little air. */
const HALF = { w: 178, h: 94 };
const GRID = 12;

export const stampHeight = (scale: number): number => HALF.h * 2 * scale;

function overlap(x: number, y: number, scale: number, o: Obstacle): number {
  const dx = Math.max(0, Math.abs(o.x - x) - HALF.w * scale);
  const dy = Math.max(0, Math.abs(o.y - y) - HALF.h * scale);
  return Math.max(0, o.r - Math.hypot(dx, dy));
}

/**
 * Finds a free spot for the stamp, low and near the middle when there is a choice.
 * Tries the sizes in order and falls back to the least covered spot.
 */
export function placeStamp(
  width: number, height: number, obstacles: readonly Obstacle[], scales: readonly number[],
): StampPlace {
  let best: StampPlace = { x: width / 2, y: height / 2, scale: scales.at(-1) ?? 1, clear: false };
  let bestScore = Infinity;
  for (const scale of scales) {
    const w = HALF.w * scale;
    const h = HALF.h * scale;
    if (2 * w > width || 2 * h > height) continue;
    for (let i = 0; i <= GRID; i++) {
      for (let j = 0; j <= GRID; j++) {
        const x = clamp(w + ((width - 2 * w) * i) / GRID, w, width - w);
        const y = clamp(h + ((height - 2 * h) * j) / GRID, h, height - h);
        const covered = obstacles.reduce((sum, o) => sum + overlap(x, y, scale, o), 0);
        const score = covered * 1000 + Math.hypot(x - width / 2, y - height * 0.72);
        if (score < bestScore) {
          bestScore = score;
          best = { x, y, scale, clear: covered === 0 };
        }
      }
    }
    if (best.clear) return best;
  }
  return best;
}
