// Graphics: textures, materials, sky, trees, rocks, characters, weapons.
'use strict';
const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- procedural textures (near white, tinted by the material colour) ----------
function canvasTex(size, draw, rep) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep, rep);
  return t;
}
const grey = v => `rgb(${v},${v},${v})`;
function speckle(g, s, n, lo, hi, r) { for (let i = 0; i < n; i++) { g.fillStyle = grey(rnd(lo, hi) | 0); g.globalAlpha = 0.5; g.fillRect(rnd(0, s), rnd(0, s), rnd(1, r), rnd(1, r)); } g.globalAlpha = 1; }
const TEX = {
  plank: canvasTex(256, (g, s) => {
    for (let i = 0; i < 6; i++) {
      const y = i * s / 6; g.fillStyle = grey(rnd(205, 250) | 0); g.fillRect(0, y, s, s / 6);
      for (let k = 0; k < 14; k++) { g.strokeStyle = 'rgba(60,30,0,.18)'; g.beginPath(); const gy = y + rnd(4, s / 6 - 4); g.moveTo(0, gy); g.bezierCurveTo(s / 3, gy + rnd(-4, 4), s * 0.6, gy + rnd(-4, 4), s, gy); g.stroke(); }
      g.fillStyle = 'rgba(30,15,0,.55)'; g.fillRect(0, y, s, 3); const x = rnd(20, s - 20); g.fillRect(x, y, 3, s / 6);
      g.fillStyle = '#555'; for (const nx of [x - 8, x + 9]) g.fillRect(nx, y + 10, 4, 4);
    }
  }),
  brick: canvasTex(256, (g, s) => {
    g.fillStyle = grey(165); g.fillRect(0, 0, s, s);
    for (let r = 0; r < 10; r++) for (let c = -1; c < 6; c++) { g.fillStyle = grey(rnd(200, 255) | 0); g.fillRect(c * 52 + (r % 2) * 26 + 2, r * 25.6 + 2, 48, 22); }
    speckle(g, s, 1400, 90, 255, 3);
  }),
  shingle: canvasTex(256, (g, s) => {
    for (let r = 0; r < 8; r++) for (let c = -1; c < 9; c++) {
      const x = c * 32 + (r % 2) * 16, y = r * 32; g.fillStyle = grey(rnd(175, 250) | 0); g.fillRect(x, y, 31, 32);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y + 27, 31, 5); g.fillRect(x + 30, y, 2, 32);
    }
  }),
  grass: canvasTex(512, (g, s) => {
    g.fillStyle = '#6fa23a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) { const x = rnd(0, s), y = rnd(0, s), r = rnd(15, 55); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, ['rgba(175,200,80,.35)', 'rgba(60,120,40,.35)', 'rgba(150,140,70,.22)'][i % 3]); gr.addColorStop(1, 'rgba(120,170,60,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 9000; i++) { g.strokeStyle = ['#5d9433', '#a5cf5c', '#78ad40', '#bcd873'][i % 4]; g.beginPath(); const x = rnd(0, s), y = rnd(0, s); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - rnd(2, 7)); g.stroke(); }
  }, 34),
  dirt: canvasTex(128, (g, s) => { g.fillStyle = grey(225); g.fillRect(0, 0, s, s); speckle(g, s, 1500, 130, 255, 4); }, 4),
  leaf: canvasTex(128, (g, s) => { g.fillStyle = grey(190); g.fillRect(0, 0, s, s); for (let i = 0; i < 700; i++) { g.fillStyle = grey(rnd(130, 255) | 0); g.beginPath(); g.ellipse(rnd(0, s), rnd(0, s), rnd(2, 6), rnd(1, 3), rnd(0, 3), 0, 7); g.fill(); } }, 2),
};

