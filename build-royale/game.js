// Actors, combat, AI bots, controls, HUD.
'use strict';
const $ = id => document.getElementById(id);
const WEAPONS = {
  pick:    { name: 'Axe',     dmg: 20, rate: 0.45, range: 3.2, spread: 0, mag: 0, col: 0x999999 },
  rifle:   { name: 'Rifle',   dmg: 24, rate: 0.17, range: 130, spread: 0.022, mag: 30, reload: 2, col: 0x3a6ff0 },
  shotgun: { name: 'Shotgun', dmg: 11, rate: 0.9,  range: 28,  spread: 0.075, mag: 5, reload: 2.4, pellets: 8, col: 0x2fbf4a },
  smg:     { name: 'SMG',     dmg: 14, rate: 0.085, range: 55, spread: 0.045, mag: 35, reload: 1.8, col: 0xb04af0 },
  sniper:  { name: 'Sniper',  dmg: 95, rate: 1.6,  range: 260, spread: 0.002, mag: 1, reload: 2.2, col: 0xffa020 },
};
const GUNS = ['rifle', 'shotgun', 'smg', 'sniper'];
const NAMES = ['Nova', 'Biscuit', 'Juno', 'Pixel', 'Mango', 'Ziggy', 'Waffle', 'Comet', 'Pickle', 'Echo', 'Taco', 'Rook', 'Sunny', 'Gizmo', 'Fern', 'Bolt', 'Maple', 'Orbit', 'Noodle', 'Vex', 'Peaches', 'Dash', 'Cosmo'];
const DIFF = [{ err: 0.085, react: 1.1, dmg: 0.5, build: 0.25 }, { err: 0.05, react: 0.7, dmg: 0.7, build: 0.6 }, { err: 0.025, react: 0.35, dmg: 0.9, build: 0.95 }];
let difficulty = 1, actors = [], me = null, items = [], fx = [], running = false, elapsed = 0, spectate = null;

// ---------- sound ----------
let ac = null;
function beep(freq, dur, vol, type) {
  if (!ac || vol < 0.01) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(freq, ac.currentTime); o.frequency.exponentialRampToValueAtTime(freq / 3, ac.currentTime + dur);
  g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
}
const loud = p => me ? clamp(1 - me.pos.distanceTo(p) / 80, 0, 1) * 0.12 : 0;

// ---------- actors ----------
function makeModel(color) {
  const g = new THREE.Group();
  const legs = [-0.2, 0.2].map(x => { const l = new THREE.Group(); box(0.28, 0.8, 0.3, 0x2b2f45, l).position.y = -0.4; l.position.set(x, 0.8, 0); g.add(l); return l; });
  box(0.75, 0.7, 0.42, color, g).position.y = 1.15;
  box(0.48, 0.45, 0.45, 0xf0c090, g).position.y = 1.72;
  box(0.52, 0.16, 0.49, color, g).position.y = 1.98;
  box(0.4, 0.1, 0.05, 0x222233, g).position.set(0, 1.75, 0.23);
  for (const x of [-0.48, 0.48]) box(0.2, 0.65, 0.22, color, g).position.set(x, 1.15, 0);
  const gun = box(0.14, 0.16, 0.9, 0x888888, g); gun.position.set(0.4, 1.05, 0.45);
  const glider = new THREE.Group(); box(3, 0.1, 1.2, color, glider); glider.position.y = 3; g.add(glider);
  scene.add(g);
  return { g, legs, gun, glider };
}
function makeActor(name, bot, i) {
  const x = rand(-MAP + 15, MAP - 15), z = rand(-MAP + 15, MAP - 15);
  const a = {
    name, bot, pos: new THREE.Vector3(x, bot ? rand(35, 60) : 55, z), vy: 0, yaw: rand(0, 7), pitch: 0, ground: false, drop: true,
    hp: 100, shield: 0, alive: true, kills: 0, inv: ['pick'], sel: 0, ammo: {}, wood: bot ? 60 : 30, stone: 0, mat: 'wood',
    potions: 0, cool: 0, reload: 0, heal: 0, walk: 0,
    ai: { think: rand(0, 0.3), goal: null, target: null, seen: 0, strafe: 1, buildCool: 0, stuck: 0 },
    ...makeModel(bot ? new THREE.Color().setHSL(i / 23, 0.75, 0.55).getHex() : 0xffd83d),
  };
  return a;
}
const weapon = a => WEAPONS[a.inv[a.sel]];
const eye = a => new THREE.Vector3(a.pos.x, a.pos.y + 1.55, a.pos.z);
const dirOf = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

