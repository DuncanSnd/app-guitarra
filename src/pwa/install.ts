/** Instalação, uso sem internet e versão nova. */

import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

interface PwaState {
  installed: boolean;
  /** Abre o pedido do navegador; `null` quando ele não oferece. */
  install: (() => void) | null;
  offline: 'pronto' | 'baixando' | 'nao';
  /** Recarrega na versão nova; `null` quando não há. */
  update: (() => void) | null;
}

let state: PwaState = { installed: false, install: null, offline: 'nao', update: null };
const listeners = new Set<() => void>();
const publish = (change: Partial<PwaState>): void => {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
};

export const useInstall = (): PwaState =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

function follow(registration: ServiceWorkerRegistration): void {
  const offerUpdate = (worker: ServiceWorker): void => {
    publish({
      update: () => {
        navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
        worker.postMessage('ativar');
      },
    });
  };
  if (registration.active) publish({ offline: 'pronto' });
  if (registration.waiting && registration.active) offerUpdate(registration.waiting);
  const watch = (): void => {
    const worker = registration.installing;
    if (!worker) return;
    const isFirst = !registration.active;
    if (isFirst) publish({ offline: 'baixando' });
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && !isFirst) offerUpdate(worker);
      if (worker.state === 'activated') publish({ offline: 'pronto' });
      if (worker.state === 'redundant' && isFirst) publish({ offline: 'nao' });
    });
  };
  watch();
  registration.addEventListener('updatefound', watch);
}

export function setupPwa(): void {
  publish({ installed: window.matchMedia('(display-mode: standalone)').matches });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    const prompt = event as InstallPrompt;
    publish({
      install: () => {
        publish({ install: null });
        void prompt.prompt();
      },
    });
  });
  window.addEventListener('appinstalled', () => publish({ installed: true, install: null }));

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    .then(follow)
    .catch(() => {}); // sem ele, o app funciona igual, só que com internet
}
