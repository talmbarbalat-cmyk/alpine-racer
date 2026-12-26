// Actors, combat, bots, controls, HUD.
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
const BOT_TOTAL = 99;
const NAMES = ['Nova', 'Biscuit', 'Juno', 'Pixel', 'Mango', 'Ziggy', 'Waffle', 'Comet', 'Pickle', 'Echo', 'Taco', 'Rook', 'Sunny', 'Gizmo', 'Fern', 'Bolt', 'Maple', 'Orbit', 'Noodle', 'Vex', 'Peaches', 'Dash', 'Cosmo'];
const DIFF = [{ err: 0.17, react: 2, dmg: 0.3, build: 0.05 }, { err: 0.11, react: 1.3, dmg: 0.45, build: 0.15 }, { err: 0.06, react: 0.8, dmg: 0.65, build: 0.35 }];
let difficulty = 0, aimed = null, actors = [], me = null, items = [], fx = [], running = false, elapsed = 0, spectate = null;

// ---------- sound ----------
let ac = null;
function beep(freq, dur, vol, type) {
  if (!ac || vol < 0.01 || !save.sound) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(freq, ac.currentTime); o.frequency.exponentialRampToValueAtTime(freq / 3, ac.currentTime + dur);
  g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
}
let noise = null;
function shot(id, vol) {
  if (!ac || vol < 0.008 || !save.sound) return;
  if (!noise) { noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const [cut, len, boom] = { rifle: [2600, 0.18, 130], shotgun: [1500, 0.4, 80], smg: [3400, 0.11, 160], sniper: [1900, 0.65, 65] }[id];
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  src.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(cut * 2, t); f.frequency.exponentialRampToValueAtTime(cut / 6, t + len);
  g.gain.setValueAtTime(vol * 2.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(f).connect(g).connect(ac.destination); src.start(t, Math.random() * 0.3); src.stop(t + len);
  beep(boom, len * 0.6, vol * 1.3, 'sine');
}
const loud = p => me ? clamp(1 - me.pos.distanceTo(p) / 80, 0, 1) * 0.12 : 0;

// ---------- actors ----------
function makeActor(name, bot, i) {
  const x = 0, z = 0;
  const a = {
    name, bot, riding: false, lastHit: -99, pos: new THREE.Vector3(x, bot ? rand(35, 60) : 55, z), vy: 0, yaw: rand(0, 7), pitch: 0, ground: false, drop: true,
    hp: 100, shield: bot ? 0 : 50, alive: true, kills: 0, inv: bot ? ['pick'] : ['pick', 'rifle'], sel: bot ? 0 : 1, ammo: bot ? {} : { rifle: 30 }, wood: bot ? 60 : 150, stone: bot ? 0 : 50, mat: 'wood',
    potions: 0, crouch: false, sprint: false, ads: false, slide: 0, slideCool: 0, sx: 0, sz: 0, cool: 0, reload: 0, heal: 0, walk: 0,
    ai: { think: rand(0, 0.3), goal: null, target: null, seen: 0, strafe: 1, buildCool: 0, stuck: 0 },
    ...characterModel(bot ? COLORS[i % 8] : 0xffb414, bot ? i % 6 : 0),
  };
  return a;
}
const weapon = a => WEAPONS[a.inv[a.sel]];
const eye = a => new THREE.Vector3(a.pos.x, a.pos.y + (a.crouch ? 1.05 : 1.55), a.pos.z);
const dirOf = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

function hurt(a, dmg, by) {
  if (!a.alive) return;
  if (a.remote || (a.bot && Net.match && !Net.match.leader)) { if (by === me || (by && by.bot && a.remote && !versus())) Net.hit(a, dmg); return; }
  if (by && by.attacker) by = by.attacker;
  const s = by ? Math.min(a.shield, dmg) : 0; // storm ignores shields
  a.shield -= s; a.hp -= dmg - s; a.heal = 0;
  a.lastHit = elapsed;
  if (a === me && by) { $('hurt').style.opacity = 1; beep(120, 0.15, 0.15, 'sawtooth'); }
  if (by && by.pos && a.bot) a.ai.target = by;
  if (a.hp <= 0) die(a, by);
}
function die(a, by) {
  a.alive = false; a.hp = 0; scene.remove(a.g);
  if (by && !by.pos) by = null;
  a.killer = by ? (by.peer || '') : '';
  for (const w of a.inv) if (w !== 'pick') spawnItem(w, a.pos.x + rand(-1, 1), a.pos.y, a.pos.z + rand(-1, 1), a.ammo[w]);
  if (a.potions) spawnItem('potion', a.pos.x, a.pos.y, a.pos.z + 1, a.potions);
  if (by) { by.kills++; by.wood += 40; if (by === me && a.bot) { quest('kills'); banner2(`ELIMINATED ${a.name}`); } }
  feed(by ? `${by.name} ➜ ${a.name}` : `${a.name} got stuck in the spread`);
  if (a === me) spectate = by && by.alive ? by : actors.find(x => x.alive);
}
// the match ends when your whole squad is out, or every bot is
function checkEnd() {
  const squad = actors.filter(a => !a.bot && a.alive).length, bots = actors.filter(a => a.bot && a.alive).length;
  if (versus()) { if (!me.alive) endScreen(false, squad + 1); else if (squad === 1) endScreen(true, 1); }
  else if (!squad) endScreen(false, bots + 1); else if (!bots) endScreen(true, 1);
}
const versus = () => !!Net.match && Net.match.mode === 'versus';
function banner2(text) { const e = $('elim'); e.textContent = text; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = 'pop 2s forwards'; }
// floating damage numbers
function dmgNumber(pos, amount, head) {
  const p = pos.clone().project(camera); if (p.z > 1) return;
  const d = document.createElement('div'); d.className = 'dmg' + (head ? ' head' : ''); d.textContent = Math.round(amount);
  d.style.left = (p.x + 1) / 2 * innerWidth + rand(-14, 14) + 'px'; d.style.top = (1 - p.y) / 2 * innerHeight + 'px';
  document.body.append(d); setTimeout(() => d.remove(), 700);
}
let feedLines = [];
function feed(t) { feedLines = [t, ...feedLines].slice(0, 4); $('feed').textContent = ''; for (const l of feedLines) $('feed').append(l, document.createElement('br')); }
let msgT = 0;
function say(t, d) { $('msg').textContent = t; msgT = d || 1.5; }

// ---------- items ----------
function spawnItem(kind, x, y, z, n) {
  const m = new THREE.Group(), col = kind === 'potion' ? 0x35d0ff : WEAPONS[kind].col;
  if (kind === 'potion') { const b = shadowed(new THREE.Mesh(G.ball, mat(0x35d0ff, { rough: 0.1, metal: 0.3 }))); b.scale.setScalar(0.3); m.add(b); box(0.16, 0.22, 0.16, 0xd8d8d8, m).position.y = 0.34; }
  else { const gun = gunModel(kind); gun.scale.setScalar(1.05); gun.position.z = -0.3; m.add(gun); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.55; m.add(ring);
  m.position.set(x, y + 0.7, z); worldGroup.add(m);
  items.push({ kind, x, y, z, n: n === undefined ? (kind === 'potion' ? 1 : WEAPONS[kind].mag) : n, mesh: m });
}
function openChest(c, a) {
  c.open = true; c.lid.rotation.x = -1.9; if (a === me) quest('chests');
  const r = Math.random();
  spawnItem(GUNS[r < 0.35 ? 0 : r < 0.6 ? 1 : r < 0.85 ? 2 : 3], c.x + 1.1, c.y || 0, c.z);
  spawnItem('potion', c.x - 1.1, c.y || 0, c.z);
  a.wood += 30; a.stone += 10; beep(900, 0.3, loud(a.pos), 'sine');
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
  if (a.cool > 0 || a.reload > 0 || a.drop || a.riding) return;
  if (w.mag && !(a.ammo[id] > 0)) return startReload(a);
  a.cool = w.rate; a.heal = 0; a.fired = (a.fired || 0) + 1; if (a === me) a.emote = 0;
  if (w.mag) a.ammo[id]--;
  if (w.mag) shot(id, loud(a.pos)); else beep(90, 0.09, loud(a.pos));
  // where the muzzle and ejection port are in the world
  let muzzle = null;
  if (w.mag) {
    const def = GUNDEF[id], out = z => { a.g.updateMatrixWorld(true); return a.hand.localToWorld(new THREE.Vector3(0, def.muzzle[0] * TALL * GUN_SCALE, z * GUN_SCALE)); };
    muzzle = out(def.muzzle[1]); flash(muzzle);
    casing(out(def.eject[1]), new THREE.Vector3(-Math.cos(a.yaw), 0, Math.sin(a.yaw)), id === 'shotgun');
    if (a === me) recoil += { rifle: 0.01, smg: 0.006, shotgun: 0.045, sniper: 0.07 }[id] * (a.ads ? 0.6 : 1);
  }
  for (let p = 0; p < (w.pellets || 1); p++) {
    const d = dir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(w.spread * (a.ads ? 0.35 : a.crouch ? 0.65 : 1))).normalize();
    // the player's ray starts at the camera, so measure range from the character
    const back = Math.max(0, eye(a).sub(origin).dot(d));
    const o = origin.clone().addScaledVector(d, back);
    let world = rayWorld(o, d, w.range);
    // the camera sits over your shoulder, so an axe also hits whatever is straight in front of you
    if (!w.mag && !world.s) world = rayWorld(eye(a), dirOf(a.yaw, Math.min(0, a.pitch)), 2.4);
    let best = world.t, victim = null, head = false;
    for (const b of actors) {
      if (b === a || !b.alive || b.riding || (!a.bot && !b.bot && !versus())) continue; // no friendly fire on a team
      const q = b.pos, t = rayBox(o, d, q.x - 0.5, q.y, q.z - 0.5, q.x + 0.5, q.y + (b.crouch ? 1.45 : 2.05), q.z + 0.5);
      if (t !== null && t < best) { best = t; victim = b; head = o.y + d.y * t > q.y + (b.crouch ? 1 : 1.5); }
    }
    const end = o.clone().addScaledVector(d, best);
    if (w.mag) tracer(muzzle, end, a === me ? 0xfff2a0 : 0xff8a50);
    if (victim) burst(end, 0x8fe8ff, 4, 3, 0.07); else if (w.mag && best < w.range) burst(end, world.s ? 0xc9a070 : 0x8a7a50, 3, 2.5, 0.07);
    if (victim) {
      const amount = w.dmg * (head && w.mag ? 1.6 : 1) * (a.bot ? DIFF[difficulty].dmg : 1);
      hurt(victim, amount, a);
      if (a === me) dmgNumber(end, amount, head && w.mag);
      if (a === me) { say(head && w.mag ? '✱ HEADSHOT' : '✱', 0.35); beep(1200, 0.05, 0.08, 'sine'); }
    } else if (world.s && best < w.range) {
      const s = world.s;
      if (!w.mag && s.yields) { a[s.yields] = Math.min(500, a[s.yields] + (a.bot ? 14 : 30)); if (a === me) say('+' + (a.bot ? 14 : 30) + ' ' + s.yields, 0.6); }
      damageSolid(s, w.mag ? w.dmg : 55);
    }
  }
}
function startReload(a) { const id = a.inv[a.sel], w = WEAPONS[id]; if (w.mag && a.reload <= 0 && a.ammo[id] < w.mag) a.reload = w.reload; }
function build(a, type) {
  if (!a.alive || a.drop || a.riding) return false;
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
    Net.broken = Net.broken.filter(k => k !== s.key); Net.built.push([type, x, z, l, face, a.mat]);
    if (a === me) quest('builds');
    beep(220, 0.08, loud(a.pos), 'triangle');
    return true;
  }
  return false;
}
function usePotion(a) { if (a.potions > 0 && a.heal <= 0 && (a.hp < 100 || a.shield < 100)) { a.heal = 2.5; if (a === me) say('Drinking…', 2.5); } }

// ---------- player helpers: aim assist, auto loot, auto heal ----------
function aimAssist() {
  if (!me.alive || me.drop || !weapon(me).mag) return null;
  const o = camera.position, fwd = camera.getWorldDirection(new THREE.Vector3());
  let best = null, ba = isTouch ? 0.11 : 0.06;
  for (const b of actors) {
    if ((!b.bot && !versus()) || b === me || !b.alive || b.drop || b.riding) continue;
    const to = new THREE.Vector3(b.pos.x, b.pos.y + 1.25, b.pos.z).sub(o), d = to.length();
    if (d > Math.min(80, weapon(me).range)) continue;
    const ang = fwd.angleTo(to);
    if (ang < ba + 0.6 / d && canSee(me, b)) { best = to.normalize(); ba = ang; }
  }
  return best;
}
function assist(dt) {
  for (const c of chests) if (!c.open && Math.abs(me.pos.y - (c.y || 0)) < 2 && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) < 2.6) openChest(c, me);
  if (elapsed - me.lastHit > 5 && !inStorm(me.pos)) {
    me.hp = Math.min(100, me.hp + 8 * dt);
    if (me.shield < 60 && me.potions) usePotion(me);
  }
}

