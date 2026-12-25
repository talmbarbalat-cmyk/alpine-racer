// Scenery and effects: reflections, grass that follows you, mountains, water, particles, auto quality.
'use strict';

// reflections and soft sky light for every surface, taken from the sky itself
{
  const env = new THREE.Scene(), dome = makeSky(); dome.scale.setScalar(0.1); env.add(dome);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial({ color: lin(0x5f7a3a), side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -3; env.add(floor);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.02).texture;
}

// snow-capped mountains on the horizon
{
  const parts = [];
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2, r = rnd(330, 390), h = rnd(45, 105), w = rnd(45, 75), x = Math.cos(a) * r, z = Math.sin(a) * r, turn = rnd(0, 7);
    parts.push([jitter(new THREE.ConeGeometry(1, 1, 9, 5), 0.12), i % 2 ? 0x6d86a6 : 0x7c94b0, at(x, h / 2 - 8, z, w, h, w, 0, turn)]);
    if (h > 70) parts.push([new THREE.ConeGeometry(1, 1, 9), 0xeef4fb, at(x, h * 0.86 - 8, z, w * 0.29, h * 0.29, w * 0.29, 0, turn)]);
  }
  scene.add(new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
}

// thick grass in a patch around the camera, swaying in the wind
const GRASS_STEP = 0.85, GRASS_N = 72;
const tuft = (() => {
  const pos = [], col = [], nor = [], base = lin(0x6c9c36), tip = lin(0xb6d866);
  for (let k = 0; k < 7; k++) {
    const x = rnd(-0.35, 0.35), z = rnd(-0.35, 0.35), a = rnd(0, 7), w = 0.035, h = rnd(0.13, 0.3), lx = rnd(-0.12, 0.12), lz = rnd(-0.12, 0.12);
    pos.push(x - Math.cos(a) * w, 0, z - Math.sin(a) * w, x + Math.cos(a) * w, 0, z + Math.sin(a) * w, x + lx, h, z + lz);
    const n = pos.length; pos.push(...pos.slice(n - 6, n - 3), ...pos.slice(n - 9, n - 6), ...pos.slice(n - 3, n));
    for (const c of [base, base, tip, base, base, tip]) { col.push(c.r, c.g, c.b); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
})();
const grass = new THREE.InstancedMesh(tuft, windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.22), GRASS_N * GRASS_N);
grass.frustumCulled = false; grass.receiveShadow = true; scene.add(grass);
let grassAt = '';
const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function updateGrass(p) {
  const ci = Math.round(p.x / GRASS_STEP / 6) * 6, cj = Math.round(p.z / GRASS_STEP / 6) * 6, key = ci + ',' + cj;
  if (key === grassAt) return; grassAt = key;
  let n = 0;
  for (let i = ci - GRASS_N / 2; i < ci + GRASS_N / 2; i++) for (let j = cj - GRASS_N / 2; j < cj + GRASS_N / 2; j++) {
    const r = hash(i, j), x = (i + r) * GRASS_STEP, z = (j + hash(j, i)) * GRASS_STEP;
    const bare = Math.abs(x) > MAP || Math.abs(z) > MAP || TOWNS.some(([a, b]) => Math.abs(x - a) < 22 && Math.abs(z - b) < 20) || onRoad(x, z);
    const k = bare ? 0 : 0.65 + r * 0.7;
    grass.setMatrixAt(n++, at(x, 0, z, k, k, k, 0, r * 20, 0));
  }
  grass.instanceMatrix.needsUpdate = true;
}
function onRoad(x, z) {
  return TOWNS.slice(1).some(([tx, tz]) => { const t = clamp((x * tx + z * tz) / (tx * tx + tz * tz), 0, 1); return Math.hypot(x - tx * t, z - tz * t) < 2.8; });
}

// particles: muzzle flashes, hit chips, smashed-wall debris
const bits = [];
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd870, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
function burst(p, color, n, speed, size) {
  if (bits.length > 160 || camera.position.distanceTo(p) > 90) return;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(G.box, mat(color)); m.position.copy(p); m.scale.setScalar(rnd(0.5, 1.5) * size); m.rotation.set(rnd(0, 3), rnd(0, 3), 0); scene.add(m);
    bits.push({ m, t: rnd(0.35, 0.8), v: new THREE.Vector3(rnd(-1, 1), rnd(0, 1.4), rnd(-1, 1)).multiplyScalar(speed), g: 16 });
  }
}
function flash(p) {
  if (camera.position.distanceTo(p) > 90) return;
  const m = new THREE.Mesh(G.blob, flashMat); m.position.copy(p); m.scale.setScalar(rnd(0.14, 0.24)); scene.add(m);
  bits.push({ m, t: 0.05, v: new THREE.Vector3(), g: 0 });
}

// ejected shell casings
const brass = new THREE.MeshStandardMaterial({ color: lin(0xd8a83a), metalness: 0.8, roughness: 0.3 });
function casing(p, side, red) {
  if (bits.length > 160 || camera.position.distanceTo(p) > 40) return;
  const m = new THREE.Mesh(G.cyl, red ? mat(0xc03020) : brass); m.position.copy(p); m.scale.set(0.012, 0.05, 0.012); m.rotation.set(rnd(0, 3), rnd(0, 3), 1.4); scene.add(m);
  bits.push({ m, t: 0.7, v: side.clone().multiplyScalar(rnd(1.5, 2.6)).add(new THREE.Vector3(0, rnd(1.5, 2.8), 0)), g: 14 });
}

// lower the detail if the device can't keep up
let slow = 0, quality = 2;
function autoQuality(ms) {
  slow = ms > 34 ? slow + ms : Math.max(0, slow - ms);
  if (slow < 4000 || !quality) return;
  slow = 0; quality--;
  if (quality === 1) { renderer.setPixelRatio(1); resize(); }
  else { sun.castShadow = false; grass.visible = false; }
}
function updateScenery(dt) {
  wind.value += dt;
  TEX.waves.offset.x += dt * 0.012; TEX.waves.offset.y += dt * 0.008;
  updateGrass(camera.position);
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.t -= dt; b.v.y -= b.g * dt; b.m.position.addScaledVector(b.v, dt);
    if (b.t <= 0) { scene.remove(b.m); bits.splice(i, 1); }
  }
}
