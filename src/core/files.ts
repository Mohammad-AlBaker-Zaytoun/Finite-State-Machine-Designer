import { cleanSheet, isObject } from './clean';
import { readLegacy } from './legacy';
import type { Machine, Sheet } from './types';

/** In bytes. Far more than the largest drawing needs. */
export const LARGEST_FILE = 2_000_000;

export const toJson = (m: Machine, word: string): string =>
  `${JSON.stringify({ kind: 'finite-state-machine', v: 1, machine: m, word }, null, 1)}\n`;

/** Reads a machine file. Null when it is something else. */
export function fromJson(text: string): Sheet | null {
  if (text.length > LARGEST_FILE) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (!isObject(value)) return null;
    const own = cleanSheet(value.machine, value.word);
    if (own) return own;
    const old = readLegacy(value);
    return old && { machine: old.machine, word: '' };
  } catch {
    return null;
  }
}

/** Names Windows keeps for itself. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;

/** The machine's name as a file name, without the ending. */
export function fileName(m: Machine): string {
  const name = m.name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return !name || RESERVED.test(name) ? `machine${name ? `-${name}` : ''}` : name;
}
