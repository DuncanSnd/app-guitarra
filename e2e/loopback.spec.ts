import { expect, test, type Page } from '@playwright/test';

/**
 * Liga a saída do app de volta à entrada, com atraso conhecido, como faria um
 * MINI-X que misturasse o som do celular ao sinal da guitarra.
 */
async function simulateLoopback(page: Page, delaySeconds: number, gain: number): Promise<void> {
  await page.addInitScript(
    ({ delaySeconds, gain }) => {
      type Connect = (this: AudioNode, ...args: unknown[]) => AudioNode;
      const connect = AudioNode.prototype.connect as unknown as Connect;
      const returns = new WeakMap<BaseAudioContext, AudioNode>();
      let latest: MediaStreamAudioDestinationNode | null = null;
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(options?: AudioContextOptions) {
          super(options);
          const delay = this.createDelay(1);
          delay.delayTime.value = delaySeconds;
          const level = this.createGain();
          level.gain.value = gain;
          latest = this.createMediaStreamDestination();
          connect.call(delay, level);
          connect.call(level, latest);
          returns.set(this, delay);
        }
      };
      AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
        const target = args[0];
        const back = returns.get(this.context);
        if (back && target === this.context.destination) connect.call(this, back);
        return connect.apply(this, args);
      } as unknown as typeof AudioNode.prototype.connect;
      navigator.mediaDevices.getUserMedia = () => Promise.resolve(latest!.stream.clone());
    },
    { delaySeconds, gain },
  );
}

test('mede o retorno do clique e o atraso', async ({ page }) => {
  await simulateLoopback(page, 0.12, 0.5);
  await page.goto('./#prova');
  await page.getByRole('button', { name: 'Abrir entrada' }).click();
  const step = page.getByTestId('passo-click');
  await step.getByRole('button', { name: /Começar/ }).click();
  await expect(step).toContainText('há retorno interno', { timeout: 25_000 });
  await expect(step).toContainText('8 de 8');

  const text = (await step.textContent())!;
  const delay = Number(/(\d+,\d) ms \(variação/.exec(text)![1]!.replace(',', '.'));
  const spread = Number(/variação de ([\d,]+) ms/.exec(text)![1]!.replace(',', '.'));
  // 120 ms simulados, mais o que o próprio Chrome leva para devolver o som.
  expect(delay).toBeGreaterThanOrEqual(119);
  expect(delay).toBeLessThan(260);
  expect(spread).toBeLessThan(15);
});
