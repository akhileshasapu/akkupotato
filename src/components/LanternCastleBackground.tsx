// Original storybook scene: a lakeside castle under a sky full of floating lanterns.

// Fixed pseudo-random spread so the lanterns do not jump between renders.
const spread = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

const LANTERNS = Array.from({ length: 34 }, (_, i) => {
  const size = 10 + spread(i + 1) * 26;
  const duration = 38 - size * 0.6 + spread(i + 2) * 8;
  return {
    left: spread(i + 3) * 100,
    size,
    duration,
    delay: -spread(i + 4) * duration,
    drift: (spread(i + 5) - 0.5) * 90,
  };
});

const TOWERS = [
  // x, width, top of wall, roof height
  { x: 78, w: 34, y: 262, roof: 66 },
  { x: 122, w: 44, y: 205, roof: 88 },
  { x: 178, w: 58, y: 150, roof: 118 },
  { x: 248, w: 40, y: 215, roof: 84 },
  { x: 298, w: 32, y: 270, roof: 62 },
];

const CSS = `
  .lantern { position:absolute; top:0; border-radius:45% 45% 30% 30%;
    background:linear-gradient(180deg,#fff3c4 0%,#ffc35c 55%,#f0802f 100%);
    box-shadow:0 0 14px 4px rgba(255,176,74,.55), 0 0 36px 10px rgba(255,140,50,.22);
    animation:lantern-rise linear infinite; will-change:transform; }
  @keyframes lantern-rise {
    from { transform:translate3d(0,105vh,0) rotate(-4deg); }
    50%  { transform:translate3d(var(--drift),45vh,0) rotate(4deg); }
    to   { transform:translate3d(0,-15vh,0) rotate(-4deg); }
  }
  .castle-window { animation:window-glow 3.2s ease-in-out infinite; }
  @keyframes window-glow { 50% { opacity:.55; } }
  .water-ripple { animation:ripple 5s ease-in-out infinite; }
  @keyframes ripple { 50% { transform:translateX(18px); opacity:.25; } }
  @media (prefers-reduced-motion: reduce) {
    .lantern { animation-play-state:paused; }
    .castle-window, .water-ripple { animation:none; }
  }
`;

export default function LanternCastleBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 overflow-hidden">
      <style>{CSS}</style>

      {/* Twilight sky */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#0b1030_0%,#232a63_42%,#59417f_68%,#b9688a_82%,#2a2c5e_83%,#0d1233_100%)]" />
      {/* Moon */}
      <div className="absolute right-[8%] top-[7%] h-20 w-20 rounded-full bg-[#fff4d6] shadow-[0_0_60px_25px_rgba(255,236,190,.28)]" />

      {/* Far hills along the horizon */}
      <svg viewBox="0 0 1440 120" preserveAspectRatio="none" className="absolute bottom-[17%] h-[11%] w-full">
        <path d="M0 120 V70 Q140 20 300 78 T640 70 Q820 15 1000 72 T1440 50 V120 Z" fill="#2b2a5c" />
      </svg>

      {/* Water shimmer */}
      <svg viewBox="0 0 1440 160" preserveAspectRatio="none" className="absolute bottom-0 h-[17%] w-full">
        {Array.from({ length: 28 }, (_, i) => (
          <rect key={i} className="water-ripple" style={{ animationDelay: `${-spread(i) * 5}s` }}
            x={spread(i + 40) * 1380} y={8 + spread(i + 80) * 140} width={30 + spread(i + 9) * 70} height="2" rx="1"
            fill="#ffc98a" opacity="0.6" />
        ))}
      </svg>

      {/* Castle on its island */}
      <svg viewBox="0 0 440 480" className="absolute bottom-[6%] left-0 w-[clamp(270px,36vw,580px)]">
        <ellipse cx="200" cy="452" rx="190" ry="14" fill="#ffb66b" opacity="0.18" />
        {/* Bridge */}
        <path d="M330 420 H440 V450 H425 Q412 424 399 450 H385 Q372 424 359 450 H330 Z" fill="#4a3a6b" />
        {/* Island */}
        <path d="M20 450 Q50 385 110 372 Q150 330 205 335 Q270 330 305 380 Q360 400 372 450 Z" fill="#1d2145" />

        {TOWERS.map((t) => (
          <g key={t.x}>
            <rect x={t.x} y={t.y} width={t.w} height={380 - t.y} fill="#8d719f" />
            <rect x={t.x + t.w * 0.6} y={t.y} width={t.w * 0.4} height={380 - t.y} fill="#6d5684" />
            <rect x={t.x - 5} y={t.y - 6} width={t.w + 10} height="10" rx="2" fill="#b394b8" />
            <path d={`M${t.x - 7} ${t.y - 5} Q${t.x + t.w / 2 - 4} ${t.y - t.roof * 0.35} ${t.x + t.w / 2} ${t.y - t.roof} Q${t.x + t.w / 2 + 4} ${t.y - t.roof * 0.35} ${t.x + t.w + 7} ${t.y - 5} Z`} fill="#4c3b86" />
            <path d={`M${t.x + t.w / 2} ${t.y - t.roof} v-16 l18 5 l-18 6`} fill="#ffa8c5" stroke="#ffa8c5" strokeWidth="1.5" />
            {[22, 62].map((dy) => (
              <path key={dy} className="castle-window" style={{ animationDelay: `${-spread(t.x + dy) * 3}s` }}
                d={`M${t.x + t.w / 2 - 5} ${t.y + dy + 14} v-9 a5 5 0 0 1 10 0 v9 Z`} fill="#ffd98a" />
            ))}
          </g>
        ))}

        {/* Front hall and gate */}
        <path d="M95 385 V322 H125 V310 H142 V322 H166 V310 H183 V322 H225 V310 H242 V322 H266 V310 H283 V322 H315 V385 Z" fill="#a1829f" />
        <path d="M183 385 V355 a22 22 0 0 1 44 0 V385 Z" fill="#ffcf80" className="castle-window" />
        {[118, 150, 252, 284].map((x) => (
          <path key={x} className="castle-window" style={{ animationDelay: `${-spread(x) * 3}s` }}
            d={`M${x} 360 v-11 a6 6 0 0 1 12 0 v11 Z`} fill="#ffd98a" />
        ))}

        {/* Village rooftops at the water's edge */}
        {[48, 80, 112, 252, 288, 322].map((x, i) => (
          <g key={x}>
            <rect x={x} y={410 - (i % 2) * 8} width="30" height={34 + (i % 2) * 8} fill="#6a517c" />
            <path d={`M${x - 4} ${411 - (i % 2) * 8} L${x + 15} ${390 - (i % 2) * 8} L${x + 34} ${411 - (i % 2) * 8} Z`} fill="#8e4a6e" />
            <rect className="castle-window" x={x + 11} y="422" width="8" height="10" fill="#ffd98a" />
          </g>
        ))}
        <rect x="14" y="444" width="364" height="8" rx="4" fill="#141838" />
      </svg>

      {/* Floating lanterns */}
      {LANTERNS.map((l, i) => (
        <span key={i} className="lantern" style={{
          left: `${l.left}%`,
          width: l.size,
          height: l.size * 1.3,
          animationDuration: `${l.duration}s`,
          animationDelay: `${l.delay}s`,
          '--drift': `${l.drift}px`,
        } as React.CSSProperties} />
      ))}
    </div>
  );
}
