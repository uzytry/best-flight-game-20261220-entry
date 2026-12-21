// Aurora Isles Air Courier — entry point. Owns the game loop, screen
// states (briefing, flying, paused, debrief), camera cycling and the
// wiring between input, flight model, renderer, HUD and sound.

import { createSortie, stepFlight, objective } from './flight.js';
import { renderScene } from './render3d.js';
import { drawHud, drawBriefing, drawDebrief, drawPaused } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

let sortie = createSortie('courier');
let cameraMode = 'chase';
let paused = false;
let best = Number(localStorage.getItem('aurora-isles-best') || 0);
let stallHornAt = 0;

if (shotName) {
  const mode = applyShot(sortie, shotName);
  if (mode) cameraMode = mode;
} else {
  // Briefing backdrop: the Kestrel parked on runway 36, engine idling,
  // mountains and the first ring in frame behind the title card.
  sortie.plane.throttle = 0.12;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

function startSortie(missionId) {
  sortie = createSortie(missionId);
  sortie.phase = 'flying';
  paused = false;
  audio.unlock();
  status.textContent = missionId === 'free'
    ? 'Free flight. Throttle up with Shift, rotate at 58 knots.'
    : 'Courier run started. Throttle up with Shift, rotate at 58 knots, follow the amber ring.';
}

function handleActions() {
  for (const action of input.drainActions()) {
    if (shotName) continue;
    audio.unlock();
    if (sortie.phase === 'briefing') {
      if (action === 'mission1' || action === 'confirm') startSortie('courier');
      else if (action === 'mission2') startSortie('free');
      continue;
    }
    if (sortie.phase === 'landed' || sortie.phase === 'crashed') {
      if (action === 'restart' || action === 'confirm') startSortie(sortie.missionId);
      continue;
    }
    switch (action) {
      case 'camera':
        cameraMode = cameraMode === 'chase' ? 'cockpit' : cameraMode === 'cockpit' ? 'chaseFar' : 'chase';
        break;
      case 'gear':
        if (!sortie.plane.onGround) sortie.plane.gear = !sortie.plane.gear;
        break;
      case 'flaps':
        sortie.plane.flaps = !sortie.plane.flaps;
        break;
      case 'pause':
        paused = !paused;
        break;
      case 'restart':
        startSortie(sortie.missionId);
        break;
      case 'mute':
        audio.toggleMute();
        break;
      case 'throttleUp':
        sortie.plane.throttle = Math.min(1, sortie.plane.throttle + 0.08);
        break;
      case 'throttleDown':
        sortie.plane.throttle = Math.max(0, sortie.plane.throttle - 0.08);
        break;
    }
  }
}

function handleEvents() {
  for (const event of sortie.events) {
    if (event === 'ring') { audio.ringChime(); status.textContent = sortie.message; }
    if (event === 'thump' || event === 'touchdown') audio.thump();
    if (event === 'crash') { audio.crash(); status.textContent = `Crashed. ${sortie.landingGrade}`; }
    if (event === 'landed') {
      audio.fanfare();
      status.textContent = `Landed. Score ${sortie.score}.`;
      if (sortie.score > best) {
        best = sortie.score;
        localStorage.setItem('aurora-isles-best', String(best));
      }
    }
    if (event === 'takeoff') status.textContent = 'Airborne. Follow the amber ring.';
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const w = canvas.width, h = canvas.height;
  const time = now / 1000;

  handleActions();
  if (!shotName && !paused && sortie.phase === 'flying') {
    // Two physics substeps keep touchdown grading stable at low frame rates.
    const axes = input.axes(innerWidth, innerHeight);
    stepFlight(sortie, axes, dt / 2);
    handleEvents();
    stepFlight(sortie, axes, dt / 2);
    handleEvents();
    if (sortie.plane.stalled && now - stallHornAt > 900) {
      stallHornAt = now;
      audio.stallHorn();
    }
  }
  if (sortie.phase === 'briefing') sortie.plane.propAngle += dt * 9;

  renderScene(ctx, sortie, cameraMode, w, h, shotName ? 40 : time);
  drawHud(ctx, sortie, cameraMode, w, h, objective(sortie));
  if (sortie.phase === 'briefing') drawBriefing(ctx, sortie, w, h, best);
  if (sortie.phase === 'landed' || sortie.phase === 'crashed') drawDebrief(ctx, sortie, w, h, best);
  if (paused) drawPaused(ctx, w, h);
  audio.update(sortie.plane, sortie.phase === 'flying' && !paused);
}
requestAnimationFrame(frame);
