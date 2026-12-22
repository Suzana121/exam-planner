// Full font files: unicode-range means the browser fetches only the subsets a page uses.
import '@fontsource/assistant/400.css';
import '@fontsource/assistant/700.css';
import '@fontsource/secular-one/400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
