// Flight model and sortie rules: throttle, drag, lift and stall, banked
// turns, ground roll, touchdown grading, fuel, hull damage, ring scoring.
// Deliberately forgiving — a courier plane, not a fighter — but speed and
// bank discipline still decide whether a landing is a landing or a crash.

import { PLANE, WORLD, SCORE } from './config.js';
import { groundHeight, onRunway, isWater, freshRings } from './world.js';
import { clamp, wrapAngle } from './random.js';

export function createSortie(missionId) {
  const rw = WORLD.runway;
  return {
    missionId,
    phase: 'briefing',           // briefing | flying | landed | crashed
    time: 0,
    score: 0,
    message: '',
    messageUntil: 0,
    rings: freshRings(),
    nextRing: 0,
    tookOff: false,
    landingGrade: '',
    plane: {
      x: rw.x, y: rw.elevation + 1.6, z: rw.z + rw.length / 2 - 70,
      heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, vy: 0,
      gear: true, flaps: false,
      fuel: PLANE.fuelCapacity, hull: 100,
      onGround: true, stalled: false, propAngle: 0,
    },
    wind: { dir: 0.6, speed: 3.2, gust: 0 },
    events: [],
  };
}

function say(sortie, text, seconds = 3.2) {
  sortie.message = text;
  sortie.messageUntil = sortie.time + seconds;
}

export function stepFlight(sortie, axes, dt) {
  const p = sortie.plane;
  sortie.events.length = 0;
  if (sortie.phase !== 'flying') return;
  sortie.time += dt;

  // Wind wanders slowly; gusts nudge the wings at low speed.
  sortie.wind.gust = Math.sin(sortie.time * 0.7) * 1.4 + Math.sin(sortie.time * 2.3) * 0.7;

  p.throttle = clamp(p.throttle + axes.throttleRate * dt, 0, 1);
  if (p.fuel <= 0) { p.throttle = 0; if (!sortie.warnedFuel) { sortie.warnedFuel = true; say(sortie, 'Fuel exhausted — glide her home!'); } }
  p.fuel = Math.max(0, p.fuel - PLANE.fuelBurnK * (0.25 + p.throttle) * dt * 3.2);
  p.propAngle += dt * (4 + p.throttle * 46 + p.speed * 0.12);

  const stallSpeed = p.flaps ? PLANE.flapStallSpeed : PLANE.stallSpeed;
  p.stalled = !p.onGround && p.speed < stallSpeed;

  // --- Speed: thrust against quadratic drag and the gravity component.
  const dragK = PLANE.dragK + (p.gear ? PLANE.gearDragK : 0) + (p.flaps ? PLANE.flapDragK : 0);
  let accel = p.throttle * PLANE.maxThrustAccel - dragK * p.speed * p.speed;
  if (!p.onGround) accel -= Math.sin(p.pitch) * 9.8 * 0.82;
  if (p.onGround) accel -= axes.brake ? 4.2 : 0.35;
  p.speed = clamp(p.speed + accel * dt, 0, 118);

  // --- Attitude: elevator and aileron authority grow with airspeed.
  const authority = clamp(p.speed / 46, 0.18, 1.15);
  if (p.onGround) {
    // Nosewheel steering on the roll; rotate once fast enough.
    p.heading += axes.rudder * dt * clamp(p.speed / 22, 0, 1) * 0.55;
    p.heading += axes.roll * dt * clamp(p.speed / 30, 0, 1) * 0.3;
    p.roll += (0 - p.roll) * Math.min(1, dt * 5);
    const canRotate = p.speed > PLANE.rotateSpeed - (p.flaps ? 5 : 0);
    p.pitch += ((canRotate && axes.pitch > 0 ? 0.16 : 0) - p.pitch) * Math.min(1, dt * 2.4);
  } else {
    p.pitch = clamp(p.pitch + axes.pitch * PLANE.maxPitchRate * authority * dt, -0.72, 0.72);
    if (p.stalled) p.pitch -= dt * 0.55;                    // nose drops in the stall
    p.pitch += (0 - p.pitch) * dt * 0.12;                   // gentle stability
    const targetRoll = axes.roll * 1.05;
    p.roll += clamp(targetRoll - p.roll, -PLANE.maxRollRate * dt, PLANE.maxRollRate * dt);
    if (axes.roll === 0) p.roll += (0 - p.roll) * dt * 0.9; // wings level themselves
    p.roll += sortie.wind.gust * dt * 0.012 * clamp(40 / Math.max(p.speed, 12), 0.4, 1.6);
    p.heading = wrapAngle(p.heading + Math.sin(p.roll) * PLANE.turnRateK * authority * dt
      + axes.rudder * dt * 0.16 * authority);
  }

  // --- Move through the air (plus a push from the wind).
  const fwdX = Math.sin(p.heading), fwdZ = -Math.cos(p.heading);
  const windX = Math.sin(sortie.wind.dir) * (sortie.wind.speed + sortie.wind.gust);
  const windZ = -Math.cos(sortie.wind.dir) * (sortie.wind.speed + sortie.wind.gust);
  const climb = p.onGround ? 0 : Math.sin(p.pitch) * p.speed * (p.stalled ? 0.35 : 1);
  const sink = p.stalled ? -(stallSpeed - p.speed) * 0.55 - 2.2 : 0;
  // The wing always pays a little height for lift; more when slow, which
  // is what makes a glide approach settle onto the strip instead of float.
  const glideSink = p.onGround ? 0 : 0.9 + Math.max(0, 40 - p.speed) * 0.055;
  p.vy = climb + sink - glideSink;
  const groundSpeed = p.speed * Math.cos(p.onGround ? 0 : p.pitch);
  p.x += (fwdX * groundSpeed + (p.onGround ? 0 : windX)) * dt;
  p.z += (fwdZ * groundSpeed + (p.onGround ? 0 : windZ)) * dt;
  p.y += p.vy * dt;
  if (p.y > WORLD.ceiling) { p.y = WORLD.ceiling; p.pitch = Math.min(p.pitch, 0); }

  // --- Ground contact: liftoff, touchdown grading, or a crash.
  const ground = groundHeight(p.x, p.z) + 1.6;
  if (p.onGround && p.pitch > 0.05 && p.speed > PLANE.rotateSpeed - (p.flaps ? 6 : 0)) {
    p.onGround = false;
    if (!sortie.tookOff) {
      sortie.tookOff = true;
      sortie.score += SCORE.takeoff;
      say(sortie, 'Airborne! Follow the amber ring.');
      sortie.events.push('takeoff');
    }
  } else if (!p.onGround && p.y <= ground) {
    touchDown(sortie, ground);
  } else if (p.onGround) {
    p.y = ground;
    if (!onRunway(p.x, p.z, 10) && p.speed > 26) {           // rough field at speed
      p.hull -= dt * 9;
      if (p.hull <= 0) crash(sortie, 'The gear tore off in the rough.');
    }
  }

  checkRing(sortie);
}