// bumps in the texture become real surface relief
function normalFrom(tex, strength) {
  const src = tex.image, s = src.width, d = src.getContext('2d').getImageData(0, 0, s, s).data;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), out = g.createImageData(s, s);
  const h = (x, y) => d[(((y + s) % s) * s + ((x + s) % s)) * 4 + 1] / 255;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const nx = (h(x - 1, y) - h(x + 1, y)) * strength, ny = (h(x, y + 1) - h(x, y - 1)) * strength, l = Math.hypot(nx, ny, 1), i = (y * s + x) * 4;
    out.data[i] = (nx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.copy(tex.repeat); t.anisotropy = 4;
  return t;
}
const NORMALS = {};
for (const k of ['plank', 'brick', 'shingle', 'grass', 'dirt']) NORMALS[k] = normalFrom(TEX[k], k === 'grass' || k === 'dirt' ? 1.5 : 3);
TEX.waves = canvasTex(256, (g, s) => {
  g.fillStyle = grey(128); g.fillRect(0, 0, s, s);
  for (let i = 0; i < 500; i++) { const x = rnd(20, s - 20), y = rnd(20, s - 20), r = rnd(6, 20); const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i % 2 ? 'rgba(255,255,255,.3)' : 'rgba(0,0,0,.3)'); q.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
});
NORMALS.waves = TEX.waves = Object.assign(normalFrom(TEX.waves, 4), {}); TEX.waves.repeat.set(70, 70);

