import { useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { ExplorerPage } from './explorer/ExplorerPage';
import { BackingPage } from './play/BackingPage';
import { MetronomePage } from './play/MetronomePage';
import { ProofPage } from './proof/ProofPage';

/** Rotas por `#`: o GitHub Pages só serve um arquivo HTML. */
const TABS: readonly { hash: string; name: string; page: ComponentType }[] = [
  { hash: '', name: 'Braço', page: ExplorerPage },
  { hash: '#metronomo', name: 'Metrônomo', page: MetronomePage },
  { hash: '#backing', name: 'Backing track', page: BackingPage },
];

const subscribe = (listener: () => void): (() => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const isProof = hash === '#prova';
  const tab = TABS.find((item) => item.hash === hash) ?? TABS[0]!;
  const title = isProof ? 'Prova de áudio' : tab.hash ? tab.name : 'Guitarra';

  useEffect(() => {
    document.title = title;
    window.scrollTo(0, 0);
  }, [title]);

  if (isProof) {
    return (
      <>
        <nav className="back">
          <a href="#">◀ Voltar ao braço</a>
        </nav>
        <ProofPage />
      </>
    );
  }
  const Page = tab.page;
  return (
    <>
      <nav className="app-nav" aria-label="Telas">
        {TABS.map((item) => (
          <a key={item.hash} href={item.hash || '#'} aria-current={item === tab ? 'page' : undefined}>
            {item.name}
          </a>
        ))}
      </nav>
      <Page />
    </>
  );
}
