import { describe, expect, it } from 'vitest';
import { blankMachine, sampleMachine, toSvg, toTex } from '../../src/core';
import { escapeTex } from '../../src/core/latex';
import { awkward } from './awkward';

/** A strict little XML reader: tags must nest, attributes must be quoted, text must be escaped. */
function assertXml(xml: string): void {
  const open: string[] = [];
  let rest = xml;
  while (rest) {
    const tag = /^<(\/?)([a-z]+)((?: [\w:-]+="[^"<&]*(?:&(?:lt|gt|amp|quot|#39);[^"<&]*)*")*)(\/?)>/.exec(rest);
    const text = /^(?:[^<>&]|&(?:lt|gt|amp|quot|#39);)+/.exec(rest);
    const found = tag ?? text;
    if (!found) throw new Error(`Not XML from: ${rest.slice(0, 60)}`);
    if (tag?.[1]) expect(open.pop()).toBe(tag[2]);
    else if (tag && !tag[4]) open.push(tag[2] ?? '');
    rest = rest.slice(found[0].length);
  }
  expect(open).toEqual([]);
}

describe('SVG', () => {
  it('stays well formed whatever the labels hold', () => {
    for (const m of Object.values(awkward())) {
      m.name = '<b>"&';
      const drawing = toSvg(m, '@font-face{font-family:"x";src:url(data:font/woff2;base64,AA==)}');
      assertXml(drawing?.svg ?? '');
      expect(drawing?.svg).not.toMatch(/NaN|Infinity|undefined|<script/);
    }
  });

  it('shows every state, letter and the start', () => {
    const svg = toSvg(sampleMachine('ends'))?.svg ?? '';
    for (const t of ['S₀', 'S₁', 'S₂', 'start']) expect(svg).toContain(`>${t}</text>`);
    expect(toSvg(blankMachine())).toBeNull();
  });
});

describe('LaTeX', () => {
  it('leaves no way to give commands from a label', () => {
    expect(escapeTex('\\input{x}')).toBe('\\textbackslash{}input\\{x\\}');
    expect(escapeTex('a%b$c#d&e_f^g~h')).toBe('a\\%b\\$c\\#d\\&e\\_f\\textasciicircum{}g\\textasciitilde{}h');
    expect(escapeTex('S₁₀')).toBe('S$_{1}$$_{0}$');
    expect(escapeTex('βΩΑ')).toBe('$\\beta$$\\Omega$$\\mathrm{A}$');
    expect(escapeTex('a\nb')).toBe('a~b');
  });

  it('has a line for everything drawn', () => {
    const tex = toTex(sampleMachine('ends')) ?? '';
    expect(tex.match(/\\node\[state/g)).toHaveLength(3);
    expect(tex.match(/,accept\]/g)).toHaveLength(1);
    expect(tex.match(/\\draw\[->\]/g)).toHaveLength(7);
    expect(tex).not.toMatch(/NaN|Infinity|undefined/);
    expect(toTex(blankMachine())).toBeNull();
  });
});