function hurt(a, dmg, by) {
  if (!a.alive) return;
  const s = by ? Math.min(a.shield, dmg) : 0; // storm ignores shields
  a.shield -= s; a.hp -= dmg - s; a.heal = 0;
  if (a === me && by) { $('hurt').style.opacity = 1; beep(120, 0.15, 0.15, 'sawtooth'); }
  if (by && a.bot) a.ai.target = by;
  if (a.hp <= 0) die(a, by);
}
function die(a, by) {
  a.alive = false; a.hp = 0; scene.remove(a.g);
  for (const w of a.inv) if (w !== 'pick') spawnItem(w, a.pos.x + rand(-1, 1), a.pos.y, a.pos.z + rand(-1, 1), a.ammo[w]);
  if (a.potions) spawnItem('potion', a.pos.x, a.pos.y, a.pos.z + 1, a.potions);
  if (by) { by.kills++; by.wood += 40; }
  feed(by ? `${by.name} ➜ ${a.name}` : `${a.name} got stuck in the spread`);
  const left = actors.filter(x => x.alive);
  if (a === me) { spectate = by && by.alive ? by : left[0]; endScreen(false, left.length + 1); }
  else if (left.length === 1 && left[0] === me) endScreen(true, 1);
}
let feedLines = [];
function feed(t) { feedLines = [t, ...feedLines].slice(0, 4); $('feed').textContent = ''; for (const l of feedLines) $('feed').append(l, document.createElement('br')); }
let msgT = 0;
function say(t, d) { $('msg').textContent = t; msgT = d || 1.5; }

// ---------- items ----------
function spawnItem(kind, x, y, z, n) {
  const m = new THREE.Group(), col = kind === 'potion' ? 0x35d0ff : WEAPONS[kind].col;
  box(kind === 'potion' ? 0.4 : 0.25, kind === 'potion' ? 0.55 : 0.3, kind === 'potion' ? 0.4 : 1.1, col, m);
  m.position.set(x, y + 0.7, z); worldGroup.add(m);
  items.push({ kind, x, y, z, n: n === undefined ? (kind === 'potion' ? 1 : WEAPONS[kind].mag) : n, mesh: m });
}
function openChest(c, a) {
  c.open = true; c.mesh.children[1].position.set(0, 1.1, -0.4); c.mesh.children[1].rotation.x = -1.1;
  const y = 0, r = Math.random();
  spawnItem(GUNS[r < 0.35 ? 0 : r < 0.6 ? 1 : r < 0.85 ? 2 : 3], c.x + 1.1, y, c.z);
  spawnItem('potion', c.x - 1.1, y, c.z);
  a.wood += 30; beep(900, 0.3, loud(a.pos), 'sine');
}
function pickup(a, it) {
  if (it.kind === 'potion') a.potions += it.n;
  else {
    if (!a.inv.includes(it.kind)) {
      if (a.inv.length >= 5) return;
      a.inv.push(it.kind); a.ammo[it.kind] = it.n; a.spare = a.spare || {};
      if (a.sel === 0) a.sel = a.inv.length - 1;
    } else a.ammo[it.kind] = WEAPONS[it.kind].mag;
  }
  worldGroup.remove(it.mesh); items.splice(items.indexOf(it), 1);
  if (a === me) beep(600, 0.08, 0.06, 'sine');
}

