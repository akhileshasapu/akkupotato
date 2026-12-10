import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import { Sparkle, Sparkles, Delete, Check, Home as HomeIcon } from 'lucide-react'
import './App.css'
import LanternCastleBackground from './components/LanternCastleBackground';

const CompactAlbumScreen = lazy(() => import('./components/CompactAlbumScreen'));
import { asset, lockVault, unlockVault, type Album } from './vault';

function stopPageMediaPlayback() {
  if (typeof document === 'undefined') return;

  document.querySelectorAll('video').forEach((video) => {
    video.pause();
    try {
      video.currentTime = 0;
    } catch {
      // A media element may not have loaded metadata yet.
    }
  });

  document.querySelectorAll<HTMLVideoElement>('video[data-private-media]').forEach((video) => {
    video.removeAttribute('src');
    video.load();
  });
  document.querySelectorAll<HTMLImageElement>('img[data-private-media]').forEach((image) => {
    image.removeAttribute('src');
  });

  const pipDocument = document as Document & {
    pictureInPictureElement?: Element | null;
    exitPictureInPicture?: () => Promise<void>;
  };
  if (pipDocument.pictureInPictureElement && pipDocument.exitPictureInPicture) {
    void pipDocument.exitPictureInPicture().catch(() => {});
  }
}


// ==========================================
// ERROR BOUNDARY FOR ROBUST RENDERING
// ==========================================
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 bg-red-950/80 border border-red-500 rounded-xl text-red-200 text-xs font-mono max-w-lg mx-auto my-10 relative z-50 text-left">
          <h2 className="text-sm font-bold mb-2">Render Error caught by Boundary:</h2>
          <pre className="whitespace-pre-wrap">{this.state.error?.stack || this.state.error?.message}</pre>
          <button 
            onClick={() => this.setState({ hasError: false, error: null })}
            className="mt-4 px-3 py-1 bg-red-700 hover:bg-red-600 rounded text-white font-sans text-xs cursor-pointer"
          >
            Try Again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// ==========================================
// HOW THE LOCK WORKS
// ==========================================
// The album is encrypted (see scripts/build-vault.mjs). The passcode is the key that opens it,
// in the browser, so the site works on a static host such as GitHub Pages.

// Wrong tries in a row before the keypad pauses, and how long it pauses.
const MAX_TRIES = 5;
const PAUSE_MS = 15 * 60 * 1000;
const triesKey = 'unlock-tries';
function readTries(): { count: number; until: number } {
  try { return JSON.parse(localStorage.getItem(triesKey) || '') as { count: number; until: number }; } catch { return { count: 0, until: 0 }; }
}
function writeTries(t: { count: number; until: number }) {
  try { localStorage.setItem(triesKey, JSON.stringify(t)); } catch { /* private mode */ }
}

// ==========================================
// TYPES & INTERFACES
// ==========================================
interface GlitterSpeck {
  id: number;
  x: number;
  y: number;
  size: number;
  delay: number;
  duration: number;
  color: string;
}

interface SparkleParticle {
  id: number;
  boxIndex: number;
  dx: number;
  dy: number;
  delay: number;
  duration: number;
}

interface ButtonSparkle {
  id: number;
  dx: number;
  dy: number;
  duration: number;
}

interface PasscodeScreenProps {
  onUnlock: (album: Album) => void;
}

