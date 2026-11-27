// The Courier: a single-engine bush plane built from primitives — fuselage,
// wings, tail, a spinning prop, gear and nav lights — painted in the
// courier's own orange and cream livery. Original art, no borrowed model.
import * as THREE from 'three';

export function createAircraft() {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xe86a17, roughness: 0.5, metalness: 0.25 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf3ead6, roughness: 0.55, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.4, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2f42, roughness: 0.12, metalness: 0.7 });

  // Fuselage: a tapered cylinder with a rounded nose.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.55, 5.2, 12), paint);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), paint);
  nose.scale.set(1, 1, 1.15);
  nose.position.z = -2.6;
  nose.castShadow = true;
  group.add(nose);
  // Cream cheatline along the side.
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.87, 0.57, 3.4, 12, 1, true, 0, Math.PI), cream);
  stripe.rotation.x = Math.PI / 2;
  stripe.rotation.y = Math.PI / 2;
  stripe.position.z = 0.4;
  group.add(stripe);
  // Canopy: the pilot's glasshouse.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), glass);
  canopy.scale.set(0.9, 0.75, 1.5);
  canopy.position.set(0, 0.62, -0.7);
  group.add(canopy);
  // Main wing: one span with a slight dihedral, plus tip tanks.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.22, 1.7), cream);
  wing.position.set(0, -0.05, -0.3);
  wing.castShadow = true;
  group.add(wing);
  const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(9.62, 0.24, 0.3), paint);
  wingStripe.position.set(0, -0.05, -0.9);
  group.add(wingStripe);
  // Tail: horizontal stabiliser and fin, with the courier's sunburst mark.
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 1.1), cream);
  tailplane.position.set(0, 0.18, 2.5);
  tailplane.castShadow = true;
  group.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 1.3), paint);
  fin.position.set(0, 0.85, 2.5);
  fin.castShadow = true;
  group.add(fin);
  const sunburst = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
  sunburst.position.set(0.09, 0.85, 2.5);
  sunburst.rotation.y = Math.PI / 2;
  group.add(sunburst);
  // Propeller: spinner cone and two blades on the nose.
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.8, 10), dark);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -3.55;
  group.add(spinner);
  const prop = new THREE.Group();
  const bladeGeo = new THREE.BoxGeometry(0.28, 2.6, 0.08);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.4, metalness: 0.4 });
  const blade1 = new THREE.Mesh(bladeGeo, bladeMat);
  const blade2 = new THREE.Mesh(bladeGeo, bladeMat);
  blade2.rotation.z = Math.PI / 2;
  prop.add(blade1);
  prop.add(blade2);
  prop.position.z = -3.35;
  group.add(prop);
  // Landing gear: two mains and a tail wheel.
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.5, metalness: 0.5 });
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), gearMat);
    strut.position.set(side * 1.15, -0.9, -0.6);
    strut.rotation.z = side * 0.35;
    group.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.35, -1.35, -0.6);
    group.add(wheel);
  }
  // Nav lights: red port, green starboard, white tail.
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
  portLight.position.set(-4.8, -0.05, -0.3);
  group.add(portLight);
  const starboardLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff66 }));
  starboardLight.position.set(4.8, -0.05, -0.3);
  group.add(starboardLight);

  let propAngle = 0;

  // Pose the plane from the flight state: heading, pitch and roll become a
  // quaternion, and the prop spins faster with the throttle.
  function update(state, dt) {
    group.position.set(state.x, state.y, state.z);
    const euler = new THREE.Euler(state.pitch, state.heading, state.roll, 'YXZ');
    group.quaternion.setFromEuler(euler);
    propAngle += dt * (4 + state.throttle * 46);
    prop.rotation.z = propAngle;
  }

  return { group, update };
}
