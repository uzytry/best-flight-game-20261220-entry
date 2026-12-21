// Flight instruments and screens: compass ribbon, airspeed and altitude
// tapes, artificial horizon, engine/fuel/hull gauges, a moving-map inset,
// mission card, warnings, and the briefing / debrief panels. Everything is
// drawn lit, like glass avionics, so altitude, speed and heading read at a
// glance in any screenshot.

import { WORLD, PALETTE, PLANE } from './config.js';
import { clamp, headingDeg, deg } from './random.js';
import { terrainHeight } from './world.js';

const KT = 1.944, FT = 3.281;
const FONT = '"Segoe UI", system-ui, sans-serif';

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = `rgba(13,24,34,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = '#bfe6f5', align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, sortie, mode, w, h, objectiveInfo) {
  const p = sortie.plane;
  if (mode === 'cockpit') drawCockpitFrame(ctx, w, h);
  drawCompass(ctx, p, w);
  drawTape(ctx, 26, h * 0.30, h * 0.40, p.speed * KT, 20, 'KT', PALETTE.hudGreen,
    (PLANE.stallSpeed * KT), 190);
  drawTape(ctx, w - 96, h * 0.30, h * 0.40, p.y * FT, 200, 'FT', PALETTE.hudGreen, null, null);
  drawReticle(ctx, p, w, h);
  drawMissionCard(ctx, sortie, objectiveInfo);
  drawScoreCard(ctx, sortie, w);
  drawMinimap(ctx, sortie, w, h);
  drawInstrumentStrip(ctx, sortie, mode, w, h);
  drawWarnings(ctx, sortie, w, h);
  if (sortie.message && sortie.time < sortie.messageUntil && sortie.phase === 'flying') {
    const tw = ctx.measureText(sortie.message).width;
    panel(ctx, w / 2 - Math.max(210, tw / 2 + 90), 112, Math.max(420, tw + 180), 40, 0.55);
    label(ctx, sortie.message, w / 2, 133, 19, '#ffffff', 'center', 700);
  }
}

function drawCompass(ctx, p, w) {
  const cw = Math.min(520, w * 0.44), x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 42, 0.55);
  const hdg = headingDeg(p.heading);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 6, y + 3, cw - 12, 36); ctx.clip();
  const pxPerDeg = cw / 110;
  for (let d = -70; d <= 70; d += 5) {
    const heading = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const sx = w / 2 + (heading - hdg + (heading - hdg > 180 ? -360 : heading - hdg < -180 ? 360 : 0)) * pxPerDeg;
    if (sx < x + 8 || sx > x + cw - 8) continue;
    const major = heading % 30 === 0;
    ctx.strokeStyle = major ? '#ffffff' : 'rgba(190,230,245,0.7)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, y + (major ? 22 : 28));
    ctx.lineTo(sx, y + 38);
    ctx.stroke();
    if (major) {
      const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[heading] || String(heading / 10).padStart(2, '0');
      label(ctx, name, sx, y + 13, 14, heading === 0 ? PALETTE.hudAmber : '#ffffff', 'center', 800);
    }
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 42); ctx.lineTo(w / 2 + 8, y + 42); ctx.lineTo(w / 2, y + 52);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 42, y + 54, 84, 30, 0.6);
  label(ctx, `${String(Math.round(hdg) % 360).padStart(3, '0')}°`, w / 2, y + 70, 19, '#ffffff', 'center', 800);
}

function drawTape(ctx, x, y, height, value, step, unit, colour, redBelow, amberAbove) {
  const wdt = 70;
  panel(ctx, x, y, wdt, height, 0.5);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 3, y + 3, wdt - 6, height - 6); ctx.clip();
  const pxPerUnit = height / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const sy = y + height / 2 - (v - value) * pxPerUnit;
    if (sy < y + 8 || sy > y + height - 8) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + wdt - 16, sy); ctx.lineTo(x + wdt - 5, sy); ctx.stroke();
    label(ctx, String(v), x + wdt - 21, sy, 14, '#ffffff', 'right', 700);
  }
  if (redBelow !== null && redBelow !== undefined) {
    const ry = y + height / 2 - (redBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,80,60,0.75)';
    ctx.fillRect(x + wdt - 7, Math.max(y + 4, ry), 4, Math.min(height - 8, y + height - ry));
  }
  if (amberAbove) {
    const ay = y + height / 2 - (amberAbove - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,200,87,0.8)';
    ctx.fillRect(x + wdt - 7, y + 4, 4, Math.max(0, ay - y));
  }
  ctx.restore();
  // Digital readout box in the middle.
  panel(ctx, x - 10, y + height / 2 - 21, wdt + 20, 42, 0.78);
  label(ctx, String(Math.round(value)), x + wdt / 2 - 12, y + height / 2, 23, colour, 'center', 800);
  label(ctx, unit, x + wdt + 4, y + height / 2 + 1, 11, '#bfe6f5', 'right', 700);
}

function drawReticle(ctx, p, w, h) {
  const cx = w / 2, cy = h * 0.46;
  ctx.strokeStyle = PALETTE.hudGreen;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 18, cy);
  ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 18);
  ctx.stroke();
  // Bank pointer arc.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 56, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
  const ba = -Math.PI / 2 + p.roll;
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ba) * 62, cy + Math.sin(ba) * 62);
  ctx.lineTo(cx + Math.cos(ba + 0.09) * 50, cy + Math.sin(ba + 0.09) * 50);
  ctx.lineTo(cx + Math.cos(ba - 0.09) * 50, cy + Math.sin(ba - 0.09) * 50);
  ctx.closePath(); ctx.fill();
  // Vertical speed readout beside the altitude tape.
  const vs = Math.round(p.vy * 196.85 / 10) * 10;
  label(ctx, `${vs >= 0 ? '▲' : '▼'} ${Math.abs(vs)} fpm`, w - 132, h * 0.30 - 16, 13,
    Math.abs(vs) > 1200 ? PALETTE.hudAmber : '#dff4ff', 'right', 700);
}

function drawMissionCard(ctx, sortie, objectiveInfo) {
  panel(ctx, 18, 14, 268, 104, 0.58);
  label(ctx, sortie.missionId === 'free' ? 'FREE FLIGHT' : '✈ ISLAND COURIER RUN', 32, 36, 15, PALETTE.hudAmber, 'left', 800);
  const total = sortie.rings.length;
  if (sortie.missionId === 'free') {
    label(ctx, 'Explore Aurora Isle', 32, 62, 16, '#ffffff', 'left', 700);
    label(ctx, 'Land on runway 36 when ready', 32, 86, 13, '#bfe6f5');
  } else if (sortie.nextRing < total) {
    label(ctx, `Ring ${sortie.nextRing + 1} of ${total}: ${objectiveInfo.label}`, 32, 62, 16, '#ffffff', 'left', 700);
    label(ctx, `${(objectiveInfo.distance / 1000).toFixed(1)} km · steer ${objectiveInfo.bearing >= 0 ? 'right' : 'left'} ${Math.abs(Math.round(deg(objectiveInfo.bearing)))}°`, 32, 86, 13, '#bfe6f5');
  } else {
    label(ctx, 'Route complete — land RWY 36', 32, 62, 16, PALETTE.hudGreen, 'left', 700);
    label(ctx, `${(objectiveInfo.distance / 1000).toFixed(1)} km to final approach`, 32, 86, 13, '#bfe6f5');
  }
  // Ring pips.
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(40 + i * 26, 106, 8, 0, Math.PI * 2);
    ctx.fillStyle = sortie.rings[i].done ? PALETTE.ringDone
      : i === sortie.nextRing ? PALETTE.ringNext : 'rgba(160,200,220,0.35)';
    ctx.fill();
    label(ctx, String(i + 1), 40 + i * 26, 107, 10, '#10222e', 'center', 800);
  }
  // Guidance arrow toward the objective, relative to the nose.
  if (sortie.phase === 'flying' && !sortie.plane.onGround) {
    const ax = 258, ay = 62;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(objectiveInfo.bearing);
    ctx.fillStyle = PALETTE.ringNext;
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(9, 9); ctx.lineTo(0, 3); ctx.lineTo(-9, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawScoreCard(ctx, sortie, w) {
  panel(ctx, w - 216, 14, 198, 76, 0.58);
  label(ctx, 'SCORE', w - 200, 34, 12, '#bfe6f5', 'left', 700);
  label(ctx, sortie.score.toLocaleString('en-US'), w - 34, 36, 25, '#ffffff', 'right', 800);
  const mm = String(Math.floor(sortie.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(sortie.time % 60)).padStart(2, '0');
  label(ctx, `⏱ ${mm}:${ss}`, w - 200, 68, 15, '#dff4ff', 'left', 700);
  label(ctx, `wind ${Math.round(sortie.wind.speed * KT)} kt`, w - 34, 68, 13, '#bfe6f5', 'right');
}

function drawMinimap(ctx, sortie, w, h) {
  const size = 168, x = w - size - 18, y = h - size - 118;
  panel(ctx, x, y, size, size, 0.6);
  const cx = x + size / 2, cy = y + size / 2, scale = (size / 2 - 8) / 2750;
  const mx = (wx) => cx + wx * scale;
  const my = (wz) => cy + wz * scale;
  // Island blob and sea.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, size - 8, size - 8, 8); ctx.clip();
  ctx.fillStyle = '#1d6f8e'; ctx.fillRect(x, y, size, size);
  ctx.beginPath();
  for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.12) {
    let r = 2400;
    while (r > 200 && terrainHeight(Math.cos(a) * r, Math.sin(a) * r) < 2) r -= 90;
    const px = mx(Math.cos(a) * r), py = my(Math.sin(a) * r);
    if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#5da653'; ctx.fill();
  ctx.strokeStyle = '#e8d29a'; ctx.lineWidth = 2; ctx.stroke();
  // Town, harbour, runway.
  ctx.fillStyle = '#f3e5cf';
  ctx.fillRect(mx(WORLD.town.x) - 7, my(WORLD.town.z) - 6, 14, 12);
  const rw = WORLD.runway;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(mx(rw.x), my(rw.z - rw.length / 2));
  ctx.lineTo(mx(rw.x), my(rw.z + rw.length / 2));
  ctx.stroke();
  label(ctx, '36', mx(rw.x) - 12, my(rw.z - rw.length / 2), 10, '#ffffff', 'center', 800);
  // Rings.
  sortie.rings.forEach((ring, i) => {
    ctx.beginPath();
    ctx.arc(mx(ring.x), my(ring.z), i === sortie.nextRing ? 6 : 4.2, 0, Math.PI * 2);
    ctx.fillStyle = ring.done ? PALETTE.ringDone : i === sortie.nextRing ? PALETTE.ringNext : PALETTE.ringLater;
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,25,35,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
  });
  // The Kestrel.
  const p = sortie.plane;
  ctx.save();
  ctx.translate(mx(p.x), my(p.z));
  ctx.rotate(p.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#10222e'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N ↑', x + 16, y + 15, 12, '#ffffff', 'left', 800);
  label(ctx, 'AURORA ISLE', x + size - 12, y + 15, 10, '#bfe6f5', 'right', 700);
}

// Bottom instrument strip: attitude ball, throttle, fuel, hull, gear/flap
// lamps — the "instruments lit" the brief asks for, in every camera.
function drawInstrumentStrip(ctx, sortie, mode, w, h) {
  const p = sortie.plane;
  const stripH = mode === 'cockpit' ? 148 : 96;
  const y = h - stripH;
  const grad = ctx.createLinearGradient(0, y, 0, h);
  grad.addColorStop(0, 'rgba(28,39,51,0.88)');
  grad.addColorStop(1, 'rgba(14,21,29,0.96)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, w, stripH);
  ctx.fillStyle = 'rgba(140,220,255,0.4)';
  ctx.fillRect(0, y, w, 2);

  const cy = y + stripH / 2;
  drawAttitudeBall(ctx, w / 2 - 292, cy, stripH * 0.40, p);
  drawRoundGauge(ctx, w / 2 - 188, cy, stripH * 0.37, p.throttle, 'THR', `${Math.round(p.throttle * 100)}%`, PALETTE.hudAmber);
  drawRoundGauge(ctx, w / 2 - 96, cy, stripH * 0.37, p.fuel / 100, 'FUEL', `${Math.round(p.fuel)}%`,
    p.fuel < 18 ? PALETTE.hudRed : PALETTE.hudGreen);
  drawRoundGauge(ctx, w / 2 + 96, cy, stripH * 0.37, p.hull / 100, 'HULL', `${Math.round(p.hull)}%`,
    p.hull < 45 ? PALETTE.hudRed : '#8fd8ff');
  drawRoundGauge(ctx, w / 2 + 188, cy, stripH * 0.37, clamp(p.speed / 110, 0, 1), 'IAS',
    `${Math.round(p.speed * KT)}`, PALETTE.hudGreen);

  // Gear and flap indicator lamps.
  const lamp = (lx, ly, text, on, colour) => {
    ctx.beginPath(); ctx.roundRect(lx, ly, 74, 30, 6);
    ctx.fillStyle = on ? colour : 'rgba(70,84,96,0.55)'; ctx.fill();
    label(ctx, text, lx + 37, ly + 16, 14, on ? '#10222e' : '#9fb4c0', 'center', 800);
  };
  lamp(w / 2 + 268, cy - 34, p.gear ? 'GEAR ▼' : 'GEAR ▲', p.gear, '#7dff9a');
  lamp(w / 2 + 268, cy + 4, 'FLAPS', p.flaps, '#ffc857');

  label(ctx, 'KESTREL K-2 · AURORA AIR COURIER', 22, cy - 16, 14, '#dff4ff', 'left', 800);
  label(ctx, 'Shift/Ctrl throttle · ←→ bank · ↑↓ pitch', 22, cy + 12, 12.5, '#9fc6d8');
  label(ctx, 'G gear · F flaps · Space brake · Q/E rudder', 22, cy + 32, 12.5, '#9fc6d8');
  label(ctx, mode === 'cockpit' ? 'COCKPIT CAM' : mode === 'chaseFar' ? 'CHASE CAM · FAR' : 'CHASE CAM',
    w - 22, cy + 26, 12, '#9fc6d8', 'right', 700);
}

function drawAttitudeBall(ctx, cx, cy, r, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll);
  const pitchPx = clamp(p.pitch, -0.7, 0.7) * r * 1.5;
  ctx.fillStyle = '#3d8bc2'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.4;
  for (const off of [-0.5, -0.25, 0.25, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, pitchPx + off * r);
    ctx.lineTo(r * 0.34, pitchPx + off * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(200,235,250,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = PALETTE.hudAmber; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
}

function drawRoundGauge(ctx, cx, cy, r, frac, name, value, colour) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,16,24,0.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(200,235,250,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  ctx.strokeStyle = 'rgba(160,190,205,0.4)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r - 7, a0, a1); ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.beginPath(); ctx.arc(cx, cy, r - 7, a0, a0 + (a1 - a0) * clamp(frac, 0, 1)); ctx.stroke();
  for (let i = 0; i <= 4; i++) {
    const a = a0 + (a1 - a0) * (i / 4);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13));
    ctx.lineTo(cx + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17));
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * clamp(frac, 0, 1);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16));
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  label(ctx, value, cx, cy + r * 0.52, Math.max(11, r * 0.32), '#ffffff', 'center', 800);
  label(ctx, name, cx, cy - r - 9, Math.max(9, r * 0.27), '#9fc6d8', 'center', 800);
}

function drawWarnings(ctx, sortie, w, h) {
  const p = sortie.plane;
  if (sortie.phase !== 'flying') return;
  const warnings = [];
  if (p.stalled) warnings.push(['⚠ STALL — nose down, add power', PALETTE.hudRed]);
  const agl = p.y - Math.max(terrainHeight(p.x, p.z), 0);
  if (!p.onGround && agl < 55 && p.vy < -6) warnings.push(['⚠ TERRAIN — pull up', PALETTE.hudRed]);
  else if (!p.onGround && agl < 34 && p.speed > 40 && !p.gear) warnings.push(['⚠ GEAR UP — press G', PALETTE.hudAmber]);
  if (p.fuel < 16 && p.fuel > 0) warnings.push(['LOW FUEL', PALETTE.hudAmber]);
  if (p.onGround && p.speed > 24 && p.speed < 40) warnings.push(['Rotate at 58 kt — pull ↑', PALETTE.hudGreen]);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    const blink = Math.floor(sortie.time * 2.4) % 2 === 0;
    panel(ctx, w / 2 - 190, h * 0.60 + i * 44, 380, 38, 0.66);
    label(ctx, text, w / 2, h * 0.60 + 20 + i * 44, 17, blink ? colour : '#ffffff', 'center', 800);
  });
}

function drawCockpitFrame(ctx, w, h) {
  // Windshield pillars and glareshield over the rendered nose.
  ctx.fillStyle = 'rgba(16,24,32,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.10, 0); ctx.lineTo(w * 0.045, h * 0.80); ctx.lineTo(0, h * 0.86);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.90, 0); ctx.lineTo(w * 0.955, h * 0.80); ctx.lineTo(w, h * 0.86);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.035);
  ctx.beginPath();
  ctx.moveTo(w * 0.485, h * 0.035); ctx.lineTo(w * 0.515, h * 0.035);
  ctx.lineTo(w * 0.522, h * 0.30); ctx.lineTo(w * 0.478, h * 0.30);
  ctx.closePath(); ctx.fill();
}

// Title / briefing overlay: the island and Kestrel render live behind it,
// so the first frame already looks like a flight game, not a menu.
export function drawBriefing(ctx, sortie, w, h, best) {
  ctx.fillStyle = 'rgba(8,20,32,0.34)';
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(760, w * 0.82), bh = 430;
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2 - 30;
  panel(ctx, x, y, bw, bh, 0.82);
  label(ctx, '✈  AURORA ISLES', w / 2, y + 52, 44, '#ffffff', 'center', 900);
  label(ctx, 'A I R   C O U R I E R', w / 2, y + 96, 24, PALETTE.ringNext, 'center', 800);
  label(ctx, 'Dawn parcels for the island: take off from runway 36, thread the 8 glowing',
    w / 2, y + 140, 17, '#dff4ff', 'center');
  label(ctx, 'courier rings over ridge, summit, lighthouse and harbour — then land her home.',
    w / 2, y + 166, 17, '#dff4ff', 'center');
  const rows = [
    ['1', 'Island Courier Run — rings, clock, fuel and a graded landing'],
    ['2', 'Free Flight — explore the isle, no clock'],
    ['Shift / Ctrl', 'throttle up / down      ↑ ↓ pitch      ← → bank'],
    ['G · F · C', 'gear · flaps · camera (chase / cockpit / far)'],
    ['Mouse', 'hold and drag to steer like a yoke · wheel = throttle'],
  ];
  rows.forEach(([key, text], i) => {
    const ry = y + 212 + i * 34;
    panel(ctx, x + 52, ry - 15, 128, 30, 0.5);
    label(ctx, key, x + 116, ry + 1, 14, PALETTE.hudAmber, 'center', 800);
    label(ctx, text, x + 200, ry + 1, 16, '#ffffff', 'left', 600);
  });
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 280);
  ctx.globalAlpha = pulse;
  label(ctx, 'Press 1 or click to fly the Courier Run', w / 2, y + bh - 34, 20, PALETTE.hudGreen, 'center', 800);
  ctx.globalAlpha = 1;
  if (best > 0) label(ctx, `Best sortie: ${best.toLocaleString('en-US')}`, w / 2, y + bh + 26, 15, '#ffffff', 'center', 700);
  void sortie;
}

export function drawDebrief(ctx, sortie, w, h, best) {
  ctx.fillStyle = sortie.phase === 'landed' ? 'rgba(8,32,24,0.36)' : 'rgba(40,10,8,0.42)';
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(620, w * 0.8), bh = 360;
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2 - 40;
  panel(ctx, x, y, bw, bh, 0.86);
  const landed = sortie.phase === 'landed';
  label(ctx, landed ? '🛬  DELIVERY COMPLETE' : '💥  SORTIE LOST', w / 2, y + 54, 34,
    landed ? PALETTE.hudGreen : PALETTE.hudRed, 'center', 900);
  label(ctx, sortie.landingGrade, w / 2, y + 98, 18, '#ffffff', 'center', 600);
  const mm = String(Math.floor(sortie.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(sortie.time % 60)).padStart(2, '0');
  const lines = [
    ['Rings threaded', `${sortie.rings.filter((r) => r.done).length} / ${sortie.rings.length}`],
    ['Sortie time', `${mm}:${ss}`],
    ['Fuel remaining', `${Math.round(sortie.plane.fuel)}%`],
    ['Hull', `${Math.max(0, Math.round(sortie.plane.hull))}%`],
    ['FINAL SCORE', sortie.score.toLocaleString('en-US')],
  ];
  lines.forEach(([k, v], i) => {
    const ry = y + 146 + i * 36;
    const last = i === lines.length - 1;
    label(ctx, k, x + 70, ry, last ? 19 : 16, last ? PALETTE.hudAmber : '#bfe6f5', 'left', last ? 800 : 600);
    label(ctx, v, x + bw - 70, ry, last ? 26 : 17, '#ffffff', 'right', 800);
  });
  if (best > 0) label(ctx, `Best sortie: ${best.toLocaleString('en-US')}`, w / 2, y + bh - 62, 15, '#bfe6f5', 'center');
  label(ctx, 'Press R or Enter to fly again', w / 2, y + bh - 30, 18, PALETTE.hudGreen, 'center', 800);
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,20,32,0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 230, h / 2 - 110, 460, 190, 0.88);
  label(ctx, '⏸  PAUSED', w / 2, h / 2 - 62, 32, '#ffffff', 'center', 900);
  label(ctx, 'Shift/Ctrl throttle · arrows pitch & bank', w / 2, h / 2 - 14, 16, '#dff4ff', 'center');
  label(ctx, 'G gear · F flaps · C camera · Q/E rudder', w / 2, h / 2 + 14, 16, '#dff4ff', 'center');
  label(ctx, 'P to resume · R to restart the sortie', w / 2, h / 2 + 52, 16, PALETTE.hudGreen, 'center', 700);
}
