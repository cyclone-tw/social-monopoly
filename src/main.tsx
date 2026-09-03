import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/game.css';
import './styles/teacher.css';
import bgCats from './assets/bg-cats.jpg';
import App from './App.tsx';

document.documentElement.style.setProperty('--catbg', `url('${bgCats}')`);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
