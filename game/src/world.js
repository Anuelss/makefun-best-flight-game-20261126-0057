// The world: three islands in a blue sea, a sky that gradients into haze,
// runways, glowing rings and drifting clouds — all built from a seed, all
// procedural, so the game ships no image or model files at all.
import * as THREE from 'three';
import { CONFIG, STRIPS, RING_COURSE } from './config.js';
import { makeNoise2D, mulberry32 } from './random.js';

const ISLANDS = [
  { x: 0, z: 0, radius: 1500, peak: 260 },
  { x: 1750, z: 850, radius: 800, peak: 150 },
  { x: -1250, z: -1450, radius: 850, peak: 190 },
];

function stripLocal(strip, x, z) {
  const dx = x - strip.x;
  const dz = z - strip.z;
  // Along-strip axis (u) follows the strip heading; across-strip axis (v) is 90° off.
  // Forward for heading h is (sin h, -cos h), so along = dx*sin h - dz*cos h.
  return { u: dx * Math.sin(strip.heading) - dz * Math.cos(strip.heading), v: dx * Math.cos(strip.heading) + dz * Math.sin(strip.heading) };
}

export function createWorld(seed) {
  const noise = makeNoise2D(seed);
  const rand = mulberry32(seed + 7);

  // --- Height field -------------------------------------------------------
  // Island mask: smooth falloff from each island centre, so the sea floor
  // stays low and the beaches read as beaches.
  function islandMask(x, z) {
    let m = 0;
    for (const island of ISLANDS) {
      const d = Math.hypot(x - island.x, z - island.z) / island.radius;
      const fall = Math.max(0, 1 - d * d);
      m = Math.max(m, fall * fall);
    }
    return m;
  }

  function rawHeight(x, z) {
    const mask = islandMask(x, z);
    if (mask <= 0) return -14; // sea floor
    const hills = noise(x * 0.0016, z * 0.0016, 4) * 0.5 + 0.5;
    const detail = noise(x * 0.008 + 40, z * 0.008 + 40, 2) * 0.5 + 0.5;
    const island = ISLANDS.reduce((best, isl) => {
      const d = Math.hypot(x - isl.x, z - isl.z) / isl.radius;
      return d < 1 ? Math.max(best, isl.peak * (1 - d * d)) : best;
    }, 0);
    return -14 + mask * (6 + hills * island * 0.55 + detail * 14) + island * 0.35;
  }

  // Runways are flattened: blend the terrain toward the strip altitude
  // inside the strip rectangle, with a wide, gentle apron around it — the
  // approach corridor stays a valley, not a wall of hills.
  function heightAt(x, z) {
    let h = rawHeight(x, z);
    for (const strip of STRIPS) {
      const { u, v } = stripLocal(strip, x, z);
      const au = Math.abs(u);
      const av = Math.abs(v);
      if (au < strip.length / 2 + 300 && av < strip.width / 2 + 150) {
        const edgeU = Math.max(0, (au - strip.length / 2) / 300);
        const edgeV = Math.max(0, (av - strip.width / 2) / 150);
        const edge = Math.min(1, Math.max(edgeU, edgeV));
        const blend = 1 - edge * edge * (3 - 2 * edge);
        h = h * (1 - blend) + strip.altitude * blend;
      }
    }
    return h;
  }

  function stripAt(x, z) {
    for (const strip of STRIPS) {
      const { u, v } = stripLocal(strip, x, z);
      if (Math.abs(u) <= strip.length / 2 && Math.abs(v) <= strip.width / 2) return strip;
    }
    return null;
  }

  // --- Three.js scene -----------------------------------------------------
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbfd9e8, 900, 4200);

  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3d6b35, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.9);
  sun.position.set(1200, 1600, 600);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -260;
  sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260;
  sun.shadow.camera.bottom = -260;
  sun.shadow.camera.far = 4200;
  scene.add(sun);
  scene.add(sun.target);

  // Sky dome: a gradient shader, horizon haze to zenith blue.
  const skyGeo = new THREE.SphereGeometry(6000, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f6fb8) },
      mid: { value: new THREE.Color(0x8ec6e8) },
      low: { value: new THREE.Color(0xdfeef5) },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low;' +
      'void main(){ float h = normalize(vP).y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.65, h)) : mix(low, mid, smoothstep(-0.08, 0.12, h)); gl_FragColor = vec4(c, 1.0); }',
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Sun disc.
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(180, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff6c9, fog: false }),
  );
  sunDisc.position.set(2600, 2100, -3200);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);

  // Ocean: one big plane, slightly transparent so the shallows glow.
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(11000, 11000),
    new THREE.MeshPhongMaterial({ color: 0x1e6f9f, transparent: true, opacity: 0.94, shininess: 90, specular: 0x88bbcc }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = 0;
  ocean.receiveShadow = true;
  scene.add(ocean);

  // Terrain: displaced plane with vertex colours by height — sand, grass,
  // rock, then pale peaks — so the islands read from any altitude.
  const size = CONFIG.worldSize;
  const segments = 180;
  const terrainGeo = new THREE.PlaneGeometry(size, size, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  const sand = new THREE.Color(0xd9c28a);
  const grass = new THREE.Color(0x4f9440);
  const forest = new THREE.Color(0x2e6b2e);
  const rock = new THREE.Color(0x8d8272);
  const peak = new THREE.Color(0xe8e4da);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    if (h < 3) tmp.copy(sand);
    else if (h < 60) tmp.copy(grass).lerp(forest, Math.min(1, (h - 25) / 40));
    else if (h < 150) tmp.copy(forest).lerp(rock, (h - 60) / 90);
    else tmp.copy(rock).lerp(peak, Math.min(1, (h - 150) / 90));
    // A whisper of noise so the colour bands do not look painted on.
    const jitter = 0.92 + 0.16 * (0.5 + 0.5 * noise(x * 0.02, z * 0.02, 2));
    colours[i * 3] = tmp.r * jitter;
    colours[i * 3 + 1] = tmp.g * jitter;
    colours[i * 3 + 2] = tmp.b * jitter;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  // --- Runways ------------------------------------------------------------
  const stripMeshes = [];
  for (const strip of STRIPS) {
    const group = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(strip.length, strip.width),
      new THREE.MeshLambertMaterial({ color: 0x3c4148 }),
    );
    pad.rotation.x = -Math.PI / 2;
    // The plane's long axis must run along the strip heading (sin h, -cos h).
    pad.rotation.z = Math.PI / 2 - strip.heading;
    pad.position.set(strip.x, strip.altitude + 0.15, strip.z);
    pad.receiveShadow = true;
    group.add(pad);
    // Centreline dashes.
    const dashGeo = new THREE.PlaneGeometry(18, 1.6);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f0 });
    for (let d = -strip.length / 2 + 30; d < strip.length / 2 - 20; d += 46) {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.rotation.z = Math.PI / 2 - strip.heading;
      const along = d;
      dash.position.set(
        strip.x + Math.sin(strip.heading) * along,
        strip.altitude + 0.3,
        strip.z - Math.cos(strip.heading) * along,
      );
      group.add(dash);
    }
    // Threshold bars and a windsock so the strip reads from the air.
    const sockPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 9, 6),
      new THREE.MeshLambertMaterial({ color: 0xdddddd }),
    );
    sockPole.position.set(strip.x + 22, strip.altitude + 4.5, strip.z + 18);
    group.add(sockPole);
    const sock = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 4.5, 8),
      new THREE.MeshLambertMaterial({ color: 0xff7a1a }),
    );
    sock.rotation.z = Math.PI / 2;
    sock.position.set(strip.x + 24.5, strip.altitude + 8.6, strip.z + 18);
    group.add(sock);
    scene.add(group);
    stripMeshes.push(group);
  }

  // --- Rings --------------------------------------------------------------
  const ringMeshes = RING_COURSE.map((ring, index) => {
    const group = new THREE.Group();
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(13, 1.1, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0xffb020 }),
    );
    group.add(torus);
    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(13, 0.35, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xfff2c0 }),
    );
    group.add(inner);
    // A small number board floating above the ring, so the order is obvious.
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: 0x111418, transparent: true, opacity: 0.0 }),
    );
    board.position.y = 20;
    group.add(board);
    group.position.set(ring.x, ring.y, ring.z);
    group.userData.index = index;
    scene.add(group);
    return group;
  });

  // --- Clouds -------------------------------------------------------------
  const clouds = [];
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 26; i += 1) {
    const group = new THREE.Group();
    const puffs = 3 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p += 1) {
      const s = 26 + rand() * 42;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
      puff.scale.y = 0.42;
      puff.position.set((rand() - 0.5) * 90, (rand() - 0.5) * 8, (rand() - 0.5) * 40);
      group.add(puff);
    }
    group.position.set((rand() - 0.5) * 4800, 320 + rand() * 260, (rand() - 0.5) * 4800);
    group.userData.drift = 1.5 + rand() * 2.5;
    scene.add(group);
    clouds.push(group);
  }

  // --- Scenery: palms near the strips and a lighthouse on the home shore --
  const palmMat = new THREE.MeshLambertMaterial({ color: 0x2f6b2a });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a38 });
  for (const strip of STRIPS) {
    for (let i = 0; i < 14; i += 1) {
      const angle = rand() * Math.PI * 2;
      const dist = strip.width / 2 + 18 + rand() * 90;
      const px = strip.x + Math.cos(angle) * dist;
      const pz = strip.z + Math.sin(angle) * dist;
      const py = heightAt(px, pz);
      if (py < 4) continue;
      const palm = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 11, 6), trunkMat);
      trunk.position.y = 5.5;
      palm.add(trunk);
      for (let f = 0; f < 5; f += 1) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(1.4, 7, 5), palmMat);
        frond.position.y = 11.5;
        frond.rotation.z = 0.9 + f * 0.35;
        frond.rotation.y = (f / 5) * Math.PI * 2;
        palm.add(frond);
      }
      palm.position.set(px, py, pz);
      palm.rotation.y = rand() * Math.PI * 2;
      scene.add(palm);
    }
  }
  const lighthouse = new THREE.Group();
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(3, 4.5, 26, 10),
    new THREE.MeshLambertMaterial({ color: 0xf2ede2 }),
  );
  tower.position.y = 13;
  lighthouse.add(tower);
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe9a0 }),
  );
  lamp.position.y = 27;
  lighthouse.add(lamp);
  lighthouse.position.set(240, heightAt(240, -420), -420);
  scene.add(lighthouse);

  function update(dt, time) {
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.drift * dt;
      if (cloud.position.x > 2600) cloud.position.x = -2600;
    }
    // Rings gently pulse so the next one catches the eye.
    for (const ring of ringMeshes) {
      const s = 1 + 0.05 * Math.sin(time * 2.4 + ring.userData.index);
      ring.scale.setScalar(s);
    }
    lamp.material.color.setHSL(0.12, 0.9, 0.6 + 0.25 * Math.sin(time * 2));
  }

  return { scene, sun, heightAt, stripAt, ringMeshes, update };
}
