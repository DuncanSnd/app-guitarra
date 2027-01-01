import { expect, test, type Page } from '@playwright/test';

interface Saved {
  type: string;
  at: number;
  item: string;
  answer: string | null;
  ms: number | null;
  block: string;
  seconds: number;
  session: string;
  step: string;
}
const saved = (page: Page): Promise<Saved[]> =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('guitarra');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('registros').objectStore('registros').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve((all.result as Saved[]).sort((a, b) => a.at - b.at));
          };
        };
      }),
  );

/** Anota as notas de cada pergunta pelo que foi mandado ao fone: arquivo ou síntese, e altura. */
async function spy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = window as unknown as { started: { time: number; rate: number }[]; micro: number; highest: number };
    seen.started = [];
    seen.micro = 0;
    seen.highest = 0;
    navigator.mediaDevices.getUserMedia = () => {
      seen.micro++;
      return Promise.reject(new Error('não deveria abrir'));
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?]) {
      seen.started.push({ time: args[0] ?? 0, rate: this.playbackRate.value });
      return start.apply(this, args);
    };
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] === this.context.destination) {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 8192;
        connect.call(this, analyser);
        const data = new Float32Array(analyser.fftSize);
        setInterval(() => {
          analyser.getFloatTimeDomainData(data);
          for (const value of data) seen.highest = Math.max(seen.highest, Math.abs(value));
        }, 80);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
}
/** Nivelamento antigo: começa a trilha em um passo adiantado. */
const placed = async (page: Page, passed: string[]): Promise<void> => {
  await page.addInitScript((passed) => {
    const record = { id: 'nivel', at: Date.now() - 86_400_000, session: 'n', type: 'nivelamento', passed };
    localStorage.setItem('pendente-nivel', JSON.stringify(record));
  }, passed);
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const trainer = (page: Page, phase: string) => page.locator(`.ear[data-phase=${phase}]`);
const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const LEVEL_1 = ['direcao', '1-asc-a', '1-asc-b', '1-desc', '1-harm'];
const LEVEL_2 = ['2-asc-a', '2-asc-b', '2-desc', '2-harm'];
const LEVEL_3 = ['3-asc-a', '3-asc-b', '3-desc', '3-harm', '3-misto'];

test('treino avulso: cada resposta é gravada na hora, com o acerto que a tela mostrou', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await spy(page);
  await page.goto('./');
  await page.getByRole('link', { name: 'Treinar só o ouvido' }).click();
  await button(page, 'Começar').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Subiu, desceu ou igual');
  await button(page, 'Ouvir Subiu').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { started: unknown[] }).started.length)).toBe(2);
  await button(page, 'Começar').click();

  let right = 0;
  for (let i = 0; i < 6; i++) {
    await expect(trainer(page, 'pergunta')).toBeVisible();
    await page.waitForTimeout(i === 0 ? 1600 : 250);
    await button(page, 'Subiu').click();
    await expect(trainer(page, 'certo').or(trainer(page, 'errado'))).toBeVisible();
    if (await trainer(page, 'errado').isVisible()) {
      await expect(page.locator('[data-state=certa]')).toHaveCount(1);
      await expect(page.locator('[data-state=errada]')).toHaveText('Subiu');
      await button(page, 'Próxima').click();
    } else {
      right++;
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Certo!');
    }
  }
  await expect(trainer(page, 'pergunta')).toBeVisible();
  await expect(page.getByTestId('placar')).toHaveText(`${right} de 6`);
  const answers = (await saved(page)).filter((item) => item.type === 'ouvido');
  expect(answers).toHaveLength(6);
  expect(answers.filter((item) => item.item === 'direcao/sobe')).toHaveLength(right);
  // Respondeu cerca de 0,6 s depois da segunda nota: a primeira termina em 0,15 + 0,8 s.
  expect(answers[0]!.ms).toBeGreaterThan(200);
  expect(answers[0]!.ms).toBeLessThan(1500);
  await button(page, 'Encerrar').click();
  await expect(page.getByText(`Ouvido: ${right} de 6 certas`)).toBeVisible();
  expect((await saved(page)).filter((item) => item.type === 'tempo').map((item) => item.block)).toEqual(['ouvido']);
  expect(await page.evaluate(() => (window as unknown as { micro: number }).micro)).toBe(0);
  expect(errors).toEqual([]);
});

test('ao errar, toca a minha resposta e a certa, em sequência, e o som volta pouco depois', async ({ page }) => {
  await spy(page);
  await placed(page, LEVEL_1);
  await page.goto('./#ouvido');
  await button(page, 'Começar').click();
  await button(page, 'Começar').click();
  // "3ª menor" até errar.
  for (let i = 0; i < 20; i++) {
    await expect(trainer(page, 'pergunta')).toBeVisible();
    await page.locator('.ear-answers button').first().click();
    await expect(trainer(page, 'certo').or(trainer(page, 'errado'))).toBeVisible();
    if (await trainer(page, 'errado').isVisible()) break;
  }
  const mine = page.locator('.ear-compare span').first();
  const correct = page.locator('.ear-compare span').last();
  await expect(mine).toHaveAttribute('data-playing', 'true');
  await expect(correct).toHaveAttribute('data-playing', 'true', { timeout: 6000 });
  await expect(mine).not.toHaveAttribute('data-playing', 'true');
  await page.waitForTimeout(1200);
  const started = await page.evaluate(() => (window as unknown as { started: { time: number }[] }).started);
  // Duas notas da minha resposta e, depois de soarem, as duas da certa.
  const [a, b, c, d] = started.slice(-4).map(({ time }) => time) as [number, number, number, number];
  expect(b - a).toBeCloseTo(0.8, 3);
  expect(c - a).toBeCloseTo(3.2, 3);
  expect(d - c).toBeCloseTo(0.8, 3);

  const missed = (await saved(page)).filter((item) => item.type === 'ouvido').at(-1)!.item;
  for (let i = 0; i < 4; i++) {
    await button(page, 'Próxima').click();
    await expect(trainer(page, 'pergunta')).toBeVisible();
    await button(page, 'Não sei').click();
    await expect(trainer(page, 'errado')).toBeVisible();
  }
  const next = (await saved(page)).filter((item) => item.type === 'ouvido').slice(-4).map((item) => item.item);
  expect(next).toContain(missed);
});

