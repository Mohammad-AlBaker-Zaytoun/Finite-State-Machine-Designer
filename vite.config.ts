import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** The preview server sends the same headers as the live site, so a too strict rule shows up here first. */
function siteHeaders(): Record<string, string> {
  const block = readFileSync(new URL('./netlify.toml', import.meta.url), 'utf8').split('[headers.values]')[1] ?? '';
  const headers: Record<string, string> = {};
  for (const line of block.split('\n')) {
    if (line.startsWith('[')) break;
    const [, name, value] = /^\s*([\w-]+)\s*=\s*"(.*)"\s*$/.exec(line) ?? [];
    if (name && value) headers[name] = value;
  }
  return headers;
}

export default defineConfig(({ mode }) => ({
  server: { host: '127.0.0.1', port: 4395, strictPort: true },
  preview: { host: '127.0.0.1', port: 4395, strictPort: true, headers: siteHeaders() },
  build: { target: 'es2022' },
  // Compiling LaTeX needs a TeX installation, so it has its own command: npm run test:latex
  test: { include: [mode === 'latex' ? 'tests/latex/*.test.ts' : 'tests/{core,ui}/*.test.ts'] },
}));
