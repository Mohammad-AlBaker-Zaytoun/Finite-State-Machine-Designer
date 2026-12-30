import { describe, expect, it } from 'vitest';
import {
  cleanMachine, decodeLink, encodeLink, fileName, fromJson, letters, LINK_LIMITS, loadSaved, sampleMachine, SAMPLES,
  save, shareLink, toJson, trace, type Machine,
} from '../../src/core';
import { bendFromArc } from '../../src/core/legacy';
import { KEY, LEGACY_KEY, RESCUE_KEY } from '../../src/core/storage';
import { below, randomMachine, seeded } from './random';

/** A machine without its ids, which are new after every reading. Angles to the half degree. */
function content(m: Machine) {
  const at = (id: string): number => m.states.findIndex((s) => s.id === id);
  const angle = (a: number): number => (Math.round((a * 720) / (2 * Math.PI)) + 720) % 720;
  return {
    ...m,
    states: m.states.map((s) => ({ ...s, id: '' })),
    edges: m.edges.map((e) => ({
      from: at(e.from),
      to: at(e.to),
      label: e.label,
      shape: e.from === e.to ? angle(e.ang) : e.bend,
    })),
    start: m.start && { at: at(m.start.id), ang: angle(m.start.ang) },
  };
}

function fakeStore(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}
const refusing = {
  getItem: (): string => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('full');
  },
};

describe('saving in the browser', () => {
  it('brings back the same sheet', () => {
    const store = fakeStore();
    const m = sampleMachine('ends');
    expect(save(m, '0101', store)).toBe(true);
    const back = loadSaved(store);
    expect(back?.word).toBe('0101');
    expect(back?.notices).toEqual([]);
    expect(back && content(back.machine)).toEqual(content(m));
  });

  it('survives a browser that refuses', () => {
    expect(save(sampleMachine('ends'), '', refusing)).toBe(false);
    expect(loadSaved(refusing)).toBeNull();
    expect(loadSaved(null)).toBeNull();
    expect(loadSaved(fakeStore())).toBeNull();
  });

  it.each(['{"v":1,"mach', 'null', '{"v":99,"machine":{}}', '[]'])('sets damaged data aside: %s', (text) => {
    const store = fakeStore({ [KEY]: text });
    expect(loadSaved(store)?.notices).toHaveLength(1);
    expect(store.data.get(RESCUE_KEY)).toBe(text);
  });
});