// ---------- combat & building ----------
function tracer(from, to, col) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col })); scene.add(l); fx.push({ l, t: 0.06 });
}
function fire(a, origin, dir) {
  const id = a.inv[a.sel], w = WEAPONS[id];
  if (a.cool > 0 || a.reload > 0 || a.drop) return;
  if (w.mag && !(a.ammo[id] > 0)) return startReload(a);
  a.cool = w.rate; a.heal = 0;
  if (w.mag) a.ammo[id]--;
  beep(w.mag ? (id === 'shotgun' ? 180 : id === 'sniper' ? 100 : 380) : 90, 0.09, loud(a.pos));
  for (let p = 0; p < (w.pellets || 1); p++) {
    const d = dir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(w.spread)).normalize();
    // the player's ray starts at the camera, so measure range from the character
    const back = Math.max(0, eye(a).sub(origin).dot(d));
    const o = origin.clone().addScaledVector(d, back);
    const world = rayWorld(o, d, w.range);
    let best = world.t, victim = null, head = false;
    for (const b of actors) {
      if (b === a || !b.alive) continue;
      const q = b.pos, t = rayBox(o, d, q.x - 0.5, q.y, q.z - 0.5, q.x + 0.5, q.y + 2.05, q.z + 0.5);
      if (t !== null && t < best) { best = t; victim = b; head = o.y + d.y * t > q.y + 1.5; }
    }
    const end = o.clone().addScaledVector(d, best);
    if (w.mag) tracer(new THREE.Vector3(a.pos.x, a.pos.y + 1.2, a.pos.z), end, a === me ? 0xfff2a0 : 0xff8a50);
    if (victim) {
      hurt(victim, w.dmg * (head && w.mag ? 1.6 : 1) * (a.bot ? DIFF[difficulty].dmg : 1), a);
      if (a === me) { say(head && w.mag ? '✱ HEADSHOT' : '✱', 0.35); beep(1200, 0.05, 0.08, 'sine'); }
    } else if (world.s && best < w.range) {
      const s = world.s;
      if (!w.mag && s.yields) { a[s.yields] = Math.min(500, a[s.yields] + 14); if (a === me) say('+14 ' + s.yields, 0.6); }
      damageSolid(s, w.mag ? w.dmg : 55);
    }
  }
}
function startReload(a) { const id = a.inv[a.sel], w = WEAPONS[id]; if (w.mag && a.reload <= 0 && a.ammo[id] < w.mag) a.reload = w.reload; }
function build(a, type) {
  if (!a.alive || a.drop) return false;
  if (a[a.mat] < BUILD_COST) a.mat = a.mat === 'wood' ? 'stone' : 'wood';
  if (a[a.mat] < BUILD_COST) { if (a === me) say('Need materials: axe a tree or rock'); return false; }
  const dir = ((Math.round(a.yaw / (Math.PI / 2)) % 4) + 4) % 4, face = [1, 0, 3, 2][dir]; // yaw 0 = +z
  let cx = Math.floor(a.pos.x / CELL), cz = Math.floor(a.pos.z / CELL);
  const lv = Math.max(0, Math.floor((a.pos.y + 0.6) / LVL));
  const step = [[1, 0], [0, 1], [-1, 0], [0, -1]][face];
  const tries = [];
  if (type === 'wall') tries.push([cx, cz, lv], [cx, cz, lv + 1]);
  else {
    const up = a.pitch > 0.25 ? 1 : 0;
    if (type === 'floor') tries.push([cx + step[0], cz + step[1], lv + up], [cx, cz, lv + up]);
    else tries.push([cx, cz, lv], [cx + step[0], cz + step[1], lv], [cx + step[0], cz + step[1], lv + 1]);
  }
  for (const [x, z, l] of tries) {
    const s = pieceSpec(type, x, z, l, face);
    if (!canPlace(s)) continue;
    a[a.mat] -= BUILD_COST; placePiece(s, a.mat);
    beep(220, 0.08, loud(a.pos), 'triangle');
    return true;
  }
  return false;
}
function usePotion(a) { if (a.potions > 0 && a.heal <= 0 && (a.hp < 100 || a.shield < 100)) { a.heal = 2.5; if (a === me) say('Drinking…', 2.5); } }

