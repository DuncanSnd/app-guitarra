import { readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const files = readdirSync(new URL('../public/sons/', import.meta.url));

test('gravações: abrem no navegador, atacam na hora e estão afinadas', async ({ page }) => {
  await page.goto('./#backing');
  const results = await page.evaluate(async (names) => {
    const context = new OfflineAudioContext(1, 1, 48_000);
    return Promise.all(
      names.map(async (name) => {
        const audio = await context.decodeAudioData(await (await fetch(`sons/${name}`)).arrayBuffer());
        const data = audio.getChannelData(0);
        const peak = data.reduce((highest, value) => Math.max(highest, Math.abs(value)), 0);
        const attack = data.findIndex((value) => Math.abs(value) > peak * 0.1) / 48;

        const midi = Number(/-(\d+)-\d\.ogg$/.exec(name)![1]);
        let cents = 0;
        if (midi > 0 && data.length > 48_000) {
          const part = data.subarray(4800, 52_800);
          // Mediana de cinco harmônicos: na distorção, o fundamental sozinho oscila.
          const found = [1, 2, 3, 4, 5].map((harmonic) => {
            let best = { power: 0, shift: 0 };
            for (let shift = -40; shift <= 40; shift += 2) {
              const step = (2 * Math.PI * harmonic * 440 * 2 ** ((midi - 69 + shift / 100) / 12)) / 48_000;
              let re = 0;
              let im = 0;
              for (let i = 0; i < part.length; i += 4) {
                const value = part[i]! * (1 - Math.cos((2 * Math.PI * i) / part.length));
                re += value * Math.cos(step * i);
                im += value * Math.sin(step * i);
              }
              const power = re * re + im * im;
              if (power > best.power) best = { power, shift };
            }
            return best.shift;
          });
          cents = found.sort((a, b) => a - b)[2]!;
        }
        return { name, attack, peak, cents, end: Math.abs(data.at(-1)!) };
      }),
    );
  }, files);

  expect(results.length).toBeGreaterThan(50);
  for (const { name, attack, peak, cents, end } of results) {
    expect(attack, `${name}: ataque em ms`).toBeLessThan(8);
    expect(peak, `${name}: pico`).toBeGreaterThan(0.1);
    expect(peak, `${name}: pico`).toBeLessThan(1.1); // a compressão pode passar um pouco do original
    expect(Math.abs(cents), `${name}: cents`).toBeLessThanOrEqual(8);
    expect(end, `${name}: estalo no fim`).toBeLessThan(0.01);
  }
});

test('toca com as gravações e, sem rede, cai na síntese e avisa', async ({ page }) => {
  const loaded: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/sons/') && response.ok()) loaded.push(response.url());
  });
  await page.goto('./#backing');
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(page.getByTestId('proximo')).toContainText(' em ');
  expect(loaded.some((url) => url.includes('distorcida'))).toBe(true);
  expect(loaded.some((url) => url.includes('caixa'))).toBe(true);
  expect(loaded.some((url) => url.includes('piano'))).toBe(false); // só o que a música usa
  await expect(page.getByText('não carregaram')).toHaveCount(0);

  await page.route('**/sons/**', (route) => route.abort());
  await page.reload();
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(page.getByTestId('proximo')).toContainText(' em ');
  await expect(page.getByText('não carregaram')).toBeVisible();
});

test('a escolha entre gravado e sintetizado é lembrada e não baixa nada à toa', async ({ page }) => {
  await page.goto('./#backing');
  const kit = page.getByRole('combobox', { name: /^Sons/ });
  await expect(kit).toHaveValue('gravados');
  await kit.selectOption('sintetizados');
  let requests = 0;
  page.on('request', (request) => {
    if (request.url().includes('/sons/')) requests++;
  });
  await page.reload();
  await expect(kit).toHaveValue('sintetizados');
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(page.getByTestId('proximo')).toContainText(' em ');
  expect(requests).toBe(0);
});
