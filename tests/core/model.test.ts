import { describe, expect, it } from 'vitest';
import {
  addState, blankMachine, checks, describe as sentences, findEdge, History, letters, LIMITS, link, pretty,
  removeItem, sampleMachine, transitionTable, type Machine,
} from '../../src/core';
import { below, seeded } from './random';

const texts = (m: Machine): string[] => checks(m).map((c) => c.text);

describe('labels', () => {
  it('writes subscripts and Greek', () => {
    expect(pretty('S_1')).toBe('S₁');
    expect(pretty('q_1_0')).toBe('q₁₀');
    expect(pretty('\\beta \\Beta \\Omega_2')).toBe('β Β Ω₂');
    expect(pretty('\\betamax')).toBe('βmax');
    expect(pretty('\\nothing _x')).toBe('\\nothing _x');
  });

  it('reads each character once', () => {
    expect(letters('0, 1,0')).toEqual(['0', '1']);
    expect(letters('\\alpha\\epsilon')).toEqual(['α', 'ε']);
    expect(letters(' , ')).toEqual([]);
    expect(letters('😀a')).toEqual(['😀', 'a']);
  });
});

describe('editing', () => {
  it('names states in order and makes the first one the start', () => {
    const m = blankMachine();
    const states = Array.from({ length: 12 }, (_, i) => addState(m, i * 100, 0));
    expect(m.states.map((s) => s.name).join(' ')).toBe('S₀ S₁ S₂ S₃ S₄ S₅ S₆ S₇ S₈ S₉ S₁₀ S₁₁');
    expect(m.start?.id).toBe(states[0]?.id);
    removeItem(m, states[3]?.id ?? '');
    expect(addState(m, 0, 500)?.name).toBe('S₃');
  });

  it('never leaves two states on top of each other', () => {
    const r = seeded(5);
    const m = blankMachine();
    for (let i = 0; i < 150; i++) addState(m, below(r, 400), below(r, 300));
    let closest = Infinity;
    for (const a of m.states) {
      for (const b of m.states) if (a !== b) closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y));
    }
    expect(closest).toBeGreaterThan(70);
  });

  it('keeps one arrow each way and takes a state away with its arrows', () => {
    const m = blankMachine();
    const a = addState(m, 0, 0)?.id ?? '';
    const b = addState(m, 200, 0)?.id ?? '';
    const there = link(m, a, b);
    expect(link(m, a, b)).toEqual({ edge: there?.edge, existed: true });
    link(m, b, a);
    link(m, a, a);
    expect(m.edges).toHaveLength(3);
    expect(link(m, a, 'gone')).toBeNull();
    removeItem(m, a);
    expect(m).toMatchObject({ edges: [], start: null });
    expect(m.states).toHaveLength(1);
  });

  it('stops at a full sheet instead of failing', () => {
    const m = blankMachine();
    m.states = Array.from({ length: LIMITS.states }, (_, i) => ({ id: String(i), name: '', x: i * 100, y: 0, acc: false }));
    expect(addState(m, 0, 0)).toBeNull();
  });
});

describe('undo and redo', () => {
  it('walks back and forward through a random session exactly', () => {
    const r = seeded(9);
    const m = blankMachine();
    const h = new History(m);
    const seen = [structuredClone(m)];
    for (let i = 0; i < 120; i++) {
      const pick = (): string => m.states[below(r, m.states.length)]?.id ?? '';
      if (r() < 0.4 || !m.states.length) addState(m, below(r, 900), below(r, 900));
      else if (r() < 0.7) link(m, pick(), pick());
      else removeItem(m, pick());
      if (h.commit(m)) seen.push(structuredClone(m));
    }
    for (let i = seen.length - 2; i >= 0; i--) expect(h.undo()).toEqual(seen[i]);
    expect(h.undo()).toBeNull();
    expect(h.canUndo).toBe(false);
    for (let i = 1; i < seen.length; i++) expect(h.redo()).toEqual(seen[i]);
    expect(h.redo()).toBeNull();
  });

  it('forgets the future after a new change, ignores empty steps, and can amend', () => {
    const m = blankMachine();
    const h = new History(m);
    expect(h.commit(m)).toBe(false);
    addState(m, 0, 0);
    h.commit(m);
    const back = h.undo();
    if (!back) throw new Error('nothing to undo');
    expect(h.canRedo).toBe(true);
    back.tests = ['01'];
    h.amend(back);
    expect(h.canRedo).toBe(true);
    addState(back, 5, 5);
    h.commit(back);
    expect(h.canRedo).toBe(false);
    expect(h.undo()?.tests).toEqual(['01']);
  });
});

