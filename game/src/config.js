// Aurora Isles Air Courier: shared tuning, palette and mission table.
// One place for every number the flight model, renderer and HUD agree on,
// so a speed the HUD calls a stall is the speed the wing actually stalls at.

export const WORLD = {
  islandRadius: 2400,       // metres from island centre to open sea
  ceiling: 950,             // soft service ceiling, metres
  waterLevel: 0,
  runway: { x: -520, z: 980, length: 760, width: 48, heading: 0, elevation: 14 },
  harbour: { x: 980, z: 760 },
  town: { x: 760, z: 420 },
};

export const PLANE = {
  name: 'Kestrel K-2 Courier',
  maxThrustAccel: 7.5,      // m/s^2 at full throttle, sea level
  dragK: 0.00042,           // quadratic drag coefficient
  gearDragK: 0.00016,       // extra drag with the gear down
  flapDragK: 0.00010,
  stallSpeed: 27,           // m/s, clean wing
  flapStallSpeed: 21,       // m/s, flaps down
  rotateSpeed: 30,          // m/s before the nose will lift on the roll
  maxPitchRate: 0.62,       // rad/s of elevator authority at cruise
  maxRollRate: 1.9,         // rad/s of aileron authority
  turnRateK: 0.42,          // heading rate per radian of bank
  fuelCapacity: 100,        // percent; a sortie burns roughly 55
  fuelBurnK: 0.021,         // percent per second at full throttle
};

export const PALETTE = {
  skyTop: '#2e6fb7',
  skyMid: '#79b5d9',
  skyHorizon: '#dceef5',
  sun: '#fff3c4',
  seaDeep: '#1d6f8e',
  seaShallow: '#3fa7b8',
  sand: '#e8d29a',
  grassLow: '#69a854',
  grassHigh: '#4c8a45',
  fieldGold: '#d9b95c',
  fieldGreen: '#7fb35a',
  forest: '#2f6b3c',
  rock: '#8a7f74',
  rockDark: '#6d6259',
  snow: '#f4f8fa',
  runway: '#3c4148',
  runwayEdge: '#f5f2e6',
  ringNext: '#ffb02e',
  ringLater: '#37d6c4',
  ringDone: '#8fe388',
  hudGreen: '#7dff9a',
  hudAmber: '#ffc857',
  hudRed: '#ff6b5e',
  panel: '#1c2733',
  panelEdge: '#0e151d',
  planeBody: '#f2f4f6',
  planeStripe: '#e4572e',
  planeAccent: '#175676',
  canopy: '#9fd8ef',
};

// The courier route: eight rings that tour the island's landmarks in order,
// then home to the strip. Positions are world metres; alt is ring centre.
export const RING_ROUTE = [
  { x: -520, z: 120, alt: 150, radius: 34, label: 'Climb-out gate' },
  { x: -900, z: -520, alt: 345, radius: 36, label: 'West ridge pass' },
  { x: -260, z: -1150, alt: 465, radius: 38, label: 'Summit ring' },
  { x: 520, z: -980, alt: 330, radius: 36, label: 'North lighthouse' },
  { x: 1180, z: -260, alt: 210, radius: 34, label: 'East cliffs' },
  { x: 1050, z: 620, alt: 130, radius: 32, label: 'Harbour gate' },
  { x: 380, z: 1080, alt: 120, radius: 32, label: 'Town circuit' },
  { x: -180, z: 1520, alt: 110, radius: 34, label: 'Final approach gate' },
];

export const MISSIONS = [
  { id: 'courier', title: 'Island Courier Run', brief: 'Take off, thread all 8 rings, land back on runway 36.' },
  { id: 'free', title: 'Free Flight', brief: 'No clock, no route. Explore Aurora Isle and land anywhere flat.' },
];

export const SCORE = {
  ring: 1000,
  ringCentreBonus: 500,     // scaled by how close to the middle you pass
  takeoff: 250,
  landingBase: 1500,
  gentleLandingBonus: 1000, // sink rate under 1.5 m/s on touchdown
  fuelBonusPerPercent: 12,
  timeBonusPerSecond: 4,    // under the par time below
  parSeconds: 420,
};
