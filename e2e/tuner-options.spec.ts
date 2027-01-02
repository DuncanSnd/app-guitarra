import { expect, test, type Page } from '@playwright/test';
import { midiToFrequency } from '../src/audio/note';
import { PitchDetector } from '../src/audio/pitch';
import { pluck } from '../src/audio/testSignals';
import { fakeMicrophone, writeWav } from './wav';

/** Sol (G3) 20 cents acima, em 440 Hz, repetido a cada 2 s. */
const RATE = 44_100;
const signal = pluck({ sampleRate: RATE, frequency: midiToFrequency(55.2), length: RATE * 2 });
test.use({ launchOptions: { args: fakeMicrophone(writeWav('afinador-opcoes', signal, RATE)) } });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const advice = (page: Page) => page.getByTestId('ajuste');
const ground = (page: Page): Promise<number[]> =>
  page.locator('.tuner').evaluate((main) => getComputedStyle(main, '::before').backgroundColor.match(/[\d.]+/g)!.map(Number));

/** Entradas com os nomes do Android; anota qual foi pedida. O som continua vindo do arquivo. */
async function devices(page: Page, labels: string[]): Promise<void> {
  await page.addInitScript((labels) => {
    const seen = window as unknown as { asked: string[]; labels: string[] };
    seen.asked = [];
    seen.labels = labels;
    let allowed = false;
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    media.enumerateDevices = () =>
      Promise.resolve(
        seen.labels.map((label, i) => ({
          kind: 'audioinput',
          deviceId: allowed ? (i === 0 ? 'default' : label) : '',
          label: allowed ? label : '',
          groupId: '',
        })) as MediaDeviceInfo[],
      );
    media.getUserMedia = async (options) => {
      const wanted = ((options!.audio as MediaTrackConstraints).deviceId as { exact: string } | undefined)?.exact ?? 'default';
      const stream = await open({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      allowed = true;
      seen.asked.push(wanted);
      const track = stream.getAudioTracks()[0]!;
      Object.defineProperty(track, 'label', { value: wanted === 'default' ? seen.labels[0] : wanted });
      const settings = track.getSettings.bind(track);
      track.getSettings = () => ({ ...settings(), deviceId: wanted });
      return stream;
    };
  }, labels);
}
const asked = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { asked: string[] }).asked);

test('referência, afinação, cores e setas acompanham a mesma nota', async ({ page }) => {
  await page.goto('./#afinador');
  await button(page, 'Ligar o afinador').click();
  await expect(page.getByTestId('corda')).toHaveText('G', { timeout: 15_000 });
  await expect(advice(page)).toHaveText(/^Afrouxe \(\+(19|20|21) cents\)$/);
  await expect(page.getByTestId('seta-descer')).toHaveAttribute('data-on', 'true');
  await expect(page.getByTestId('seta-subir')).toHaveAttribute('data-on', 'false');
  // Entre amarelo e laranja: mais vermelho que verde, sem azul.
  await expect.poll(async () => { const [r, g, b] = await ground(page) as [number, number, number]; return r > g && g > b + 40; }).toBe(true);

  // 20 cents acima de 440 é quase exatamente 445 Hz.
  for (let i = 0; i < 5; i++) await button(page, 'Mais 1 Hz').click();
  await expect(page.getByTestId('referencia')).toHaveText('445 Hz');
  await expect(advice(page)).toHaveText('Afinada');
  await expect.poll(async () => { const [r, g] = await ground(page) as [number, number]; return g > r * 2; }).toBe(true);
  await expect(page.locator('.tuner-arrow[data-on=true]')).toHaveCount(0);

  await page.getByLabel('Referência em Hz').fill('450');
  await expect(button(page, 'Mais 1 Hz')).toBeDisabled();
  await expect(advice(page)).toHaveText(/^Aperte \(-(18|19|20) cents\)$/);
  await expect(page.getByTestId('seta-subir')).toHaveAttribute('data-on', 'true');
  await page.getByLabel('Referência em Hz').fill('420');
  await expect(button(page, 'Menos 1 Hz')).toBeDisabled();
  await button(page, 'Voltar a 440 Hz').click();

  await page.getByLabel('Afinação').selectOption('open-d');
  await expect(page.getByTestId('corda')).toHaveText('F#');
  await expect(advice(page)).toHaveText(/^Afrouxe \(\+1(19|20|21) cents\)$/);
  await expect.poll(async () => { const [r, g] = await ground(page) as [number, number]; return r > g * 4; }).toBe(true);
  await page.getByLabel('Afinação').selectOption('cromatica');
  await expect(page.getByTestId('corda')).toHaveText('G');
  await expect(page.getByLabel('Cordas')).toHaveCount(0);

  await page.getByLabel('Afinação').selectOption('meio-tom');
  await page.reload();
  await expect(page.getByLabel('Afinação')).toHaveValue('meio-tom');
  await expect(button(page, '6ª corda, Eb')).toBeVisible();
});

