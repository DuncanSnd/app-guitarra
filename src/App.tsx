import { useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { ExplorerPage } from './explorer/ExplorerPage';
import { EarPage } from './ear/EarPage';
import { MorePage } from './more/MorePage';
import { SettingsPage } from './more/SettingsPage';
import { TunerPage } from './more/TunerPage';
import { BackingPage } from './play/BackingPage';
import { MetronomePage } from './play/MetronomePage';
import { ProgressPage } from './practice/ProgressPage';
import { TodayPage } from './practice/TodayPage';
import { ProofPage } from './proof/ProofPage';

/** Rotas por `#`: o GitHub Pages só serve um arquivo HTML. */
interface Screen {
  hash: string;
  name: string;
  page: ComponentType;
}

const TABS: readonly Screen[] = [
  { hash: '', name: 'Hoje', page: TodayPage },
  { hash: '#braco', name: 'Braço', page: ExplorerPage },
  { hash: '#metronomo', name: 'Metrônomo', page: MetronomePage },
  { hash: '#backing', name: 'Backing track', page: BackingPage },
  { hash: '#mais', name: 'Mais', page: MorePage },
];
/** Abertas a partir de "Mais". */
const INNER: readonly Screen[] = [
  { hash: '#ouvido', name: 'Ouvido', page: EarPage },
  { hash: '#afinador', name: 'Afinador', page: TunerPage },
  { hash: '#progresso', name: 'Progresso', page: ProgressPage },
  { hash: '#ajustes', name: 'Ajustes', page: SettingsPage },
];

const subscribe = (listener: () => void): (() => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const isProof = hash === '#prova';
  const screen = [...TABS, ...INNER].find((item) => item.hash === hash) ?? TABS[0]!;
  const tab = INNER.includes(screen) ? TABS.at(-1)! : screen;
  const title = isProof ? 'Prova de áudio' : screen.hash ? screen.name : 'Guitarra';

  useEffect(() => {
    document.title = title;
    window.scrollTo(0, 0);
  }, [title]);

  if (isProof) {
    return (
      <>
        <nav className="back">
          <a href="#mais">◀ Voltar</a>
        </nav>
        <ProofPage />
      </>
    );
  }
  const Page = screen.page;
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
