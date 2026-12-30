import { cleanSheet } from './clean';
import { usualName } from './text';
import type { Machine, Sheet } from './types';

/*
 * A link holds the whole machine as a short run of bytes, written as base64url after "#m=".
 * Numbers take as many bytes as they need, seven bits in each. Layout:
 *   version, check (2 bytes), title, note, word, tests, states, edges, start
 * The usual names S₀, S₁ and so on cost one byte.
 */

const VERSION = 1;
const PREFIX = '#m=';
/**
 * Far more than a drawing needs, and little enough that any link opens at once. Rare characters
 * count because the browser looks for a font for each one, which is by far the slowest part.
 */
export const LINK_LIMITS = { length: 12_000, states: 150, edges: 400, characters: 300 };
/** Half degrees, so every angle that lines up is kept exactly. */
const ANGLE_STEPS = 720;
const TURN = Math.PI * 2;

/** Two bytes that change when the link was cut or mistyped. */
function checkOf(bytes: ArrayLike<number>, from: number): number {
  let v = 0x1d0f;
  for (let i = from; i < bytes.length; i++) v = (v * 31 + (bytes[i] ?? 0) + 1) & 0xffff;
  return v;
}

class Writer {
  readonly bytes: number[] = [];

  whole(n: number): void {
    let left = n;
    while (left > 127) {
      this.bytes.push((left % 128) | 128);
      left = Math.floor(left / 128);
    }
    this.bytes.push(left);
  }

  signed(n: number): void {
    const v = Math.round(n);
    this.whole(v < 0 ? -v * 2 - 1 : v * 2);
  }

  angle(a: number): void {
    this.whole(Math.round((((a % TURN) + TURN) % TURN) / TURN * ANGLE_STEPS) % ANGLE_STEPS);
  }

  text(s: string, extra = 0): void {
    const raw = new TextEncoder().encode(s);
    this.whole(raw.length + extra);
    for (const b of raw) this.bytes.push(b);
  }
}

class Reader {
  private at = 0;

  constructor(private readonly bytes: Uint8Array) {}

  get done(): boolean {
    return this.at === this.bytes.length;
  }

  byte(): number {
    const b = this.bytes[this.at++];
    if (b === undefined) throw new RangeError('The link ends too early.');
    return b;
  }

  whole(max = 1e6): number {
    let n = 0;
    for (let place = 1; ; place *= 128) {
      const b = this.byte();
      n += (b & 127) * place;
      if (n > max) throw new RangeError('The link holds a number that is too large.');
      if (b < 128) return n;
      if (place > max) throw new RangeError('The link holds a number that is too long.');
    }
  }

  signed(): number {
    const v = this.whole();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }

  angle(): number {
    const a = (this.whole(ANGLE_STEPS) / ANGLE_STEPS) * TURN;
    return a > Math.PI ? a - TURN : a;
  }

  text(length = this.whole()): string {
    if (this.at + length > this.bytes.length) throw new RangeError('The link ends too early.');
    const raw = this.bytes.subarray(this.at, this.at + length);
    this.at += length;
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  }

  many<T>(read: (i: number) => T): T[] {
    const count = this.whole();
    if (count > this.bytes.length) throw new RangeError('The link promises more than it holds.');
    return Array.from({ length: count }, (_, i) => read(i));
  }
}

const toBase64 = (bytes: number[]): string => {
  let raw = '';
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The part of a link after the page's address: "#m=…". */
export function encodeLink(m: Machine, word: string): string {
  const w = new Writer();
  w.text(m.name);
  w.text(m.note);
  w.text(word);
  w.whole(m.tests.length);
  for (const t of m.tests) w.text(t);

  const position = new Map(m.states.map((s, i) => [s.id, i]));
  w.whole(m.states.length);
  m.states.forEach((s, i) => {
    // 0 stands for the usual name; other names say their length plus one.
    if (s.name === usualName(i)) w.whole(0);
    else w.text(s.name, 1);
    // The accept mark shares a number with x.
    const x = Math.round(s.x);
    w.whole((x < 0 ? -x * 2 - 1 : x * 2) * 2 + (s.acc ? 1 : 0));
    w.signed(s.y);
  });

  const edges = m.edges.filter((e) => position.has(e.from) && position.has(e.to));
  w.whole(edges.length);
  for (const e of edges) {
    w.whole(position.get(e.from) ?? 0);
    w.whole(position.get(e.to) ?? 0);
    w.text(e.label);
    if (e.from === e.to) w.angle(e.ang);
    else w.signed(e.bend);
  }

  const start = m.start ? position.get(m.start.id) : undefined;
  w.whole(start === undefined ? 0 : start + 1);
  if (start !== undefined && m.start) w.angle(m.start.ang);

  const check = checkOf(w.bytes, 0);
  return PREFIX + toBase64([VERSION, check >> 8, check & 255, ...w.bytes]);
}

interface Contents {
  name: string;
  note: string;
  tests: readonly string[];
  states: readonly { name: string }[];
  edges: readonly { label: string }[];
}

function fitsLink(m: Contents, word: string): boolean {
  const texts = [m.name, m.note, word, ...m.tests, ...m.states.map((s) => s.name), ...m.edges.map((e) => e.label)];
  return m.states.length <= LINK_LIMITS.states
    && m.edges.length <= LINK_LIMITS.edges
    && new Set(texts.join('')).size <= LINK_LIMITS.characters;
}

/** A link that is sure to open again, or null when the machine is too large for one. */
export function shareLink(machine: Machine, word: string): string | null {
  const link = encodeLink(machine, word);
  return link.length <= LINK_LIMITS.length && fitsLink(machine, word) ? link : null;
}

/** Whether an address says it carries a machine, readable or not. */
export const hasLink = (hash: string): boolean => hash.startsWith(PREFIX);

/** Reads a link. Null for anything that is not a complete, undamaged machine of a fair size. Stores nothing. */
export function decodeLink(hash: string): Sheet | null {
  if (!hasLink(hash) || hash.length > LINK_LIMITS.length) return null;
  try {
    const bytes = fromBase64(hash.slice(PREFIX.length));
    const r = new Reader(bytes);
    if (r.byte() !== VERSION) return null;
    if (r.byte() * 256 + r.byte() !== checkOf(bytes, 3)) return null;

    const name = r.text();
    const note = r.text();
    const word = r.text();
    const tests = r.many(() => r.text());
    const states = r.many((i) => {
      const length = r.whole();
      const stateName = length ? r.text(length - 1) : usualName(i);
      const packed = r.whole();
      const x = Math.floor(packed / 2);
      return { id: String(i), name: stateName, acc: packed % 2 === 1, x: x % 2 ? -(x + 1) / 2 : x / 2, y: r.signed() };
    });
    const edges = r.many(() => {
      const from = r.whole();
      const to = r.whole();
      const label = r.text();
      const shape = from === to ? { ang: r.angle() } : { bend: r.signed() };
      return { from: String(from), to: String(to), label, ...shape };
    });
    const startAt = r.whole();
    const start = startAt ? { id: String(startAt - 1), ang: r.angle() } : null;
    if (!r.done) return null;
    const machine = { name, note, states, edges, start, tests };
    return fitsLink(machine, word) ? cleanSheet(machine, word) : null;
  } catch {
    return null;
  }
}
