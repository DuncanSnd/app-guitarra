import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** O relógio que o app lê anda mais rápido, e nenhuma nota soa: só interessa a condução. */
async function hurry(page: Page, speed: number): Promise<void> {
  await page.addInitScript((speed) => {
    const clock = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime')!;
    Object.defineProperty(BaseAudioContext.prototype, 'currentTime', {
      get(this: BaseAudioContext) {
        return (clock.get!.call(this) as number) * speed;
      },
    });
    AudioBufferSourceNode.prototype.start = () => {};
    AudioBufferSourceNode.prototype.stop = () => {};
    AudioNode.prototype.connect = ((target: AudioNode) => target) as typeof AudioNode.prototype.connect;
  }, speed);
}

/** Responde a cada pausa, como quem toca: `answers` em ordem, e a última repetida. */
async function answer(page: Page, ...answers: string[]): Promise<void> {
  await page.evaluate((answers) => {
    let last = '';
    setInterval(() => {
      const title = document.querySelector('.ratings h2')?.textContent ?? '';
      if (title && title !== last) {
        const name = answers.length > 1 ? answers.shift() : answers[0];
        [...document.querySelectorAll<HTMLButtonElement>('.rating')].find((button) => button.textContent === name)?.click();
      }
      last = title;
    }, 20);
  }, answers);
}

interface Saved {
  type: string;
  at: number;
  seconds: number;
  block: string;
  exercise: string;
  rating: string;
  bpm: number;
}
/** O que está de fato gravado no aparelho. */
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
            // O banco devolve pela ordem dos identificadores, que são aleatórios.
            resolve((all.result as Saved[]).sort((a, b) => a.at - b.at));
          };
        };
      }),
  );
const practised = (records: readonly Saved[]): number =>
  records.reduce((sum, item) => sum + (item.type === 'tempo' ? item.seconds : 0), 0);
const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const block = (page: Page) => page.locator('.session-head strong');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('sessão de 5 minutos: um toque começa, os blocos avançam sozinhos e duram 5 minutos', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await hurry(page, 10);
  await page.addInitScript(() => localStorage.setItem('pratica-v1', JSON.stringify({ minutes: 5 })));
  await page.goto('./');
  await expect(page.getByTestId('plano').getByRole('listitem')).toHaveCount(3);
  await button(page, 'Começar').click();
  await answer(page, 'Limpa');
  const seen: string[] = [];
  await expect
    .poll(
      async () => {
        const name = await page.evaluate(() => document.querySelector('.session-head strong')?.textContent ?? '');
        if (name && seen.at(-1) !== name) seen.push(name);
        return page.evaluate(() => document.querySelector('h1')?.textContent);
      },
      { timeout: 40_000, intervals: [100] },
    )
    .toBe('Sessão encerrada');
  expect(seen).toEqual(['Aquecimento', 'Escala', 'Backing track']);
  await expect(page.getByTestId('total')).toHaveText('Você praticou 5 min.');
  await expect(page.locator('.results')).toContainText('De 60 para 64 BPM');

  await button(page, '4 Fiz frases com começo e fim, e silêncio entre elas.').click();
  await expect.poll(async () => (await saved(page)).filter((item) => item.type === 'autoavaliacao').length).toBe(1);
  const records = await saved(page);
  expect(Math.abs(practised(records) - 300)).toBeLessThanOrEqual(20);
  const runs = records.filter((item) => item.type === 'execucao');
  expect(runs.length).toBeGreaterThanOrEqual(3);
  expect(runs.slice(0, 3).map((item) => `${item.exercise} ${item.bpm} ${item.rating}`)).toEqual(
    Array(3).fill('e-menor-1 60 limpa'),
  );

  await button(page, 'Concluir').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 de 5 dias');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 de 5 dias');
  expect(errors).toEqual([]);
});

test('sem resposta, a execução não conta; a resposta pode ser trocada durante a pausa', async ({ page }) => {
  await hurry(page, 4);
  await page.goto('./');
  await button(page, 'Começar').click();
  await button(page, 'Pular').click();
  await expect(block(page)).toHaveText('Escala');
  await button(page, 'Tocar agora').click();
  await expect(page.getByTestId('fase')).toHaveText('Execução 1');
  await expect(page.getByRole('heading', { name: 'Como foi a execução 1?' })).toBeVisible();
  await expect(page.getByTestId('fase')).toHaveText('Execução 2');
  await expect(page.getByRole('heading', { name: 'Como foi a execução 2?' })).toBeVisible({ timeout: 10_000 });
  await button(page, 'Não saiu').click();
  await button(page, 'Quase').click();
  await expect(button(page, 'Quase')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('fase')).toHaveText('Execução 3');
  await expect.poll(async () => (await saved(page)).filter((item) => item.type === 'execucao').map((item) => item.rating)).toEqual(['quase']);
});