// ---------- bots ----------
function canSee(a, b) {
  const o = eye(a), d = eye(b).sub(o), len = d.length(); d.normalize();
  return rayWorld(o, d, len).t >= len - 0.6;
}
function think(a) {
  const ai = a.ai;
  // pick best visible enemy
  let best = null, bd = a.inv.length > 1 ? (elapsed < 45 ? 30 : 65) : 9; // calmer opening
  for (const b of actors) {
    if (b === a || !b.alive || b.drop || b.riding) continue;
    const d = a.pos.distanceTo(b.pos);
    if (d < (b === ai.target ? bd + 25 : bd) && canSee(a, b)) { best = b; bd = d; }
  }
  if (best !== ai.target) ai.seen = 0;
  ai.target = best;
  ai.strafe = Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? -1 : 1; // often just stands there
  if (!best && a.potions && (a.hp < 75 || a.shield < 50)) usePotion(a);
  // where to go
  const outside = Math.hypot(a.pos.x - storm.x, a.pos.z - storm.z) > storm.r * 0.85;
  const to = storm.to || storm;
  if (outside || (storm.phase >= 2 && Math.hypot(a.pos.x - to.x, a.pos.z - to.z) > to.r * 0.8)) { ai.goal = { x: to.x + rand(-5, 5), z: to.z + rand(-5, 5), why: 'zone' }; return; }
  if (ai.goal && ai.goal.why !== 'zone' && ai.goal.until > elapsed && Math.hypot(ai.goal.x - a.pos.x, ai.goal.z - a.pos.z) > 1.5) return;
  let g = null, gd = 1e9;
  const consider = (x, z, why, bias, ref) => { const d = Math.hypot(x - a.pos.x, z - a.pos.z) * bias; if (d < gd) { gd = d; g = { x, z, why, ref }; } };
  for (const it of items) if (it.y < 1 && (it.kind === 'potion' || (!a.inv.includes(it.kind) && a.inv.length < 5))) consider(it.x, it.z, 'item', 1);
  for (const c of chests) if (!c.open && !c.y) consider(c.x, c.z, 'chest', a.inv.length < 3 ? 1 : 2, c);
  if (a.wood < 60) for (const s of near(a.pos.x, a.pos.z, 30)) if (s.yields) consider((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 'farm', 1.4, s);
  if (!g || gd > 90) g = { x: storm.x + rand(-0.6, 0.6) * Math.min(storm.r, MAP), z: storm.z + rand(-0.6, 0.6) * Math.min(storm.r, MAP), why: 'roam' };
  g.until = elapsed + 9; ai.goal = g;
}
function botUpdate(a, dt) {
  const ai = a.ai, D = DIFF[difficulty];
  if ((ai.think -= dt) <= 0) { ai.think = me && a.pos.distanceTo(me.pos) > 150 ? rand(0.9, 1.3) : rand(0.3, 0.5); think(a); }
  if (a.drop && ai.land) { const dx = ai.land.x - a.pos.x, dz = ai.land.z - a.pos.z, d = Math.hypot(dx, dz) || 1; a.yaw = Math.atan2(dx, dz); return d > 4 ? [dx / d * 6.4, dz / d * 6.4] : [0, 0]; }
  ai.buildCool -= dt;
  let mx = 0, mz = 0;
  // bot habits: now and then stop dead and look around
  if (!ai.target && !inStorm(a.pos)) {
    if (ai.idle > 0) { ai.idle -= dt; a.yaw += ai.turn * dt; return [0, 0]; }
    if (Math.random() < dt * 0.12) { ai.idle = rand(0.6, 2); ai.turn = rand(-2, 2); }
  }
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
    // short bursts with a breather in between
    if (ai.seen > D.react && (ai.seen - D.react) % 2.4 < 1 && a.heal <= 0) {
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
function look(dx, dy, k) { if (!me) return; k *= camera.fov / 70 * save.sens; me.yaw -= dx * k; me.pitch = clamp(me.pitch - dy * k, -1.2, 1.2); }
function select(i) { if (me && me.alive && i < me.inv.length) { me.sel = i; me.reload = 0; me.heal = 0; if (!i) me.ads = false; } }
let building = false;
function setBuild(on) {
  building = on; $('touch').classList.toggle('building', on); $('hud').classList.toggle('building', on);
  if (on) { touch.fire = false; if (me) me.ads = false; }
  $('bBuild').firstChild.textContent = on ? '✖' : '🔨'; $('bBuild').lastChild.textContent = on ? 'DONE' : 'BUILD';
}
// crouch while still; slide if already running
function crouch() {
  if (!me || !me.alive || me.drop) return;
  if (me.sprint && me.ground && me.slideCool <= 0) {
    me.slide = 0.8; me.slideCool = 1.4; me.crouch = true; me.sprint = false; me.sx = Math.sin(me.yaw); me.sz = Math.cos(me.yaw);
    beep(160, 0.4, 0.05, 'sawtooth');
  } else { me.crouch = !me.crouch; me.slide = 0; }
}
function aim(on) { if (!me || !me.alive || me.drop) return; if (on && !me.sel && me.inv.length > 1) me.sel = 1; me.ads = on && me.sel > 0; }
function interact() {
  if (!me || !me.alive) return;
  const c = chests.find(c => !c.open && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) < 3 && Math.abs(me.pos.y - (c.y || 0)) < 2);
  if (c) openChest(c, me);
}
function leap(a) {
  a.riding = false; a.drop = true; a.ground = false; a.vy = -2; a.pos.copy(blimp.position); a.pos.y -= 9;
}
const jump = () => { if (me && me.riding) { if (flight.t > 1.5) leap(me); } else if (me && me.alive && me.ground) { me.vy = 8.5; me.slide = 0; me.crouch = false; } };
function emote() { if (me && me.alive && me.ground) me.emote = me.emote > 0 ? 0 : 4; }
function swapMat() { me.mat = me.mat === 'wood' ? 'stone' : 'wood'; say('Building with ' + me.mat); }
const toggleMap = () => { bigMap = !bigMap; $('map').classList.toggle('big', bigMap); };
const ACTIONS = { KeyQ: () => build(me, 'wall'), KeyZ: () => build(me, 'floor'), KeyX: () => build(me, 'ramp'), KeyG: swapMat, KeyE: interact, KeyF: () => select(0), KeyH: () => usePotion(me), KeyR: () => startReload(me), KeyM: toggleMap, KeyB: () => emote(), KeyC: crouch, KeyV: () => aim(!me.ads), Space: jump };
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!running) return;
  if (e.code.startsWith('Digit')) select(+e.code[5] - 1);
  else if (ACTIONS[e.code] && !e.repeat) { e.preventDefault(); ACTIONS[e.code](); }
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { mouseDown = false; for (const k in keys) keys[k] = false; });
const cv = $('c3');
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mouseup', e => { if (e.button === 2) aim(false); });
cv.addEventListener('mousedown', e => { if (isTouch) return; if (e.button === 2) return aim(true); mouseDown = true; if (!document.pointerLockElement) { try { const p = cv.requestPointerLock(); if (p) p.catch(() => {}); } catch (e) {} } });
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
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
const R = (r, b) => ({ right: `calc(${r}px + env(safe-area-inset-right))`, bottom: `calc(${b}px + var(--lift) + env(safe-area-inset-bottom))` });
const L = (l, b) => ({ left: `calc(${l}px + env(safe-area-inset-left))`, bottom: `calc(${b}px + var(--lift) + env(safe-area-inset-bottom))` });
const big = (pos, size) => ({ ...pos, width: size + 'px', height: size + 'px' });
// fighting
button('bFire', '🔥', 'FIRE', big(R(22, 96), 84), () => touch.fire = true, () => touch.fire = false);
button('bAim', '🎯', 'AIM', R(34, 196), () => aim(!me.ads));
button('bJump', '⤒', 'JUMP', R(122, 66), jump);
button('bCrouch', '⤓', 'SLIDE', R(130, 144), crouch);
button('bHeal', '🧪', 'HEAL', L(14, 100), () => usePotion(me));
// building
button('bWall', '🧱', 'WALL', big(R(22, 100), 80), () => build(me, 'wall'));
button('bRamp', '📐', 'RAMP', big(R(116, 66), 72), () => build(me, 'ramp'));
button('bFloor', '⬜', 'FLOOR', big(R(34, 194), 68), () => build(me, 'floor'));
button('bMat', '🪵', 'WOOD', R(122, 154), swapMat);
button('bBuild', '🔨', 'BUILD', R(210, 112), () => setBuild(!building));
for (const id of ['bFire', 'bAim', 'bJump', 'bCrouch', 'bHeal']) $(id).classList.add('fight');
for (const id of ['bWall', 'bRamp', 'bFloor', 'bMat']) $(id).classList.add('make');

