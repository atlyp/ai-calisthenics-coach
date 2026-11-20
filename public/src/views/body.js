// 3D mannequin whose muscle groups light up with training heat (three.js).
// Built from simple primitives so there are no model files to download.
import { MUSCLES, heatColor } from '../muscles.js';

// Skeleton anchor points (metres, y up, facing +z).
const P = {
  head: [0, 1.68, 0],
  neckTop: [0, 1.57, 0],
  neckBase: [0, 1.49, 0],
  chestTop: [0, 1.42, 0],
  waist: [0, 1.05, 0],
  shoulder: [0.19, 1.46, 0],
  elbow: [0.25, 1.18, 0],
  wrist: [0.29, 0.93, 0.02],
  hip: [0.09, 0.95, 0],
  knee: [0.1, 0.52, 0.01],
  ankle: [0.1, 0.1, 0],
};

const mirror = ([x, y, z], side) => [x * side, y, z];
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** Muscle blobs: [muscle, position, scale, {tilt segment for limbs}] per side. */
function muscleBlobs(side) {
  const sh = mirror(P.shoulder, side), el = mirror(P.elbow, side), wr = mirror(P.wrist, side);
  const hp = mirror(P.hip, side), kn = mirror(P.knee, side), an = mirror(P.ankle, side);
  const off = (p, dz) => [p[0], p[1], p[2] + dz];
  return [
    ['chest', [0.075 * side, 1.36, 0.095], [0.08, 0.055, 0.03]],
    ['obliques', [0.13 * side, 1.15, 0.06], [0.035, 0.1, 0.05]],
    ['front_delts', [0.19 * side, 1.46, 0.04], [0.05, 0.05, 0.04]],
    ['rear_delts', [0.19 * side, 1.46, -0.04], [0.05, 0.05, 0.04]],
    ['lats', [0.1 * side, 1.25, -0.085], [0.075, 0.15, 0.035], { rotZ: 0.25 * side }],
    ['biceps', off(lerp(sh, el, 0.55), 0.035), [0.036, 0.1, 0.03], { seg: [sh, el] }],
    ['triceps', off(lerp(sh, el, 0.5), -0.035), [0.038, 0.11, 0.032], { seg: [sh, el] }],
    ['forearms', lerp(el, wr, 0.4), [0.045, 0.1, 0.042], { seg: [el, wr] }],
    ['glutes', [0.075 * side, 0.93, -0.085], [0.075, 0.08, 0.05]],
    ['hip_flexors', [0.085 * side, 0.89, 0.07], [0.04, 0.06, 0.03]],
    ['quads', off(lerp(hp, kn, 0.5), 0.045), [0.062, 0.17, 0.042], { seg: [hp, kn] }],
    ['hamstrings', off(lerp(hp, kn, 0.5), -0.045), [0.058, 0.16, 0.04], { seg: [hp, kn] }],
    ['calves', off(lerp(kn, an, 0.3), -0.04), [0.045, 0.1, 0.035], { seg: [kn, an] }],
  ];
}

const CENTER_BLOBS = [
  ['abs', [0, 1.17, 0.105], [0.065, 0.13, 0.025]],
  ['traps', [0, 1.45, -0.06], [0.13, 0.07, 0.03]],
  ['traps', [0, 1.52, -0.03], [0.07, 0.05, 0.03]],
];

