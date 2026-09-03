import iconsData from '../../data/icons.json';

const ICONS: Record<string, string> = iconsData;

export function Icon({ name, size = 24, className }: { name: string; size?: number; className?: string }) {
  const path = ICONS[name] || '';
  return (
    <svg
      className={['ic', className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: path }}
    />
  );
}
