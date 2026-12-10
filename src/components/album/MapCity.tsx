import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import * as THREE from 'three';
import { useZoom } from './PhotoZoom';
import VideoTile from './VideoTile';

export interface MapItem {
  src: string;
  caption?: string;
  video?: boolean;
  videoId?: string;            // the encrypted video, for a video item (src is its first frame)
  icon?: string;
  place?: string;              // the stop's name
  photos?: MapItem[];          // the photos and captions shown at this stop
  Component?: ComponentType;   // a full page-style stop, such as the cover
  wide?: boolean;              // fills the screen, without the stop header (the last stop)
}

interface MapAlbumProps {
  items: MapItem[];
  onBack: () => void;
}

type Mode = 'overview' | 'fly' | 'drive' | 'memory';
interface G { x: number; y: number }
interface Api { flyTo: (i: number) => void; closeMemory: () => void }

const CX = 20, CY = 12;                 // island centre (ground units)
const RX = 19, RY = 11;                 // island radii (ground units)
const WATER_Y = -0.3;                   // sea level, below the island's edge
const WALK_SPEED = 7;                   // forward speed with the up arrow
const BACK_SPEED = 4;                   // backward speed with the down arrow
const ACCEL = 9;                        // how quickly speed follows the arrow keys
const TURN_RATE = 1.8;                  // turning rate with left and right (radians/sec)
const EYE = 1.2;                        // driver's eye height
const CAR_R = 0.55;                     // car half-width, for collisions
const GATE_R = 1.4;                     // how close to a stop before its memory opens
const ROAD_W = 1.6;
const FLY_MIN = 1800;
const FLY_MAX = 3200;
const CLOSE_MS = 480;
const PAUSE_MS = 2000;                  // how long the car pauses at a stop it is driving through

const PIN_PATH = 'M32 3C18.7 3 8 13.5 8 26.6 8 44 32 61 32 61s24-17 24-34.4C56 13.5 45.3 3 32 3Z';
const PinIcon = ({ size = 30 }: { size?: number }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" style={{ flexShrink: 0 }}>
    <path d={PIN_PATH} fill="#ff4f8b" stroke="#ffffff" strokeWidth={3} />
    <circle cx={32} cy={26} r={9} fill="#ffffff" />
  </svg>
);
const placeOf = (items: MapItem[], i: number) => items[i]?.place || `Stop ${i + 1}`;

const CSS = `
@keyframes floatIn { from { opacity: 0; transform: translateY(22px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes floatOut { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(16px) scale(.96); } }
@keyframes floatBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-9px); } }
.floatIn { animation: floatIn 0.6s cubic-bezier(.2,.7,.2,1) both; }
.floatOut { animation: floatOut 0.45s ease-in both; }
`;

const INTRO_CSS = `
.introRoute { stroke-dashoffset: 300; animation: introDraw 2.2s ease 0.3s forwards; }
@keyframes introDraw { to { stroke-dashoffset: 0; } }
.introPin { transform: translateY(-46px); opacity: 0; animation: introDrop 0.9s cubic-bezier(.3,1.4,.6,1) 2.4s forwards; }
@keyframes introDrop { to { transform: translateY(0); opacity: 1; } }
.introTitle, .introCover, .introBtnWrap { opacity: 0; animation: introFade 0.9s ease forwards; }
.introTitle { animation-delay: 3.1s; }
.introCover { animation-delay: 3.6s; }
.introBtnWrap { animation-delay: 4.2s; }
.introEnter {
  position: relative; overflow: hidden; cursor: pointer; border: none; border-radius: 999px;
  padding: 14px 36px; font-family: 'Cormorant Garamond', serif; font-style: italic; font-weight: 700;
  font-size: 22px; letter-spacing: .03em; color: #2a1020;
  background: linear-gradient(120deg, #f3d27a 0%, #ffd6e6 50%, #f3d27a 100%);
  background-size: 200% 100%;
  animation: enterGlow 2.6s ease-in-out infinite, enterShift 6s linear infinite;
  transition: transform .25s ease;
}
.introEnter:hover { transform: translateY(-2px) scale(1.04); }
.introEnter::after {
  content: ''; position: absolute; top: 0; left: -75%; width: 50%; height: 100%;
  background: linear-gradient(105deg, transparent, rgba(255,255,255,.75), transparent);
  transform: skewX(-20deg); animation: enterShine 3.2s ease-in-out infinite;
}
@keyframes enterGlow {
  0%, 100% { box-shadow: 0 0 14px rgba(243,210,122,.5); }
  50% { box-shadow: 0 0 30px rgba(255,158,192,.75), 0 0 60px rgba(243,210,122,.35); }
}
@keyframes enterShift { to { background-position: 200% 0; } }
@keyframes enterShine { 0%, 55% { left: -75%; } 100% { left: 125%; } }
@keyframes introFade { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
`;

const btn = {
  border: '1px solid rgba(243,210,122,.45)', background: 'rgba(20,18,40,.6)', color: '#fff7e0',
  borderRadius: 999, padding: '8px 14px', cursor: 'pointer', fontFamily: 'Nunito, sans-serif', fontWeight: 700,
} as const;

const navBtn = {
  width: 60, height: 60, borderRadius: '50%', cursor: 'pointer', color: '#fff7e0', fontSize: 34, lineHeight: 1,
  border: '2px solid #f3d27a', background: 'linear-gradient(135deg, rgba(243,210,122,.45), rgba(255,158,192,.4))',
  boxShadow: '0 0 20px rgba(243,210,122,.6), 0 6px 18px rgba(0,0,0,.45)', fontFamily: 'Nunito, sans-serif', fontWeight: 800,
} as const;

// ---------- Island shape ----------