/** Builds the mannequin. Returns {group, setHeat(heatMap)}. */
export function createBody(THREE) {
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x3a424e, roughness: 0.85 });
  const V = (p) => new THREE.Vector3(...p);
  const up = new THREE.Vector3(0, 1, 0);

  const add = (mesh) => (group.add(mesh), mesh);
  const capsule = (a, b, r, mat = skin) => {
    const va = V(a), vb = V(b);
    const dir = vb.clone().sub(va);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, dir.length(), 6, 14), mat);
    m.position.copy(va).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    return add(m);
  };
  const sphereGeo = new THREE.SphereGeometry(1, 24, 16);

  // Base body.
  add(new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 18), skin)).position.set(...P.head);
  capsule(P.neckBase, P.neckTop, 0.05);
  const torso = capsule(P.waist, P.chestTop, 0.15);
  torso.scale.set(1.2, 1, 0.75);
  const pelvis = add(new THREE.Mesh(sphereGeo, skin));
  pelvis.position.set(0, 0.97, 0);
  pelvis.scale.set(0.17, 0.1, 0.11);
  for (const s of [-1, 1]) {
    capsule(mirror(P.shoulder, s), mirror(P.elbow, s), 0.045);
    capsule(mirror(P.elbow, s), mirror(P.wrist, s), 0.036);
    capsule(mirror(P.hip, s), mirror(P.knee, s), 0.068);
    capsule(mirror(P.knee, s), mirror(P.ankle, s), 0.048);
    const foot = add(new THREE.Mesh(sphereGeo, skin));
    foot.position.set(...mirror([0.1, 0.05, 0.06], s));
    foot.scale.set(0.045, 0.035, 0.1);
  }

  // Muscles: one material per muscle so they colour together.
  const mats = {};
  for (const id of Object.keys(MUSCLES)) {
    mats[id] = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
  }
  const blobs = [...CENTER_BLOBS, ...muscleBlobs(-1), ...muscleBlobs(1)];
  for (const [id, pos, scale, opts = {}] of blobs) {
    const m = add(new THREE.Mesh(sphereGeo, mats[id]));
    m.position.set(...pos);
    m.scale.set(...scale);
    m.userData.muscle = id;
    if (opts.rotZ) m.rotation.z = opts.rotZ;
    if (opts.seg) {
      const [a, b] = opts.seg;
      m.rotation.z = Math.atan2(b[0] - a[0], a[1] - b[1]);
    }
  }

  function setHeat(heat = {}) {
    for (const [id, mat] of Object.entries(mats)) {
      const h = heat[id] ?? 0;
      const [r, g, b] = heatColor(h);
      mat.color.setRGB(r, g, b);
      mat.emissive.setRGB(r * h * 0.45, g * h * 0.45, b * h * 0.45);
    }
  }
  setHeat({});
  return { group, setHeat };
}

/**
 * Renders the body into `container`.
 * @returns {Promise<{setHeat(map), canvas, dispose()}>}
 */
export async function mountBodyView(container, { heat = {}, autoRotate = true, interactive = true, maxFps = 60 } = {}) {
  const THREE = await import('three');
  const width = container.clientWidth || 300;
  const height = container.clientHeight || 400;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(width, height);
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 20);
  camera.position.set(0, 1.0, 3.6);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a2230, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(1.5, 3, 2.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.8);
  rim.position.set(-2, 2, -2.5);
  scene.add(rim);

  const body = createBody(THREE);
  body.setHeat(heat);
  scene.add(body.group);

  let controls = null;
  if (interactive) {
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enablePan = false;
    controls.minDistance = 1.5;
    controls.maxDistance = 6;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.6;
    controls.enableDamping = true;
    controls.update();
  } else {
    camera.lookAt(0, 0.95, 0);
  }

  let raf = 0;
  let last = 0;
  const minDt = 1000 / maxFps;
  function render(now) {
    raf = requestAnimationFrame(render);
    if (now - last < minDt) return;
    last = now;
    if (controls) controls.update();
    else if (autoRotate) body.group.rotation.y += 0.02;
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(render);

  return {
    canvas: renderer.domElement,
    setHeat: body.setHeat,
    /** Face the camera at the back or front (most pulling muscles are on the back). */
    face(side) {
      if (!controls) return;
      const d = camera.position.distanceTo(controls.target);
      camera.position.set(0, 1.05, side === 'back' ? -d : d);
      controls.update();
    },
    dispose() {
      cancelAnimationFrame(raf);
      controls?.dispose();
      renderer.dispose();
      container.replaceChildren();
    },
  };
}