// ---------- AI ----------
function canSee(a, b) {
  const o = eye(a), d = eye(b).sub(o), len = d.length(); d.normalize();
  return rayWorld(o, d, len).t >= len - 0.6;
}
function think(a) {
  const ai = a.ai;
  // pick best visible enemy
  let best = null, bd = a.inv.length > 1 ? (elapsed < 45 ? 30 : 65) : 9; // calmer opening
  for (const b of actors) {
    if (b === a || !b.alive || b.drop) continue;
    const d = a.pos.distanceTo(b.pos);
    if (d < (b === ai.target ? bd + 25 : bd) && canSee(a, b)) { best = b; bd = d; }
  }
  if (best !== ai.target) ai.seen = 0;
  ai.target = best;
  ai.strafe = Math.random() < 0.5 ? -1 : 1;
  if (!best && a.potions && (a.hp < 75 || a.shield < 50)) usePotion(a);
  // where to go
  const outside = Math.hypot(a.pos.x - storm.x, a.pos.z - storm.z) > storm.r * 0.85;
  const to = storm.to || storm;
  if (outside || (storm.phase >= 2 && Math.hypot(a.pos.x - to.x, a.pos.z - to.z) > to.r * 0.8)) { ai.goal = { x: to.x + rand(-5, 5), z: to.z + rand(-5, 5), why: 'zone' }; return; }
  if (ai.goal && ai.goal.why !== 'zone' && ai.goal.until > elapsed && Math.hypot(ai.goal.x - a.pos.x, ai.goal.z - a.pos.z) > 1.5) return;
  let g = null, gd = 1e9;
  const consider = (x, z, why, bias, ref) => { const d = Math.hypot(x - a.pos.x, z - a.pos.z) * bias; if (d < gd) { gd = d; g = { x, z, why, ref }; } };
  for (const it of items) if (it.y < 1 && (it.kind === 'potion' || (!a.inv.includes(it.kind) && a.inv.length < 5))) consider(it.x, it.z, 'item', 1);
  for (const c of chests) if (!c.open) consider(c.x, c.z, 'chest', a.inv.length < 3 ? 1 : 2, c);
  if (a.wood < 60) for (const s of near(a.pos.x, a.pos.z, 30)) if (s.yields) consider((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 'farm', 1.4, s);
  if (!g || gd > 90) g = { x: storm.x + rand(-0.6, 0.6) * Math.min(storm.r, MAP), z: storm.z + rand(-0.6, 0.6) * Math.min(storm.r, MAP), why: 'roam' };
  g.until = elapsed + 9; ai.goal = g;
}
function botUpdate(a, dt) {
  const ai = a.ai, D = DIFF[difficulty];
  if ((ai.think -= dt) <= 0) { ai.think = rand(0.3, 0.5); think(a); }
  ai.buildCool -= dt;
  let mx = 0, mz = 0;
  const t = ai.target && ai.target.alive ? ai.target : null, g = ai.goal;
  if (t) {
    const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1;
    // best gun for the distance
    const order = d < 12 ? ['shotgun', 'smg', 'rifle', 'sniper'] : d < 40 ? ['rifle', 'smg', 'sniper', 'shotgun'] : ['sniper', 'rifle', 'smg'];
    const k = order.map(w => a.inv.indexOf(w)).find(i => i > 0);
    if (k !== undefined && a.reload <= 0) a.sel = k;
    a.yaw = Math.atan2(dx, dz); a.pitch = Math.atan2(t.pos.y - a.pos.y - 0.3, d);
    const armed = a.sel > 0, push = !armed || d > 25 ? 1 : d < 7 ? -0.6 : 0;
    mx = dx / d * push + dz / d * ai.strafe * 0.8; mz = dz / d * push - dx / d * ai.strafe * 0.8;
    ai.seen += dt;
    if (ai.seen > D.react && a.heal <= 0) {
      const o = eye(a), aim = eye(t).sub(new THREE.Vector3(0, 0.45, 0)).sub(o).normalize();
      aim.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1) * 0.6, rand(-1, 1)).multiplyScalar(D.err)).normalize();
      if (o.distanceTo(t.pos) < weapon(a).range) fire(a, o, aim);
    }
    // under fire: wall up, or ramp for height
    if (ai.buildCool <= 0 && a.hp + a.shield < 160 && Math.random() < D.build * dt * 3) {
      ai.buildCool = rand(1.2, 3);
      build(a, Math.random() < 0.65 ? 'wall' : 'ramp');
      if (a.potions && a.hp < 45) usePotion(a);
    }
  } else if (g) {
    const dx = g.x - a.pos.x, dz = g.z - a.pos.z, d = Math.hypot(dx, dz) || 1;
    if (g.why === 'chest' && d < 2.5 && !g.ref.open) { openChest(g.ref, a); ai.goal = null; }
    else if (g.why === 'farm' && d < 3) {
      a.sel = 0; a.yaw = Math.atan2(dx, dz); a.pitch = 0;
      if (!solids.has(g.ref) || a.wood >= 150) ai.goal = null;
      else { const o = eye(a); fire(a, o, new THREE.Vector3(dx, (g.ref.y1 * 0.5) - a.pos.y - 1.55, dz).normalize()); }
    } else if (d > 1) {
      mx = dx / d; mz = dz / d; a.yaw = Math.atan2(dx, dz);
      if (a.blocked) {
        ai.stuck += dt;
        if (a.ground) a.vy = 8.5;
        mx += -dz / d * ai.strafe; mz += dx / d * ai.strafe;
        if (ai.stuck > 1.2) { a.sel = 0; const o = eye(a); fire(a, o, new THREE.Vector3(dx / d, -0.2, dz / d).normalize()); }
        if (ai.stuck > 5) { ai.goal = null; ai.stuck = 0; }
      } else ai.stuck = 0;
    }
  }
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  return [mx * 6.4, mz * 6.4];
}