// ==========================================
// RESIZE DETECTOR HOOK
// ==========================================
function useWindowWidth() {
  const [width, setWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);

  useEffect(() => {
    const handleResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return width;
}

// ==========================================
// AMBIENT GLITTER FIELD (Background Specks & Orbs)
// ==========================================
function GlitterField() {
  const width = useWindowWidth();
  const isMobile = width < 640;
  
  // Total particle count is capped for performance and reduces on mobile
  const count = isMobile ? 25 : 50;

  // Stable list of random values to avoid shifting positions on every render
  const specks = useMemo<GlitterSpeck[]>(() => {
    const colors = [
      '#9D7FE8', // Amethyst glow
      '#FFA8C5', // Rose quartz
      '#F4D9A0', // Champagne gold
      '#6FA8FF', // Sapphire shimmer
    ];
    return Array.from({ length: 60 }).map((_, idx) => ({
      id: idx,
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: 2 + Math.random() * 2, // 2px - 4px
      delay: Math.random() * -5, // Negative delay so they are already running
      duration: 3 + Math.random() * 4, // 3s - 7s
      color: colors[idx % colors.length],
    }));
  }, []);

  const activeSpecks = specks.slice(0, count);

  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none -z-10 aria-hidden" aria-hidden="true">
      {/* 3-4 Soft Glowing Orbs (Corner Light Halos) */}
      <div className="absolute top-[-5%]" style={{ left: '-5%' }}>
        <div className="w-[180px] h-[180px] sm:w-[250px] sm:h-[250px] rounded-full bg-amethyst/10 blur-[60px] sm:blur-[90px] animate-orb-pulse glow-orb" style={{ animationDelay: '0s' }} />
      </div>
      <div className="absolute bottom-[-10%]" style={{ right: '-5%' }}>
        <div className="w-[200px] h-[200px] sm:w-[300px] sm:h-[300px] rounded-full bg-rose-quartz/8 blur-[70px] sm:blur-[100px] animate-orb-pulse glow-orb" style={{ animationDelay: '-6s' }} />
      </div>
      <div className="absolute bottom-[-5%]" style={{ left: '-10%' }}>
        <div className="w-[180px] h-[180px] sm:w-[250px] sm:h-[250px] rounded-full bg-sapphire-shimmer/6 blur-[60px] sm:blur-[90px] animate-orb-pulse glow-orb" style={{ animationDelay: '-12s' }} />
      </div>
      <div className="absolute top-[-5%]" style={{ right: '-10%' }}>
        <div className="w-[150px] h-[150px] sm:w-[220px] sm:h-[220px] rounded-full bg-champagne-gold/6 blur-[50px] sm:blur-[80px] animate-orb-pulse glow-orb" style={{ animationDelay: '-18s' }} />
      </div>

      {/* Floating Background Glitter Specks */}
      {activeSpecks.map((speck) => (
        <div
          key={speck.id}
          className="absolute rounded-full pointer-events-none"
          style={{
            left: `${speck.x}%`,
            top: `${speck.y}%`,
            width: `${speck.size}px`,
            height: `${speck.size}px`,
            backgroundColor: speck.color,
            animation: `glitterTwinkle ${speck.duration}s ease-in-out infinite`,
            animationDelay: `${speck.delay}s`,
            boxShadow: `0 0 ${speck.size * 2.5}px ${speck.color}`,
          }}
        />
      ))}
    </div>
  );
}

// Global counter to ensure 100% unique, precision-safe sparkle IDs
let globalSparkleId = 0;

// ==========================================
// MAIN PASSCODE SCREEN COMPONENT
// ==========================================
export function PasscodeScreen({ onUnlock }: PasscodeScreenProps) {
  const [pin, setPin] = useState<string>('');
  const [status, setStatus] = useState<'idle' | 'error' | 'success'>('idle');
  const [isRateLimited, setIsRateLimited] = useState(() => readTries().until > Date.now());
  // Particle systems
  const [pinSparkles, setPinSparkles] = useState<SparkleParticle[]>([]);
  const [btnSparkles, setBtnSparkles] = useState<{ [key: string]: ButtonSparkle[] }>({});

  // 12 Pre-configured Polaroid Float Glitter positions to control DOM node count
  const polaroidGlitterPositions = useMemo(() => [
    { left: '8%', top: '15%', dx: '-20px', dy: '-30px', dur: '4.5s', delay: '0s', color: '#F4D9A0', size: 3 },
    { left: '82%', top: '10%', dx: '25px', dy: '-40px', dur: '5.8s', delay: '0.6s', color: '#FFA8C5', size: 4 },
    { left: '5%', top: '60%', dx: '-18px', dy: '-25px', dur: '4.0s', delay: '1.4s', color: '#6FA8FF', size: 2.5 },
    { left: '88%', top: '65%', dx: '22px', dy: '-35px', dur: '5.0s', delay: '0.9s', color: '#F4D9A0', size: 3.5 },
    { left: '25%', top: '-8%', dx: '-10px', dy: '-30px', dur: '5.2s', delay: '2.0s', color: '#9D7FE8', size: 3 },
    { left: '72%', top: '-6%', dx: '15px', dy: '-25px', dur: '4.7s', delay: '1.2s', color: '#FFA8C5', size: 2 },
    { left: '-6%', top: '35%', dx: '-25px', dy: '-30px', dur: '6.0s', delay: '0.3s', color: '#F4D9A0', size: 4 },
    { left: '92%', top: '40%', dx: '28px', dy: '-45px', dur: '5.5s', delay: '2.5s', color: '#6FA8FF', size: 3 },
    { left: '28%', top: '102%', dx: '-8px', dy: '-35px', dur: '4.9s', delay: '1.1s', color: '#9D7FE8', size: 2.5 },
    { left: '68%', top: '102%', dx: '12px', dy: '-30px', dur: '6.2s', delay: '1.8s', color: '#FFA8C5', size: 3 },
    { left: '48%', top: '-12%', dx: '2px', dy: '-40px', dur: '5.1s', delay: '0.4s', color: '#F4D9A0', size: 3.5 },
    { left: '46%', top: '106%', dx: '0px', dy: '-28px', dur: '4.3s', delay: '2.3s', color: '#6FA8FF', size: 2 }
  ], []);

  // Sparkle generator when pin box is filled
  const triggerPinBoxSparkle = (boxIdx: number) => {
    const newSparkles = Array.from({ length: 4 }).map((_, i) => {
      const angle = (i * 90) + Math.random() * 45;
      const distance = 25 + Math.random() * 20;
      const dx = Math.cos((angle * Math.PI) / 180) * distance;
      const dy = Math.sin((angle * Math.PI) / 180) * distance;

      return {
        id: ++globalSparkleId,
        boxIndex: boxIdx,
        dx,
        dy,
        delay: Math.random() * 0.05,
        duration: 0.4 + Math.random() * 0.1,
      };
    });

    setPinSparkles((prev) => [...prev, ...newSparkles]);

    // Clean up sparkles
    setTimeout(() => {
      setPinSparkles((prev) => prev.filter((s) => !newSparkles.some((ns) => ns.id === s.id)));
    }, 600);
  };

  // Sparkle generator on key click (originates on button)
  const triggerButtonSparkle = (key: string) => {
    const newSparkles = Array.from({ length: 3 }).map(() => {
      const angle = Math.random() * 360;
      const distance = 15 + Math.random() * 15;
      const dx = Math.cos((angle * Math.PI) / 180) * distance;
      const dy = Math.sin((angle * Math.PI) / 180) * distance;

      return {
        id: ++globalSparkleId,
        dx,
        dy,
        duration: 0.35 + Math.random() * 0.1,
      };
    });

    setBtnSparkles((prev) => ({
      ...prev,
      [key]: [...(prev[key] || []), ...newSparkles],
    }));

    setTimeout(() => {
      setBtnSparkles((prev) => ({
        ...prev,
        [key]: (prev[key] || []).filter((s) => !newSparkles.some((ns) => ns.id === s.id)),
      }));
    }, 500);
  };

  // Logic: Key Pressed
  const handleKeyPress = (digit: string) => {
    if (status !== 'idle' || pin.length >= 6) return;

    const nextPin = pin + digit;
    setPin(nextPin);
    
    // Trigger sparkle bursts
    triggerPinBoxSparkle(nextPin.length - 1);
    triggerButtonSparkle(digit);

    if (nextPin.length === 6) {
      // Small delay so final box fills visually before lock state updates
      setTimeout(async () => {
        const tries = readTries();
        let album: Album | null;
        if (tries.until > Date.now()) {
          setIsRateLimited(true);
        } else {
          try {
            album = await unlockVault(nextPin);
          } catch {
            album = null;
          }
          if (album) {
            writeTries({ count: 0, until: 0 });
            setIsRateLimited(false);
            setStatus('success');
            const opened = album;
            setTimeout(() => onUnlock(opened), 800);
            return;
          }
          const count = tries.count + 1;
          const blocked = count >= MAX_TRIES;
          writeTries({ count: blocked ? 0 : count, until: blocked ? Date.now() + PAUSE_MS : 0 });
          setIsRateLimited(blocked);
        }

        // Wrong passcode
        setStatus('error');
        // Play shake + clear
        setTimeout(() => {
          setPin('');
          setStatus('idle');
        }, 700);
      }, 300);
    }
  };

  // Logic: Delete Key
  const handleDelete = () => {
    if (status !== 'idle' || pin.length === 0) return;
    setPin(pin.slice(0, -1));
    triggerButtonSparkle('del');
  };

  // Physical Keyboard Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (status !== 'idle') return;
      if (e.key >= '0' && e.key <= '9') {
        handleKeyPress(e.key);
      } else if (e.key === 'Backspace') {
        handleDelete();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, status]);

  // Shrink the card to fit the window height, so the passcode page never scrolls.
  const fitRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    const update = () => setFit(Math.min(1, window.innerHeight / el.offsetHeight));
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
    <div ref={fitRef} style={{ transform: fit < 1 ? `scale(${fit})` : undefined }} className="relative z-10 w-full max-w-[880px] mx-auto px-4 py-6">
      
      {/* Accessibility Status for Screen Readers */}
      <div className="sr-only" aria-live="polite">
        {status === 'success'
          ? 'Passcode correct. Access granted.'
          : isRateLimited
          ? 'Too many incorrect attempts. Wait 15 minutes before trying again.'
          : status === 'error'
          ? 'Incorrect passcode entered. Shaking display, passcode cleared.'
          : `Passcode display contains ${pin.length} of 6 digits.`}
      </div>

      {/* Main Glass Panel Card */}
      <div
        className="w-full bg-[#17142f]/55 border border-white/15 rounded-[2rem] backdrop-blur-[3px] px-6 pt-10 pb-22 md:px-12 md:pt-14 md:pb-26 text-white relative transition-all duration-300"
        style={{
          boxShadow: '0 30px 70px -10px rgba(157, 127, 232, 0.2), 0 15px 40px -15px rgba(255, 168, 197, 0.15)',
        }}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-14 items-center">
          
          {/* ==================================================
              LEFT COLUMN - POLAROID FRAME & DECORATIONS
              ================================================== */}
          <div className="relative flex justify-center items-center py-6">
            
            {/* Soft Amethyst/Rose-Quartz Radial Rim Glow behind Polaroid */}
            <div className="absolute w-[260px] h-[320px] rounded-3xl bg-gradient-to-tr from-[#9D7FE8]/25 to-[#FFA8C5]/20 blur-3xl -z-10" />

            {/* Giraffe (top-right) */}
            <div className="absolute -top-12 -right-2 md:-right-6 z-20 pointer-events-none animate-panda-sway panda-svg">
              <img src={asset('emoji/giraffe-plush.png')} alt="smiling giraffe plush toy" draggable={false} className="w-[120px] h-[120px] object-contain drop-shadow-lg" />
            </div>

            {/* Floating Glitter Dust around Polaroid */}
            {polaroidGlitterPositions.map((g, idx) => (
              <div
                key={idx}
                className="absolute rounded-full pointer-events-none animate-glitter-float z-10 glitter-dust-particle"
                style={{
                  left: g.left,
                  top: g.top,
                  width: `${g.size}px`,
                  height: `${g.size}px`,
                  backgroundColor: g.color,
                  boxShadow: `0 0 6px ${g.color}`,
                  '--dx': g.dx,
                  '--dy': g.dy,
                  '--duration': g.dur,
                  '--delay': g.delay,
                } as React.CSSProperties}
              />
            ))}

            {/* White Polaroid Card (3D WebGL centerpiece or 2D CSS Fallback) */}
            <div 
              className="w-[240px] h-[300px] sm:w-[260px] sm:h-[320px] flex items-center justify-center relative z-10"
            >
              {/* Treasure-map trail from the dinosaur down to the penguin */}
              <svg viewBox="0 0 260 320" className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible" aria-hidden="true">
                <style>{`
                  .map-trail { animation: map-march 1.2s linear infinite; }
                  @keyframes map-march { to { stroke-dashoffset: -18; } }
                  @media (prefers-reduced-motion: reduce) { .map-trail { animation: none; } }
                `}</style>
                <path className="map-trail" d="M 298 24 C 345 80 342 150 305 178 C 270 204 262 160 294 164 C 336 172 322 270 262 326 C 205 380 120 385 42 358" fill="none" stroke="#F4D9A0" strokeWidth="3" strokeLinecap="round" strokeDasharray="9 9" />
                <path d="M 56 351 L 40 357.5 L 52 371" fill="none" stroke="#F4D9A0" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="298" cy="24" r="5" fill="#FFA8C5" stroke="#F4D9A0" strokeWidth="2" />
              </svg>

              {/* Blue Bow/Ribbon above Polaroid (rendered as a 2D HTML/SVG layer above both 3D and 2D cards) */}
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
                <svg viewBox="0 0 100 60" className="w-[88px] h-[52px] overflow-visible" aria-hidden="true">
                  <path d="M 35 30 L 15 52 L 28 52 L 45 35 Z" fill="#B3E0FF" opacity="0.95" />
                  <path d="M 65 30 L 85 52 L 72 52 L 55 35 Z" fill="#B3E0FF" opacity="0.95" />
                  <path d="M 50 30 C 20 10 10 32 48 30 Z" fill="#C3E8FF" stroke="#B3E0FF" strokeWidth="1" />
                  <path d="M 50 30 C 80 10 90 32 52 30 Z" fill="#C3E8FF" stroke="#B3E0FF" strokeWidth="1" />
                  <path d="M 50 30 C 30 20 25 28 48 30" fill="none" stroke="#9ED5FF" strokeWidth="1" />
                  <path d="M 50 30 C 70 20 75 28 52 30" fill="none" stroke="#9ED5FF" strokeWidth="1" />
                  <rect x="44" y="24" width="12" height="12" rx="4" fill="#B3E0FF" stroke="#9ED5FF" strokeWidth="1" />
                </svg>

                {/* Staggered Twinkling Gold Glints near Knot */}
                <Sparkles
                  className="absolute -top-2 left-2 text-[#F4D9A0] w-3 h-3 animate-twinkle pointer-events-none"
                  style={{ '--duration': '2s', '--delay': '0s' } as React.CSSProperties}
                  aria-hidden="true"
                />
                <Sparkle
                  className="absolute top-4 left-6 text-[#F4D9A0] w-2 h-2 animate-twinkle pointer-events-none"
                  style={{ '--duration': '1.7s', '--delay': '0.4s' } as React.CSSProperties}
                  aria-hidden="true"
                />
                <Sparkle
                  className="absolute top-1 right-1 text-[#F4D9A0] w-2.5 h-2.5 animate-twinkle pointer-events-none"
                  style={{ '--duration': '2.4s', '--delay': '0.9s' } as React.CSSProperties}
                  aria-hidden="true"
                />
              </div>

              <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-[2rem] border border-white/20 bg-gradient-to-br from-[#402752]/85 via-[#1d1b37]/90 to-[#503551]/85 px-4 text-center shadow-[0_24px_65px_rgba(8,6,20,.42)] backdrop-blur-xl">
                <div className="absolute inset-3 rounded-[1.5rem] border border-dashed border-rose-100/25" />
                <div className="relative z-10 mb-3 h-[205px] w-full overflow-hidden rounded-[1.25rem] bg-[#241a2f]/80 shadow-[0_10px_30px_rgba(0,0,0,.3)]">
                  <div aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 bg-gradient-to-br from-rose-200/20 via-violet-300/15 to-amber-100/20 opacity-45 blur-xl" />
                  <div className="absolute inset-0 bg-gradient-to-b from-[#100b1d]/15 via-transparent to-[#100b1d]/30" />
                  <img src={asset('lock-photo.jpg')} alt="A little surprise" draggable={false} className="relative z-10 h-full w-full object-contain" />
                </div>
                <span className="relative z-10 font-caveat text-[27px] font-bold tracking-wide text-white">A little surprise</span>
                <span className="relative z-10 mt-1 max-w-[240px] text-[14px] leading-relaxed text-white/80">Story of a precious ID card, HEHE</span>
                <span className="absolute bottom-1 right-5 text-base text-amber-100/90" aria-hidden="true">✦</span>
                <span className="absolute bottom-7 left-5 text-lg text-rose-100/90" aria-hidden="true">♡</span>
              </div>
            </div>

            {/* Penguin soft toy (bottom-left) */}
            <div className="absolute -bottom-10 -left-2 md:-left-6 z-20 pointer-events-none animate-teddy-bob teddy-svg">
              <svg viewBox="0 0 100 100" className="w-[96px] h-[96px] overflow-visible drop-shadow-lg" aria-hidden="true">
                {/* Feet */}
                <ellipse cx="37" cy="92" rx="12" ry="6" fill="#FFB454" stroke="#E8912F" strokeWidth="1.5" />
                <ellipse cx="63" cy="92" rx="12" ry="6" fill="#FFB454" stroke="#E8912F" strokeWidth="1.5" />
                {/* Flippers */}
                <ellipse cx="19" cy="62" rx="8" ry="18" fill="#4B4E8C" transform="rotate(28 19 62)" />
                <ellipse cx="81" cy="62" rx="8" ry="18" fill="#4B4E8C" transform="rotate(-28 81 62)" />
                {/* Body */}
                <path d="M 50 7 C 75 7 80 30 80 52 C 86 80 72 93 50 93 C 28 93 14 80 20 52 C 20 30 25 7 50 7 Z" fill="#4B4E8C" stroke="#383A6E" strokeWidth="1.5" />
                {/* Face and tummy */}
                <path d="M 50 26 C 58 15 73 21 72 38 C 71 48 66 52 69 62 C 76 80 64 88 50 88 C 36 88 24 80 31 62 C 34 52 29 48 28 38 C 27 21 42 15 50 26 Z" fill="#FFFDF8" />
                <ellipse cx="50" cy="72" rx="13" ry="12" fill="none" stroke="#C9C2DD" strokeWidth="1" strokeDasharray="2.5 2.5" />
                {/* Eyes */}
                <circle cx="39" cy="35" r="4" fill="#2E1C40" />
                <circle cx="61" cy="35" r="4" fill="#2E1C40" />
                <circle cx="40.5" cy="33.5" r="1.4" fill="white" />
                <circle cx="62.5" cy="33.5" r="1.4" fill="white" />
                {/* Beak and blush */}
                <path d="M 43 42 Q 50 38 57 42 Q 50 52 43 42 Z" fill="#FFB454" stroke="#E8912F" strokeWidth="1.2" strokeLinejoin="round" />
                <circle cx="33" cy="44" r="4.5" fill="#FF8FAB" opacity="0.7" />
                <circle cx="67" cy="44" r="4.5" fill="#FF8FAB" opacity="0.7" />
                {/* Bow tie */}
                <path d="M 50 57 L 38 51 L 38 63 Z M 50 57 L 62 51 L 62 63 Z" fill="#FFA8C5" stroke="#FF8FAB" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="50" cy="57" r="3.5" fill="#FF8FAB" />
              </svg>
            </div>

          </div>

          {/* ==================================================
              RIGHT COLUMN - GLAM PASSCODE KEYPAD
              ================================================== */}
          <div className="flex flex-col items-center justify-center text-center">
            
            {/* Heading text with radial glowing pulse */}
            <div className="relative mb-6">
              {/* Soft glow behind header */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[180px] h-[50px] rounded-full bg-[#9D7FE8]/15 blur-xl animate-pulse pointer-events-none" />
              <h1 className="relative text-[1.45rem] font-bold leading-snug select-none drop-shadow-[0_0_12px_rgba(255,190,90,0.45)] sm:text-[1.8rem]">
                <span className="block whitespace-nowrap font-['Dancing_Script',cursive]"><span className="bg-gradient-to-r from-[#FFE9A8] via-[#FFC46B] to-[#FF9EC4] bg-clip-text text-transparent px-1">From</span> <img src={asset('emoji/chick-front.png')} alt="front-facing chick" className="inline-block h-[1.1em] w-auto align-[-0.2em]" draggable={false} /> <span className="bg-gradient-to-r from-[#FFE9A8] via-[#FFC46B] to-[#FF9EC4] bg-clip-text text-transparent px-1">KOCHI to KOOCHI</span> <img src={asset('emoji/chick-broken-egg.png')} alt="chick in broken egg" className="inline-block h-[1.1em] w-auto align-[-0.2em]" draggable={false} />,</span>
                <span className="block whitespace-nowrap font-['Dancing_Script',cursive]"><span className="bg-gradient-to-r from-[#FFE9A8] via-[#FFC46B] to-[#FF9EC4] bg-clip-text text-transparent px-1">from DRUMSTICK to POTATO</span> 🥔</span>
              </h1>
            </div>

            {/* PIN Boxes (6 Digits) */}
            <div className="flex justify-center gap-2 mb-8">
              {Array.from({ length: 6 }).map((_, idx) => {
                const isFilled = pin.length > idx;
                
                // Construct box class names based on passcode state
                let boxClass = 'border-amethyst/30 bg-white/5 text-white/40 hover:border-amethyst/50 transition-colors';
                if (status === 'error') {
                  boxClass = 'border-rose-500 bg-rose-500/15 text-rose-300 animate-shake shadow-[0_0_15px_rgba(244,63,94,0.4)]';
                } else if (status === 'success') {
                  boxClass = 'border-[#B8F0E8] bg-[#B8F0E8]/15 text-[#B8F0E8] shadow-[0_0_15px_rgba(184,240,232,0.4)] transition-all duration-300';
                } else if (isFilled) {
                  boxClass = 'border-rose-quartz bg-rose-quartz/15 text-white scale-105 shadow-[0_0_10px_rgba(255,168,197,0.3)] transition-all duration-200';
                }

                return (
                  <div
                    key={idx}
                    className={`w-[42px] h-[48px] sm:w-[46px] sm:h-[52px] rounded-xl border-2 flex items-center justify-center relative overflow-visible ${boxClass}`}
                  >
                    {/* One-Shot Sparkles on digit entry */}
                    {pinSparkles
                      .filter((s) => s.boxIndex === idx)
                      .map((s) => (
                        <span
                          key={s.id}
                          className="absolute text-champagne-gold animate-sparkle-burst pointer-events-none z-30"
                          style={{
                            '--sdx': `${s.dx}px`,
                            '--sdy': `${s.dy}px`,
                            '--sdur': `${s.duration}s`,
                            '--delay': `${s.delay}s`,
                            left: '50%',
                            top: '50%',
                            transform: 'translate(-50%, -50%)',
                          } as React.CSSProperties}
                        >
                          <Sparkle size={10} className="fill-current" />
                        </span>
                      ))}

                    {/* Content inside Box */}
                    {status === 'success' ? (
                      <span
                        className="text-[#B8F0E8] transition-all transform duration-300 scale-100 opacity-100"
                        style={{ transitionDelay: `${idx * 100}ms` }}
                      >
                        <Check size={22} className="stroke-[3]" />
                      </span>
                    ) : isFilled ? (
                      /* Filled box indicator dot */
                      <div className="w-3.5 h-3.5 rounded-full bg-champagne-gold shadow-[0_0_8px_#F4D9A0] transition-all duration-200 scale-100" />
                    ) : (
                      /* Empty box placeholder mark */
                      <span className="text-white/20 select-none">-</span>
                    )}
                  </div>
                );
              })}
            </div>

            {isRateLimited && (
              <p role="status" className="-mt-4 mb-5 text-center text-sm font-semibold text-rose-200">
                Too many tries. Please wait 15 minutes before trying again.
              </p>
            )}

            {/* Keypad Grid (3x4) */}
            <div className="grid grid-cols-3 gap-y-4 gap-x-6 w-full max-w-[240px] mb-6 justify-center">
              {[
                '1', '2', '3',
                '4', '5', '6',
                '7', '8', '9',
                '*', '0'
              ].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleKeyPress(val)}
                  className="w-[64px] h-[64px] rounded-full font-nunito font-black text-xl flex items-center justify-center relative overflow-hidden select-none cursor-pointer text-[#4A2A12] bg-gradient-to-br from-[#FFE08A] via-[#FFC46B] to-[#FFF1C9] active:scale-95 hover:scale-110 hover:shadow-[0_0_15px_rgba(255,196,107,0.6)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-quartz/80"
                  style={{
                    boxShadow: '0 4px 10px rgba(255, 196, 107, 0.3)',
                  }}
                >
                  {/* Subtle Glossy Highlight Sheen in top-left */}
                  <div className="absolute top-[10%] left-[10%] w-[30%] h-[30%] rounded-full bg-white/40 blur-[1px] pointer-events-none" />
                  
                  {/* Click Sparkles originating on the key */}
                  {(btnSparkles[val] || []).map((s) => (
                    <span
                      key={s.id}
                      className="absolute text-champagne-gold animate-sparkle-burst pointer-events-none z-30"
                      style={{
                        '--sdx': `${s.dx}px`,
                        '--sdy': `${s.dy}px`,
                        '--sdur': `${s.duration}s`,
                        left: '50%',
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                      } as React.CSSProperties}
                    >
                      <Sparkle size={8} className="fill-current" />
                    </span>
                  ))}

                  {/* Character label */}
                  <span className="relative z-10">{val}</span>
                </button>
              ))}

              {/* Delete Button (⌫) at bottom right */}
              <button
                type="button"
                onClick={handleDelete}
                className="w-[64px] h-[64px] rounded-full flex items-center justify-center relative overflow-hidden select-none cursor-pointer bg-white/10 border border-white/20 active:scale-95 hover:scale-110 hover:shadow-[0_0_15px_rgba(255,255,255,0.2)] hover:bg-white/15 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 text-white"
                aria-label="Delete"
              >
                {/* Click Sparkles for delete button */}
                {(btnSparkles['del'] || []).map((s) => (
                  <span
                    key={s.id}
                    className="absolute text-champagne-gold animate-sparkle-burst pointer-events-none z-30"
                    style={{
                      '--sdx': `${s.dx}px`,
                      '--sdy': `${s.dy}px`,
                      '--sdur': `${s.duration}s`,
                      left: '50%',
                      top: '50%',
                      transform: 'translate(-50%, -50%)',
                    } as React.CSSProperties}
                  >
                    <Sparkle size={8} className="fill-current" />
                  </span>
                ))}
                
                <Delete size={20} className="relative z-10 stroke-[2.2]" />
              </button>
            </div>

            {/* Twinkling Hint Text */}
            <div className="flex items-center gap-2 justify-center mt-3 rounded-full border border-amber-200/60 bg-gradient-to-r from-[#FFE08A]/25 via-[#FFC46B]/30 to-[#FF9EC4]/25 px-4 py-1.5 text-sm font-nunito font-black tracking-wide text-amber-100 shadow-[0_0_18px_rgba(255,196,107,0.45)] select-none">
              <Sparkles size={12} className="text-[#FFE08A] animate-twinkle fill-current" />
              <span className="text-amber-100 drop-shadow-[0_0_6px_rgba(255,196,107,0.9)]">hint- its your fav code</span>
              <Sparkle size={8} className="text-amethyst/50 animate-twinkle fill-current" />
            </div>

          </div>

        </div>

        
      </div>

    </div>
  );
}

