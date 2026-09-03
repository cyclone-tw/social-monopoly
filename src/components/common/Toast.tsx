import { useEffect } from 'react';
import { Icon } from './Icon';
import { useGameStore } from '../../store/gameStore';

export function Toast() {
  const toast = useGameStore((s) => s.toast);
  const dismiss = useGameStore((s) => s.dismissToast);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismiss, 3000);
    return () => clearTimeout(t);
  }, [toast?.seq, dismiss]);

  if (!toast) return null;
  return (
    <div className="toast">
      <Icon name={toast.icon} size={22} />
      <span>{toast.msg}</span>
    </div>
  );
}
