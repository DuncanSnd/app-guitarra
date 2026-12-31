import { expect, test, type Page } from '@playwright/test';

interface Started {
  time: number;
  /** Duração da amostra, em segundos: identifica o som. */
  length: number;
}

/** Anota o instante de cada som agendado e se o microfone foi pedido. */
async function spy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = window as unknown as { started: { time: number; length: number }[]; micro: number; peak: () => number };
    seen.started = [];
    seen.micro = 0;
    navigator.mediaDevices.getUserMedia = () => {
      seen.micro++;
      return Promise.reject(new Error('não deveria abrir'));
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?]) {
      seen.started.push({ time: args[0] ?? 0, length: this.buffer!.duration });
      return start.apply(this, args);
    };
    // Mede o que de fato sai para o fone.
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] === this.context.destination) {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 8192;
        connect.call(this, analyser);
        const data = new Float32Array(analyser.fftSize);
        seen.peak = () => {
          analyser.getFloatTimeDomainData(data);
          return data.reduce((highest, value) => Math.max(highest, Math.abs(value)), 0);
        };
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
}

const started = (page: Page): Promise<Started[]> =>
  page.evaluate(() => (window as unknown as { started: Started[] }).started);
const peak = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { peak: () => number }).peak());
const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.beforeEach(async ({ page }) => spy(page));

test('metrônomo: cliques no lugar exato, mesmo com a página ocupada', async ({ page }) => {
  await page.goto('./#metronomo');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Mais 5 BPM' }).click();
  await expect(page.getByTestId('bpm')).toHaveText('120');
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(page.getByRole('button', { name: 'Parar' })).toBeVisible();

  // Trava a página por instantes menores que a antecedência do agendador.
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const until = performance.now() + 180;
      while (performance.now() < until);
    });
  }
  await expect.poll(async () => (await started(page)).length).toBeGreaterThan(8);
  const clicks = await started(page);
  clicks.forEach(({ time }, index) => expect(Math.abs(time - clicks[0]!.time - index * 0.5)).toBeLessThan(1e-6));
  expect(await peak(page)).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Parar' }).click();
  await page.waitForTimeout(400);
  const total = (await started(page)).length;
  await page.waitForTimeout(700);
  expect((await started(page)).length).toBe(total);
});

test('metrônomo: subdivisão, tempo mudo e memória', async ({ page }) => {
  await page.goto('./#metronomo');
  await page.getByLabel('Tempos por compasso').selectOption('3');
  await page.getByLabel('Subdivisão').selectOption('tercinas');
  const second = page.getByRole('button', { name: /^Tempo 2/ });
  await second.click();
  await expect(second).toHaveAccessibleName('Tempo 2: mudo');
  await page.reload();
  await expect(page.getByRole('button', { name: /^Tempo \d/ })).toHaveCount(3);
  await expect(second).toHaveAccessibleName('Tempo 2: mudo');
  await expect(page.getByLabel('Subdivisão')).toHaveValue('tercinas');
});

test('backing track: conta, toca, mostra acorde, pausa e para', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./#backing');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Am – G');
  await page.getByLabel('BPM', { exact: true }).fill('240'); // 4 compassos em 4 segundos
  await page.getByRole('button', { name: 'Começar' }).click();

  const chord = page.getByTestId('acorde');
  const next = page.getByTestId('proximo');
  await expect(next).toHaveText('Contagem');
  await expect(next).toContainText(/G em \d (tempo|compasso)/);
  await expect(chord).toHaveText('Am');
  await expect(page.locator('.app-nav')).toBeHidden();
  // Acorde, braço e botões cabem juntos na tela.
  await expect(page.getByRole('region', { name: 'Escala sugerida no braço' }).locator('svg')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Parar' })).toBeInViewport({ ratio: 1 });
  expect(await overflow(page)).toBe(0);

  await expect(chord).toHaveText('G');
  await expect(page.locator('[data-kind="fora"]').first()).toContainText('B'); // terça do G, fora da pentatônica
  const loud = await peak(page);
  expect(loud).toBeGreaterThan(0.05);
  expect(loud).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();
  const paused = (await started(page)).length;
  await page.waitForTimeout(600);
  expect((await started(page)).length).toBe(paused);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect.poll(async () => (await started(page)).length).toBeGreaterThan(paused);
  await expect(chord).toHaveText('Am');

  await page.getByRole('button', { name: 'Parar' }).click();
  await expect(page.getByRole('button', { name: 'Começar' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { micro: number }).micro)).toBe(0);
  expect(errors).toEqual([]);
});

