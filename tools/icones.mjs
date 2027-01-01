/** Gera os ícones PNG do app a partir do desenho. Uso: node tools/icones.mjs */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const drawing = (radius, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="100%" height="100%">
  <rect width="32" height="32" rx="${radius}" fill="#10151a"/>
  <g transform="translate(16 16) scale(${scale}) translate(-16 -16)">
    <g stroke="#f3f6f8" stroke-width="2" stroke-linecap="round"><path d="M6 10h20M6 16h20M6 22h20"/></g>
    <circle cx="20" cy="16" r="4.5" fill="#ffb84d"/>
  </g></svg>`;

const browser = await chromium.launch({ channel: 'chrome' });
// O Android recorta o ícone com máscara: fundo até a borda e desenho menor.
for (const [name, size, radius, scale] of [
  ['icone-192', 192, 7, 1],
  ['icone-512', 512, 7, 1],
  ['icone-mascara-512', 512, 0, 0.8],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}</style>${drawing(radius, scale)}`);
  writeFileSync(new URL(`../public/${name}.png`, import.meta.url), await page.screenshot({ omitBackground: true }));
  await page.close();
}
await browser.close();
