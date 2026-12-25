// World: scene, colliders, building pieces, raycasts, the storm.
'use strict';
const MAP = 150, CELL = 4, LVL = 3;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c3'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(lin(0xbcd8ee), 110, 330);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 700);
const sky = makeSky(); scene.add(sky);
scene.add(new THREE.HemisphereLight(lin(0xcfe6ff), lin(0x6a5a3a), 0.8));
const sun = new THREE.DirectionalLight(lin(0xffedc4), 1.5); scene.add(sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(navigator.maxTouchPoints > 0 ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
function followSun(p) { sun.target.position.set(p.x, 0, p.z); sun.position.set(p.x + 40, 70, p.z + 25); }
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

function box(w, h, d, c, parent, opts) { const m = shadowed(new THREE.Mesh(G.box, mat(c, opts))); m.scale.set(w, h, d); (parent || scene).add(m); return m; }

// ---------- colliders in a spatial hash ----------
const HASH = 8;
let grid = new Map(), solids = new Set(), worldGroup = null;
const cellsOf = s => { const r = []; for (let i = Math.floor(s.x0 / HASH); i <= Math.floor(s.x1 / HASH); i++) for (let j = Math.floor(s.z0 / HASH); j <= Math.floor(s.z1 / HASH); j++) r.push(i + ',' + j); return r; };
function addSolid(s) {
  solids.add(s);
  for (const k of cellsOf(s)) { if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(s); }
  return s;
}
function near(x, z, r) {
  const out = new Set();
  for (let i = Math.floor((x - r) / HASH); i <= Math.floor((x + r) / HASH); i++)
    for (let j = Math.floor((z - r) / HASH); j <= Math.floor((z + r) / HASH); j++) {
      const c = grid.get(i + ',' + j); if (c) for (const s of c) out.add(s);
    }
  return out;
}
function removeSolid(s) {
  if (!solids.delete(s)) return;
  for (const k of cellsOf(s)) grid.get(k).delete(s);
  if (s.mesh) worldGroup.remove(s.mesh);
  const h = s.house;
  if (h && s.type === 'floor' && !h.ceiling.some(f => solids.has(f))) h.deco.forEach(m => worldGroup.remove(m));
}
function damageSolid(s, dmg) {
  if (s.hp === undefined) return;
  s.hp -= dmg;
  if (s.hp <= 0) { removeSolid(s); if (s.key) { pieces.delete(s.key); collapse(); } }
}

// ---------- building ----------
const pieces = new Map();
const BUILD_COST = 10;
const MATCOL = { wood: [0xd9a062, 150, 'plank'], stone: [0xc4c6c8, 260, 'brick'] };
function pieceSpec(type, cx, cz, lv, dir) {
  // dir: 0 +x, 1 +z, 2 -x, 3 -z
  const x = cx * CELL, z = cz * CELL, y = lv * LVL;
  const s = { type, cx, cz, lv, dir, x0: x, x1: x + CELL, z0: z, z1: z + CELL, y0: y, y1: y + LVL };
  if (type === 'floor') { s.y0 = y - 0.25; s.y1 = y + 0.05; s.key = 'f' + cx + ',' + cz + ',' + lv; }
  else if (type === 'ramp') { s.key = 'r' + cx + ',' + cz + ',' + lv; }
  else {
    // wall on edge of cell (cx,cz) toward dir; shared edges get one key
    let ex = cx, ez = cz, ax = dir % 2 === 0 ? 'x' : 'z';
    if (dir === 0) ex++; if (dir === 1) ez++;
    if (ax === 'x') { s.x0 = ex * CELL - 0.15; s.x1 = ex * CELL + 0.15; s.z0 = ez * CELL; s.z1 = s.z0 + CELL; }
    else { s.z0 = ez * CELL - 0.15; s.z1 = ez * CELL + 0.15; s.x0 = ex * CELL; s.x1 = s.x0 + CELL; }
    s.key = 'w' + ax + ex + ',' + ez + ',' + lv;
  }
  return s;
}
const touches = (a, b) => a.x0 <= b.x1 + 0.3 && a.x1 >= b.x0 - 0.3 && a.z0 <= b.z1 + 0.3 && a.z1 >= b.z0 - 0.3 && a.y0 <= b.y1 + 0.3 && a.y1 >= b.y0 - 0.3;
const grounded = s => s.y0 <= 0.1;
function canPlace(s) {
  if (s.lv < 0 || s.lv > 8 || pieces.has(s.key) || Math.abs(s.x0) > MAP || Math.abs(s.z0) > MAP) return false;
  if (grounded(s)) return true;
  for (const p of near((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, CELL)) if (p.key && touches(p, s)) return true;
  return false;
}
// trim, windows and shutters for a wall, merged into one shared mesh per kind of wall
const detailCache = {};
function wallDetail(alongX, style, material) {
  const key = [alongX, style, material].join();
  if (detailCache[key]) return detailCache[key];
  const parts = [], w = alongX ? CELL : 0.3, d = alongX ? 0.3 : CELL, h = LVL;
  // a bar along the wall: offset u, height v, length len, thickness th, depth beyond the wall
  const bar = (u, v, len, th, out, color) => parts.push([G.box, color, at(alongX ? u : 0, v, alongX ? 0 : u, alongX ? len : w + out, th, alongX ? d + out : len)]);
  const trim = style ? 0xf3efe6 : material === 'wood' ? 0x8a5a2b : 0x777b80;
  bar(0, h / 2 - 0.08, CELL, 0.16, 0.08, trim); bar(0, -h / 2 + 0.12, CELL, 0.24, 0.1, style ? 0x6e6a66 : trim);
  for (const u of [-CELL / 2 + 0.09, CELL / 2 - 0.09]) bar(u, 0, 0.18, h, 0.07, trim);
  if (style === 'window') {
    bar(0, 0.15, 1.7, 1.3, 0.06, 0x6fa8d8);
    for (const v of [-0.55, 0.85]) bar(0, v, 2, 0.13, 0.16, 0xf3efe6);
    for (const u of [-0.92, 0, 0.92]) bar(u, 0.15, u ? 0.14 : 0.07, 1.4, 0.13, 0xf3efe6);
    for (const u of [-1.28, 1.28]) bar(u, 0.15, 0.5, 1.45, 0.1, 0x3f6f62);
    bar(0, -0.75, 1.9, 0.22, 0.4, 0x8a5a2b); bar(0, -0.6, 1.7, 0.14, 0.36, 0xe0607a);
  }
  return detailCache[key] = merge(parts);
}
function placePiece(s, material, color, style) {
  const [col, hp, tex] = MATCOL[material];
  s.hp = hp; const c = color || col;
  const g = new THREE.Group();
  const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
  if (s.type === 'ramp') {
    const len = Math.hypot(CELL, LVL), slab = box(len, 0.22, CELL, c, g, { tex: style === 'roof' ? 'shingle' : tex });
    slab.rotation.z = Math.atan2(LVL, CELL);
    if (style !== 'roof') for (const side of [-1, 1]) box(len, 0.34, 0.16, 0x7a4f2a, g).position.z = side * (CELL / 2 - 0.08), g.children[g.children.length - 1].rotation.z = slab.rotation.z;
    g.rotation.y = -s.dir * Math.PI / 2;
    g.position.set(cx, s.y0 + LVL / 2, cz);
  } else {
    const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0, alongX = w > d;
    box(w, h, d, c, g, { tex });
    g.position.set(cx, s.y0 + h / 2, cz);
    if (s.type === 'wall') {
      g.add(shadowed(new THREE.Mesh(wallDetail(alongX, style, material), vcMat())));
    }
  }
  s.mesh = g; worldGroup.add(g);
  pieces.set(s.key, s); addSolid(s);
  return s;
}
function collapse() {
  const seen = new Set(), q = [];
  for (const p of pieces.values()) if (grounded(p)) { seen.add(p); q.push(p); }
  while (q.length) {
    const a = q.pop();
    for (const b of near((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2, CELL)) if (b.key && !seen.has(b) && touches(a, b)) { seen.add(b); q.push(b); }
  }
  for (const [k, p] of pieces) if (!seen.has(p)) { pieces.delete(k); removeSolid(p); }
}
function rampY(s, x, z) {
  const u = (x - s.x0) / CELL, v = (z - s.z0) / CELL;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return s.y0 + LVL * [u, v, 1 - u, 1 - v][s.dir];
}

// ---------- movement physics ----------
const RAD = 0.45, HGT = 1.8, STEP = 0.7;
function moveBody(a, dx, dz, dt, gravity) {
  a.pos.x = clamp(a.pos.x + dx, -MAP, MAP); a.pos.z = clamp(a.pos.z + dz, -MAP, MAP);
  const p = a.pos, list = near(p.x, p.z, 2);
  a.blocked = null;
  for (const s of list) {
    if (s.type === 'ramp' || s.y1 <= p.y + STEP || s.y0 >= p.y + HGT) continue;
    const ox = Math.min(p.x + RAD - s.x0, s.x1 - (p.x - RAD)), oz = Math.min(p.z + RAD - s.z0, s.z1 - (p.z - RAD));
    if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) p.x += p.x < (s.x0 + s.x1) / 2 ? -ox : ox; else p.z += p.z < (s.z0 + s.z1) / 2 ? -oz : oz;
    a.blocked = s;
  }
  const old = p.y;
  a.vy -= gravity * dt; p.y += a.vy * dt;
  let floor = 0;
  for (const s of list) {
    let top = null;
    if (s.type === 'ramp') top = rampY(s, p.x, p.z);
    else if (p.x + RAD * 0.6 > s.x0 && p.x - RAD * 0.6 < s.x1 && p.z + RAD * 0.6 > s.z0 && p.z - RAD * 0.6 < s.z1) {
      top = s.y1;
      if (a.vy > 0 && s.y0 >= old + HGT - 0.3 && p.y + HGT > s.y0) { p.y = s.y0 - HGT; a.vy = 0; }
    }
    if (top !== null && top <= old + STEP && top > floor) floor = top;
  }
  a.ground = false;
  if (p.y <= floor + 0.05 && a.vy <= 0) { p.y = floor; a.vy = 0; a.ground = true; }
}

// ---------- raycast ----------
function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = 1e9;
  for (const [p, v, lo, hi] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
    let a = (lo - p) / (v || 1e-9), b = (hi - p) / (v || 1e-9);
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}
function rayWorld(o, d, max) {
  let best = max, hit = null;
  const seen = new Set();
  for (let t = 0; t <= max + HASH && t - HASH < best; t += HASH / 2) {
    for (const s of near(o.x + d.x * t, o.z + d.z * t, HASH / 2)) {
      if (seen.has(s)) continue; seen.add(s);
      let h = rayBox(o, d, s.x0, s.y0, s.z0, s.x1, s.y1, s.z1);
      if (h !== null && s.type === 'ramp') {
        // intersect the sloped plane inside the box
        const ax = s.dir % 2 ? 'z' : 'x', sg = s.dir < 2 ? 1 : -1, base = s.dir < 2 ? s[ax + '0'] : s[ax + '1'];
        const den = d.y - d[ax] * sg * LVL / CELL;
        const th = -(o.y - s.y0 - (o[ax] - base) * sg * LVL / CELL) / (den || 1e-9);
        const x = o.x + d.x * th, z = o.z + d.z * th;
        h = th > 0 && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 ? th : null;
      }
      if (h !== null && h < best) { best = h; hit = s; }
    }
  }
  if (d.y < 0) { const g = -o.y / d.y; if (g < best) { best = g; hit = null; } }
  return { t: best, s: hit };
}

// ---------- map generation ----------
let chests = [];
const TOWNS = [[0, 0], [-90, -80], [95, -70], [-80, 95], [85, 90]];
function ground(w, d, x, y, z, color, tex) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color, { tex })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; worldGroup.add(m); return m;
}
function genWorld() {
  if (worldGroup) scene.remove(worldGroup);
  worldGroup = new THREE.Group(); scene.add(worldGroup);
  grid = new Map(); solids = new Set(); pieces.clear(); chests = [];
  ground(MAP * 2 + 6, MAP * 2 + 6, 0, 0, 0, 0xffffff, 'grass');
  ground(MAP * 2 + 24, MAP * 2 + 24, 0, -0.35, 0, 0xe8d29a, 'dirt');
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), mat(0x2f8fc4, { rough: 0.15, metal: 0.4 })); sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8; worldGroup.add(sea);
  // dirt roads from the middle town to the others, and a yard under each town
  TOWNS.slice(1).forEach(([x, z], i) => { const m = ground(5, Math.hypot(x, z), x / 2, 0.015 + i * 0.002, z / 2, 0xb99a68, 'dirt'); m.rotation.z = Math.atan2(x, z); });
  for (const [x, z] of TOWNS) ground(44, 40, x, 0.03, z, 0xc2ac7c, 'dirt');

  for (const [tx, tz] of TOWNS) for (let i = 0; i < 4; i++) house(Math.round(tx / CELL) + (i % 2) * 6 - 4, Math.round(tz / CELL) + (i > 1 ? 2 : -4));
  const free = (x, z) => ![...near(x, z, 3)].length && !TOWNS.some(([a, b]) => Math.abs(x - a) < 24 && Math.abs(z - b) < 22);
  for (let i = 0; i < 280; i++) {
    const x = rand(-MAP, MAP), z = rand(-MAP, MAP); if (!free(x, z)) continue;
    const g = treeModel(); g.position.set(x, 0, z); worldGroup.add(g);
    addSolid({ x0: x - 0.4, x1: x + 0.4, y0: 0, y1: 6, z0: z - 0.4, z1: z + 0.4, hp: 200, yields: 'wood', mesh: g });
  }
  for (let i = 0; i < 90; i++) {
    const x = rand(-MAP, MAP), z = rand(-MAP, MAP), r = rand(1, 2.2); if (!free(x, z)) continue;
    const m = rockModel(); m.scale.set(r, r * 0.8, r); m.position.set(x, r * 0.4, z); m.rotation.y = rand(0, 7); worldGroup.add(m);
    addSolid({ x0: x - r * 0.75, x1: x + r * 0.75, y0: 0, y1: r * 1.1, z0: z - r * 0.75, z1: z + r * 0.75, hp: 250, yields: 'stone', mesh: m });
  }
  // grass tufts and flowers (decoration only, one draw call)
  const blade = merge([0, 1, 2, 3, 4].map(k => [G.cone, k % 2 ? 0x6ea63a : 0x8dbf48, at(rand(-0.18, 0.18), 0.2, rand(-0.18, 0.18), 0.05, rand(0.3, 0.55), 0.05, rand(-0.3, 0.3), 0, rand(-0.3, 0.3))]));
  const flower = merge([[G.cyl, 0x5d8a30, at(0, 0.18, 0, 0.02, 0.36, 0.02)], [G.ball, 0xffffff, at(0, 0.38, 0, 0.09, 0.05, 0.09)], [G.ball, 0xffd020, at(0, 0.42, 0, 0.04, 0.04, 0.04)]]);
  for (const [geo, n] of [[blade, 2600], [flower, 320]]) {
    const inst = new THREE.InstancedMesh(geo, vcMat(), n);
    for (let i = 0; i < n; i++) { let x = rand(-MAP, MAP), z = rand(-MAP, MAP); if (TOWNS.some(([a, b]) => Math.abs(x - a) < 22 && Math.abs(z - b) < 20)) x = 9999; const k = rand(0.7, 1.4); inst.setMatrixAt(i, at(x, 0, z, k, k, k, 0, rand(0, 7), 0)); }
    inst.receiveShadow = true; inst.frustumCulled = false; worldGroup.add(inst);
  }
  for (let i = 0; i < 25; i++) { const x = rand(-MAP + 10, MAP - 10), z = rand(-MAP + 10, MAP - 10); if (free(x, z)) chest(x, z); }
}
// a 3x2 cell cottage: doors front and back, windows, pitched shingle roof, porch, chimney
function house(cx, cz) {
  const stone = Math.random() < 0.4, m = stone ? 'stone' : 'wood';
  const col = stone ? [0xd8826a, 0xd9d4c8, 0xc9a27e][Math.random() * 3 | 0] : [0xf0e2bc, 0x8fc0dc, 0xe79a86, 0xa9cfa0, 0xf4f1ea][Math.random() * 5 | 0];
  const roof = [0x9a4436, 0x3f5f7a, 0x55504c, 0x4f6f46][Math.random() * 4 | 0];
  const h = { ceiling: [], deco: [] };
  const put = (spec, material, color, style) => { if (pieces.has(spec.key)) return; placePiece(spec, material, color, style); spec.house = h; return spec; };
  for (let i = 0; i < 3; i++) {
    if (i !== 1) { put(pieceSpec('wall', cx + i, cz, 0, 3), m, col, 'window'); put(pieceSpec('wall', cx + i, cz + 1, 0, 1), m, col, 'window'); }
    for (let j = 0; j < 2; j++) { const f = put(pieceSpec('floor', cx + i, cz + j, 1, 0), 'wood', 0xa9784a); if (f) h.ceiling.push(f); }
    put(pieceSpec('ramp', cx + i, cz, 1, 1), 'wood', roof, 'roof'); put(pieceSpec('ramp', cx + i, cz + 1, 1, 3), 'wood', roof, 'roof');
  }
  for (let j = 0; j < 2; j++) { put(pieceSpec('wall', cx, cz + j, 0, 2), m, col, j ? 'window' : 'plain'); put(pieceSpec('wall', cx + 2, cz + j, 0, 0), m, col, j ? 'plain' : 'window'); }
  const x0 = cx * CELL, z0 = cz * CELL, mid = x0 + CELL * 1.5;
  const deco = (w, hh, d, color, x, y, z, opts) => { const b = box(w, hh, d, color, worldGroup, opts); b.position.set(x, y, z); h.deco.push(b); return b; };
  ground(CELL * 3, CELL * 2, mid, 0.06, z0 + CELL, 0xc08a55, 'plank');
  for (const [z, out] of [[z0, -1], [z0 + CELL * 2, 1]]) {
    for (const x of [x0 + CELL + 0.45, x0 + CELL * 2 - 0.45]) { deco(0.6, 3, 0.34, 0xf3efe6, x, 1.5, z); deco(0.16, 2.6, 0.16, 0xf3efe6, x, 1.3, z + out * 1.5); }
    deco(3.4, 0.4, 0.34, 0xf3efe6, mid, 2.75, z);
    deco(3.9, 0.14, 2, roof, mid, 2.75, z + out * 0.95, { tex: 'shingle' }).rotation.x = out * 0.16;
    deco(3.6, 0.16, 1.7, 0xc8a070, mid, 0.08, z + out * 0.9, { tex: 'plank' });
    const lamp = new THREE.Mesh(G.ball, new THREE.MeshBasicMaterial({ color: 0xffe9a0 })); lamp.scale.setScalar(0.12); lamp.position.set(x0 + CELL + 0.45, 2.1, z + out * 0.3); worldGroup.add(lamp); h.deco.push(lamp);
  }
  for (const x of [x0, x0 + CELL * 3]) { // gable ends
    const geo = new THREE.BufferGeometry(), y = LVL, top = LVL * 2;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([x, y, z0, x, y, z0 + CELL * 2, x, top, z0 + CELL], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 1, 1], 2)); geo.computeVertexNormals();
    const gm = mat(col, { tex: stone ? 'brick' : 'plank' }).clone(); gm.side = THREE.DoubleSide;
    const t = shadowed(new THREE.Mesh(geo, gm)); worldGroup.add(t); h.deco.push(t);
    deco(0.12, 0.9, 0.9, 0x7fb6e0, x + (x === x0 ? -0.04 : 0.04), LVL + 1.1, z0 + CELL, { rough: 0.08, metal: 0.6 });
  }
  deco(0.8, 2.4, 0.8, 0xc07862, x0 + 2, LVL * 2 - 0.2, z0 + CELL - 1.2, { tex: 'brick' });
  chest(x0 + 2, z0 + CELL);
}
function chest(x, z) {
  const g = new THREE.Group();
  box(1.3, 0.7, 0.8, 0x8a5526, g, { tex: 'plank' }).position.y = 0.35;
  const lid = new THREE.Group(); lid.position.set(0, 0.7, -0.4); g.add(lid);
  box(1.36, 0.28, 0.86, 0x9c6430, lid, { tex: 'plank' }).position.set(0, 0.14, 0.4);
  for (const bx of [-0.5, 0.5]) { box(0.12, 0.3, 0.9, 0xffc830, lid, { rough: 0.3, metal: 0.7 }).position.set(bx, 0.15, 0.4); box(0.12, 0.72, 0.84, 0xffc830, g, { rough: 0.3, metal: 0.7 }).position.set(bx, 0.36, 0); }
  box(0.2, 0.22, 0.1, 0xffe070, g, { rough: 0.3, metal: 0.8 }).position.set(0, 0.62, 0.42);
  g.position.set(x, 0, z); worldGroup.add(g);
  chests.push({ x, z, mesh: g, lid, open: false });
}

