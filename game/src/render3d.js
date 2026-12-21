// Software 3D renderer on a 2D canvas: painter-sorted polygons for the
// island heightfield, sea, runway, town, forest, rings and the Kestrel
// itself. No engine, no assets — every pixel is computed from world.js.

import { WORLD, PALETTE } from './config.js';
import { terrainHeight, terrainColour, TREES, BUILDINGS, BOATS, CLOUDS, LIGHTHOUSE } from './world.js';
import { clamp, lerp, hash2 } from './random.js';

const SUN_DIR = norm([-0.55, 0.72, -0.42]);
const FOG = [203, 228, 240];

function norm(v) { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function shade(rgb, f) { return [clamp(rgb[0] * f, 0, 255), clamp(rgb[1] * f, 0, 255), clamp(rgb[2] * f, 0, 255)]; }
function fogged(rgb, dist) {
  const t = 1 - Math.exp(-dist / 4600);
  return [lerp(rgb[0], FOG[0], t), lerp(rgb[1], FOG[1], t), lerp(rgb[2], FOG[2], t)];
}
const css = (rgb, a = 1) => `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${a})`;

// Camera basis from heading/pitch/roll. Heading 0 faces north (-Z).
export function basisFrom(heading, pitch, roll) {
  const cp = Math.cos(pitch);
  const fwd = [Math.sin(heading) * cp, Math.sin(pitch), -Math.cos(heading) * cp];
  let right = norm(cross(fwd, [0, 1, 0]));
  if (!isFinite(right[0])) right = [1, 0, 0];
  let up = cross(right, fwd);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r2 = right.map((c, i) => c * cr + up[i] * sr);
  const u2 = up.map((c, i) => c * cr - right[i] * sr);
  return { fwd, right: r2, up: u2 };
}

export function makeCamera(plane, mode, time) {
  const b = basisFrom(plane.heading, plane.pitch, plane.roll);
  if (mode === 'cockpit') {
    const pos = [
      plane.x + b.fwd[0] * 1.1 + b.up[0] * 1.05,
      plane.y + b.fwd[1] * 1.1 + b.up[1] * 1.05,
      plane.z + b.fwd[2] * 1.1 + b.up[2] * 1.05,
    ];
    return { pos, ...basisFrom(plane.heading, plane.pitch - 0.045, plane.roll) };
  }
  // Chase: behind and above, lagging the bank so the plane rolls in frame.
  const dist = mode === 'chaseFar' ? 40 : 21.5;
  const flat = [Math.sin(plane.heading), 0, -Math.cos(plane.heading)];
  const bob = Math.sin(time * 1.7) * 0.35;
  const pos = [
    plane.x - flat[0] * dist,
    plane.y + (mode === 'chaseFar' ? 12 : 6.6) + bob,
    plane.z - flat[2] * dist,
  ];
  const lookPitch = Math.atan2((plane.y + 2.2) - pos[1], dist) + plane.pitch * 0.35;
  return { pos, ...basisFrom(plane.heading, lookPitch, plane.roll * 0.42) };
}

class Projector {
  constructor(cam, w, h) {
    this.cam = cam; this.w = w; this.h = h;
    this.cx = w / 2; this.cy = h / 2;
    this.focal = h * 0.86;
  }
  // World point -> camera space [right, up, forward].
  toCam(p) {
    const d = [p[0] - this.cam.pos[0], p[1] - this.cam.pos[1], p[2] - this.cam.pos[2]];
    return [dot(d, this.cam.right), dot(d, this.cam.up), dot(d, this.cam.fwd)];
  }
  toScreen(c) {
    return [this.cx + (c[0] / c[2]) * this.focal, this.cy - (c[1] / c[2]) * this.focal, c[2]];
  }
  project(p) {
    const c = this.toCam(p);
    return c[2] > 0.5 ? this.toScreen(c) : null;
  }
  // Clip a camera-space polygon against the near plane, then project it.
  clipProject(camPts) {
    const NEAR = 2.2;
    let pts = camPts;
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (a[2] >= NEAR) out.push(a);
      if ((a[2] >= NEAR) !== (b[2] >= NEAR)) {
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), NEAR]);
      }
    }
    pts = out;
    if (pts.length < 3) return null;
    return pts.map((c) => this.toScreen(c));
  }
}

// Height cache on the snapped render grid: the island never changes, so a
// cell computed once is reused until the cache grows past its cap.
const heightCache = new Map();
function cachedHeight(x, z) {
  const key = `${x},${z}`;
  let h = heightCache.get(key);
  if (h === undefined) {
    if (heightCache.size > 42000) heightCache.clear();
    h = terrainHeight(x, z);
    heightCache.set(key, h);
  }
  return h;
}

