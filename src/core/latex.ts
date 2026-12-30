import { bounds, edgeCurve, edgeShape, fitName } from './geometry';
import { findState } from './machine';
import { GREEK, letters, subscriptDigit } from './text';
import { EPS, R, type Machine, type Point } from './types';

/** Drawing units in a centimetre. */
const UNIT = 50;

/** Characters that mean something else to TeX, or print as something else in its usual font. */
const SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '%': '\\%',
  _: '\\_',
  '^': '\\textasciicircum{}',
  '~': '\\textasciitilde{}',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
  '|': '\\textbar{}',
  '"': '\\textquotedbl{}',
  // Braces stop pairs such as -- and '' from turning into one sign.
  '-': '-{}',
  "'": "'{}",
  '`': '\\textasciigrave{}',
  ',': ',{}',
  '!': '!{}',
  '?': '?{}',
  '…': '\\ldots{}',
  [EPS]: '$\\varepsilon$',
};

/** TeX has commands only for the Greek capitals that differ from Latin ones. */
const LATIN_TWINS: Record<string, string> = {
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
  ο: 'o',
};
const GREEK_NAMES = new Map([...GREEK].map(([name, letter]) => [letter, name]));

function escapeChar(char: string): string {
  const special = SPECIAL[char];
  if (special !== undefined) return special;
  const digit = subscriptDigit(char);
  if (digit !== null) return `$_{${digit}}$`;
  const twin = LATIN_TWINS[char];
  if (twin) return `$\\mathrm{${twin}}$`;
  const greekName = GREEK_NAMES.get(char);
  if (greekName) return `$\\${greekName}$`;
  if (/\s/.test(char)) return '~';
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001f\u007f-\u009f]/.test(char) ? '' : char;
}

/** Text that prints as itself in LaTeX and cannot act as a command. */
export const escapeTex = (text: string): string =>
  text
    .toWellFormed()
    // Runs of Arabic stay together, so that the letters join.
    .split(/(\p{sc=Arabic}[\p{sc=Arabic}\p{M}]*)/u)
    .map((part, i) => (i % 2 ? `\\arabicword{${part}}` : Array.from(part, escapeChar).join('')))
    .join('');

/** pdfLaTeX prints ASCII and Western accents. Other scripts need an engine that uses the computer's fonts. */
const needsOwnFont = (tex: string): boolean => /[^\n\u0020-\u007e\u00a1-\u00ff]/.test(tex);

const OTHER_SCRIPTS = String.raw`% Some letters here are outside pdfLaTeX's reach: compile this one with XeLaTeX.
\usepackage{fontspec}
\IfFontExistsTF{FreeSerif}{\setmainfont{FreeSerif}}{%
  \IfFontExistsTF{Arial}{\setmainfont{Arial}}{%
    \IfFontExistsTF{DejaVu Sans}{\setmainfont{DejaVu Sans}}{}}}
\newcommand{\arabicword}[1]{\mbox{\addfontfeatures{Script=Arabic}#1}}`;

const WESTERN = String.raw`\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}`;

/** A sheet as large as the drawing, with a little room for lettering that runs wider here. */
const paper = (size: number): string => (size / UNIT + 4).toFixed(1);

const degrees = (radians: number): number => Math.round((-radians * 180) / Math.PI);

/** The machine as a complete LaTeX document. The tikzpicture inside can be copied into another one. */
export function toTex(m: Machine): string | null {
  const box = bounds(m);
  if (!box) return null;
  const at = ([x, y]: Point): string =>
    `(${((x - box.x) / UNIT).toFixed(3)},${((box.y + box.h - y) / UNIT).toFixed(3)})`;
  const ids = new Map(m.states.map((s, i) => [s.id, `s${i}`]));
  const out: string[] = [];

  for (const s of m.states) {
    const name = fitName(s.name, s.acc);
    const id = ids.get(s.id) ?? '';
    out.push(`\\node[state${s.acc ? ',accept' : ''}] (${id}) at ${at([s.x, s.y])} {};`);
    const scale = name.size < 22 ? `[scale=${(name.size / 22).toFixed(2)}]` : '';
    if (name.text) out.push(`\\node${scale} at (${id}) {${escapeTex(name.text)}};`);
  }

  const first = findState(m, m.start?.id);
  if (m.start && first) {
    const tail: Point = [
      first.x + Math.cos(m.start.ang) * (R + 72),
      first.y + Math.sin(m.start.ang) * (R + 72),
    ];
    const facing = (((degrees(m.start.ang) + 180) % 360) + 360) % 360;
    out.push(`\\draw[->] ${at(tail)} node[anchor=${facing}] {start} -- (${ids.get(first.id) ?? ''});`);
  }

  for (const e of m.edges) {
    const curve = edgeCurve(m, e);
    if (!curve) continue;
    if (curve.kind === 'loop') {
      const { centre, radius, from, to } = curve;
      const begin: Point = [centre[0] + Math.cos(from) * radius, centre[1] + Math.sin(from) * radius];
      const a = degrees(from);
      out.push(`\\draw[->] ${at(begin)} arc[start angle=${a},end angle=${degrees(to)},radius=${radius / UNIT}cm];`);
    } else {
      // TikZ takes curves with two control points; these two draw exactly the same line.
      const toward = (p: Point): Point => [
        p[0] + ((curve.control[0] - p[0]) * 2) / 3,
        p[1] + ((curve.control[1] - p[1]) * 2) / 3,
      ];
      const { from, to } = curve;
      out.push(`\\draw[->] ${at(from)} .. controls ${at(toward(from))} and ${at(toward(to))} .. ${at(to)};`);
    }
    const read = letters(e.label).map(escapeTex).join(', ');
    if (read) out.push(`\\node at ${at(edgeShape(m, e).label)} {${read}};`);
  }

  const body = out.map((l) => `  ${l}`).join('\n');
  return `\\documentclass[12pt]{article}
${needsOwnFont(body) ? OTHER_SCRIPTS : WESTERN}
\\usepackage[paperwidth=${paper(box.w)}cm,paperheight=${paper(box.h)}cm,margin=1cm]{geometry}
\\usepackage{tikz}
\\pagestyle{empty}
\\begin{document}
\\centering
\\begin{tikzpicture}[>=latex,thick,
  state/.style={circle,draw,minimum size=1.2cm,inner sep=0pt},
  accept/.style={double,double distance=2pt}]
${body}
\\end{tikzpicture}
\\end{document}
`;
}
