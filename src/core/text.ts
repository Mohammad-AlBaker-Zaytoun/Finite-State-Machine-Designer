const LOWER = [
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu',
  'nu', 'xi', 'omicron', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega',
];
const LOWER_LETTERS = Array.from('αβγδεζηθικλμνξοπρστυφχψω');

/** Name without the backslash ("beta", "Beta") to letter. */
export const GREEK: ReadonlyMap<string, string> = new Map(
  LOWER.flatMap((name, i): [string, string][] => {
    const letter = LOWER_LETTERS[i] ?? '';
    return [
      [name, letter],
      [name.charAt(0).toUpperCase() + name.slice(1), letter.toUpperCase()],
    ];
  }),
);

const GREEK_COMMAND = new RegExp(`\\\\(${[...GREEK.keys()].join('|')})`, 'g');

/** "\beta" becomes "β". Unknown commands stay as they are. */
export const greek = (text: string): string =>
  text.replace(GREEK_COMMAND, (whole, name: string) => GREEK.get(name) ?? whole);

const FIRST_SUBSCRIPT = 0x2080;

/** "S_1" becomes "S₁" and "\beta" becomes "β". */
export const pretty = (text: string): string =>
  greek(text).replace(/_([0-9])/g, (_, digit: string) => String.fromCodePoint(FIRST_SUBSCRIPT + Number(digit)));

/** S₀, S₁, S₂ and so on. */
export const usualName = (i: number): string => pretty(`S${String(i).replace(/\d/g, '_$&')}`);

/** 0 to 9 when the character is a small lowered digit, otherwise null. */
export function subscriptDigit(char: string): number | null {
  const digit = (char.codePointAt(0) ?? 0) - FIRST_SUBSCRIPT;
  return digit >= 0 && digit <= 9 ? digit : null;
}

const CACHE_SIZE = 500;
const cache = new Map<string, readonly string[]>();

/** The symbols an arrow reads: every character once, without commas and spaces. */
export function letters(label: string): readonly string[] {
  let found = cache.get(label);
  if (!found) {
    found = [...new Set(Array.from(greek(label).normalize('NFC')).filter((c) => c !== ',' && !/\s/.test(c)))];
    if (cache.size >= CACHE_SIZE) cache.clear();
    cache.set(label, found);
  }
  return found;
}

/** The symbols of a word, in order. Accented letters count as one symbol however they were typed. */
export const wordLetters = (word: string): string[] => Array.from(word.normalize('NFC'));

/** Makes a blank visible. */
export const show = (char: string): string => (/\s/.test(char) ? '␣' : char);

/** ["a", "b", "c"] becomes "a, b and c". */
export const list = (items: readonly string[], word = 'and'): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1) ?? ''}`;

export function shorten(text: string, max = 14): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
}

/** Control characters, and marks that reverse the reading direction of the text after them. */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;

/** Text from outside: no hidden marks, no broken characters, at most `max` characters. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  // Cut first, so that a huge string costs nothing; one character is at most two units.
  const text = value.slice(0, max * 2 + 100).toWellFormed().replace(UNSAFE, '');
  return Array.from(text).slice(0, max).join('');
}

