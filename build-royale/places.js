// The big island: nine themed places, forests between them, and the drop blimp.
'use strict';
const PLACES = [
  { name: 'Waffle Town', x: 0, z: 0, r: 46, ground: 0xc9a86c },
  { name: 'Candy Land', x: -170, z: -170, r: 46, ground: 0xf7a8c8 },
  { name: 'Frosty Village', x: 0, z: -205, r: 46, ground: 0xeef6fb },
  { name: 'Rocket Base', x: 175, z: -165, r: 44, ground: 0x9aa3ad },
  { name: 'Pyramid Dunes', x: 205, z: 5, r: 46, ground: 0xe8c878 },
  { name: 'Dino Park', x: 170, z: 180, r: 46, ground: 0x7a9a48 },
  { name: 'Pirate Cove', x: 0, z: 215, r: 46, ground: 0xe6d4a0 },
  { name: 'Mushroom Forest', x: -175, z: 175, r: 48, ground: 0x6a5a8a },
  { name: 'Castle Crunch', x: -205, z: 0, r: 46, ground: 0x8a9a6a },
];
const inPlace = (x, z, pad) => PLACES.some(p => Math.hypot(x - p.x, z - p.z) < p.r + (pad || 0));
function onRoad(x, z) {
  return PLACES.slice(1).some(p => { const t = clamp((x * p.x + z * p.z) / (p.x * p.x + p.z * p.z), 0, 1); return Math.hypot(x - p.x * t, z - p.z * t) < 3.2; });
}
function ground(w, d, x, y, z, color, tex) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color, { tex })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; worldGroup.add(m); return m;
}
let scenery = []; // things that can be hidden when far away

