// Real players: who is online, friends, invites, parties and co-op match sync.
// Everything received from other people is treated as untrusted data.
'use strict';
const PARTY_MAX = 4;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const num = (v, d) => Number.isFinite(+v) ? +v : d || 0;
const cleanName = v => String(v || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').slice(0, 16) || 'Player';
const r1 = v => Math.round(v * 10) / 10;

const GAME_URL = 'https://claude.ai/artifact/HBEvMzVKDyeWeWYGKibaEJ';
const goodName = v => /^[A-Za-z0-9_-]{3,16}$/.test(v);
// friends saved before usernames existed were keyed by account id
function friendBook() {
  const old = store.get('sf-friends', {}), book = {};
  for (const [k, v] of Object.entries(old)) if (goodName(String(v))) book[String(v).toLowerCase()] = String(v);
  return book;
}
const Net = {
  db: null, username: '', nameNote: '', mode: 'bots',
  lobby: null, party: null, code: '', status: 'Connecting…', myId: '', nick: store.get('sf-nick', 'Player' + (100 + Math.random() * 900 | 0)),
  friends: friendBook(), online: [], members: [], invite: null, seenInvites: new Set(),
  onChange: () => {}, onStart: () => {},
  // match state
  match: null, built: [], broken: [], dmg: {}, hurtTo: {}, taken: 0, applied: {}, shots: 0, since: Date.now(), sendAt: 0,

  async init() {
    let room = null, user = null, db = null;
    try { if (window.claude && window.claude.use) { [room, user, db] = await Promise.all(['room', 'user', 'db'].map(n => window.claude.use(n))); } } catch (e) {}
    if (!room) { this.status = 'Online play is off here. Open the shared game link on claude.ai while signed in.'; return this.onChange(); }
    this.lobby = room; this.db = db; this.status = '';
    if (user) this.myId = (await user.id()) || '';
    await this.loadName();
    this.announce();
    room.onPeers(({ peers }) => {
      this.online = peers.filter(p => !p.sameTab && p.kind === 'viewer' && p.presence.n).map(p => {
        const u = String(p.presence.u || '');
        return { key: goodName(u) ? u.toLowerCase() : '', name: cleanName(goodName(u) ? u : p.presence.n), code: String(p.presence.c || ''), inv: p.presence.inv };
      });
      for (const o of this.online) {
        const inv = o.inv, mine = this.username.toLowerCase();
        if (inv && mine && inv.to === mine && /^[A-Z0-9]{4}$/.test(inv.code) && !this.seenInvites.has(o.name + inv.at)) { this.seenInvites.add(o.name + inv.at); this.invite = { from: o.name, code: inv.code }; }
      }
      this.onChange();
    }, () => { this.status = 'Lost the online connection. Reload to try again.'; this.onChange(); });
    await this.openFriendLink();
    addEventListener('hashchange', () => this.openFriendLink());
    this.onChange();
  },

  // ---- usernames: one owner each, kept in the game's shared database ----
  async loadName() {
    if (!this.db || !this.myId) return;
    try {
      const mine = await this.db.doc(`data/users/${this.myId}/profile`).get();
      const name = String((mine.exists && mine.data().name) || '');
      if (!goodName(name)) return;
      const claim = await this.db.doc('names/' + name.toLowerCase()).get();
      if (claim.exists && claim.data().id === this.myId) { this.username = name; this.nick = name; }
    } catch (e) {}
  },
  async claimName(v) {
    v = String(v).trim();
    if (!goodName(v)) return 'Use 3 to 16 letters, numbers, - or _.';
    if (!this.db || !this.myId) return 'Usernames need you to be signed in on claude.ai.';
    try {
      const ref = this.db.doc('names/' + v.toLowerCase());
      const lease = await ref.acquire({ holder: this.myId, ttlMs: 5000 });
      if (!lease.acquired) return 'That name is taken.';
      const now = await ref.get();
      if (now.exists && now.data().id && now.data().id !== this.myId) return 'That name is taken.';
      await ref.set({ id: this.myId, name: v });
      const old = this.username;
      this.username = v; this.nick = v;
      await this.db.doc(`data/users/${this.myId}/profile`).set({ name: v });
      if (old && old.toLowerCase() !== v.toLowerCase()) await this.db.doc('names/' + old.toLowerCase()).delete();
      this.announce(); if (this.party) this.party.presence({ n: v }).catch(() => {});
      return `You are ${v}.`;
    } catch (e) {
      return e && e.code === 'invalid_argument' ? 'You need Contributor access to this game to claim a name. Ask whoever shared it.' : 'Could not save that right now. Try again.';
    }
  },
  link() { return this.username ? `${GAME_URL}#add-${this.username}` : ''; },
  async openFriendLink() {
    const m = /^#add-([A-Za-z0-9_-]{3,16})$/.exec(location.hash);
    if (!m || !this.db) return;
    const key = m[1].toLowerCase();
    if (key === this.username.toLowerCase() || this.friends[key]) return;
    try {
      const claim = await this.db.doc('names/' + key).get();
      if (!claim.exists) return;
      const name = String(claim.data().name);
      if (!goodName(name)) return;
      this.added = name; this.addFriend(key, name);
    } catch (e) {}
  },
  announce() { if (this.lobby) this.lobby.presence({ n: this.nick, u: this.username, c: this.code }).catch(() => {}); },
  addFriend(key, name) { this.friends[key] = name; store.set('sf-friends', this.friends); this.onChange(); },
  removeFriend(key) { delete this.friends[key]; store.set('sf-friends', this.friends); this.onChange(); },
  sendInvite(key) {
    if (!this.lobby) return;
    const go = () => this.lobby.presence({ inv: { to: key, code: this.code, at: Date.now() } }).catch(() => {});
    if (this.code) go(); else this.createParty().then(ok => ok && go());
  },

  createParty() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return this.joinParty([0, 1, 2, 3].map(() => abc[Math.random() * abc.length | 0]).join(''));
  },
  async joinParty(code) {
    code = String(code).toUpperCase().trim();
    if (!this.lobby || !/^[A-Z0-9]{4}$/.test(code)) return false;
    await this.leaveParty();
    let room;
    try { room = await this.lobby.join('party-' + code.toLowerCase()); } catch (e) { this.status = 'Could not join that party.'; this.onChange(); return false; }
    this.party = room; this.code = code; this.status = ''; this.since = Date.now(); this.lastGo = null;
    room.presence({ n: this.nick, since: this.since, look: this.look || [0, 0], m: null, go: null }).catch(() => {});
    room.onPeers(({ peers }) => this.partyPeers(peers), () => this.leaveParty());
    this.announce(); this.onChange();
    return true;
  },
  async leaveParty() {
    const room = this.party; this.party = null; this.code = ''; this.members = []; this.match = null;
    if (room) { try { await room.leave(); } catch (e) {} }
    this.announce(); this.onChange();
  },
  setLook(look) { this.look = look; if (this.party) this.party.presence({ look }).catch(() => {}); },
  partyPeers(peers) {
    this.members = peers.filter(p => p.kind === 'viewer' && p.presence.n)
      .map(p => ({ peer: p.peer, me: p.sameTab, name: cleanName(p.presence.n), since: num(p.presence.since), look: p.presence.look, m: p.presence.m, go: p.presence.go }))
      .sort((a, b) => a.since - b.since || (a.peer < b.peer ? -1 : 1)).slice(0, PARTY_MAX);
    const lead = this.members[0];
    // the leader pressed play
    if (lead && !lead.me && lead.go && lead.go.id !== this.lastGo && this.members.some(m => m.me)) { this.lastGo = lead.go.id; this.onStart(lead.go); }
    this.onChange();
  },
  get isLeader() { return !this.party || (this.members[0] ? this.members[0].me : true); },
  begin() {
    const go = { id: Date.now().toString(36), seed: Math.random() * 1e9 | 0, diff: difficulty, mode: this.members.length > 1 ? this.mode : 'bots', who: this.members.map(m => m.peer) };
    this.lastGo = go.id;
    if (this.party) this.party.presence({ go }).catch(() => {});
    this.onStart(go);
  },
  startMatch(go) {
    this.built = []; this.broken = []; this.dmg = {}; this.hurtTo = {}; this.applied = {}; this.shots = 0;
    this.match = this.party && go.who.length > 1 ? { id: go.id, mode: go.mode === 'versus' ? 'versus' : 'bots', leader: this.isLeader, leadPeer: this.members[0].peer } : null;
  },

  // ---- co-op match ----
  // The leader runs the bots; everyone runs their own player. Totals are sent, so lost messages don't matter.
  hit(target, dmg) {
    const m = this.match; if (!m) return;
    if (target.bot) this.dmg[target.index] = r1((this.dmg[target.index] || 0) + dmg);
    else this.hurtTo[target.peer] = r1((this.hurtTo[target.peer] || 0) + dmg);
  },
  delta(key, total) { const d = num(total) - (this.applied[key] || 0); if (d > 0) this.applied[key] = num(total); return d; },
  sync(dt) {
    const m = this.match; if (!m || !this.party) return;
    const mine = this.members.find(x => x.me); if (!mine) return;
    for (const p of this.members) {
      if (p.me || !p.m || p.m.id !== m.id) continue;
      const a = actors.find(x => x.peer === p.peer); if (!a) continue;
      puppet(a, p.m.p);
      for (const b of Array.isArray(p.m.b) ? p.m.b.slice(-40) : []) this.applyBuild(b);
      for (const k of Array.isArray(p.m.x) ? p.m.x.slice(-30) : []) this.applyBreak(k);
      if (m.leader) for (const i in p.m.d || {}) { // their hits on my bots
        const bot = actors.find(x => x.bot && x.index === +i), d = this.delta(p.peer + 'b' + i, p.m.d[i]);
        if (bot && d) hurt(bot, Math.min(d, 200), a);
      }
      if (m.mode === 'versus') { const d = this.delta(p.peer + 'me', (p.m.h || {})[mine.peer]); if (d) hurt(me, Math.min(d, 200), { bot: true, attacker: a }); }
      if (!m.leader && p.peer === m.leadPeer) {
        const d = this.delta('me', (p.m.h || {})[mine.peer]);
        if (d) hurt(me, Math.min(d, 200), { bot: true });
        const packed = String(p.m.bots || ''), killers = p.m.k || {};
        for (const bot of actors) {
          if (!bot.bot || packed.length < (bot.index + 1) * 9) continue;
          const s = unpackBot(packed.slice(bot.index * 9, bot.index * 9 + 9));
          if (bot.alive && !s[6]) { const k = killers[bot.index]; die(bot, k === mine.peer ? me : actors.find(x => x.peer === k) || null); }
          else if (bot.alive) puppet(bot, s);
        }
        const st = p.m.st;
        if (Array.isArray(st)) { storm.x = num(st[0]); storm.z = num(st[1]); storm.r = num(st[2]); storm.phase = num(st[3]); storm.t = num(st[4]); storm.dmg = num(st[5], 1); storm.to = { x: num(st[6]), z: num(st[7]), r: num(st[8]) }; }
      }
    }
    if (!m.leader && this.members[0] && this.members[0].peer !== m.leadPeer) { say('Party leader left', 3); this.match = null; return leaveMatch(); }
    if ((this.sendAt -= dt) > 0) return;
    this.sendAt = 0.08;
    const pack = a => [r1(a.pos.x), r1(a.pos.y), r1(a.pos.z), r1(a.yaw), r1(a.pitch), Math.ceil(a.hp), a.alive ? 1 : 0, a.inv[a.sel], (a.crouch ? 1 : 0) + (a.ground ? 2 : 0) + (a.drop ? 4 : 0) + (a.slide > 0 ? 8 : 0) + (a.riding ? 16 : 0), a.alive ? (a.fired || 0) % 10 : a.killer || ''];
    const out = { id: m.id, p: pack(me), b: this.built.slice(-40), x: this.broken.slice(-30) };
    if (m.leader) {
      const bots = actors.filter(a => a.bot);
      out.bots = bots.map(packBot).join('');
      out.k = {}; for (const b of bots) if (!b.alive && b.killer && b.killer[0] !== 'b') out.k[b.index] = b.killer;
      out.h = this.hurtTo;
      const to = storm.to || storm;
      out.st = [r1(storm.x), r1(storm.z), r1(storm.r), storm.phase, r1(storm.t), storm.dmg, r1(to.x), r1(to.z), to.r];
    } else out.d = this.dmg;
    if (m.mode === 'versus') out.h = this.hurtTo;
    this.party.presence({ m: out }).catch(() => {});
  },
  applyBuild(b) {
    if (!Array.isArray(b) || !['wall', 'floor', 'ramp'].includes(b[0]) || !MATCOL.hasOwnProperty(b[5])) return;
    const s = pieceSpec(b[0], num(b[1]) | 0, num(b[2]) | 0, clamp(num(b[3]) | 0, 0, 8), num(b[4]) & 3);
    if (!pieces.has(s.key) && !this.broken.includes(s.key) && Math.abs(s.x0) <= MAP && Math.abs(s.z0) <= MAP) placePiece(s, b[5]);
  },
  applyBreak(k) {
    const s = pieces.get(k); if (!s) return;
    pieces.delete(k); removeSolid(s); collapse();
  },
};

