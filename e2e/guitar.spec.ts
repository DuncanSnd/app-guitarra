import { expect, test } from '@playwright/test';
import { STANDARD_TUNING } from '../src/audio/note';
import { fakeMicrophone, pluckedSequence, writeWav } from './wav';

const strings = writeWav('cordas', pluckedSequence(STANDARD_TUNING, 1.2), 44100);
test.use({ launchOptions: { args: fakeMicrophone(strings) } });

test('reconhece as 6 cordas soltas em sequência', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  await expect(page.getByTestId('passo-input')).toContainText('Aberta:');
  await expect(page.getByTestId('nota')).not.toHaveText('–');

  const step = page.getByTestId('passo-strings');
  await step.getByRole('button', { name: 'Começar' }).click();
  await expect(step.getByText(/ª corda/)).toBeInViewport({ ratio: 1 });
  await expect(step.getByRole('button', { name: 'Não reconheceu' })).toBeInViewport({ ratio: 1 });
  await expect(step).toContainText('6 de 6 cordas reconhecidas.', { timeout: 30_000 });
  await expect(step).not.toContainText('outra oitava');

  // Cada corda dentro de 10 cents da afinação do sinal gerado.
  const cents = [...(await step.textContent())!.matchAll(/\(([+-]?\d+) cents\)/g)].map((m) => Number(m[1]));
  expect(cents).toHaveLength(6);
  for (const value of cents) expect(Math.abs(value)).toBeLessThanOrEqual(10);
  expect(errors).toEqual([]);

  // Os resultados sobrevivem a recarregar a página.
  await page.reload();
  await expect(page.getByTestId('passo-strings')).toContainText('6 de 6 cordas');
  await expect(page.getByLabel('Texto do relatório')).toHaveValue(/Cordas soltas: OK/);
});

test('não vê retorno do clique quando só a guitarra está na entrada', async ({ page }) => {
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  const step = page.getByTestId('passo-click');
  await step.getByRole('button', { name: /Começar/ }).click();
  await expect(step).toContainText('O clique não volta pela entrada.', { timeout: 25_000 });
});

test('cabe na tela do celular, sem rolagem lateral', async ({ page }) => {
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  await expect(page.getByTestId('nota')).toBeVisible();
  for (const tab of ['Cabo USB', 'Bluetooth', 'Só microfone']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, tab).toBe(0);
  }
});
