import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/game.css';
import bgCats from './assets/bg-cats.jpg';
import App from './App.tsx';

document.documentElement.style.setProperty('--catbg', `url('${bgCats}')`);

// 舊版本機教師後台（#11 已移除）留在瀏覽器的資料：自訂題庫、作答紀錄、PIN。現在沒有程式會讀，開站時清掉。
for (const key of ['settings', 'session', 'decks', 'console', 'results', 'import.tmp']) {
  try { localStorage.removeItem('social.v2.' + key); } catch { /* 無痕模式或存取被擋時略過 */ }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
