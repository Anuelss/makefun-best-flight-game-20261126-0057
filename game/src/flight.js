// Arcade flight model: throttle sets the speed the engine wants, the stick sets
// bank and pitch, bank turns the nose, and slow flight sinks. No three.js here —
// pure numbers, so the screenshot autopilot and the game share the same truth.
import { CONFIG } from './config.js';

const GRAVITY = 9.81;

export function createFlight(start) {
  return {
    // Position in metres; heading 0 faces north (-Z), pitch + climbs, roll + banks right.
    x: start.x,
    y: start.y,
    z: start.z,
    heading: start.heading,
    pitch: 0,
    roll: 0,
    speed: start.speed ?? 0,
    throttle: start.throttle ?? 0.55,
    fuel: CONFIG.fuelCapacity,
    damage: 0,
    grounded: start.grounded ?? true,
    verticalSpeed: 0,
    // Last touchdown quality, for the HUD and the landing score.
    lastLanding: null,
    crashed: false,
    crashReason: '',
    // Distance flown, for the debrief.
    distance: 0,
  };
}

export function forwardVector(state) {
  const cp = Math.cos(state.pitch);
  return {
    x: Math.sin(state.heading) * cp,
    y: Math.sin(state.pitch),
    z: -Math.cos(state.heading) * cp,
  };
}

