// Aurora Isle itself: one height function every system trusts (renderer,
// flight model, landing check), plus the placed scenery — pine forest,
// harbour town, lighthouse, boats and drifting cloud puffs.

import { WORLD, RING_ROUTE } from './config.js';
import { fbm, hash2, makeRng, clamp, lerp } from './random.js';

const RW = WORLD.runway;

// Summit massif of Aurora Isle (x, z, height, radius in metres).
const PEAKS = [
  { x: -320, z: -1420, h: 205, r: 720 },
  { x: -780, z: -1020, h: 185, r: 680 },
  { x: -1250, z: -560, h: 158, r: 620 },
  { x: 260, z: -1220, h: 132, r: 600 },
  { x: -1520, z: -60, h: 118, r: 560 },
  { x: 720, z: -820, h: 78, r: 520 },
];

// Island height in metres. A radial island with a mountain spine running
// north-west, flattened where people live and where the runway sits, and a
// seabed that falls away under the water so the coast reads as a coast.
export function terrainHeight(x, z) {
  const d = Math.hypot(x, z) / WORLD.islandRadius;
  if (d > 1.45) return -26;
  const coast = clamp(1.12 - d, 0, 1);
  const hills = fbm(x * 0.00055 + 7.3, z * 0.00055 + 2.9, 4);
  const detail = fbm(x * 0.0021 + 3.1, z * 0.0021 + 8.7, 3);
  let h = -16 + Math.pow(coast, 1.4) * (36 + hills * 118 + detail * 26);
  // The north-west massif: named peaks the courier route threads between,
  // roughened by noise so their flanks are crags, not cones.
  for (const peak of PEAKS) {
    const dx = x - peak.x, dz = z - peak.z;
    const fall = Math.exp(-(dx * dx + dz * dz) / (peak.r * peak.r));
    if (fall > 0.004) h += peak.h * fall * (0.72 + detail * 0.55);
  }
  // A sheltered bay bites into the south-east coast for the harbour.
  const bay = Math.hypot(x - WORLD.harbour.x, z - WORLD.harbour.z);
  if (bay < 620) h = lerp(-9, h, clamp((bay - 180) / 440, 0, 1));
  // Town terrace and airfield plateau are graded flat. The airfield
  // flattening follows the whole runway segment, not just its centre.
  h = flattenToward(h, x, z, WORLD.town.x, WORLD.town.z, 330, 16);
  const segZ = clamp(z, RW.z - RW.length / 2, RW.z + RW.length / 2);
  const segD = Math.hypot(x - RW.x, z - segZ);
  if (segD < 360) {
    const t = clamp((segD / 360 - 0.42) / 0.58, 0, 1);
    h = lerp(RW.elevation, h, t * t * (3 - 2 * t));
  }
  return h;
}

function flattenToward(h, x, z, cx, cz, radius, target) {
  const d = Math.hypot(x - cx, z - cz);
  if (d >= radius) return h;
  const t = clamp((d / radius - 0.45) / 0.55, 0, 1);
  return lerp(target, h, t * t * (3 - 2 * t));
}

// True when (x,z) is over the paved strip, with a small shoulder margin.
export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RW.x) <= RW.width / 2 + margin &&
    Math.abs(z - RW.z) <= RW.length / 2 + margin;
}

// Ground the wheels can touch: runway pavement, else terrain, else sea.
export function groundHeight(x, z) {
  if (onRunway(x, z, 6)) return RW.elevation;
  return Math.max(terrainHeight(x, z), WORLD.waterLevel);
}

export function isWater(x, z) {
  return terrainHeight(x, z) < 1.2 && !onRunway(x, z, 30);
}

// --- Placed scenery, generated once from a fixed seed -----------------------

function scatter(count, accept) {
  const rng = makeRng(20261220);
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const x = (rng() * 2 - 1) * 2100;
    const z = (rng() * 2 - 1) * 2100;
    const item = accept(x, z, rng);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(900, (x, z, rng) => {
  const h = terrainHeight(x, z);
  if (h < 6 || h > 255) return null;
  if (onRunway(x, z, 90)) return null;
  if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 300) return null;
  if (fbm(x * 0.0016 + 4, z * 0.0016 + 9, 2) < 0.46) return null; // forest stands
  return { x, z, y: h, s: 0.75 + rng() * 0.9, tone: rng() };
});