// Island outline, scaled by k (1 = full island).
function wob(th: number): number {
  return 1 + 0.07 * Math.sin(3 * th + 0.6) + 0.04 * Math.sin(5 * th + 1.3);
}

function outline(k: number, steps = 72): G[] {
  return Array.from({ length: steps }, (_, n) => {
    const th = (n / steps) * Math.PI * 2;
    const w = wob(th);
    return { x: CX + RX * k * w * Math.cos(th), y: CY + RY * k * w * Math.sin(th) };
  });
}

// How far a ground point is out towards the coast: below 1 is land, 1 and above is sea.
function coastRatio(gx: number, gy: number): number {
  const dx = (gx - CX) / RX;
  const dy = (gy - CY) / RY;
  return Math.hypot(dx, dy) / wob(Math.atan2(dy, dx));
}

// True when a ground point is on land. `margin` keeps points away from the coast.
function inLand(g: G, margin = 0): boolean {
  return coastRatio(g.x, g.y) < 1 - margin;
}

// Height of the ground at a world point: a flat beach at the coast, rolling hills inland, the sea below.
function groundH(wx: number, wz: number): number {
  const ratio = coastRatio(wx + CX, wz + CY);
  if (ratio >= 1) return WATER_Y;
  const edge = Math.max(0, Math.min(1, (1 - ratio) * 7));
  const hills = 0.5 + 0.5 * Math.sin(wx * 0.45 + 0.7) * Math.cos(wz * 0.33) + 0.25 * Math.sin(wx * 1.1 + wz * 0.8 + 1.5);
  return edge * (0.08 + 0.42 * Math.max(0, hills));
}

function makeStops(n: number): G[] {
  return Array.from({ length: n }, (_, i) => {
    const t = n <= 1 ? 0 : i / (n - 1);
    return { x: 4 + t * 32, y: CY + 4.5 * Math.sin(t * Math.PI * 2.2) };
  });
}

function ctrlG(a: G, b: G, i: number): G {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + (i % 2 === 0 ? -5 : 5) };
}

