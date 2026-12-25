// Graphics: textures, materials, sky, trees, rocks, characters, weapons.
'use strict';
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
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
  g.add(shadowed(new THREE.Mesh(t, vcMat())), foliage); g.userData.foliage = foliage;
  g.scale.setScalar(s); g.rotation.y = rnd(0, 7);
  return g;
}
const ROCKS = [0, 1, 2].map(() => merge([[jitter(G.blob, 0.3), 0x8f8f8a, at(0, 0, 0)], [jitter(G.blob, 0.3), 0x7d8078, at(0.7, -0.3, 0.3, 0.6, 0.55, 0.6)], [jitter(G.blob, 0.3), 0x6f8a55, at(-0.1, 0.55, 0, 0.6, 0.3, 0.6)]]));
const rockModel = () => shadowed(new THREE.Mesh(ROCKS[Math.random() * 3 | 0], vcMat()));

// ---------- weapons ----------
// a side outline in (forward, up) coordinates, given thickness and rounded edges
function prof(points, thick, bevel) {
  const s = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1]))), b = bevel === undefined ? 0.012 : bevel;
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.005, thick - b * 2), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.7, bevelSegments: 2, steps: 1 });
  g.translate(0, 0, -g.parameters.options.depth / 2); g.rotateY(-Math.PI / 2);
  return g;
}
const I = new THREE.Matrix4();
const barrel = (color, z, len, r, y) => [G.cyl, color, at(0, y, z + len / 2, r, len, r, Math.PI / 2)];
const ring = (color, z, r, y, w) => [G.cyl, color, at(0, y, z, r, w || 0.025, r, Math.PI / 2)];
const guard = (z, y) => [prof([[z, y], [z + 0.11, y], [z + 0.12, y - 0.025], [z + 0.1, y - 0.075], [z + 0.015, y - 0.075], [z, y - 0.06], [z + 0.012, y - 0.055], [z + 0.025, y - 0.062], [z + 0.09, y - 0.062], [z + 0.105, y - 0.02], [z, y - 0.012]], 0.03, 0.004), 0x1b1d21, I];
const trigger = (z, y) => [prof([[z, y], [z + 0.018, y], [z + 0.012, y - 0.045], [z - 0.004, y - 0.052], [z + 0.002, y - 0.035]], 0.016, 0.003), 0x8a9098, I];
const grip = (z, y, color) => [prof([[z - 0.035, y], [z + 0.045, y], [z + 0.02, y - 0.09], [z - 0.005, y - 0.17], [z - 0.085, y - 0.165], [z - 0.065, y - 0.08]], 0.065), color, I];
const rail = (from, to, y) => { const r = []; for (let z = from; z < to; z += 0.045) r.push([G.box, 0x1b1d21, at(0, y, z, 0.05, 0.025, 0.026)]); return r; };
const pins = list => list.flatMap(([z, y]) => [[G.cyl, 0xb8bec6, at(0.052, y, z, 0.012, 0.012, 0.012, 0, 0, Math.PI / 2)], [G.cyl, 0xb8bec6, at(-0.052, y, z, 0.012, 0.012, 0.012, 0, 0, Math.PI / 2)]]);
const DARK = 0x2a2d33, STEEL = 0x596069, BLACK = 0x17181b, TAN = 0x8a7a58, WOOD = 0x7a4522;
const GUNDEF = {
  pick: {
    metal: [[prof([[0.55, 0.2], [0.63, 0.22], [0.68, 0.14], [0.72, -0.05], [0.68, -0.14], [0.64, -0.04], [0.56, 0.02], [0.5, 0.05], [0.36, 0.0], [0.42, 0.1], [0.52, 0.17]], 0.07), 0xaab4bd, I], ring(STEEL, 0.6, 0.05, 0.08, 0.1)],
    wood: [[G.cyl, WOOD, at(0, 0.08, 0.2, 0.032, 0.92, 0.032, Math.PI / 2)]],
    poly: [-0.2, -0.14, -0.08, -0.02].map(z => ring(BLACK, z, 0.04, 0.08, 0.035)),
  },
  rifle: {
    metal: [[prof([[-0.08, -0.02], [0.34, -0.02], [0.36, 0.02], [0.34, 0.09], [-0.06, 0.09], [-0.1, 0.05]], 0.095), DARK, I], barrel(STEEL, 0.66, 0.24, 0.022, 0.045), barrel(BLACK, 0.88, 0.09, 0.036, 0.045), ring(STEEL, 0.9, 0.04, 0.045), ring(STEEL, 0.945, 0.04, 0.045), ...rail(-0.05, 0.62, 0.107), [prof([[0.56, 0.11], [0.6, 0.11], [0.59, 0.19], [0.575, 0.19]], 0.02, 0.003), BLACK, I], [prof([[-0.04, 0.11], [0.02, 0.11], [0.015, 0.17], [-0.005, 0.17], [-0.01, 0.14], [-0.035, 0.17]], 0.05, 0.003), BLACK, I], ...pins([[0.02, 0.02], [0.2, 0.02], [0.3, 0.05]]), [G.box, BLACK, at(0.049, 0.055, 0.17, 0.004, 0.03, 0.09)], trigger(0.035, -0.02)],
    poly: [[prof([[0.34, -0.025], [0.66, -0.005], [0.67, 0.08], [0.34, 0.09]], 0.11, 0.022), TAN, I], ...[0.4, 0.47, 0.54, 0.61].map(z => [G.box, BLACK, at(0, 0.035, z, 0.116, 0.022, 0.04)]), [prof([[0.14, -0.02], [0.25, -0.02], [0.3, -0.13], [0.34, -0.24], [0.24, -0.27], [0.2, -0.16]], 0.06), BLACK, I], grip(-0.01, -0.02, BLACK), guard(0.035, -0.02), [prof([[-0.1, 0.06], [-0.16, 0.065], [-0.38, 0.05], [-0.42, 0.03], [-0.42, -0.14], [-0.37, -0.15], [-0.22, -0.04], [-0.1, -0.01]], 0.075, 0.018), TAN, I], [G.box, BLACK, at(0, -0.05, -0.43, 0.08, 0.2, 0.03)], [G.box, 0x3a6ff0, at(0, 0.035, 0.09, 0.102, 0.018, 0.12)]],
    muzzle: [0.045, 0.97], eject: [0.06, 0.17],
  },
  shotgun: {
    metal: [[prof([[-0.1, -0.035], [0.24, -0.035], [0.26, 0.085], [-0.05, 0.085], [-0.11, 0.04]], 0.095), DARK, I], barrel(STEEL, 0.24, 0.7, 0.035, 0.055), barrel(DARK, 0.24, 0.6, 0.028, -0.012), ring(BLACK, 0.85, 0.042, 0.022, 0.05), ring(BLACK, 0.935, 0.041, 0.055), [G.ball, 0xd8b050, at(0, 0.105, 0.9, 0.012, 0.014, 0.012)], ...pins([[0.0, 0.0], [0.15, 0.0]]), [G.box, BLACK, at(0.049, 0.035, 0.1, 0.004, 0.045, 0.11)], trigger(0.0, -0.035)],
    wood: [[prof([[0.36, -0.06], [0.62, -0.055], [0.64, 0.02], [0.36, 0.02]], 0.1, 0.028), WOOD, I], [prof([[-0.1, 0.05], [-0.18, 0.03], [-0.46, 0.0], [-0.48, -0.17], [-0.42, -0.18], [-0.22, -0.1], [-0.14, -0.11], [-0.1, -0.035]], 0.08, 0.024), WOOD, I]],
    poly: [...[0.4, 0.45, 0.5, 0.55].map(z => [G.box, 0x5a3218, at(0, -0.02, z, 0.106, 0.06, 0.016)]), [G.box, BLACK, at(0, -0.085, -0.475, 0.085, 0.18, 0.03, 0.08)], guard(0.0, -0.035), [G.box, 0x2fbf4a, at(0, 0.02, 0.19, 0.102, 0.11, 0.022)]],
    muzzle: [0.055, 0.95], eject: [0.035, 0.1],
  },
  smg: {
    metal: [[prof([[-0.1, -0.01], [0.3, -0.01], [0.32, 0.03], [0.3, 0.095], [-0.08, 0.095], [-0.11, 0.06]], 0.1, 0.02), DARK, I], barrel(STEEL, 0.3, 0.13, 0.026, 0.045), barrel(BLACK, 0.42, 0.2, 0.045, 0.045), ...[0.45, 0.5, 0.55, 0.6].map(z => ring(STEEL, z, 0.047, 0.045, 0.008)), ...rail(-0.04, 0.27, 0.113), ...pins([[0.0, 0.03], [0.22, 0.03]]), [G.box, BLACK, at(0.052, 0.055, 0.12, 0.004, 0.028, 0.08)], trigger(0.035, -0.01), [G.cyl, STEEL, at(0, 0.03, -0.24, 0.012, 0.28, 0.012, Math.PI / 2)], [G.cyl, STEEL, at(0, -0.04, -0.22, 0.012, 0.28, 0.012, Math.PI / 2 - 0.25)]],
    poly: [grip(-0.01, -0.01, BLACK), guard(0.035, -0.01), [prof([[0.17, -0.01], [0.25, -0.01], [0.27, -0.33], [0.19, -0.33]], 0.05), BLACK, I], [prof([[0.26, -0.01], [0.33, -0.01], [0.35, -0.13], [0.3, -0.14]], 0.05), BLACK, I], [G.box, BLACK, at(0, -0.02, -0.38, 0.07, 0.17, 0.035)], [G.box, 0xb04af0, at(0, 0.035, 0.07, 0.108, 0.02, 0.16)]],
    muzzle: [0.045, 0.64], eject: [0.065, 0.12],
  },
  sniper: {
    metal: [[prof([[-0.1, 0.0], [0.26, 0.0], [0.27, 0.07], [-0.08, 0.08]], 0.085), DARK, I], barrel(STEEL, 0.26, 0.85, 0.022, 0.04), barrel(DARK, 0.26, 0.28, 0.034, 0.04), barrel(BLACK, 1.1, 0.13, 0.038, 0.04), ...[1.13, 1.17, 1.21].map(z => ring(STEEL, z, 0.042, 0.04, 0.012)), barrel(BLACK, -0.02, 0.32, 0.042, 0.17), barrel(BLACK, 0.3, 0.11, 0.064, 0.17), barrel(BLACK, -0.12, 0.1, 0.055, 0.17), ring(0x7fc8ff, 0.412, 0.054, 0.17, 0.006), ring(0x7fc8ff, -0.122, 0.045, 0.17, 0.006), [G.cyl, STEEL, at(0, 0.23, 0.13, 0.022, 0.05, 0.022)], [G.cyl, STEEL, at(0.055, 0.17, 0.13, 0.022, 0.05, 0.022, 0, 0, Math.PI / 2)], ...[0.04, 0.24].map(z => [G.box, DARK, at(0, 0.11, z, 0.04, 0.07, 0.035)]), [G.cyl, STEEL, at(0.075, 0.03, 0.0, 0.012, 0.09, 0.012, 0, 0, Math.PI / 2 - 0.35)], [G.ball, BLACK, at(0.12, 0.012, 0.0, 0.028, 0.028, 0.028)], trigger(0.0, 0.0), ...[-0.05, 0.05].map(x => [G.cyl, STEEL, at(x, -0.01, 0.66, 0.009, 0.3, 0.009, Math.PI / 2, 0, 0)])],
    wood: [[prof([[0.6, 0.02], [0.25, 0.015], [-0.08, 0.015], [-0.2, 0.05], [-0.46, 0.05], [-0.48, -0.15], [-0.42, -0.16], [-0.24, -0.08], [-0.1, -0.12], [-0.04, -0.06], [0.58, -0.035]], 0.085, 0.022), 0x55381f, I]],
    poly: [[prof([[0.11, -0.035], [0.19, -0.035], [0.19, -0.12], [0.12, -0.13]], 0.05), BLACK, I], guard(0.0, -0.035), [G.box, BLACK, at(0, -0.05, -0.485, 0.09, 0.22, 0.03, 0.08)], [G.box, BLACK, at(0, 0.075, -0.3, 0.07, 0.04, 0.2)], [G.box, 0xffa020, at(0, -0.008, 0.34, 0.092, 0.03, 0.05)]],
    muzzle: [0.04, 1.24], eject: [0.05, 0.12],
  },
};
const FINISH = { metal: { rough: 0.32, metal: 0.8 }, poly: { rough: 0.62, metal: 0.1 }, wood: { rough: 0.5, metal: 0.05 } };
const gunGeos = {};
// each gun wears its own bold colour, and everything is beefed up sideways
const SKIN_OF = { pick: [0xaab4bd, 0x35d0c8], rifle: [TAN, 0x2f7cf0], shotgun: [DARK, 0x34b84a], smg: [DARK, 0xa347ee], sniper: [0x55381f, 0xf08a1c] };
const GUN_SCALE = 0.88, FAT = 1.15, TALL = 1.02;
for (const id in GUNDEF) {
  const [from, to] = SKIN_OF[id];
  gunGeos[id] = Object.keys(FINISH).filter(f => GUNDEF[id][f]).map(f => [merge(GUNDEF[id][f].map(([g, c, m]) => [g, c === from ? to : c, m])).scale(FAT, TALL, 1), f]);
}
function gunModel(id) {
  const g = new THREE.Group();
  for (const [geo, finish] of gunGeos[id]) g.add(shadowed(new THREE.Mesh(geo, mat(0xffffff, Object.assign({ vc: true }, FINISH[finish])))));
  return g;
}