const HOUSE_TONES = ['#f3e5cf', '#e8b4a0', '#cfd8dc', '#f6d8a8', '#d9e6c3', '#e6c9d8', '#bcd6e8'];
const ROOF_TONES = ['#b5523c', '#8a4b38', '#5d6d7e', '#a03d2d', '#74655a'];

export const BUILDINGS = (() => {
  const rng = makeRng(7101);
  const out = [];
  // Harbour town: streets of houses on the terrace above the bay.
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 11; col++) {
      if (rng() < 0.22) continue;
      const x = WORLD.town.x - 260 + col * 52 + (rng() - 0.5) * 16;
      const z = WORLD.town.z - 190 + row * 58 + (rng() - 0.5) * 16;
      const tall = Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 130;
      out.push({
        x, z, y: terrainHeight(x, z),
        w: 20 + rng() * 14, d: 18 + rng() * 12,
        h: tall ? 34 + rng() * 46 : 13 + rng() * 16,
        wall: HOUSE_TONES[(rng() * HOUSE_TONES.length) | 0],
        roof: ROOF_TONES[(rng() * ROOF_TONES.length) | 0],
        windows: rng(),
      });
    }
  }
  // Airfield hangars and tower beside the strip.
  out.push({ x: RW.x + 95, z: RW.z + 210, y: RW.elevation, w: 64, d: 42, h: 17, wall: '#c8d2d8', roof: '#54626e', windows: 0.4, hangar: true });
  out.push({ x: RW.x + 95, z: RW.z + 120, y: RW.elevation, w: 64, d: 42, h: 17, wall: '#d8cdb8', roof: '#8a4b38', windows: 0.4, hangar: true });
  out.push({ x: RW.x + 88, z: RW.z - 40, y: RW.elevation, w: 18, d: 18, h: 44, wall: '#eef1f3', roof: '#175676', windows: 0.9, tower: true });
  out.push({ x: RW.x - 92, z: RW.z + 300, y: RW.elevation, w: 30, d: 22, h: 12, wall: '#f3e5cf', roof: '#b5523c', windows: 0.6 });
  return out;
})();

export const LIGHTHOUSE = (() => {
  const x = 640, z = -1180;
  return { x, z, y: terrainHeight(x, z), h: 58 };
})();

export const BOATS = scatter(26, (x, z, rng) => {
  if (!isWater(x, z) || Math.hypot(x, z) > 2600) return null;
  return { x, z, heading: rng() * Math.PI * 2, s: 0.8 + rng() * 0.9, tone: rng() };
});

export const CLOUDS = (() => {
  const rng = makeRng(4451);
  const out = [];
  for (let i = 0; i < 64; i++) {
    out.push({
      x: (rng() * 2 - 1) * 3000,
      z: (rng() * 2 - 1) * 3000,
      y: 430 + rng() * 300,
      s: 90 + rng() * 190,
      puffs: 4 + ((rng() * 4) | 0),
      seed: rng() * 100,
    });
  }
  return out;
})();

// The ring course with live state reset per sortie.
export function freshRings() {
  return RING_ROUTE.map((r, i) => ({ ...r, index: i, done: false, centre: 0 }));
}

// Colour of a terrain point before fog: shore, meadow, patchwork fields on
// the flat south, forest, rock and snow, varied by a fine grain hash.
export function terrainColour(x, z, h, slope) {
  if (h < 1.6) return [232, 210, 154];                       // sand
  if (h > 388 - slope * 90) return [244, 248, 250];          // snow
  if (slope > 0.62 || h > 268) return mix([130, 119, 110], hash2(Math.round(x / 47), Math.round(z / 47))); // rock
  const grain = hash2(Math.round(x / 47), Math.round(z / 47));
  if (h < 60 && z > 240 && Math.abs(x) < 1500) {             // farm patchwork
    const cell = hash2(Math.floor(x / 150), Math.floor(z / 150));
    if (cell < 0.26) return mix([203, 178, 104], grain);
    if (cell < 0.48) return mix([122, 166, 92], grain);
  }
  if (fbm(x * 0.0016 + 4, z * 0.0016 + 9, 2) > 0.52 && h > 18) return mix([47, 107, 60], grain);
  return mix(h < 70 ? [105, 168, 84] : [76, 138, 69], grain);
}

function mix(rgb, grain) {
  const f = 0.93 + grain * 0.14;
  return [rgb[0] * f, rgb[1] * f, rgb[2] * f];
}