export function renderScene(ctx, sortie, mode, w, h, time) {
  glowDot.ctx = ctx;
  const plane = sortie.plane;
  const cam = makeCamera(plane, mode, time);
  const proj = new Projector(cam, w, h);
  drawSky(ctx, proj, w, h, time);

  const drawables = [];   // { depth, draw } painter-sorted far to near
  const poly = (worldPts, rgb, alpha = 1) => {
    const camPts = worldPts.map((p) => proj.toCam(p));
    const depth = Math.max(...camPts.map((c) => c[2]));
    if (depth < 2.2) return;
    const screen = proj.clipProject(camPts);
    if (!screen) return;
    if (screen.every((s) => s[0] < -80 || s[0] > w + 80) || screen.every((s) => s[1] < -80 || s[1] > h + 80)) return;
    const cxp = worldPts.reduce((s, p) => s + p[0], 0) / worldPts.length;
    const czp = worldPts.reduce((s, p) => s + p[2], 0) / worldPts.length;
    const dist = Math.min(5200, Math.hypot(cxp - cam.pos[0], czp - cam.pos[2]));
    const fill = css(fogged(rgb, dist), alpha);
    drawables.push({
      depth,
      draw() {
        ctx.beginPath();
        ctx.moveTo(screen[0][0], screen[0][1]);
        for (let i = 1; i < screen.length; i++) ctx.lineTo(screen[i][0], screen[i][1]);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      },
    });
  };
  const sprite = (worldPt, drawFn) => {
    const c = proj.toCam(worldPt);
    if (c[2] < 3) return;
    const s = proj.toScreen(c);
    if (s[0] < -260 || s[0] > w + 260 || s[1] < -260 || s[1] > h + 260) return;
    drawables.push({ depth: c[2], draw: () => drawFn(s, proj.focal / c[2], c[2]) });
  };

  addSeaAndTerrain(poly, cam);
  addRunway(poly, sprite, time);
  addTown(poly, sprite, cam);
  addForest(sprite, cam);
  addBoats(poly, cam, time);
  addLighthouse(poly, sprite, time);
  addClouds(sprite, time);
  addPlaneShadow(sprite, plane);
  addRings(ctx, drawables, proj, sortie, time, w, h);
  if (mode !== 'cockpit') addAircraft(poly, sprite, plane, time);
  else addAircraft(poly, sprite, plane, time, true);

  drawables.sort((a, b) => b.depth - a.depth);
  for (const d of drawables) d.draw();
  return { cam, proj };
}

