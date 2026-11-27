// Deterministic screenshot scenes: each one plays the real rules forward from
// a fresh world for a fixed number of steps, steered by a simple autopilot,
// so the frame is what a real flight looks like and the same seed always
// gives the same frame. The four shots the entry ships are staged here:
//   menu  — title screen over the home strip at dawn light
//   cover — chase view, rings ahead, HUD lit (the cover)
//   rings — mid-course, threading a ring over the east island
//   land  — short final to Harbour Field, runway ahead
import { CONFIG, STRIPS, RING_COURSE } from './config.js';
import { createFlight, stepFlight, angleDiff } from './flight.js';
import { createMission } from './missions.js';

const STEP = 1 / 60;

// Autopilot: point the nose at `target`, hold the wanted speed, flare for landing.
// Terrain-aware: never aim below the ground ahead plus a safety margin.
function autopilot(flight, target, landing, world) {
  const dx = target.x - flight.x;
  const dz = target.z - flight.z;
  const dist = Math.hypot(dx, dz);
  // On short final, hold the runway heading: steering at a point right under
  // the nose only swings the heading and slides the plane off the centreline.
  const desiredHeading = landing && dist < 250 && target.heading !== undefined
    ? target.heading
    : Math.atan2(dx, -dz);
  const headingError = angleDiff(desiredHeading, flight.heading);
  const roll = Math.max(-1, Math.min(1, headingError * 1.4));
  // Look 200 m ahead along the nose: the floor for this leg.
  const aheadX = flight.x + Math.sin(flight.heading) * 200;
  const aheadZ = flight.z - Math.cos(flight.heading) * 200;
  const floor = world.heightAt(aheadX, aheadZ) + 55;
  let desiredAlt;
  if (landing) {
    // Two-slope approach: a steady 0.13 descent from afar, then a shallow
    // 0.07 slope for the last stretch so the touchdown is gentle. The slope
    // aims 6 m below the strip so the plane is still descending when its
    // wheels meet the ground, instead of levelling off just above it.
    const stripAlt = target.y;
    desiredAlt = stripAlt - 6 + dist * (dist > 350 ? 0.13 : 0.07);
  } else {
    desiredAlt = Math.max(target.y, floor);
  }
  const altError = desiredAlt - flight.y;
  let pitch;
  if (landing) {
    // Vertical-speed control: chase the slope firmly (up to 7 m/s down),
    // which keeps the plane on the slope instead of floating above it.
    const vsDesired = Math.max(-7, Math.min(2.5, altError * 0.45));
    const speed = Math.max(20, flight.speed);
    pitch = Math.max(-1, Math.min(1, -Math.asin(Math.max(-0.5, Math.min(0.5, vsDesired / speed))) / CONFIG.maxPitch));
  } else {
    pitch = Math.max(-1, Math.min(1, -altError * 0.012));
  }
  // On final: a gentle 2 m/s descent, then flare to level over the numbers.
  const targetSpeed = landing ? (dist < 600 ? 42 : CONFIG.cruiseSpeed) : CONFIG.cruiseSpeed;
  const throttleUp = flight.speed < targetSpeed - 3;
  const throttleDown = flight.speed > targetSpeed + 6;
  return { pitch, roll, throttleUp, throttleDown };
}

// Home-strip departure point: parked on the runway, ready to roll.
export function homeStart() {
  const home = STRIPS[0];
  return {
    x: home.x - Math.sin(home.heading) * 150,
    y: home.altitude + 1.4,
    z: home.z + Math.cos(home.heading) * 150,
    heading: home.heading,
    speed: 0,
    throttle: 0.55,
    grounded: true,
  };
}

/**
 * Stage the named scene and return { flight, mission, screen } for main.js
 * to render once. `world` is the live world (terrain + rings); `makeFlight`
 * builds a fresh flight state so the scene owns its own plane.
 */
export function stageShot(name, world, makeFlight) {
  if (name === 'menu') {
    const flight = makeFlight(homeStart());
    const mission = createMission('rings');
    return { flight, mission, screen: 'title', seconds: 0 };
  }

  if (name === 'land') {
    // Short final to Harbour Field, approached over the sea from the south,
    // on the Courier Dash sortie: the parcel waits on the home strip.
    const mission = createMission('dash');
    const flight = makeFlight({
      x: 0,
      y: 62,
      z: 1750,
      heading: 0,
      speed: 44,
      throttle: 0.3,
      grounded: false,
    });
    const home = STRIPS[0];
    const target = { x: home.x, y: home.altitude + 2, z: home.z, heading: home.heading };
    for (let i = 0; i < 26 * 60; i += 1) {
      const input = autopilot(flight, target, true, world);
      const events = stepFlight(flight, input, STEP, world);
      mission.update(STEP, flight, events);
      if (flight.grounded || flight.crashed) break;
    }
    return { flight, mission, screen: 'play', seconds: 26 };
  }

  if (name === 'rings') {
    // Mid-course: three rings already banked, threading ring 4 over Palm Cay.
    const mission = createMission('rings');
    mission.state.ringIndex = 3;
    mission.state.ringsPassed = 3;
    mission.state.score = 300;
    const flight = makeFlight({
      x: 1450,
      y: 210,
      z: -550,
      heading: Math.atan2(RING_COURSE[3].x - 1450, -(RING_COURSE[3].z + 550)),
      speed: 58,
      throttle: 0.7,
      grounded: false,
    });
    for (let i = 0; i < 12 * 60; i += 1) {
      const target = mission.currentTarget() ?? RING_COURSE[0];
      const input = autopilot(flight, target, false, world);
      const events = stepFlight(flight, input, STEP, world);
      mission.update(STEP, flight, events);
      if (flight.crashed) break;
    }
    return { flight, mission, screen: 'play', seconds: 12 };
  }

  // Default: the cover — already airborne over the coast, climbing toward the
  // first ring with the island and the sea in frame, HUD lit.
  const mission = createMission('rings');
  const flight = makeFlight({
    x: 60,
    y: 265,
    z: 620,
    heading: Math.atan2(RING_COURSE[0].x - 60, -(RING_COURSE[0].z - 620)),
    speed: 60,
    throttle: 0.7,
    grounded: false,
  });
  for (let i = 0; i < 13 * 60; i += 1) {
    const target = mission.currentTarget() ?? RING_COURSE[0];
    const input = autopilot(flight, target, false, world);
    const events = stepFlight(flight, input, STEP, world);
    mission.update(STEP, flight, events);
    if (flight.crashed) break;
  }
  return { flight, mission, screen: 'play', seconds: 13 };
}
