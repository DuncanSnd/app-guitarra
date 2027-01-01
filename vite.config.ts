import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Escreve `sw.js` com a lista de tudo o que o app usa, para funcionar sem internet. */
function offline(): Plugin {
  let folder = '';
  return {
    name: 'offline',
    apply: 'build',
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1).replaceAll('\\', '/'))
        .filter((path) => path !== 'sw.js')
        .sort();
      const files = Object.fromEntries(
        paths.map((path) => [path, createHash('sha256').update(readFileSync(join(folder, path))).digest('hex').slice(0, 12)]),
      );
      const source = readFileSync(new URL('./src/pwa/sw.js', import.meta.url), 'utf8');
      writeFileSync(join(folder, 'sw.js'), source.replace('__FILES__;', `${JSON.stringify(files)};`));
    },
  };
}

export default defineConfig({
  // Endereço definitivo: https://duncansnd.github.io/app-guitarra/
  base: '/app-guitarra/',
  plugins: [react(), offline()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000, // a síntese e a leitura de altura pesam em computador ocupado
  },
});
