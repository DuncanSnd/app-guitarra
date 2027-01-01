import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ogg': 'audio/ogg',
  '.webmanifest': 'application/manifest+json',
};

/** Servidor só deste teste, para poder desligar de verdade e publicar outra versão. */
async function serve(change: (path: string, content: Buffer) => Buffer | string, log: string[], port = 0): Promise<Server> {
  const server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://x').pathname.replace('/app-guitarra/', '') || 'index.html';
    log.push(path);
    try {
      const content = change(path, readFileSync(join('dist', path)));
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  return server;
}
const close = (server: Server): Promise<void> =>
  new Promise((done) => {
    server.close(() => done());
    server.closeAllConnections();
  });

test('depois da primeira visita, abre e toca com os sons gravados sem servidor; e avisa de versão nova', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const first = await serve((_, content) => content, []);
  const { port } = first.address() as AddressInfo;
  const home = `http://127.0.0.1:${port}/app-guitarra/`;
  await page.goto(`${home}#ajustes`);
  await expect(page.getByText('Já funciona sem internet, com todos os sons.')).toBeVisible({ timeout: 30_000 });
  await close(first);

  await page.goto('about:blank');
  await page.goto(home);
  await page.getByRole('button', { name: 'Começar', exact: true }).click();
  await expect(page.getByTestId('fase')).toContainText('Começa em');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Pular' }).click();
  await expect(page.locator('.session-head strong')).toHaveText('Backing track');
  await page.getByRole('button', { name: 'Tocar agora' }).click();
  await expect(page.getByTestId('proximo')).toContainText(' em ', { timeout: 20_000 });
  await expect(page.getByText('Os sons gravados não carregaram')).toHaveCount(0);
  await page.getByRole('button', { name: 'Encerrar' }).click();

  // Versão nova: muda só o HTML. O app avisa, e baixa de novo só o que mudou.
  const log: string[] = [];
  const second = await serve(
    (path, content) => {
      if (path === 'index.html') return content.toString().replace('<title>', '<meta name="versao" content="2" /><title>');
      if (path === 'sw.js') return content.toString().replace(/"index\.html":"\w+"/, '"index.html":"nova"');
      return content;
    },
    log,
    port,
  );
  await page.goto(home);
  const update = page.getByRole('button', { name: 'Atualizar' });
  await expect(update).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('meta[name=versao]')).toHaveCount(0);
  await update.click();
  await expect(page.locator('meta[name=versao]')).toHaveCount(1);
  await expect(page.getByText('menos de 1 min').or(page.locator('.week h1'))).not.toHaveCount(0);
  expect(log.filter((path) => path.endsWith('.ogg'))).toEqual([]);
  await close(second);
  expect(errors).toEqual([]);
});