// ---------- characters ----------
const SKINS = [0xe9b996, 0xd09a72, 0xac7450, 0x80533a, 0xf0ccae];
const HAIR = [0x2a1a10, 0x5c361c, 0xc49646, 0x151313, 0x8f3a20, 0x9a948c];
const shade = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();
// a smooth solid of revolution through [radius, height] points, flattened front to back
const turned = (color, pts, x, z, flat) => [new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 20), color, at(x || 0, 0, z || 0, 1, 1, flat || 1)];
const limb = (color, x, y0, y1, r0, r1, z) => [new THREE.CylinderGeometry(r1, r0, y1 - y0, 14, 1, true), color, at(x, (y0 + y1) / 2, z || 0)];
const orb = (color, x, y, z, sx, sy, sz, rx, ry, rz) => [G.ball, color, at(x, y, z, sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz, rx, ry, rz)];
const slab = (color, x, y, z, w, h, d, rx, ry, rz) => [G.box, color, at(x, y, z, w, h, d, rx, ry, rz)];
const weave = canvasTex(128, (g, s) => {
  g.fillStyle = grey(236); g.fillRect(0, 0, s, s);
  for (let i = 0; i < s; i += 4) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(i, 0, 2, s); g.fillRect(0, i, s, 1); }
  speckle(g, s, 900, 150, 255, 3);
}, 3);
const charMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: weave, roughness: 0.72, envMapIntensity: 0.7 });
charMat.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
    float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
    gl_FragColor.rgb += (diffuseColor.rgb * 0.9 + vec3(0.12, 0.16, 0.24)) * rim;
    #include <tonemapping_fragment>`);
};
const bodyCache = {};
const blobTex = canvasTex(64, (g, s) => { const q = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); q.addColorStop(0, 'rgba(0,0,0,.6)'); q.addColorStop(0.55, 'rgba(0,0,0,.3)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, s, s); });
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function characterModel(color, i) {
  const skin = SKINS[i % SKINS.length], lip = shade(skin, 0.72), hair = HAIR[(i * 5 + 1) % HAIR.length], pants = [0x2f3d57, 0x46523a, 0x2c2c32, 0x6a543c][i % 4];
  const shirt = color, dark = shade(color, 0.55), vest = [0x33382f, 0x3b3430, 0x2b313a][i % 3], boot = 0x35271b, woman = i % 2 === 1;
  let part = 0;
  const mesh = parts => { const key = color + ':' + i + ':' + part++; return shadowed(new THREE.Mesh(bodyCache[key] || (bodyCache[key] = merge(parts)), charMat)); };
  const g = new THREE.Group(), legs = [], knees = [];
  for (const x of [-0.125, 0.125]) {
    const hip = new THREE.Group(), knee = new THREE.Group();
    hip.position.set(x, 0.95, 0); knee.position.y = -0.43;
    hip.add(mesh([orb(pants, 0, 0, 0, 0.12, 0.11, 0.12), limb(pants, 0, -0.43, 0, 0.082, 0.122), slab(shade(pants, 0.75), x > 0 ? 0.105 : -0.105, -0.2, 0, 0.035, 0.14, 0.11)]));
    knee.add(mesh([orb(pants, 0, 0, 0, 0.082), limb(pants, 0, -0.27, 0, 0.066, 0.082, 0), orb(pants, 0, -0.08, -0.018, 0.078, 0.12, 0.074), orb(vest, 0, -0.01, 0.068, 0.062, 0.08, 0.04),
      limb(boot, 0, -0.47, -0.24, 0.11, 0.098), orb(boot, 0, -0.45, 0.035, 0.115, 0.095, 0.15), orb(boot, 0, -0.47, 0.135, 0.105, 0.075, 0.11), orb(0x141414, 0, -0.51, 0.065, 0.118, 0.028, 0.2),
      turned(dark, [[0.102, -0.265], [0.115, -0.235], [0.096, -0.215]]), ...[-0.33, -0.375, -0.42].map(y => slab(0xc8b890, 0, y, 0.087 + (-0.33 - y) * 0.45, 0.08, 0.012, 0.012))]));
    hip.add(knee); g.add(hip); legs.push(hip); knees.push(knee);
  }
  const w = woman ? 0.92 : 1;
  const body = [
    turned(pants, [[0.001, 0.86], [0.2, 0.9], [0.225 * (woman ? 1.06 : 1), 1.0], [0.2, 1.07]], 0, 0, 0.68),
    turned(shirt, [[0.18 * w, 1.05], [0.168 * w, 1.14], [0.23 * w, 1.28], [0.295 * w, 1.42], [0.29 * w, 1.5], [0.21 * w, 1.57], [0.09, 1.62], [0.001, 1.63]], 0, 0, 0.66),
    turned(0x1c1a18, [[0.19, 1.045], [0.196, 1.065], [0.19, 1.09]], 0, 0, 0.7), slab(0xc9a54a, 0, 1.068, 0.138, 0.07, 0.05, 0.02),
    turned(vest, [[0.2 * w, 1.19], [0.248 * w, 1.29], [0.308 * w, 1.42], [0.295 * w, 1.49]], 0, 0, 0.7),
    ...[-0.12, 0, 0.12].map(x => slab(shade(vest, 1.35), x * w, 1.25, 0.165, 0.09, 0.11, 0.05)),
    ...[-0.14, 0.14].map(x => slab(vest, x * w, 1.53, 0.02, 0.065, 0.11, 0.3)),
    slab(0x8a8f96, 0, 1.4, 0.19, 0.012, 0.16, 0.012), orb(0xd8b050, 0.1, 1.42, 0.185, 0.022, 0.022, 0.01),
    orb(dark, 0, 1.36, -0.235, 0.19, 0.24, 0.12), slab(shade(dark, 0.8), 0, 1.27, -0.34, 0.22, 0.15, 0.07), slab(vest, 0, 1.45, -0.34, 0.2, 0.025, 0.03),
    [G.cyl, 0x6b7748, at(0, 1.6, -0.24, 0.07, 0.4, 0.07, 0, 0, Math.PI / 2)], ...[-0.11, 0.11].map(x => slab(vest, x, 1.6, -0.24, 0.035, 0.155, 0.155)),
    slab(0x2b2f27, 0.22 * w, 1.05, 0.03, 0.08, 0.13, 0.11), slab(0x2b2f27, -0.22 * w, 1.05, 0.03, 0.08, 0.13, 0.11),
    // neck
    limb(skin, 0, 1.58, 1.72, 0.07, 0.058), turned(shirt, [[0.092, 1.595], [0.078, 1.645]], 0, 0, 0.9),
  ];
  const head = [
    orb(skin, 0, 1.815, 0, 0.122, 0.145, 0.132), orb(skin, 0, 1.755, 0.025, 0.096, 0.082, 0.105), orb(skin, 0, 1.71, 0.075, 0.045, 0.028, 0.04),
    ...[-1, 1].flatMap(s => [orb(skin, s * 0.12, 1.81, -0.005, 0.02, 0.038, 0.028), orb(skin, s * 0.062, 1.785, 0.08, 0.042, 0.035, 0.04),
      orb(0xf4f1ec, s * 0.044, 1.828, 0.117, 0.021, 0.0125, 0.012), orb([0x4a3018, 0x2e5878, 0x3f6238][i % 3], s * 0.044, 1.828, 0.128, 0.0095, 0.0105, 0.004), orb(0x0c0c0c, s * 0.044, 1.828, 0.1315, 0.0045, 0.005, 0.002),
      slab(skin, s * 0.044, 1.843, 0.119, 0.048, 0.01, 0.022, 0.2), slab(hair, s * 0.047, 1.862, 0.124, 0.052, 0.011, 0.014, 0.15, 0, -s * 0.09), orb(lip, s * 0.012, 1.772, 0.136, 0.011, 0.01, 0.01)]),
    [new THREE.CylinderGeometry(0.009, 0.022, 0.066, 10), skin, at(0, 1.8, 0.133, 1, 1, 1, -0.28)], orb(skin, 0, 1.775, 0.142, 0.017, 0.015, 0.015),
    orb(lip, 0, 1.744, 0.12, 0.036, 0.008, 0.012), orb(shade(lip, 1.15), 0, 1.731, 0.117, 0.03, 0.009, 0.012),
    // hair
    orb(hair, 0, 1.875, -0.028, 0.137, 0.112, 0.14), orb(hair, 0, 1.82, -0.058, 0.124, 0.12, 0.1),
  ];
  if (woman) head.push(orb(hair, 0, 1.87, -0.16, 0.06), limb(hair, 0, 1.6, 1.86, 0.02, 0.055, -0.185), orb(hair, 0.085, 1.9, 0.06, 0.06, 0.035, 0.075, 0, 0, -0.5));
  const gear = i % 6, bright = 0xffd23c;
  if (gear === 0) head.push(orb(hair, 0, 1.73, 0.055, 0.085, 0.05, 0.08), turned(dark, [[0.14, 1.89], [0.132, 1.94], [0.09, 1.985], [0.001, 2.0]], 0, -0.012, 1.04), orb(dark, 0, 1.9, 0.13, 0.095, 0.012, 0.09, 0.12));
  if (gear === 1) head.push(...[-1, 1].flatMap(k => [orb(shirt, k * 0.145, 1.81, -0.01, 0.042, 0.072, 0.062), orb(0x18181c, k * 0.13, 1.81, -0.01, 0.03, 0.08, 0.07), slab(0x18181c, k * 0.135, 1.9, -0.01, 0.022, 0.13, 0.045, 0, 0, k * 0.35)]), slab(0x18181c, 0, 1.985, -0.01, 0.21, 0.025, 0.05));
  if (gear === 2) head.push(turned(0x222228, [[0.142, 1.875], [0.146, 1.905]], 0, -0.012, 1.02), ...[-0.055, 0.055].flatMap(x => [orb(0x222228, x, 1.905, 0.118, 0.048, 0.038, 0.028), orb(bright, x, 1.905, 0.138, 0.034, 0.026, 0.014)]));
  if (gear === 3) head.push(turned(dark, [[0.075, 1.69], [0.118, 1.73], [0.134, 1.79], [0.128, 1.805]], 0, 0.012, 1.06), ...[0, 1, 2, 3, 4].map(k => orb(hair, (k - 2) * 0.045, 1.975 - Math.abs(k - 2) * 0.015, 0.02, 0.035, 0.085, 0.05, -0.35, 0, -(k - 2) * 0.3)));
  if (gear === 4) head.push(turned(shirt, [[0.15, 1.875], [0.146, 1.94], [0.11, 1.995], [0.001, 2.02]], 0, -0.02, 1.08), slab(0xffffff, 0, 2.005, -0.02, 0.045, 0.035, 0.27), ...[-1, 1].map(k => orb(dark, k * 0.135, 1.85, -0.02, 0.03, 0.06, 0.06)));
  if (gear === 5) head.push(...[[0, 1.99, 0.03], [0.07, 1.96, 0.05], [-0.07, 1.96, 0.05], [0.03, 1.985, -0.06], [-0.05, 1.975, -0.05]].map(([x, y, z]) => orb(hair, x, y, z, 0.045, 0.085, 0.05, z * 4, 0, -x * 6)), turned(bright, [[0.139, 1.882], [0.143, 1.9]], 0, -0.012, 1.02));
  // shoulder armour and a chest badge
  if (i % 4 < 2) for (const k of [-1, 1]) body.push(orb(dark, k * 0.34 * w, 1.555, 0, 0.125, 0.07, 0.13, 0, 0, -k * 0.35), slab(bright, k * 0.36 * w, 1.6, 0, 0.09, 0.02, 0.1, 0, 0, -k * 0.35));
  body.push(slab(bright, -0.11 * w, 1.42, 0.2, 0.075, 0.075, 0.025, 0, 0, 0.78));
  g.add(mesh(body));
  const skull = mesh(head); if (!skull.geometry.userData.moved) { skull.geometry.translate(0, -1.66, 0); skull.geometry.userData.moved = true; } skull.position.y = 1.66; skull.scale.setScalar(1.16); g.add(skull);
  const arms = [-1, 1].map(s => {
    const arm = new THREE.Group(); arm.position.set(s * 0.35 * w, 1.49, 0);
    arm.add(mesh([orb(shirt, 0, 0, 0, 0.122, 0.13, 0.122), limb(shirt, 0, -0.29, 0, 0.074, 0.108), orb(dark, 0, -0.14, 0, 0.082, 0.03, 0.082), orb(shirt, 0, -0.29, 0, 0.064),
      limb(skin, 0, -0.52, -0.29, 0.05, 0.072), turned(vest, [[0.066, -0.53], [0.082, -0.46], [0.07, -0.42]]),
      orb(0x26262a, 0, -0.585, 0.005, 0.066, 0.088, 0.056), orb(0x26262a, -s * 0.052, -0.565, 0.035, 0.029, 0.055, 0.029, 0, 0, -s * 0.5),
      ...[-0.036, 0, 0.036].map(x => orb(skin, x, -0.67, 0.016, 0.02, 0.045, 0.025, 0.3))]));
    g.add(arm); return arm;
  });
  const hand = new THREE.Group(); hand.position.set(-0.24, 1.24, 0.34); g.add(hand);
  const glider = new THREE.Group();
  glider.add(mesh([-2, -1, 0, 1, 2].map(k => [G.box, k % 2 ? 0xffffff : color, at(k * 0.62, -k * k * 0.09, 0, 0.66, 0.07, 1.3, 0, 0, -k * 0.16)]).concat([[G.cyl, 0x333333, at(-0.5, -0.5, 0, 0.02, 1.1, 0.02, 0, 0, -0.5)], [G.cyl, 0x333333, at(0.5, -0.5, 0, 0.02, 1.1, 0.02, 0, 0, 0.5)]])));
  glider.position.y = 3.2; g.add(glider);
  g.rotation.order = 'YXZ'; scene.add(g);
  const blob = new THREE.Mesh(blobGeo, blobMat); blob.scale.set(1.5, 1, 1.5); blob.position.y = 0.09; g.add(blob); g.userData.blob = blob;
  return { g, legs, knees, arms, hand, glider };
}

// ---------- sky ----------
// smooth noise that wraps left to right, for clouds and ground patches
function noise2(x, y, wrap) {
  const h = (i, j) => { const n = Math.sin(((i % wrap) + wrap) % wrap * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
function fbm(x, y, wrap) { let s = 0, a = 0.5; for (let o = 0; o < 5; o++) { s += a * noise2(x, y, wrap); x *= 2; y *= 2; wrap *= 2; a *= 0.5; } return s; }
function makeSky() {
  const tex = canvasTex(1024, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s / 2); gr.addColorStop(0, '#1f5cbf'); gr.addColorStop(0.55, '#5fa0e8'); gr.addColorStop(0.9, '#b4d8f4'); gr.addColorStop(1, '#dbe9f4');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    const sun = g.createRadialGradient(421, 194, 0, 421, 194, 130); sun.addColorStop(0, '#ffffff'); sun.addColorStop(0.09, '#fffdf0'); sun.addColorStop(0.13, 'rgba(255,240,200,.55)'); sun.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = sun; g.fillRect(291, 64, 260, 260);
    const img = g.getImageData(0, 0, s, s / 2), d = img.data;
    for (let y = 40; y < s / 2; y++) for (let x = 0; x < s; x++) {
      const n = fbm(x / s * 9, y / 46, 9), c = clamp01((n - 0.48) * 4.2) * clamp01((y - 40) / 90) * clamp01((s / 2 - y) / 40);
      if (!c) continue;
      const lit = clamp01((n - fbm(x / s * 9, (y - 9) / 46, 9)) * 5 + 0.5), k = (y * s + x) * 4; // bright tops, grey bellies
      d[k] += (188 + 67 * lit - d[k]) * c; d[k + 1] += (200 + 55 * lit - d[k + 1]) * c; d[k + 2] += (218 + 36 * lit - d[k + 2]) * c;
    }
    g.putImageData(img, 0, 0);
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.Mesh(new THREE.SphereGeometry(950, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
}