$('drop').addEventListener('pointerdown', e => { e.preventDefault(); jump(); });

// ---------- HUD ----------
const mapG = $('map').getContext('2d');
function drawMap() {
  const k = 320 / (MAP * 2), X = x => (x + MAP) * k;
  mapG.fillStyle = '#5c2c0c'; mapG.fillRect(0, 0, 320, 320);
  mapG.save(); mapG.beginPath(); mapG.arc(X(storm.x), X(storm.z), storm.r * k, 0, 7); mapG.clip();
  mapG.fillStyle = '#5aa848'; mapG.fillRect(0, 0, 320, 320); mapG.restore();
  mapG.fillStyle = '#ddd'; for (const p of pieces.values()) if (p.lv === 1 && p.type === 'floor') mapG.fillRect(X(p.x0), X(p.z0), 2, 2);
  for (const p of PLACES) { mapG.fillStyle = '#' + p.ground.toString(16).padStart(6, '0'); mapG.beginPath(); mapG.arc(X(p.x), X(p.z), p.r * k, 0, 7); mapG.fill(); }
  if (bigMap) { mapG.font = 'bold 10px system-ui'; mapG.textAlign = 'center'; mapG.fillStyle = '#111'; for (const p of PLACES) mapG.fillText(p.name, X(p.x), X(p.z) + 3); }
  if (flight.on) { mapG.strokeStyle = '#2f7cf0'; mapG.lineWidth = 3; mapG.beginPath(); mapG.moveTo(160, 160); mapG.lineTo(X(blimp.position.x), X(blimp.position.z)); mapG.stroke(); }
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
  $('bAim').classList.toggle('on', me.ads); $('bCrouch').classList.toggle('on', me.crouch);
  $('bHeal').classList.toggle('none', !(me.potions && (me.hp < 100 || me.shield < 100)));
  $('bMat').firstChild.textContent = me.mat === 'wood' ? '🪵' : '🪨'; $('bMat').lastChild.textContent = me.mat.toUpperCase();
  $('hud').classList.toggle('riding', !!me.riding);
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
  const deg = ((180 - me.yaw * 180 / Math.PI) % 360 + 360) % 360, names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], at8 = Math.round(deg / 45);
  $('compass').textContent = [-2, -1, 0, 1, 2].map(k => names[(at8 + k + 8) % 8]).join('   ·   ');
  $('squad').textContent = actors.filter(a => a.remote).map(a => `${a.alive ? '💚' : '💀'} ${a.name} ${Math.max(0, Math.ceil(a.hp))}`).join('\n');
  drawMap();
}