// ---------- controls ----------
const keys = {}, touch = { x: 0, y: 0, fire: false };
let isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0, mouseDown = false, bigMap = false;
function look(dx, dy, k) { if (!me) return; me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.2, 1.2); }
function select(i) { if (me && me.alive && i < me.inv.length) { me.sel = i; me.reload = 0; me.heal = 0; } }
function interact() {
  if (!me || !me.alive) return;
  const c = chests.find(c => !c.open && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) < 3 && me.pos.y < 2);
  if (c) openChest(c, me);
}
const jump = () => { if (me && me.alive && me.ground) me.vy = 8.5; };
function swapMat() { me.mat = me.mat === 'wood' ? 'stone' : 'wood'; say('Building with ' + me.mat); }
const toggleMap = () => { bigMap = !bigMap; $('map').classList.toggle('big', bigMap); };
const ACTIONS = { KeyQ: () => build(me, 'wall'), KeyZ: () => build(me, 'floor'), KeyX: () => build(me, 'ramp'), KeyG: swapMat, KeyE: interact, KeyF: () => select(0), KeyH: () => usePotion(me), KeyR: () => startReload(me), KeyM: toggleMap, Space: jump };
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!running) return;
  if (e.code.startsWith('Digit')) select(+e.code[5] - 1);
  else if (ACTIONS[e.code]) { e.preventDefault(); ACTIONS[e.code](); }
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { mouseDown = false; for (const k in keys) keys[k] = false; });
const cv = $('c3');
cv.addEventListener('mousedown', () => { if (isTouch) return; mouseDown = true; if (!document.pointerLockElement) { try { const p = cv.requestPointerLock(); if (p) p.catch(() => {}); } catch (e) {} } });
addEventListener('mouseup', () => mouseDown = false);
addEventListener('mousemove', e => { if (!isTouch && running && (document.pointerLockElement || mouseDown)) look(e.movementX, e.movementY, 0.0026); });
$('map').addEventListener('pointerdown', toggleMap);

// touch: left half is a joystick, right half drags the view
const fingers = new Map();
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' || !running) return;
  const stick = e.clientX < innerWidth * 0.42 && ![...fingers.values()].some(f => f.stick);
  fingers.set(e.pointerId, { stick, x: e.clientX, y: e.clientY });
  if (stick) Object.assign($('stick').style, { display: 'block', left: e.clientX - 55 + 'px', top: e.clientY - 55 + 'px' });
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f) return;
  if (f.stick) {
    let dx = e.clientX - f.x, dy = e.clientY - f.y; const l = Math.hypot(dx, dy);
    if (l > 45) { dx *= 45 / l; dy *= 45 / l; }
    touch.x = dx / 45; touch.y = dy / 45;
    $('knob').style.transform = `translate(${dx}px,${dy}px)`;
  } else { look(e.clientX - f.x, e.clientY - f.y, 0.0065); f.x = e.clientX; f.y = e.clientY; }
});
function release(e) {
  const f = fingers.get(e.pointerId); if (!f) return;
  fingers.delete(e.pointerId);
  if (f.stick) { touch.x = touch.y = 0; $('stick').style.display = 'none'; $('knob').style.transform = ''; }
}
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