// a place's fixed decorations become one mesh; solid() makes parts of it block you
function decorator() {
  const parts = [];
  const solid = (x, y0, z, w, h, d) => addSolid({ x0: x - w / 2, x1: x + w / 2, y0, y1: y0 + h, z0: z - d / 2, z1: z + d / 2 });
  return {
    solid,
    box(color, x, y, z, w, h, d, block, ry) { parts.push([G.box, color, at(x, y + h / 2, z, w, h, d, 0, ry || 0, 0)]); if (block) solid(x, y, z, w, h, d); },
    cyl(color, x, y, z, r, h, block, rx, rz) { parts.push([G.cyl, color, at(x, y + h / 2, z, r, h, r, rx || 0, 0, rz || 0)]); if (block) solid(x, y, z, r * 1.6, h, r * 1.6); },
    cone(color, x, y, z, r, h) { parts.push([G.cone, color, at(x, y + h / 2, z, r, h, r)]); },
    ball(color, x, y, z, sx, sy, sz, rx, ry, rz) { parts.push([G.ball, color, at(x, y, z, sx, sy || sx, sz || sx, rx, ry, rz)]); },
    done() { if (!parts.length) return; const m = shadowed(new THREE.Mesh(merge(parts), vcMat())); worldGroup.add(m); },
  };
}
const cellAt = v => Math.round(v / CELL);
function cottages(p, n) {
  const spots = [[-22, -18], [8, -18], [-22, 8], [8, 8], [-7, -34], [-7, 24]];
  for (let i = 0; i < n; i++) house(cellAt(p.x + spots[i][0]), cellAt(p.z + spots[i][1]));
}
const BUILDERS = [
  p => cottages(p, 6),
  (p, d) => { // Candy Land
    cottages(p, 2);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r = 30 + (i % 3) * 5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, c = [0xff3d7f, 0x35d0ff, 0xffd23c, 0x8be04a][i % 4];
      d.cyl(0xffffff, x, 0, z, 0.3, 5, true); d.ball(c, x, 6.2, z, 1.9, 1.9, 0.6); d.ball(0xffffff, x, 6.2, z, 1.1, 1.1, 0.68); d.ball(c, x, 6.2, z, 0.5, 0.5, 0.75); }
    for (let i = 0; i < 6; i++) { const x = p.x - 10 + i * 4; for (let k = 0; k < 8; k++) d.cyl(k % 2 ? 0xffffff : 0xe0253a, x, k * 0.6, p.z + 2, 0.35, 0.6, !k); d.ball(0xe0253a, x + 0.5, 5, p.z + 2, 0.7, 0.35, 0.35); }
    for (let i = 0; i < 14; i++) { const x = p.x + rand(-20, 20), z = p.z + rand(-6, 6) - 2, c = [0xff7ab0, 0x7ae0c0, 0xc08aff][i % 3]; d.ball(c, x, 0.5, z, 0.9, 1.1, 0.9); d.solid(x, 0, z, 1.4, 1.2, 1.4); }
  },
  (p, d) => { // Frosty Village
    cottages(p, 4);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.3, x = p.x + Math.cos(a) * 36, z = p.z + Math.sin(a) * 36; d.ball(0xffffff, x, 1, z, 1.2); d.ball(0xffffff, x, 2.6, z, 0.85); d.ball(0xffffff, x, 3.8, z, 0.6); d.cone(0xff8c20, x, 3.7, z + 0.75, 0.15, 0.5); d.cyl(0x222228, x, 4.25, z, 0.45, 0.7); d.solid(x, 0, z, 1.8, 4, 1.8); }
    ground(14, 14, p.x, 0.09, p.z, 0x9fdcf5);
    d.cyl(0x6a4a2a, p.x, 0, p.z, 0.8, 2, true); for (let k = 0; k < 4; k++) d.cone(0x1f6f48, p.x, 1.6 + k * 1.8, p.z, 4 - k * 0.8, 2.8); d.ball(0xffd23c, p.x, 9.6, p.z, 0.6);
  },
  (p, d) => { // Rocket Base
    for (let k = 0; k < 3; k++) d.box(0x70767e, p.x, k * 0.6, p.z, 16 - k * 3, 0.6, 16 - k * 3, true);
    d.cyl(0xf2f2f2, p.x, 1.8, p.z, 3, 22, true); d.cone(0xe0413a, p.x, 23.8, p.z, 3, 7); d.cyl(0xe0413a, p.x, 17, p.z, 3.05, 1.5);
    for (let k = 0; k < 3; k++) d.ball(0x50b4ff, p.x, 8 + k * 3.5, p.z - 2.9, 0.8, 0.8, 0.3);
    for (const [dx, dz] of [[-3.6, 0], [3.6, 0], [0, -3.6], [0, 3.6]]) d.box(0xe0413a, p.x + dx, 1.8, p.z + dz, dx ? 1.6 : 0.4, 5, dz ? 1.6 : 0.4);
    for (let k = 0; k < 7; k++) { d.box(0xd06020, p.x - 7, k * 3.4, p.z - 3, 0.5, 3.4, 0.5, true); d.box(0xd06020, p.x - 7, k * 3.4, p.z + 3, 0.5, 3.4, 0.5, true); d.box(0xd06020, p.x - 7, k * 3.4 + 3, p.z, 0.4, 0.4, 6); }
    for (const [dx, dz] of [[-24, -20], [20, -22], [-22, 22], [24, 18]]) { d.box(0xb8c0ca, p.x + dx, 0, p.z + dz, 10, 3, 7, true); d.cyl(0x9098a4, p.x + dx, 1.5, p.z + dz, 3.5, 10, false, 0, Math.PI / 2); d.box(0x35d0ff, p.x + dx, 1.2, p.z + dz - 3.55, 3, 1.2, 0.15); }
  },
  (p, d) => { // Pyramid Dunes: the steps are low enough to run up
    for (let k = 0; k < 14; k++) { const w = 34 - k * 2.3; d.box(k % 2 ? 0xd9ad5c : 0xe6bd6e, p.x, k * 0.65, p.z, w, 0.65, w, true); }
    d.cone(0xffd23c, p.x, 9.1, p.z, 2, 3);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, x = p.x + Math.cos(a) * 34, z = p.z + Math.sin(a) * 34; d.cyl(0x3f8a46, x, 0, z, 0.55, 4.2, true); d.ball(0x3f8a46, x, 4.2, z, 0.55); for (const s of [-1, 1]) { d.cyl(0x3f8a46, x + s * 0.8, 2, z, 0.3, 1.6, false, 0, Math.PI / 2); d.cyl(0x3f8a46, x + s * 1.5, 2.6, z, 0.3, 1.5); } }
  },
  (p, d) => { // Dino Park
    const dino = (x, z, s, c, long) => {
      for (const [dx, dz] of [[-1.5, -1], [1.5, -1], [-1.5, 1], [1.5, 1]]) d.cyl(c, x + dx * s, 0, z + dz * s, 0.55 * s, 2.6 * s, true);
      d.ball(c, x, 3.4 * s, z, 3 * s, 1.7 * s, 1.8 * s); d.cone(c, x - 4 * s, 2 * s, z, 0.9 * s, 3 * s);
      for (let k = 0; k < (long ? 6 : 2); k++) d.ball(c, x + (2.6 + k * 0.45) * s, (4 + k * 0.9) * s, z, 0.85 * s);
      const hx = x + (long ? 5.4 : 4) * s, hy = (long ? 9.2 : 5.6) * s; d.ball(c, hx, hy, z, 1.5 * s, 0.95 * s, 1 * s);
      for (const e of [-0.6, 0.6]) { d.ball(0xffffff, hx + 0.8 * s, hy + 0.4 * s, z + e * s, 0.25 * s); d.ball(0x111111, hx + 1 * s, hy + 0.4 * s, z + e * s, 0.12 * s); }
      for (let k = -2; k <= 2; k++) d.cone(0xffa030, x + k * s, 4.9 * s - Math.abs(k) * 0.25 * s, z, 0.4 * s, 1 * s);
    };
    dino(p.x - 16, p.z - 14, 1.6, 0x55a046, true); dino(p.x + 14, p.z + 8, 1.3, 0xd0703a); dino(p.x - 8, p.z + 22, 0.9, 0x4a90c0, true); dino(p.x + 18, p.z - 22, 0.8, 0xa060c0);
    for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283; if (i % 7 === 0) continue; d.box(0x8a5a30, p.x + Math.cos(a) * 42, 0, p.z + Math.sin(a) * 42, 6, 1.4, 0.4, false, -a + Math.PI / 2); }
    cottages({ x: p.x + 6, z: p.z - 2 }, 1);
  },
  (p, d) => { // Pirate Cove: a beached galleon with a walkable deck
    for (let k = 0; k < 4; k++) d.box(0x7a4a24, p.x - 18 - k * 1.2, k * 0.65, p.z, 2.4, 0.65, 7, true);
    d.box(0x8a5a30, p.x, 0, p.z, 34, 2.6, 9, true);
    for (const s of [-4.7, 4.7]) d.box(0x5a3418, p.x, 2.6, p.z + s, 34, 1, 0.5, true);
    d.box(0x6a4020, p.x + 13, 2.6, p.z, 8, 0.65, 9, true); d.cone(0x8a5a30, p.x + 19, 0, p.z, 4, 4);
    for (const [dx, h] of [[-7, 17], [6, 21]]) { d.cyl(0x4a2c14, p.x + dx, 2.6, p.z, 0.45, h, true); d.box(0xf4ecd8, p.x + dx, h * 0.5, p.z, 0.25, h * 0.38, 11); d.box(0x1a1a1e, p.x + dx, h + 2.2, p.z + 1.2, 0.15, 1.4, 2.4); }
    for (let i = 0; i < 10; i++) d.cyl(0x9a6a34, p.x + rand(-24, 24), 0, p.z + (i % 2 ? 1 : -1) * rand(9, 20), 0.8, 1.6, true);
    for (let i = 0; i < 9; i++) { const x = p.x + rand(-36, 36), z = p.z + (i % 2 ? 1 : -1) * rand(22, 36); d.cyl(0x9a7040, x, 0, z, 0.4, 7, true); for (let k = 0; k < 6; k++) { const a = k * 1.05; d.ball(0x2f9a48, x + Math.cos(a) * 1.9, 7, z + Math.sin(a) * 1.9, 2.2, 0.18, 0.6, 0, -a, -0.25); } }
    chest(p.x + 13, p.z); chests[chests.length - 1].mesh.position.y = 3.25; chests[chests.length - 1].y = 3.25;
  },
  (p, d) => { // Mushroom Forest
    for (let i = 0; i < 26; i++) { const a = i * 2.39, r = 7 + i * 1.55, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, h = rand(3, 12), w = rand(2, 5), c = [0xe0413a, 0xa347ee, 0x2f9ce8, 0xffa020][i % 4];
      d.cyl(0xf2e8d0, x, 0, z, w * 0.22, h, true); d.ball(c, x, h, z, w, w * 0.55, w);
      for (let k = 0; k < 4; k++) d.ball(0xffffff, x + Math.cos(k * 1.7) * w * 0.55, h + w * 0.42, z + Math.sin(k * 1.7) * w * 0.55, w * 0.14, w * 0.08, w * 0.14); }
  },
  (p, d) => { // Castle Crunch
    const c0 = cellAt(p.x) - 4, r0 = cellAt(p.z) - 4;
    for (let i = 0; i < 8; i++) for (let lv = 0; lv < 2; lv++) for (const [cx, cz, dir] of [[c0 + i, r0, 3], [c0 + i, r0 + 7, 1], [c0, r0 + i, 2], [c0 + 7, r0 + i, 0]]) {
      if (!lv && (i === 3 || i === 4) && (dir === 1 || dir === 3)) continue; // gateways
      const s = pieceSpec('wall', cx, cz, lv, dir); if (!pieces.has(s.key)) placePiece(s, 'stone', 0xb8b4ac);
    }
    for (const dx of [-16, 16]) for (const dz of [-16, 16]) { d.cyl(0xa8a49c, p.x + dx, 0, p.z + dz, 2.8, 11, true); d.cone(0xa0302a, p.x + dx, 11, p.z + dz, 3.6, 5); d.box(0xffd23c, p.x + dx, 16, p.z + dz, 1.4, 0.8, 0.1); }
    for (let k = 0; k < 9; k++) d.box(0x9a968e, p.x, 0, p.z, 10 - k, (k + 1) * 0.6, 10 - k, false);
    for (let k = 0; k < 8; k++) d.solid(p.x, 0, p.z, 10 - k, (k + 1) * 0.6, 10 - k);
    d.box(0xffd23c, p.x, 5.4, p.z, 1.2, 1.6, 0.6); d.box(0xc02030, p.x, 7, p.z, 1.8, 0.4, 0.8);
  },
];

