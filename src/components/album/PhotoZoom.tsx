import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Box = { left: number; top: number; width: number; height: number };
type Phase = 'enter' | 'open' | 'closing';
interface Zoomed { src: string; from: Box; natural: { w: number; h: number } | null; phase: Phase }
type OpenFn = (src: string, el: HTMLElement) => void;

const ZoomContext = createContext<OpenFn | null>(null);
const DURATION = 450;
const EASE = 'cubic-bezier(0.45, 0.05, 0.2, 1)';

// Returns a function that opens a picture from the element that was clicked (null outside the provider).
export function useZoom(): OpenFn | null {
  return useContext(ZoomContext);
}

// Original size, shrunk only when it would not fit on the screen.
function targetBox(natural: { w: number; h: number }): Box {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(1, (vw * 0.92) / natural.w, (vh * 0.92) / natural.h);
  const width = natural.w * scale;
  const height = natural.h * scale;
  return { left: (vw - width) / 2, top: (vh - height) / 2, width, height };
}

export function ZoomProvider({ children }: { children: ReactNode }) {
  const [zoom, setZoom] = useState<Zoomed | null>(null);

  const open = useCallback<OpenFn>((src, el) => {
    const r = el.getBoundingClientRect();
    const from = { left: r.left, top: r.top, width: r.width, height: r.height };
    setZoom({ src, from, natural: null, phase: 'enter' });
    const img = new Image();
    img.onload = () =>
      setZoom((z) => (z && z.src === src ? { ...z, natural: { w: img.naturalWidth, h: img.naturalHeight } } : z));
    img.src = src;
  }, []);

  const close = useCallback(() => {
    setZoom((z) => (z && z.phase !== 'closing' ? { ...z, phase: 'closing' } : z));
  }, []);

  // Once the picture's size is known, grow it on the next frame so the move animates.
  useEffect(() => {
    if (!zoom || zoom.phase !== 'enter' || !zoom.natural) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => setZoom((z) => (z && z.phase === 'enter' ? { ...z, phase: 'open' } : z)))
    );
    return () => cancelAnimationFrame(id);
  }, [zoom]);

  // After the shrink animation finishes, remove the layer.
  const closing = zoom?.phase === 'closing';
  useEffect(() => {
    if (!closing) return;
    const id = window.setTimeout(() => setZoom(null), DURATION);
    return () => window.clearTimeout(id);
  }, [closing]);

  // Escape closes the picture too.
  const isOpen = zoom !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

  const visible = zoom?.phase === 'open';
  const box = zoom ? (visible && zoom.natural ? targetBox(zoom.natural) : zoom.from) : null;

  return (
    <ZoomContext.Provider value={open}>
      {children}
      {zoom && box && createPortal(
        <div
          onClick={(e) => { e.stopPropagation(); close(); }}
          onPointerDown={(e) => e.stopPropagation()}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, cursor: 'zoom-out' }}
        >
          <div style={{
            position: 'absolute', inset: 0, background: 'rgba(8,6,14,0.84)',
            opacity: visible ? 1 : 0, transition: `opacity ${DURATION}ms ${EASE}`,
          }} />
          <img
            src={zoom.src} alt="" draggable={false}
            style={{
              position: 'fixed', left: box.left, top: box.top, width: box.width, height: box.height,
              objectFit: 'contain', borderRadius: 4,
              boxShadow: visible ? '0 20px 60px rgba(0,0,0,.6)' : 'none',
              transition: `left ${DURATION}ms ${EASE}, top ${DURATION}ms ${EASE}, width ${DURATION}ms ${EASE}, height ${DURATION}ms ${EASE}, box-shadow ${DURATION}ms ${EASE}`,
            }}
          />
          <button
            type="button"
            aria-label="Close"
            onClick={(e) => { e.stopPropagation(); close(); }}
            style={{
              position: 'fixed', top: 18, right: 22, width: 40, height: 40, borderRadius: '50%',
              border: 'none', background: 'rgba(255,255,255,.18)', color: '#fff', fontSize: 24,
              lineHeight: '40px', cursor: 'pointer', opacity: visible ? 1 : 0,
              transition: `opacity ${DURATION}ms ${EASE}`,
            }}
          >{'\u00d7'}</button>
        </div>,
        document.body,
      )}
    </ZoomContext.Provider>
  );
}
