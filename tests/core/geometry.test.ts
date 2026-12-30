import { describe, expect, it } from 'vitest';
import {
  addState, bendToward, blankMachine, bounds, edgeShape, findEdge, fitName, hitTest, link, pointAlong, R, sampleMachine,
  SAMPLES, startShape, type Point,
} from '../../src/core';
import { randomMachine, seeded } from './random';

const far = (p: Point | undefined, s: { x: number; y: number }): number => (p ? Math.hypot(p[0] - s.x, p[1] - s.y) : NaN);

function pair(bend = 0) {
  const m = blankMachine();
  const a = addState(m, 0, 0);
  const b = addState(m, 200, 0);
  const made = a && b && link(m, a.id, b.id);
  if (!made) throw new Error('no arrow');
  made.edge.bend = bend;
  return { m, a, b, edge: made.edge };
}

describe('arrows', () => {
  it.each([0, 40, -40, 150, -300])('run from rim to rim with bend %d', (bend) => {
    const { m, a, b, edge } = pair(bend);
    const { points } = edgeShape(m, edge);
    expect(far(points[0], a)).toBeCloseTo(R + 1, 1);
    expect(far(points.at(-1), b)).toBeCloseTo(R + 4, 1);
    const middle = pointAlong(points, 0.5);
    expect(Math.abs(middle[1] + bend)).toBeLessThan(2);
    expect(bendToward(m, edge, 100, -bend)).toBe(bend);
  });

  it('keep apart from the way back', () => {
    const { m, edge } = pair();
    m.edges.push({ ...edge, id: 'back', from: edge.to, to: edge.from, bend: 0 });
    const [one = 0, two = 0] = m.edges.map((e) => pointAlong(edgeShape(m, e).points, 0.5)[1]);
    expect(Math.abs(one - two)).toBeGreaterThan(20);
  });

  it('loops start and end on the state', () => {
    const m = sampleMachine('ends');
    const loop = findEdge(m, 'aa');
    const state = m.states[0];
    if (!loop || !state) throw new Error('lost');
    for (loop.ang = -3; loop.ang < 3; loop.ang += 0.7) {
      const { points } = edgeShape(m, loop);
      expect(far(points[0], state)).toBeCloseTo(R + 1.5, 3);
      expect(far(points.at(-1), state)).toBeCloseTo(R + 1.5, 3);
    }
  });

  it('never produce broken numbers, even for states in the same place', () => {
    const r = seeded(3);
    let broken = 0;
    for (let i = 0; i < 500; i++) {
      const { machine } = randomMachine(r, 'nfa');
      if (i % 5 === 0) for (const s of machine.states) s.x = s.y = 40;
      for (const e of machine.edges) {
        const { points, label } = edgeShape(machine, e);
        for (const p of [...points, label]) if (!p.every(Number.isFinite)) broken++;
      }
    }
    expect(broken).toBe(0);
  });
});

describe('finding what is under the pointer', () => {
  it('finds every state, arrow and label of every sample', () => {
    for (const { key } of SAMPLES) {
      const m = sampleMachine(key);
      for (const s of m.states) expect(hitTest(m, s.x + 10, s.y - 10)).toEqual({ type: 'state', id: s.id });
      for (const e of m.edges) {
        const { points, label } = edgeShape(m, e);
        const [x, y] = pointAlong(points, 0.5);
        expect(hitTest(m, x, y + 1)).toEqual({ type: 'edge', id: e.id });
        expect(hitTest(m, label[0], label[1])).toEqual({ type: 'edge', id: e.id });
      }
      const start = startShape(m);
      if (start) {
        const [x, y] = pointAlong(start.points, 0.4);
        expect(hitTest(m, x, y)).toEqual({ type: 'start', id: 'start' });
      }
      expect(hitTest(m, -900, -900)).toBeNull();
    }
  });
});

describe('measuring', () => {
  it('the box holds everything', () => {
    const box = bounds(sampleMachine('ends'));
    expect(box?.x).toBeLessThan(-R - 72);
    expect((box?.x ?? 0) + (box?.w ?? 0)).toBeGreaterThan(480 + R);
    expect(bounds(blankMachine())).toBeNull();
  });

  it('fits names in the circle', () => {
    expect(fitName('S₀', false)).toEqual({ text: 'S₀', size: 22 });
    expect(fitName('Locked', true).size).toBeLessThan(22);
    const long = fitName('a very long state name', false);
    expect(long.text.endsWith('…')).toBe(true);
    expect(long.size).toBe(9.5);
    expect(fitName('', false).text).toBe('');
  });
});
