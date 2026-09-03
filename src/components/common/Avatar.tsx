import avatarsData from '../../data/avatars.json';

const ART: Record<string, { c: string; art: string }> = avatarsData.art;
export const AVATAR_NAME: Record<string, string> = avatarsData.name;
export const AVATAR_IDS: string[] = Object.keys(ART);

export function Avatar({ id, size = 40, className }: { id: string; size?: number; className?: string }) {
  const a = ART[id];
  if (!a) return null;
  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={['avatar-svg', className].filter(Boolean).join(' ')}
      dangerouslySetInnerHTML={{ __html: a.art }}
    />
  );
}
