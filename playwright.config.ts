import { defineConfig } from '@playwright/test';

/** Usa o Chrome já instalado, com tela do tamanho de um Galaxy S25+. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 8, // os testes quase só esperam o áudio em tempo real; usam pouca CPU
  timeout: 45_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173/app-guitarra/',
    channel: 'chrome',
    viewport: { width: 412, height: 891 },
    serviceWorkers: 'block', // só o teste de uso sem internet liga
  },
  // Com E2E_SERVER=1, usa um servidor já aberto: permite rodar grupos de testes ao mesmo tempo.
  webServer: process.env.E2E_SERVER
    ? undefined
    : {
        command: 'npm run build && npm run preview',
        url: 'http://localhost:4173/app-guitarra/',
        reuseExistingServer: false,
      },
});
