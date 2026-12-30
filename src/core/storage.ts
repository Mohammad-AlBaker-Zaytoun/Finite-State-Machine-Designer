import { cleanSheet, isObject } from './clean';
import { readLegacy } from './legacy';
import { blankMachine } from './machine';
import type { Machine, Sheet } from './types';

export const KEY = 'lamp-table';
/** Holds a saved sheet this version could not read, so it is never simply written over. */
export const RESCUE_KEY = 'lamp-table-unread';
/** Where the 2022 site kept its drawing. Only ever read. */
export const LEGACY_KEY = 'fsm';
const VERSION = 1;

export interface Saved extends Sheet {
  /** Plain sentences worth showing once. */
  notices: string[];
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Browsers may refuse storage altogether; even naming it can throw. */
function browserStore(): Store | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function read(store: Store, key: string): { text: string; value: unknown } | null {
  let text: string | null = null;
  try {
    text = store.getItem(key);
    return text ? { text, value: JSON.parse(text) as unknown } : null;
  } catch {
    return text ? { text, value: null } : null;
  }
}

/** What is stored right now, as it is, to notice when another tab has saved. */
export const savedText = (store: Store | null = browserStore()): string | null => (store && read(store, KEY)?.text) ?? null;

/** The sheet from last time, or the drawing left by the old site, or null. */
export function loadSaved(store: Store | null = browserStore()): Saved | null {
  if (!store) return null;
  const notices: string[] = [];

  const own = read(store, KEY);
  if (own) {
    const { value } = own;
    const sheet = isObject(value) && value.v === VERSION ? cleanSheet(value.machine, value.word) : null;
    if (sheet) return { ...sheet, notices };
    try {
      store.setItem(RESCUE_KEY, own.text);
    } catch {
      // Full or blocked: nothing more can be done for it.
    }
    notices.push('The sheet saved here last time could not be read.');
  }

  const old = readLegacy(read(store, LEGACY_KEY)?.value);
  if (old) {
    notices.push('Your drawing from the earlier version of this page was brought over.', ...old.notices);
    return { machine: old.machine, word: '', notices };
  }
  return notices.length ? { machine: blankMachine(), word: '', notices } : null;
}

/** False when the browser refused, because storage is full or blocked. */
export function save(machine: Machine, word: string, store: Store | null = browserStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(KEY, JSON.stringify({ v: VERSION, machine, word }));
    return true;
  } catch {
    return false;
  }
}
