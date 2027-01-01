import { expect, test } from '@playwright/test';
import { midiToFrequency, STANDARD_TUNING } from '../src/audio/note';
import { pluck } from '../src/audio/testSignals';
import { fakeMicrophone, writeWav } from './wav';

/** 5ª corda 20 cents abaixo, por 3 s, e 3ª corda afinada, por 3 s, em repetição. */
const RATE = 44_100;
const note = (string: number, cents: number): Float32Array =>
  pluck({ sampleRate: RATE, frequency: midiToFrequency(STANDARD_TUNING[string]! + cents / 100), length: RATE * 3 });
const signal = new Float32Array(RATE * 6);
signal.set(note(1, -20), 0);
signal.set(note(3, 0), RATE * 3);
test.use({ launchOptions: { args: fakeMicrophone(writeWav('afinador', signal, RATE)) } });

test('afinador: corda baixa pede para apertar; corda certa aparece afinada', async ({ page }) => {
  await page.goto('./#afinador');
  await page.getByRole('button', { name: 'Ligar o afinador' }).click();
  const string = page.getByTestId('corda');
  const advice = page.getByTestId('ajuste');
  await expect(string).toHaveText('A', { timeout: 15_000 });
  await expect(advice).toHaveText(/^Aperte \(-(19|20|21|22) cents\)$/);
  await expect(string).toHaveText('G', { timeout: 15_000 });
  await expect(advice).toHaveText('Afinada');
});
