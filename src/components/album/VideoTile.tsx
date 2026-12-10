import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { vaultUrl } from '../../vault';

// A video at a stop: its first frame with a play button. Click to unlock it and watch it large, with sound.
export default function VideoTile({ poster, videoId }: { poster: string; videoId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);

  const show = () => {
    setOpen(true);
    requestAnimationFrame(() => setShown(true));
  };
  const play = () => {
    window.dispatchEvent(new Event('memory-hold')); // keep this stop open while watching
    if (src) return show();
    if (progress !== null) return;
    setProgress(0);
    vaultUrl(videoId, setProgress)
      .then((url) => { setSrc(url); setProgress(null); show(); })
      .catch(() => setProgress(null));
  };
  const close = () => {
    setShown(false);
    window.setTimeout(() => setOpen(false), 250);
  };

  useEffect(() => {
    if (!open) return;
    // The background video has its own sound, so it pauses while this one plays.
    const background = document.querySelector<HTMLVideoElement>('video[data-main-bg]');
    const wasPlaying = background ? !background.paused : false;
    background?.pause();
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation(); // the arrows must not drive the car behind the video
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (wasPlaying) void background?.play();
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Play video"
        onClick={play}
        style={{ position: 'relative', display: 'block', padding: 0, border: 'none', background: '#000', cursor: 'pointer', borderRadius: 12, overflow: 'hidden', boxShadow: '0 14px 30px rgba(0,0,0,.5)', minWidth: 124, minHeight: 124 }}
      >
        <img src={poster} alt="" draggable={false} style={{ display: 'block', maxWidth: 220, maxHeight: 220, pointerEvents: 'none' }} />
        <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 52, height: 52, borderRadius: '50%', background: 'rgba(0,0,0,.55)', border: '2px solid #fff', color: '#fff', fontSize: progress === null ? 20 : 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: progress === null ? 4 : 0 }}>
          {progress === null ? '▶' : `${Math.round(progress * 100)}%`}
        </span>
      </button>
      {open && src && createPortal(
        <div
          onClick={close}
          style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(5,4,14,.88)', opacity: shown ? 1 : 0, transition: 'opacity .25s ease' }}
        >
          <video
            src={src}
            controls
            autoPlay
            playsInline
            controlsList="nodownload"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '92vw', maxHeight: '86vh', borderRadius: 10, transform: shown ? 'scale(1)' : 'scale(.9)', transition: 'transform .25s ease' }}
          />
          <button type="button" aria-label="Close video" onClick={close} style={{ position: 'absolute', top: 18, right: 22, width: 44, height: 44, borderRadius: '50%', border: '1px solid rgba(255,255,255,.5)', background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 24, cursor: 'pointer' }}>×</button>
        </div>,
        document.body,
      )}
    </>
  );
}
