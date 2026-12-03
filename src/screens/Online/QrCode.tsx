import { useMemo } from 'react';
import { encodeQr } from './qr';

/** 以 SVG 畫 QR Code，四周保留 4 格白邊方便掃描。 */
export default function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const grid = encodeQr(text);
    let d = '';
    grid.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return { size: grid.length + 8, path: d };
  }, [text]);
  return <svg className={className} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="#fff" />
    <path d={path} fill="#102a24" />
  </svg>;
}