function drawSky(ctx, proj, w, h, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.45, PALETTE.skyMid);
  grad.addColorStop(0.72, PALETTE.skyHorizon);
  grad.addColorStop(1, '#b9d9e4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun disc and halo, placed by projecting the sun direction to infinity.
  const far = [proj.cam.pos[0] + SUN_DIR[0] * 9000, proj.cam.pos[1] + SUN_DIR[1] * 9000, proj.cam.pos[2] + SUN_DIR[2] * 9000];
  const s = proj.project(far);
  if (s) {
    const halo = ctx.createRadialGradient(s[0], s[1], 4, s[0], s[1], h * 0.42);
    halo.addColorStop(0, 'rgba(255,244,196,0.95)');
    halo.addColorStop(0.12, 'rgba(255,238,180,0.45)');
    halo.addColorStop(1, 'rgba(255,238,180,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(s[0], s[1], h * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.sun;
    ctx.fill();
  }
  void time;
}

function addSeaAndTerrain(poly, cam) {
  // Open sea to the horizon first (deepest drawable), then the island mesh.
  const R = 16000;
  poly([[cam.pos[0] - R, -0.4, cam.pos[2] - R], [cam.pos[0] + R, -0.4, cam.pos[2] - R],
        [cam.pos[0] + R, -0.4, cam.pos[2] + R], [cam.pos[0] - R, -0.4, cam.pos[2] + R]],
       [86, 148, 174]);   // pre-fogged toward the horizon
  const STEP = 56, HALF = 34;                 // 68x68 cells, ~3.8 km across
  const ox = Math.round(cam.pos[0] / STEP) * STEP;
  const oz = Math.round(cam.pos[2] / STEP) * STEP;
  const heights = [];
  for (let j = -HALF; j <= HALF; j++) {
    heights[j + HALF] = [];
    for (let i = -HALF; i <= HALF; i++) {
      heights[j + HALF][i + HALF] = cachedHeight(ox + i * STEP, oz + j * STEP);
    }
  }
  for (let j = 0; j < HALF * 2; j++) {
    for (let i = 0; i < HALF * 2; i++) {
      const x = ox + (i - HALF) * STEP, z = oz + (j - HALF) * STEP;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const hMid = (h00 + h10 + h01 + h11) / 4;
      if (hMid < -6) continue;                 // seabed: the sea quad shows
      // The graded airfield apron replaces terrain cells over the strip,
      // whose interpolated quads would otherwise swallow the runway.
      const rw = WORLD.runway;
      if (Math.abs(x + STEP / 2 - rw.x) < 118 && Math.abs(z + STEP / 2 - rw.z) < rw.length / 2 + 46) continue;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / STEP;
      let rgb;
      if (hMid < 1.1) {
        // Shallows: turquoise shelf fading to deep blue, with sun sparkle.
        const t = clamp((1.1 - hMid) / 7, 0, 1);
        rgb = [lerp(58, 23, t), lerp(158, 94, t), lerp(176, 128, t)];
        if (hash2(i * 7 + ox / STEP, j * 7 + oz / STEP) > 0.965) rgb = shade(rgb, 1.22);
        poly([[x, 0, z], [x + STEP, 0, z], [x + STEP, 0, z + STEP], [x, 0, z + STEP]], rgb);
        continue;
      }
      rgb = terrainColour(x + STEP / 2, z + STEP / 2, hMid, slope);
      // Slope shading against the sun gives the ridges their relief.
      const shadeF = clamp(1 + ((h00 - h10) * -SUN_DIR[0] + (h00 - h01) * -SUN_DIR[2]) / STEP * 0.85, 0.55, 1.3);
      poly([[x, h00, z], [x + STEP, h10, z], [x + STEP, h11, z + STEP], [x, h01, z + STEP]],
           shade(rgb, shadeF));
    }
  }
}

function addRunway(poly, sprite, time) {
  const rw = WORLD.runway, y = rw.elevation + 1.15;
  const x0 = rw.x - rw.width / 2, x1 = rw.x + rw.width / 2;
  const z0 = rw.z - rw.length / 2, z1 = rw.z + rw.length / 2;
  // Apron and strip.
  poly([[x0 - 138, y - 0.12, z0 - 52], [x1 + 138, y - 0.12, z0 - 52], [x1 + 138, y - 0.12, z1 + 52], [x0 - 138, y - 0.12, z1 + 52]], [124, 138, 104]);
  poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], hexRgb(PALETTE.runway));
  const white = hexRgb(PALETTE.runwayEdge);
  // Edge lines and threshold piano keys at both ends.
  for (const ex of [x0 + 1.6, x1 - 3.2]) {
    poly([[ex, y + 0.06, z0 + 4], [ex + 1.6, y + 0.06, z0 + 4], [ex + 1.6, y + 0.06, z1 - 4], [ex, y + 0.06, z1 - 4]], white);
  }
  for (const endZ of [z0 + 10, z1 - 46]) {
    for (let i = 0; i < 6; i++) {
      const bx = x0 + 5 + i * 7;
      poly([[bx, y + 0.07, endZ], [bx + 3.4, y + 0.07, endZ], [bx + 3.4, y + 0.07, endZ + 36], [bx, y + 0.07, endZ + 36]], white);
    }
  }
  // Centreline dashes and touchdown aiming bars.
  for (let z = z0 + 70; z < z1 - 70; z += 52) {
    poly([[rw.x - 1.1, y + 0.07, z], [rw.x + 1.1, y + 0.07, z], [rw.x + 1.1, y + 0.07, z + 30], [rw.x - 1.1, y + 0.07, z + 30]], white);
  }
  for (const s of [-1, 1]) {
    poly([[rw.x + s * 9 - 2.4, y + 0.07, z0 + 120], [rw.x + s * 9 + 2.4, y + 0.07, z0 + 120],
          [rw.x + s * 9 + 2.4, y + 0.07, z0 + 168], [rw.x + s * 9 - 2.4, y + 0.07, z0 + 168]], white);
  }
  // Edge lights and a sequenced approach rabbit running to the threshold.
  for (let z = z0; z <= z1; z += 63) {
    for (const ex of [x0 - 3, x1 + 3]) {
      sprite([ex, y + 0.8, z], (s, scale) => glowDot(s, Math.max(1.6, scale * 0.55), '255,214,120'));
    }
  }
  for (let i = 0; i < 7; i++) {
    const lit = ((time * 2.2 - i * 0.14) % 1 + 1) % 1 < 0.16;
    sprite([rw.x, y + 1, z0 - 26 - i * 34], (s, scale) =>
      glowDot(s, Math.max(2, scale * (lit ? 1.5 : 0.6)), lit ? '255,255,240' : '190,200,210'));
  }
  // PAPI boxes beside the aiming point: two white, two red = on glidepath.
  for (let i = 0; i < 4; i++) {
    sprite([x0 - 9 - i * 4.5, y + 1.1, z0 + 140], (s, scale) =>
      glowDot(s, Math.max(2, scale * 0.9), i < 2 ? '255,255,255' : '255,70,50'));
  }
}

