import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { reloadOnStaleChunks } from './freshBuild';
import { PhoneApp } from './PhoneApp';

reloadOnStaleChunks();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp />
  </StrictMode>,
);