test('corda escolhida: toca a nota na referência certa e afina só ela', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('afinador-v1', JSON.stringify({ reference: 432, tuningId: 'um-tom' }));
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?]) {
      (window as unknown as { sound: unknown }).sound = {
        rate: this.buffer!.sampleRate,
        samples: Array.from(this.buffer!.getChannelData(0).slice(8000, 24_000)),
      };
      return start.apply(this, args);
    };
  });
  await page.goto('./#afinador');
  await button(page, 'Ligar o afinador').click();
  await expect(page.getByTestId('corda')).not.toHaveText('–', { timeout: 15_000 });
  await button(page, '3ª corda, F').click();
  const sound = await page.waitForFunction(() => (window as unknown as { sound?: { rate: number; samples: number[] } }).sound);
  const { rate, samples } = (await sound.jsonValue())!;
  const found = new PitchDetector(rate).detect(Float32Array.from(samples))!.frequency;
  const wanted = (midiToFrequency(53) * 432) / 440;
  expect(Math.abs(1200 * Math.log2(found / wanted))).toBeLessThan(4);
  // O alvo é o F; o G do sinal está 2,2 semitons acima, mais os 32 cents da referência.
  await expect(advice(page)).toHaveText('Toque a 3ª corda');
  await expect(advice(page)).toHaveText(/^Afrouxe \(\+25[0-4] cents\)$/, { timeout: 10_000 });
  await button(page, '1ª corda, D').click();
  await expect(advice(page)).toHaveText('Longe da 1ª corda', { timeout: 10_000 });
  await expect(page.locator('.tuner[data-shade]')).toHaveCount(0);
  await button(page, 'Detectar a corda sozinho').click();
  await expect(advice(page)).toHaveText(/cents/);
});

test('entrada: com cabo, usa o cabo; troca para o microfone; avisa que não há Bluetooth', async ({ page }) => {
  await devices(page, ['Padrão', 'Speakerphone', 'Headset earpiece', 'USB audio']);
  await page.goto('./#afinador');
  await button(page, 'Ligar o afinador').click();
  await expect(page.getByTestId('entrada')).toHaveText('Em uso: USB audio');
  await expect(button(page, 'Cabo')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Outras entradas')).toHaveCount(0);
  await button(page, 'Microfone').click();
  await expect(page.getByTestId('entrada')).toHaveText('Em uso: Speakerphone');
  await expect(button(page, 'Microfone')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('corda')).toHaveText('G', { timeout: 15_000 });
  await button(page, 'Bluetooth').click();
  await expect(page.getByRole('alert')).toContainText('só recebe som por Bluetooth');
  await expect(page.getByTestId('entrada')).toHaveText('Em uso: Speakerphone');
  await expect(button(page, 'Microfone')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => (window as unknown as { labels: string[] }).labels.push('Bluetooth headset'));
  await button(page, 'Bluetooth').click();
  await expect(page.getByTestId('entrada')).toHaveText('Em uso: Bluetooth headset');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await asked(page)).toEqual(['default', 'USB audio', 'Speakerphone', 'Bluetooth headset']);
});

test('entrada: cabo lembrado, mas desligado, avisa e segue no microfone', async ({ page }) => {
  await devices(page, ['Padrão', 'Speakerphone', 'Headset earpiece']);
  await page.addInitScript(() => localStorage.setItem('afinador-v1', JSON.stringify({ input: { kind: 'cabo', deviceId: null } })));
  await page.goto('./#afinador');
  await button(page, 'Ligar o afinador').click();
  await expect(page.getByRole('alert')).toContainText('Não encontrei nenhuma entrada por cabo');
  await expect(button(page, 'Microfone')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('corda')).toHaveText('G', { timeout: 15_000 });
  expect(await asked(page)).toEqual(['default']);
});

test('o afinador ligado cabe no celular em pé e deitado e no Windows', async ({ page }) => {
  await page.goto('./#afinador');
  await button(page, 'Ligar o afinador').click();
  for (const size of [
    { width: 412, height: 780 },
    { width: 892, height: 380 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size);
    for (const id of ['padrao', 'meio-tom', 'open-a', 'cromatica']) {
      await page.getByLabel('Afinação').selectOption(id);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await expect(page.getByTestId('medida')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('medida')).toContainText('Hz', { timeout: 10_000 });
    await page.waitForTimeout(400);
  }
  await expect(page.getByRole('alert')).toHaveCount(0);
});
