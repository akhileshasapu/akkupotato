import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { FinaleText } from '../../vault';

// The last stop: a message, a heart made of all our pictures, and the birthday wish from the back cover.

// Heart outline (original parametric curve), in SVG coordinates.
const HEART: [number, number][] = Array.from({ length: 120 }, (_, i) => {
  const t = (i / 120) * Math.PI * 2;
  const x = 16 * Math.sin(t) ** 3;
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  return [x, -y];
});
const HEART_PATH = `M${HEART.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

function inHeart(x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = HEART.length - 1; i < HEART.length; j = i++) {
    const [xi, yi] = HEART[i];
    const [xj, yj] = HEART[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Squares covering the heart. Every picture first gets a square well inside it, then they repeat.
function layoutTiles(images: string[]) {
  if (images.length === 0) return { size: 0, tiles: [] as { x: number; y: number; src: string }[] };
  let size = 4;
  for (;;) {
    const inner: { x: number; y: number }[] = [];
    const edge: { x: number; y: number }[] = [];
    for (let x = -16; x < 16; x += size) {
      for (let y = -12; y < 17; y += size) {
        if (inHeart(x + size / 2, y + size / 2)) inner.push({ x, y });
        else if ([[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => inHeart(x + a * size, y + b * size))) edge.push({ x, y });
      }
    }
    if (inner.length >= images.length || size < 1) {
      return { size, tiles: [...inner, ...edge].map((t, i) => ({ ...t, src: images[i % images.length] })) };
    }
    size *= 0.94;
  }
}

// Text with a line break at each new line.
const Lines = ({ text }: { text: string }) => <>{text.split('\n').map((line, i) => <Fragment key={i}>{i > 0 && <br />}{line}</Fragment>)}</>;

export default function Finale({ images, text }: { images: string[]; text: FinaleText }) {
  const { size, tiles } = useMemo(() => layoutTiles(images), [images]);
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);

  // Shrink to the window when needed, so this stop never scrolls.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setFit(Math.min(1, (window.innerHeight - 64) / el.offsetHeight));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div ref={ref} className="flex w-full flex-col items-center gap-3 px-4 text-center" style={{ transform: `scale(${fit})` }}>
      <div
        className="font-['Playfair_Display'] text-[18px] font-bold italic leading-snug text-[#fff3d1]"
        style={{ textShadow: '0 1px 2px #000, 0 0 8px rgba(0,0,0,.9)' }}
      >
        <Lines text={text.message} />
      </div>

      <svg viewBox="-16.6 -12.6 33.2 30.2" role="img" aria-label="A heart made of our pictures" className="w-[270px] shrink-0" style={{ filter: 'drop-shadow(0 0 14px rgba(255,79,139,.75))' }}>
        <defs>
          <clipPath id="finaleHeart">
            <path d={HEART_PATH} />
          </clipPath>
        </defs>
        <g clipPath="url(#finaleHeart)">
          <path d={HEART_PATH} fill="#ff8fb1" />
          {tiles.map((t, i) => (
            <image key={i} href={t.src} x={t.x} y={t.y} width={size * 0.96} height={size * 0.96} preserveAspectRatio="xMidYMid slice" />
          ))}
        </g>
        <path d={HEART_PATH} fill="none" stroke="#fff" strokeWidth={0.35} />
      </svg>

      {/* The wish and quote from the back cover, with no background. */}
      <div className="w-full max-w-[760px]">
        <div className="mb-1 font-['Caveat'] text-[44px] font-bold leading-tight text-[#f1d7a3] drop-shadow-lg">{text.wish}</div>
        <div className="mx-auto max-w-[410px] font-['Playfair_Display'] text-[15px] leading-snug tracking-wide text-white drop-shadow-lg">
          <Lines text={text.lines} /><br />
          <span className="font-['Nosifer'] text-[20px] leading-loose tracking-wide text-[#ff1f1f]" style={{ textShadow: '0 0 6px #ff2a2a, 0 0 16px #ff2a2a, 0 0 30px rgba(255,0,0,0.9)' }}>{text.warning}</span>
          <span className="font-['Caveat'] text-[22px] font-bold text-[#f1d7a3]">{text.tail}</span>
        </div>
      </div>
    </div>
  );
}
