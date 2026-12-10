import { useEffect, useMemo, useState } from 'react';
import MapAlbum, { type MapItem } from './album/MapCity';
import LanternBoatBackground from './LanternBoatBackground';
import Page01Cover from './magazine/pages/Page01Cover';
import { ZoomProvider } from './album/PhotoZoom';
import Finale from './album/Finale';
import { vaultUrl, type Album } from '../vault';

interface CompactAlbumScreenProps {
  album: Album;
  onBack: () => void;
}

// Every picture the stops show (photos, small icons and video first frames), by id.
function pictureIds(album: Album) {
  return Array.from(new Set(album.stops.flatMap((s) => s.items.flatMap((it) =>
    it.type === 'video' ? [it.poster] : it.icon ? [it.id, it.icon] : [it.id]))));
}

export default function CompactAlbumScreen({ album, onBack }: CompactAlbumScreenProps) {
  const [pictures, setPictures] = useState<Record<string, string> | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);
  const [background, setBackground] = useState<string>();
  const ids = useMemo(() => pictureIds(album), [album]);

  // Decrypt all the pictures first (the last stop's heart uses them all), then the background video.
  useEffect(() => {
    let alive = true;
    Promise.all(ids.map((id) => vaultUrl(id).then((url) => { if (alive) setLoaded((n) => n + 1); return [id, url] as const; })))
      .then((pairs) => {
        if (!alive) return;
        setPictures(Object.fromEntries(pairs));
        if (album.background) vaultUrl(album.background).then((url) => { if (alive) setBackground(url); }).catch(() => {});
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [ids, album.background]);

  const items = useMemo<MapItem[] | null>(() => {
    if (!pictures) return null;
    const stops: MapItem[] = album.stops.map((s) => {
      const photos: MapItem[] = s.items.map((it) => it.type === 'video'
        ? { src: pictures[it.poster], video: true, videoId: it.id, caption: it.caption }
        : { src: pictures[it.id], icon: it.icon ? pictures[it.icon] : undefined, caption: it.caption });
      return { src: photos[0]?.src ?? '', place: s.place, photos };
    });
    const heart = Array.from(new Set(stops.flatMap((s) => s.photos ?? []).filter((p) => !p.video).flatMap((p) => (p.icon ? [p.src, p.icon] : [p.src]))));
    const Cover = () => <Page01Cover name={album.cover.name} />;
    const FinaleStop = () => <Finale images={heart} text={album.finale} />;
    return [
      { src: '', place: 'Where our story begins', Component: Cover },
      ...stops,
      { src: '', place: 'Our next first', Component: FinaleStop, wide: true },
    ];
  }, [pictures, album]);

  return (
    <ZoomProvider>
      <div className="fixed inset-0 z-0">
        <LanternBoatBackground src={background} />
      </div>
      {items ? (
        <MapAlbum onBack={onBack} items={items} />
      ) : (
        <div className="relative z-10 flex min-h-screen w-full items-center justify-center font-['Caveat'] text-2xl text-white/80">
          {failed ? 'Some memories could not be loaded. Check the internet and try again.' : `Opening your memories… ${Math.round((loaded / Math.max(1, ids.length)) * 100)}%`}
        </div>
      )}
    </ZoomProvider>
  );
}