// meadow with darker, lighter and dry patches so it never looks like one flat sheet
let meadowGeo = null;
const meadowMat = new THREE.MeshStandardMaterial({ map: TEX.grass, normalMap: NORMALS.grass, vertexColors: true, roughness: 0.92, envMapIntensity: 0.5 });
function meadow() {
  if (!meadowGeo) {
    const size = MAP * 2 + 10; meadowGeo = new THREE.PlaneGeometry(size, size, 150, 150).rotateX(-Math.PI / 2);
    const p = meadowGeo.attributes.position, col = new Float32Array(p.count * 3), a = lin(0xc4d8a8), b = lin(0xffffff), dry = lin(0xffdf8a), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + MAP, z = p.getZ(i) + MAP;
      c.copy(a).lerp(b, clamp01((fbm(x / 38, z / 38, 999) - 0.3) * 2.4)).lerp(dry, clamp01((fbm(x / 70 + 31, z / 70, 999) - 0.52) * 3.5));
      col.set([c.r, c.g, c.b], i * 3);
    }
    meadowGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const m = new THREE.Mesh(meadowGeo, meadowMat); m.receiveShadow = true; worldGroup.add(m);
}
const patchCache = {};
function patchGround(p) {
  if (!patchCache[p.name]) {
    const geo = new THREE.RingGeometry(0.01, 1, 72, 8), pos = geo.attributes.position, col = [], uv = geo.attributes.uv, base = lin(p.ground);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y), ang = Math.atan2(y, x) / 6.2832 + 0.5;
      const wobble = 1 + (fbm(ang * 16, p.x * 0.1, 16) - 0.5) * 0.45 * r, R = p.r * 1.08 * wobble;
      pos.setXYZ(i, x * R, y * R, 0); uv.setXY(i, x * R / p.r, y * R / p.r);
      const shade = 0.82 + fbm(x * 7 + p.x, y * 7 + 50, 999) * 0.36;
      col.push(base.r * shade, base.g * shade, base.b * shade, clamp01((1 - r) * 5));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    patchCache[p.name] = [geo, new THREE.MeshStandardMaterial({ map: TEX.dirt, normalMap: NORMALS.dirt, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.9, envMapIntensity: 0.5 })];
  }
  const m = new THREE.Mesh(...patchCache[p.name]); m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.04, p.z); m.receiveShadow = true; m.renderOrder = -1; worldGroup.add(m);
}

