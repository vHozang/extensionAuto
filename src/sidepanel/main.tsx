import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { chromeAdapter } from './chrome';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App adapter={chromeAdapter} />
  </StrictMode>,
);