function quadG(a: G, c: G, b: G, t: number): G {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Seeded random generator, so the town looks the same on every visit.
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Soft pastel houses and towers, and their roofs.
const HOUSE_COLORS = [0xf6d6c8, 0xcfe8d6, 0xd8e2f7, 0xf7e7b5, 0xf2c4d0, 0xdfe9c9];
const TOWER_COLORS = [0xe9e1f0, 0xd6eef0, 0xf3e6d3];
const ROOFS = [0xb46a5a, 0x7f8fb3, 0xa8745c, 0x8c6b8f];

interface Bld { x: number; y: number; w: number; d: number; h: number; color: number; roof: number; kind: 'house' | 'tower' | 'tree'; seed: number }
interface Scene { stops: G[]; buildings: Bld[]; roads: G[][]; path: G[] }

function roadsG(): G[][] {
  const r1 = Array.from({ length: 30 }, (_, k) => { const x = 3 + k; return { x, y: CY - 7 + 1.4 * Math.sin(x / 4) }; });
  const r2 = Array.from({ length: 30 }, (_, k) => { const x = 3 + k; return { x, y: CY + 8 + 1.2 * Math.cos(x / 5) }; });
  const r3 = Array.from({ length: 14 }, (_, k) => ({ x: CX + 3, y: 5 + k }));
  return [r1, r2, r3].map((r) => r.filter((g) => inLand(g, 0.05)));
}

function buildScene(n: number): Scene {
  const stops = makeStops(n);
  const ctrls = stops.slice(0, -1).map((a, i) => ctrlG(a, stops[i + 1], i + 1));
  const path: G[] = [];
  stops.slice(0, -1).forEach((a, i) => {
    for (let k = 0; k <= 24; k++) path.push(quadG(a, ctrls[i], stops[i + 1], k / 24));
  });
  const roads = roadsG();
  const roadPts = roads.flat();
  const near = (g: G, list: G[], r: number) => list.some((q) => Math.hypot(q.x - g.x, q.y - g.y) < r);

  const rand = rng(11);
  const buildings: Bld[] = [];
  for (let gx = 2; gx < 38; gx += 1.5) {
    for (let gy = 3; gy < 21; gy += 1.5) {
      const x = gx + rand() * 0.5;
      const y = gy + rand() * 0.5;
      const centre = { x: x + 0.5, y: y + 0.5 };
      if (!inLand(centre, 0.2)) continue;
      if (near(centre, path, 1.6) || near(centre, stops, 2.4) || near(centre, roadPts, 1.0)) continue;
      const tree = rand() < 0.22;
      const tower = !tree && rand() < 0.12;
      buildings.push({
        x, y,
        w: tree ? 0.9 : 0.9 + rand() * 0.5,
        d: tree ? 0.9 : 0.9 + rand() * 0.5,
        h: tree ? 0 : tower ? 2.2 + rand() * 1.0 : 0.9 + rand() * 0.6,
        color: tower ? TOWER_COLORS[Math.floor(rand() * TOWER_COLORS.length)] : HOUSE_COLORS[Math.floor(rand() * HOUSE_COLORS.length)],
        roof: ROOFS[Math.floor(rand() * ROOFS.length)],
        kind: tree ? 'tree' : tower ? 'tower' : 'house',
        seed: Math.floor(rand() * 4),
      });
    }
  }
  return { stops, buildings, roads, path };
}

// Ground coordinates to world coordinates: the island is centred on the origin, and y is up.
const toWorld = (g: G, y = 0) => new THREE.Vector3(g.x - CX, y, g.y - CY);
const landW = (x: number, z: number, margin = 0) => inLand({ x: x + CX, y: z + CY }, margin);

// Land colour: sand at the coast, and grass that varies from light to deep green.
const SAND_A = new THREE.Color('#e6d3a0');
const SAND_B = new THREE.Color('#d2b87e');
const GRASS_A = new THREE.Color('#a4c985');
const GRASS_B = new THREE.Color('#6f9f5c');
function landColor(x: number, z: number, ratio: number, c: THREE.Color) {
  if (ratio > 0.9) {
    c.copy(SAND_A).lerp(SAND_B, Math.min(1, (ratio - 0.9) * 10));
    return;
  }
  const n = 0.5 + 0.5 * Math.sin(x * 0.9 + z * 0.6) * Math.cos(z * 1.3 - x * 0.4);
  c.copy(GRASS_A).lerp(GRASS_B, n);
}

// The land as a rolling, coloured mesh: only the cells that are on land are kept.
function buildLand(): THREE.BufferGeometry {
  const step = 0.4;
  const x0 = -24, z0 = -17;
  const nx = Math.round(48 / step), nz = Math.round(34 / step);
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const vert = (i: number, j: number) => {
    const x = x0 + i * step;
    const z = z0 + j * step;
    return { x, z, ratio: coastRatio(x + CX, z + CY) };
  };
  const push = (v: { x: number; z: number; ratio: number }) => {
    pos.push(v.x, groundH(v.x, v.z), v.z);
    landColor(v.x, v.z, v.ratio, c);
    col.push(c.r, c.g, c.b);
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const a = vert(i, j), b = vert(i + 1, j), d = vert(i + 1, j + 1), e = vert(i, j + 1);
      if (Math.max(a.ratio, b.ratio, d.ratio, e.ratio) >= 0.985) continue;
      push(a); push(b); push(d);
      push(a); push(d); push(e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// A flat ribbon of road along a path.
function roadRibbon(pts: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = (-tz / len) * (width / 2);
    const nz = (tx / len) * (width / 2);
    positions.push(p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz);
    if (i > 0) {
      const k = (i - 1) * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// A pink location pin that always faces the camera.
function pinSprite(): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.scale(2, 2);
    const pin = new Path2D(PIN_PATH);
    g.fillStyle = '#ff4f8b';
    g.fill(pin);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.stroke(pin);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(32, 26, 9, 0, Math.PI * 2);
    g.fill();
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  sprite.scale.set(0.4, 0.4, 1);
  return sprite;
}

// The stop's name, shown above it when it is the current stop.
function nameSprite(text: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(20,18,40,.8)';
    g.fillRect(6, 10, 500, 108);
    g.strokeStyle = '#f3d27a';
    g.lineWidth = 4;
    g.strokeRect(6, 10, 500, 108);
    g.fillStyle = '#fff7e0';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 52;
    g.font = `600 ${size}px "Cormorant Garamond", serif`;
    while (g.measureText(text).width > 470 && size > 24) {
      size -= 2;
      g.font = `600 ${size}px "Cormorant Garamond", serif`;
    }
    g.fillText(text, 256, 66);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  sprite.scale.set(2.6, 0.65, 1);
  sprite.userData.kind = 'name';
  return sprite;
}

// A rounded tree made of a few leafy clusters on a trunk.
function addTree(root: THREE.Group, x: number, z: number, y: number, seed: number) {
  const greens = [0x4f8a55, 0x6aa36a, 0x3f7448, 0x86b87a];
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.1, 0.7, 6),
    new THREE.MeshStandardMaterial({ color: 0x7a6250, roughness: 0.9, transparent: true, opacity: 0.36, depthWrite: false }),
  );
  trunk.position.set(x, y + 0.35, z);
  root.add(trunk);
  const offsets = [[0, 0], [0.28, -0.12], [-0.22, 0.18]];
  offsets.forEach(([ox, oz], k) => {
    const canopy = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42 - k * 0.06, 1),
      new THREE.MeshStandardMaterial({ color: greens[(seed + k) % greens.length], flatShading: true, roughness: 0.9, transparent: true, opacity: 0.36, depthWrite: false }),
    );
    canopy.position.set(x + ox, y + 0.85 + k * 0.28, z + oz);
    root.add(canopy);
  });
}

// Builds the island: the land and sea, the roads, houses, trees, flowers, lamps and the stops.
function buildIsland(scene: Scene, root: THREE.Group, gates: THREE.Mesh[], icons: THREE.Sprite[], names: THREE.Sprite[], places: string[]) {
  // Land and sea.
  root.add(new THREE.Mesh(buildLand(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false })));
  const seaGeo = new THREE.CircleGeometry(34, 96);
  seaGeo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, new THREE.MeshStandardMaterial({ color: 0x5fa6c9, roughness: 0.3, transparent: true, opacity: 0.1, depthWrite: false }));
  sea.position.y = WATER_Y - 0.02;
  root.add(sea);

  // The rocky underside of the island.
  const toShape = (pts: G[]) => new THREE.Shape(pts.map((g) => new THREE.Vector2(g.x - CX, g.y - CY)));
  const cliff = new THREE.ExtrudeGeometry(toShape(outline(1)), { depth: 3.5, bevelEnabled: false, steps: 1 });
  cliff.rotateX(Math.PI / 2);
  root.add(new THREE.Mesh(cliff, new THREE.MeshStandardMaterial({ color: 0x8c7c6c, roughness: 0.95, transparent: true, opacity: 0.22, depthWrite: false })));

  // Side streets, thinner than the main road.
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xc9b89a, transparent: true, opacity: 0.3, depthWrite: false });
  scene.roads.forEach((r) => {
    for (let i = 0; i < r.length - 1; i++) {
      const a = toWorld(r[i]);
      const b = toWorld(r[i + 1]);
      const len = a.distanceTo(b);
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.3), sideMat);
      seg.position.set(mx, groundH(mx, mz) + 0.04, mz);
      seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      root.add(seg);
    }
  });

  // Houses, towers and trees.
  scene.buildings.forEach((b) => {
    const cx = b.x + b.w / 2 - CX;
    const cz = b.y + b.d / 2 - CY;
    const base = groundH(cx, cz);
    if (b.kind === 'tree') {
      addTree(root, cx, cz, base, b.seed);
      return;
    }
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h, b.d),
      new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.75, transparent: true, opacity: 0.36, depthWrite: false }),
    );
    body.position.set(cx, base + b.h / 2, cz);
    root.add(body);
    if (b.kind === 'house') {
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(b.w, b.d) * 0.78, 0.75, 4),
        new THREE.MeshStandardMaterial({ color: b.roof, roughness: 0.7, transparent: true, opacity: 0.36, depthWrite: false }),
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.set(cx, base + b.h + 0.37, cz);
      root.add(roof);
    }
  });

  // Flowers scattered on the grass, away from the road and buildings.
  const flowerRand = rng(29);
  const flowerGeo = new THREE.SphereGeometry(0.075, 8, 6);
  const flowerMats = [0xffb3c7, 0xffe27a, 0xffffff, 0xf7a1d4].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false }));
  let placed = 0;
  for (let tries = 0; tries < 900 && placed < 150; tries++) {
    const gx = 2 + flowerRand() * 36;
    const gy = 2 + flowerRand() * 20;
    if (coastRatio(gx, gy) > 0.86) continue;
    if (scene.path.some((p) => Math.hypot(p.x - gx, p.y - gy) < 1.4)) continue;
    if (scene.buildings.some((b) => gx > b.x - 0.2 && gx < b.x + b.w + 0.2 && gy > b.y - 0.2 && gy < b.y + b.d + 0.2)) continue;
    const x = gx - CX;
    const z = gy - CY;
    const m = new THREE.Mesh(flowerGeo, flowerMats[placed % flowerMats.length]);
    m.position.set(x, groundH(x, z) + 0.08, z);
    root.add(m);
    placed++;
  }

  // The main road, with a white centre line and lamp posts along it.
  const pts = scene.path.map((g) => {
    const w = toWorld(g, 0);
    w.y = groundH(w.x, w.z) + 0.05;
    return w;
  });
  root.add(new THREE.Mesh(roadRibbon(pts, ROAD_W), new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: 0.9, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })));
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xfff7e0, transparent: true, opacity: 0.5, depthWrite: false });
  for (let i = 0; i < pts.length; i += 3) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.6), dashMat);
    dash.position.set(pts[i].x, pts[i].y + 0.02, pts[i].z);
    dash.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    root.add(dash);
  }
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a4a58, roughness: 0.6 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe9a8, emissiveIntensity: 1.4 });
  // Lamp posts on the verge: each one is kept clear of the road's centre line, on whichever side works.
  const SAFE = ROAD_W / 2 + 0.5;
  const pathW = scene.path.map((g) => ({ x: g.x - CX, z: g.y - CY }));
  const clearOfRoad = (x: number, z: number) => pathW.every((q) => Math.hypot(q.x - x, q.z - z) >= SAFE);
  for (let i = 4; i < scene.path.length; i += 8) {
    const a = scene.path[i - 1];
    const b = scene.path[i];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    const spots = [1.4, -1.4, 2.0, -2.0].map((d) => ({ px: b.x - CX + (-ty / len) * d, pz: b.y - CY + (tx / len) * d }));
    const spot = spots.find((c) => landW(c.px, c.pz, 0.02) && clearOfRoad(c.px, c.pz));
    if (!spot) continue;
    const px = spot.px;
    const pz = spot.pz;
    const base = groundH(px, pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.2, 6), poleMat);
    pole.position.set(px, base + 0.6, pz);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lampMat);
    lamp.position.set(px, base + 1.25, pz);
    root.add(pole, lamp);
  }

  // Each stop: a gold ring on the ground, a small floating icon, and its name (shown when current).
  scene.stops.forEach((g, i) => {
    const w = toWorld(g, 0);
    const h = groundH(w.x, w.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.64, 40),
      new THREE.MeshBasicMaterial({ color: 0xf3d27a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(w.x, h + 0.09, w.z);
    ring.userData.index = i;
    gates.push(ring);

    const icon = pinSprite();
    icon.position.set(w.x, h + 1.1, w.z);
    icon.userData.base = h + 1.1;
    icons.push(icon);

    const name = nameSprite(places[i] ?? `Stop ${i + 1}`);
    name.position.set(w.x, h + 2.6, w.z);
    name.visible = false;
    names.push(name);

    root.add(ring, icon, name);
  });
}

// A page-style stop, such as the cover.
function ItemCard({ item }: { item: MapItem }) {
  const Cover = item.Component;
  return Cover ? <div style={{ position: 'relative', width: '100%', height: '100%' }}><Cover /></div> : null;
}

const CAPTION_STYLE = {
  whiteSpace: 'pre-line', textAlign: 'center', fontFamily: "'Playfair Display', serif", fontStyle: 'italic', fontWeight: 700, fontSize: 18, lineHeight: 1.35, color: '#ffe9a8', textShadow: '0 1px 2px #000, 0 0 6px rgba(0,0,0,.95), 0 0 16px rgba(0,0,0,.85)',
} as const;

// A small photo (or video) with its caption, for a stop that has several.
function MiniItem({ item }: { item: MapItem }) {
  const zoom = useZoom();
  return (
    <div style={{ width: 240, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
      {item.video && item.videoId ? (
        <VideoTile poster={item.src} videoId={item.videoId} />
      ) : (
        <div
          onClick={(e) => {
            if (zoom) {
              e.stopPropagation();
              window.dispatchEvent(new Event('memory-hold'));
              zoom(item.src, (e.currentTarget.querySelector('img') as HTMLElement | null) ?? e.currentTarget);
            }
          }}
          style={{ cursor: 'zoom-in', borderRadius: 12, overflow: 'hidden', boxShadow: '0 14px 30px rgba(0,0,0,.5)' }}
        >
          <img src={item.src} alt="" draggable={false} style={{ display: 'block', width: 'auto', height: 'auto', maxWidth: 220, maxHeight: 220, borderRadius: 12 }} />
        </div>
      )}
      {item.caption ? (
        <div style={CAPTION_STYLE}>
          {item.icon ? (
            <>
              {item.caption.slice(0, item.caption.lastIndexOf(' ') + 1)}
              {/* The last word and its picture never split across lines. */}
              <span style={{ whiteSpace: 'nowrap' }}>
                {item.caption.slice(item.caption.lastIndexOf(' ') + 1)}
                <img src={item.icon} alt="" draggable={false} style={{ display: 'inline-block', height: '4.2em', width: 'auto', verticalAlign: 'middle', marginLeft: 6 }} />
              </span>
            </>
          ) : item.caption}
        </div>
      ) : null}
    </div>
  );
}

// The opening: a map logo animation, the title and the cover, then "Enter".
function Intro({ onEnter, Cover }: { onEnter: () => void; Cover?: ComponentType }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '24px 20px 56px', boxSizing: 'border-box', overflowY: 'auto', background: 'rgba(8,8,22,.3)' }}>
      <style>{INTRO_CSS}</style>
      <svg viewBox="0 0 240 180" aria-hidden="true" style={{ width: 'min(200px, 30vw)', height: 'auto', flexShrink: 0 }}>
        <g fill="rgba(255,247,224,.1)" stroke="#f3d27a" strokeWidth={2}>
          <path d="M20 40 L80 25 L80 150 L20 165 Z" />
          <path d="M80 25 L160 40 L160 155 L80 150 Z" />
          <path d="M160 40 L220 25 L220 150 L160 155 Z" />
        </g>
        <path className="introRoute" d="M40 120 C 80 60, 130 130, 196 72" fill="none" stroke="#ff9ec0" strokeWidth={3} strokeLinecap="round" strokeDasharray="300" />
        <g className="introPin">
          <path d="M196 30 C 184 30 178 39 178 47 C 178 60 196 72 196 72 C 196 72 214 60 214 47 C 214 39 208 30 196 30 Z" fill="#ff6f9c" stroke="#fff7e0" strokeWidth={2} />
          <circle cx={196} cy={46} r={5} fill="#fff7e0" />
        </g>
      </svg>
      <div className="introTitle" style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 46, color: '#f3d27a', textShadow: '0 2px 10px rgba(0,0,0,.7)' }}>City of Our Love</div>
        <div style={{ fontFamily: 'Caveat, cursive', fontSize: 22, color: '#fff7e0' }}>Our little map of us</div>
      </div>
      <div className="introCover" style={{ width: 'min(300px, 70vw)', height: 'min(400px, 40vh)', flexShrink: 0, borderRadius: 8, overflow: 'hidden', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,.55)' }}>
        {Cover && <Cover />}
      </div>
      <div className="introBtnWrap">
        <button type="button" className="introEnter" onClick={onEnter}>
          Enter the City of Our Love <span aria-hidden="true">💖</span>
        </button>
      </div>
    </div>
  );
}

