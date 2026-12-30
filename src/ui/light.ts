import { byId } from './dom';
import type { LampPose } from './lamp';
import { LIGHT, SURFACE, VERTEX } from './shaders';

/** Sharper than this only costs memory: ink and text are SVG and always sharp. */
const MAX_DENSITY = 1.5;
/** About a 2560 × 1600 window. Bigger canvases are what makes weak machines give up. */
const MAX_PIXELS = 4_100_000;
const SQUARE = 24;
const SMALLEST_SQUARE = 14;

interface Program {
  use: () => void;
  at: (name: string) => WebGLUniformLocation | null;
}

interface Table {
  surface: Program;
  light: Program;
  texture: WebGLTexture;
  buffer: WebGLFramebuffer;
}

export interface Scene {
  lamp: LampPose;
  stage: DOMRect;
  sheet: DOMRect;
  view: { x: number; y: number; k: number };
}

function compile(gl: WebGLRenderingContext, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No shader could be made.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, 'corner');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'The shader did not link.');
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => { gl.useProgram(program); },
    at: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name) ?? null;
    },
  };
}

/** Paints the board, the paper and the pool of light. Without WebGL the sheet is a flat colour. */
export class Light {
  private readonly canvas = byId('light', HTMLCanvasElement);
  private readonly sheet = byId('sheet', HTMLElement);
  private readonly gl: WebGLRenderingContext | null;
  private table: Table | null = null;
  private density = 1;
  private surfaceStale = true;

  constructor(private readonly repaint: () => void) {
    this.gl = this.canvas.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
    });
    this.setUp();
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.table = null;
      this.showFlat(true);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.setUp();
      this.repaint();
    });
    this.giveBackOnLeave();
  }

  /**
   * A reload can start the new page before the browser has cleared the old one's graphics memory.
   * Handing it back on the way out keeps two full-window canvases from being alive at once.
   */
  private giveBackOnLeave(): void {
    const switcher = this.gl?.getExtension('WEBGL_lose_context');
    if (!switcher) return;
    addEventListener('pagehide', () => { switcher.loseContext(); });
    addEventListener('pageshow', (event) => {
      if (event.persisted) switcher.restoreContext();
    });
  }

  private showFlat(flat: boolean): void {
    this.canvas.hidden = flat;
    this.sheet.classList.toggle('flat', flat);
  }

  private setUp(): void {
    this.table = null;
    const { gl } = this;
    if (gl && !gl.isContextLost()) {
      try {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const [name, value] of [
          [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
          [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
        this.table = {
          surface: compile(gl, SURFACE), light: compile(gl, LIGHT), texture, buffer: gl.createFramebuffer(),
        };
        this.surfaceStale = true;
      } catch (error) {
        console.info('The lit table could not be drawn, so the sheet is plain.', error);
      }
    }
    this.showFlat(!this.table);
  }

  resize(): void {
    const largest = this.gl ? (this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number | null) ?? 2048 : 2048;
    const density = Math.min(
      devicePixelRatio || 1, MAX_DENSITY,
      Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight)), largest / Math.max(innerWidth, innerHeight),
    );
    const width = Math.max(1, Math.round(innerWidth * density));
    const height = Math.max(1, Math.round(innerHeight * density));
    // Setting the size, even to the same value, throws the canvas memory away and takes it again.
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.density = density;
    this.surfaceStale = true;
  }

  private paintSurface(gl: WebGLRenderingContext, table: Table): void {
    const { width, height } = this.canvas;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, table.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, table.texture, 0);
    table.surface.use();
    gl.uniform2f(table.surface.at('size'), width, height);
    gl.uniform1f(table.surface.at('density'), this.density);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.surfaceStale = false;
  }

  paint({ lamp, stage, sheet, view }: Scene): void {
    const { gl, table } = this;
    if (!gl || !table || gl.isContextLost()) return;
    const { width, height } = this.canvas;
    gl.viewport(0, 0, width, height);
    if (this.surfaceStale) this.paintSurface(gl, table);
    let square = SQUARE * view.k;
    while (square < SMALLEST_SQUARE) square *= 2;
    const { light } = table;
    light.use();
    gl.uniform2f(light.at('size'), width, height);
    gl.uniform1f(light.at('density'), this.density);
    gl.uniform2f(light.at('pool'), lamp.x, lamp.y);
    gl.uniform2f(light.at('head'), lamp.headX, lamp.headY);
    gl.uniform2f(light.at('origin'), stage.left + view.x, stage.top + view.y);
    gl.uniform4f(light.at('sheet'), sheet.left, sheet.top, sheet.right, sheet.bottom);
    gl.uniform1f(light.at('radius'), lamp.radius);
    gl.uniform1f(light.at('room'), lamp.room);
    gl.uniform1f(light.at('square'), square);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
