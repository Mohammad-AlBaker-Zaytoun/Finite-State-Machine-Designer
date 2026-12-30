import { describe, expect, it } from 'vitest';
import { placeStamp, stampHeight } from '../../src/ui/stamp-place';

describe('placing the stamp', () => {
  it('uses the largest size when the paper is free', () => {
    expect(placeStamp(1000, 700, [], [1, 0.7])).toMatchObject({ scale: 1, clear: true });
  });

  it('goes to the free strip and stays on the paper', () => {
    const drawing = Array.from({ length: 40 }, (_, i) => ({ x: (i % 8) * 50, y: Math.floor(i / 8) * 60, r: 40 }));
    const place = placeStamp(370, 460, drawing, [0.62, 0.42]);
    expect(place.clear).toBe(true);
    expect(place.y - stampHeight(place.scale) / 2).toBeGreaterThanOrEqual(240);
    expect(place.y + stampHeight(place.scale) / 2).toBeLessThanOrEqual(460);
  });

  it('says so when no spot is free', () => {
    expect(placeStamp(300, 200, [{ x: 150, y: 100, r: 400 }], [0.6]).clear).toBe(false);
  });
});
