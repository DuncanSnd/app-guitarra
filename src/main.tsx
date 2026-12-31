import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProofPage } from './proof/ProofPage';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProofPage />
  </StrictMode>,
);