test('fechar no meio não perde o que foi feito, e dá para continuar do mesmo bloco', async ({ page, context }) => {
  await hurry(page, 10);
  // Pior caso: o banco não termina nenhuma gravação antes de a página fechar.
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = () => {
      throw new Error('fechado antes de gravar');
    };
  });
  await page.goto('./');
  await button(page, 'Começar').click();
  await expect(block(page)).toHaveText('Escala', { timeout: 15_000 });
  await button(page, 'Tocar agora').click();
  await button(page, 'Limpa').click({ timeout: 15_000 });
  await page.waitForTimeout(100);
  await page.close();

  const again = await context.newPage();
  await again.goto('./');
  await expect(again.getByText('Sessão interrompida no bloco 2 de 5.')).toBeVisible();
  await expect.poll(async () => (await saved(again)).filter((item) => item.type === 'execucao').length).toBe(1);
  const records = await saved(again);
  const pending = (): Promise<number> =>
    again.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('pendente-')).length);
  await expect.poll(pending).toBe(0);
  expect(practised(records.filter((item) => item.block === 'aquecimento'))).toBeGreaterThan(50);
  expect(practised(records.filter((item) => item.block === 'escala'))).toBeGreaterThan(10);
  await button(again, 'Continuar').click();
  await expect(block(again)).toHaveText('Escala');
});

test('ouvir o exemplo volta ao exercício; pausar segura o relógio', async ({ page }) => {
  await hurry(page, 6);
  await page.goto('./');
  await button(page, 'Começar').click();
  await button(page, 'Pular').click();
  await button(page, 'Ouvir').click();
  await expect(page.getByTestId('fase')).toHaveText('Ouvindo o exemplo');
  await expect(page.getByTestId('fase')).toContainText('Começa em', { timeout: 10_000 });
  await expect(page.getByTestId('fase')).toHaveText('Execução 1', { timeout: 10_000 });
  await button(page, 'Pausar').click();
  await expect(button(page, 'Continuar')).toBeVisible();
  const left = await page.getByTestId('resta').textContent();
  await page.waitForTimeout(800);
  await expect(page.getByTestId('resta')).toHaveText(left!);
  await button(page, 'Continuar').click();
  await expect(page.getByTestId('resta')).not.toHaveText(left!);
});

test('diagnóstico: mede até onde saiu limpo e define o começo', async ({ page }) => {
  await hurry(page, 12);
  await page.goto('./');
  await button(page, 'Fazer o diagnóstico').click();
  // Palhetada: duas limpas e um erro. As outras: erro logo de início.
  await answer(page, 'Limpa', 'Limpa', 'Não saiu');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Diagnóstico encerrado', { timeout: 40_000 });
  const result = page.getByRole('region', { name: 'Resultado' });
  await expect(result).toContainText('Palhetada alternadalimpo até 76 BPM');
  await expect(result).toContainText('Escala maiornão foi possível avaliar');
  await button(page, 'Concluir').click();
  await expect(button(page, 'Refazer o diagnóstico')).toBeVisible();
  expect((await saved(page)).filter((item) => item.type === 'execucao')).toEqual([]);
});

test('a banda toca de verdade na sessão, sem abrir o microfone', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { sounds: number; micro: number };
    seen.sounds = 0;
    seen.micro = 0;
    navigator.mediaDevices.getUserMedia = () => {
      seen.micro++;
      return Promise.reject(new Error('não deveria abrir'));
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?]) {
      seen.sounds++;
      return start.apply(this, args);
    };
  });
  await page.goto('./');
  await button(page, 'Começar').click();
  for (let i = 0; i < 3; i++) await button(page, 'Pular').click();
  await expect(block(page)).toHaveText('Backing track');
  await button(page, 'Tocar agora').click();
  await expect(page.getByTestId('proximo')).toContainText('em 4 tempos', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => {
    const { sounds, micro } = window as unknown as { sounds: number; micro: number };
    return { sounds, micro };
  });
  expect(seen.sounds).toBeGreaterThan(20);
  expect(seen.micro).toBe(0);
  await expect(page.getByText('Os sons gravados não carregaram')).toHaveCount(0);
});

