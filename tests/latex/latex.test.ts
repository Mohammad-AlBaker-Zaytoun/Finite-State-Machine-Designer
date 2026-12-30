import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toTex, type Machine } from '../../src/core';
import { awkward, otherScripts } from '../core/awkward';

const has = (engine: string): boolean => spawnSync(engine, ['--version'], { timeout: 20_000 }).status === 0;
// Set LATEX_OUT to keep the files and look at them.
const folder = process.env.LATEX_OUT ?? mkdtempSync(join(tmpdir(), 'fsm-latex-'));

function compile(engine: string, name: string, m: Machine): string {
  writeFileSync(join(folder, `${name}.tex`), toTex(m) ?? '');
  const run = spawnSync(engine, ['-interaction=nonstopmode', '-halt-on-error', `${name}.tex`], { cwd: folder, timeout: 110_000 });
  const log = readFileSync(join(folder, `${name}.log`), 'utf8');
  expect(run.status, log.slice(-1500)).toBe(0);
  return log;
}

describe('exported LaTeX compiles', { timeout: 120_000 }, () => {
  it.skipIf(!has('pdflatex')).each(Object.entries(awkward()))('%s with pdfLaTeX', (name, m) => {
    expect(compile('pdflatex', name, m)).not.toMatch(/Missing character/);
  });

  it.skipIf(!has('xelatex'))('other scripts with XeLaTeX', () => {
    expect(compile('xelatex', 'scripts', otherScripts())).not.toMatch(/Missing character/);
  });
});
