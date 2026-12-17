const crypto = require('node:crypto');
const TEAM_NAMES = Object.freeze({ blue: '晨光军团', red: '赤砂军团' });
const { DEFAULT_BATTLE_MS, ITEMS: SIEGE_ITEMS, buyEquipment, typingEnergy, incomingDamage, cooldownSeconds } = require('../public/battle-rules.mjs');

// Keep offsets in the displayed text. Spaces never enter the reward or rate counters.
function skipSpaces(text,pos) {
  while(pos<text.length && /[ 　 ]/.test(text[pos])){
    let left=pos-1,right=pos+1;
    while(left>=0&&/[\u0020\u3000\u00a0]/.test(text[left]))left--;
    while(right<text.length&&/[\u0020\u3000\u00a0]/.test(text[right]))right++;
    const latin=ch=>/[A-Za-z0-9]/.test(ch||'');
    if(latin(text[left])&&latin(text[right]))break;
    pos++;
  }
  return pos;
}
const SIEGE_SKILLS = Object.freeze({
  q: Object.freeze({ name: '军团光矢', cost: 20, cooldown: 4, damage: 32, range: 24 }),
  w: Object.freeze({ name: '支援修复', cost: 25, cooldown: 9, repair: 12, heal: 38 }),
  r: Object.freeze({ name: '星陨齐射', cost: 60, cooldown: 18, damage: 96, range: 34, area: 11 })
});
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// Map extents are much smaller than 65536 cells. Numeric keys avoid
// allocating grid strings on every visibility and collision query.
const bucketKey=(x,z)=>x*65536+z;
const cell=(x,z)=>bucketKey(Math.floor(x/8),Math.floor(z/8));

// Foundation radii: tower plinth and the enclosing circle of the 17 x 15.6 core.
const radius = s => s.kind === 'tower' ? 4.2 : s.kind === 'core' ? 11.6 : 0;
const clearance = s => radius(s) + 1;
const routeRadius = s => clearance(s) + .35;
const unitReach = p => p.kind === 'minion' ? 3 : 4.2;
// Keep the existing tower ranges (9 / 8.8) and the same stand-off at a core.
const reach = (p, target) => radius(target)
  ? radius(target) + (p.kind === 'minion' ? 4.6 : 4.8) : unitReach(p);
const LOOK_AHEAD = 12;
const EMPTY_ROW = [];
const SLIDES = [[Math.sqrt(.75), .5], [.5, Math.sqrt(.75)], [0, 1]];

