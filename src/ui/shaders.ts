export const VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }`;

const NOISE = `
precision highp float;
uniform vec2 size;      // canvas, in device pixels
uniform float density;  // device pixels in one CSS pixel

float hash(vec2 p) {
  p = fract(p * vec2(.1031, .1130));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float layered(vec2 p) {
  return noise(p) * .5 + noise(p * 2.1 + 7.) * .27 + noise(p * 4.3 + 3.) * .15 + noise(p * 9.1) * .08;
}`;

/**
 * The surfaces, which never change while the window keeps its size. Drawn once into a texture:
 * red and green hold the slope of the vinyl board, blue its colour, alpha the paper fibre.
 */
export const SURFACE = `${NOISE}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / density;
  float here = layered(p * .55);
  float dx = layered((p + vec2(1.4, 0.)) * .55) - here;
  float dy = layered((p + vec2(0., 1.4)) * .55) - here;
  float board = .86 + .28 * layered(p * .006 + 4.);
  float line = abs(noise(vec2(p.x * .004 + p.y * .0011, 3.)) - .5) * 2.;
  board += smoothstep(.985, 1., 1. - line) * noise(p * .03) * .15;
  float fibre = (.965 + .05 * layered(p * vec2(.9, .35))) * (.975 + .05 * layered(p * .012 + 20.));
  gl_FragColor = vec4(.5 + dx * .7, .5 + dy * .7, (board - .8) * 2., (fibre - .9) * 5.);
}`;

/** The light on them, drawn whenever the lamp or the paper moves. */
export const LIGHT = `${NOISE}
uniform sampler2D surface;
uniform vec2 pool, head, origin; // middle of the light, lamp shade, zero point of the grid
uniform vec4 sheet;              // left, top, right, bottom
uniform float radius, room, square;

float roundedBox(vec2 p, vec4 box, float r) {
  vec2 middle = (box.xy + box.zw) * .5, q = abs(p - middle) - (box.zw - box.xy) * .5 + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
float tape(vec2 p, vec2 middle, float turn) {
  p -= middle;
  p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p;
  vec2 q = abs(p) - vec2(31. + sin(p.y * 2.3) * .8, 11.);
  return max(q.x, q.y);
}
float gridLine(vec2 at, float spacing, float inner, float outer) {
  vec2 away = abs(fract(at / spacing - .5) - .5) * spacing;
  return 1. - smoothstep(inner, outer, min(away.x, away.y));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / density;
  vec4 grain = texture2D(surface, gl_FragCoord.xy / size);
  vec2 axis = normalize(pool - head), away = p - pool;
  float r = length(vec2(dot(away, axis) * .84, dot(away, vec2(-axis.y, axis.x)))) / radius;
  float glow = .42 / (1. + r * r * 1.1) + .58 * (1. - smoothstep(.62, 1.28, r));
  vec2 fromLamp = normalize(p - head);
  vec3 warm = vec3(1.05, .93, .72), cool = vec3(.80, .97, 1.);

  // Vinyl board
  float bump = dot((grain.rg - .5) / .7, -fromLamp);
  vec3 color = vec3(.118, .262, .212) * (grain.b * .5 + .8) * (1. + bump * 1.7);
  color *= cool * room * .42 + warm * glow * .98;
  color += vec3(.20, .17, .10) * pow(glow, 2.) * (.12 + bump * .5) * .5;

  // Paper, its shadow and its squares
  float shadow = roundedBox(p - axis * 7. - fromLamp * 3., sheet, 3.);
  color *= mix(.36, 1., smoothstep(-6., 17., shadow));
  float edge = roundedBox(p, sheet, 2.);
  if (edge < 1.) {
    vec3 paper = vec3(.962, .944, .892) * (grain.a / 5. + .9);
    float fine = gridLine(p - origin, square, .35, 1.05), coarse = gridLine(p - origin, square * 5., .5, 1.3);
    paper = mix(paper, vec3(.56, .76, .86), fine * .30 * smoothstep(7., 14., square) + coarse * .30);
    paper *= cool * vec3(1.04, .99, .95) * room * (1. - .55 * glow) + warm * vec3(.985, 1., 1.13) * glow * .74;
    paper *= 1. - .10 * smoothstep(-9., 0., edge);
    color = mix(paper, color, smoothstep(0., 1., edge));
  }

  // A strip of tape on every corner
  float strip = min(
    min(tape(p, sheet.xy + vec2(9., 9.), -.785), tape(p, sheet.zy + vec2(-9., 9.), .785)),
    min(tape(p, sheet.xw + vec2(9., -9.), .785), tape(p, sheet.zw + vec2(-9., -9.), -.785)));
  color *= 1. - .25 * (1. - smoothstep(0., 6., strip));
  if (strip < 1.) {
    vec3 masking = vec3(.80, .69, .47) * (.88 + .2 * noise(p * .5)) * (cool * room * .8 + warm * glow * .5);
    color = mix(masking, color, .10 + .90 * smoothstep(0., 1., strip));
  }

  // Light spilling round the shade, and a little grain against banding
  float spill = length((p - head) * vec2(1., 1.35));
  color += warm * .15 * exp(-spill * spill / 9000.);
  color += (hash(p * 1.7) - .5) * .014;
  gl_FragColor = vec4(color, 1.);
}`;
