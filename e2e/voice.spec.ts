import { expect, test } from '@playwright/test';
import { fakeMicrophone, quietThenLoud, writeWav } from './wav';

// Como o microfone interno: quase silêncio e depois a voz.
const path = writeWav('voz', quietThenLoud(0.05), 44100);
test.use({ launchOptions: { args: fakeMicrophone(path) } });

test('reprova o cabo USB quando a entrada é o microfone interno', async ({ page }) => {
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  const step = page.getByTestId('passo-voice');
  await step.getByRole('button', { name: /Começar/ }).click();
  await expect(step).toContainText('É o microfone do aparelho, não a guitarra', { timeout: 15_000 });
  await expect(page.getByTestId('conclusao')).toContainText('microfone do aparelho');
});