// ---------- animation ----------
function animate(a, dt) {
  a.g.position.copy(a.pos); a.g.rotation.y = a.yaw;
  const far = camera.position.distanceTo(a.pos);
  a.g.visible = !a.riding && (a === me || far < (a.drop ? 220 : 130));
  if (!a.g.visible) return;
  a.g.userData.blob.visible = a.ground && !a.drop;
  const detail = far < 45;
  if (a.detail !== detail) { a.detail = detail; a.g.traverse(o => o.castShadow !== undefined && o.isMesh && (o.castShadow = detail)); }
  const id = a.inv[a.sel], sw = Math.sin(a.walk), air = !a.ground && !a.drop, sliding = a.slide > 0;
  if (a.held !== id) { a.held = id; a.hand.clear(); a.hand.add(gunModel(id)); }
  // ease between standing, crouching and sliding
  const ease = Math.min(1, dt * 14);
  a.cr = (a.cr || 0) + ((a.crouch && !sliding ? 1 : 0) - (a.cr || 0)) * ease;
  a.sl = (a.sl || 0) + ((sliding ? 1 : 0) - (a.sl || 0)) * ease;
  a.lean = (a.lean || 0) + ((a.sprint ? 0.22 : 0) - (a.lean || 0)) * ease;
  a.g.position.y -= a.cr * 0.32 + a.sl * 0.55;
  a.g.rotation.x = a.lean - a.sl * 0.65;
  const stride = a.sprint ? 1.1 : 0.75;
  for (let i = 0; i < 2; i++) {
    const s = i ? -sw : sw;
    let hip = air ? (i ? 0.25 : -0.6) : s * stride, knee = air ? 0.9 : a.walk ? Math.max(0, -Math.cos(a.walk) * (i ? -1 : 1)) * 1.4 * stride : 0;
    hip += (-1 + s * 0.3 - hip) * a.cr; knee += (1.7 - knee) * a.cr;
    hip += ((i ? -0.45 : -0.95) - hip) * a.sl; knee += ((i ? 1.3 : 0.15) - knee) * a.sl;
    a.legs[i].rotation.x = hip; a.knees[i].rotation.x = knee;
  }
  if (a.drop) { a.arms[0].rotation.set(0, 0, -2.6); a.arms[1].rotation.set(0, 0, 2.6); }
  else if (id === 'pick') {
    const chop = a.cool > 0 ? -2.4 + (1 - a.cool / WEAPONS.pick.rate) * 2 : -0.3 - sw * (a.sprint ? 1 : 0.4);
    a.arms[1].rotation.set(sw * stride, 0, 0.08); a.arms[0].rotation.set(chop, 0, -0.08);
    a.hand.position.set(-0.31, 1.48 - Math.cos(chop) * 0.58, -Math.sin(chop) * 0.58); a.hand.rotation.set(chop + 0.9, 0, 0); a.hand.scale.setScalar(1);
  } else { // both hands on the gun; raised to the eye when aiming
    const w = WEAPONS[id], kick = a.cool > 0 ? Math.max(0, a.cool - w.rate + 0.09) : 0, up = a.ads ? 0.3 : 0, run = a.sprint ? 1 : 0;
    const re = a.reload > 0 ? Math.sin(Math.min(1, 1 - a.reload / w.reload) * Math.PI) : 0, rack = re * Math.sin(a.reload * 14);
    a.arms[0].rotation.set(-0.75 - up * 1.2 - a.pitch * 0.6 + run * 0.3 + kick * 2, 0, 0.12);
    a.arms[1].rotation.set(-1.3 - up * 0.7 - a.pitch * 0.6 + run * 0.5 + re * (0.6 + rack * 0.25), 0, -0.82 + re * 0.2);
    a.hand.position.set(-0.24 + up * 0.14 + run * 0.08, 1.2 + up * 0.52 + Math.abs(sw) * 0.04 - re * 0.06, 0.32 - kick * 0.9);
    a.hand.rotation.set(-a.pitch + run * 0.35 - kick * 1.6 - re * 0.5, run * 0.5, -re * 0.7); a.hand.scale.setScalar(GUN_SCALE);
  }
  a.hand.visible = !a.drop && far < 70; a.glider.visible = a.drop;
}

