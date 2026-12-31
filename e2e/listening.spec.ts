import { expect, test } from '@playwright/test';
import { fakeMicrophone, pluckedSequence, writeWav } from './wav';

const note = writeWav('nota', pluckedSequence([45], 2), 44100);
test.use({ launchOptions: { args: fakeMicrophone(note) } });

test('Bluetooth: compara o som com o microfone fechado e aberto', async ({ page }) => {
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Bluetooth', exact: true }).click();
  const step = page.getByTestId('passo-quality');
  await step.getByRole('button', { name: /Começar/ }).click();
  await expect(step).toContainText('Trecho A', { timeout: 5_000 });
  await step.getByRole('button', { name: 'Pior ou abafado' }).click({ timeout: 25_000 });
  await expect(step).toContainText('O som piorou');
  await expect(page.getByTestId('conclusao')).toContainText('Abrir o microfone prejudica o som');

  // O microfone foi fechado, e o passo seguinte consegue abrir e registrar a entrada.
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  await expect(page.getByTestId('passo-input')).toContainText('Aberta:');
});

test('Bluetooth: repete com a conexão ativa quando a primeira nota vem cortada', async ({ page }) => {
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Bluetooth', exact: true }).click();
  const step = page.getByTestId('passo-onset');
  await step.getByRole('button', { name: /Começar/ }).click();
  await step.getByRole('button', { name: 'A primeira veio cortada' }).click({ timeout: 20_000 });
  await step.getByRole('button', { name: 'As três inteiras' }).click({ timeout: 20_000 });
  await expect(step).toContainText('manter a conexão ativa resolve');
});

test('pergunta por onde o som saiu', async ({ page }) => {
  await page.goto('./#prova');
  const step = page.getByTestId('passo-hearApp');
  await step.getByRole('button', { name: 'Tocar trecho' }).click();
  await step.getByRole('button', { name: 'No fone do MINI-X' }).click({ timeout: 10_000 });
  await expect(step).toContainText('Tudo certo');
});
