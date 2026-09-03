import { useEffect, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { sha256 } from '../../repositories/consoleRepo';
import type { ConsoleSettings } from '../../domain/types';

export function PinGate({
  settings,
  onUnlock,
  onExit,
}: {
  settings: ConsoleSettings;
  onUnlock: () => void;
  onExit: () => void;
}) {
  const [digits, setDigits] = useState<string>('');
  const [error, setError] = useState('');
  const [fails, setFails] = useState(0);
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!lockUntil) return;
    const id = setInterval(() => {
      const left = Math.ceil((lockUntil - Date.now()) / 1000);
      setRemaining(Math.max(0, left));
      if (left <= 0) {
        setLockUntil(null);
        setFails(0);
      }
    }, 250);
    return () => clearInterval(id);
  }, [lockUntil]);

  const push = async (d: string) => {
    if (lockUntil) return;
    const next = (digits + d).slice(0, 4);
    setDigits(next);
    setError('');
    if (next.length === 4) {
      const hash = await sha256(next);
      if (hash === settings.pinHash) {
        onUnlock();
      } else {
        const f = fails + 1;
        setFails(f);
        setDigits('');
        if (f >= 5) {
          setLockUntil(Date.now() + 30000);
          setError('連續輸入錯誤 5 次，請稍候 30 秒再試。');
        } else {
          setError(`PIN 不正確（已錯 ${f} 次）`);
        }
      }
    }
  };

  return (
    <div className="teacher tc-pin-gate">
      <div className="tc-pin-card">
        <Icon name="pin" size={36} />
        <h2 style={{ margin: '10px 0 4px', fontFamily: 'var(--display)' }}>教師後台</h2>
        <p style={{ color: 'var(--tc-muted)', fontSize: 13.5, margin: 0 }}>請輸入 4 位數 PIN</p>
        <div className="tc-pin-dots">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={'tc-pin-dot' + (i < digits.length ? ' on' : '')} />
          ))}
        </div>
        {error && <p style={{ color: 'var(--danger)', fontSize: 12.5 }}>{error}{lockUntil ? `（${remaining} 秒）` : ''}</p>}
        <div className="tc-pin-keys">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', ''].map((k, i) =>
            k === '' ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                className="tc-pin-key"
                disabled={!!lockUntil}
                onClick={() => (k === '⌫' ? setDigits((d) => d.slice(0, -1)) : push(k))}
              >
                {k}
              </button>
            ),
          )}
        </div>
        <button className="tc-btn ghost" style={{ marginTop: 16 }} onClick={onExit}>
          <Icon name="home" size={16} />返回開始頁
        </button>
        <p style={{ fontSize: 11, color: 'var(--tc-muted)', marginTop: 14 }}>
          PIN 為防誤觸機制，非資安機制。忘記時可於瀏覽器清除本站資料後重置。
        </p>
      </div>
    </div>
  );
}
