// Sky Courier — Island Run: boot, game loop, cameras and screens.
// Wires the flight model, the world, the missions and the HUD together.
import * as THREE from 'three';
import { CONFIG, MISSIONS, STRIPS } from './config.js';
import { createWorld } from './world.js';
import { createAircraft } from './aircraft.js';
import { createFlight, stepFlight, forwardVector } from './flight.js';
import { createMission } from './missions.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot, homeStart } from './shots.js';

const STEP = 1 / 60;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? CONFIG.seed) || CONFIG.seed;
const SHOT_MODE = shotName !== null;

const canvasHost = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
canvasHost.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);
const world = createWorld(seed);
const aircraft = createAircraft();
world.scene.add(aircraft.group);

const hud = createHud(document);
const input = createInput(renderer.domElement);
const audio = createAudio();

const titleEl = document.getElementById('title-screen');
const endEl = document.getElementById('end-screen');
const pauseEl = document.getElementById('pause-screen');
const hudEl = document.getElementById('hud');
const missionCards = document.querySelectorAll('.mission-card');

let screen = 'title'; // title | play | pause | end
let mission = createMission('rings');
let flight = createFlight(homeStart());
let cameraMode = 'chase'; // chase | cockpit
let cameraPos = new THREE.Vector3(0, 60, 200);
let time = 0;
let endTitle = '';
let endLines = [];

function selectMission(id) {
  mission = createMission(id);
  for (const card of missionCards) {
    card.classList.toggle('selected', card.dataset.mission === id);
  }
  document.getElementById('title-brief').textContent = MISSIONS[id].brief;
  document.getElementById('title-tagline').textContent = MISSIONS[id].tagline;
}

function startMission() {
  flight = createFlight(homeStart());
  mission = createMission(mission.state.id);
  screen = 'play';
  titleEl.classList.add('hidden');
  endEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  hud.showMessage(`${mission.def.name} — ${mission.def.tagline}`, 5);
  audio.unlock();
}

function showEnd(title, lines) {
  screen = 'end';
  endTitle = title;
  endLines = lines;
  document.getElementById('end-title').textContent = title;
  document.getElementById('end-lines').innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
  endEl.classList.remove('hidden');
  hudEl.classList.add('hidden');
}

function endStats() {
  return [
    `Score: <b>${mission.state.score}</b>`,
    `Time: <b>${Math.round(mission.state.elapsed)}s</b> &nbsp; Distance: <b>${(flight.distance / 1000).toFixed(1)} km</b>`,
    `Landings: <b>${mission.state.landings}</b> &nbsp; Softest: <b>${Math.round(mission.state.softestLanding * 100)}%</b> &nbsp; Damage: <b>${Math.round(flight.damage)}%</b>`,
  ];
}

function updateRingColours() {
  const showRings = mission.state.id === 'rings' && !mission.state.done;
  world.ringMeshes.forEach((ring, index) => {
    ring.visible = showRings || index < mission.state.ringsPassed;
    const torus = ring.children[0];
    const inner = ring.children[1];
    if (index < mission.state.ringsPassed) {
      torus.material.color.set(0x2aff66);
      inner.material.color.set(0xd8ffe6);
    } else if (index === mission.state.ringIndex && showRings) {
      torus.material.color.set(0xffb020);
      inner.material.color.set(0xfff2c0);
    } else {
      torus.material.color.set(0x5a6b7d);
      inner.material.color.set(0x8a99aa);
    }
  });
}

function updateCamera(dt) {
  const fwd = forwardVector(flight);
  const fwdV = new THREE.Vector3(fwd.x, fwd.y, fwd.z);
  const planePos = new THREE.Vector3(flight.x, flight.y, flight.z);
  if (screen === 'title') {
    // Slow orbit around the parked Courier on the home strip.
    const angle = time * 0.12;
    camera.position.set(
      homeStart().x + Math.sin(angle) * 26,
      homeStart().y + 9,
      homeStart().z + Math.cos(angle) * 26,
    );
    camera.lookAt(planePos.x, planePos.y + 1, planePos.z);
    return;
  }
  if (cameraMode === 'cockpit') {
    aircraft.group.visible = false;
    const eye = planePos.clone().addScaledVector(fwdV, 1.6).add(new THREE.Vector3(0, 1.05, 0));
    camera.position.copy(eye);
    camera.lookAt(planePos.clone().addScaledVector(fwdV, 40).add(new THREE.Vector3(0, 1, 0)));
    return;
  }
  aircraft.group.visible = true;
  const desired = planePos.clone().addScaledVector(fwdV, -13.5).add(new THREE.Vector3(0, 3.6, 0));
  // A touch of side offset turns the chase view into a three-quarter view,
  // so the wings and livery read instead of a flat tail-on silhouette.
  const right = new THREE.Vector3(Math.cos(flight.heading), 0, Math.sin(flight.heading));
  desired.addScaledVector(right, 2.6);
  const ground = world.heightAt(desired.x, desired.z) + 2.2;
  if (desired.y < ground) desired.y = ground;
  const k = 1 - Math.exp(-dt * 5.5);
  cameraPos.lerp(desired, k);
  camera.position.copy(cameraPos);
  camera.lookAt(planePos.clone().addScaledVector(fwdV, 22).add(new THREE.Vector3(0, 1.2, 0)));
}

