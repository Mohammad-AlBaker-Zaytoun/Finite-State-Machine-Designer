// Packs outlines into a TrueType font and wraps it as WOFF2, without any font library.
import { brotliCompressSync, constants } from 'node:zlib';

const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const words = (...values) => Buffer.concat(values.map(u16));
const join = (...parts) => Buffer.concat(parts);
const pad4 = (b) => (b.length % 4 ? join(b, Buffer.alloc(4 - (b.length % 4))) : b);
const powerBelow = (n) => 2 ** Math.floor(Math.log2(n));

/** One entry of the glyf table: contours of on-curve points, stored as deltas. */
function encodeGlyph(contours, box) {
  const points = contours.flat();
  const flags = [];
  const xs = [];
  const ys = [];
  let px = 0;
  let py = 0;
  const push = (delta, list, shortBit, sameBit) => {
    if (!delta) return sameBit;
    if (Math.abs(delta) < 256) {
      list.push(Buffer.from([Math.abs(delta)]));
      return shortBit | (delta > 0 ? sameBit : 0);
    }
    list.push(u16(delta));
    return 0;
  };
  for (const [x, y] of points) {
    flags.push(1 | push(x - px, xs, 2, 16) | push(y - py, ys, 4, 32));
    [px, py] = [x, y];
  }
  flags[0] |= 64; // contours overlap
  let end = -1;
  const ends = contours.map((c) => (end += c.length));
  return pad4(join(words(contours.length, ...box), words(...ends), u16(0), Buffer.from(flags), ...xs, ...ys));
}

function glyphTables(glyphs) {
  const glyf = [];
  const loca = [0];
  const hmtx = [];
  const font = { x0: 0, y0: 0, x1: 0, y1: 0, points: 0, contours: 0, advance: 0 };
  let offset = 0;
  for (const { contours, advance } of glyphs) {
    let data = Buffer.alloc(0);
    let left = 0;
    if (contours.length) {
      const points = contours.flat();
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      left = box[0];
      font.x0 = Math.min(font.x0, box[0]);
      font.y0 = Math.min(font.y0, box[1]);
      font.x1 = Math.max(font.x1, box[2]);
      font.y1 = Math.max(font.y1, box[3]);
      font.points = Math.max(font.points, points.length);
      font.contours = Math.max(font.contours, contours.length);
      data = encodeGlyph(contours, box);
    }
    glyf.push(data);
    loca.push((offset += data.length));
    hmtx.push(words(advance, left));
    font.advance = Math.max(font.advance, advance);
  }
  return { glyf: join(...glyf), loca: join(...loca.map(u32)), hmtx: join(...hmtx), font };
}

/** Character map, format 4: runs of neighbouring characters. */
function characterMap(glyphs) {
  const runs = [];
  glyphs.forEach(({ code }, index) => {
    if (code === null) return;
    const last = runs.at(-1);
    if (last && last.end === code - 1 && last.glyph + (code - last.start) === index) last.end = code;
    else runs.push({ start: code, end: code, glyph: index });
  });
  runs.push({ start: 0xffff, end: 0xffff, glyph: 0 });
  const p = powerBelow(runs.length);
  const body = join(
    words(runs.length * 2, p * 2, Math.log2(p), (runs.length - p) * 2),
    ...runs.map((r) => u16(r.end)), u16(0),
    ...runs.map((r) => u16(r.start)),
    ...runs.map((r) => u16(r.start === 0xffff ? 1 : r.glyph - r.start)),
    ...runs.map(() => u16(0)),
  );
  return join(words(0, 1, 3, 1), u32(12), words(4, body.length + 6, 0), body);
}

function nameTable(family, style) {
  const full = `${family} ${style}`;
  const records = [
    [0, 'Copyright 2026 Mohammad Zaytoun'], [1, family], [2, style], [3, full], [4, full],
    [5, 'Version 1.1'], [6, `${family}-${style}`.replace(/ /g, '')],
    [10, 'Drawn from scratch for the Finite State Machine Designer.'],
  ].map(([id, text]) => [id, Buffer.from(text, 'utf16le').swap16()]);
  let offset = 0;
  const index = records.map(([id, text]) => {
    const entry = words(3, 1, 1033, id, text.length, offset);
    offset += text.length;
    return entry;
  });
  return join(words(0, records.length, 6 + 12 * records.length), ...index, ...records.map((r) => r[1]));
}

