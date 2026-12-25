// World: scene, colliders, building pieces, raycasts, the storm.
'use strict';
const MAP = 150, CELL = 4, LVL = 3;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c3'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd0ff);
scene.fog = new THREE.Fog(0x8fd0ff, 90, 260);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xffffff, 0x55704a, 0.75));
const sun = new THREE.DirectionalLight(0xfff2d0, 0.6); sun.position.set(40, 80, 20); scene.add(sun);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const mats = {};
function mat(c, o) { const k = c + ':' + (o || 1); return mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ color: c, transparent: !!o, opacity: o || 1 })); }
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const coneGeo = new THREE.ConeGeometry(1, 1, 7);
const rockGeo = new THREE.DodecahedronGeometry(1);
function box(w, h, d, c, parent) { const m = new THREE.Mesh(boxGeo, mat(c)); m.scale.set(w, h, d); (parent || scene).add(m); return m; }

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
}
function damageSolid(s, dmg) {
  if (s.hp === undefined) return;
  s.hp -= dmg;
  if (s.hp <= 0) { removeSolid(s); if (s.key) { pieces.delete(s.key); collapse(); } }
}

// ---------- building ----------
const pieces = new Map();
const BUILD_COST = 10;
const MATCOL = { wood: [0xc98b45, 150], stone: [0x9aa0a8, 260] };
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
function placePiece(s, material, color) {
  const [col, hp] = MATCOL[material];
  s.hp = hp; const c = color || col;
  const g = new THREE.Group();
  const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
  if (s.type === 'ramp') {
    const len = Math.hypot(CELL, LVL), slab = box(len, 0.25, CELL - 0.1, c, g);
    slab.rotation.z = Math.atan2(LVL, CELL);
    g.rotation.y = -s.dir * Math.PI / 2;
    g.position.set(cx, s.y0 + LVL / 2, cz);
  } else {
    const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0;
    box(w, h, d, c, g);
    if (s.type === 'wall') { // plank trim
      const trim = material === 'wood' ? 0x8a5a2b : 0x6d727a;
      for (const f of [-0.45, 0, 0.45]) box(w < 1 ? w + 0.06 : w, 0.14, d < 1 ? d + 0.06 : d, trim, g).position.y = f * h;
    }
    g.position.set(cx, s.y0 + h / 2, cz);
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
function genWorld() {
  if (worldGroup) scene.remove(worldGroup);
  worldGroup = new THREE.Group(); scene.add(worldGroup);
  grid = new Map(); solids = new Set(); pieces.clear(); chests = [];
  box(MAP * 2 + 8, 1, MAP * 2 + 8, 0x6fbf5a, worldGroup).position.y = -0.5;
  box(1600, 1, 1600, 0x2f86c9, worldGroup).position.y = -1.2;
  for (let i = 0; i < 70; i++) { const m = box(rand(5, 18), 0.04, rand(5, 18), [0x66b552, 0x7ac863, 0xc9b277][i % 3], worldGroup); m.position.set(rand(-MAP, MAP), 0.01 + i * 1e-4, rand(-MAP, MAP)); }

  const towns = [[0, 0], [-90, -80], [95, -70], [-80, 95], [85, 90]];
  for (const [tx, tz] of towns) for (let i = 0; i < 4; i++) house(Math.round(tx / CELL) + (i % 2) * 5 - 3 + (i > 1 ? 1 : 0), Math.round(tz / CELL) + (i > 1 ? 3 : -3));
  const free = (x, z) => ![...near(x, z, 3)].length;
  for (let i = 0; i < 260; i++) {
    const x = rand(-MAP, MAP), z = rand(-MAP, MAP); if (!free(x, z)) continue;
    const g = new THREE.Group(), h = rand(5, 8);
    box(0.7, h * 0.6, 0.7, 0x7a4a22, g).position.y = h * 0.3;
    for (let k = 0; k < 2; k++) { const c = new THREE.Mesh(coneGeo, mat(k ? 0x2f8f3f : 0x267a35)); c.scale.set(2 - k * 0.6, 2.8, 2 - k * 0.6); c.position.y = h * 0.6 + k * 1.5; g.add(c); }
    g.position.set(x, 0, z); worldGroup.add(g);
    addSolid({ x0: x - 0.4, x1: x + 0.4, y0: 0, y1: h, z0: z - 0.4, z1: z + 0.4, hp: 200, yields: 'wood', mesh: g });
  }
  for (let i = 0; i < 90; i++) {
    const x = rand(-MAP, MAP), z = rand(-MAP, MAP), r = rand(1, 2.2); if (!free(x, z)) continue;
    const m = new THREE.Mesh(rockGeo, mat(0x8d9096)); m.scale.set(r, r * 0.8, r); m.position.set(x, r * 0.4, z); worldGroup.add(m);
    addSolid({ x0: x - r * 0.75, x1: x + r * 0.75, y0: 0, y1: r * 1.1, z0: z - r * 0.75, z1: z + r * 0.75, hp: 250, yields: 'stone', mesh: m });
  }
  for (let i = 0; i < 25; i++) { const x = rand(-MAP + 10, MAP - 10), z = rand(-MAP + 10, MAP - 10); if (free(x, z)) chest(x, z); }
}
function house(cx, cz) {
  const m = Math.random() < 0.5 ? 'wood' : 'stone', col = [0xe06a5a, 0x5a9be0, 0xf0d060, 0xd8d8d8][Math.random() * 4 | 0];
  const door = Math.random() * 4 | 0;
  [[0, 0, 2], [0, 0, 3], [1, 0, 0], [1, 0, 3], [0, 1, 2], [0, 1, 1], [1, 1, 0], [1, 1, 1]].forEach(([i, j, dir], n) => {
    const s = pieceSpec('wall', cx + i, cz + j, 0, dir);
    if (n !== door * 2 && !pieces.has(s.key)) placePiece(s, m, col);
  });
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const s = pieceSpec('floor', cx + i, cz + j, 1, 0); if (!pieces.has(s.key)) placePiece(s, m, 0x8b4a3a); }
  chest(cx * CELL + CELL, cz * CELL + CELL);
}
function chest(x, z) {
  const g = new THREE.Group();
  box(1.3, 0.7, 0.8, 0xb8791f, g).position.y = 0.35;
  box(1.4, 0.25, 0.9, 0xffd83d, g).position.y = 0.8;
  g.position.set(x, 0, z); worldGroup.add(g);
  chests.push({ x, z, mesh: g, open: false });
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
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1);
  return t;
}
const stormTex = swirlTexture();
const stormMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 90, 64, 1, true), new THREE.MeshBasicMaterial({ map: stormTex, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false, fog: false }));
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