function step(dt) {
  const events = stepFlight(flight, input.read(), dt, world);
  const sounds = mission.update(dt, flight, events);
  for (const sound of sounds) {
    if (sound === 'ring') audio.ring();
    else if (sound === 'pickup') audio.pickup();
    else if (sound === 'thud') audio.thud();
    else if (sound === 'crash') audio.crash();
    else if (sound === 'fanfare') audio.fanfare();
  }
  if (mission.state.done && screen === 'play') {
    showEnd('Sortie complete!', [`${mission.state.message}`, ...endStats()]);
  } else if (mission.state.failed && screen === 'play') {
    showEnd(flight.crashed ? 'The Courier is down.' : 'Sortie failed.', [mission.state.message, ...endStats()]);
  }
  updateRingColours();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - (frame.last ?? now)) / 1000);
  frame.last = now;
  time += dt;

  const actions = input.pollActions();
  if (actions.has('mute')) {
    const muted = audio.setMuted(!audio.isMuted());
    hud.showMessage(muted ? 'Sound off (M to turn back on)' : 'Sound on', 2);
  }
  if (actions.has('camera') && screen === 'play') {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    hud.showMessage(cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', 2);
  }
  if (actions.has('pause') && (screen === 'play' || screen === 'pause')) {
    if (screen === 'play') {
      screen = 'pause';
      pauseEl.classList.remove('hidden');
    } else {
      screen = 'play';
      pauseEl.classList.add('hidden');
    }
  }
  if (actions.has('restart') && screen !== 'title') startMission();
  if (screen === 'title') {
    if (actions.has('mission1')) selectMission('rings');
    if (actions.has('mission2')) selectMission('hop');
    if (actions.has('mission3')) selectMission('dash');
    if (actions.has('confirm')) startMission();
  }
  if (screen === 'end' && actions.has('confirm')) startMission();

  if (screen === 'play' && !SHOT_MODE) {
    // Fixed-step physics so the flight feels the same at any frame rate.
    // (In shot mode the scene is already staged — the frame is frozen.)
    let accumulator = (frame.acc ?? 0) + dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      step(STEP);
      accumulator -= STEP;
      steps += 1;
      if (screen !== 'play') break;
    }
    frame.acc = accumulator;
  }

  world.update(dt, time);
  aircraft.update(flight, dt);
  updateCamera(dt);
  // Keep the sun's shadow frustum over the plane.
  world.sun.position.set(flight.x + 500, flight.y + 700, flight.z + 300);
  world.sun.target.position.set(flight.x, flight.y, flight.z);
  world.sun.target.updateMatrixWorld();
  if (screen !== 'title') hud.update(flight, mission, time);
  audio.update(flight.throttle, flight.speed, screen === 'play' && !flight.grounded);
  renderer.render(world.scene, camera);
}

// --- Wiring ---------------------------------------------------------------
for (const card of missionCards) {
  card.addEventListener('click', () => {
    selectMission(card.dataset.mission);
    audio.unlock();
  });
  card.addEventListener('dblclick', () => startMission());
}
document.getElementById('start-button').addEventListener('click', () => startMission());
document.getElementById('restart-button').addEventListener('click', () => startMission());
document.getElementById('title-button').addEventListener('click', () => {
  screen = 'title';
  endEl.classList.add('hidden');
  hudEl.classList.add('hidden');
  titleEl.classList.remove('hidden');
  flight = createFlight(homeStart());
  mission = createMission(mission.state.id);
});
window.addEventListener('keydown', () => audio.unlock(), { once: true });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

selectMission('rings');

if (SHOT_MODE) {
  // Deterministic scene: stage the flight, hide the menus, render one frame
  // and announce readiness for the screenshot tool.
  const staged = stageShot(shotName, world, (start) => createFlight(start));
  flight = staged.flight;
  mission = staged.mission;
  screen = staged.screen === 'title' ? 'title' : 'play';
  if (screen === 'title') {
    titleEl.classList.remove('hidden');
    hudEl.classList.add('hidden');
  } else {
    titleEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
  }
  updateRingColours();
  world.update(0, 8);
  aircraft.update(flight, 0);
  updateCamera(1);
  hud.update(flight, mission, 8);
  renderer.render(world.scene, camera);
  document.title = 'SHOT READY';
  // Keep rendering so a slow compositor still gets a fresh frame.
  requestAnimationFrame(frame);
} else {
  requestAnimationFrame(frame);
}