function genWorld() {
  if (worldGroup) scene.remove(worldGroup);
  worldGroup = new THREE.Group(); scene.add(worldGroup);
  grid = new Map(); solids = new Set(); pieces.clear(); chests = []; scenery = [];
  grassAt = '';
  meadow();
  ground(MAP * 2 + 40, MAP * 2 + 40, 0, -0.35, 0, 0xe8d29a, 'dirt');
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), new THREE.MeshStandardMaterial({ color: lin(0x2b86b8), roughness: 0.08, metalness: 0.5, normalMap: TEX.waves }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8; worldGroup.add(sea);
  PLACES.slice(1).forEach((p, i) => { const m = ground(6, Math.hypot(p.x, p.z), p.x / 2, 0.015 + i * 0.002, p.z / 2, 0xb99a68, 'dirt'); m.rotation.z = Math.atan2(p.x, p.z); });
  PLACES.forEach((p, i) => {
    patchGround(p);
    const d = decorator(); BUILDERS[i](p, d); d.done();
    for (let k = 0, made = 0; k < 40 && made < 5; k++) { const x = p.x + rand(-p.r, p.r) * 0.8, z = p.z + rand(-p.r, p.r) * 0.8; if (![...near(x, z, 1)].some(s => x > s.x0 - 1 && x < s.x1 + 1 && z > s.z0 - 1 && z < s.z1 + 1)) { chest(x, z); made++; } }
  });
  const free = (x, z) => ![...near(x, z, 3)].length && !inPlace(x, z, 4) && !onRoad(x, z);
  const shade = new THREE.InstancedMesh(blobGeo, blobMat, 850), m4 = new THREE.Matrix4(); shade.count = 0; shade.frustumCulled = false; worldGroup.add(shade);
  for (let i = 0; i < 850; i++) {
    const x = rand(-MAP, MAP), z = rand(-MAP, MAP); if (!free(x, z)) continue;
    const g = treeModel(); g.position.set(x, 0, z); worldGroup.add(g); scenery.push(g);
    const slot = shade.count++; shade.setMatrixAt(slot, m4.makeScale(5.5, 1, 5.5).setPosition(x, 0.07, z));
    addSolid({ x0: x - 0.4, x1: x + 0.4, y0: 0, y1: 6, z0: z - 0.4, z1: z + 0.4, hp: 200, yields: 'wood', mesh: g, gone: () => { shade.setMatrixAt(slot, m4.makeScale(0, 0, 0)); shade.instanceMatrix.needsUpdate = true; } });
  }
  for (let i = 0; i < 260; i++) {
    const x = rand(-MAP, MAP), z = rand(-MAP, MAP), r = rand(1, 2.2); if (!free(x, z)) continue;
    const m = rockModel(); m.scale.set(r, r * 0.8, r); m.position.set(x, r * 0.4, z); m.rotation.y = rand(0, 7); worldGroup.add(m); scenery.push(m);
    addSolid({ x0: x - r * 0.75, x1: x + r * 0.75, y0: 0, y1: r * 1.1, z0: z - r * 0.75, z1: z + r * 0.75, hp: 250, yields: 'stone', mesh: m });
  }
  for (let i = 0; i < 30; i++) { const x = rand(-MAP + 10, MAP - 10), z = rand(-MAP + 10, MAP - 10); if (free(x, z)) chest(x, z); }
}