const checksum = (table) => {
  const b = pad4(table);
  let sum = 0;
  for (let i = 0; i < b.length; i += 4) sum = (sum + b.readUInt32BE(i)) >>> 0;
  return sum;
};

/** Size and checksum the font would have as a plain .ttf, which WOFF2 records. */
function plainFont(tables, tags) {
  const p = powerBelow(tags.length);
  let offset = 12 + 16 * tags.length;
  const directory = tags.map((tag) => {
    const entry = join(Buffer.from(tag), u32(checksum(tables[tag])), u32(offset), u32(tables[tag].length));
    offset += pad4(tables[tag]).length;
    return entry;
  });
  return join(
    u32(0x10000), words(tags.length, p * 16, Math.log2(p), tags.length * 16 - p * 16),
    ...directory, ...tags.map((tag) => pad4(tables[tag])),
  );
}

const KNOWN_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];
const base128 = (value) => {
  const bytes = [value & 127];
  while ((value >>= 7)) bytes.unshift((value & 127) | 128);
  return Buffer.from(bytes);
};

/**
 * @param {{family: string, style: string, weight: number, mono: boolean}} info
 * @param {{code: number | null, contours: number[][][], advance: number}[]} glyphs sorted by code, .notdef first
 */
export function packWoff2({ family, style, weight, mono }, glyphs) {
  const { glyf, loca, hmtx, font } = glyphTables(glyphs);
  const bold = weight >= 700;
  const codes = glyphs.map((g) => g.code).filter((c) => c !== null);
  const tables = {
    'OS/2': join(
      words(4, 500, weight, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 60, 300, 0),
      Buffer.alloc(10), u32(0x80000003), u32(0), u32(0), u32(0), Buffer.from('ZAYT'),
      words(bold ? 32 : 64, codes[0], codes.at(-1), 860, -240, 0, 900, 280), u32(1), u32(0),
      words(490, 700, 0, 32, 1),
    ),
    cmap: characterMap(glyphs),
    glyf,
    head: join(
      u32(0x10000), u32(0x10000), u32(0), u32(0x5f0f3cf5), words(3, 1000), Buffer.alloc(16),
      words(font.x0, font.y0, font.x1, font.y1, bold ? 1 : 0, 8, 2, 1, 0),
    ),
    hhea: join(u32(0x10000), words(860, -240, 0, font.advance, 0, 0, font.x1, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length)),
    hmtx,
    loca,
    maxp: join(u32(0x10000), words(glyphs.length, font.points, font.contours, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)),
    name: nameTable(family, style),
    post: join(u32(0x30000), u32(0), words(-100, 60), u32(mono ? 1 : 0), Buffer.alloc(16)),
  };
  const tags = Object.keys(tables).sort();
  const plain = plainFont(tables, tags);
  tables.head.writeUInt32BE((0xb1b0afba - checksum(plain)) >>> 0, 8);

  const order = tags.filter((t) => t !== 'loca');
  order.splice(order.indexOf('glyf') + 1, 0, 'loca');
  // 0xC0: glyf and loca are stored as they are, not in WOFF2's own rearranged form.
  const directory = join(...order.map((tag) =>
    join(Buffer.from([KNOWN_TAGS.indexOf(tag) | (/glyf|loca/.test(tag) ? 0xc0 : 0)]), base128(tables[tag].length))));
  const packed = brotliCompressSync(join(...order.map((tag) => tables[tag])), {
    params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  const total = 48 + directory.length + packed.length;
  const padding = (4 - (total % 4)) % 4;
  return join(
    Buffer.from('wOF2'), u32(0x10000), u32(total + padding), words(tags.length, 0),
    u32(plain.length), u32(packed.length), words(1, 0), u32(0), u32(0), u32(0), u32(0), u32(0),
    directory, packed, Buffer.alloc(padding),
  );
}
