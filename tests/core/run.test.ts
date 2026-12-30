import { describe, expect, it } from 'vitest';
import { blankMachine, EPS, sampleMachine, trace, type Machine } from '../../src/core';
import { randomMachine, seeded, type Move } from './random';

/**
 * A second opinion that shares nothing with the app: a plain walk over (state, letters read) pairs.
 * `reached[i]` holds the states possible after i letters.
 */
function walk(moves: Move[], start: number, word: string[]): Set<number>[] {
  const reached = Array.from({ length: word.length + 1 }, () => new Set<number>());
  const todo: [number, number][] = [[start, 0]];
  while (todo.length) {
    const [state, read] = todo.pop() ?? [0, 0];
    const here = reached[read];
    if (!here || here.has(state)) continue;
    here.add(state);
    for (const [from, to, symbol] of moves) {
      if (from !== state) continue;
      if (symbol === EPS) todo.push([to, read]);
      else if (symbol === word[read]) todo.push([to, read + 1]);
    }
  }
  return reached;
}

/** What the rings on screen do, played from the phases alone. */
function play(m: Machine, frames: NonNullable<ReturnType<typeof trace>>['frames']): void {
  let rings = new Set<string>();
  for (const frame of frames) {
    for (const phase of frame.phases) {
      for (const id of [...phase.stay, ...phase.drop]) expect(rings).toContain(id);
      const next = new Set(phase.stay);
      for (const id of phase.move) {
        const edge = m.edges.find((e) => e.id === id);
        if (edge) expect(rings).toContain(edge.from);
        next.add(edge?.to ?? m.start?.id ?? '');
      }
      rings = next;
    }
    expect(rings).toEqual(frame.at);
  }
}

describe('running words', () => {
  it.each(['dfa', 'nfa'] as const)('agrees with a separate checker on 10,000 random %s runs', (kind) => {
    const r = seeded(kind === 'dfa' ? 11 : 22);
    const names = (ids: Iterable<string>): string => [...ids].sort().join();
    const wrong: string[] = [];
    let accepted = 0;
    let stuck = 0;
    for (let i = 0; i < 10_000; i++) {
      const { machine, moves, accepting, start, word } = randomMachine(r, kind);
      const expected = walk(moves, start, word);
      const run = trace(machine, word.join(''));
      if (!run) throw new Error('no run');
      const ok = [...(expected.at(-1) ?? [])].some((s) => accepting.has(s));
      const firstEmpty = expected.findIndex((s) => s.size === 0);
      const sameStates = run.frames.every((f, n) => names(f.at) === names([...(expected[n] ?? [])].map((s) => `q${s}`)));
      // One plain comparison for each run: calling expect() for every letter takes seconds.
      if (run.ok !== ok || !sameStates || run.stuck !== (firstEmpty === -1 ? -1 : firstEmpty - 1)) {
        wrong.push(`run ${i}: "${word.join('')}"`);
      }
      if (i % 10 === 0) play(machine, run.frames);
      if (ok) accepted++;
      if (run.stuck >= 0) stuck++;
    }
    expect(wrong).toEqual([]);
    // The random machines must exercise every outcome.
    expect(accepted).toBeGreaterThan(1000);
    expect(stuck).toBeGreaterThan(100);
  }, 30_000);

  it.each([
    ['ends', /^[01]*01$/, '01'],
    ['aba', /aba/, 'ab'],
  ] as const)('sample "%s" matches its description on every word up to 9 letters', (key, rule, symbols) => {
    const m = sampleMachine(key);
    for (let length = 0; length <= 9; length++) {
      for (let n = 0; n < 2 ** length; n++) {
        const word = Array.from({ length }, (_, i) => symbols[(n >> i) & 1]).join('');
        expect(trace(m, word)?.ok, word).toBe(rule.test(word));
      }
    }
  });

  it('sample "three" divides by three', () => {
    for (let n = 0; n < 600; n++) expect(trace(sampleMachine('three'), n.toString(2))?.ok).toBe(n % 3 === 0);
  });

  it('gives the reason', () => {
    const ends = sampleMachine('ends');
    expect(trace(ends, '01')?.why).toBe('“01” ends in S₂');
    expect(trace(ends, '')?.why).toBe('Ends in S₀, not an accept state');
    expect(trace(ends, '0x1')).toMatchObject({ ok: false, stuck: 1, why: 'No arrow for “x” out of S₁' });
    expect(trace(sampleMachine('three'), '')?.why).toBe('The empty word ends in r₀');
    expect(trace(sampleMachine('aba'), 'ab')?.why).toBe('Ends in q₀ and q₂, neither an accept state');
    expect(trace(ends, '0 1')?.why).toBe('No arrow for “␣” out of S₁');
  });

  it('never reads ε as a letter, and ends on loops of ε', () => {
    const m = blankMachine();
    m.states.push({ id: 'a', name: 'A', x: 0, y: 0, acc: false }, { id: 'b', name: 'B', x: 100, y: 0, acc: true });
    m.edges.push(
      { id: '1', from: 'a', to: 'b', label: '\\epsilon', bend: 0, ang: 0 },
      { id: '2', from: 'b', to: 'a', label: 'ε', bend: 0, ang: 0 },
    );
    m.start = { id: 'a', ang: 0 };
    expect(trace(m, '')?.ok).toBe(true);
    expect(trace(m, 'ε')?.ok).toBe(false);
    expect(trace(m, 'ε')?.why).toContain('stands for no letter');
  });

  it('has nothing to run without a start state', () => {
    expect(trace(blankMachine(), 'a')).toBeNull();
  });

  it('treats an accented letter the same however it was typed', () => {
    const m = sampleMachine('ends');
    const loop = m.edges[0];
    if (loop) loop.label = 'e\u0301';
    expect(trace(m, '\u00e9')?.stuck).toBe(-1);
    expect(trace(m, 'e\u0301')?.letters).toEqual(['\u00e9']);
  });
});
