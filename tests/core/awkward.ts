import { cleanMachine, sampleMachine, type Machine } from '../../src/core';
import { GREEK } from '../../src/core/text';
import { randomMachine, seeded } from './random';

const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

/** One state for each name, each with a loop that carries the same text. */
function named(names: string[]): Machine {
  const m = cleanMachine({
    states: names.map((name, i) => ({ id: String(i), name, x: (i % 5) * 160, y: Math.floor(i / 5) * 170, acc: i % 2 === 1 })),
    edges: names.map((label, i) => ({ from: String(i), to: String(i), label })),
    start: { id: '0', ang: Math.PI },
  });
  if (!m) throw new Error('not a machine');
  return m;
}

/** Machines whose labels try to break out of a file format. */
export const awkward = (): Record<string, Machine> => ({
  ends: sampleMachine('ends'),
  three: sampleMachine('three', true),
  aba: sampleMachine('aba'),
  gate: sampleMachine('gate'),
  ascii: named(Array.from({ length: 24 }, (_, i) => ascii.slice(i * 4, i * 4 + 4))),
  greek: named([...GREEK.values()]),
  hostile: named([
    '\\input{x}', '}\\end{', '%', '\\\\', '$$', '^^M', '#1', '--->', '``a\'\'', '</text>', '<script>', ']]>', '&amp;', '"/>',
    'a very long name indeed', '', 'S₁₀', 'é ü ñ', '¿¡', 'ß',
  ]),
  western: named(Array.from({ length: 23 }, (_, i) => String.fromCharCode(...[0, 1, 2, 3].map((n) => 0xa1 + i * 4 + n)))),
  random: randomMachine(seeded(77), 'nfa').machine,
});

/** Letters pdfLaTeX has no signs for. */
export const otherScripts = (): Machine => named(['بداية', 'نهاية', 'ب', 'Ж', 'S₁', 'β', 'ł', '→']);
