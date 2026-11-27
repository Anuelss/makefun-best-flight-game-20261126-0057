// Missions: the objectives, the scoring and the "what now" line on the HUD.
// Each mission is a small state machine over the flight events the physics
// model emits (touchdown, crash, ring crossings are checked here).
import { CONFIG, MISSIONS, RING_COURSE, STRIPS } from './config.js';
import { angleDiff } from './flight.js';

export function createMission(missionId) {
  const def = MISSIONS[missionId] ?? MISSIONS.rings;
  const state = {
    id: def.id,
    name: def.name,
    score: 0,
    elapsed: 0,
    done: false,
    failed: false,
    message: '',
    objective: '',
    detail: '',
    // Ring Run progress
    ringIndex: 0,
    ringsPassed: 0,
    // Island Hop progress
    landedStrips: [],
    // Courier Dash progress
    hasParcel: false,
    delivered: false,
    // For the debrief
    landings: 0,
    softestLanding: 0,
  };

  function stripById(id) {
    return STRIPS.find((s) => s.id === id);
  }

  function currentTarget() {
    if (state.done) return null;
    if (state.id === 'rings') {
      if (state.ringIndex >= RING_COURSE.length) return null;
      const ring = RING_COURSE[state.ringIndex];
      return { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${state.ringIndex + 1} / ${RING_COURSE.length}` };
    }
    if (state.id === 'hop') {
      const order = ['east', 'north', 'home'];
      const next = order[state.landedStrips.length];
      if (!next) return null;
      const strip = stripById(next);
      return { x: strip.x, y: strip.altitude + 2, z: strip.z, label: `Land at ${strip.name}` };
    }
    // dash
    if (!state.hasParcel) {
      const home = stripById('home');
      return { x: home.x, y: home.altitude + 2, z: home.z, label: 'Pick up the parcel at Harbour Field' };
    }
    if (!state.delivered) {
      const rock = stripById('north');
      return { x: rock.x, y: rock.altitude + 2, z: rock.z, label: 'Deliver to Gull Rock — beat the clock!' };
    }
    return null;
  }

  function refreshObjective() {
    const target = currentTarget();
    state.objective = target ? target.label : state.done ? 'Sortie complete!' : '';
    if (state.id === 'rings') {
      state.detail = `Rings ${state.ringsPassed} / ${RING_COURSE.length}`;
    } else if (state.id === 'hop') {
      state.detail = `Strips ${state.landedStrips.length} / 3`;
    } else if (state.id === 'dash') {
      state.detail = state.hasParcel ? (state.delivered ? 'Delivered!' : 'Parcel aboard — fly!') : 'Parcel waiting at Harbour Field';
    }
  }

  function finish(finalMessage) {
    if (state.done) return;
    state.done = true;
    const timeBonus = Math.max(0, Math.round((def.parSeconds - state.elapsed) * CONFIG.timeBonusPerSecond));
    state.score += timeBonus;
    state.message = `${finalMessage} Time bonus +${timeBonus}.`;
  }

  // Called every frame with the flight state; returns event names for sounds.
  function update(dt, flight, events) {
    if (state.done || state.failed) return [];
    state.elapsed += dt;
    const sounds = [];

    // Ring crossings are proximity checks against the next ring.
    if (state.id === 'rings' && state.ringIndex < RING_COURSE.length) {
      const ring = RING_COURSE[state.ringIndex];
      const dx = flight.x - ring.x;
      const dy = flight.y - ring.y;
      const dz = flight.z - ring.z;
      if (dx * dx + dy * dy + dz * dz < 13 * 13) {
        state.ringIndex += 1;
        state.ringsPassed += 1;
        state.score += CONFIG.ringPoints;
        state.message = `Ring ${state.ringsPassed} of ${RING_COURSE.length} — +${CONFIG.ringPoints}!`;
        sounds.push('ring');
        if (state.ringIndex >= RING_COURSE.length) {
          finish(`All ${RING_COURSE.length} rings threaded in ${Math.round(state.elapsed)}s!`);
          sounds.push('fanfare');
        }
        refreshObjective();
      }
    }

    for (const event of events) {
      if (event.type === 'touchdown') {
        state.landings += 1;
        const quality = Math.round(event.softness * CONFIG.landingSoftBonus);
        state.softestLanding = Math.max(state.softestLanding, event.softness);
        const stripName = event.strip ? stripById(event.strip.id)?.name ?? 'the field' : 'rough ground';
        if (event.hard) {
          state.message = `Hard landing on ${stripName} — airframe damage ${Math.round(flight.damage)}%.`;
          sounds.push('thud');
        } else {
          state.score += CONFIG.landingBase + quality;
          state.message = `Touchdown at ${stripName} — +${CONFIG.landingBase + quality} (softness ${Math.round(event.softness * 100)}%).`;
          sounds.push('thud');
        }
        if (state.id === 'hop' && event.strip) {
          const order = ['east', 'north', 'home'];
          const expected = order[state.landedStrips.length];
          if (event.strip.id === expected && !event.hard) {
            state.landedStrips.push(event.strip.id);
            if (state.landedStrips.length >= 3) {
              finish('All three strips visited — the hop is complete!');
              sounds.push('fanfare');
            }
            refreshObjective();
          } else if (event.strip.id !== expected) {
            state.message += ` (Next stop is ${stripById(expected).name}.)`;
          }
        }
        if (state.id === 'dash') {
          if (!state.hasParcel && event.strip && event.strip.id === 'home' && !event.hard) {
            state.hasParcel = true;
            state.score += 50;
            state.message = 'Parcel aboard! Gull Rock, full throttle — +50.';
            sounds.push('pickup');
            refreshObjective();
          } else if (state.hasParcel && event.strip && event.strip.id === 'north' && !event.hard) {
            state.delivered = true;
            state.score += 200;
            finish('Parcel delivered to Gull Rock!');
            sounds.push('fanfare');
            refreshObjective();
          }
        }
      }
      if (event.type === 'crash') {
        state.failed = true;
        state.message = event.reason;
        sounds.push('crash');
      }
      if (event.type === 'fuel-empty') {
        state.message = 'Fuel empty — gliding now. Land gently to refuel at Harbour Field.';
      }
    }

    // Courier Dash clock: run out of time and the parcel is late.
    if (state.id === 'dash' && !state.done && state.elapsed > def.parSeconds + 90) {
      state.failed = true;
      state.message = 'Out of time — the parcel arrived too late.';
    }
    refreshObjective();
    return sounds;
  }

  refreshObjective();
  return { state, currentTarget, update, def };
}

// Next-ring pointer: bearing from the plane to the target, for the HUD arrow.
export function bearingToTarget(flight, target) {
  if (!target) return null;
  const dx = target.x - flight.x;
  const dz = target.z - flight.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz); // same convention as heading
  return { relative: angleDiff(bearing, flight.heading), distance: dist };
}