// one bot in nine characters: position, facing, health and a few flags
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const PACK = [12, 12, 8, 6, 7, 1, 3, 1, 1, 1, 1]; // x z y yaw hp alive gun drop crouch riding shot
const GUN_IDS = ['pick', 'rifle', 'shotgun', 'smg', 'sniper'];
function packBot(a) {
  const v = [(a.pos.x + MAP) / (MAP * 2) * 4095, (a.pos.z + MAP) / (MAP * 2) * 4095, clamp(a.pos.y, 0, 127) * 2, ((a.yaw / (Math.PI * 2)) % 1 + 1) % 1 * 63,
    clamp(Math.ceil(a.hp), 0, 100), a.alive ? 1 : 0, GUN_IDS.indexOf(a.inv[a.sel]), a.drop ? 1 : 0, a.crouch ? 1 : 0, a.riding ? 1 : 0, (a.fired || 0) & 1];
  let bits = '';
  v.forEach((n, i) => bits += (clamp(Math.round(n), 0, (1 << PACK[i]) - 1) + (1 << PACK[i])).toString(2).slice(1));
  bits = bits.padEnd(54, '0');
  let out = ''; for (let i = 0; i < 54; i += 6) out += B64[parseInt(bits.slice(i, i + 6), 2)];
  return out;
}
function unpackBot(text) {
  const bits = [...text].map(c => (Math.max(0, B64.indexOf(c)) + 64).toString(2).slice(1)).join('');
  let at0 = 0; const v = PACK.map(n => parseInt(bits.slice(at0, at0 += n), 2));
  const y = v[2] / 2;
  return [v[0] / 4095 * MAP * 2 - MAP, y, v[1] / 4095 * MAP * 2 - MAP, v[3] / 63 * Math.PI * 2, 0, v[4], v[5], GUN_IDS[v[6]] || 'pick', (v[8] ? 1 : 0) + (y < 0.1 ? 2 : 0) + (v[7] ? 4 : 0) + (v[9] ? 16 : 0), v[10]];
}

