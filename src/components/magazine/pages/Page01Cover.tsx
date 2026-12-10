// Page 01 — Front Cover
// Dark editorial: burgundy/gold/cream
// "The Birthday Issue · Vol. I" — BIRTHDAY girl — "[Recipient Name] turns XX"


// The map's cover, with no background so the video shows through.
export default function Page01Cover({ name }: { name: string }) {
  return (
    <div style={{
      position: 'relative', width: '100%', height: '100%',
      background: 'transparent',
      color: '#f7f0e4', overflow: 'hidden',
      display: 'flex', flexDirection: 'column',
      padding: '34px 30px',
      fontFamily: "'Work Sans', sans-serif",
    }}>

      {/* Map title */}
      <div style={{ position: 'relative', zIndex: 2, marginBottom: 'auto', textAlign: 'center', fontFamily: "'Caveat', cursive" }}>
        <div style={{ fontSize: 30, lineHeight: 1.1, color: '#f3d27a', textShadow: '0 2px 8px rgba(0,0,0,.7)' }}>Our Little Map of Us</div>
        <div style={{ marginTop: 8, fontSize: 18, lineHeight: 1.3, color: '#fff7e0', textShadow: '0 2px 6px rgba(0,0,0,.75)' }}>
          We&rsquo;re at stop 1, with lots more to go.<br />
          New stops unlock soon, at the end of the road &#128149;
        </div>
      </div>

      {/* Center hero area */}
      <div style={{ position: 'relative', zIndex: 2, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 0 }}>
        {/* "for my" script */}
        <div style={{ fontFamily: "'Caveat', cursive", color: '#c8a24a', fontSize: 28, marginBottom: 4, textShadow: '0 2px 8px rgba(0,0,0,0.7)' }}>
          made with love
          <br />
          for my
        </div>

        {/* Main title */}
        <h1 style={{
          fontFamily: "'Playfair Display', Georgia, serif",
          fontWeight: 700, fontSize: 30, lineHeight: 1.1, margin: '0 0 4px', whiteSpace: 'nowrap',
          letterSpacing: '-.01em', textShadow: '0 4px 12px rgba(0,0,0,0.8)',
        }}>
          {name}
        </h1>



      </div>

      {/* Corner accent — decorative serif "B" */}
      <div style={{
        position: 'absolute', top: 32, right: 28, zIndex: 2,
        fontFamily: "'Playfair Display', serif", fontSize: 120, fontWeight: 700,
        color: 'rgba(200,162,74,.15)', lineHeight: 1, userSelect: 'none', pointerEvents: 'none',
      }}>
        </div>
    </div>
  );
}