// ---------- the Nutella & peanut butter storm ----------
function swirlTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#4a2208'; g.fillRect(0, 0, 512, 512);
  // wavy ribbons, alternating chocolate-hazelnut and peanut butter; tiles seamlessly
  for (let i = 0; i < 8; i++) {
    g.strokeStyle = ['#d8953a', '#5c2c0c', '#e8ac52', '#3a1a05'][i % 4]; g.lineWidth = i % 2 ? 26 : 40; g.lineCap = 'round';
    for (const off of [-512, 0, 512]) {
      g.beginPath();
      for (let x = -32; x <= 544; x += 16) g.lineTo(x, i * 64 + off + Math.sin(x / 512 * Math.PI * 4 + i) * 34);
      g.stroke();
    }
  }
  g.fillStyle = '#f4c979';
  for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(rand(8, 504), rand(8, 504), rand(2, 7), 0, 7); g.fill(); } // peanut chunks
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
}
const stormTex = swirlTexture();
const stormMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 90, 64, 1, true), new THREE.MeshBasicMaterial({ map: stormTex, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false, fog: false, toneMapped: false }));
stormMesh.position.y = 44; scene.add(stormMesh);

// [seconds waiting, seconds shrinking, next radius, damage per second]
const PHASES = [[20, 40, 100, 1], [30, 35, 65, 2], [25, 30, 35, 4], [20, 25, 15, 6], [15, 25, 0, 10]];
let storm;
function resetStorm() { storm = { x: 0, z: 0, r: 155, phase: -1, t: 0, dmg: 1 }; nextPhase(); }
function nextPhase() {
  const s = storm; s.phase++; s.t = 0;
  const p = PHASES[s.phase]; if (!p) return;
  const room = Math.max(0, Math.min(s.r, MAP) - p[2]) * 0.7, a = rand(0, 7);
  s.from = { x: s.x, z: s.z, r: s.r };
  s.to = { x: s.x + Math.cos(a) * rand(0, room), z: s.z + Math.sin(a) * rand(0, room), r: p[2] };
}
function updateStorm(dt) {
  const s = storm, p = PHASES[s.phase];
  if (p) {
    s.t += dt; s.dmg = p[3];
    if (s.t > p[0]) { const k = Math.min(1, (s.t - p[0]) / p[1]); for (const key of ['x', 'z', 'r']) s[key] = s.from[key] + (s.to[key] - s.from[key]) * k; if (k === 1) nextPhase(); }
  }
  stormMesh.scale.set(Math.max(s.r, 0.1), 1, Math.max(s.r, 0.1)); stormMesh.position.x = s.x; stormMesh.position.z = s.z;
  stormTex.offset.x += dt * 0.04; stormTex.offset.y -= dt * 0.12;
}
const inStorm = p => Math.hypot(p.x - storm.x, p.z - storm.z) > storm.r;
