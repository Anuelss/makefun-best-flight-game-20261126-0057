// Sky Courier — Island Run: tuning constants and mission definitions.
// One clear job: every number the rest of the game balances on lives here.
export const CONFIG = {
  // Flight model
  maxSpeed: 88, // m/s at full throttle (~171 kt)
  cruiseSpeed: 58, // m/s the autopilot and HUD green band aim for
  stallSpeed: 30, // m/s: below this the wing quits and the nose drops
  maxBank: 1.15, // rad of roll a full stick deflection asks for
  maxPitch: 0.55, // rad of pitch a full stick deflection asks for
  rollRate: 2.6, // rad/s the wings answer the stick
  pitchRate: 1.9, // rad/s the elevator answers the stick
  throttleRate: 0.55, // per second
  fuelCapacity: 100,
  fuelBurnIdle: 0.22, // per second
  fuelBurnFull: 1.05, // per second at full throttle
  groundClearance: 1.4, // m: gear height above the terrain mesh
  // Scoring
  ringPoints: 100,
  landingBase: 150,
  landingSoftBonus: 150, // scaled by how gentle the touchdown was
  timeBonusPerSecond: 5,
  // World
  worldSize: 5200, // m across the terrain plane
  seaLevel: 0,
  seed: 20261126,
};

// Missions: three sorties with different goals, so one flight is never the same twice.
export const MISSIONS = {
  rings: {
    id: 'rings',
    name: 'Ring Run',
    tagline: 'Thread all 8 sky rings, fast and clean.',
    parSeconds: 150,
    brief:
      'Eight glowing rings hang over the islands. Fly through every one in order. ' +
      'Each ring is worth 100 points; finish under par time for a bonus. Mind your fuel — ' +
      'a gentle touchdown on the home strip refuels you.',
  },
  hop: {
    id: 'hop',
    name: 'Island Hop',
    tagline: 'Land on all three island strips, soft as feathers.',
    parSeconds: 240,
    brief:
      'Three strips, three islands. Touch down on each one in order — the softer the ' +
      'landing, the bigger the bonus. A hard landing bends the airframe and costs you. ' +
      'Keep your speed under 45 m/s and your wings level on final.',
  },
  dash: {
    id: 'dash',
    name: 'Courier Dash',
    tagline: 'Pick up the parcel, beat the clock to Gull Rock.',
    parSeconds: 120,
    brief:
      'A parcel waits on the home strip. Land (or taxi through the pickup ring), grab it, ' +
      'then race to Gull Rock strip before the clock runs out. Full throttle drinks fuel — ' +
      'plan your burn or glide the last stretch.',
  },
};

export const STRIPS = [
  // Home strip, on the main island's flat south shore, heading north (-Z).
  { id: 'home', name: 'Harbour Field', x: 0, z: 1300, heading: 0, length: 420, width: 26, altitude: 16 },
  // East island strip, on its south-east shore, heading east.
  { id: 'east', name: 'Palm Cay', x: 2250, z: 1100, heading: Math.PI / 2, length: 360, width: 24, altitude: 16 },
  // North island strip, on its south-west shore, heading north-east.
  { id: 'north', name: 'Gull Rock', x: -1750, z: -1850, heading: Math.PI / 4, length: 380, width: 24, altitude: 18 },
];

// Ring course for the Ring Run mission: positions the world builds as glowing rings.
export const RING_COURSE = [
  { x: 350, y: 215, z: -450 },
  { x: 900, y: 210, z: -950 },
  { x: 1450, y: 170, z: -500 },
  { x: 1750, y: 130, z: 350 },
  { x: 1200, y: 240, z: 900 },
  { x: 350, y: 180, z: 1150 },
  { x: -650, y: 220, z: 700 },
  { x: -950, y: 150, z: -250 },
];
