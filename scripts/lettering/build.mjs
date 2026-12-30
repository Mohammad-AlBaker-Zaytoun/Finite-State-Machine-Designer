// Draws the "Lamp Lettering" fonts into public/fonts and lists the characters they hold.
// Run: node scripts/lettering/build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { allGlyphs, DIGITS } from './glyphs.mjs';
import { horizontalSpan, outline, toGrid } from './outline.mjs';
import { packWoff2 } from './woff2.mjs';

const ROOT = new URL('../../', import.meta.url);
const SIDE_SPACE = 82;
const SUBSCRIPT = { scale: 0.6, drop: -150, space: 48 };

const middleOf = (def) => {
  const [from, to] = horizontalSpan(def);
  return (from + to) / 2;
};
const GLYPHS = allGlyphs(middleOf);

function sideSpace(char) {
  if (/[.,:;'!|]/.test(char)) return SIDE_SPACE + 4;
  if (/[AVWXYTvwxyz7/]/.test(char)) return SIDE_SPACE - 26;
  return SIDE_SPACE;
}

function drawGlyph(char, def, pen, monoAdvance, small = false) {
  const scale = small ? SUBSCRIPT.scale : 1;
  const drop = small ? SUBSCRIPT.drop : 0;
  const [from, to] = horizontalSpan(def);
  const width = (to - from) * scale;
  const space = small ? SUBSCRIPT.space : sideSpace(char);
  const advance = monoAdvance || Math.round(width + space * 2);
  const left = (monoAdvance ? (monoAdvance - width) / 2 : space) - from * scale;
  const contours = outline(def, small ? (pen / scale) * 0.8 : pen)
    .map((c) => c.map(([x, y]) => [x * scale + left, y * scale + drop]));
  return { code: char.codePointAt(0), contours: toGrid(contours), advance };
}

function buildFont({ file, pen, monoAdvance = 0, ...info }) {
  const missing = {
    code: null,
    contours: [[[60, 0], [60, 700], [440, 700], [440, 0]], [[120, 60], [380, 60], [380, 640], [120, 640]]],
    advance: 500,
  };
  const spaces = [0x20, 0xa0].map((code) => ({ code, contours: [], advance: monoAdvance || 270 }));
  const drawn = Object.entries(GLYPHS).map(([char, def]) => drawGlyph(char, def, pen, monoAdvance));
  const subscripts = Object.entries(DIGITS).map(([digit, def]) =>
    drawGlyph(String.fromCodePoint(0x2080 + +digit), def, pen, monoAdvance, true));
  const glyphs = [...spaces, ...drawn, ...subscripts].sort((a, b) => a.code - b.code);
  const data = packWoff2({ ...info, mono: monoAdvance > 0 }, [missing, ...glyphs]);
  writeFileSync(new URL(`public/fonts/${file}.woff2`, ROOT), data);
  console.log(`${file}.woff2  ${glyphs.length} characters, ${data.length} bytes`);
  return glyphs.map((g) => g.code);
}

mkdirSync(new URL('public/fonts/', ROOT), { recursive: true });
const codes = buildFont({ file: 'lamp-lettering-regular', family: 'Lamp Lettering', style: 'Regular', weight: 400, pen: 80 });
buildFont({ file: 'lamp-lettering-bold', family: 'Lamp Lettering', style: 'Bold', weight: 700, pen: 108 });
buildFont({ file: 'lamp-lettering-mono', family: 'Lamp Lettering Mono', style: 'Regular', weight: 400, pen: 80, monoAdvance: 640 });

const characters = codes.map((c) => String.fromCodePoint(c)).join('');
writeFileSync(
  new URL('src/ui/drawn-characters.ts', ROOT),
  `// Written by scripts/lettering/build.mjs: every character the drafting alphabet holds.\nexport const DRAWN_CHARACTERS =\n  ${JSON.stringify(characters)};\n`,
);