test('backing track: termina sozinha na duração calculada', async ({ page }) => {
  // Só o relógio que o app lê anda 10 vezes mais rápido: 1 minuto vira 6 segundos.
  await page.addInitScript(() => {
    localStorage.setItem('backing-v1', JSON.stringify({ progressionId: 'g-d-em-c', bpm: 240, minutes: 1 }));
    const clock = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime')!;
    Object.defineProperty(BaseAudioContext.prototype, 'currentTime', {
      get(this: BaseAudioContext) {
        return (clock.get!.call(this) as number) * 10;
      },
    });
    // As notas ficariam agendadas dez vezes adiante, aos milhares: aqui só interessa o relógio.
    AudioBufferSourceNode.prototype.start = () => {};
    AudioBufferSourceNode.prototype.stop = () => {};
    AudioNode.prototype.connect = ((target: AudioNode) => target) as typeof AudioNode.prototype.connect;
  });
  await page.goto('./#backing');
  await expect(page.getByTestId('duracao')).toHaveText('1:00 (15 voltas)');
  // O último compasso dura um décimo de segundo: anota tudo o que passou pela tela.
  await page.evaluate(() => {
    const seen = window as unknown as { shown: string[]; began: number };
    seen.shown = [];
    const read = (id: string) => document.querySelector(`[data-testid=${id}]`)?.textContent;
    new MutationObserver(() => {
      if (!read('proximo')) return;
      if (seen.shown.length === 0) seen.began = performance.now();
      seen.shown.push(`${read('acorde')}: ${read('proximo')}`);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const start = page.getByRole('button', { name: 'Começar' });
  await start.click();
  await expect(start).toBeHidden();
  await expect(start).toBeVisible({ timeout: 15_000 });
  // Conta a partir da contagem, sem o preparo dos sons, e já na escala da música.
  const seconds = await page.evaluate(() => (performance.now() - (window as unknown as { began: number }).began) / 100);
  expect(seconds).toBeGreaterThan(55);
  expect(seconds).toBeLessThan(80);
  const shown = await page.evaluate(() => (window as unknown as { shown: string[] }).shown);
  expect(shown.at(-1)).toBe('G: Final');
});

test('backing track: trocar a progressão traz estilo, BPM e duração dela', async ({ page }) => {
  await page.goto('./#backing');
  await page.getByLabel('Duração').selectOption('1');
  await page.getByLabel('Progressão').selectOption('blues');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Blues de 12 compassos em A7');
  await expect(page.getByRole('list', { name: 'Acordes, um por compasso' }).getByRole('listitem')).toHaveCount(12);
  await expect(page.getByRole('combobox', { name: /^Estilo/ })).toHaveValue('shuffle');
  await expect(page.getByTestId('duracao')).toHaveText('1:03 (2 voltas)');
});

test('sair da tela para o som', async ({ page }) => {
  await page.goto('./#metronomo');
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect.poll(async () => (await started(page)).length).toBeGreaterThan(1);
  await page.getByRole('link', { name: 'Backing track' }).click();
  await page.waitForTimeout(400);
  const total = (await started(page)).length;
  await page.waitForTimeout(900);
  expect((await started(page)).length).toBe(total);
});

test('as telas cabem no celular em pé e deitado e no Windows', async ({ page }) => {
  for (const size of [
    { width: 412, height: 780 },
    { width: 892, height: 380 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('./#metronomo');
    expect(await overflow(page)).toBe(0);
    await page.goto('./#backing');
    expect(await overflow(page)).toBe(0);
    await page.getByRole('button', { name: 'Começar' }).click();
    await expect(page.getByTestId('proximo')).toContainText(' em ');
    expect(await overflow(page)).toBe(0);
    await expect(page.getByTestId('acorde')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.fretboard svg')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Parar' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Parar' }).click();
  }
});