const Key = ({ children }: { children: ReactNode }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 32, height: 32, padding: '0 8px', borderRadius: 8, border: '1px solid rgba(243,210,122,.6)', background: 'rgba(20,18,40,.7)', fontWeight: 800, boxShadow: '0 3px 0 rgba(243,210,122,.35)' }}>
    {children}
  </span>
);

export default function MapAlbum({ items }: MapAlbumProps) {
  const scene = useMemo(() => buildScene(items.length), [items.length]);
  const hostRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);
  const distRef = useRef<HTMLSpanElement>(null);
  const apiRef = useRef<Api | null>(null);
  const [entered, setEntered] = useState(false);
  const [uiMode, setUiMode] = useState<Mode>('overview');
  const [openStop, setOpenStop] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [current, setCurrent] = useState(0);
  const [waypoint, setWaypoint] = useState<number | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const total = items.length;

  useEffect(() => {
    const host = hostRef.current;
    if (!entered || !host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0); // transparent, so the background video shows
    renderer.setSize(window.innerWidth, window.innerHeight);
    host.appendChild(renderer.domElement);

    const three = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 400);
    const root = new THREE.Group();
    three.add(root);
    three.add(new THREE.HemisphereLight(0xfff4e0, 0x6a7b5a, 1.0));
    three.add(new THREE.AmbientLight(0xffffff, 0.25));
    const sun = new THREE.DirectionalLight(0xffe8c0, 1.3);
    sun.position.set(8, 20, 10);
    three.add(sun);

    const gates: THREE.Mesh[] = [];
    const icons: THREE.Sprite[] = [];
    const names: THREE.Sprite[] = [];
    buildIsland(scene, root, gates, icons, names, items.map((it) => it.place ?? ''));

    const stopW = scene.stops.map((g) => toWorld(g, 0));
    const pos = stopW[0].clone();
    const look = new THREE.Vector3();
    const keys = new Set<string>();

    // Solid footprints of buildings and trees, so the car can't drive through them.
    const solids = scene.buildings.map((b) => {
      const cx = b.x + b.w / 2 - CX;
      const cz = b.y + b.d / 2 - CY;
      return { minX: cx - b.w / 2, maxX: cx + b.w / 2, minZ: cz - b.d / 2, maxZ: cz + b.d / 2 };
    });
    const blockedAt = (x: number, z: number) => {
      if (!landW(x, z, 0.04)) return true; // small margin: the road runs close to the coast
      return solids.some((q) => x > q.minX - CAR_R && x < q.maxX + CAR_R && z > q.minZ - CAR_R && z < q.maxZ + CAR_R);
    };

    let mode: Mode = 'overview';
    let yaw = Math.atan2(pos.x, pos.z); // start facing the middle of the island
    let speed = 0;
    let steer = 0;
    let orbit = 0;
    let cur = 0;
    let dismissed: number | null = null;
    let closingNow = false;
    let fly: { from: THREE.Vector3; fromLook: THREE.Vector3; target: number; start: number; dur: number } | null = null;
    let closeTimer = 0;
    let pauseTimer = 0;
    let parked = false; // stopped at a stop: the memory stays until you press a direction again
    let wp = -1;        // the stop the driving arrow points to
    let last = performance.now();
    let raf = 0;

    const forward = (y: number) => ({ x: -Math.sin(y), z: -Math.cos(y) });
    // The direction to face at a stop: towards the next one (or back, for the last).
    const headingTo = (i: number) => {
      const n = i + 1 < stopW.length ? stopW[i + 1] : stopW[Math.max(0, i - 1)];
      return Math.atan2(-(n.x - stopW[i].x), -(n.z - stopW[i].z));
    };
    const cancelPause = () => {
      window.clearTimeout(pauseTimer);
      pauseTimer = 0;
    };

    // Arriving at a stop. If you were still driving (`auto`), the car pauses for PAUSE_MS and drives on.
    // If you had stopped, the memory stays open until you press a direction.
    const showMemory = (i: number, auto: boolean) => {
      speed = 0;
      wp = -1;
      setWaypoint(null);
      cur = i;
      dismissed = i;
      closingNow = false;
      setCurrent(i);
      setClosing(false);
      setOpenStop(i);
      mode = 'memory';
      setUiMode('memory');
      cancelPause();
      parked = !auto;
      if (auto) pauseTimer = window.setTimeout(() => { pauseTimer = 0; closeMemory(); }, PAUSE_MS);
    };

    // Cinematic flight: the camera rises, swoops in and lands first-person at the stop.
    const startFly = (target: number) => {
      if (mode === 'fly' || target < 0 || target >= stopW.length) return;
      yaw = headingTo(target);
      speed = 0;
      wp = -1;
      setWaypoint(null);
      fly = {
        from: camera.position.clone(),
        fromLook: look.clone(),
        target,
        start: performance.now(),
        dur: Math.min(FLY_MAX, Math.max(FLY_MIN, camera.position.distanceTo(stopW[target]) * 70)),
      };
      cur = target;
      setCurrent(target);
      setOpenStop(null);
      setClosing(false);
      closingNow = false;
      mode = 'fly';
      setUiMode('fly');
    };

    // Closes the memory with an exit animation, then drives on with an arrow to the next stop.
    const closeMemory = () => {
      if (mode !== 'memory' || closingNow) return;
      closingNow = true;
      cancelPause();
      setClosing(true);
      closeTimer = window.setTimeout(() => {
        closingNow = false;
        parked = false;
        setOpenStop(null);
        setClosing(false);
        mode = 'drive';
        setUiMode('drive');
        wp = cur + 1 < stopW.length ? cur + 1 : -1;
        setWaypoint(wp >= 0 ? wp : null);
      }, CLOSE_MS);
    };

    apiRef.current = { flyTo: (i: number) => startFly(i), closeMemory };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const turn = (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0) - (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0);

      if (mode === 'overview') {
        // Aerial view, slowly orbiting the island.
        orbit += dt * 0.07;
        camera.position.set(Math.sin(orbit) * 38, 30, Math.cos(orbit) * 38);
        camera.lookAt(0, 0, 0);
      } else if (mode === 'fly' && fly) {
        const t = Math.min(1, (now - fly.start) / fly.dur);
        const e = easeInOutCubic(t);
        const p = stopW[fly.target];
        const ground = groundH(p.x, p.z);
        const f = forward(yaw);
        const endPos = new THREE.Vector3(p.x, ground + EYE, p.z);
        const endLook = new THREE.Vector3(p.x + f.x * 10, ground + EYE - 0.2, p.z + f.z * 10);
        camera.position.lerpVectors(fly.from, endPos, e);
        camera.position.y += Math.sin(Math.PI * t) * 9;
        look.lerpVectors(fly.fromLook, endLook, e);
        camera.lookAt(look);
        if (t >= 1) {
          const target = fly.target;
          pos.copy(p);
          fly = null;
          showMemory(target, false);
        }
      } else {
        // First-person: driving, or looking around while a memory is open.
        if (mode === 'drive') {
          // Up moves forward, down moves back, left and right turn on the spot.
          const fwd = keys.has('ArrowUp') || keys.has('KeyW');
          const back = keys.has('ArrowDown') || keys.has('KeyS');
          const want = fwd ? WALK_SPEED : back ? -BACK_SPEED : 0;
          speed += (want - speed) * (1 - Math.exp(-ACCEL * dt));
          if (!fwd && !back && Math.abs(speed) < 0.02) speed = 0;
          yaw += turn * TURN_RATE * dt;
          const f = forward(yaw);
          const nx = pos.x + f.x * speed * dt;
          const nz = pos.z + f.z * speed * dt;
          // Slide along walls and the coast when blocked; bounce back when fully stuck.
          if (!blockedAt(nx, nz)) { pos.x = nx; pos.z = nz; }
          else if (!blockedAt(nx, pos.z)) { pos.x = nx; speed *= 0.4; }
          else if (!blockedAt(pos.x, nz)) { pos.z = nz; speed *= 0.4; }
          else speed = -speed * 0.25;
        } else {
          speed = 0;
          yaw += turn * 1.2 * dt;
        }
        steer += (turn - steer) * (1 - Math.exp(-6 * dt));

        const ground = groundH(pos.x, pos.z);
        const bob = Math.abs(speed) > 0.5 ? Math.sin(now / 150) * 0.03 : 0;
        const f2 = forward(yaw);
        camera.position.set(pos.x, ground + EYE + bob, pos.z);
        camera.lookAt(pos.x + f2.x * 10, ground + EYE - 0.2, pos.z + f2.z * 10);
        camera.rotateZ(-steer * 0.035 * Math.min(1, Math.abs(speed) / 6));

        if (mode === 'drive') {
          // The arrow towards the next stop: its bearing relative to the car, and the distance.
          if (wp >= 0 && arrowRef.current) {
            const tgt = stopW[wp];
            const dx = tgt.x - pos.x;
            const dz = tgt.z - pos.z;
            const f3 = forward(yaw);
            arrowRef.current.style.transform = `rotate(${Math.atan2(f3.x * dz - f3.z * dx, f3.x * dx + f3.z * dz)}rad)`;
            if (distRef.current) distRef.current.textContent = String(Math.round(Math.hypot(dx, dz) * 10));
          }
          // Driving up to a stop opens its memory. Walking away re-arms it.
          let near = -1;
          let best = Infinity;
          stopW.forEach((st, i) => {
            const d = Math.hypot(st.x - pos.x, st.z - pos.z);
            if (d < best) { best = d; near = i; }
          });
          if (dismissed !== null && Math.hypot(stopW[dismissed].x - pos.x, stopW[dismissed].z - pos.z) > GATE_R + 1.8) dismissed = null;
          if (near >= 0 && best < GATE_R && near !== dismissed) showMemory(near, (keys.has('ArrowUp') || keys.has('KeyW')) && near < stopW.length - 1);
        }
      }

      names.forEach((s) => { s.visible = false; }); // no title cards above the stops
      icons.forEach((s) => { s.position.y = (s.userData.base as number) + Math.sin(now / 520 + s.position.x) * 0.14; });
      // Keep each stop icon small on screen, however close you are to it.
      root.children.forEach((c) => {
        if (c instanceof THREE.Sprite && c.userData.kind !== 'name') {
          const d = c.position.distanceTo(camera.position);
          const s = Math.min(0.4, Math.max(0.16, d * 0.03));
          c.scale.set(s, s, 1);
        }
      });
      if (speedRef.current) speedRef.current.textContent = String(Math.round(Math.abs(speed) * 6));

      renderer.render(three, camera);
      raf = requestAnimationFrame(tick);
    };

    const raycaster = new THREE.Raycaster();
    const onPointer = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(gates, false)[0];
      if (hit) startFly(hit.object.userData.index as number);
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (e.code === 'Escape') closeMemory();
      // Parked at a stop: pressing a direction drives on.
      // A key still held from driving in (auto-repeat) must not close it: only a fresh press does.
      if (mode === 'memory' && parked && !e.repeat && ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) closeMemory();
      keys.add(e.code);
    };
    const onUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      // Let go of forward during the pause: the car stops there and stays parked.
      if (mode === 'memory' && pauseTimer && (e.code === 'ArrowUp' || e.code === 'KeyW')) {
        cancelPause();
        parked = true;
      }
    };
    const onBlur = () => keys.clear();
    const onResize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      setVp({ w: window.innerWidth, h: window.innerHeight });
    };
    renderer.domElement.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    const onHold = () => {
      if (mode === 'memory') { cancelPause(); parked = true; }
    };
    window.addEventListener('memory-hold', onHold);

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(closeTimer);
      window.clearTimeout(pauseTimer);
      renderer.domElement.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('memory-hold', onHold);
      apiRef.current = null;
      three.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      host.removeChild(renderer.domElement);
    };
  }, [scene, entered, items]);

  const go = (i: number) => apiRef.current?.flyTo(i);
  const memoryItem = openStop !== null ? items[openStop] : undefined;
  // One caption for several photos belongs to the whole group, so it goes in the middle below them all.
  const stopPhotos = memoryItem?.photos ?? [];
  const captioned = stopPhotos.filter((p) => p.caption);
  const shared = stopPhotos.length > 1 && captioned.length === 1 ? captioned[0] : null;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1, overflow: 'hidden' }}>
      <style>{CSS}</style>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />

      {!entered && <Intro Cover={items[0]?.Component} onEnter={() => setEntered(true)} />}

      {entered && (
        <>
          <div style={{ position: 'fixed', top: 16, left: 0, right: 0, textAlign: 'center', pointerEvents: 'none', zIndex: 30, fontFamily: 'Cormorant Garamond, serif', fontSize: 28, color: '#f3d27a', textShadow: '0 2px 8px rgba(0,0,0,.8)' }}>
            City of Our Love
          </div>

          {uiMode === 'fly' && (
            <div style={{ position: 'fixed', top: 58, left: 0, right: 0, textAlign: 'center', color: '#fff7e0', fontFamily: 'Nunito, sans-serif', zIndex: 30, pointerEvents: 'none', textShadow: '0 1px 4px rgba(0,0,0,.8)' }}>
              On the way to {placeOf(items, current)}…
            </div>
          )}

          {uiMode !== 'memory' && (
            <div style={{ position: 'fixed', bottom: 26, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, zIndex: 30 }}>
              <button type="button" aria-label="Previous stop" disabled={current === 0 || uiMode === 'fly'} onClick={() => go(current - 1)}
                style={{ ...navBtn, opacity: current === 0 || uiMode === 'fly' ? 0.35 : 1 }}>{'‹'}</button>
              <span style={{ color: '#f3d27a', fontFamily: 'Nunito, sans-serif', fontWeight: 800, fontSize: 20, minWidth: 80, textAlign: 'center', textShadow: '0 2px 8px rgba(0,0,0,.8)' }}>
                {current + 1} / {total}
              </span>
              <button type="button" aria-label="Next stop" disabled={current >= total - 1 || uiMode === 'fly'} onClick={() => go(current + 1)}
                style={{ ...navBtn, opacity: current >= total - 1 || uiMode === 'fly' ? 0.35 : 1 }}>{'›'}</button>
              {uiMode === 'overview' && (
                <button type="button" onClick={() => go(0)} style={{ ...btn, marginLeft: 12, padding: '12px 22px', fontSize: 16, boxShadow: '0 0 22px rgba(243,210,122,.35)' }}>
                  Begin the journey
                </button>
              )}
            </div>
          )}

          {uiMode === 'drive' && (
            <>
              <div style={{ position: 'fixed', left: 18, bottom: 18, zIndex: 30, pointerEvents: 'none', color: '#fff7e0', fontFamily: 'Nunito, sans-serif', fontSize: 13, textShadow: '0 1px 4px rgba(0,0,0,.8)', display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Key>{'↑'}</Key> Forward</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Key>{'↓'}</Key> Backward</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Key>{'←'}</Key><Key>{'→'}</Key> Turn</div>
              </div>
              <div style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 30, pointerEvents: 'none', color: '#fff7e0', fontFamily: 'Nunito, sans-serif', fontSize: 14, textShadow: '0 1px 4px rgba(0,0,0,.8)', textAlign: 'right' }}>
                <div style={{ fontSize: 40, fontWeight: 800, color: '#f3d27a', lineHeight: 1 }}><span ref={speedRef}>0</span></div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>km/h</div>
                <div>Stop {current + 1} of {total}</div>
              </div>
            </>
          )}

          {uiMode === 'drive' && waypoint !== null && (
            <div style={{ position: 'fixed', top: 70, left: '50%', transform: 'translateX(-50%)', zIndex: 30, pointerEvents: 'none', textAlign: 'center', color: '#fff7e0', fontFamily: 'Nunito, sans-serif', textShadow: '0 1px 4px rgba(0,0,0,.8)' }}>
              <div ref={arrowRef} style={{ fontSize: 44, lineHeight: 1, color: '#f3d27a', filter: 'drop-shadow(0 0 8px rgba(243,210,122,.8))' }}>{'↑'}</div>
              <div style={{ fontSize: 14, marginTop: 4 }}>Next: {placeOf(items, waypoint)} · <span ref={distRef}>0</span> m</div>
            </div>
          )}

          {/* How to drive: shown on the left at the first stop, before setting off. */}
          {uiMode === 'memory' && openStop === 0 && (
            <div style={{ position: 'fixed', left: 24, top: '50%', transform: 'translateY(-50%)', zIndex: 30, pointerEvents: 'none' }}>
              <div className={closing ? 'floatOut' : 'floatIn'} style={{ display: 'grid', gap: 14, color: '#fff7e0', fontFamily: 'Nunito, sans-serif', fontSize: 16, textShadow: '0 2px 8px rgba(0,0,0,.9)' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, color: '#f3d27a' }}>How to travel</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Key>{'↑'}</Key> Drive forward</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Key>{'↓'}</Key> Go backward</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Key>{'←'}</Key><Key>{'→'}</Key> Turn</div>
                <div style={{ maxWidth: 230, lineHeight: 1.4 }}>
                  Press <b style={{ color: '#f3d27a' }}>{'↑'}</b> to start. Follow the gold arrow to the next stop.
                </div>
              </div>
            </div>
          )}

          {memoryItem?.wide && memoryItem.Component && (
            <div style={{ position: 'fixed', left: 0, right: 0, top: 56, bottom: 8, zIndex: 25, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <div className={closing ? 'floatOut' : 'floatIn'} style={{ width: '100%' }}>
                <memoryItem.Component />
              </div>
              <button type="button" aria-label="Close" onClick={() => apiRef.current?.closeMemory()} style={{ ...btn, position: 'absolute', top: 0, right: 20, padding: '2px 12px', fontSize: 18 }}>×</button>
            </div>
          )}

          {memoryItem && openStop !== null && !memoryItem.wide && (
            <div style={{ position: 'fixed', left: '50%', top: '46%', transform: 'translate(-50%, -50%)', zIndex: 25, width: Math.min(1000, vp.w - 32), display: 'flex', justifyContent: 'center', pointerEvents: 'auto' }}>
              <div className={closing ? 'floatOut' : 'floatIn'} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, color: '#fff7e0', fontFamily: 'Nunito, sans-serif' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, textShadow: '0 2px 8px rgba(0,0,0,.85)' }}>
                  <PinIcon size={30} />
                  {memoryItem.place && <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 26, color: '#f3d27a' }}>{memoryItem.place}</span>}
                  <span style={{ fontSize: 12, opacity: 0.75 }}>Stop {openStop + 1} of {total}</span>
                  <button type="button" aria-label="Close" onClick={() => apiRef.current?.closeMemory()} style={{ ...btn, padding: '0 10px', fontSize: 16, marginLeft: 6 }}>×</button>
                </div>
                {memoryItem.Component ? (
                  <div style={{ width: 'min(300px, 70vw)', height: 'min(420px, 60vh)' }}>
                    <ItemCard item={memoryItem} />
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start', gap: 40 }}>
                      {stopPhotos.map((p, k) => (
                        <div key={k} style={{ animation: `floatBob ${3.2 + (k % 3) * 0.6}s ease-in-out ${k * 0.35}s infinite` }}>
                          <MiniItem item={shared ? { ...p, caption: undefined } : p} />
                        </div>
                      ))}
                    </div>
                    {shared && <div style={{ ...CAPTION_STYLE, maxWidth: 620 }}>{shared.caption}</div>}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
