import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './explorer/explorer.css';
import './play/play.css';
import './practice/practice.css';
import './ear/ear.css';
import './more/tuner.css';
import { setupPwa } from './pwa/install';

setupPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
