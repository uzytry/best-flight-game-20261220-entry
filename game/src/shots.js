// Deterministic screenshot scenes (?shot=cover|runway|cockpit|harbour).
// Each poses the Kestrel mid-sortie at a landmark so the four submitted
// screenshots show the real game at its best: banked over the snowy summit
// ring, climbing off runway 36, cockpit final approach, and the harbour
// gate over the town. The simulation is frozen; rendering is untouched.

const SCENES = {
  cover: {
    mode: 'chase', nextRing: 1, score: 2140, time: 132,
    plane: { x: -620, y: 338, z: -240, heading: -0.785, pitch: 0.04, roll: 0.4,
             speed: 61, throttle: 0.8, gear: false, flaps: false, fuel: 79, hull: 100 },
    message: 'West ridge pass — thread the amber ring',
  },
  runway: {
    mode: 'chase', nextRing: 0, score: 250, time: 21,
    plane: { x: -520, y: 42, z: 880, heading: 0.02, pitch: 0.13, roll: -0.06,
             speed: 46, throttle: 1, gear: true, flaps: true, fuel: 97, hull: 100 },
    message: 'Airborne! Follow the amber ring.',
  },
  cockpit: {
    mode: 'cockpit', nextRing: 8, score: 9120, time: 372,
    plane: { x: -514, y: 98, z: 1610, heading: -0.015, pitch: -0.055, roll: 0.05,
             speed: 39, throttle: 0.34, gear: true, flaps: true, fuel: 41, hull: 96 },
    message: 'Route complete! Land on runway 36 to finish.',
  },
  harbour: {
    mode: 'chase', nextRing: 5, score: 5980, time: 286,
    plane: { x: 650, y: 182, z: 885, heading: 0.99, pitch: -0.03, roll: -0.34,
             speed: 58, throttle: 0.68, gear: false, flaps: false, fuel: 58, hull: 100 },
    message: 'Harbour gate ✓ +1240 — next: Town circuit',
  },
};

export function applyShot(sortie, name) {
  const scene = SCENES[name];
  if (!scene) return null;
  sortie.phase = 'flying';
  sortie.tookOff = true;
  sortie.score = scene.score;
  sortie.time = scene.time;
  sortie.nextRing = Math.min(scene.nextRing, sortie.rings.length);
  sortie.rings.forEach((ring, i) => { ring.done = i < sortie.nextRing; });
  Object.assign(sortie.plane, scene.plane, { onGround: false, stalled: false, vy: 2.4, propAngle: 0.7 });
  sortie.message = scene.message;
  sortie.messageUntil = scene.time + 60;
  return scene.mode;
}

export const SHOT_NAMES = Object.keys(SCENES);
