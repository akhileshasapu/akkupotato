// Background video behind the map. Plays with sound and loops once it has been unlocked.
export default function LanternBoatBackground({ src }: { src?: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0A1128]">
      {src && (
        <video data-main-bg
          autoPlay
          loop
          playsInline
          className="absolute inset-0 h-full w-full object-cover"
          src={src}
        />
      )}
    </div>
  );
}