// ---------- game loop ----------
function update(dt) {
  elapsed += dt;
  if (!Net.match || Net.match.leader) updateStorm(dt); else { updateStorm(0); stormTex.offset.x += dt * 0.04; stormTex.offset.y -= dt * 0.12; }
  updateBlimp(dt);
  Net.sync(dt);
  if (!running) return;
  for (const a of actors) {
    if (!a.alive) continue;
    if (a.remote || (a.bot && Net.match && !Net.match.leader)) { a.cool -= dt; follow(a, dt); continue; }
    if (a.riding) { // aboard until you (or the clock) say jump
      a.pos.copy(blimp.position); a.g.visible = false;
      if (flight.t > (a.bot ? a.ai.jumpAt : flight.len - 1) || !flight.on) leap(a); else continue;
    }
    a.cool -= dt;
    if (a.reload > 0 && (a.reload -= dt) <= 0) a.ammo[a.inv[a.sel]] = weapon(a).mag;
    if (a.heal > 0 && (a.heal -= dt) <= 0) { a.potions--; if (a.hp < 100) a.hp = Math.min(100, a.hp + 50); else a.shield = Math.min(100, a.shield + 50); }
    let vx = 0, vz = 0;
    a.slideCool -= dt;
    if (a.bot) {
      [vx, vz] = botUpdate(a, dt);
      const t = a.ai.target;
      a.crouch = !!t && a.ai.seen > 0.5 && a.pos.distanceTo(t.pos) > 25;
      a.sprint = !t && !!a.ai.goal && a.ai.goal.why === 'zone';
      const k = a.sprint ? 1.3 : a.crouch ? 0.55 : 1; vx *= k; vz *= k;
    }
    else {
      const f = clamp((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - touch.y, -1, 1), s = clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.x, -1, 1);
      const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), n = Math.max(1, Math.hypot(f, s));
      vx = (sy * f - cy * s) / n * 6.8; vz = (cy * f + sy * s) / n * 6.8;
      const moving = Math.hypot(f, s) > 0.1;
      // sprint: Shift, or push the thumb stick all the way up
      a.sprint = moving && f > 0.3 && !a.ads && !a.crouch && (keys.ShiftLeft || keys.ShiftRight || touch.y < -0.93);
      const pace = a.sprint ? 1.5 : a.ads ? 0.55 : a.crouch ? 0.5 : 1; vx *= pace; vz *= pace;
      if (a.slide > 0) { // keep the momentum, fading out
        a.slide -= dt; const k = 7 + a.slide * 9; vx = a.sx * k; vz = a.sz * k;
        if (a.slide <= 0) a.crouch = false;
      }
      aimed = aimAssist();
      // touch screens fire by themselves once the crosshair is on a rival
      if ((mouseDown || touch.fire || keys.KeyK || (isTouch && aimed && !building)) && !bigMap) {
        fire(a, camera.position.clone(), aimed || camera.getWorldDirection(new THREE.Vector3()));
      }
      assist(dt);
    }
    if (a.drop) { a.vy = Math.max(a.vy, -11); vx *= 2; vz *= 2; }
    if (a.heal > 0) { vx *= 0.5; vz *= 0.5; }
    moveBody(a, vx * dt, vz * dt, dt, 24);
    // hop over low obstacles automatically
    if (!a.bot && a.blocked && a.ground && Math.hypot(vx, vz) > 2 && a.blocked.y1 - a.pos.y < 1.6) a.vy = 9;
    if (a.drop && a.ground) a.drop = false;
    if (inStorm(a.pos)) { a.stormT = (a.stormT || 0) + dt; if (a.stormT >= 1) { a.stormT = 0; hurt(a, storm.dmg); if (!a.alive) continue; } }
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (Math.hypot(it.x - a.pos.x, it.z - a.pos.z) < 1.4 && Math.abs(it.y - a.pos.y) < 1.5) pickup(a, it); }
    if (Math.hypot(vx, vz) > 0.5 && a.ground) a.walk += dt * 11; else a.walk = 0;
    animate(a, dt);
    if (a.emote > 0) { a.emote = Math.hypot(vx, vz) > 0.5 ? 0 : a.emote - dt; emotePose(a, elapsed, a.pos.y); }
  }
  checkEnd();
  for (const it of items) { it.mesh.rotation.y += dt * 2; }
  for (let i = fx.length - 1; i >= 0; i--) if ((fx[i].t -= dt) <= 0) { scene.remove(fx[i].l); fx[i].l.geometry.dispose(); fx[i].l.material.dispose(); fx.splice(i, 1); }
}
let zoom = 0, recoil = 0;
function updateCamera() {
  let v = me.alive ? me : spectate;
  if (v && v.riding) { // chase view behind the blimp
    const d = dirOf(me.yaw, clamp(me.pitch, -1.1, 0.3));
    camera.position.copy(blimp.position).addScaledVector(d, -34); camera.position.y += 4; camera.lookAt(blimp.position.x, blimp.position.y - 6, blimp.position.z);
    sky.position.copy(camera.position); followSun(camera.position); return;
  }
  if (!me.alive && (!v || !v.alive)) v = spectate = actors.find(a => a.alive) || me;
  const pitch = v.pitch, d = dirOf(v.yaw, pitch), right = new THREE.Vector3(-Math.cos(v.yaw), 0, Math.sin(v.yaw));
  const head = new THREE.Vector3(v.pos.x, v.pos.y + (v.crouch ? 1.35 : 1.9), v.pos.z);
  const scoped = v.ads && v.inv[v.sel] === 'sniper';
  zoom += ((v.ads ? 1 : 0) - zoom) * 0.25;
  const want = head.clone().addScaledVector(d, scoped ? 0.3 : -4.5 + zoom * 1.8).addScaledVector(right, scoped ? 0 : 0.9 + zoom * 0.45);
  const fov = v.ads ? (scoped ? 22 : 48) : v.sprint || v.slide > 0 ? 78 : 70;
  if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * 0.25; camera.updateProjectionMatrix(); }
  $('scope').style.opacity = scoped ? 1 : 0; v.g.visible = !scoped;
  if (want.y < 0.3) want.y = 0.3;
  const back = want.sub(head), len = back.length(); back.normalize();
  const hit = rayWorld(head, back, len);
  camera.position.copy(head).addScaledVector(back, Math.max(0.3, hit.t - 0.25));
  camera.lookAt(camera.position.clone().add(d));
  camera.rotateX(recoil); recoil *= 0.82;
  for (const s of solids) if (s.yields === 'wood') s.mesh.userData.foliage.visible = Math.hypot((s.x0 + s.x1) / 2 - camera.position.x, (s.z0 + s.z1) / 2 - camera.position.z) > 3.8 * s.mesh.scale.x || camera.position.y > 9;
  sky.position.copy(camera.position); followSun(v.pos);
  stormMesh.material.opacity = inStorm(camera.position) ? 0.55 : 0.92;
}
function step(dt) {
  update(dt); if (!running) return; updateCamera(); updateScenery(dt); cull(dt);
  $('cross').style.color = aimed ? '#ff4030' : '#fff';
  msgT -= dt; if (msgT <= 0) {
    const chestNear = me.alive && chests.some(c => !c.open && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) < 3);
    $('msg').textContent = me.riding ? 'Press JUMP (Space) to drop!' : me.drop && me.alive ? 'Gliding in: steer to a place' : me.alive && inStorm(me.pos) ? 'You\'re in the spread! Get to the circle' : chestNear ? 'Walk up to the chest' : '';
  }
  $('goo').style.opacity = me.alive && inStorm(me.pos) ? 1 : 0;
  $('hurt').style.opacity = Math.max(0, $('hurt').style.opacity - dt * 2);
}
let last = 0, hudT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last, dt = Math.min(0.05, ms / 1000); last = now;
  if (running && ms < 250) autoQuality(ms);
  if (running) { step(dt); if (running && (hudT -= dt) <= 0) { hudT = 0.1; hud(); } } else if (typeof lobbyFrame === 'function') lobbyFrame(dt);
  post.render();
}

