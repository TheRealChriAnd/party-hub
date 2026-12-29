import { createRoot } from 'react-dom/client';
import '../index.css';
import { TVApp } from './TVApp';

// No StrictMode here: its double-mount would register the room on the signaling server twice.
createRoot(document.getElementById('root')!).render(<TVApp />);
