import { useEffect, useRef } from 'react';

// 撒花與彩帶：全畫面 canvas 疊層，不攔截點擊。減少動畫時不播放。
export type Burst = { key: string; kind: 'correct' | 'stamp' | 'wrong' | 'practice'; colors?: string[] };

const PALETTE = ['#ff5d73', '#ffb627', '#3ec1d3', '#7bd389', '#a77dff', '#ff8c42', '#ffe156'];

type Piece = {
  x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number; color: string;
  shape: 'rect' | 'circle' | 'ribbon'; life: number; wobble: number; length: number;
};

export default function Celebration({ burst, reduced }: { burst: Burst | null; reduced: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pieces = useRef<Piece[]>([]);
  const frame = useRef(0);

  useEffect(() => {
    const el = canvas.current;
    if (!burst || reduced || !el || burst.kind === 'wrong') return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      el.width = window.innerWidth * dpr;
      el.height = window.innerHeight * dpr;
    };
    resize();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const colors = burst.colors?.length ? [...burst.colors, ...PALETTE] : PALETTE;
    const big = burst.kind !== 'practice';
    const count = big ? (burst.kind === 'stamp' ? 220 : 160) : 70;
    const spawn = (originX: number, angle: number, spread: number, speed: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = speed * (0.55 + Math.random() * 0.6);
        const shape = Math.random() < (big ? 0.3 : 0.15) ? 'ribbon' : Math.random() < 0.5 ? 'rect' : 'circle';
        pieces.current.push({
          x: originX, y: h + 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.35,
          size: 6 + Math.random() * 7, color: colors[Math.floor(Math.random() * colors.length)],
          shape, life: 0, wobble: Math.random() * 10, length: 26 + Math.random() * 34,
        });
      }
    };
    // 兩側彩帶砲往中間噴，答對時再從上方撒花。
    spawn(w * 0.08, -Math.PI * 0.36, 0.55, h * 0.035, count / 2);
    spawn(w * 0.92, -Math.PI * 0.64, 0.55, h * 0.035, count / 2);
    if (big) {
      for (let i = 0; i < count / 2; i++) {
        pieces.current.push({
          x: Math.random() * w, y: -20 - Math.random() * h * 0.4, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3,
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, size: 5 + Math.random() * 6,
          color: colors[Math.floor(Math.random() * colors.length)], shape: Math.random() < 0.5 ? 'rect' : 'circle',
          life: 0, wobble: Math.random() * 10, length: 0,
        });
      }
    }
    cancelAnimationFrame(frame.current);
    const tick = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      pieces.current = pieces.current.filter((p) => p.life < 260 && p.y < h + 60);
      for (const p of pieces.current) {
        p.life++;
        p.vy += 0.32;
        p.vx *= 0.985;
        p.vy *= p.vy > 0 ? 0.93 : 0.985;
        p.x += p.vx + Math.sin((p.life + p.wobble) / 9) * 0.9;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.globalAlpha = Math.min(1, (260 - p.life) / 60);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.shape === 'ribbon') {
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let s = 0; s <= 8; s++) {
            const t = s / 8;
            const x = (t - 0.5) * p.length;
            const y = Math.sin(t * Math.PI * 2 + p.life / 6) * 6;
            if (s) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          }
          ctx.stroke();
        } else if (p.shape === 'rect') {
          ctx.scale(1, Math.cos(p.life / 5 + p.wobble));
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (pieces.current.length) frame.current = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    };
    frame.current = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [burst, reduced]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return <canvas ref={canvas} className="online-confetti" aria-hidden="true" />;
}