describe('drawings from the 2022 site', () => {
  // The shape its saveBackup() wrote, for a machine that accepts words ending in 01.
  const old = {
    nodes: [
      { x: 120, y: 300, text: 'S_0', isAcceptState: false },
      { x: 330, y: 300, text: '\\beta', isAcceptState: false },
      { x: 560, y: 300, text: '', isAcceptState: true },
    ],
    links: [
      { type: 'StartLink', node: 0, text: '', deltaX: -80, deltaY: 0 },
      { type: 'SelfLink', node: 0, text: '1', anchorAngle: -Math.PI / 2 },
      { type: 'Link', nodeA: 0, nodeB: 1, text: '0', lineAngleAdjust: 0, parallelPart: 0.5, perpendicularPart: 0 },
      { type: 'SelfLink', node: 1, text: '0', anchorAngle: 1 },
      { type: 'Link', nodeA: 1, nodeB: 2, text: '1', lineAngleAdjust: 0, parallelPart: 0.5, perpendicularPart: -40 },
      { type: 'Link', nodeA: 2, nodeB: 1, text: '0', lineAngleAdjust: 0, parallelPart: 0.5, perpendicularPart: -40 },
      { type: 'Link', nodeA: 2, nodeB: 0, text: '1', lineAngleAdjust: 0, parallelPart: 0.3, perpendicularPart: -100 },
    ],
  };
  const open = (value: unknown) => loadSaved(fakeStore({ [LEGACY_KEY]: JSON.stringify(value) }));

  it('come over whole and still work', () => {
    const text = JSON.stringify(old);
    const store = fakeStore({ [LEGACY_KEY]: text });
    const saved = loadSaved(store);
    if (!saved) throw new Error('nothing read');
    const { machine, notices } = saved;
    expect(notices).toEqual(['Your drawing from the earlier version of this page was brought over.']);
    expect(machine.states.map((s) => [s.name, s.x, s.y, s.acc])).toEqual([
      ['S₀', 120, 300, false], ['β', 330, 300, false], ['', 560, 300, true],
    ]);
    expect(machine.edges).toHaveLength(6);
    expect(machine.start?.ang).toBeCloseTo(Math.PI);
    expect(trace(machine, '1101')?.ok).toBe(true);
    expect(trace(machine, '0110')?.ok).toBe(false);
    expect(store.data.get(LEGACY_KEY)).toBe(text);
    // The new save wins from then on; the old one stays where it was.
    save(machine, '', store);
    expect(loadSaved(store)?.notices).toEqual([]);
    expect(store.data.get(LEGACY_KEY)).toBe(text);
  });

  it('keep the curve of every arrow', () => {
    const r = seeded(4);
    for (let i = 0; i < 500; i++) {
      const length = 80 + r() * 400;
      const along = 0.1 + r() * 0.8;
      const off = (r() - 0.5) * 200;
      const bend = bendFromArc(along, off, length);
      if (Math.abs(off) < 6 || Math.abs(bend) >= 500) continue;
      // The old point and the middle of the arc lie on one circle through both ends.
      const h = -bend;
      expect(Math.sign(h)).toBe(Math.sign(off));
      const centre = (h * h - (length / 2) ** 2) / (2 * h);
      const u = (along - 0.5) * length;
      expect(Math.abs(Math.hypot(u, off - centre) - Math.abs(h - centre))).toBeLessThan(2);
    }
  });

  it('say so when something cannot be kept as it was', () => {
    const result = open({
      nodes: old.nodes,
      links: [
        ...old.links,
        { type: 'StartLink', node: 1, text: 'go', deltaX: 0, deltaY: -80 },
        { type: 'Link', nodeA: 0, nodeB: 1, text: 'push', parallelPart: 0.5, perpendicularPart: 20 },
        { type: 'Link', nodeA: 0, nodeB: 9, text: 'x', parallelPart: 0.5, perpendicularPart: 0 },
      ],
    });
    const all = result?.notices.join(' ') ?? '';
    expect(all).toContain('2 start arrows, to S₀ and β');
    expect(all).toContain('“go”');
    expect(all).toContain('“push”');
    expect(all).toContain('1 damaged or extra part');
    const merged = result?.machine.edges.find((e) => e.label.includes('p'));
    expect(letters(merged?.label ?? '')).toEqual(['0', 'p', 'u', 's', 'h']);
  });

  it('say so when a name is cut or arrows are joined', () => {
    const result = open({
      nodes: [{ x: 0, y: 0, text: 'waiting for the lift '.repeat(5), isAcceptState: false }, old.nodes[1]],
      links: ['pop', 'z'].map((text) => (
        { type: 'Link', nodeA: 0, nodeB: 1, text, parallelPart: 0.5, perpendicularPart: 0 })),
    });
    const all = result?.notices.join(' ') ?? '';
    expect(all).toContain('“waiting for t…”');
    expect(all).toContain('are one arrow now');
    expect(result?.machine.edges.map((e) => e.label)).toEqual(['pop, z']);
  });

  it('an empty or broken old sheet is no sheet', () => {
    expect(open({ nodes: [], links: [] })).toBeNull();
    expect(open('')).toBeNull();
    expect(open({ nodes: 'x' })).toBeNull();
    expect(open({ nodes: [null], links: [null, 5] })?.machine.states).toEqual([]);
  });
});