// One fixed step. `input` is { pitch, roll, throttleUp, throttleDown } in [-1, 1].
// `world` supplies heightAt(x, z) and stripAt(x, z). Returns an array of events:
// { type: 'touchdown', softness, strip } | { type: 'crash', reason } | { type: 'fuel-empty' }.
export function stepFlight(state, input, dt, world) {
  const events = [];
  if (state.crashed) return events;

  // --- Throttle and fuel -------------------------------------------------
  if (input.throttleUp) state.throttle = Math.min(1, state.throttle + CONFIG.throttleRate * dt);
  if (input.throttleDown) state.throttle = Math.max(0, state.throttle - CONFIG.throttleRate * dt);
  const burn = (CONFIG.fuelBurnIdle + state.throttle * (CONFIG.fuelBurnFull - CONFIG.fuelBurnIdle)) * dt;
  if (state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - burn);
    if (state.fuel === 0) events.push({ type: 'fuel-empty' });
  }
  const effectiveThrottle = state.fuel > 0 ? state.throttle : 0;

  if (state.grounded) {
    // --- On the ground: roll, brake, lift off ---------------------------
    const target = effectiveThrottle * CONFIG.maxSpeed;
    state.speed += (target - state.speed) * Math.min(1, 0.55 * dt);
    if (state.speed > 4) state.speed = Math.max(4, state.speed - 6 * dt); // rolling drag
    if (state.speed > CONFIG.stallSpeed + 6 && state.pitch < -0.06) {
      // Rotate: enough speed and the pilot pulls back.
      state.grounded = false;
      state.pitch = -0.08;
    } else {
      state.pitch += (0 - state.pitch) * Math.min(1, 4 * dt);
      state.roll += (0 - state.roll) * Math.min(1, 4 * dt);
    }
    const fwd = forwardVector(state);
    state.x += fwd.x * state.speed * dt;
    state.z += fwd.z * state.speed * dt;
    state.y = world.heightAt(state.x, state.z) + CONFIG.groundClearance;
    state.verticalSpeed = 0;
    state.distance += state.speed * dt;
    return events;
  }

  // --- In the air ---------------------------------------------------------
  const authority = Math.min(1, Math.max(0.25, state.speed / CONFIG.stallSpeed));
  const targetRoll = input.roll * CONFIG.maxBank;
  const targetPitch = -input.pitch * CONFIG.maxPitch; // pull up = negative input.pitch
  state.roll += (targetRoll - state.roll) * Math.min(1, CONFIG.rollRate * dt);
  state.pitch += (targetPitch - state.pitch) * Math.min(1, CONFIG.pitchRate * authority * dt);

  // Coordinated turn: bank swings the heading, faster when slow.
  const turnRate = (Math.tan(state.roll) * GRAVITY) / Math.max(18, state.speed);
  state.heading += turnRate * dt;

  // Speed chases the throttle, climbs bleed it, dives feed it.
  const targetSpeed = effectiveThrottle * CONFIG.maxSpeed;
  let accel = (targetSpeed - state.speed) * 0.35;
  accel += -Math.sin(state.pitch) * 14; // climbing costs speed, diving gains it
  accel -= state.speed * 0.02; // drag
  state.speed = Math.max(0, state.speed + accel * dt);

  // Stall: below stall speed the wing sinks and the nose drops on its own.
  let sink = 0;
  if (state.speed < CONFIG.stallSpeed) {
    sink = (CONFIG.stallSpeed - state.speed) * 0.45;
    state.pitch += (-0.12 - state.pitch) * Math.min(1, 0.8 * dt);
  }

  const fwd = forwardVector(state);
  state.x += fwd.x * state.speed * dt;
  state.z += fwd.z * state.speed * dt;
  state.y += (fwd.y * state.speed - sink) * dt;
  state.verticalSpeed = fwd.y * state.speed - sink;
  state.distance += state.speed * dt;

  // --- Ground contact -----------------------------------------------------
  const ground = world.heightAt(state.x, state.z);
  if (state.y <= ground + CONFIG.groundClearance) {
    state.y = ground + CONFIG.groundClearance;
    const strip = world.stripAt(state.x, state.z);
    const descent = -state.verticalSpeed; // positive when coming down
    const level = Math.abs(state.roll) < 0.4 && Math.abs(state.pitch) < 0.22;
    const slow = state.speed < 46;
    const aligned = !strip || Math.abs(angleDiff(state.heading, strip.heading)) < 0.6 || Math.abs(angleDiff(state.heading, strip.heading)) > Math.PI - 0.6;
    const overWater = ground <= 0.6;
    if (overWater) {
      state.crashed = true;
      state.crashReason = 'Ditched in the sea — the Courier does not float.';
      events.push({ type: 'crash', reason: state.crashReason });
    } else if (descent <= 3.2 && slow && level && aligned) {
      // A landing: score it by softness, refuel on the home strip.
      const softness = Math.max(0, Math.min(1, 1 - descent / 3.2)) * (level ? 1 : 0.6);
      state.grounded = true;
      state.lastLanding = { softness, strip: strip ? strip.id : null, speed: state.speed };
      if (strip && strip.id === 'home') state.fuel = CONFIG.fuelCapacity;
      events.push({ type: 'touchdown', softness, strip });
    } else if (descent <= 8 && state.speed < 58 && level && strip) {
      // Hard landing on a strip: the airframe bends, the flight goes on.
      state.damage = Math.min(100, state.damage + 26);
      state.grounded = true;
      state.lastLanding = { softness: 0, strip: strip ? strip.id : null, speed: state.speed, hard: true };
      if (state.damage >= 100) {
        state.crashed = true;
        state.crashReason = 'Airframe failure after a brutal landing.';
        events.push({ type: 'crash', reason: state.crashReason });
      } else {
        events.push({ type: 'touchdown', softness: 0, strip, hard: true });
      }
    } else {
      state.crashed = true;
      state.crashReason = overWater
        ? 'Ditched in the sea.'
        : descent > 8
          ? 'Came down far too hard — the Courier is in pieces.'
          : 'Hit the ground out of control.';
      events.push({ type: 'crash', reason: state.crashReason });
    }
  }

  // Flying into a hillside is a crash too (checked above via terrain height).
  // Ceiling: thin air above 900 m pushes the nose down gently.
  if (state.y > 900) {
    state.y = 900;
    state.pitch = Math.min(state.pitch, 0);
  }
  return events;
}

export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Heading as a compass bearing in degrees (0 = north, 90 = east).
export function headingDegrees(state) {
  const deg = ((-state.heading * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}
