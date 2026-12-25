// The lobby: play, party, friends, locker, quests and settings.
'use strict';
const COLORS = [0xffb414, 0x2f7cf0, 0xe0413a, 0x34b84a, 0xa347ee, 0xff6fb0, 0x20c4c0, 0x2b2f38];
const save = store.get('stormfort', { wins: 0, games: 0 });
for (const [k, v] of Object.entries({ xp: 0, look: [0, 4], quests: null, sens: 1, sound: true })) if (save[k] === undefined || save[k] === null) save[k] = v;
const QUESTS = [{ key: 'kills', text: 'Eliminate bots', goal: 5, xp: 300 }, { key: 'chests', text: 'Open chests', goal: 6, xp: 200 }, { key: 'builds', text: 'Build pieces', goal: 25, xp: 200 }];
save.quests = save.quests || { kills: 0, chests: 0, builds: 0 };
const persist = () => store.set('stormfort', save);
const level = () => 1 + Math.floor(save.xp / 1000);
function quest(key, n) {
  const q = QUESTS.find(q => q.key === key); save.quests[key] += n || 1;
  if (save.quests[key] >= q.goal) { save.quests[key] = 0; save.xp += q.xp; say(`Quest done! +${q.xp} XP`, 2.5); persist(); }
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

// ---------- 3D lobby line-up ----------
const SPOT = { x: 0, z: -2 };
let lobbyModels = [], lobbyKey = '', lobbyT = 0;
const lookOf = l => [COLORS[clamp(num(l && l[0]) | 0, 0, COLORS.length - 1)], clamp(num(l && l[1]) | 0, 0, 11)];
function lobbyLineup() {
  const others = Net.members.filter(m => !m.me);
  const key = JSON.stringify([save.look, others.map(m => [m.peer, m.look])]);
  if (key === lobbyKey) return;
  lobbyKey = key; lobbyModels.forEach(m => scene.remove(m.g));
  const slots = [[0, 0], [-1.3, 0.8], [1.3, 0.8], [-2.5, 1.5]];
  lobbyModels = [save.look, ...others.map(m => m.look)].map((l, i) => {
    const m = characterModel(...lookOf(l)); m.g.position.set(SPOT.x + slots[i][0], 0, SPOT.z + slots[i][1]); m.g.rotation.y = Math.PI;
    m.glider.visible = false; m.hand.add(gunModel('rifle')); m.hand.scale.setScalar(GUN_SCALE);
    m.arms[0].rotation.set(-0.75, 0, 0.12); m.arms[1].rotation.set(-1.3, 0, -0.82); m.hand.position.set(-0.24, 1.2, 0.32);
    return m;
  });
}
let dance = 0;
function lobbyFrame(dt) {
  lobbyT += dt; dance -= dt;
  lobbyModels.forEach((m, i) => {
    m.g.position.y = Math.sin(lobbyT * 1.6 + i) * 0.008;
    if (i === 0) { if (dance > 0) emotePose(m, lobbyT, 0); else { m.g.rotation.y = Math.PI + Math.sin(lobbyT * 0.4) * 0.25; m.legs.forEach(l => l.rotation.set(0, 0, 0)); m.knees.forEach(k => k.rotation.set(0, 0, 0)); m.arms[0].rotation.set(-0.75, 0, 0.12); m.arms[1].rotation.set(-1.3, 0, -0.82); m.hand.visible = true; } }
  });
  const wide = innerWidth > innerHeight;
  camera.fov = 50; camera.updateProjectionMatrix();
  camera.position.set(SPOT.x, 1.7, SPOT.z - (wide ? 4.6 : 7.5)); camera.lookAt(SPOT.x + (wide ? 0.85 : 0), 1.15, SPOT.z);
  sky.position.copy(camera.position); followSun(camera.position); updateScenery(dt);
}
function emotePose(m, t, baseY) {
  const s = Math.sin(t * 9), c = Math.cos(t * 9);
  m.g.position.y = baseY + Math.abs(s) * 0.14; m.g.rotation.y += 0.05;
  m.arms[0].rotation.set(-0.3, 0, -2.2 - s * 0.6); m.arms[1].rotation.set(-0.3, 0, 2.2 - s * 0.6);
  m.legs[0].rotation.x = Math.max(0, s) * -1; m.legs[1].rotation.x = Math.max(0, -s) * -1;
  m.knees[0].rotation.x = Math.max(0, s) * 1.6; m.knees[1].rotation.x = Math.max(0, -s) * 1.6; m.hand.visible = false;
}

// ---------- menu screens ----------
let tab = 'play', banner = '';
const TABS = [['play', 'HOME'], ['party', 'PARTY'], ['friends', 'FRIENDS'], ['locker', 'LOCKER'], ['quests', 'QUESTS'], ['settings', 'SETTINGS']];
function renderMenu() {
  if (running) return;
  lobbyLineup();
  const nav = $('tabs'), body = $('panel'), active = document.activeElement, typing = active && active.tagName === 'INPUT' && body.contains(active);
  nav.textContent = '';
  for (const [id, label] of TABS) nav.append(btn(label, () => { tab = id; renderMenu(); }, id === tab ? 'on' : ''));
  $('who').textContent = `${Net.username || Net.nick} · Level ${level()}`;
  $('play').textContent = Net.isLeader ? (Net.members.length > 1 ? `PLAY (${Net.members.length})` : 'PLAY') : 'WAITING…';
  $('play').disabled = !Net.isLeader;
  if (Net.isLeader && Net.mode === 'versus' && Net.members.length > 1) $('play').textContent = `FRIENDS MATCH (${Net.members.length})`;
  const inv = $('invite'); inv.textContent = ''; inv.style.display = Net.invite ? 'flex' : 'none';
  if (Net.invite) inv.append(el('span', '', `${Net.invite.from} invited you`), btn('JOIN', () => { const c = Net.invite.code; Net.invite = null; tab = 'party'; Net.joinParty(c); }), btn('✕', () => { Net.invite = null; renderMenu(); }, 'alt'));
  if (typing) return; // don't rebuild under someone's keyboard
  body.textContent = '';
  const add = (...n) => body.append(...n), note = t => add(el('p', '', t));
  const row = (text, ...buttons) => { const d = el('div', 'row'); d.append(el('span', '', text), ...buttons); add(d); };
  const input = (id, value, hint, max) => { const i = el('input'); i.id = id; i.value = value; i.placeholder = hint; i.maxLength = max; return i; };
  if (tab === 'play') {
    if (banner) add(el('h2', '', banner));
    note(Net.members.length > 1 ? `Party of ${Net.members.length}. ${Net.isLeader ? 'You pick the mode in PARTY and start.' : 'The party leader starts the match.'}` : 'Solo against 99 bots. Ride the blimp, drop in, outlast the Nutella & peanut butter storm.');
    note(`Wins ${save.wins} · Matches ${save.games}`);
    note('Touch: left thumb moves, right side aims. Keys: WASD, mouse, Shift sprint, C slide, Q Z X build, B dance.');
  } else if (tab === 'party') {
    if (Net.status) note(Net.status);
    if (Net.code) {
      add(el('h2', '', 'Party code: ' + Net.code));
      if (Net.isLeader) {
        const g = el('div', 'grid');
        for (const [id, label] of [['bots', 'TEAM vs 99 BOTS'], ['versus', 'FRIENDS ONLY']]) g.append(btn(label, () => { Net.mode = id; renderMenu(); }, Net.mode === id ? 'on' : 'alt'));
        add(g); if (Net.mode === 'versus') note('A quick match with no bots: every player for themselves.');
      }
      for (const m of Net.members) row((m === Net.members[0] ? '👑 ' : '👤 ') + m.name + (m.me ? ' (you)' : ''));
      row('', btn('LEAVE PARTY', () => Net.leaveParty(), 'alt'));
      note('Friends join by typing this code, or invite them from the Friends tab.');
    } else {
      row('', btn('CREATE PARTY', () => Net.createParty()));
      const i = input('code', '', 'Party code', 4);
      row('', i, btn('JOIN', () => { i.blur(); Net.joinParty(i.value); }));
      note(`Up to ${PARTY_MAX} players squad up against the bots.`);
    }
  } else if (tab === 'friends') {
    if (Net.status) note(Net.status);
    if (Net.lobby) {
      add(el('h2', '', Net.username ? 'Your username: ' + Net.username : 'Pick your username'));
      const i = input('nick', Net.username, '3-16 letters or numbers', 16);
      row('', i, btn(Net.username ? 'CHANGE' : 'CLAIM', async () => { i.blur(); const v = i.value; Net.nameNote = 'Checking…'; renderMenu(); Net.nameNote = await Net.claimName(v); renderMenu(); }));
      if (Net.nameNote) note(Net.nameNote);
      if (Net.username) {
        note('Your friend link:');
        const link = input('link', Net.link(), '', 120); link.readOnly = true; link.style.width = '100%';
        add(link); row('', btn('COPY LINK', () => { link.select(); navigator.clipboard?.writeText(link.value).then(() => { Net.nameNote = 'Link copied.'; renderMenu(); }, () => {}); }));
      }
    }
    add(el('h2', '', 'My friends'));
    const ids = Object.keys(Net.friends);
    if (!ids.length) note('No friends yet. Send someone your link.');
    for (const id of ids) {
      const o = Net.online.find(o => o.key === id);
      row((o ? '🟢 ' : '⚪ ') + cleanName(Net.friends[id]), ...(o ? [btn('INVITE', () => Net.sendInvite(id))] : []), ...(o && o.code && o.code !== Net.code ? [btn('JOIN', () => Net.joinParty(o.code))] : []), btn('✕', () => Net.removeFriend(id), 'alt'));
    }
    add(el('h2', '', 'Online now'));
    const others = Net.online.filter(o => !Net.friends[o.key]);
    if (!others.length) note('Nobody new is here right now.');
    for (const o of others) row('🟢 ' + o.name, ...(o.key ? [btn('ADD FRIEND', () => Net.addFriend(o.key, o.name))] : []));
  } else if (tab === 'locker') {
    note('Outfit colour');
    const sw = el('div', 'grid');
    COLORS.forEach((c, i) => { const b = btn('', () => { save.look = [i, save.look[1]]; changedLook(); }, i === save.look[0] ? 'sw on' : 'sw'); b.style.background = '#' + c.toString(16).padStart(6, '0'); sw.append(b); });
    add(sw); note('Style');
    const st = el('div', 'grid');
    for (let i = 0; i < 12; i++) st.append(btn(String(i + 1), () => { save.look = [save.look[0], i]; changedLook(); }, i === save.look[1] ? 'on' : 'alt'));
    add(st); row('', btn('💃 DANCE', () => dance = 4));
  } else if (tab === 'quests') {
    add(el('h2', '', `Level ${level()} · ${save.xp % 1000}/1000 XP`));
    for (const q of QUESTS) row(`${q.text}: ${save.quests[q.key]}/${q.goal}  (+${q.xp} XP)`);
  } else {
    note('Bot difficulty');
    const d = el('div', 'grid');
    ['Chill', 'Normal', 'Sweaty'].forEach((n, i) => d.append(btn(n, () => { difficulty = i; save.diff = i; persist(); renderMenu(); }, i === difficulty ? 'on' : 'alt')));
    add(d); note('Aim speed');
    const s = el('div', 'grid');
    [0.6, 1, 1.5].forEach((v, i) => s.append(btn(['Slow', 'Normal', 'Fast'][i], () => { save.sens = v; persist(); renderMenu(); }, v === save.sens ? 'on' : 'alt')));
    add(s);
    row('Sound', btn(save.sound ? 'ON' : 'OFF', () => { save.sound = !save.sound; persist(); renderMenu(); }, save.sound ? 'on' : 'alt'));
  }
}
function changedLook() { persist(); Net.setLook(save.look); renderMenu(); }

function showLobby(text) {
  running = false; banner = text || ''; tab = 'play'; stormMesh.visible = false;
  for (const a of actors) scene.remove(a.g);
  actors = []; lobbyKey = '';
  $('menu').style.display = 'flex'; $('hud').style.display = 'none'; $('touch').style.display = 'none';
  if (document.exitPointerLock) document.exitPointerLock();
  renderMenu();
}
function leaveMatch() {
  Net.match = null; if (Net.party) Net.party.presence({ m: null, go: null }).catch(() => {});
  showLobby('');
}

difficulty = save.diff ?? 0;
Net.look = save.look;
Net.onChange = renderMenu;
Net.onStart = go => start(go);
$('play').addEventListener('click', () => { dance = 0; if (Net.isLeader) Net.begin(); });
$('quit').addEventListener('click', () => { if (Net.match && Net.match.leader) Net.party.presence({ go: null, m: null }).catch(() => {}); leaveMatch(); });
showLobby('');
Net.init();