// ==========================================
// PARENT APP WRAPPER
// ==========================================
type Screen = 'passcode' | 'personal-album';

export default function App() {
  const [screen, setScreenState] = useState<Screen>('passcode');
  const [album, setAlbum] = useState<Album | null>(null);

  // Leaving the album locks it again: the key and every opened photo are forgotten.
  const navigateTo = useCallback((nextScreen: Screen) => {
    stopPageMediaPlayback();
    if (nextScreen === 'passcode') {
      lockVault();
      setAlbum(null);
    }
    setScreenState(nextScreen);
    if (window.history.state?.screen !== nextScreen) {
      window.history.pushState({ screen: nextScreen }, '', `#${nextScreen}`);
    }
  }, []);

  // Opening the album's address directly, without the passcode, goes back to the lock screen.
  useEffect(() => {
    if (screen === 'personal-album' && !album) navigateTo('passcode');
  }, [screen, album, navigateTo]);

  // Browser back and forward buttons.
  useEffect(() => {
    window.history.replaceState({ screen: 'passcode' }, '', '#passcode');
    const handlePopState = (event: PopStateEvent) => {
      stopPageMediaPlayback();
      if (event.state?.screen === 'personal-album') {
        setScreenState('personal-album');
      } else {
        lockVault();
        setAlbum(null);
        setScreenState('passcode');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Load the album's code early, so it opens without a wait.
  useEffect(() => {
    import('./components/CompactAlbumScreen');
  }, []);

  return (
    <ErrorBoundary>
      <div className={`${screen === 'passcode' ? 'h-dvh overflow-hidden' : 'min-h-screen overflow-x-hidden py-10'} w-full relative flex items-center justify-center select-none reduced-motion-bg`}>

        {screen === 'passcode' && (
          <>
            {/* Castle and floating lanterns */}
            <LanternCastleBackground />

            {/* Ambient particles (specks, halos) */}
            <GlitterField />

            <PasscodeScreen
              onUnlock={(opened) => {
                setAlbum(opened);
                navigateTo('personal-album');
              }}
            />
          </>
        )}

        {screen === 'personal-album' && album && (
          <Suspense fallback={
            <div className="flex min-h-screen w-full items-center justify-center text-white/50">Opening your memories…</div>
          }>
            <CompactAlbumScreen album={album} onBack={() => navigateTo('passcode')} />
          </Suspense>
        )}

        {screen !== 'passcode' && (
          <button
            type="button"
            onClick={() => navigateTo('passcode')}
            aria-label="Return to home and lock the private page"
            title="Home"
            className="fixed top-4 left-4 z-[200] inline-flex min-h-12 items-center gap-2 rounded-full border border-white/20 bg-[#171326]/80 px-4 text-sm font-semibold text-white shadow-[0_8px_30px_rgba(0,0,0,0.4)] backdrop-blur-xl transition hover:border-rose-200/50 hover:bg-[#30203c]/95 hover:text-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200 sm:top-6 sm:left-6"
          >
            <HomeIcon size={17} aria-hidden="true" />
            <span>Home</span>
          </button>
        )}
      </div>
    </ErrorBoundary>
  );
}