function glowDot(s, r, rgb) {
  // Filled by the caller's ctx via closure capture in sprite draw — see below.
  glowDot.ctx.beginPath();
  glowDot.ctx.arc(s[0], s[1], r, 0, Math.PI * 2);
  glowDot.ctx.fillStyle = `rgba(${rgb},0.95)`;
  glowDot.ctx.fill();
  glowDot.ctx.beginPath();
  glowDot.ctx.arc(s[0], s[1], r * 2.6, 0, Math.PI * 2);
  glowDot.ctx.fillStyle = `rgba(${rgb},0.18)`;
  glowDot.ctx.fill();
}

function boxFaces(poly, b) {
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2;
  const z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
  const y0 = b.y - 1, y1 = b.y + b.h;
  const wall = hexRgb(b.wall), roof = hexRgb(b.roof);
  poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shade(wall, 1.02));       // south
  poly([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], shade(wall, 0.72));       // north
  poly([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], shade(wall, 0.86));       // east
  poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], shade(wall, 0.62));       // west
  if (b.hangar || b.tower) {
    poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(roof, 1.05));
  } else {
    const ridge = y1 + Math.min(7, b.d * 0.32);
    poly([[x0 - 1, y1, z1 + 1], [x1 + 1, y1, z1 + 1], [x1 + 1, ridge, b.z], [x0 - 1, ridge, b.z]], shade(roof, 1.08));
    poly([[x1 + 1, y1, z0 - 1], [x0 - 1, y1, z0 - 1], [x0 - 1, ridge, b.z], [x1 + 1, ridge, b.z]], shade(roof, 0.78));
  }
  return { x0, x1, z0, z1, y0, y1 };
}

function addTown(poly, sprite, cam) {
  for (const b of BUILDINGS) {
    const dist = Math.hypot(b.x - cam.pos[0], b.z - cam.pos[2]);
    if (dist > 2600) continue;
    const f = boxFaces(poly, b);
    if (dist < 850 && !b.hangar) {
      // Lit windows on the south face, as a grid of warm dots.
      const cols = Math.max(2, Math.round(b.w / 7));
      const rows = Math.max(1, Math.round(b.h / 8));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (hash2((b.x | 0) + c * 13, (b.z | 0) + r * 29) < 0.42) continue;
          const wx = lerp(f.x0 + 3, f.x1 - 3, cols === 1 ? 0.5 : c / (cols - 1));
          const wy = lerp(f.y0 + 4, f.y1 - 3, rows === 1 ? 0.5 : r / (rows - 1));
          sprite([wx, wy, f.z1 + 0.3], (s, scale) => {
            const ctx = glowDot.ctx;
            const sz = Math.max(1.4, scale * 1.5);
            ctx.fillStyle = 'rgba(255,214,140,0.92)';
            ctx.fillRect(s[0] - sz / 2, s[1] - sz / 2, sz, sz * 1.25);
          });
        }
      }
    }
    if (b.tower) {
      sprite([b.x, f.y1 + 3, b.z], (s, scale) => glowDot(s, Math.max(2, scale * 0.8), '120,230,255'));
    }
  }
}