test('nivelamento: quem não sabe começa do começo; interrompido, não pula nada', async ({ page }) => {
  await page.goto('./#ouvido');
  await button(page, 'Fazer o nivelamento').click();
  await button(page, 'Começar').click();
  for (let i = 0; i < 4; i++) {
    await expect(trainer(page, 'pergunta')).toBeVisible();
    await button(page, 'Não sei').click();
    await page.waitForTimeout(350);
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nivelamento encerrado');
  await expect(page.getByText('Você começa pelo primeiro passo.')).toBeVisible();
  await button(page, 'Concluir').click();
  await button(page, 'Fazer de novo').click();
  await button(page, 'Encerrar').click();
  await expect(page.getByText('nenhum passo foi pulado')).toBeVisible();
  expect((await saved(page)).filter((item) => item.type === 'ouvido')).toEqual([]);
});

test('na sessão de 15 minutos, o bloco de ouvido começa e termina sozinho, e a sessão segue', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('pratica-v1', JSON.stringify({ minutes: 15 })));
  await page.goto('./');
  await expect(page.getByTestId('plano')).toContainText('OuvidoSubiu, desceu ou igual2 min');
  await button(page, 'Começar').click();
  const name = page.locator('.session-head strong');
  for (let i = 0; i < 10 && (await name.textContent()) !== 'Ouvido'; i++) {
    await button(page, 'Pular').click();
    await page.clock.runFor(200);
  }
  await expect(name).toHaveText('Ouvido');
  await expect(page.getByRole('button', { name: /^Começar \(\d+\)$/ })).toBeVisible();
  await page.clock.runFor(26_000);
  await expect(trainer(page, 'pergunta')).toBeVisible();
  await button(page, 'Não sei').click();
  // Sem ninguém responder, o tempo acaba e a revisão começa.
  for (let i = 0; i < 22; i++) await page.clock.runFor(5000);
  await expect(name).toHaveText('Revisão');
  const records = await saved(page);
  expect(records.filter((item) => item.type === 'ouvido')).toHaveLength(1);
  // Só conta o tempo em que houve prática: a espera parada fica de fora.
  const seconds = records.filter((item) => item.block === 'ouvido').reduce((sum, item) => sum + item.seconds, 0);
  expect(seconds).toBeGreaterThan(40);
  expect(seconds).toBeLessThan(75);
  await button(page, 'Encerrar').click();
  await expect(page.getByText('Ouvido: 0 de 1 certas')).toBeVisible();
});

test('volume: a pergunta soa no nível da banda e não distorce', async ({ page }) => {
  await spy(page);
  await placed(page, [...LEVEL_1, ...LEVEL_2, ...LEVEL_3]);
  const highest = (): Promise<number> =>
    page.evaluate(() => {
      const seen = window as unknown as { highest: number };
      const { highest } = seen;
      seen.highest = 0;
      return highest;
    });
  await page.goto('./#backing');
  await button(page, 'Começar').click();
  await expect(page.getByTestId('proximo')).toContainText(' em ', { timeout: 20_000 });
  await page.waitForTimeout(3000);
  const bandPeak = await highest();
  await page.goto('./#ouvido');
  await button(page, 'Começar').click();
  await button(page, 'Começar').click();
  const peaks: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(500);
    await highest();
    await button(page, 'Ouvir de novo').click();
    await page.waitForTimeout(900);
    peaks.push(await highest());
    await button(page, 'Não sei').click();
    await button(page, 'Próxima').click();
  }
  for (const peak of peaks) {
    expect(peak).toBeGreaterThan(bandPeak * 0.3);
    expect(peak).toBeLessThan(1);
  }
  await expect(page.getByText('Os sons gravados não carregaram')).toHaveCount(0);
});

test('as telas do ouvido cabem no celular em pé e deitado e no Windows', async ({ page }) => {
  await placed(page, [...LEVEL_1, ...LEVEL_2, ...LEVEL_3.slice(0, 4)]);
  for (const size of [
    { width: 412, height: 780 },
    { width: 892, height: 380 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('./#ouvido');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Treino de ouvido');
    expect(await overflow(page)).toBe(0);
    await button(page, 'Começar').click();
    await button(page, 'Começar').click();
    await expect(page.locator('.ear-answers button')).toHaveCount(12);
    await expect(button(page, '8ª justa')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Não sei')).toBeInViewport({ ratio: 1 });
    await button(page, 'Não sei').click();
    await expect(button(page, 'Próxima')).toBeInViewport({ ratio: 1 });
    expect(await overflow(page)).toBe(0);
    await button(page, 'Encerrar').click();
    await button(page, 'Concluir').click();
  }
});
