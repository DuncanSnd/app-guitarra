import { expect, test } from '@playwright/test';
import { fakeMicrophone, quietThenLoud, writeWav } from './wav';

// Como o cabo: a voz não muda nada no sinal.
const path = writeWav('cabo', quietThenLoud(0.0005), 44100);
test.use({ launchOptions: { args: fakeMicrophone(path) } });

test('aprova o teste de voz quando a entrada é o cabo', async ({ page }) => {
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  const step = page.getByTestId('passo-voice');
  await step.getByRole('button', { name: /Começar/ }).click();
  await expect(step).toContainText('A entrada não ouviu a sua voz', { timeout: 15_000 });
  await expect(step).toContainText('Tudo certo');
});