// move someone else's character toward the latest position we heard
function puppet(a, s) {
  if (!Array.isArray(s)) return;
  a.to = { x: clamp(num(s[0]), -MAP, MAP), y: clamp(num(s[1]), 0, 130), z: clamp(num(s[2]), -MAP, MAP), yaw: num(s[3]) };
  a.pitch = clamp(num(s[4]), -1.2, 1.2);
  if (!a.bot) { a.hp = num(s[5]); if (a.alive && !s[6]) die(a, actors.find(x => x.peer === s[9]) || null); }
  else a.hp = num(s[5]);
  const gun = String(s[7]);
  if (WEAPONS.hasOwnProperty(gun)) { a.inv = gun === 'pick' ? ['pick'] : ['pick', gun]; a.sel = a.inv.length - 1; }
  const f = num(s[8]); a.crouch = !!(f & 1); a.ground = !!(f & 2); a.drop = !!(f & 4); a.slide = f & 8 ? 0.3 : 0; a.riding = !!(f & 16);
  if (a.alive && a.shotSeen !== undefined && s[9] !== a.shotSeen && WEAPONS[gun] && WEAPONS[gun].mag) {
    const from = new THREE.Vector3(a.pos.x, a.pos.y + 1.25, a.pos.z), dir = dirOf(a.yaw, a.pitch), len = rayWorld(from, dir, 60).t;
    tracer(from, from.clone().addScaledVector(dir, len), 0xff8a50); flash(from.clone().addScaledVector(dir, 1.1)); shot(gun, loud(a.pos));
  }
  a.shotSeen = s[9];
}
function follow(a, dt) {
  if (!a.to) { if (a.riding) a.g.visible = false; return; }
  const k = Math.min(1, dt * 12), dx = a.to.x - a.pos.x, dz = a.to.z - a.pos.z;
  const speed = Math.hypot(dx, dz) * 8;
  a.pos.x += dx * k; a.pos.z += dz * k; a.pos.y += (a.to.y - a.pos.y) * k;
  a.yaw += Math.atan2(Math.sin(a.to.yaw - a.yaw), Math.cos(a.to.yaw - a.yaw)) * k;
  a.walk = speed > 0.8 && a.ground ? a.walk + dt * 11 : 0;
  animate(a, dt);
}

// the same seed gives every party member the same island
function seeded(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function withSeed(seed, fn) { const real = worldRng; worldRng = seeded(seed); try { fn(); } finally { worldRng = real; } }