function touchDown(sortie, ground) {
  const p = sortie.plane;
  p.y = ground;
  const sinkRate = -p.vy;
  const bank = Math.abs(p.roll);
  if (isWater(p.x, p.z)) return crash(sortie, 'Ditched in the bay. The parcels are soggy.');
  if (!p.gear) return crash(sortie, 'Belly landing — gear was up!');
  if (sinkRate > 6.5 || bank > 0.62 || p.speed > 82) {
    return crash(sortie, sinkRate > 6.5 ? 'Slammed in far too hard.' : 'Caught a wingtip on touchdown.');
  }
  p.onGround = true;
  p.pitch = 0; p.roll = 0;
  if (sinkRate > 3.4) {
    p.hull -= (sinkRate - 3.4) * 14;
    say(sortie, 'Heavy arrival — the airframe groans.');
    sortie.events.push('thump');
  } else {
    sortie.events.push('touchdown');
  }
  const home = onRunway(p.x, p.z, 4);
  const routeDone = sortie.missionId === 'free' || sortie.nextRing >= sortie.rings.length;
  if (home && sortie.tookOff && routeDone && p.speed < 58) finishLanding(sortie, sinkRate);
  else if (home && !routeDone) say(sortie, 'Back on the strip — but rings remain. Throttle up!');
}

function finishLanding(sortie, sinkRate) {
  const p = sortie.plane;
  sortie.phase = 'landed';
  let bonus = SCORE.landingBase + Math.round(p.fuel * SCORE.fuelBonusPerPercent);
  if (sinkRate < 1.5) { bonus += SCORE.gentleLandingBonus; sortie.landingGrade = 'Greased it on — barely a chirp.'; }
  else if (sinkRate < 3) sortie.landingGrade = 'A firm, honest landing.';
  else sortie.landingGrade = 'Down in one piece. Mostly.';
  const underPar = Math.max(0, SCORE.parSeconds - sortie.time);
  bonus += Math.round(underPar * SCORE.timeBonusPerSecond);
  sortie.score += bonus;
  sortie.events.push('landed');
}

function crash(sortie, why) {
  sortie.phase = 'crashed';
  sortie.landingGrade = why;
  sortie.plane.hull = Math.min(sortie.plane.hull, 12);
  sortie.events.push('crash');
}

function checkRing(sortie) {
  const p = sortie.plane;
  const ring = sortie.rings[sortie.nextRing];
  if (!ring || p.onGround) return;
  const dx = p.x - ring.x, dy = p.y - ring.alt, dz = p.z - ring.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < ring.radius) {
    ring.done = true;
    ring.centre = clamp(1 - dist / ring.radius, 0, 1);
    const gained = SCORE.ring + Math.round(ring.centre * SCORE.ringCentreBonus);
    sortie.score += gained;
    sortie.nextRing++;
    sortie.events.push('ring');
    if (sortie.nextRing >= sortie.rings.length) {
      say(sortie, 'Route complete! Land on runway 36 to finish.', 5);
    } else {
      say(sortie, `${ring.label} ✓ +${gained} — next: ${sortie.rings[sortie.nextRing].label}`);
    }
  }
}

// Distance and bearing to the current objective, for HUD guidance.
export function objective(sortie) {
  const p = sortie.plane;
  const ring = sortie.rings[sortie.nextRing];
  const target = ring
    ? { x: ring.x, y: ring.alt, z: ring.z, label: ring.label }
    : { x: WORLD.runway.x, y: WORLD.runway.elevation + 60, z: WORLD.runway.z - 500, label: 'Runway 36 final' };
  const dx = target.x - p.x, dz = target.z - p.z;
  return {
    ...target,
    distance: Math.hypot(dx, dz, target.y - p.y),
    bearing: wrapAngle(Math.atan2(dx, -dz) - p.heading),
  };
}
