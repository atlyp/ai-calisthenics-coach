// Rotatable 3D skeleton replay of a recorded rep (three.js, loaded on demand).
import { SKELETON, LM } from '../landmarks.js';
import { frameAt, unpackWorld } from '../recorder.js';

const JOINTS = [...new Set(SKELETON.flat()), LM.NOSE];

/**
 * Mounts a replay into `container`. Returns a controller:
 *   { setSpeed(x), toggle(), seek(fraction), dispose(), get playing, get time }
 */
export async function mountReplay(container, clip, { onTime, showBar = true } = {}) {
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');

  const width = container.clientWidth || 360;
  const height = container.clientHeight || 420;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(width, height);
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d10);
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(2, 4, 3);
  scene.add(sun);

  // Frame the whole clip: bounds over all frames.
  const worlds = clip.frames.map(unpackWorld);
  const ys = worlds.flatMap((w) => JOINTS.map((j) => w[j]?.y).filter(Number.isFinite));
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const midY = (minY + maxY) / 2;

  const grid = new THREE.GridHelper(4, 16, 0x2a313b, 0x1a1f26);
  grid.position.y = minY - 0.05;
  scene.add(grid);

  // The bar, at the hands' height in the first frame.
  const w0 = worlds[0];
  const barY = Math.max(w0[LM.LEFT_WRIST].y, w0[LM.RIGHT_WRIST].y) + 0.03;
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 1.6, 16),
    new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.8, roughness: 0.3 }),
  );
  bar.rotation.z = Math.PI / 2;
  bar.position.set((w0[LM.LEFT_WRIST].x + w0[LM.RIGHT_WRIST].x) / 2, barY, (w0[LM.LEFT_WRIST].z + w0[LM.RIGHT_WRIST].z) / 2);
  if (showBar) scene.add(bar);

  const boneMat = new THREE.MeshStandardMaterial({ color: 0x3ee6a8, roughness: 0.5 });
  const jointMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xdde3ea, roughness: 0.6 });
  const boneGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 12);
  const jointGeo = new THREE.SphereGeometry(0.035, 16, 12);
  const addMesh = (geo, mat) => {
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);
    return mesh;
  };
  const bones = SKELETON.map(() => addMesh(boneGeo, boneMat));
  const joints = JOINTS.map(() => addMesh(jointGeo, jointMat));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 18), headMat);
  scene.add(head);

  const up = new THREE.Vector3(0, 1, 0);
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), dir = new THREE.Vector3();

  function pose(world) {
    SKELETON.forEach(([i, j], k) => {
      va.set(world[i].x, world[i].y, world[i].z);
      vb.set(world[j].x, world[j].y, world[j].z);
      dir.subVectors(vb, va);
      const len = dir.length();
      const m = bones[k];
      m.position.copy(va).addScaledVector(dir, 0.5);
      m.scale.set(1, Math.max(len, 1e-4), 1);
      if (len > 1e-6) m.quaternion.setFromUnitVectors(up, dir.normalize());
    });
    JOINTS.forEach((j, k) => joints[k].position.set(world[j].x, world[j].y, world[j].z));
    const n = world[LM.NOSE];
    const sh = { x: (world[LM.LEFT_SHOULDER].x + world[LM.RIGHT_SHOULDER].x) / 2, y: (world[LM.LEFT_SHOULDER].y + world[LM.RIGHT_SHOULDER].y) / 2 };
    head.position.set(n.x, (n.y + Math.max(n.y, sh.y + 0.18)) / 2 + 0.02, n.z);
  }

  camera.position.set(1.8, midY + 0.5, 3.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(bar.position.x, midY + 0.12, 0);
  controls.enableDamping = true;
  controls.update();

  let speed = 0.5;
  let playing = true;
  let time = 0;
  let last = performance.now();
  let raf = 0;

  function render(now) {
    raf = requestAnimationFrame(render);
    const dt = Math.min(100, now - last);
    last = now;
    if (playing) {
      time += dt * speed;
      if (time > clip.durationMs + 400) time = 0; // brief pause at the end, then loop
    }
    pose(unpackWorld(frameAt(clip, time)));
    controls.update();
    renderer.render(scene, camera);
    onTime?.(Math.min(1, time / clip.durationMs));
  }
  raf = requestAnimationFrame(render);

  return {
    get playing() { return playing; },
    get time() { return time; },
    setSpeed(x) { speed = x; },
    toggle() { playing = !playing; return playing; },
    seek(fraction) { time = fraction * clip.durationMs; },
    dispose() {
      cancelAnimationFrame(raf);
      controls.dispose();
      renderer.dispose();
      container.replaceChildren();
    },
  };
}