test('backup: exporta, importa em outro aparelho e não duplica', async ({ page, browser }) => {
  await hurry(page, 10);
  await page.goto('./');
  await button(page, 'Começar').click();
  await expect(block(page)).toHaveText('Escala', { timeout: 15_000 });
  await button(page, 'Encerrar').click();
  await button(page, 'Concluir').click();
  await page.goto('./#ajustes');
  const download = page.waitForEvent('download');
  await button(page, 'Exportar').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^guitarra-\d{4}-\d\d-\d\d\.json$/);
  const text = readFileSync(await file.path(), 'utf8');
  const total = (await saved(page)).length;
  expect(total).toBeGreaterThan(0);

  const other = await browser.newPage();
  await other.goto('http://localhost:4173/app-guitarra/#ajustes');
  const input = other.getByLabel('Arquivo de backup');
  const backup = { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) };
  await input.setInputFiles(backup);
  await expect(other.getByText(`${total} registros novos.`)).toBeVisible();
  await input.setInputFiles(backup);
  await expect(other.getByText('Nenhum registro novo')).toBeVisible();
  await input.setInputFiles({ ...backup, buffer: Buffer.from('{"x":1}') });
  await expect(other.getByText('não é um backup deste app')).toBeVisible();
  expect(await saved(other)).toEqual(await saved(page));
  await other.goto('http://localhost:4173/app-guitarra/#progresso');
  await expect(other.locator('.weeks li').last()).toContainText('1');
  await other.close();
});

test('atraso do Bluetooth: o clarão espera o tempo escolhido depois do clique', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.getItem('atraso-visual-v1') ?? localStorage.setItem('atraso-visual-v1', '400');
    const seen = window as unknown as { gaps: number[] };
    seen.gaps = [];
    const clicks: { context: BaseAudioContext; time: number }[] = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?]) {
      clicks.push({ context: this.context, time: args[0] ?? 0 });
      return start.apply(this, args);
    };
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) {
          if (node.parentElement?.className !== 'flash') continue;
          const context = clicks[0]!.context as AudioContext;
          const heard = context.currentTime - context.outputLatency;
          seen.gaps.push(heard - clicks.filter((click) => click.time <= heard).at(-1)!.time);
        }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('./#ajustes');
  await expect(page.getByText('400 ms')).toBeVisible();
  await button(page, 'Ligar o teste').click();
  await page.waitForTimeout(4500);
  await button(page, 'Parar o teste').click();
  const gaps = await page.evaluate(() => (window as unknown as { gaps: number[] }).gaps);
  expect(gaps.length).toBeGreaterThanOrEqual(3);
  for (const gap of gaps) expect(Math.abs(gap - 0.4)).toBeLessThan(0.08);
  await button(page, 'Mais 10 ms').click();
  await page.reload();
  await expect(page.getByText('410 ms')).toBeVisible();
});

test('praticar um só exercício, pelo progresso', async ({ page }) => {
  await page.goto('./#mais');
  await page.getByRole('link', { name: /^Progresso/ }).click();
  await page.getByRole('button', { name: /^Palhetada com troca de corda/ }).click();
  await button(page, 'Praticar 3 minutos').click();
  await expect(page.getByTestId('resta')).toHaveText(/^(3:00|2:5\d)$/);
  await expect(button(page, 'Tocar agora')).toBeEnabled();
});

test('tudo cabe no celular em pé e deitado e no Windows', async ({ page }) => {
  await page.goto('./');
  for (const size of [
    { width: 412, height: 780 },
    { width: 892, height: 380 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size);
    for (const screen of ['', '#mais', '#progresso', '#ajustes', '#afinador']) {
      await page.goto(`./${screen}`);
      await expect(page.locator('h1')).toBeVisible();
      expect(await overflow(page), `${screen} ${size.width}`).toBe(0);
    }
    await page.goto('./');
    await button(page, 'Começar').click();
    await button(page, 'Pular').click();
    await expect(block(page)).toHaveText('Escala');
    expect(await overflow(page)).toBe(0);
    await button(page, 'Tocar agora').click();
    await expect(page.locator('.session-tempo')).toBeVisible();
    await expect(page.locator('.tab').first()).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Pular')).toBeInViewport({ ratio: 1 });
    await button(page, 'Pular').click();
    await button(page, 'Pular').click();
    await expect(block(page)).toHaveText('Backing track');
    await button(page, 'Tocar agora').click();
    await expect(page.getByTestId('proximo')).toContainText(' em ', { timeout: 15_000 });
    await expect(page.locator('.fretboard svg')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('acorde')).toBeInViewport({ ratio: 1 });
    expect(await overflow(page)).toBe(0);
    await button(page, 'Encerrar').click();
    expect(await overflow(page)).toBe(0);
  }
});