// Test the whole segment, including short chords with both endpoints outside.
function crosses(x, z, dx, dz, obstacle, r) {
  const ox = obstacle.x - x, oz = obstacle.z - z;
  const t = clamp((ox * dx + oz * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return (ox - t * dx) ** 2 + (oz - t * dz) ** 2 < r * r - 1e-8;
}

function mapProfile(population) {
  const players = clamp(Math.floor(population) || 2, 2, 1000);
  const lanes = players <= 24 ? 1 : players <= 180 ? 3 : 5;
  const towersPerLane = players <= 24 ? 2 : players <= 120 ? 3 : 4;
  return { players, lanes, towersPerLane, halfLength: 155 + towersPerLane * 44, halfWidth: lanes * 12 + 17 };
}

class SiegeMatch {
  constructor(pickText, options = {}) {
    this.pickText = () => String(pickText()).replace(/\r\n/g, '\n').trim() || '练习';
    this.now = options.now || Date.now;
    this.startAt = options.startAt ?? this.now();
    const duration = options.durationMs ?? options.duration;
    this.duration = Number.isFinite(duration) && duration > 0 ? duration : DEFAULT_BATTLE_MS;
    this.members = new Map();
    this.minions = new Map();
    this.map = null;
    this.revision = 0;
    this.ended = false;
    this.winner = null;
    this.reason = '';
    this.endAt = null;
    this.lastTick = this.startAt;
    this.totals = { blue: 0, red: 0 };
    this.pool = { blue: 0, red: 0 };
    // Legacy summary arrays remain numeric for existing teacher tools/tests.
    this.buildings = { blue: [100, 140, 200], red: [100, 140, 200] };
    this.minionId = 0;
    this.nextWaveAt = this.startAt;
    this.events = [];
    this.eventId = 0;
    this.heroGrid = new Map();
    this.minionGrid = new Map();
  }

  configure(population) {
    if (this.map) return this.map;
    this.map = mapProfile(population || this.members.size || 2);
    this.map.structures = [];
    this.map.bySide = { blue: [], red: [] };
    for (const side of ['blue', 'red']) {
      const sign = side === 'blue' ? -1 : 1;
      const towers = [];
      for (let lane = 0; lane < this.map.lanes; lane++) {
        const x = (lane - (this.map.lanes - 1) / 2) * 14;
        for (let index = 0; index < this.map.towersPerLane; index++) {
          const progress = .24 + index * (.48 / Math.max(1, this.map.towersPerLane - 1));
          const maxHP = 100 + index * 40;
          const structure = {
            id: `${side}-tower-${lane}-${index}`, side, x,
            z: sign * this.map.halfLength * progress,
            hp: maxHP, maxHP, kind: 'tower', lane, index, attackAt: 0
          };
          towers.push(structure);
          this.map.structures.push(structure);
        }
      }
      const core = {
        id: `${side}-core`, side, x: 0, z: sign * this.map.halfLength,
        hp: 900, maxHP: 900, kind: 'core', lane: -1,
        index: this.map.towersPerLane, attackAt: 0
      };
      this.map.bySide[side] = [...towers, core];
      this.map.structures.push(core);
    }
    // Static broad phase: only inspect foundations in this stretch of the lanes.
    // Keep references so destruction takes effect immediately without a rebuild.
    this.structureRows = new Map();
    for (const s of this.map.structures) {
      const span = routeRadius(s) + LOOK_AHEAD;
      for (let i = Math.floor((s.z - span) / 16); i <= Math.floor((s.z + span) / 16); i++) {
        if (!this.structureRows.has(i)) this.structureRows.set(i, []);
        this.structureRows.get(i).push(s);
      }
    }
    return this.map;
  }

  add(player) {
    const old = this.members.get(player.id);
    if (old) { old.active = true; old.leftAt = null; return old; }
    const count = this.counts();
    const team = ['blue', 'red'].includes(player.team) ? player.team : count.blue <= count.red ? 'blue' : 'red';
    const p = {
      id: player.id, name: player.name || player.id, kind: 'hero',
      accountId: player.accountId || null, guest: !!player.guest, bot: !!player.bot,
      team, active: true, lane: 0, chars: 0, errors: 0, energy: 0, score: 0,
      kills: 0, deaths: 0, damage: 0, seq: 1, text: this.pickText(), pos: 0,
      gold: 40, goldEarned: 0, items: { sword: false, boots: false, shield: false }, atk: 20, speed: 10,
      challengeId: crypto.randomUUID(), cd: { q: 0, w: 0, r: 0 },
      joinedAt: Math.max(this.startAt, this.now()), leftAt: null,
      botAt: Math.max(this.startAt,this.now()), botBudget: 0, botRate: 32,
      attackAt: this.now() + 700,
      moveX: 0, moveZ: 0, moveAt: this.now(),
      x: 0, z: 0, yaw: team === 'blue' ? 0 : Math.PI,
      hp: 160, maxHP: 160, respawnAt: 0, spawnIndex: count[team], blocked: 0
    };
    p.lane = this.leastLane(team);
    this.spawn(p);
    this.members.set(p.id, p);
    return p;
  }

  addBot(id, name, team) {
    if (id && typeof id === 'object') return this.add({ ...id, bot: true });
    return this.add({ id, name: name || String(id), team, bot: true });
  }

  leave(id) {
    const p = this.members.get(id);
    if (p) { p.active = false; p.leftAt = this.now(); p.moveX = 0; p.moveZ = 0; }
  }

  counts() {
    const count = { blue: 0, red: 0 };
    for (const p of this.members.values()) if (p.active) count[p.team]++;
    return count;
  }

  leastLane(team) {
    const lanes = this.map?.lanes || mapProfile(2).lanes;
    const count = Array(lanes).fill(0);
    for (const p of this.members.values()) if (p.active && p.team === team) count[p.lane || 0]++;
    return count.indexOf(Math.min(...count));
  }

  spawn(p) {
    const map = this.map || this.configure(2);
    const sign = p.team === 'blue' ? -1 : 1;
    const laneX = (p.lane - (map.lanes - 1) / 2) * 14;
    const row = Math.floor(p.spawnIndex / map.lanes);
    p.x = clamp(laneX + ((p.spawnIndex % 3) - 1) * 2.3, -map.halfWidth + 2, map.halfWidth - 2);
    p.z = sign * (map.halfLength - 22 - row * 2);
    // Long formations can span several rows of friendly towers. Keep the row
    // spacing instead of projecting a whole column onto the same point.
    for (const s of this._structuresAt(p)) {
      if (s.hp > 0 && dist(p, s) < clearance(s)) {
        p.x = s.x + (p.x < s.x ? -1 : 1) * routeRadius(s);
      }
    }
    p.detour = null;
    p.slide = 0;
    p.moving = false;
    p.blocked = 0;
    p.yaw = sign === -1 ? 0 : Math.PI;
    p.hp = p.maxHP;
    p.respawnAt = 0;
    p.attackAt = this.now() + 700;
  }

  _syncLegacyBuildings(){if(!this.map)return;for(const side of ['blue','red']){const towers=this.map.bySide[side].filter(s=>s.kind==='tower'&&s.lane===0).sort((a,b)=>a.index-b.index);this.buildings[side]=[...towers.map(s=>s.hp),this.map.bySide[side].find(s=>s.kind==='core').hp];}}

  frontTower(team, lane) {
    let front = null;
    for (const s of this.map?.bySide[team] || []) {
      if (s.kind !== 'tower' || s.hp <= 0 || (lane != null && s.lane !== lane)) continue;
      if (!front || s.index < front.index) front = s;
      if (front.index === 0 || lane != null) break; // ascending index within each lane
    }
    return front;
  }

  front(team) { return this.frontTower(team)?.index ?? -1; }

  intro(id) {
    const p = this.members.get(id);
    return { team: p.team, teamName: TEAM_NAMES[p.team], challengeId: p.challengeId, text: p.text, seq: p.seq, pos: p.pos, startAt: this.startAt, duration: this.duration, durationMs: this.duration, self: this.self(id), map: {players:this.map.players,lanes:this.map.lanes,towersPerLane:this.map.towersPerLane,halfWidth:this.map.halfWidth,halfLength:this.map.halfLength,structures:this.map.structures.map(s=>({id:s.id,side:s.side,x:s.x,z:s.z,hp:s.hp,maxHP:s.maxHP,kind:s.kind,lane:s.lane,index:s.index}))} };
  }

  input(id, msg) {
    const p = this.members.get(id);
    if (!p || !p.active || this.ended || this.now() < this.startAt || this.now() >= this.startAt + this.duration) return { error: '比赛尚未开始或已结束' };
    if (p.bot) return { error: '人机不接受输入' };
    if (msg.challengeId !== p.challengeId || msg.seq !== p.seq) return { resync: { ...this.intro(id), pos: p.pos }, pos: p.pos };
    const text = String(msg.text || '');
    if (!text.length || text.length > 64) return { error: '输入批次过长' };
    let pos = p.pos;
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== p.text[pos]) return { error: '输入与当前题目不一致' };
      pos = skipSpaces(p.text, pos + 1);
    }
    const elapsed = Math.max(1, (this.now() - p.joinedAt) / 1000);
    if (p.chars + text.length > 30 + elapsed * 22) return { error: '输入过快，请使用键盘正常输入' };
    const errors = Number(msg.errors);
    p.pos = pos; p.chars += text.length; p.score += text.length;
    p.energy = typingEnergy(p, text.length);
    this.awardGold(p, text.length);
    
    p.errors = Math.max(p.errors, Math.min(100000, Number.isFinite(errors) ? Math.max(0, errors) : 0));
    p.seq++; this.totals[p.team] += text.length;
    
    if (p.pos === p.text.length) { p.text = this.pickText(); p.pos = 0; p.challengeId = crypto.randomUUID(); }
    return { self: this.self(id), challenge: { challengeId: p.challengeId, text: p.text, seq: p.seq }, pos: p.pos };
  }

  move(id, msg) {
    const p = this.members.get(id), now = this.now();
    if (!p || !p.active || p.bot || p.hp <= 0 || this.ended || now < this.startAt || now >= this.startAt + this.duration) return { error: '当前不能移动' };
    const x = Number(msg.x), z = Number(msg.z);
    if (!Number.isInteger(x) || !Number.isInteger(z) || Math.abs(x) > 1 || Math.abs(z) > 1) return { error: '无效移动指令' };
    if (p.moveX !== x || p.moveZ !== z) p.detour = null;
    p.moveX = x; p.moveZ = z; p.moveAt = now;
    if (x || z) p.yaw = Math.atan2(x, z);
    return { ok: true };
  }

  _put(grid, object) {
    const key = cell(object.x, object.z);
    let bucket = grid.get(key); if (!bucket) grid.set(key, bucket = []);
    bucket.push(object);
  }

  _near(grid, x, z, radius = 8) {
    const found = [];
    for (let cx = Math.floor((x - radius) / 8); cx <= Math.floor((x + radius) / 8); cx++) {
      for (let cz = Math.floor((z - radius) / 8); cz <= Math.floor((z + radius) / 8); cz++) {
        for (const object of grid.get(bucketKey(cx,cz)) || EMPTY_ROW) if (Math.abs(object.x - x) <= radius && Math.abs(object.z - z) <= radius) found.push(object);
      }
    }
    return found;
  }

  _rebuildGrids() {
    const heroes = new Map(), minions = new Map();
    for (const p of this.members.values()) if (p.active && p.hp > 0) this._put(heroes, p);
    for (const m of this.minions.values()) this._put(minions, m);
    this.heroGrid = heroes; this.minionGrid = minions;
  }

  emit(type, from, to = from, extra = {}) {
    this.events.push({ id: ++this.eventId, at: this.now(), type, source: from.id,
      target: to.id, side: from.team || from.side, from: { x: from.x, z: from.z },
      to: { x: to.x, z: to.z }, ...extra });
    if (this.events.length > 240) this.events.splice(0, this.events.length - 240);
  }

  enemyBuilding(p) {
    const enemy = p.team === 'blue' ? 'red' : 'blue';
    const tower = this.frontTower(enemy, p.lane);
    if (tower) return tower;
    return this.frontTower(enemy) || this.map.bySide[enemy].find(s => s.kind === 'core' && s.hp > 0) || null;
  }

  nearestTarget(p, range = 8, mode = 'skill') {
    let best = null, distance = range;
    for (const grid of [this.heroGrid, this.minionGrid]) {
      for (const e of this._near(grid, p.x, p.z, range)) {
        if (e.team === p.team || e.hp <= 0) continue;
        const d = dist(e, p);
        if (d <= distance && (!best || d < distance)) { best = e; distance = d; }
      }
    }
    // Compare against the near edge, not the centre of a large core. An
    // out-of-reach unit must not suppress a valid building attack.
    const building = this.enemyBuilding(p);
    if (building) {
      const d = dist(building, p), edge = d - radius(building);
      const canHit = d <= reach(p, building);
      if (mode === 'advance' && (!best || (canHit && distance > unitReach(p)))) return building;
      if ((mode === 'attack' ? canHit : edge <= range) && (!best || edge < distance)) return building;
    }
    return best;
  }

  damageTarget(attacker, victim, damage) {
    if (!victim || victim.hp <= 0 || (victim.side || victim.team) === (attacker.team || attacker.side)) return;
    const applied = Math.min(victim.hp, incomingDamage(victim, damage));
    victim.hp = Math.max(0, victim.hp - applied);
    victim.hurtAt = this.now() + 320;
    if (Number.isFinite(attacker.damage)) attacker.damage += applied;
    if (victim.hp > 0) return;
    this.emit('destroy', attacker, victim, { kind: victim.kind, victimSide: victim.team || victim.side });
    if (this.members.get(attacker.id) === attacker && attacker.active) {
      this.awardGold(attacker, ({ hero: 20, minion: 5, tower: 35, core: 100 })[victim.kind] || 0);
    }
    if (victim.kind === 'hero') {
      if (Number.isFinite(attacker.kills)) attacker.kills++;
      if (Number.isFinite(attacker.energy)) attacker.energy = Math.min(100, attacker.energy + 12);
      victim.deaths++; victim.moveX = 0; victim.moveZ = 0; victim.moving = false;
      victim.respawnAt = this.now() + 8500;
    } else if (Number.isFinite(attacker.score)) attacker.score += victim.kind === 'minion' ? 5 : 25;
  }

  hit(attacker, target, damage, area = 0, style = 'strike') {
    if (!target || target.hp <= 0) return;
    const targets = area ? [target, ...this._near(this.heroGrid, target.x, target.z, area), ...this._near(this.minionGrid, target.x, target.z, area)] : [target];
    attacker.swingUntil = this.now() + 420;
    attacker.yaw = Math.atan2(target.x - attacker.x, target.z - attacker.z);
    this.emit(style, attacker, target, { amount: damage });
    for (const victim of new Set(targets)) {
      if (area && victim !== target && dist(victim, target) > area) continue;
      this.damageTarget(attacker, victim, victim === target ? damage : Math.floor(damage * .35));
    }
  }

  _spawnWave(now) {
    if (now < this.nextWaveAt) return;
    this.nextWaveAt = now + 11000;
    for (const team of ['blue', 'red']) {
      const sign = team === 'blue' ? -1 : 1;
      for (let lane = 0; lane < this.map.lanes; lane++) for (let row = 0; row < 2; row++) {
        const id = `m${++this.minionId}`;
        const x = (lane - (this.map.lanes - 1) / 2) * 14 + (row ? 1.2 : -1.2);
        const z = sign * (this.map.halfLength - 18 - row * 2);
        this.minions.set(id, { id, kind: 'minion', team, lane, x, z, yaw: sign === -1 ? 0 : Math.PI, hp: 100, maxHP: 100, attackAt: now, speed: 8.8, damage: 8 });
      }
    }
    while (this.minions.size > 300) this.minions.delete(this.minions.keys().next().value);
  }

  _structuresAt(p) {
    return this.structureRows.get(Math.floor(p.z / 16)) || EMPTY_ROW;
  }

  _clearFoundation(p) {
    // Recover an already embedded unit (e.g. an old position on reconnect).
    for (const s of this._structuresAt(p)) {
      if (s.hp <= 0) continue;
      const r = clearance(s), x = p.x - s.x, z = p.z - s.z;
      if (x * x + z * z >= r * r - 1e-8) continue;
      if (s.kind === 'core') {
        p.z = s.z - Math.sign(s.z) * Math.sqrt(r * r - x * x);
      } else {
        const d = Math.hypot(x, z);
        p.x = s.x + (d ? x / d : 1) * r;
        p.z = s.z + (d ? z / d : 0) * r;
      }
    }
  }

  _routeObstacle(p, goal, dx, dz, look, structures) {
    let obstacle = null, first = Infinity;
    for (const s of structures) {
      if (s.hp <= 0 || s === goal) continue;
      const x = s.x - p.x, z = s.z - p.z, along = x * dx + z * dz;
      if (along <= 0 || along >= first) continue;
      if (crosses(p.x, p.z, dx * look, dz * look, s, routeRadius(s))) {
        obstacle = s; first = along;
      }
    }
    // A stationary unit can close the gap against a tower. After several
    // failed ticks, back out around its other side rather than pushing forever.
    if (goal && p.kind === 'hero' && p.blocked === 4) {
      const wall = structures.find(s => s.hp > 0 && s !== goal && dist(p, s) < routeRadius(s) + 1);
      if (wall) {
        const cross = (wall.x - p.x) * dz - (wall.z - p.z) * dx;
        p.turn = -(p.detour === wall ? p.turn : Math.sign(cross) || 1);
        p.detour = wall;
        p.slide = 0;
      }
    }
    // A jam can occur just beyond the tangent. Keep the reverse turn until
    // we are back in front of the wall and normal look-ahead takes over.
    const wall = p.detour;
    if (goal && !obstacle && wall && wall.hp > 0 && wall !== goal &&
        p.turn * ((wall.x - p.x) * dz - (wall.z - p.z) * dx) < 0 && dist(p, wall) < routeRadius(wall) + 1) {
      obstacle = wall;
    }
    return obstacle;
  }

  _advance(p, goal, stride, collision) {
    // A null goal means a live manual direction, not a distant waypoint.
    p.moving = false;
    let dx = goal ? goal.x - p.x : p.moveX, dz = goal ? goal.z - p.z : p.moveZ;
    const length = Math.hypot(dx, dz), range = goal ? reach(p, goal) : 0;
    if (!stride || length <= range) {
      p.detour = null; p.slide = 0; p.blocked = 0;
      return;
    }
    dx /= length; dz /= length;
    // Finish slightly inside attack range to tolerate small target movements.
    const remaining = goal ? length - range + .2 : Infinity;
    const look = goal ? Math.min(LOOK_AHEAD, remaining) : Math.max(stride, 2);
    const structures = this._structuresAt(p);
    const obstacle = this._routeObstacle(p, goal, dx, dz, look, structures);
    if (obstacle) {
      // Aim along a tangent, keeping the same winding until the path clears.
      // The extra margin keeps interpolated positions off the foundation too.
      const x = obstacle.x - p.x, z = obstacle.z - p.z, d = Math.hypot(x, z);
      if (p.detour !== obstacle) {
        const cross = x * dz - z * dx;
        p.turn = Math.sign(cross) || (p.spawnIndex % 2 ? -1 : 1);
      }
      const sin = Math.min(1, routeRadius(obstacle) / d);
      const cos = Math.sqrt(1 - sin * sin);
      dx = (x * cos - p.turn * z * sin) / d;
      dz = (z * cos + p.turn * x * sin) / d;
    }
    p.detour = obstacle;
    const step = obstacle ? stride : Math.min(stride, remaining);
    // The collision grid is from the start of this tick. Include one extra
    // stride for neighbours that already moved, even across a cell boundary.
    const nearby = collision ? this._near(collision, p.x, p.z, 1.5 + 2 * stride) : EMPTY_ROW;
    const { halfWidth, halfLength } = this.map;
    const tryStep = (vx, vz) => {
      const x = clamp(p.x + vx * step, 1 - halfWidth, halfWidth - 1);
      const z = clamp(p.z + vz * step, 1 - halfLength, halfLength - 1);
      const mx = x - p.x, mz = z - p.z;
      if (mx * mx + mz * mz < 1e-10) return false;
      for (const s of structures) {
        if (s.hp > 0 && crosses(p.x, p.z, mx, mz, s, clearance(s))) return false;
      }
      for (const other of nearby) {
        if (other === p || other.hp <= 0) continue;
        const ox = other.x - p.x, oz = other.z - p.z;
        if (ox * mx + oz * mz > 0 && crosses(p.x, p.z, mx, mz, other, 1.5)) return false;
      }
      p.x = x; p.z = z; p.yaw = Math.atan2(mx, mz);
      p.moving = true; p.blocked = 0;
      return true;
    };
    if (tryStep(dx, dz)) { p.slide = 0; return; }
    if (goal) {
      // Try shallow slides before stepping sideways. Keep a chosen side while
      // queued so two opposing slides cannot cancel each other on every tick.
      const preferred = p.slide || (obstacle ? p.turn : (p.spawnIndex % 2 ? -1 : 1));
      for (const [cos, sin] of SLIDES) {
        const locked = p.slide && cos <= .5 && p.blocked < 6;
        for (let i = 0; i < (locked ? 1 : 2); i++) {
          const side = i ? -preferred : preferred;
          if (tryStep(dx * cos - side * dz * sin, dz * cos + side * dx * sin)) {
            p.slide = side;
            return;
          }
        }
      }
    }
    p.blocked = (p.blocked || 0) + 1;
  }

  _moveHeroes(dt, now) {
    const active = [...this.members.values()].filter(p => p.active && p.hp > 0);
    const collision = new Map();
    for (const p of active) { this._clearFoundation(p); this._put(collision, p); }
    for (const u of this.minions.values()) if (u.hp > 0) this._put(collision, u);
    // Move the head of each column first so followers can use vacated space.
    active.sort((a, b) => a.team !== b.team ? (a.team === 'blue' ? -1 : 1)
      : a.team === 'blue' ? b.z - a.z : a.z - b.z);
    for (const p of active) {
      const manual = now - p.moveAt <= 320 && (p.moveX || p.moveZ);
      if (!manual && (p.moveX || p.moveZ)) {
        p.moveX = 0; p.moveZ = 0; p.detour = null; p.blocked = 0;
      }
      const target = manual ? null : this.nearestTarget(p, 16, 'advance');
      if (manual || target) this._advance(p, target, (p.speed ?? 10) * dt, collision);
      else p.moving = false;
    }
  }

  _minionStep(dt, now) {
    for (const minion of this.minions.values()) {
      if (minion.hp <= 0) continue;
      this._clearFoundation(minion);
      const target = this.nearestTarget(minion, 9, 'advance');
      minion.moving = false;
      if (!target) continue;
      this._advance(minion, target, minion.speed * dt);
      if (!minion.moving && now >= minion.attackAt && dist(target, minion) <= reach(minion, target)) {
        minion.attackAt = now + 1150;
        this.hit(minion, target, minion.damage);
      }
    }
    for (const [id, minion] of this.minions) if (minion.hp <= 0) this.minions.delete(id);
  }

  _autoAttacks(now) {
    for (const p of this.members.values()) {
      if (!p.active || p.hp <= 0 || now < p.attackAt) continue;
      const target = this.nearestTarget(p, unitReach(p), 'attack');
      if (!target) continue;
      p.attackAt = now + 850;
      this.hit(p, target, p.atk ?? 20);
    }
  }

  step() {
    if (this.ended || this.now() < this.startAt) return;
    const now = this.now(), dt = clamp((now - this.lastTick) / 1000, .001, .12);
    this.revision++;
    if (now >= this.startAt + this.duration) {
      const health = side => this.map.bySide[side].reduce((sum,s) => sum + Math.max(0,s.hp),0);
      const lead = health('blue') - health('red');
      this.ended = true;
      this.reason = 'time';
      this.endAt = this.startAt + this.duration;
      this.winner = lead === 0 ? 'draw' : lead > 0 ? 'blue' : 'red';
      return;
    }
    this.events = this.events.filter(e => now - e.at < 1400);
    this._rebuildGrids(); this.botStep(now); this._spawnWave(now); this._moveHeroes(dt, now);
    this._rebuildGrids(); this._minionStep(dt, now); this._rebuildGrids(); this._autoAttacks(now);
    for (const p of this.members.values()) if (p.active && p.hp <= 0 && p.respawnAt && now >= p.respawnAt) this.spawn(p);
    for (const side of ['blue', 'red']) {
      for (const tower of this.map.structures) {
        if (tower.side !== side || tower.kind !== 'tower' || tower.hp <= 0 || now < tower.attackAt) continue;
        const candidates = this._near(this.minionGrid, tower.x, tower.z, 13).filter(u => u.team !== side).concat(this._near(this.heroGrid, tower.x, tower.z, 10).filter(h => h.team !== side));
        candidates.sort((a, b) => dist(a, tower) - dist(b, tower));
        const target = candidates[0];
        if (target) { tower.attackAt = now + 1600; this.hit(tower, target, 16, 0, 'tower'); }
      }
    }
    this._syncLegacyBuildings();
    const coreHP = ['blue', 'red'].map(side => this.map.bySide[side].find(s => s.kind === 'core').hp);
    if (coreHP.some(hp => hp <= 0)) {
      this.ended = true;
      this.winner = coreHP[0] === coreHP[1] ? 'draw' : coreHP[0] > coreHP[1] ? 'blue' : 'red';
      this.reason = 'core';
      this.endAt = now;
    }
    this.lastTick = now;
  }

  self(id) {
    const p = this.members.get(id); if (!p) return null;
    this.economy(p);
    const legacyBuildings = this.map?.bySide[p.team] || [];
    return { gold: p.gold, goldEarned: p.goldEarned, items: { ...p.items }, atk: p.atk, speed: p.speed, id: p.id, name: p.name, bot: p.bot, team: p.team, lane: p.lane, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(2), moveX:p.moveX, moveZ:p.moveZ, moving:!!p.moving, attackMs:Math.max(0,(p.swingUntil||0)-this.now()), hp: Math.ceil(p.hp), maxHP: p.maxHP, respawnAt: p.respawnAt, chars: p.chars, errors: p.errors, energy: Math.floor(p.energy), score: p.score, kills: p.kills, deaths: p.deaths, damage: p.damage, seq: p.seq, challengeId: p.challengeId, serverNow: this.now(), buildings: legacyBuildings.filter(s => s.kind === 'tower').slice(0, 2).map(s => s.hp), core: legacyBuildings.find(s => s.kind === 'core')?.hp, cd: Object.fromEntries(Object.entries(p.cd).map(([k, t]) => [k, Math.max(0, (t - this.now()) / 1000)])) };
  }

  // Keep the same square view and stable tie order as a full distance
  // sort, but only maintain the twelve entries the client will receive.
  _visible(grid, p, radius, excludeSelf) {
    const entries=[], distances=[];
    const x0=Math.floor((p.x-radius)/8), x1=Math.floor((p.x+radius)/8);
    const z0=Math.floor((p.z-radius)/8), z1=Math.floor((p.z+radius)/8);
    for(let cx=x0;cx<=x1;cx++)for(let cz=z0;cz<=z1;cz++){
      const bucket=grid.get(bucketKey(cx,cz));
      if(!bucket)continue;
      for(const unit of bucket){
        if(excludeSelf&&unit.id===p.id)continue;
        const dx=unit.x-p.x,dz=unit.z-p.z;
        if(Math.abs(dx)>radius||Math.abs(dz)>radius)continue;
        const d=dx*dx+dz*dz;
        if(entries.length===12&&d>=distances[11])continue;
        let i=Math.min(entries.length,11);
        while(i>0&&distances[i-1]>d){
          entries[i]=entries[i-1];distances[i]=distances[i-1];i--;
        }
        entries[i]=unit;distances[i]=d;
      }
    }
    return entries;
  }

  // One cache per synchronous broadcast only; an input, skill or new
  // simulation step must never see a previously packed unit.
  fieldBatch(){
    const map=this.map;
    return {
      at:this.now(), packed:new Map(), buildingHP:map.structures.map(s=>Math.ceil(s.hp)),
      structures:map.structures.map(s=>[s.id,s.side==='blue'?0:1,s.x,s.z,Math.ceil(s.hp),s.maxHP,s.kind,s.lane,s.index]),
      cores:{blue:map.bySide.blue.find(s=>s.kind==='core').hp,red:map.bySide.red.find(s=>s.kind==='core').hp},
      map:{halfWidth:map.halfWidth,halfLength:map.halfLength,lanes:map.lanes,towersPerLane:map.towersPerLane}
    };
  }

  field(id,batch) {
    const p=this.members.get(id);if(!p||!this.map)return null;
    const {at,packed,buildingHP,cores,map,structures}=batch||this.fieldBatch();
    const entities=[];
    for(const group of [this._visible(this.heroGrid,p,44,true),this._visible(this.minionGrid,p,40,false)]){
      for(const v of group){
        let item=packed.get(v);
        if(!item){
          item=[v.id,v.team==='blue'?0:1,+v.x.toFixed(1),+v.z.toFixed(1),Math.ceil(v.hp),v.maxHP,+v.yaw.toFixed(2),v.kind==='minion'?1:0,Math.max(0,(v.swingUntil||0)-at),!!(v.moving??(v.moveX||v.moveZ))];if(v.kind!=='minion')item.push(v.name);
          packed.set(v,item);
        }
        entities.push(item);
      }
    }
    const events=[];
    const near=q=>(q.x-p.x)**2+(q.z-p.z)**2<58*58;
    for(let i=this.events.length-1;i>=0&&events.length<48;i--){
      const e=this.events[i];if(near(e.to)||near(e.from))events.push(e);
    }
    return {at,events:events.reverse(),self:this.self(id),buildingHP,cores,entities,
      structures:structures.filter(s=>Math.abs(s[2]-p.x)<62&&Math.abs(s[3]-p.z)<86),map};
  }

  castLegacy(p, key, now) {
    const skill = Object.hasOwn(SIEGE_SKILLS,key) ? SIEGE_SKILLS[key] : null; if (!skill) return '未知技能'; if (p.cd[key] > now) return '技能冷却中'; if (p.energy < skill.cost) return '能量不足';
    const frontline = this.frontTower(p.team, 0);
    const reportedHP=this.buildings[p.team]?.[0]??frontline?.hp??0;
    if (key === 'w' && p.hp >= p.maxHP && (!frontline || reportedHP >= frontline.maxHP)) return '生命已满，我方前排建筑生命也已满';
    p.energy -= skill.cost; p.cd[key] = now + cooldownSeconds(p, skill) * 1000;
    if (key === 'w') { p.hp = Math.min(p.maxHP, p.hp + skill.heal); if (frontline) {const restored=Math.min(frontline.maxHP,reportedHP+skill.repair);frontline.hp=restored;this.buildings[p.team][0]=restored;} }
    else { this._rebuildGrids(); const target = this.nearestTarget(p, skill.range); if (target) this.hit(p, target, skill.damage, key === 'r' ? skill.area : 0, key === 'r' ? 'ultimate' : 'bolt'); else this.emit(key === 'r' ? 'ultimate' : 'bolt', p, { x:p.x+Math.sin(p.yaw)*14,z:p.z+Math.cos(p.yaw)*14 }); }
    if (key === 'w') this.emit('heal', p);
    return skill.name;
  }

  economy(p) {
    p.gold ??= 40;
    p.goldEarned ??= 0;
    p.items ??= { sword: false, boots: false, shield: false };
    p.atk ??= 20 + (p.items.sword ? 10 : 0);
    p.speed ??= p.items.boots ? 13 : 10;
  }

  awardGold(p, amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) return;
    this.economy(p);
    p.gold += amount;
    p.goldEarned += amount;
  }

  buy(p, key) {
    this.economy(p);
    return buyEquipment(p, key);
  }

  command(id, key) {
    const p = this.members.get(id), now = this.now();
    if (!p || !p.active || p.bot || this.ended || now < this.startAt || now >= this.startAt + this.duration) return '当前不能使用技能';
    if (typeof key !== 'string') return '未知技能';
    if (Object.hasOwn(SIEGE_ITEMS, key)) return this.buy(p, key);
    if (p.hp <= 0) return '当前不能使用技能';
    return this.castLegacy(p, key, now);
  }
  cast(p, key, now) { return this.castLegacy(p, key, now); }
  botStep(now) {
    for (const p of this.members.values()) {
      if (!p.active || !p.bot) continue;
      p.botBudget += p.botRate * Math.max(0, now - p.botAt) / 60000; p.botAt = now;
      const typed = Math.floor(p.botBudget); p.botBudget -= typed;
      p.chars += typed; p.score += typed; p.energy = typingEnergy(p, typed);
      this.awardGold(p, typed);
      this.totals[p.team] += typed;
      if (p.hp <= 0) continue;
      if (p.energy >= 60 && p.cd.r <= now) this.castLegacy(p, 'r', now);
      else if (p.energy >= 25 && (p.hp < p.maxHP - 20 || this.buildings[p.team][0] < 75) && p.cd.w <= now) this.castLegacy(p, 'w', now);
      else if (p.energy >= 20 && p.cd.q <= now) this.castLegacy(p, 'q', now);
    }
  }

  snapshot() {
    const counts = this.counts(), bots = [...this.members.values()].filter(p => p.active && p.bot);
    return { revision: this.revision, serverNow: this.now(), startAt: this.startAt, durationMs: this.duration, remaining: Math.max(0, Math.ceil((this.duration - Math.max(0, this.now() - this.startAt)) / 1000)), counts, bots: { total: bots.length, blue: bots.filter(p => p.team === 'blue').length, red: bots.filter(p => p.team === 'red').length }, totals: this.totals, buildings: Object.fromEntries(['blue', 'red'].map(side => [side, (this.map?.bySide[side] || []).filter(s => s.kind === 'tower').slice(0, 2).map(s => Math.round(s.hp)).concat(Math.round((this.map?.bySide[side] || []).find(s => s.kind === 'core')?.hp || 0))])), map: this.map && { players: this.map.players, lanes: this.map.lanes, towersPerLane: this.map.towersPerLane, halfWidth: this.map.halfWidth, halfLength: this.map.halfLength }, ended: this.ended, winner: this.winner, reason: this.reason, leaders: [...this.members.values()].filter(p => p.active).sort((a, b) => b.score - a.score).slice(0, 12).map(p => ({ id: p.id, name: p.name, bot: p.bot, team: p.team, score: p.score, kills: p.kills, deaths: p.deaths })) };
  }

  results() { const end = this.endAt ?? Math.min(this.now(), this.startAt + this.duration); return [...this.members.values()].map(p => ({ id: p.id, accountId: p.accountId, guest: p.guest, bot: p.bot, name: p.name, team: p.team, chars: p.chars, errors: p.errors, cpm: Math.round(p.chars / Math.max(1000, Math.min(end, p.leftAt ?? end) - p.joinedAt) * 60000), acc: p.chars + p.errors ? p.chars / (p.chars + p.errors) * 100 : 100, win: this.winner === p.team, score: p.score, kills: p.kills, deaths: p.deaths })); }
}
module.exports = { SiegeMatch, TEAM_NAMES, SIEGE_SKILLS, SIEGE_ITEMS };