describe('share links', () => {
  it('are short', () => {
    const lengths = SAMPLES.filter((s) => s.key !== 'blank').map((s) => encodeLink(sampleMachine(s.key), s.word).length);
    expect(Math.max(...lengths)).toBeLessThan(260);
    const plain = { ...sampleMachine('ends'), note: '', tests: [] };
    expect(encodeLink(plain, '').length).toBeLessThan(100);
  });

  it('bring back 2,000 random machines', () => {
    const r = seeded(6);
    for (let i = 0; i < 2000; i++) {
      const { machine, word } = randomMachine(r, 'nfa');
      machine.name = 'Ünïcode 😀 “x”';
      machine.tests = [word.join(''), ''];
      const back = decodeLink(encodeLink(machine, word.join('')));
      expect(back?.word).toBe(word.join(''));
      expect(back && content(back.machine)).toEqual(content(machine));
    }
  });

  it('refuse a machine that would be slow to open, and never promise a link that will not open', () => {
    const row = (states: number, edges: number, label: (i: number) => string): Machine => ({
      ...sampleMachine('blank'),
      states: Array.from({ length: states }, (_, i) => ({ id: `s${i}`, name: `room ${i}`, x: (i % 15) * 120, y: i * 8, acc: false })),
      edges: Array.from({ length: edges }, (_, i) => ({
        id: `e${i}`, from: `s${i % states}`, to: `s${(i + Math.floor(i / states)) % states}`, label: label(i), bend: 0, ang: 0,
      })),
    });
    const { states, edges, characters } = LINK_LIMITS;
    const usual = (i: number): string => `${i % 10}, a`;
    const fair = shareLink(row(states, edges, usual), '01');
    expect(decodeLink(fair ?? '')?.machine.edges).toHaveLength(edges);
    for (const large of [
      row(states + 1, 1, usual),
      row(states, edges + 1, usual),
      row(40, 200, () => 'a, b, c, d, e, f, '.repeat(5)),
      row(20, characters, (i) => String.fromCodePoint(0x4e00 + i)),
    ]) {
      expect(shareLink(large, '')).toBeNull();
      expect(decodeLink(encodeLink(large, ''))).toBeNull();
    }
  });

  it('refuse anything cut, changed or made up, without failing', () => {
    const link = encodeLink(sampleMachine('ends'), '01');
    for (let i = 3; i < link.length; i++) expect(decodeLink(link.slice(0, i))).toBeNull();
    const r = seeded(8);
    const symbols = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let changed = 0;
    let made = 0;
    for (let i = 0; i < 20_000; i++) {
      const at = 3 + below(r, link.length - 4);
      const char = symbols[below(r, 64)] ?? 'A';
      if (char !== link[at] && decodeLink(link.slice(0, at) + char + link.slice(at + 1))) changed++;
      const noise = Array.from({ length: below(r, 60) }, () => symbols[below(r, 64)]).join('');
      if (decodeLink(`#m=${noise}`)) made++;
    }
    expect({ changed, made }).toEqual({ changed: 0, made: 0 });
    for (const bad of ['', '#m=', '#x=1', '#m=%%%', `#m=${'A'.repeat(2_000_000)}`]) expect(decodeLink(bad)).toBeNull();
  });
});

describe('machine files', () => {
  it('open again', () => {
    const m = sampleMachine('gate');
    const back = fromJson(toJson(m, 'cp'));
    expect(back?.word).toBe('cp');
    expect(back && content(back.machine)).toEqual(content(m));
    for (const bad of ['', '{}', 'null', '{"machine":5}', '[1]']) expect(fromJson(bad)).toBeNull();
  });

  it('get a safe name', () => {
    const named = (name: string) => fileName({ ...sampleMachine('ends'), name });
    expect(named('Ends in 01')).toBe('ends-in-01');
    expect(named('../../etc: x?')).toBe('etc-x');
    expect(named('آلة')).toBe('آلة');
    expect(named('***')).toBe('machine');
    expect(named('CON')).toBe('machine-con');
  });
});

describe('cleaning', () => {
  it('keeps the direction of a loop that was turned many times', () => {
    const m = sampleMachine('ends');
    const [loop] = m.edges;
    if (loop) loop.ang = -Math.PI / 2 + 30 * (Math.PI / 8);
    expect(cleanMachine(m)?.edges[0]?.ang).toBeCloseTo((-3 * Math.PI) / 4);
  });

  it('repairs hostile input', () => {
    const m = cleanMachine({
      name: 5,
      states: [
        { id: 'a', name: 'x\u202Ey\u0000z'.padEnd(500, '!'), x: 1e99, y: NaN, acc: 'yes' },
        { id: 'a', name: 'twin' },
        null,
        { id: '__proto__', name: '<img onerror=1>' },
      ],
      edges: [{ from: 'a', to: '__proto__', label: 7, bend: '9' }, { from: 'a', to: 'nowhere' }, 3],
      start: { id: 'nowhere' },
      tests: [1, 'ok', {}],
    });
    expect(m?.name).toBe('Untitled machine');
    expect(m?.states).toHaveLength(2);
    expect(m?.states[0]).toMatchObject({ x: 20000, y: 0, acc: false });
    expect(m?.states[0]?.name.startsWith('xyz!')).toBe(true);
    expect(m?.states[0]?.name).toHaveLength(64);
    expect(m?.edges).toHaveLength(1);
    expect(m?.start).toBeNull();
    expect(m?.tests).toEqual(['ok']);
    expect(cleanMachine({ states: {} })).toBeNull();
  });
});
