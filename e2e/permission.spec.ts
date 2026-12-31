import { expect, test } from '@playwright/test';

test('explica o que fazer quando o microfone é negado', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  await expect(page.getByTestId('passo-input')).toContainText('não tem permissão');
  await expect(page.getByTestId('conclusao')).toContainText('não abriu a entrada');
  await expect(page.getByRole('button', { name: 'Abrir entrada' })).toBeEnabled();
});