// sway the upper part of a material in the wind
const wind = { value: 0 };
function windy(m, amount) {
  m.onBeforeCompile = shader => {
    shader.uniforms.wind = wind;
    shader.vertexShader = 'uniform float wind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x + instanceMatrix[3].z;
      #else
        float phase = modelMatrix[3].x + modelMatrix[3].z;
      #endif
      float sway = sin(wind * 1.7 + phase * 0.35 + position.y) * ${amount.toFixed(3)} * position.y;
      transformed.x += sway; transformed.z += sway * 0.6;`);
  };
  m.customProgramCacheKey = () => 'wind' + amount;
  return m;
}

const leafCard = canvasTex(256, (g, s) => {
  for (let i = 0; i < 150; i++) {
    const a = rnd(0, 7), r = Math.sqrt(Math.random()) * s * 0.42, x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r, t = rnd(0, 7);
    g.save(); g.translate(x, y); g.rotate(t);
    g.fillStyle = grey(rnd(150, 255) | 0); g.beginPath(); g.ellipse(0, 0, rnd(13, 22), rnd(6, 10), 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.moveTo(-16, 0); g.lineTo(16, 0); g.stroke(); g.restore();
  }
});
const leavesMat = windy(new THREE.MeshStandardMaterial({ map: leafCard, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }), 0.012);
const leavesDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafCard, alphaTest: 0.5 });
// many small leafy cards inside an egg shape, lit as one rounded crown
function crown(list, color, n, cy, rx, ry, size, center) {
  const plane = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < n; i++) {
    const u = rnd(-1, 1), a = rnd(0, 7), r = Math.cbrt(Math.random()), q = Math.sqrt(1 - u * u) * r;
    const p = new THREE.Vector3(Math.cos(a) * q * rx + center[0], u * r * ry + cy, Math.sin(a) * q * rx + center[1]), s = rnd(0.7, 1.3) * size;
    const g = plane.clone().applyMatrix4(at(p.x, p.y, p.z, s, s, s, rnd(-0.7, 0.7), rnd(0, 7), rnd(-0.7, 0.7)));
    const out = new THREE.Vector3(p.x - center[0], (p.y - cy) + ry * 0.3, p.z - center[1]).normalize();
    for (let k = 0; k < g.attributes.normal.count; k++) g.attributes.normal.setXYZ(k, out.x, out.y, out.z);
    list.push([g, color[i % color.length], new THREE.Matrix4()]);
  }
}

const mats = {};
function mat(color, opts) {
  opts = opts || {};
  const key = color + '|' + (opts.tex || '') + '|' + (opts.vc ? 1 : 0) + '|' + (opts.rough || '') + (opts.metal || '');
  if (mats[key]) return mats[key];
  const m = new THREE.MeshStandardMaterial({ color: lin(color), envMapIntensity: 0.6, roughness: opts.rough || 0.85, metalness: opts.metal || 0, vertexColors: !!opts.vc });
  if (opts.tex) { m.map = TEX[opts.tex]; m.normalMap = NORMALS[opts.tex]; }
  return mats[key] = m;
}
const vcMat = () => mat(0xffffff, { vc: true, rough: 0.8 });

// merge [geometry, colour, matrix] parts into one vertex-coloured geometry (one draw call)
function merge(parts) {
  const pos = [], nor = [], uv = [], col = [];
  for (const [geo, color, m] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m);
    const c = lin(color), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); col.push(c.r, c.g, c.b); }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const at = (x, y, z, sx, sy, sz, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
const G = {
  box: new THREE.BoxGeometry(1, 1, 1), ball: new THREE.SphereGeometry(1, 20, 14), blob: new THREE.IcosahedronGeometry(1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 18), trunk: new THREE.CylinderGeometry(0.6, 1, 1, 9), cone: new THREE.ConeGeometry(1, 1, 11),
};
function shadowed(m) { m.castShadow = m.receiveShadow = true; return m; }

// ---------- trees and rocks (a few shared variants) ----------
function jitter(geo, amt) {
  const g = geo.clone(), p = g.attributes.position, seen = {};
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3), s = seen[k] || (seen[k] = 1 + rnd(-amt, amt));
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  g.computeVertexNormals(); return g;
}
const TREES = [0, 1, 2, 3].map(v => {
  const trunk = [[G.trunk, 0x7a5030, at(0, 2, 0, 0.42, 4, 0.42)]], leaves = [];
  if (v < 2) { // pine: narrowing tiers of needle clusters
    for (let k = 0; k < 7; k++) crown(leaves, [0x2f6d3a, 0x3f8446, 0x26592f], 34 - k * 3, 2.3 + k * 0.8, 2.3 - k * 0.3, 0.45, 1.25 - k * 0.09, [0, 0]);
  } else { // broadleaf
    const hue = v === 2 ? [0x5b9c34, 0x74b541, 0x8fc94a] : [0x468f38, 0x65a83f, 0xa3bd45];
    for (const a of [0.5, 2.6, 4.7]) {
      trunk.push([G.trunk, 0x7a5030, at(Math.cos(a) * 0.7, 3.8, Math.sin(a) * 0.7, 0.18, 2, 0.18, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7)]);
      crown(leaves, hue, 42, 4.9, 1.5, 1.3, 1.15, [Math.cos(a) * 1.2, Math.sin(a) * 1.2]);
    }
    crown(leaves, hue, 55, 6, 1.7, 1.4, 1.2, [0, 0]);
  }
  return [merge(trunk), merge(leaves)];
});
function treeModel() {
  const [t, l] = TREES[Math.random() * TREES.length | 0], g = new THREE.Group(), s = rnd(0.85, 1.25);
  const foliage = shadowed(new THREE.Mesh(l, leavesMat)); foliage.customDepthMaterial = leavesDepth;
  g.add(shadowed(new THREE.Mesh(t, vcMat())), foliage);
  g.scale.setScalar(s); g.rotation.y = rnd(0, 7);
  return g;
}
const ROCKS = [0, 1, 2].map(() => merge([[jitter(G.blob, 0.3), 0x8f8f8a, at(0, 0, 0)], [jitter(G.blob, 0.3), 0x7d8078, at(0.7, -0.3, 0.3, 0.6, 0.55, 0.6)], [jitter(G.blob, 0.3), 0x6f8a55, at(-0.1, 0.55, 0, 0.6, 0.3, 0.6)]]));
const rockModel = () => shadowed(new THREE.Mesh(ROCKS[Math.random() * 3 | 0], vcMat()));

// ---------- weapons ----------
const GUNPARTS = {
  pick: [[G.cyl, 0x8a5a30, at(0, 0.1, 0.2, 0.035, 0.035, 0.9, 0, 0, 0)], [G.box, 0x9aa4ad, at(0, 0.1, 0.62, 0.62, 0.08, 0.1)], [G.cone, 0xc8d0d8, at(-0.38, 0.1, 0.62, 0.06, 0.2, 0.06, 0, 0, Math.PI / 2)]],
  rifle: [[G.box, 0x2c2f36, at(0, 0, 0.2, 0.11, 0.17, 0.6)], [G.box, 0x3a6ff0, at(0, 0.02, 0.22, 0.12, 0.09, 0.34)], [G.cyl, 0x17191d, at(0, 0.03, 0.66, 0.028, 0.4, 0.028, Math.PI / 2)], [G.box, 0x17191d, at(0, -0.17, 0.22, 0.07, 0.24, 0.12, 0.3)], [G.box, 0x444a52, at(0, -0.02, -0.18, 0.09, 0.15, 0.24)], [G.box, 0x17191d, at(0, 0.13, 0.15, 0.05, 0.07, 0.18)]],
  shotgun: [[G.box, 0x6b3f22, at(0, -0.02, -0.12, 0.1, 0.15, 0.34)], [G.box, 0x2c2f36, at(0, 0.02, 0.18, 0.13, 0.15, 0.32)], [G.cyl, 0x22242a, at(0, 0.05, 0.6, 0.05, 0.55, 0.05, Math.PI / 2)], [G.box, 0x2fbf4a, at(0, -0.05, 0.55, 0.12, 0.09, 0.24)]],
  smg: [[G.box, 0x2c2f36, at(0, 0, 0.14, 0.12, 0.18, 0.4)], [G.box, 0xb04af0, at(0, 0.03, 0.14, 0.13, 0.07, 0.3)], [G.cyl, 0x17191d, at(0, 0.02, 0.42, 0.03, 0.18, 0.03, Math.PI / 2)], [G.box, 0x17191d, at(0, -0.2, 0.2, 0.07, 0.3, 0.09)]],
  sniper: [[G.box, 0x4a3420, at(0, -0.01, 0, 0.1, 0.15, 0.7)], [G.cyl, 0x17191d, at(0, 0.04, 0.72, 0.028, 0.8, 0.028, Math.PI / 2)], [G.cyl, 0x22242a, at(0, 0.17, 0.12, 0.055, 0.4, 0.055, Math.PI / 2)], [G.box, 0xffa020, at(0, 0.02, 0.3, 0.11, 0.1, 0.2)]],
};
const gunGeos = {};
for (const k in GUNPARTS) gunGeos[k] = merge(GUNPARTS[k]);
const gunModel = id => shadowed(new THREE.Mesh(gunGeos[id], mat(0xffffff, { vc: true, rough: 0.45, metal: 0.35 })));

// ---------- characters ----------
const SKINS = [0xf1c7a0, 0xd9a074, 0xb57a50, 0x8a5a3a, 0xf6d5b5];
const HAIR = [0x2a1a10, 0x6b3f1e, 0xd9a94a, 0x171717, 0xa03a20, 0xe8e2d8];
const capsule = (color, x, y0, y1, r, z) => [[G.cyl, color, at(x, (y0 + y1) / 2, z || 0, r, y1 - y0, r)], [G.ball, color, at(x, y0, z || 0, r, r, r)], [G.ball, color, at(x, y1, z || 0, r, r, r)]];
function characterModel(color, i) {
  const skin = SKINS[i % SKINS.length], hair = HAIR[(i * 5 + 1) % HAIR.length], pants = [0x33415c, 0x3d4a33, 0x2b2b30, 0x5a4632][i % 4];
  const dark = new THREE.Color(color).multiplyScalar(0.6).getHex(), mesh = parts => shadowed(new THREE.Mesh(merge(parts), vcMat()));
  const g = new THREE.Group(), legs = [], knees = [];
  for (const x of [-0.16, 0.16]) {
    const hip = new THREE.Group(), knee = new THREE.Group();
    hip.position.set(x, 0.95, 0); knee.position.y = -0.43;
    hip.add(mesh(capsule(pants, 0, -0.4, 0, 0.125)));
    knee.add(mesh([...capsule(pants, 0, -0.34, 0, 0.1), [G.box, 0x3b2a1c, at(0, -0.44, 0.06, 0.21, 0.17, 0.36)], [G.box, 0x151515, at(0, -0.51, 0.06, 0.23, 0.05, 0.39)], [G.box, 0x222428, at(0, -0.04, 0.09, 0.14, 0.14, 0.06)]]));
    hip.add(knee); g.add(hip); legs.push(hip); knees.push(knee);
  }
  const body = [
    [G.cyl, pants, at(0, 0.98, 0, 0.27, 0.16, 0.18)],
    [G.cyl, 0x1c1c20, at(0, 1.07, 0, 0.285, 0.08, 0.195)], [G.box, 0xd8b040, at(0, 1.07, 0.19, 0.1, 0.07, 0.03)],
    [G.cyl, color, at(0, 1.3, 0, 0.29, 0.42, 0.2)], [G.ball, color, at(0, 1.5, 0, 0.36, 0.2, 0.22)],
    [G.box, dark, at(0, 1.35, 0.19, 0.34, 0.3, 0.06)], [G.box, 0x222428, at(-0.1, 1.3, 0.23, 0.11, 0.13, 0.04)], [G.box, 0x222428, at(0.1, 1.3, 0.23, 0.11, 0.13, 0.04)],
    [G.box, dark, at(0, 1.34, -0.28, 0.42, 0.48, 0.22)], [G.cyl, 0x6d7a4a, at(0, 1.63, -0.28, 0.1, 0.5, 0.1, 0, 0, Math.PI / 2)],
    [G.cyl, skin, at(0, 1.66, 0, 0.09, 0.14, 0.09)], [G.ball, skin, at(0, 1.86, 0, 0.19, 0.22, 0.2)],
    [G.ball, skin, at(0, 1.83, 0.2, 0.035, 0.045, 0.04)],
    [G.ball, 0xffffff, at(-0.07, 1.89, 0.175, 0.035, 0.025, 0.02)], [G.ball, 0xffffff, at(0.07, 1.89, 0.175, 0.035, 0.025, 0.02)],
    [G.ball, 0x20242a, at(-0.07, 1.89, 0.195, 0.017, 0.017, 0.01)], [G.ball, 0x20242a, at(0.07, 1.89, 0.195, 0.017, 0.017, 0.01)],
    [G.box, hair, at(-0.07, 1.935, 0.19, 0.08, 0.018, 0.02)], [G.box, hair, at(0.07, 1.935, 0.19, 0.08, 0.018, 0.02)],
    [G.box, 0x8a3a30, at(0, 1.755, 0.175, 0.08, 0.018, 0.02)],
    [G.ball, hair, at(0, 1.96, -0.035, 0.215, 0.17, 0.22)],
  ];
  if (i % 3 === 0) body.push([G.ball, dark, at(0, 2.01, 0, 0.23, 0.14, 0.23)], [G.box, dark, at(0, 1.99, 0.22, 0.26, 0.04, 0.16)]);
  if (i % 3 === 1) body.push(...capsule(hair, 0, 1.68, 1.9, 0.08, -0.22));
  g.add(mesh(body));
  const arms = [-0.39, 0.39].map(x => {
    const arm = new THREE.Group(); arm.position.set(x, 1.5, 0);
    arm.add(mesh([[G.ball, color, at(0, 0, 0, 0.13, 0.13, 0.13)], ...capsule(color, 0, -0.3, 0, 0.09), ...capsule(skin, 0, -0.56, -0.32, 0.07), [G.ball, 0x26262c, at(0, -0.62, 0, 0.085, 0.095, 0.085)]]));
    g.add(arm); return arm;
  });
  const hand = new THREE.Group(); hand.position.set(0.24, 1.22, 0.34); g.add(hand);
  const glider = new THREE.Group();
  glider.add(mesh([-2, -1, 0, 1, 2].map(k => [G.box, k % 2 ? 0xffffff : color, at(k * 0.62, -k * k * 0.09, 0, 0.66, 0.07, 1.3, 0, 0, -k * 0.16)]).concat([[G.cyl, 0x333333, at(-0.5, -0.5, 0, 0.02, 1.1, 0.02, 0, 0, -0.5)], [G.cyl, 0x333333, at(0.5, -0.5, 0, 0.02, 1.1, 0.02, 0, 0, 0.5)]])));
  glider.position.y = 3.2; g.add(glider);
  g.rotation.order = 'YXZ'; scene.add(g);
  return { g, legs, knees, arms, hand, glider };
}

// ---------- sky ----------
function makeSky() {
  const tex = canvasTex(1024, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s / 2); gr.addColorStop(0, '#2f6fd0'); gr.addColorStop(0.65, '#7db8f0'); gr.addColorStop(1, '#d9ecf8');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    g.fillStyle = '#d9ecf8'; g.fillRect(0, s / 2, s, s / 2);
    for (let c = 0; c < 34; c++) {
      const cx = rnd(60, s - 60), cy = rnd(s * 0.14, s * 0.43), w = rnd(30, 90);
      for (let k = 0; k < 26; k++) { const x = cx + rnd(-w, w), y = cy + rnd(-9, 7), r = rnd(8, 24); const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
    }
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
}