function button(id, icon, label, pos, down, up) {
  const b = document.createElement('div'); b.className = 'tb'; b.id = id;
  const s = document.createElement('small'); s.textContent = label; b.append(icon, s);
  Object.assign(b.style, pos); $('touch').append(b);
  let last = null;
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); last = [e.clientX, e.clientY];
    if (running && me.alive) down();
  });
  // dragging from the fire button still aims
  b.addEventListener('pointermove', e => { if (last && id === 'bFire') { look(e.clientX - last[0], e.clientY - last[1], 0.0065); last = [e.clientX, e.clientY]; } });
  const end = () => { last = null; b.classList.remove('down'); if (up) up(); };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
}
const R = (r, b) => ({ right: `calc(${r}px + env(safe-area-inset-right))`, bottom: `calc(${b}px + env(safe-area-inset-bottom))` });
const L = (l, b) => ({ left: `calc(${l}px + env(safe-area-inset-left))`, bottom: `calc(${b}px + env(safe-area-inset-bottom))` });
button('bFire', '🔥', 'FIRE', { ...R(20, 120), width: '80px', height: '80px' }, () => touch.fire = true, () => touch.fire = false);
button('bJump', '⤒', 'JUMP', R(112, 76), jump);
button('bWall', '🧱', 'WALL', R(20, 214), () => build(me, 'wall'));
button('bRamp', '📐', 'RAMP', R(88, 180), () => build(me, 'ramp'));
button('bFloor', '⬜', 'FLOOR', R(156, 148), () => build(me, 'floor'));
button('bMat', '🪵', 'MATERIAL', R(180, 76), swapMat);
button('bOpen', '🎁', 'OPEN', R(110, 250), interact);
button('bHeal', '🧪', 'HEAL', L(12, 170), () => usePotion(me));
button('bReload', '🔄', 'RELOAD', L(80, 170), () => startReload(me));

// ---------- HUD ----------
const mapG = $('map').getContext('2d');
function drawMap() {
  const k = 320 / (MAP * 2), X = x => (x + MAP) * k;
  mapG.fillStyle = '#5c2c0c'; mapG.fillRect(0, 0, 320, 320);
  mapG.save(); mapG.beginPath(); mapG.arc(X(storm.x), X(storm.z), storm.r * k, 0, 7); mapG.clip();
  mapG.fillStyle = '#5aa848'; mapG.fillRect(0, 0, 320, 320); mapG.restore();
  mapG.fillStyle = '#ddd'; for (const p of pieces.values()) if (p.lv === 1 && p.type === 'floor') mapG.fillRect(X(p.x0), X(p.z0), 4, 4);
  mapG.fillStyle = '#ffd83d'; for (const c of chests) if (!c.open) mapG.fillRect(X(c.x) - 2, X(c.z) - 2, 4, 4);
  mapG.lineWidth = 5; mapG.strokeStyle = '#e8ac52'; mapG.beginPath(); mapG.arc(X(storm.x), X(storm.z), storm.r * k, 0, 7); mapG.stroke();
  if (storm.to) { mapG.lineWidth = 2; mapG.strokeStyle = '#fff'; mapG.beginPath(); mapG.arc(X(storm.to.x), X(storm.to.z), storm.to.r * k, 0, 7); mapG.stroke(); }
  const v = me.alive ? me : spectate || me;
  mapG.save(); mapG.translate(X(v.pos.x), X(v.pos.z)); mapG.rotate(-v.yaw);
  mapG.fillStyle = '#fff'; mapG.strokeStyle = '#000'; mapG.lineWidth = 2;
  mapG.beginPath(); mapG.moveTo(0, 11); mapG.lineTo(-7, -7); mapG.lineTo(7, -7); mapG.closePath(); mapG.fill(); mapG.stroke(); mapG.restore();
}
let slotKey = '';
function hud() {
  $('hp').style.width = me.hp + '%'; $('sh').style.width = me.shield + '%';
  $('hpt').textContent = '❤ ' + Math.ceil(me.hp); $('sht').textContent = '🛡 ' + Math.ceil(me.shield);
  const p = PHASES[storm.phase];
  const st = !p ? 'Storm closed' : storm.t < p[0] ? `Storm moves in ${Math.ceil(p[0] - storm.t)}s` : '🥜 Storm closing!';
  $('info').textContent = '';
  for (const l of [`👤 ${actors.filter(a => a.alive).length} left   ☠ ${me.kills}`, st, `🪵 ${me.wood}  🪨 ${me.stone}`, `🧪 ${me.potions}`]) $('info').append(l, document.createElement('br'));
  const labels = me.inv.map((id, i) => WEAPONS[id].name + (WEAPONS[id].mag ? '\n' + (i === me.sel && me.reload > 0 ? '…' : me.ammo[id]) : ''));
  const key = labels.join('|') + me.sel;
  if (key !== slotKey) {
    slotKey = key; $('slots').textContent = '';
    labels.forEach((t, i) => {
      const d = document.createElement('div'); d.className = 'slot' + (i === me.sel ? ' on' : ''); d.style.whiteSpace = 'pre'; d.textContent = t;
      d.style.color = i ? '#' + WEAPONS[me.inv[i]].col.toString(16).padStart(6, '0') : '#fff';
      d.addEventListener('pointerdown', () => select(i)); $('slots').append(d);
    });
  }
  drawMap();
}