function addForest(sprite, cam) {
  for (const t of TREES) {
    const dist = Math.hypot(t.x - cam.pos[0], t.z - cam.pos[2]);
    if (dist > 1900) continue;
    sprite([t.x, t.y, t.z], (s, scale) => {
      const ctx = glowDot.ctx;
      const hgt = 15 * t.s * scale, wid = 4.6 * t.s * scale;
      if (hgt < 2.2) return;
      const tone = 0.8 + t.tone * 0.45;
      ctx.fillStyle = `rgba(${(38 * tone) | 0},${(96 * tone) | 0},${(52 * tone) | 0},0.96)`;
      ctx.beginPath();   // two stacked pine tiers
      ctx.moveTo(s[0], s[1] - hgt);
      ctx.lineTo(s[0] + wid * 0.62, s[1] - hgt * 0.42);
      ctx.lineTo(s[0] + wid * 0.34, s[1] - hgt * 0.42);
      ctx.lineTo(s[0] + wid, s[1] - hgt * 0.08);
      ctx.lineTo(s[0] - wid, s[1] - hgt * 0.08);
      ctx.lineTo(s[0] - wid * 0.34, s[1] - hgt * 0.42);
      ctx.lineTo(s[0] - wid * 0.62, s[1] - hgt * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(92,64,42,0.95)';
      ctx.fillRect(s[0] - wid * 0.09, s[1] - hgt * 0.1, wid * 0.18, hgt * 0.12);
    });
  }
}

function addBoats(poly, cam, time) {
  for (const boat of BOATS) {
    if (Math.hypot(boat.x - cam.pos[0], boat.z - cam.pos[2]) > 2400) continue;
    const fx = Math.sin(boat.heading), fz = -Math.cos(boat.heading);
    const rx = Math.cos(boat.heading), rz = Math.sin(boat.heading);
    const L = 13 * boat.s, W = 3.6 * boat.s;
    const bob = Math.sin(time * 1.3 + boat.x * 0.05) * 0.25;
    const pt = (a, b, y) => [boat.x + fx * a + rx * b, y + bob, boat.z + fz * a + rz * b];
    const hull = boat.tone > 0.5 ? [240, 244, 246] : [196, 84, 60];
    poly([pt(L / 2, 0, 1.6), pt(-L / 2, W / 2, 1.6), pt(-L / 2, -W / 2, 1.6)], hull);
    poly([pt(L / 2, 0, 0.2), pt(-L / 2, W / 2, 0.2), pt(-L / 2, W / 2, 1.6), pt(L / 2, 0, 1.6)], shade(hull, 0.8));
    poly([pt(L / 2, 0, 0.2), pt(L / 2, 0, 1.6), pt(-L / 2, -W / 2, 1.6), pt(-L / 2, -W / 2, 0.2)], shade(hull, 0.65));
    if (boat.tone > 0.35) {   // sail
      poly([pt(1, 0, 2), pt(1, 0, 13 * boat.s), pt(-L / 2 + 1, 0, 2.4)], [250, 250, 246]);
    }
    // Wake
    poly([pt(-L / 2, W / 2, 0.12), pt(-L * 1.9, W * 1.5, 0.12), pt(-L * 1.9, -W * 1.5, 0.12), pt(-L / 2, -W / 2, 0.12)],
         [235, 248, 250], 0.35);
  }
}

function addLighthouse(poly, sprite, time) {
  const lh = LIGHTHOUSE;
  const seg = 10, r0 = 7, r1 = 4.6;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    for (let band = 0; band < 4; band++) {
      const yb = lh.y + (lh.h * band) / 4, yt = lh.y + (lh.h * (band + 1)) / 4;
      const rb = lerp(r0, r1, band / 4), rt = lerp(r0, r1, (band + 1) / 4);
      const rgb = band % 2 ? [226, 72, 52] : [246, 246, 242];
      poly([
        [lh.x + Math.cos(a0) * rb, yb, lh.z + Math.sin(a0) * rb],
        [lh.x + Math.cos(a1) * rb, yb, lh.z + Math.sin(a1) * rb],
        [lh.x + Math.cos(a1) * rt, yt, lh.z + Math.sin(a1) * rt],
        [lh.x + Math.cos(a0) * rt, yt, lh.z + Math.sin(a0) * rt],
      ], shade(rgb, 0.75 + 0.35 * Math.max(0, Math.cos(a0 + 0.6))));
    }
  }
  const lampY = lh.y + lh.h + 3;
  poly([[lh.x - 5, lh.y + lh.h, lh.z - 5], [lh.x + 5, lh.y + lh.h, lh.z - 5],
        [lh.x + 5, lh.y + lh.h, lh.z + 5], [lh.x - 5, lh.y + lh.h, lh.z + 5]], [40, 48, 56]);
  const sweep = 0.55 + 0.45 * Math.sin(time * 1.1);
  sprite([lh.x, lampY, lh.z], (s, scale) =>
    glowDot(s, Math.max(2.4, scale * 2.2 * sweep), '255,240,180'));
}

