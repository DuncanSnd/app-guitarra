import { useEffect, useSyncExternalStore } from 'react';
import { ExplorerPage } from './explorer/ExplorerPage';
import { ProofPage } from './proof/ProofPage';

const subscribe = (listener: () => void): (() => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

/** Rotas por `#`: o GitHub Pages só serve um arquivo HTML. */
export function App() {
  const isProof = useSyncExternalStore(subscribe, () => window.location.hash) === '#prova';

  useEffect(() => {
    document.title = isProof ? 'Prova de áudio' : 'Guitarra';
    window.scrollTo(0, 0);
  }, [isProof]);

  if (!isProof) return <ExplorerPage />;
  return (
    <>
      <nav className="back">
        <a href="#">◀ Voltar ao braço</a>
      </nav>
      <ProofPage />
    </>
  );
}