// ---------- game loop ----------
function update(dt) {
  elapsed += dt;
  updateStorm(dt);
  for (const a of actors) {
    if (!a.alive) continue;
    a.cool -= dt;
    if (a.reload > 0 && (a.reload -= dt) <= 0) a.ammo[a.inv[a.sel]] = weapon(a).mag;
    if (a.heal > 0 && (a.heal -= dt) <= 0) { a.potions--; if (a.hp < 100) a.hp = Math.min(100, a.hp + 50); else a.shield = Math.min(100, a.shield + 50); }
    let vx = 0, vz = 0;
    if (a.bot) [vx, vz] = botUpdate(a, dt);
    else {
      const f = clamp((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - touch.y, -1, 1), s = clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.x, -1, 1);
      const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), n = Math.max(1, Math.hypot(f, s));
      vx = (sy * f - cy * s) / n * 6.8; vz = (cy * f + sy * s) / n * 6.8;
      if ((mouseDown || touch.fire || keys.KeyK) && !bigMap) {
        // shoot along the camera so the crosshair is where bullets go
        fire(a, camera.position.clone(), camera.getWorldDirection(new THREE.Vector3()));
      }
    }
    if (a.drop) { a.vy = Math.max(a.vy, -11); vx *= 2; vz *= 2; }
    if (a.heal > 0) { vx *= 0.5; vz *= 0.5; }
    moveBody(a, vx * dt, vz * dt, dt, 24);
    if (a.drop && a.ground) a.drop = false;
    if (inStorm(a.pos)) { a.stormT = (a.stormT || 0) + dt; if (a.stormT >= 1) { a.stormT = 0; hurt(a, storm.dmg); if (!a.alive) continue; } }
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (Math.hypot(it.x - a.pos.x, it.z - a.pos.z) < 1.4 && Math.abs(it.y - a.pos.y) < 1.5) pickup(a, it); }
    if (Math.hypot(vx, vz) > 0.5 && a.ground) a.walk += dt * 11; else a.walk = 0;
    a.g.position.copy(a.pos); a.g.rotation.y = a.yaw;
    a.legs[0].rotation.x = Math.sin(a.walk) * 0.7; a.legs[1].rotation.x = -a.legs[0].rotation.x;
    a.gun.material = mat(weapon(a).col); a.glider.visible = a.drop;
  }
  for (const it of items) { it.mesh.rotation.y += dt * 2; }
  for (let i = fx.length - 1; i >= 0; i--) if ((fx[i].t -= dt) <= 0) { scene.remove(fx[i].l); fx[i].l.geometry.dispose(); fx[i].l.material.dispose(); fx.splice(i, 1); }
}
function updateCamera() {
  let v = me.alive ? me : spectate;
  if (!me.alive && (!v || !v.alive)) v = spectate = actors.find(a => a.alive) || me;
  const pitch = v.pitch, d = dirOf(v.yaw, pitch), right = new THREE.Vector3(-Math.cos(v.yaw), 0, Math.sin(v.yaw));
  const head = new THREE.Vector3(v.pos.x, v.pos.y + 1.9, v.pos.z);
  const want = head.clone().addScaledVector(d, -4.5).addScaledVector(right, 0.9);
  if (want.y < 0.3) want.y = 0.3;
  const back = want.sub(head), len = back.length(); back.normalize();
  const hit = rayWorld(head, back, len);
  camera.position.copy(head).addScaledVector(back, Math.max(0.3, hit.t - 0.25));
  camera.lookAt(camera.position.clone().add(d));
  stormMesh.material.opacity = inStorm(camera.position) ? 0.45 : 0.72;
}
function step(dt) {
  update(dt); updateCamera();
  msgT -= dt; if (msgT <= 0) {
    const chestNear = me.alive && chests.some(c => !c.open && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) < 3);
    $('msg').textContent = me.drop && me.alive ? 'Gliding in: steer to a town' : me.alive && inStorm(me.pos) ? 'You\'re in the spread! Get to the circle' : chestNear ? 'Open the chest (E / 🎁)' : '';
  }
  $('goo').style.opacity = me.alive && inStorm(me.pos) ? 1 : 0;
  $('hurt').style.opacity = Math.max(0, $('hurt').style.opacity - dt * 2);
}
let last = 0, hudT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (running) { step(dt); if ((hudT -= dt) <= 0) { hudT = 0.1; hud(); } }
  renderer.render(scene, camera);
}