function addClouds(sprite, time) {
  for (const cloud of CLOUDS) {
    const drift = ((time * 4.5 + cloud.seed * 40) % 6400) - 3200;
    const x = cloud.x + drift * 0.24;
    sprite([x, cloud.y, cloud.z], (s, scale, dist) => {
      const ctx = glowDot.ctx;
      const wdt = cloud.s * scale;
      if (wdt < 14) return;
      const alpha = clamp(1.25 - dist / 4200, 0.25, 0.92);
      for (let i = 0; i < cloud.puffs; i++) {
        const t = cloud.puffs === 1 ? 0.5 : i / (cloud.puffs - 1);
        const px = s[0] + (t - 0.5) * wdt * 1.5;
        const py = s[1] + Math.sin(t * Math.PI) * -wdt * 0.16 + hash2(i, cloud.seed | 0) * wdt * 0.08;
        const pr = wdt * (0.34 + 0.3 * Math.sin(t * Math.PI));
        const g = ctx.createRadialGradient(px, py - pr * 0.25, pr * 0.1, px, py, pr);
        g.addColorStop(0, `rgba(255,255,255,${alpha})`);
        g.addColorStop(0.72, `rgba(244,249,252,${alpha * 0.75})`);
        g.addColorStop(1, 'rgba(230,240,248,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(px, py, pr * 1.25, pr * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
}

function addPlaneShadow(sprite, plane) {
  const gy = Math.max(terrainHeight(plane.x, plane.z), 0);
  const agl = plane.y - gy;
  if (agl > 260) return;
  sprite([plane.x + agl * 0.32, gy + 0.4, plane.z + agl * 0.18], (s, scale) => {
    const ctx = glowDot.ctx;
    const r = 6.4 * scale * (1 + agl / 160);
    ctx.beginPath();
    ctx.ellipse(s[0], s[1], r, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(18,34,28,${clamp(0.42 - agl / 700, 0.05, 0.42)})`;
    ctx.fill();
  });
}

// Courier rings: a glowing torus of light with a translucent disc, a beacon
// column to the ground, and chevrons on the next ring so the route reads at
// a glance. Drawn as camera-facing strokes sorted with the polygons.
function addRings(ctx, drawables, proj, sortie, time, w, h) {
  sortie.rings.forEach((ring, i) => {
    const isNext = i === sortie.nextRing;
    if (ring.done && !isNext) return;
    const centre = [ring.x, ring.alt, ring.z];
    const c = proj.toCam(centre);
    if (c[2] < 4) return;
    const s = proj.toScreen(c);
    const rPx = (ring.radius / c[2]) * proj.focal;
    if (rPx < 3 || s[0] < -rPx - 60 || s[0] > w + rPx + 60 || s[1] < -rPx - 60 || s[1] > h + rPx + 60) return;
    const groundY = Math.max(terrainHeight(ring.x, ring.z), 0);
    const beamBase = proj.project([ring.x, groundY, ring.z]);
    const pulse = isNext ? 0.82 + 0.18 * Math.sin(time * 4.2) : 0.55;
    const rgb = isNext ? '255,176,46' : '55,214,196';
    drawables.push({
      depth: c[2] + 1,
      draw() {
        if (beamBase) {   // beacon column
          const grad = ctx.createLinearGradient(0, s[1], 0, beamBase[1]);
          grad.addColorStop(0, `rgba(${rgb},${0.20 * pulse})`);
          grad.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = grad;
          const bw = Math.max(2, rPx * 0.16);
          ctx.fillRect(s[0] - bw / 2, s[1], bw, beamBase[1] - s[1]);
        }
        ctx.beginPath();  // translucent disc
        ctx.arc(s[0], s[1], rPx, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb},${isNext ? 0.10 : 0.05})`;
        ctx.fill();
        for (const [widthK, alpha] of [[0.30, 0.20], [0.16, 0.5], [0.075, 0.98]]) {
          ctx.beginPath();
          ctx.arc(s[0], s[1], rPx, 0, Math.PI * 2);
          ctx.lineWidth = Math.max(1.4, rPx * widthK);
          ctx.strokeStyle = `rgba(${rgb},${alpha * pulse + 0.25})`;
          ctx.stroke();
        }
        // Segment ticks around the rim, rotating slowly on the next ring.
        const ticks = 12;
        ctx.fillStyle = `rgba(255,255,255,${isNext ? 0.95 : 0.5})`;
        for (let t = 0; t < ticks; t++) {
          const a = (t / ticks) * Math.PI * 2 + (isNext ? time * 0.55 : 0);
          const tx = s[0] + Math.cos(a) * rPx, ty = s[1] + Math.sin(a) * rPx;
          const tr = Math.max(1.6, rPx * 0.045);
          ctx.beginPath(); ctx.arc(tx, ty, tr, 0, Math.PI * 2); ctx.fill();
        }
        if (isNext && rPx > 26) {   // chevrons pointing through the gate
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.lineWidth = Math.max(2, rPx * 0.05);
          for (const off of [-0.34, 0, 0.34]) {
            const cy = s[1] + off * rPx + Math.sin(time * 4.2) * rPx * 0.03;
            ctx.beginPath();
            ctx.moveTo(s[0] - rPx * 0.30, cy - rPx * 0.13);
            ctx.lineTo(s[0], cy + rPx * 0.10);
            ctx.lineTo(s[0] + rPx * 0.30, cy - rPx * 0.13);
            ctx.stroke();
          }
        }
      },
    });
  });
}

// The Kestrel K-2: lofted fuselage, glass canopy, striped wing with orange
// tips, tail feathers, spinning prop disc, gear and nav lights. Local axes:
// x right, y up, z forward. In cockpit mode only nose, prop and wingtips
// are in front of the pilot's eyes, which is exactly what should show.
function addAircraft(poly, sprite, plane, time, cockpit = false) {
  const b = basisFrom(plane.heading, plane.pitch, plane.roll);
  const P = (lx, ly, lz) => [
    plane.x + b.right[0] * lx + b.up[0] * ly + b.fwd[0] * lz,
    plane.y + b.right[1] * lx + b.up[1] * ly + b.fwd[1] * lz,
    plane.z + b.right[2] * lx + b.up[2] * ly + b.fwd[2] * lz,
  ];
  const body = hexRgb(PALETTE.planeBody);
  const stripe = hexRgb(PALETTE.planeStripe);
  const accent = hexRgb(PALETTE.planeAccent);
  const lit = (rgb, n) => shade(rgb, clamp(0.58 + 0.62 * Math.max(0, dot(norm(n), SUN_DIR)), 0.45, 1.22));
  const face = (pts, rgb) => {
    const n = cross(
      [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]],
      [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]]);
    poly(pts.map((p) => P(...p)), lit(rgb, n));
  };

  // Fuselage loft: octagonal sections from spinner to tail cone.
  const stations = [
    [4.9, 0.16, 0.05], [4.1, 0.58, 0.02], [2.9, 0.76, 0.06], [1.4, 0.84, 0.1],
    [-0.4, 0.82, 0.12], [-2.2, 0.64, 0.2], [-3.9, 0.4, 0.34], [-5.1, 0.17, 0.48],
  ];
  const SIDES = 8;
  const ringPt = (st, k) => {
    const a = (k / SIDES) * Math.PI * 2 + Math.PI / SIDES;
    return [Math.cos(a) * st[1], st[2] + Math.sin(a) * st[1] * 0.92, st[0]];
  };
  for (let sIdx = 0; sIdx < stations.length - 1; sIdx++) {
    for (let k = 0; k < SIDES; k++) {
      const a = ringPt(stations[sIdx], k), bb = ringPt(stations[sIdx], k + 1);
      const c = ringPt(stations[sIdx + 1], k + 1), d = ringPt(stations[sIdx + 1], k);
      // Orange cheatline along the flanks, navy belly.
      const midY = (a[1] + c[1]) / 2;
      const rgb = Math.abs(a[0]) > 0.4 && midY > -0.12 && midY < 0.3 ? stripe
        : midY < -0.42 ? accent : body;
      face([a, bb, c, d], rgb);
    }
  }
  // Canopy: tinted glasshouse with a pale frame spine.
  const glass = hexRgb(PALETTE.canopy);
  face([[-0.52, 0.52, 2.5], [0.52, 0.52, 2.5], [0.4, 1.06, 1.55], [-0.4, 1.06, 1.55]], shade(glass, 1.12));
  face([[-0.4, 1.06, 1.55], [0.4, 1.06, 1.55], [0.34, 0.98, 0.1], [-0.34, 0.98, 0.1]], glass);
  face([[0.52, 0.52, 2.5], [0.62, 0.5, 0.9], [0.34, 0.98, 0.1], [0.4, 1.06, 1.55]], shade(glass, 0.82));
  face([[-0.62, 0.5, 0.9], [-0.52, 0.52, 2.5], [-0.4, 1.06, 1.55], [-0.34, 0.98, 0.1]], shade(glass, 0.7));
  face([[-0.07, 1.1, 1.6], [0.07, 1.1, 1.6], [0.06, 1.02, 0.05], [-0.06, 1.02, 0.05]], accent);

  // Main wing with dihedral, orange tips and a navy leading edge.
  for (const sgn of [-1, 1]) {
    const root = [sgn * 0.5, 0.42, 1.35], tip = [sgn * 5.9, 0.86, 1.05];
    const rootB = [sgn * 0.5, 0.42, -0.55], tipB = [sgn * 5.9, 0.86, -0.5];
    face([root, tip, tipB, rootB], body);                                    // top
    face([rootB, tipB, [tipB[0], tipB[1] - 0.15, tipB[2]], [rootB[0], rootB[1] - 0.15, rootB[2]]], accent);
    face([[sgn * 4.7, 0.76, 1.12], tip, tipB, [sgn * 4.7, 0.76, -0.52]], stripe); // tip cap
    face([root, [root[0], root[1] - 0.15, root[2]], [tip[0], tip[1] - 0.15, tip[2]], tip], accent); // underside
  }
  // Tailplane and fin with the courier flash.
  for (const sgn of [-1, 1]) {
    face([[sgn * 0.18, 0.52, -4.15], [sgn * 2.15, 0.66, -4.35], [sgn * 2.15, 0.66, -5.15], [sgn * 0.18, 0.52, -5.2]], body);
    face([[sgn * 1.55, 0.62, -4.3], [sgn * 2.15, 0.66, -4.35], [sgn * 2.15, 0.66, -5.15], [sgn * 1.55, 0.62, -5.18]], stripe);
  }
  face([[0.07, 0.55, -3.7], [0.07, 2.05, -4.65], [0.07, 2.0, -5.25], [0.07, 0.55, -5.25]], accent);
  face([[-0.07, 0.55, -5.25], [-0.07, 2.0, -5.25], [-0.07, 2.05, -4.65], [-0.07, 0.55, -3.7]], shade(accent, 0.8));
  face([[0.08, 1.45, -4.35], [0.08, 2.05, -4.65], [0.08, 2.0, -5.25], [0.08, 1.4, -5.25]], stripe);
  face([[-0.08, 1.4, -5.25], [-0.08, 2.0, -5.25], [-0.08, 2.05, -4.65], [-0.08, 1.45, -4.35]], shade(stripe, 0.85));

  // Propeller: translucent disc, two blurred blades, spinner cone.
  const propZ = 5.05;
  if (!cockpit) sprite(P(0, 0.05, propZ), (s, scale) => {
    const ctx = glowDot.ctx;
    const r = 1.72 * scale;
    ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,46,54,0.09)'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,244,248,0.35)'; ctx.lineWidth = Math.max(1, scale * 0.05); ctx.stroke();
    ctx.save();
    ctx.translate(s[0], s[1]);
    ctx.rotate(plane.propAngle);
    ctx.fillStyle = 'rgba(30,36,44,0.55)';
    for (const dir of [0, Math.PI]) {
      ctx.save(); ctx.rotate(dir);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.52, r * 0.085, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(228,87,46,0.8)';
      ctx.fillRect(-r * 0.085, -r * 1.0, r * 0.17, r * 0.16);
      ctx.restore();
    }
    ctx.restore();
  });
  face([[0.3, 0.05, 4.85], [-0.3, 0.05, 4.85], [0, 0.05, 5.55]], stripe);
  face([[0, 0.36, 4.85], [0, -0.26, 4.85], [0, 0.05, 5.55]], shade(stripe, 0.85));

  // Fixed gear with wheel spats, when down.
  if (plane.gear) {
    for (const sgn of [-1, 1]) {
      face([[sgn * 0.85, -0.5, 1.15], [sgn * 1.05, -0.5, 1.15], [sgn * 1.18, -1.5, 1.3], [sgn * 0.98, -1.5, 1.3]], accent);
      sprite(P(sgn * 1.1, -1.62, 1.3), (s, scale) => {
        const ctx = glowDot.ctx;
        ctx.beginPath();
        ctx.ellipse(s[0], s[1], 0.34 * scale, 0.46 * scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#22282f'; ctx.fill();
        ctx.beginPath();
        ctx.ellipse(s[0], s[1], 0.15 * scale, 0.2 * scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#cfd6dc'; ctx.fill();
      });
    }
    sprite(P(0, -0.75, -4.7), (s, scale) => {
      const ctx = glowDot.ctx;
      ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(1.5, 0.24 * scale), 0, Math.PI * 2);
      ctx.fillStyle = '#22282f'; ctx.fill();
    });
  }
  // Nav lights and flashing beacon.
  sprite(P(-5.95, 0.88, 0.3), (s, scale) => glowDot(s, Math.max(1.8, scale * 0.16), '255,60,50'));
  sprite(P(5.95, 0.88, 0.3), (s, scale) => glowDot(s, Math.max(1.8, scale * 0.16), '70,255,120'));
  if ((time * 1.4) % 1 < 0.12) {
    sprite(P(0, 2.12, -4.9), (s, scale) => glowDot(s, Math.max(2, scale * 0.2), '255,80,60'));
  }
  void cockpit;
}
