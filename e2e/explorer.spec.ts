import { expect, test, type Page } from '@playwright/test';

/** Região do braço, com o desenho e os controles de posição. */
const board = (page: Page) => page.getByRole('region', { name: 'Braço da guitarra' });

/** `5-8 | 5-7 | …`, da 6ª para a 1ª corda, lido do que está desenhado. */
async function drawnFrets(page: Page): Promise<string> {
  const labels = await board(page)
    .locator('[data-kind]:not([data-kind="vazia"])')
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute('aria-label')!));
  const byString = new Map<number, number[]>();
  for (const label of labels) {
    const match = /(\d)ª corda, (?:casa (\d+)|solta)/.exec(label)!;
    const string = Number(match[1]);
    byString.set(string, [...(byString.get(string) ?? []), Number(match[2] ?? 0)]);
  }
  return [6, 5, 4, 3, 2, 1].map((string) => byString.get(string)?.join('-') ?? '').join(' | ');
}

const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.beforeEach(async ({ page }) => {
  await page.goto('./#braco');
});

test('abre em Am pentatônica, posição 1, com o braço visível sem rolar', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A pentatônica menor');
  await expect(page.getByTestId('posicao')).toContainText('Posição 1 de 5');
  await expect(page.getByTestId('posicao')).toContainText('CAGED, forma de E');
  await expect(board(page).locator('svg')).toBeInViewport({ ratio: 1 });
  expect(await drawnFrets(page)).toBe('5-8 | 5-7 | 5-7 | 5-7 | 5-8 | 5-8');
});

test('troca escala, tom, posição e rótulos, e lembra a escolha', async ({ page }) => {
  await page.getByLabel('Escala, modo, acorde ou arpejo').selectOption('maior');
  await page.getByRole('group', { name: 'Tom' }).getByRole('button', { name: 'G', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('G maior (jônio)');
  expect(await drawnFrets(page)).toBe('2-3-5 | 2-3-5 | 2-4-5 | 2-4-5 | 3-5 | 2-3-5');

  await page.getByRole('button', { name: 'Próxima posição' }).click();
  await expect(page.getByTestId('posicao')).toContainText('Posição 2 de 5');
  await page.getByRole('button', { name: '3 notas por corda' }).click();
  await expect(page.getByTestId('posicao')).toContainText('Padrão 1 de 7');
  await expect(page.getByTestId('posicao')).toContainText('3 notas por corda');
  expect(await drawnFrets(page)).toBe('3-5-7 | 3-5-7 | 4-5-7 | 4-5-7 | 5-7-8 | 5-7-8');

  await page.getByRole('button', { name: 'Graus' }).click();
  await expect(board(page).locator('svg')).toContainText('7');
  await page.getByRole('button', { name: 'Dó, Ré, Mi' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sol maior (jônio)');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sol maior (jônio)');
  await expect(page.getByTestId('posicao')).toContainText('Padrão 1 de 7');
});

test('Fá maior mostra Bb, não A#', async ({ page }) => {
  await page.getByLabel('Escala, modo, acorde ou arpejo').selectOption('maior');
  await page.getByRole('group', { name: 'Tom' }).getByRole('button', { name: 'F', exact: true }).click();
  await expect(page.getByTestId('formula')).toContainText('Bb');
  await expect(page.getByTestId('formula')).not.toContainText('#');
});

test('destaca o A7 e marca o C# como fora da escala', async ({ page }) => {
  await page.getByLabel('Destacar um acorde sobre a escala').check();
  const outside = board(page).locator('[data-kind="fora"]');
  await expect(outside).toHaveCount(3);
  await expect(outside.first()).toContainText('C#');
  await expect(page.getByRole('list', { name: 'Legenda' })).toContainText('do A7, fora da escala');
});

test('tocar numa casa diz a nota e toca o som certo, sem abrir o microfone', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { micro: number; played: Float32Array[]; rate: number };
    seen.micro = 0;
    seen.played = [];
    navigator.mediaDevices.getUserMedia = () => {
      seen.micro++;
      return Promise.reject(new Error('não deveria abrir'));
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?]) {
      seen.played.push(this.buffer!.getChannelData(0).slice());
      seen.rate = this.context.sampleRate;
      return start.apply(this, args);
    };
  });
  await page.reload();

  await page.getByRole('button', { name: 'A: tônica. 6ª corda, casa 5' }).click();
  await expect(page.getByTestId('tocada')).toHaveText('A: tônica. 6ª corda, casa 5');
  await page.getByRole('button', { name: /fora da escala\. 6ª corda, casa 6/ }).click();
  await expect(page.getByTestId('tocada')).toContainText('A#: fora da escala');

  const read = () =>
    page.evaluate(() => {
      const seen = window as unknown as { micro: number; played: Float32Array[]; rate: number };
      // Período pela maior autocorrelação entre 80 e 160 Hz.
      const pitch = seen.played.map((samples) => {
        let best = 0;
        let period = 0;
        for (let lag = Math.floor(seen.rate / 160); lag <= seen.rate / 80; lag++) {
          let sum = 0;
          for (let i = 1000; i < 9000; i++) sum += samples[i]! * samples[i + lag]!;
          if (sum > best) [best, period] = [sum, lag];
        }
        return seen.rate / period;
      });
      return { micro: seen.micro, pitch };
    });
  await expect.poll(async () => (await read()).pitch.length).toBe(2);
  const { micro, pitch } = await read();
  expect(micro).toBe(0);
  expect(Math.abs(pitch[0]! - 110)).toBeLessThan(0.6);
  expect(Math.abs(pitch[1]! - 116.54)).toBeLessThan(0.6);
});

test('acorde simétrico mostra o braço todo, sem inventar posição', async ({ page }) => {
  await page.getByLabel('Escala, modo, acorde ou arpejo').selectOption('dim7');
  await expect(page.getByTestId('posicao')).toHaveCount(0);
  await expect(page.getByText('Este acorde é simétrico')).toBeVisible();
  expect(await overflow(page)).toBe(0);
});

test('cabe no celular em pé e deitado e no Windows, sem erro na página', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByLabel('Destacar um acorde sobre a escala').check();
  await page.getByRole('button', { name: 'Dó, Ré, Mi' }).click();
  for (const size of [
    { width: 412, height: 780 },
    { width: 892, height: 380 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size);
    for (const region of ['Braço todo', 'Uma posição']) {
      await page.getByRole('button', { name: region }).click();
      expect(await overflow(page), `${size.width} ${region}`).toBe(0);
    }
  }
  // Deitado, o braço cabe inteiro na altura da tela.
  await page.setViewportSize({ width: 892, height: 380 });
  await board(page).locator('svg').scrollIntoViewIfNeeded();
  await expect(board(page).locator('svg')).toBeInViewport({ ratio: 0.99 }); // a rolagem arredonda pixels
  await expect(board(page).locator('.fb-open').first()).toHaveText('Mi');
  expect(errors).toEqual([]);
});

test('a prova de áudio continua acessível, com ida e volta', async ({ page }) => {
  await page.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: /^Prova de áudio/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Prova de áudio');
  await page.getByRole('link', { name: /Voltar/ }).click();
  await page.getByRole('link', { name: 'Braço' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A pentatônica menor');
});
