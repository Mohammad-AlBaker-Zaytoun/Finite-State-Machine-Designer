// Turns pen strokes into closed outlines of a given thickness.

/** A point on a slightly squared ellipse, the shape a lettering guide leaves. */
function squaredEllipse(angle, power = 2.35) {
  const bend = (v) => Math.sign(v) * Math.abs(v) ** (2 / power);
  return [bend(Math.cos(angle)), bend(Math.sin(angle))];
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const numbers = (text) => text.split(',').map(Number);

export function parseStrokes(def) {
  return def.split(';').map((source) => {
    let points = [];
    let closed = false;
    let dot = false;
    for (const token of source.trim().split(/\s+/)) {
      if (token === 'z') closed = true;
      else if (token[0] === '*') {
        dot = true;
        points.push(numbers(token.slice(1)));
      } else if (token[0] === '@') {
        const [cx, cy, rx, ry, from, to] = numbers(token.slice(1));
        const steps = Math.max(3, Math.ceil(Math.abs(to - from) / 9));
        for (let i = 0; i <= steps; i++) {
          const [ex, ey] = squaredEllipse(((from + ((to - from) * i) / steps) * Math.PI) / 180);
          points.push([cx + rx * ex, cy + ry * ey]);
        }
      } else points.push(numbers(token));
    }
    points = points.filter((p, i) => !i || distance(p, points[i - 1]) > 2);
    if (closed && distance(points[0], points.at(-1)) < 3) points.pop();
    return { points, closed, dot };
  });
}

export function horizontalSpan(def) {
  const xs = parseStrokes(def).flatMap((s) => s.points.map((p) => p[0]));
  return [Math.min(...xs), Math.max(...xs)];
}

const signedArea = (points) =>
  points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;

/** One side of the stroke, half a pen width to the left, with rounded outer corners. */
function offsetSide(points, half, closed) {
  const count = points.length;
  const segments = closed ? count : count - 1;
  const normals = [];
  for (let i = 0; i < segments; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    const length = distance(a, b);
    normals.push([-(b[1] - a[1]) / length, (b[0] - a[0]) / length]);
  }
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    const n = normals[i];
    out.push([a[0] + n[0] * half, a[1] + n[1] * half], [b[0] + n[0] * half, b[1] + n[1] * half]);
    if (i === segments - 1 && !closed) continue;
    const next = normals[(i + 1) % segments];
    const cross = n[0] * next[1] - n[1] * next[0];
    const turn = Math.atan2(cross, n[0] * next[0] + n[1] * next[1]);
    if (Math.abs(turn) < 0.35) {
      out.pop();
      const sum = [n[0] + next[0], n[1] + next[1]];
      const length = Math.hypot(...sum);
      out.push([b[0] + (sum[0] / length) * half, b[1] + (sum[1] / length) * half]);
    } else if (cross > 0) out.push(b);
    else {
      const steps = Math.ceil(-turn / 0.35);
      const from = Math.atan2(n[1], n[0]);
      for (let j = 1; j < steps; j++) {
        const t = from + (turn * j) / steps;
        out.push([b[0] + Math.cos(t) * half, b[1] + Math.sin(t) * half]);
      }
    }
  }
  return out.filter((p, i) => !i || distance(p, out[i - 1]) > half * 0.02);
}

function roundCap(centre, from, half) {
  return Array.from({ length: 7 }, (_, i) => {
    const t = from - (Math.PI * (i + 1)) / 8;
    return [centre[0] + Math.cos(t) * half, centre[1] + Math.sin(t) * half];
  });
}

function dotOutline(centre, radius) {
  return Array.from({ length: 14 }, (_, i) => {
    const t = (-i / 14) * 2 * Math.PI;
    return [centre[0] + Math.cos(t) * radius, centre[1] + Math.sin(t) * radius];
  });
}

/** Outlines for a whole character, before rounding to the font grid. */
export function outline(def, thickness) {
  const half = thickness / 2;
  const contours = [];
  for (const { points, closed, dot } of parseStrokes(def)) {
    if (dot) {
      contours.push(dotOutline(points[0], half * 1.3));
      continue;
    }
    const left = offsetSide(points, half, closed);
    const right = offsetSide([...points].reverse(), half, closed);
    if (closed) {
      const [outer, inner] =
        Math.abs(signedArea(left)) < Math.abs(signedArea(right)) ? [right, left] : [left, right];
      if (signedArea(outer) > 0) outer.reverse();
      if (signedArea(inner) < 0) inner.reverse();
      contours.push(outer, inner);
    } else {
      const heading = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
      const end = heading(points.at(-2), points.at(-1)) + Math.PI / 2;
      const start = heading(points[1], points[0]) + Math.PI / 2;
      contours.push([
        ...left, ...roundCap(points.at(-1), end, half),
        ...right, ...roundCap(points[0], start, half),
      ]);
    }
  }
  return contours;
}

/** Snaps contours to whole units and drops points that fall together. */
export function toGrid(contours) {
  return contours
    .map((c) => c.map(([x, y]) => [Math.round(x), Math.round(y)]))
    .map((c) => c.filter((p, i) => {
      const before = c[(i + c.length - 1) % c.length];
      return p[0] !== before[0] || p[1] !== before[1];
    }))
    .filter((c) => c.length > 2);
}