describe('checks', () => {
  it('praises only complete machines', () => {
    expect(checks(sampleMachine('ends'))).toEqual([
      { kind: 'good', text: 'Complete: every state has exactly one arrow for each letter.' },
    ]);
    expect(checks(blankMachine())[0]?.kind).toBe('info');
  });

  it('finds what is missing', () => {
    const m = sampleMachine('ends');
    m.start = null;
    for (const s of m.states) s.acc = false;
    expect(texts(m)).toEqual(expect.arrayContaining([
      'No start state. Select a state and press Start.',
      'No accept state, so every word is rejected.',
    ]));

    const gap = sampleMachine('ends');
    gap.edges = gap.edges.filter((e) => e.id !== 'bb');
    expect(checks(gap)).toEqual([{ kind: 'info', text: 'S₁ has no arrow for 0. A word stops there.', id: 'b' }]);

    const cut = sampleMachine('ends');
    const toB = findEdge(cut, 'ab');
    if (toB) toB.label = '';
    expect(texts(cut)).toEqual(expect.arrayContaining([
      'The arrow from S₀ to S₁ has no letter.',
      'S₁ cannot be reached from the start.',
      'S₂ cannot be reached from the start.',
    ]));
  });

  it('notices double arrows and ε', () => {
    expect(texts(sampleMachine('aba'))).toEqual(['Not deterministic: q₀ has more than one arrow for a. The ring splits.']);
    const m = sampleMachine('ends');
    const e = findEdge(m, 'ab');
    if (e) e.label = '0, \\epsilon';
    expect(texts(m)).toEqual(['Not deterministic: it has ε arrows. The ring splits.']);
  });
});

describe('table and description', () => {
  it('lists every letter for every state', () => {
    const table = transitionTable(sampleMachine('aba'));
    expect(table?.columns).toEqual(['a', 'b']);
    expect(table?.rows.map((row) => row.cells.map((c) => c.targets.join('+')))).toEqual([
      ['q₀+q₁', 'q₀'], ['', 'q₂'], ['q₃', ''], ['q₃', 'q₃'],
    ]);
    expect(table?.rows.map((row) => row.isStart)).toEqual([true, false, false, false]);
  });

  it('puts ε last', () => {
    const m = sampleMachine('aba');
    const e = findEdge(m, 'cd');
    if (e) e.label = 'ε, a, ω';
    expect(transitionTable(m)?.columns).toEqual(['a', 'b', 'ω', 'ε']);
  });

  it('stays quick and short on the largest machine a link can hold', () => {
    const m = blankMachine();
    m.states = Array.from({ length: LIMITS.states }, (_, i) => ({ id: `s${i}`, name: `S${i}`, x: i * 80, y: 0, acc: false }));
    m.edges = Array.from({ length: LIMITS.edges }, (_, i) => ({
      id: `e${i}`, from: `s${i % LIMITS.states}`, to: `s${Math.floor(i / LIMITS.states)}`, bend: 0, ang: 0,
      label: String.fromCodePoint(...Array.from({ length: 40 }, (_, j) => 0x4e00 + ((i * 40 + j) % 20_000))),
    }));
    m.start = { id: 's0', ang: 0 };
    const began = performance.now();
    expect(transitionTable(m)).toBeNull();
    expect(Math.max(...texts(m).map((t) => t.length))).toBeLessThan(200);
    expect(performance.now() - began).toBeLessThan(4000);
  });

  it('describes the drawing', () => {
    expect(sentences(sampleMachine('gate'))).toEqual([
      '2 states and 4 arrows.', 'It starts in Locked.', 'It accepts in Locked.',
      'From Locked: p to itself; c to Open.', 'From Open: p to Locked; c to itself.',
    ]);
  });
});
