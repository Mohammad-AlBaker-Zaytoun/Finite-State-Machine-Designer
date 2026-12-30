import { arrowTip, bounds, edgeShape, fitName, seedOf, startShape, toPath, wobblyCircle } from './geometry';
import { letters } from './text';
import { R, type Machine, type Point } from './types';

export interface Drawing {
  svg: string;
  width: number;
  height: number;
}

const INK = '#0e1822';
const MARGIN = 18;
const NAMED: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' };

/** Text that is safe inside XML, whatever it holds. */
export const escapeXml = (text: string): string =>
  text
    .toWellFormed()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[<>&"']/g, (c) => NAMED[c] ?? c);

const line = (d: string): string =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;

const text = ([x, y]: Point, value: string, size: number): string =>
  `<text x="${x.toFixed(1)}" y="${(y + size * 0.34).toFixed(1)}" font-size="${size.toFixed(1)}" text-anchor="middle" fill="${INK}">${escapeXml(value)}</text>`;

const arrow = (points: readonly Point[]): string =>
  `${line(toPath(points))}<path d="${arrowTip(points)}" fill="${INK}"/>`;

/**
 * The machine as an SVG file, cut to its own size, on white. `fontCss` is an @font-face rule with
 * the lettering inside it, so the file looks the same anywhere. Null for an empty sheet.
 */
export function toSvg(m: Machine, fontCss = ''): Drawing | null {
  const box = bounds(m);
  if (!box) return null;
  const parts: string[] = [];
  for (const e of m.edges) {
    const { points, label } = edgeShape(m, e);
    parts.push(arrow(points));
    const read = letters(e.label).join(', ');
    if (read) parts.push(text(label, read, 21));
  }
  const start = startShape(m);
  if (start) parts.push(arrow(start.points), text(start.label, 'start', 18));
  for (const s of m.states) {
    const seed = seedOf(s.id);
    parts.push(line(wobblyCircle(s.x, s.y, R, seed)));
    if (s.acc) parts.push(line(wobblyCircle(s.x, s.y, R - 6.5, seed + 9, 0.2)));
    const name = fitName(s.name, s.acc);
    if (name.text) parts.push(text([s.x, s.y], name.text, name.size));
  }
  const width = Math.ceil(box.w + 2 * MARGIN);
  const height = Math.ceil(box.h + 2 * MARGIN);
  const x = (box.x - MARGIN).toFixed(1);
  const y = (box.y - MARGIN).toFixed(1);
  const style = fontCss ? `<style>${escapeXml(fontCss)}</style>` : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" font-family="'Lamp Lettering',sans-serif">` +
    `<title>${escapeXml(m.name)}</title>${style}<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#fff"/>${parts.join('')}</svg>`;
  return { svg, width, height };
}