// ---------- match start and end ----------
let counted = false;
function endScreen(won, place) {
  if (counted) return; counted = true;
  save.games++; if (won) save.wins++;
  const xp = 100 + me.kills * 50 + (won ? 500 : Math.max(0, 25 - place) * 10); save.xp += xp; persist();
  touch.fire = false; mouseDown = false;
  banner2(won ? '🏆 VICTORY!' : `#${place} PLACE`);
  const match = elapsed, total = actors.length;
  setTimeout(() => {
    if (!running || !counted || elapsed < match) return;
    const text = `${won ? '🏆 VICTORY!' : `#${place} of ${total}`} · ${me.kills} eliminations · +${xp} XP`;
    if (Net.match && Net.match.leader) Net.party.presence({ go: null }).catch(() => {});
    Net.match = null; showLobby(text);
  }, 2500);
}
function start(go) {
  go = go || { id: 'solo', seed: Math.random() * 1e9 | 0, diff: difficulty, who: [] };
  // free the last island's shapes from the graphics card (ones still shared are simply re-sent)
  scene.traverse(o => o.geometry && o.geometry.dispose());
  for (const a of actors) scene.remove(a.g);
  for (const m of lobbyModels) scene.remove(m.g);
  lobbyModels = []; lobbyKey = '';
  for (const f of fx) scene.remove(f.l);
  Net.startMatch(go);
  difficulty = clamp(go.diff | 0, 0, 2);
  const mini = !!Net.match && Net.match.mode === 'versus';
  withSeed(go.seed | 0, () => { genWorld(); });
  const rng = seeded((go.seed | 0) + 1);
  PHASES = mini ? MINI_STORM : BIG_STORM;
  resetStorm(rng);
  const arena = PLACES[rng() * PLACES.length | 0];
  if (mini) { // a friends match starts around one place, with a small storm
    Object.assign(storm, { x: arena.x, z: arena.z, r: 100 });
    storm.from = { x: arena.x, z: arena.z, r: 100 }; storm.to = { x: arena.x, z: arena.z, r: MINI_STORM[0][2] };
  }
  items = []; fx = []; feedLines = []; elapsed = 0; spectate = null; counted = false; slotKey = ''; $('feed').textContent = '';
  me = makeActor('You', false, 0);
  scene.remove(me.g); Object.assign(me, characterModel(...lookOf(save.look)));
  actors = [me];
  if (Net.match) for (const m of Net.members) {
    if (m.me) { me.peer = m.peer; continue; }
    if (!go.who.includes(m.peer)) continue;
    const a = makeActor(m.name, false, 0); scene.remove(a.g);
    Object.assign(a, characterModel(...lookOf(m.look)), { remote: true, peer: m.peer });
    actors.push(a);
  }
  if (!mini) actors.push(...Array.from({ length: BOT_TOTAL }, (_, i) => {
    const n = NAMES[i % NAMES.length] + (i < NAMES.length ? '' : ' ' + (1 + Math.floor(i / NAMES.length)));
    const a = Object.assign(makeActor('Bot ' + n, true, i), { index: i, peer: 'b' + i });
    const p = PLACES[i % PLACES.length];
    a.ai.jumpAt = rand(2, flight.len - 2); a.ai.land = { x: p.x + rand(-p.r, p.r), z: p.z + rand(-p.r, p.r) };
    return a;
  }));
  if (mini) { // no blimp: glide straight down around the arena
    flight.on = false; blimp.visible = false;
    actors.forEach(a => { const k = go.who.indexOf(a.peer), ang = k * 6.283 / Math.max(2, go.who.length); a.pos.set(arena.x + Math.cos(ang) * 45, 30, arena.z + Math.sin(ang) * 45); a.drop = true; a.yaw = Math.atan2(arena.x - a.pos.x, arena.z - a.pos.z); });
  } else {
    startFlight(rng() * 6.283);
    for (const a of actors) { a.riding = true; a.drop = false; a.pos.copy(blimp.position); a.g.visible = false; }
  }
  me.yaw = mini ? me.yaw : flight.angle; me.pitch = -0.35;
  for (let i = 0; i < 130; i++) { const x = rand(-MAP, MAP), z = rand(-MAP, MAP); if (![...near(x, z, 2)].length) spawnItem(GUNS[i % 3], x, 0, z); }
  running = true; setBuild(false); stormMesh.visible = true; updateStorm(0);
  $('menu').style.display = 'none'; $('hud').style.display = 'block'; $('touch').style.display = isTouch ? 'block' : 'none';
  $('hud').classList.toggle('touch', isTouch);
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {}
}
genWorld(); // the island behind the menu
requestAnimationFrame(frame);
window.__game = { draws: () => renderer.info.render.calls, start, step, hud, state: () => ({ me, actors, items, pieces, storm, elapsed }), build: t => build(me, t) };