// ---------- the drop blimp ----------
const blimp = new THREE.Group();
{
  const parts = [[G.ball, 0xf6b73c, at(0, 0, 0, 5, 5, 11)], [G.ball, 0x6a3410, at(0, 0, 0, 5.08, 5.08, 3.4)], [G.ball, 0xffffff, at(0, 0, 0, 5.12, 1, 8)],
    [G.box, 0x2f7cf0, at(0, -6.4, 0, 3.4, 2.2, 7)], [G.box, 0xbfe6ff, at(0, -6.1, 0, 3.5, 0.8, 6)], ...[-1.4, 1.4].flatMap(x => [-2.5, 2.5].map(z => [G.cyl, 0x333338, at(x, -5, z, 0.12, 1.6, 0.12)])),
    ...[0, 1, 2, 3].map(k => [G.box, 0xe0413a, at(Math.sin(k * 1.571) * 3.6, Math.cos(k * 1.571) * 3.6, -9.5, k % 2 ? 4 : 0.3, k % 2 ? 0.3 : 4, 3)])];
  blimp.add(new THREE.Mesh(merge(parts), vcMat())); blimp.visible = false; scene.add(blimp);
}
const flight = { t: 0, len: 26, angle: 0, on: false };
function startFlight(angle) { flight.t = 0; flight.angle = angle; flight.on = true; blimp.visible = true; updateBlimp(0); }
function updateBlimp(dt) {
  if (!flight.on) return;
  flight.t += dt;
  const d = -MAP * 0.85 + flight.t / flight.len * MAP * 1.7;
  blimp.position.set(Math.sin(flight.angle) * d, 105, Math.cos(flight.angle) * d); blimp.rotation.y = flight.angle;
  if (flight.t > flight.len + 8) { flight.on = false; blimp.visible = false; }
}

// hide what is too far away to matter
let cullT = 0;
function cull(dt) {
  if ((cullT -= dt) > 0) return; cullT = 0.4;
  const c = camera.position, lim = quality > 1 ? 230 : 160;
  for (const o of scenery) o.visible = Math.hypot(o.position.x - c.x, o.position.z - c.z) < lim;
  for (const p of pieces.values()) p.mesh.visible = Math.hypot(p.x0 - c.x, p.z0 - c.z) < lim + 60;
}