// ---------- menus ----------
let record = { wins: 0, games: 0 };
try { record = JSON.parse(localStorage.getItem('stormfort')) || record; } catch (e) {}
const showRecord = () => $('stats').textContent = record.games ? `Wins ${record.wins} of ${record.games}` : '';
showRecord();
let counted = false;
function endScreen(won, place) {
  if (counted) return; counted = true;
  record.games++; if (won) record.wins++;
  try { localStorage.setItem('stormfort', JSON.stringify(record)); } catch (e) {}
  touch.fire = false; mouseDown = false; if (document.exitPointerLock) document.exitPointerLock();
  setTimeout(() => {
    $('menu').querySelector('h1').textContent = won ? '🏆 VICTORY!' : `#${place} OF 24`;
    $('menu').querySelector('p').textContent = `${me.kills} eliminations`;
    $('play').textContent = 'PLAY AGAIN';
    showRecord(); $('menu').style.display = 'flex'; $('touch').style.display = 'none';
  }, 1200);
}
function start() {
  if (actors.length) for (const a of actors) scene.remove(a.g);
  for (const f of fx) scene.remove(f.l);
  genWorld(); resetStorm();
  items = []; fx = []; feedLines = []; elapsed = 0; spectate = null; counted = false; slotKey = ''; $('feed').textContent = '';
  me = makeActor('You', false, 0);
  me.pos.set(20, 55, -45); me.yaw = -0.4; me.pitch = -0.35;
  actors = [me, ...NAMES.map((n, i) => makeActor(n, true, i))];
  for (let i = 0; i < 30; i++) { const x = rand(-MAP, MAP), z = rand(-MAP, MAP); if (![...near(x, z, 2)].length) spawnItem(GUNS[i % 3], x, 0, z); }
  running = true;
  $('hud').classList.toggle('touch', isTouch);
  $('menu').style.display = 'none'; $('hud').style.display = 'block'; $('touch').style.display = isTouch ? 'block' : 'none';
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {}
}
$('play').addEventListener('click', start);
for (const b of $('diff').children) b.addEventListener('click', () => { difficulty = +b.dataset.d; for (const c of $('diff').children) c.classList.toggle('on', c === b); });
genWorld(); resetStorm(); camera.position.set(0, 60, 120); camera.lookAt(0, 0, 0); updateStorm(0);
requestAnimationFrame(frame);
window.__game = { start, step, hud, state: () => ({ me, actors, items, pieces, storm, elapsed }), build: t => build(me, t) };
