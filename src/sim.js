/* flaked v1 权威模拟（由 Unity C# 对局逻辑移植，供网页试玩与自动化测试）。 */
export const EnemyKind = { Walker: 0, Archer: 1, Smasher: 2, Flyer: 3 };
export const MatchPhase = { Prep: 0, Combat: 1, Victory: 2, Defeat: 3 };
export const CellBlockKind = { None: 0, Barricade: 1, Base: 2, Entrance: 3, Solid: 4 };

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}
export function vadd(a, b) { return vec3(a.x + b.x, a.y + b.y, a.z + b.z); }
export function vsub(a, b) { return vec3(a.x - b.x, a.y - b.y, a.z - b.z); }
export function vscale(a, s) { return vec3(a.x * s, a.y * s, a.z * s); }
export function vmag(a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
export function vdist(a, b) { return vmag(vsub(a, b)); }
export function vnorm(a) {
  const m = vmag(a);
  if (m <= 0.0001) return vec3();
  return vscale(a, 1 / m);
}

/** C# MidpointRounding.ToEven（与手册取整一致） */
export function csharpRound(n) {
  if (!Number.isFinite(n)) return 0;
  const sign = n < 0 ? -1 : 1;
  const a = Math.abs(n);
  const floor = Math.floor(a);
  const frac = a - floor;
  if (frac > 0.5) return sign * (floor + 1);
  if (frac < 0.5) return sign * floor;
  return sign * (floor % 2 === 0 ? floor : floor + 1);
}

export function scaleHp(baseHp, waveIndexZeroBased, growth) {
  return csharpRound(baseHp * (1.0 + growth * waveIndexZeroBased));
}
export function scaleDamage(baseDamage, waveIndexZeroBased, growth) {
  return csharpRound(baseDamage * (1.0 + growth * waveIndexZeroBased));
}

export function enemyRoleLabel(def) {
  if (!def) return "地面";
  if (def.smashBarricades) return "砸墙";
  if (def.ignoreBarricades) return "飞行";
  return "地面";
}

export function describeWaveComposition(config, waveIndex) {
  const wave = config && config.waves ? config.waves[waveIndex] : null;
  if (!wave) return [];
  return wave.spawns.map((s) => {
    const def = (config.enemyTypes || []).find((t) => t.kind === s.kind);
    const hp = def ? scaleHp(def.maxHp, waveIndex, config.waveHpGrowth || 0) : 0;
    const damage = def ? scaleDamage(def.baseDamage, waveIndex, config.waveDamageGrowth || 0) : 0;
    return {
      kind: s.kind,
      name: def ? def.name : "敌人",
      count: s.count,
      role: enemyRoleLabel(def),
      hp,
      damage
    };
  });
}

export function formatWavePreviewLine(rows) {
  return (rows || []).map((r) => {
    const tag = r.role && r.role !== "地面" ? "（" + r.role + "）" : "";
    return r.name + "×" + r.count + tag;
  }).join("  ");
}

export function earlyWaveBonus(remaining, prepDuration, maxBonus) {
  if (!(maxBonus > 0) || remaining <= 0.05) return 0;
  const t = Math.min(1, remaining / Math.max(prepDuration, 0.01));
  return Math.max(1, Math.round(maxBonus * t));
}

export function repairGoldCost(hp, maxHp, goldCost) {
  if (!(maxHp > 0) || hp >= maxHp) return 0;
  const missing = maxHp - Math.max(0, hp);
  return Math.max(1, Math.ceil(goldCost * 0.5 * missing / maxHp));
}

export function emptyRunStats() {
  return {
    kills: 0,
    heroDamageTaken: 0,
    baseDamageTaken: 0,
    goldFromDrops: 0,
    goldFromWaves: 0,
    earlyBonusGold: 0,
    wavesCleared: 0,
    barricadesLost: 0,
    repairs: 0
  };
}

export function formatRunSummary(stats, phase) {
  const s = stats || emptyRunStats();
  const win = phase === MatchPhase.Victory;
  return {
    win,
    title: win ? "胜利" : "基地失守",
    lines: [
      "守住波次 " + s.wavesCleared,
      "击倒 " + s.kills,
      "基地受伤 " + s.baseDamageTaken,
      "鸽子受伤 " + s.heroDamageTaken,
      "提前开波奖励 " + s.earlyBonusGold + " 金",
      "拾取 " + s.goldFromDrops + " 金",
      "路障被毁 " + s.barricadesLost,
      "修理 " + s.repairs + " 次"
    ]
  };
}

function spawn(kind, count, interval) { return { kind, count, interval }; }
function wave(index, ...spawns) { return { index, spawns }; }

export function createDefaultConfig() {
  return {
    gridWidth: 24,
    gridHeight: 24,
    cellSize: 2,
    origin: vec3(-24, 0, -24),
    baseMinX: 10, baseMinY: 1, baseMaxX: 13, baseMaxY: 4,
    baseMaxHp: 100,
    entranceX: [3, 12, 20],
    entranceY: [22, 22, 22],
    barricadeCap: 16,
    startingGold: 50,
    startingMaterials: 4,
    prepDuration: 35,
    globalSpawns: false,
    deferBase: false,
    baseWidth: 4,
    baseHeight: 4,
    spawnSafeRadius: 6,
    spawnTelegraph: 0,
    shopRange: 5,
    pickupRange: 1.6,
    heroMaxHp: 50,
    heroSpeed: 8,
    heroRadius: 0.45,
    attackRange: 2.6,
    attackCooldown: 0.4,
    attackDamage: 8,
    skillRange: 3.2,
    skillCooldown: 5,
    skillDamage: 16,
    skillKnockback: 3,
    respawnDelay: 3,
    placePenaltyAfterRespawn: 3,
    heroContactDamageInterval: 0.7,
    heroContactDamage: 6,
    localPlayerId: 1,
    waveHpGrowth: 0.06,
    waveDamageGrowth: 0.04,
    barricadeTypes: [
      { id: 1, name: "标准路障", maxHp: 40, goldCost: 20, materialCost: 2, cellLength: 1 },
      { id: 2, name: "加固路障", maxHp: 80, goldCost: 40, materialCost: 4, cellLength: 1 },
      { id: 3, name: "长路障", maxHp: 50, goldCost: 30, materialCost: 3, cellLength: 2 }
    ],
    enemyTypes: [
      { kind: EnemyKind.Walker, name: "盾剑士", maxHp: 30, speed: 3.0, baseDamage: 6, barricadeDamage: 0, attackInterval: 0.8, goldDrop: 2, materialDrop: 0, ignoreBarricades: false, smashBarricades: false },
      { kind: EnemyKind.Archer, name: "弓箭手", maxHp: 22, speed: 4.0, baseDamage: 5, barricadeDamage: 0, attackInterval: 0.8, goldDrop: 2, materialDrop: 0, ignoreBarricades: false, smashBarricades: false },
      { kind: EnemyKind.Smasher, name: "处决者", maxHp: 96, speed: 2.0, baseDamage: 12, barricadeDamage: 16, attackInterval: 0.9, goldDrop: 4, materialDrop: 1, ignoreBarricades: true, smashBarricades: true },
      { kind: EnemyKind.Flyer, name: "骨龙", maxHp: 70, speed: 4.4, baseDamage: 10, barricadeDamage: 0, attackInterval: 0.8, goldDrop: 3, materialDrop: 1, ignoreBarricades: true, smashBarricades: false }
    ],
    waves: [
      wave(1, spawn(EnemyKind.Walker, 6, 0.7)),
      wave(2, spawn(EnemyKind.Walker, 2, 0.7), spawn(EnemyKind.Archer, 8, 0.4)),
      wave(3, spawn(EnemyKind.Walker, 4, 0.55), spawn(EnemyKind.Archer, 2, 0.5), spawn(EnemyKind.Smasher, 1, 1.2)),
      wave(4, spawn(EnemyKind.Walker, 4, 0.5), spawn(EnemyKind.Smasher, 2, 1.1)),
      wave(5, spawn(EnemyKind.Walker, 6, 0.5), spawn(EnemyKind.Archer, 4, 0.45), spawn(EnemyKind.Smasher, 1, 1.0)),
      wave(6, spawn(EnemyKind.Walker, 6, 0.45), spawn(EnemyKind.Archer, 4, 0.45), spawn(EnemyKind.Flyer, 2, 0.8)),
      wave(7, spawn(EnemyKind.Walker, 6, 0.45), spawn(EnemyKind.Archer, 4, 0.4), spawn(EnemyKind.Smasher, 2, 0.9), spawn(EnemyKind.Flyer, 2, 0.8)),
      wave(8, spawn(EnemyKind.Walker, 6, 0.4), spawn(EnemyKind.Archer, 2, 0.4), spawn(EnemyKind.Smasher, 3, 0.85)),
      wave(9, spawn(EnemyKind.Walker, 6, 0.4), spawn(EnemyKind.Archer, 4, 0.4), spawn(EnemyKind.Smasher, 2, 0.8), spawn(EnemyKind.Flyer, 3, 0.7)),
      wave(10, spawn(EnemyKind.Walker, 8, 0.35), spawn(EnemyKind.Archer, 4, 0.35), spawn(EnemyKind.Smasher, 3, 0.7), spawn(EnemyKind.Flyer, 3, 0.6))
    ],
    waveClearGold: [4, 4, 5, 5, 5, 5, 5, 6, 6, 0],
    earlyWaveBonusMax: 0,
    maxPlayers: 3
  };
}

export class FlavorBuffer {
  constructor() {
    this.enabled = true;
    this.triggerOnGoldPickup = true;
    this.triggerOnMaterialPickup = true;
    this.triggerOnEnemyDowned = true;
    this.mergeWindow = 0.35;
    this.displayDuration = 1.1;
    this.isVisible = false;
    this.visibleRemaining = 0;
    this.text = "鸽了";
    this._mergeRemaining = 0;
  }
  tick(dt) {
    if (this._mergeRemaining > 0) {
      this._mergeRemaining -= dt;
      if (this._mergeRemaining < 0) this._mergeRemaining = 0;
    }
    if (this.visibleRemaining > 0) {
      this.visibleRemaining -= dt;
      if (this.visibleRemaining <= 0) {
        this.visibleRemaining = 0;
        this.isVisible = false;
      }
    }
  }
  notifyGoldPicked() { if (this.enabled && this.triggerOnGoldPickup) this._show(); }
  notifyMaterialPicked() { if (this.enabled && this.triggerOnMaterialPickup) this._show(); }
  notifyEnemyDowned() { if (this.enabled && this.triggerOnEnemyDowned) this._show(); }
  _show() {
    if (this._mergeRemaining > 0 && this.isVisible) {
      this.visibleRemaining = this.displayDuration;
      return;
    }
    this.isVisible = true;
    this.visibleRemaining = this.displayDuration;
    this._mergeRemaining = this.mergeWindow;
    this.text = "鸽了";
  }
}

export class GridMap {
  constructor(width, height, cellSize, origin) {
    this.width = width;
    this.height = height;
    this.cellSize = cellSize;
    this.origin = origin;
    const n = width * height;
    this._walkable = new Array(n).fill(true);
    this._block = new Array(n).fill(CellBlockKind.None);
    this._barricadeId = new Array(n).fill(0);
  }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }
  index(x, y) { return y * this.width + x; }
  isWalkableGround(x, y) {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    if (!this._walkable[i]) return false;
    const b = this._block[i];
    return b !== CellBlockKind.Barricade && b !== CellBlockKind.Solid;
  }
  isWalkableIgnoringBarricades(x, y) {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    if (!this._walkable[i]) return false;
    return this._block[i] !== CellBlockKind.Solid;
  }
  getBlock(x, y) { return this.inBounds(x, y) ? this._block[this.index(x, y)] : CellBlockKind.Solid; }
  getBarricadeId(x, y) { return this.inBounds(x, y) ? this._barricadeId[this.index(x, y)] : 0; }
  setSolid(x, y, solid) {
    if (!this.inBounds(x, y)) return;
    const i = this.index(x, y);
    if (solid) {
      this._walkable[i] = false;
      this._block[i] = CellBlockKind.Solid;
      this._barricadeId[i] = 0;
    } else if (this._block[i] === CellBlockKind.Solid) {
      this._walkable[i] = true;
      this._block[i] = CellBlockKind.None;
    }
  }
  markBase(x, y) {
    if (!this.inBounds(x, y)) return;
    const i = this.index(x, y);
    this._walkable[i] = true;
    this._block[i] = CellBlockKind.Base;
    this._barricadeId[i] = 0;
  }
  markEntrance(x, y) {
    if (!this.inBounds(x, y)) return;
    const i = this.index(x, y);
    this._walkable[i] = true;
    this._block[i] = CellBlockKind.Entrance;
    this._barricadeId[i] = 0;
  }
  tryPlaceBarricade(x, y, barricadeId) {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    if (this._block[i] !== CellBlockKind.None) return false;
    this._block[i] = CellBlockKind.Barricade;
    this._barricadeId[i] = barricadeId;
    return true;
  }
  clearBarricade(x, y) {
    if (!this.inBounds(x, y)) return;
    const i = this.index(x, y);
    if (this._block[i] !== CellBlockKind.Barricade) return;
    this._block[i] = CellBlockKind.None;
    this._barricadeId[i] = 0;
  }
  cellCenter(x, y) {
    const s = this.cellSize;
    return vec3(this.origin.x + (x + 0.5) * s, this.origin.y, this.origin.z + (y + 0.5) * s);
  }
  worldToCell(world) {
    const s = this.cellSize;
    const x = Math.floor((world.x - this.origin.x) / s);
    const y = Math.floor((world.z - this.origin.z) / s);
    return { ok: this.inBounds(x, y), x, y };
  }
  canBuildOn(x, y) {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    return this._block[i] === CellBlockKind.None && this._walkable[i];
  }
}

export class Pathfinder {
  constructor(maxCells) {
    this._came = new Int32Array(maxCells);
    this._g = new Int32Array(maxCells);
    this._f = new Int32Array(maxCells);
    this._closedStamp = new Int32Array(maxCells);
    this._openStamp = new Int32Array(maxCells);
    this._stamp = 1;
    this._heap = [];
  }
  hasPath(map, sx, sy, tx, ty, ignoreBarricades) {
    return this.tryFindPath(map, sx, sy, tx, ty, ignoreBarricades, null);
  }
  tryFindPath(map, sx, sy, tx, ty, ignoreBarricades, pathCells) {
    if (pathCells) pathCells.length = 0;
    if (!map.inBounds(sx, sy) || !map.inBounds(tx, ty)) return false;
    const walk = (x, y) => ignoreBarricades ? map.isWalkableIgnoringBarricades(x, y) : map.isWalkableGround(x, y);
    if (!walk(sx, sy) || !walk(tx, ty)) return false;
    const w = map.width;
    const start = map.index(sx, sy);
    const goal = map.index(tx, ty);
    if (start === goal) {
      if (pathCells) pathCells.push(start);
      return true;
    }
    this._stamp++;
    if (this._stamp === 2147483647) {
      this._closedStamp.fill(0);
      this._openStamp.fill(0);
      this._stamp = 1;
    }
    this._heap.length = 0;
    this._g[start] = 0;
    this._f[start] = Math.abs(sx - tx) + Math.abs(sy - ty);
    this._came[start] = -1;
    this._heapPush(start);
    this._openStamp[start] = this._stamp;
    const dx = [1, -1, 0, 0];
    const dy = [0, 0, 1, -1];
    while (this._heap.length > 0) {
      const cur = this._heapPop();
      if (this._closedStamp[cur] === this._stamp) continue;
      this._closedStamp[cur] = this._stamp;
      if (cur === goal) {
        if (pathCells) this._reconstruct(pathCells, goal);
        return true;
      }
      const cx = cur % w;
      const cy = (cur / w) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = cx + dx[k];
        const ny = cy + dy[k];
        if (!walk(nx, ny)) continue;
        const ni = map.index(nx, ny);
        if (this._closedStamp[ni] === this._stamp) continue;
        const ng = this._g[cur] + 1;
        if (this._openStamp[ni] !== this._stamp || ng < this._g[ni]) {
          this._g[ni] = ng;
          this._f[ni] = ng + Math.abs(nx - tx) + Math.abs(ny - ty);
          this._came[ni] = cur;
          this._openStamp[ni] = this._stamp;
          this._heapPush(ni);
        }
      }
    }
    return false;
  }
  _reconstruct(path, goal) {
    const tmp = [];
    let cur = goal;
    while (cur !== -1) {
      tmp.push(cur);
      cur = this._came[cur];
    }
    for (let i = tmp.length - 1; i >= 0; i--) path.push(tmp[i]);
  }
  _heapPush(i) {
    const heap = this._heap;
    heap.push(i);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (this._f[heap[p]] <= this._f[heap[c]]) break;
      const t = heap[p]; heap[p] = heap[c]; heap[c] = t;
      c = p;
    }
  }
  _heapPop() {
    const heap = this._heap;
    const root = heap[0];
    const last = heap.pop();
    if (heap.length === 0) return root;
    heap[0] = last;
    let i = 0;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < heap.length && this._f[heap[l]] < this._f[heap[s]]) s = l;
      if (r < heap.length && this._f[heap[r]] < this._f[heap[s]]) s = r;
      if (s === i) break;
      const t = heap[i]; heap[i] = heap[s]; heap[s] = t;
      i = s;
    }
    return root;
  }
}

export function emptyIntent() {
  return {
    moveX: 0, moveZ: 0, yaw: 0,
    attack: false, skill: false,
    place: false, placeTypeId: 0, placeCellX: 0, placeCellY: 0, placeAxisX: 1, placeAxisY: 0,
    buy: false, craft: false, shopTypeId: 1,
    startWaveEarly: false, recall: false, recallBarricadeId: 0,
    repair: false, repairBarricadeId: 0,
    placeBase: false, placeBaseMinX: 0, placeBaseMinY: 0
  };
}

export const MAX_PLAYERS = 3;

export function createHeroState(playerId, config, position) {
  return {
    playerId,
    position: vec3(position.x, position.y, position.z),
    yaw: 0,
    hp: config.heroMaxHp,
    maxHp: config.heroMaxHp,
    gold: config.startingGold,
    materials: config.startingMaterials,
    stock: [0, 0, 0, 0, 0, 0, 0, 0],
    attackCd: 0,
    skillCd: 0,
    respawnTimer: 0,
    placePenaltyTimer: 0,
    contactTimer: 0,
    alive: true
  };
}

/** 把单意图、意图数组或 {intents:{id:intent}} 统一成 playerId -> intent。 */
export function normalizeIntents(input, defaultPlayerId = 1) {
  if (!input) return {};
  if (Array.isArray(input)) {
    const out = {};
    for (const it of input) {
      if (!it) continue;
      out[it.playerId || defaultPlayerId] = it;
    }
    return out;
  }
  if (input.intents && typeof input.intents === "object" && !("moveX" in input)) return input.intents;
  const id = input.playerId || defaultPlayerId;
  return { [id]: input };
}

export class MatchSimulation {
  constructor(config, pathfinder) {
    this.config = config;
    this.pathfinder = pathfinder;
    this.grid = new GridMap(config.gridWidth, config.gridHeight, config.cellSize, config.origin);
    this.flavor = new FlavorBuffer();
    this.phase = MatchPhase.Prep;
    this.waveIndex = 0;
    this.baseHp = config.baseMaxHp;
    this.phaseTimer = config.prepDuration;
    this.lastError = "";
    this.placedBarricadeCount = 0;
    this._barricades = [];
    this._enemies = [];
    this._drops = [];
    this._spawnQueue = [];
    this._spawnCooldown = 0;
    this._nextBarricadeId = 1;
    this._nextEnemyId = 1;
    this._nextDropId = 1;
    this._aliveEnemies = 0;
    this._waveSpawnDone = false;
    this._telegraphs = [];
    this._spawnCells = [];
    this.combatEvents = [];
    this.lastEarlyBonus = 0;
    this._previewDirty = true;
    this._previewCache = [];
    this.stats = emptyRunStats();
    this.baseReady = !config.deferBase;
    // 好友房里只有这个玩家的 placeBase 能落下全房共用的 4×4 基地。
    this.hostPlayerId = config.localPlayerId;
    this._buildPlayableGrid();
    if (this.baseReady) this._rebuildSpawnCells();
    const center = this.baseReady
      ? this.baseWorldCenter
      : this.grid.cellCenter((config.gridWidth >> 1), (config.gridHeight >> 1));
    this.hero = createHeroState(config.localPlayerId, config, vadd(center, vec3(0, 0, 2)));
    this.heroes = [this.hero];
  }
  getHero(playerId) {
    return this.heroes.find((h) => h.playerId === playerId) || null;
  }
  addPlayer(playerId) {
    const existing = this.getHero(playerId);
    if (existing) return existing;
    const cap = this.config.maxPlayers || MAX_PLAYERS;
    if (this.heroes.length >= cap) { this.lastError = "对局人数已满"; return null; }
    const h = createHeroState(playerId, this.config, this._seatWorldPosition(this.heroes.length));
    this.heroes.push(h);
    return h;
  }
  shopAvailableFor(hero) {
    return !!(hero && this.baseReady && hero.alive && this.inShopRange(hero.position));
  }
  _seatWorldPosition(index) {
    const origin = this.baseReady
      ? this.baseWorldCenter
      : this.grid.cellCenter((this.config.gridWidth >> 1), (this.config.gridHeight >> 1));
    if (index <= 0) return vadd(origin, vec3(0, 0, 2));
    const ang = index * 2.1;
    return vadd(origin, vec3(Math.sin(ang) * 2.2, 0, Math.cos(ang) * 2.2));
  }
  get barricades() { return this._barricades; }
  get enemies() { return this._enemies; }
  get drops() { return this._drops; }
  get baseCenterX() { return (this.config.baseMinX + this.config.baseMaxX) >> 1; }
  get baseCenterY() { return (this.config.baseMinY + this.config.baseMaxY) >> 1; }
  get baseWorldCenter() { return this.grid.cellCenter(this.baseCenterX, this.baseCenterY); }
  get shopAvailable() { return this.baseReady && this.hero.alive && this.inShopRange(this.hero.position); }
  get telegraphs() { return this._telegraphs; }
  get spawnCells() { return this._spawnCells; }

  getBarricadeType(id) {
    return this.config.barricadeTypes.find((t) => t.id === id) || null;
  }
  getEnemyType(kind) {
    return this.config.enemyTypes.find((t) => t.kind === kind) || null;
  }
  inShopRange(pos) { return vdist(pos, this.baseWorldCenter) <= this.config.shopRange; }
  tryGetCellUnder(world) { return this.grid.worldToCell(world); }

  tick(dt, intent) {
    if (dt < 0) dt = 0;
    if (dt > 0.1) dt = 0.1;
    this.flavor.tick(dt);
    this.combatEvents.length = 0;
    const intents = normalizeIntents(intent, this.config.localPlayerId);
    if (!this.baseReady) {
      const hostIntent = intents[this.hostPlayerId];
      if (hostIntent && hostIntent.placeBase) {
        this.tryPlaceBase(hostIntent.placeBaseMinX, hostIntent.placeBaseMinY);
      }
      return;
    }
    if (this.phase === MatchPhase.Victory || this.phase === MatchPhase.Defeat) return;
    this._applyEconomyIntents(intents);
    for (const h of this.heroes) {
      const it = intents[h.playerId] || emptyIntent();
      this._tickHero(dt, it, h);
    }
    if (this.phase === MatchPhase.Prep) {
      for (const [pid, it] of Object.entries(intents)) {
        const id = Number(pid);
        if (it.place) this.tryPlaceBarricade(id, it.placeTypeId, it.placeCellX, it.placeCellY, it.placeAxisX, it.placeAxisY);
        if (it.recall) this.tryRecallBarricade(id, it.recallBarricadeId);
        if (it.repair) this.tryRepairBarricade(id, it.repairBarricadeId);
      }
      this.phaseTimer -= dt;
      const wantEarly = Object.values(intents).some((it) => it && it.startWaveEarly);
      const early = !!(wantEarly && this.phaseTimer > 0.05);
      if (early || this.phaseTimer <= 0) this._beginCombat(early);
      return;
    }
    if (this.phase === MatchPhase.Combat) {
      for (const [pid, it] of Object.entries(intents)) {
        if (!it || !it.place) continue;
        const h = this.getHero(Number(pid));
        if (h && h.placePenaltyTimer <= 0) {
          this.tryPlaceBarricade(h.playerId, it.placeTypeId, it.placeCellX, it.placeCellY, it.placeAxisX, it.placeAxisY);
        }
      }
      this._tickSpawns(dt);
      this._tickEnemies(dt);
      this._tryAutoPickup();
      if (this.baseHp <= 0) {
        this.baseHp = 0;
        this.phase = MatchPhase.Defeat;
        return;
      }
      if (this._waveSpawnDone && this._aliveEnemies <= 0) this._completeWave();
    }
  }

  tryBuy(playerId, typeId) {
    this.lastError = "";
    const hero = this.getHero(playerId);
    if (!hero || !hero.alive) { this.lastError = "无法购买"; return false; }
    if (!this.shopAvailableFor(hero)) { this.lastError = "请回到基地商店"; return false; }
    const def = this.getBarricadeType(typeId);
    if (!def) { this.lastError = "未知路障"; return false; }
    if (hero.gold < def.goldCost) { this.lastError = "金币不足"; return false; }
    hero.gold -= def.goldCost;
    hero.stock[typeId] += 1;
    return true;
  }
  tryCraft(playerId, typeId) {
    this.lastError = "";
    const hero = this.getHero(playerId);
    if (!hero || !hero.alive) { this.lastError = "无法合成"; return false; }
    if (!this.shopAvailableFor(hero)) { this.lastError = "请回到基地合成"; return false; }
    const def = this.getBarricadeType(typeId);
    if (!def) { this.lastError = "未知路障"; return false; }
    if (hero.materials < def.materialCost) { this.lastError = "材料不足"; return false; }
    hero.materials -= def.materialCost;
    hero.stock[typeId] += 1;
    return true;
  }
  tryPlaceBarricade(playerId, typeId, cellX, cellY, axisX, axisY) {
    this.lastError = "";
    const hero = this.getHero(playerId);
    if (!hero || !hero.alive) { this.lastError = "无法放置"; return false; }
    if (hero.placePenaltyTimer > 0) { this.lastError = "重生后稍后再放置"; return false; }
    const def = this.getBarricadeType(typeId);
    if (!def) { this.lastError = "未知路障"; return false; }
    if (hero.stock[typeId] <= 0) { this.lastError = "库存不足，请先购买或合成"; return false; }
    if (axisX === 0 && axisY === 0) { axisX = 1; axisY = 0; }
    const length = def.cellLength < 1 ? 1 : def.cellLength;
    if (this.placedBarricadeCount + length > this.config.barricadeCap) {
      this.lastError = "路障已达上限";
      return false;
    }
    const cells = [];
    for (let i = 0; i < length; i++) {
      const x = cellX + axisX * i;
      const y = cellY + axisY * i;
      if (!this.grid.canBuildOn(x, y)) {
        this.lastError = "这里不能放置";
        return false;
      }
      cells.push({ x, y });
    }
    for (const c of cells) {
      if (!this.grid.tryPlaceBarricade(c.x, c.y, -1)) {
        for (const u of cells) this.grid.clearBarricade(u.x, u.y);
        this.lastError = "这里不能放置";
        return false;
      }
    }
    if (!this._allEntrancesHaveGroundPath()) {
      for (const c of cells) this.grid.clearBarricade(c.x, c.y);
      this.lastError = "不能封死通往基地的路";
      return false;
    }
    for (const c of cells) this.grid.clearBarricade(c.x, c.y);
    const id = this._nextBarricadeId++;
    const b = {
      id, typeId, ownerId: playerId,
      cellX, cellY, length, axisX, axisY,
      hp: def.maxHp, maxHp: def.maxHp, alive: true
    };
    for (const c of cells) this.grid.tryPlaceBarricade(c.x, c.y, id);
    this._barricades.push(b);
    this.placedBarricadeCount += length;
    hero.stock[typeId] -= 1;
    this._recalculateAllPaths();
    this._invalidatePathPreview();
    return true;
  }
  tryRecallBarricade(playerId, barricadeId) {
    this.lastError = "";
    if (this.phase !== MatchPhase.Prep) { this.lastError = "战斗中不能收回"; return false; }
    const found = this._barricades.find((b) => b.alive && b.id === barricadeId) || null;
    if (!found) { this.lastError = "找不到路障"; return false; }
    if (found.ownerId !== playerId) { this.lastError = "不能收回别人的路障"; return false; }
    const def = this.getBarricadeType(found.typeId);
    const hero = this.getHero(playerId);
    this._removeBarricade(found);
    if (def && hero) {
      hero.gold += (def.goldCost / 2) | 0;
      hero.materials += (def.materialCost / 2) | 0;
    }
    this._recalculateAllPaths();
    this._invalidatePathPreview();
    return true;
  }
  tryRepairBarricade(playerId, barricadeId) {
    this.lastError = "";
    if (this.phase !== MatchPhase.Prep) { this.lastError = "战斗中不能修理"; return false; }
    const hero = this.getHero(playerId);
    if (!hero || !hero.alive) { this.lastError = "无法修理"; return false; }
    const found = this._barricades.find((b) => b.alive && b.id === barricadeId) || null;
    if (!found) { this.lastError = "请先点选要修理的路障"; return false; }
    if (found.ownerId !== playerId) { this.lastError = "不能修理别人的路障"; return false; }
    if (found.hp >= found.maxHp) { this.lastError = "这道路障完好，不用修理"; return false; }
    const def = this.getBarricadeType(found.typeId);
    const cost = repairGoldCost(found.hp, found.maxHp, def ? def.goldCost : 20);
    if (hero.gold < cost) { this.lastError = "金币不足，修理需要 " + cost + " 金"; return false; }
    hero.gold -= cost;
    found.hp = found.maxHp;
    this.stats.repairs += 1;
    return true;
  }
  nextWavePreview() {
    return describeWaveComposition(this.config, this.waveIndex);
  }
  previewEarlyBonus() {
    if (this.phase !== MatchPhase.Prep || !this.baseReady) return 0;
    return earlyWaveBonus(this.phaseTimer, this.config.prepDuration, this.config.earlyWaveBonusMax || 0);
  }
  getApproachPaths() {
    if (!this.baseReady) return [];
    if (!this._previewDirty && this._previewCache) return this._previewCache;
    this._previewCache = this._computeApproachPaths();
    this._previewDirty = false;
    return this._previewCache;
  }
  _invalidatePathPreview() { this._previewDirty = true; }
  _computeApproachPaths() {
    const w = this.grid.width;
    const tx = this.baseCenterX, ty = this.baseCenterY;
    const rows = this.nextWavePreview();
    const needFly = rows.some((r) => r.role === "飞行");
    let sources;
    if (this.config.globalSpawns && this._spawnCells.length) {
      sources = this._spreadSpawnCells(6);
    } else {
      sources = [];
      for (let i = 0; i < this.config.entranceX.length; i++) {
        sources.push({ x: this.config.entranceX[i], y: this.config.entranceY[i] });
      }
    }
    const out = [];
    const toCells = (path) => path.map((i) => ({ x: i % w, y: (i / w) | 0 }));
    for (const s of sources) {
      const path = [];
      if (this.pathfinder.tryFindPath(this.grid, s.x, s.y, tx, ty, false, path) && path.length) {
        out.push({ flying: false, cells: toCells(path), length: path.length });
      }
    }
    if (needFly) {
      const flySources = this.config.globalSpawns && this._spawnCells.length
        ? this._spreadSpawnCells(3)
        : sources.slice(0, 2);
      for (const s of flySources) {
        const path = [];
        if (this.pathfinder.tryFindPath(this.grid, s.x, s.y, tx, ty, true, path) && path.length) {
          out.push({ flying: true, cells: toCells(path), length: path.length });
        }
      }
    }
    return out;
  }
  forceBeginWave(waveIndexZeroBased) {
    if (waveIndexZeroBased < 0 || waveIndexZeroBased >= this.config.waves.length) {
      throw new RangeError("waveIndexZeroBased");
    }
    this.waveIndex = waveIndexZeroBased;
    this._beginCombat();
  }
  debugSpawnEnemy(kind, entrance) {
    if (this.phase === MatchPhase.Prep) this.phase = MatchPhase.Combat;
    this._spawnEnemy(kind, entrance);
    return this._nextEnemyId - 1;
  }

  _applyEconomyIntents(intents) {
    for (const [pid, it] of Object.entries(intents || {})) {
      if (!it) continue;
      const id = Number(pid);
      if (it.buy) this.tryBuy(id, it.shopTypeId);
      if (it.craft) this.tryCraft(id, it.shopTypeId);
    }
  }
  _tickHero(dt, intent, hero = this.hero) {
    if (!hero) return;
    const cfg = this.config;
    if (!hero.alive) {
      hero.respawnTimer -= dt;
      if (hero.respawnTimer <= 0) {
        hero.alive = true;
        hero.hp = hero.maxHp;
        hero.position = this._seatWorldPosition(Math.max(0, this.heroes.indexOf(hero)));
        hero.placePenaltyTimer = cfg.placePenaltyAfterRespawn;
      }
      return;
    }
    if (hero.placePenaltyTimer > 0) {
      hero.placePenaltyTimer -= dt;
      if (hero.placePenaltyTimer < 0) hero.placePenaltyTimer = 0;
    }
    if (hero.attackCd > 0) hero.attackCd -= dt;
    if (hero.skillCd > 0) hero.skillCd -= dt;
    if (hero.contactTimer > 0) hero.contactTimer -= dt;
    hero.yaw = intent.yaw;
    let mx = intent.moveX, mz = intent.moveZ;
    const mag = Math.sqrt(mx * mx + mz * mz);
    if (mag > 1) { mx /= mag; mz /= mag; }
    if (mag > 0.01) {
      const dest = vadd(hero.position, vscale(vec3(mx, 0, mz), cfg.heroSpeed * dt));
      if (this._canHeroStand(dest)) hero.position = dest;
      else {
        const onlyX = vec3(dest.x, hero.position.y, hero.position.z);
        const onlyZ = vec3(hero.position.x, hero.position.y, dest.z);
        if (this._canHeroStand(onlyX)) hero.position = onlyX;
        else if (this._canHeroStand(onlyZ)) hero.position = onlyZ;
      }
    }
    if (intent.skill && hero.skillCd <= 0) this._doSkill(hero);
    else if (intent.attack && hero.attackCd <= 0) this._doAttack(hero);
    if (hero.contactTimer <= 0) {
      for (const e of this._enemies) {
        if (!e.alive) continue;
        if (vdist(e.position, hero.position) <= cfg.heroRadius + 0.55) {
          this._damageHero(hero, cfg.heroContactDamage);
          hero.contactTimer = cfg.heroContactDamageInterval;
          break;
        }
      }
    }
  }
  _canHeroStand(pos) {
    const c = this.grid.worldToCell(pos);
    if (!c.ok) return false;
    const block = this.grid.getBlock(c.x, c.y);
    return block !== CellBlockKind.Solid && block !== CellBlockKind.Barricade;
  }
  _doAttack(hero = this.hero) {
    hero.attackCd = this.config.attackCooldown;
    const target = this._findEnemyInRange(hero, this.config.attackRange);
    if (!target) return;
    this._applyDamageToEnemy(target, this.config.attackDamage);
  }
  _doSkill(hero = this.hero) {
    hero.skillCd = this.config.skillCooldown;
    const target = this._findEnemyInRange(hero, this.config.skillRange);
    if (!target) return;
    this._applyDamageToEnemy(target, this.config.skillDamage);
    const dir = vsub(target.position, hero.position);
    dir.y = 0;
    const n = vnorm(dir);
    const pushed = vadd(target.position, vscale(n, this.config.skillKnockback));
    const c = this.grid.worldToCell(pushed);
    if (c.ok && (target.ignoreBarricades ? this.grid.isWalkableIgnoringBarricades(c.x, c.y) : this.grid.isWalkableGround(c.x, c.y))) {
      target.position = vec3(pushed.x, target.position.y, pushed.z);
    }
  }
  _findEnemyInRange(hero, range) {
    let best = null;
    let bestDot = -999;
    const fx = Math.sin(hero.yaw);
    const fz = Math.cos(hero.yaw);
    for (const e of this._enemies) {
      if (!e.alive) continue;
      const d = vdist(e.position, hero.position);
      if (d > range) continue;
      const dir = vsub(e.position, hero.position);
      const dot = dir.x * fx + dir.z * fz;
      if (!best || dot > bestDot || (Math.abs(dot - bestDot) < 0.01 && d < vdist(best.position, hero.position))) {
        best = e;
        bestDot = dot;
      }
    }
    return best;
  }
  _applyDamageToEnemy(e, damage) {
    if (!e.alive || damage <= 0) return;
    e.hp -= damage;
    this.combatEvents.push({ kind: "enemy", amount: damage, x: e.position.x, z: e.position.z, kill: e.hp <= 0 });
    if (e.hp <= 0) {
      e.hp = 0;
      e.alive = false;
      this._aliveEnemies--;
      this.stats.kills += 1;
      this.flavor.notifyEnemyDowned();
      this._spawnDrop(e);
    }
  }
  _damageHero(hero, amount) {
    if (!hero || !hero.alive || amount <= 0) return;
    hero.hp -= amount;
    this.stats.heroDamageTaken += amount;
    this.combatEvents.push({ kind: "hero", amount, x: hero.position.x, z: hero.position.z, playerId: hero.playerId });
    if (hero.hp <= 0) {
      hero.hp = 0;
      hero.alive = false;
      hero.respawnTimer = this.config.respawnDelay;
    }
  }
  _spawnDrop(e) {
    if (e.goldDrop <= 0 && e.materialDrop <= 0) return;
    this._drops.push({
      id: this._nextDropId++,
      position: vec3(e.position.x, e.position.y, e.position.z),
      gold: e.goldDrop,
      materials: e.materialDrop,
      alive: true
    });
  }
  _tryAutoPickup() {
    for (const d of this._drops) {
      if (!d.alive) continue;
      let best = null, bestD = this.config.pickupRange;
      for (const h of this.heroes) {
        if (!h.alive) continue;
        const dist = vdist(d.position, h.position);
        if (dist <= bestD) {
          if (!best || dist < bestD || (dist === bestD && h.playerId < best.playerId)) {
            best = h;
            bestD = dist;
          }
        }
      }
      if (!best) continue;
      d.alive = false;
      if (d.gold > 0) {
        best.gold += d.gold;
        this.stats.goldFromDrops += d.gold;
        this.combatEvents.push({ kind: "gold", amount: d.gold, x: d.position.x, z: d.position.z, playerId: best.playerId });
        this.flavor.notifyGoldPicked();
      }
      if (d.materials > 0) {
        best.materials += d.materials;
        this.combatEvents.push({ kind: "mat", amount: d.materials, x: d.position.x, z: d.position.z, playerId: best.playerId });
        this.flavor.notifyMaterialPicked();
      }
    }
  }
  _beginCombat(early = false) {
    if (!this.baseReady) return;
    this.lastEarlyBonus = 0;
    if (early) {
      const bonus = earlyWaveBonus(this.phaseTimer, this.config.prepDuration, this.config.earlyWaveBonusMax || 0);
      if (bonus > 0) {
        for (const h of this.heroes) h.gold += bonus;
        this.stats.earlyBonusGold += bonus;
        this.lastEarlyBonus = bonus;
      }
    }
    this.phase = MatchPhase.Combat;
    this.phaseTimer = 0;
    this._spawnQueue.length = 0;
    this._telegraphs.length = 0;
    this._spawnCooldown = 0.3;
    this._waveSpawnDone = false;
    const wave = this.config.waves[this.waveIndex];
    const jobs = [];
    for (let s = 0; s < wave.spawns.length; s++) {
      const sp = wave.spawns[s];
      for (let n = 0; n < sp.count; n++) jobs.push(sp.kind);
    }
    const spots = this._spreadSpawnCells(jobs.length);
    for (let i = 0; i < jobs.length; i++) {
      const spot = spots[i] || this._fallbackSpawnCell();
      const entrance = this.config.entranceX.length ? (i % this.config.entranceX.length) : 0;
      this._spawnQueue.push({
        kind: jobs[i],
        entrance,
        x: spot ? spot.x : (this.config.entranceX[entrance] || 1),
        y: spot ? spot.y : (this.config.entranceY[entrance] || 1)
      });
    }
  }
  _tickSpawns(dt) {
    for (let i = this._telegraphs.length - 1; i >= 0; i--) {
      const tg = this._telegraphs[i];
      tg.remaining -= dt;
      if (tg.remaining <= 0) {
        this._spawnEnemyAt(tg.kind, tg.x, tg.y, tg.entrance || 0);
        this._telegraphs.splice(i, 1);
      }
    }
    if (this._spawnQueue.length === 0 && this._telegraphs.length === 0) {
      this._waveSpawnDone = true;
      return;
    }
    this._spawnCooldown -= dt;
    if (this._spawnQueue.length === 0 || this._spawnCooldown > 0) return;
    const pending = this._spawnQueue.shift();
    const wait = this.config.spawnTelegraph || 0;
    if (wait > 0) {
      this._telegraphs.push({
        kind: pending.kind,
        x: pending.x,
        y: pending.y,
        entrance: pending.entrance,
        remaining: wait,
        duration: wait
      });
    } else {
      this._spawnEnemyAt(pending.kind, pending.x, pending.y, pending.entrance);
    }
    this._spawnCooldown = this._intervalOf(pending.kind);
  }
  _intervalOf(kind) {
    const wave = this.config.waves[this.waveIndex];
    for (const s of wave.spawns) if (s.kind === kind) return s.interval;
    return 0.5;
  }
  _spawnEnemy(kind, entrance) {
    let ex, ey;
    if (this.config.entranceX.length) {
      ex = this.config.entranceX[entrance];
      ey = this.config.entranceY[entrance];
    } else {
      const fb = this._fallbackSpawnCell();
      ex = fb.x; ey = fb.y;
    }
    this._spawnEnemyAt(kind, ex, ey, entrance);
  }
  _spawnEnemyAt(kind, ex, ey, entrance = 0) {
    const def = this.getEnemyType(kind);
    if (!def) return;
    const hp = scaleHp(def.maxHp, this.waveIndex, this.config.waveHpGrowth);
    const dmg = scaleDamage(def.baseDamage, this.waveIndex, this.config.waveDamageGrowth);
    const smash = scaleDamage(def.barricadeDamage, this.waveIndex, this.config.waveDamageGrowth);
    const baseY = def.kind === EnemyKind.Flyer ? 1.4 : 0.6;
    const pos0 = this.grid.cellCenter(ex, ey);
    const e = {
      id: this._nextEnemyId++,
      kind,
      position: vec3(pos0.x, baseY, pos0.z),
      hp, maxHp: hp,
      speed: def.speed,
      baseDamage: Math.max(1, dmg),
      barricadeDamage: smash,
      attackInterval: def.attackInterval,
      attackTimer: 0.2,
      goldDrop: def.goldDrop,
      materialDrop: def.materialDrop,
      ignoreBarricades: def.ignoreBarricades,
      smashBarricades: def.smashBarricades,
      pathIndex: 0,
      path: [],
      targetBarricadeId: 0,
      spawnEntrance: entrance,
      spawnX: ex,
      spawnY: ey,
      alive: true,
      baseY
    };
    this._assignPath(e);
    this._enemies.push(e);
    this._aliveEnemies++;
  }
  _tickEnemies(dt) {
    const w = this.grid.width;
    for (const e of this._enemies) {
      if (!e.alive) continue;
      if (e.attackTimer > 0) e.attackTimer -= dt;
      if (e.smashBarricades && this._trySmash(e)) continue;
      if (this._reachedBase(e)) {
        const dmg = e.baseDamage;
        this.baseHp -= dmg;
        if (this.baseHp < 0) this.baseHp = 0;
        this.stats.baseDamageTaken += dmg;
        const bc = this.baseWorldCenter;
        this.combatEvents.push({ kind: "base", amount: dmg, x: bc.x, z: bc.z });
        e.alive = false;
        this._aliveEnemies--;
        continue;
      }
      if (e.path.length === 0 || e.pathIndex >= e.path.length) {
        this._assignPath(e);
        if (e.path.length === 0) {
          if (e.smashBarricades) this._trySmashNearest(e);
          continue;
        }
      }
      const cell = e.path[Math.min(e.pathIndex, e.path.length - 1)];
      const cx = cell % w;
      const cy = (cell / w) | 0;
      let target = this.grid.cellCenter(cx, cy);
      target = vec3(target.x, e.baseY, target.z);
      if (!e.ignoreBarricades && !e.smashBarricades) {
        const bid = this.grid.getBarricadeId(cx, cy);
        if (bid > 0) {
          this._assignPath(e);
          continue;
        }
      }
      const delta = vec3(target.x - e.position.x, 0, target.z - e.position.z);
      const dist = vmag(delta);
      const step = e.speed * dt;
      if (dist <= step + 0.05) {
        e.position = target;
        e.pathIndex++;
      } else {
        const n = vnorm(delta);
        e.position = vec3(e.position.x + n.x * step, e.baseY, e.position.z + n.z * step);
      }
    }
  }
  _trySmash(e) {
    const w = this.grid.width;
    if (e.pathIndex < e.path.length) {
      const cell = e.path[e.pathIndex];
      const cx = cell % w;
      const cy = (cell / w) | 0;
      const bid = this.grid.getBarricadeId(cx, cy);
      if (bid > 0) { this._attackBarricade(e, bid); return true; }
    }
    const c = this.grid.worldToCell(e.position);
    if (c.ok) {
      const bid = this.grid.getBarricadeId(c.x, c.y);
      if (bid > 0) { this._attackBarricade(e, bid); return true; }
    }
    return false;
  }
  _trySmashNearest(e) {
    let bestId = 0, best = 9999;
    for (const b of this._barricades) {
      if (!b.alive) continue;
      const p = this.grid.cellCenter(b.cellX, b.cellY);
      const d = vdist(p, e.position);
      if (d < best) { best = d; bestId = b.id; }
    }
    if (bestId > 0) this._attackBarricade(e, bestId);
  }
  _attackBarricade(e, barricadeId) {
    if (e.attackTimer > 0) return;
    const b = this._findBarricade(barricadeId);
    if (!b || !b.alive) return;
    e.attackTimer = e.attackInterval;
    const dmg = e.barricadeDamage;
    if (dmg > 0) {
      b.hp -= dmg;
      const c = this.grid.cellCenter(b.cellX, b.cellY);
      this.combatEvents.push({ kind: "barricade", amount: dmg, x: c.x, z: c.z });
    }
    if (b.hp <= 0) {
      this.stats.barricadesLost += 1;
      this._removeBarricade(b);
      this._recalculateAllPaths();
      this._invalidatePathPreview();
    }
  }
  _findBarricade(id) { return this._barricades.find((b) => b.id === id) || null; }
  _removeBarricade(b) {
    if (!b.alive) return;
    b.alive = false;
    b.hp = 0;
    for (let i = 0; i < b.length; i++) {
      const x = b.cellX + b.axisX * i;
      const y = b.cellY + b.axisY * i;
      if (this.grid.getBarricadeId(x, y) === b.id) this.grid.clearBarricade(x, y);
    }
    this.placedBarricadeCount -= b.length;
    if (this.placedBarricadeCount < 0) this.placedBarricadeCount = 0;
  }
  _reachedBase(e) {
    const c = this.grid.worldToCell(e.position);
    if (!c.ok) return false;
    return this.grid.getBlock(c.x, c.y) === CellBlockKind.Base;
  }
  _assignPath(e) {
    e.path.length = 0;
    e.pathIndex = 0;
    let sx, sy;
    const c = this.grid.worldToCell(e.position);
    if (!c.ok) {
      if (e.spawnX != null) { sx = e.spawnX; sy = e.spawnY; }
      else if (this.config.entranceX.length) {
        sx = this.config.entranceX[e.spawnEntrance] || 1;
        sy = this.config.entranceY[e.spawnEntrance] || 1;
      } else {
        const fb = this._fallbackSpawnCell();
        sx = fb.x; sy = fb.y;
      }
    } else { sx = c.x; sy = c.y; }
    const ignore = e.ignoreBarricades;
    if (!this.pathfinder.tryFindPath(this.grid, sx, sy, this.baseCenterX, this.baseCenterY, ignore, e.path)) {
      outer: for (let y = this.config.baseMinY; y <= this.config.baseMaxY; y++) {
        for (let x = this.config.baseMinX; x <= this.config.baseMaxX; x++) {
          if (this.pathfinder.tryFindPath(this.grid, sx, sy, x, y, ignore, e.path)) break outer;
        }
      }
    }
  }
  _recalculateAllPaths() {
    for (const e of this._enemies) if (e.alive) this._assignPath(e);
  }
  _allEntrancesHaveGroundPath() {
    if (this.config.globalSpawns || !this.config.entranceX.length) {
      return this._outsideCanReachBase();
    }
    for (let i = 0; i < this.config.entranceX.length; i++) {
      if (!this.pathfinder.hasPath(this.grid, this.config.entranceX[i], this.config.entranceY[i], this.baseCenterX, this.baseCenterY, false)) {
        return false;
      }
    }
    return true;
  }
  _outsideCanReachBase() {
    if (!this.baseReady) return false;
    const g = this.grid;
    const isBase = (x, y) => g.getBlock(x, y) === CellBlockKind.Base;
    for (let x = 1; x < g.width - 1; x++) {
      for (const y of [1, g.height - 2]) {
        if (isBase(x, y) || this._chebyshevToBase(x, y) === 0) continue;
        if (g.isWalkableGround(x, y) && this.pathfinder.hasPath(g, x, y, this.baseCenterX, this.baseCenterY, false)) return true;
      }
    }
    for (let y = 1; y < g.height - 1; y++) {
      for (const x of [1, g.width - 2]) {
        if (isBase(x, y) || this._chebyshevToBase(x, y) === 0) continue;
        if (g.isWalkableGround(x, y) && this.pathfinder.hasPath(g, x, y, this.baseCenterX, this.baseCenterY, false)) return true;
      }
    }
    return false;
  }
  _completeWave() {
    if (this.waveIndex >= 0 && this.waveIndex < this.config.waveClearGold.length) {
      const g = this.config.waveClearGold[this.waveIndex];
      for (const h of this.heroes) h.gold += g;
      this.stats.goldFromWaves += g;
    }
    this.stats.wavesCleared += 1;
    this.waveIndex++;
    this._invalidatePathPreview();
    if (this.waveIndex >= this.config.waves.length) {
      this.phase = MatchPhase.Victory;
      return;
    }
    this._enemies = this._enemies.filter((e) => e.alive);
    this._drops = this._drops.filter((d) => d.alive);
    this._barricades = this._barricades.filter((b) => b.alive);
    this.phase = MatchPhase.Prep;
    this.phaseTimer = this.config.prepDuration;
    this._waveSpawnDone = false;
    this._telegraphs.length = 0;
  }
  _buildPlayableGrid() {
    const g = this.grid;
    const cfg = this.config;
    for (let x = 0; x < g.width; x++) {
      g.setSolid(x, 0, true);
      g.setSolid(x, g.height - 1, true);
    }
    for (let y = 0; y < g.height; y++) {
      g.setSolid(0, y, true);
      g.setSolid(g.width - 1, y, true);
    }
    if (!cfg.deferBase) {
      for (let y = cfg.baseMinY; y <= cfg.baseMaxY; y++) {
        for (let x = cfg.baseMinX; x <= cfg.baseMaxX; x++) g.markBase(x, y);
      }
    }
    if (!cfg.globalSpawns) {
      for (let i = 0; i < cfg.entranceX.length; i++) {
        const ex = cfg.entranceX[i];
        const ey = cfg.entranceY[i];
        g.setSolid(ex, g.height - 1, false);
        g.markEntrance(ex, ey);
        if (ey + 1 < g.height) g.setSolid(ex, ey + 1, false);
      }
    }
  }
  _chebyshevToBase(x, y) {
    const dx = Math.max(0, this.config.baseMinX - x, x - this.config.baseMaxX);
    const dy = Math.max(0, this.config.baseMinY - y, y - this.config.baseMaxY);
    return Math.max(dx, dy);
  }
  _rebuildSpawnCells() {
    this._spawnCells = [];
    if (!this.baseReady) return;
    const g = this.grid;
    const safe = this.config.spawnSafeRadius || 6;
    for (let y = 1; y < g.height - 1; y++) {
      for (let x = 1; x < g.width - 1; x++) {
        const block = g.getBlock(x, y);
        if (block === CellBlockKind.Solid || block === CellBlockKind.Base) continue;
        if (this._chebyshevToBase(x, y) < safe) continue;
        if (g.isWalkableIgnoringBarricades(x, y)) this._spawnCells.push({ x, y });
      }
    }
    this._invalidatePathPreview();
  }
  _liveSpawnCells() {
    return this._spawnCells.filter((c) =>
      this.grid.isWalkableGround(c.x, c.y) || this.grid.isWalkableIgnoringBarricades(c.x, c.y)
    );
  }
  _fallbackSpawnCell() {
    const live = this._liveSpawnCells();
    if (live.length) return live[0];
    if (this.config.entranceX.length) return { x: this.config.entranceX[0], y: this.config.entranceY[0] };
    return { x: 1, y: this.grid.height - 2 };
  }
  _spreadSpawnCells(count) {
    const live = this._liveSpawnCells();
    if (!live.length) {
      const fb = this._fallbackSpawnCell();
      return Array.from({ length: count }, () => fb);
    }
    const cx = this.baseCenterX, cy = this.baseCenterY;
    const ordered = live.slice().sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    const out = [];
    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i * ordered.length) / Math.max(count, 1)) % ordered.length;
      out.push(ordered[idx]);
    }
    return out;
  }
  _clearBaseMarks() {
    const g = this.grid;
    const cfg = this.config;
    for (let y = cfg.baseMinY; y <= cfg.baseMaxY; y++) {
      for (let x = cfg.baseMinX; x <= cfg.baseMaxX; x++) {
        if (g.inBounds(x, y) && g.getBlock(x, y) === CellBlockKind.Base) {
          const i = g.index(x, y);
          g._walkable[i] = true;
          g._block[i] = CellBlockKind.None;
          g._barricadeId[i] = 0;
        }
      }
    }
  }
  _fitsBase(minX, minY) {
    const w = this.config.baseWidth || 4;
    const h = this.config.baseHeight || 4;
    return { w, h, maxX: minX + w - 1, maxY: minY + h - 1 };
  }
  canPlaceBase(minX, minY) {
    this.lastError = "";
    const g = this.grid;
    const { maxX, maxY } = this._fitsBase(minX, minY);
    if (minX < 1 || minY < 1 || maxX > g.width - 2 || maxY > g.height - 2) {
      this.lastError = "基地必须放在地图内侧，不能压在外墙上";
      return false;
    }
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const block = g.getBlock(x, y);
        if (block === CellBlockKind.Solid) { this.lastError = "这里是墙，不能放基地"; return false; }
        if (block === CellBlockKind.Barricade) { this.lastError = "这里有路障，不能放基地"; return false; }
      }
    }
    const prev = {
      minX: this.config.baseMinX, minY: this.config.baseMinY,
      maxX: this.config.baseMaxX, maxY: this.config.baseMaxY,
      ready: this.baseReady
    };
    if (this.baseReady) this._clearBaseMarks();
    this.config.baseMinX = minX; this.config.baseMinY = minY;
    this.config.baseMaxX = maxX; this.config.baseMaxY = maxY;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) g.markBase(x, y);
    this.baseReady = true;
    const ok = this._outsideCanReachBase();
    this._clearBaseMarks();
    this.config.baseMinX = prev.minX; this.config.baseMinY = prev.minY;
    this.config.baseMaxX = prev.maxX; this.config.baseMaxY = prev.maxY;
    this.baseReady = prev.ready;
    if (prev.ready) {
      for (let y = prev.minY; y <= prev.maxY; y++) {
        for (let x = prev.minX; x <= prev.maxX; x++) g.markBase(x, y);
      }
    }
    if (!ok) {
      this.lastError = "这个位置会让基地无路可通";
      return false;
    }
    return true;
  }
  tryPlaceBase(minX, minY) {
    // 第一次成功确认后锁定：不再改位置、回血或重置准备时间。
    if (this.baseReady) return false;
    if (!this.canPlaceBase(minX, minY)) return false;
    const { maxX, maxY } = this._fitsBase(minX, minY);
    this.config.baseMinX = minX; this.config.baseMinY = minY;
    this.config.baseMaxX = maxX; this.config.baseMaxY = maxY;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) this.grid.markBase(x, y);
    this.baseReady = true;
    this.baseHp = this.config.baseMaxHp;
    this.phase = MatchPhase.Prep;
    this.phaseTimer = this.config.prepDuration;
    this._rebuildSpawnCells();
    this._relocateHeroByBase();
    return true;
  }
  _relocateHeroByBase() {
    for (let i = 0; i < this.heroes.length; i++) {
      const hero = this.heroes[i];
      const preferred = this._seatWorldPosition(i);
      if (this._canHeroStand(preferred)) { hero.position = preferred; continue; }
      const center = this.baseWorldCenter;
      let placed = false;
      for (const off of [2.2, 1.6, 2.8, 3.2]) {
        const pos = vadd(preferred, vec3(0, 0, 0));
        const cand = vadd(center, vec3((i - 1) * 1.4, 0, off));
        if (this._canHeroStand(cand)) { hero.position = cand; placed = true; break; }
      }
      if (!placed) hero.position = preferred;
    }
  }
}

export const PLAY_STARTING_GOLD = 120;
export const PLAY_STARTING_MATERIALS = 8;
export const PLAY_BASE_SIZE = 4;
export const PLAY_EARLY_WAVE_BONUS_MAX = 12;

/** 把点到的格子换成 4×4 基地的左下/最小角，并夹在地图内侧。 */
export function originFromTappedCell(cx, cy, gridWidth, gridHeight, size = PLAY_BASE_SIZE) {
  const maxMin = gridWidth - 2 - (size - 1);
  const minX = Math.max(1, Math.min(maxMin, cx - 1));
  const minY = Math.max(1, Math.min(gridHeight - 2 - (size - 1), cy - 1));
  return { minX, minY };
}

/** 优先选地图中央附近一块可放的 4×4，找不到再向外螺旋搜索。 */
export function findDefaultBaseOrigin(sim, size = PLAY_BASE_SIZE) {
  const g = sim.grid;
  const cx = g.width >> 1;
  const cy = g.height >> 1;
  const first = originFromTappedCell(cx, cy, g.width, g.height, size);
  if (sim.canPlaceBase(first.minX, first.minY)) return { minX: first.minX, minY: first.minY, ok: true };
  const maxR = Math.max(g.width, g.height);
  for (let r = 1; r < maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const o = originFromTappedCell(cx + dx, cy + dy, g.width, g.height, size);
        if (sim.canPlaceBase(o.minX, o.minY)) return { minX: o.minX, minY: o.minY, ok: true };
      }
    }
  }
  return { minX: first.minX, minY: first.minY, ok: false, err: sim.lastError || "找不到可放的地基" };
}
export const AUTO_FIRE_CONE = 38 * Math.PI / 180;

/** 网页对局：全局出怪、开局资金更宽裕、射程稍长，方便持枪自动射击。 */
export function createPlayConfig() {
  const c = createDefaultConfig();
  c.globalSpawns = true;
  c.deferBase = true;
  c.startingGold = PLAY_STARTING_GOLD;
  c.startingMaterials = PLAY_STARTING_MATERIALS;
  c.spawnSafeRadius = 6;
  c.spawnTelegraph = 0.9;
  c.attackRange = 5;
  c.attackCooldown = 0.32;
  c.earlyWaveBonusMax = PLAY_EARLY_WAVE_BONUS_MAX;
  c.entranceX = [];
  c.entranceY = [];
  return c;
}

export function newMatch(barricadeCap = 0) {
  const cfg = createDefaultConfig();
  if (barricadeCap > 0) cfg.barricadeCap = barricadeCap;
  return new MatchSimulation(cfg, new Pathfinder(cfg.gridWidth * cfg.gridHeight));
}

export function newPlayMatch() {
  const cfg = createPlayConfig();
  return new MatchSimulation(cfg, new Pathfinder(cfg.gridWidth * cfg.gridHeight));
}

/** 沿瞄准方向的锥形内选择更正对的敌人，供自动射击使用。 */
export function findAimTarget(origin, yaw, enemies, range, coneHalf = AUTO_FIRE_CONE) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  let best = null;
  let bestScore = -999;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = vdist(e.position, origin);
    if (d > range || d <= 0.02) continue;
    const dir = vsub(e.position, origin);
    const dot = (dir.x * fx + dir.z * fz) / d;
    const ang = Math.acos(Math.min(1, Math.max(-1, dot)));
    if (ang > coneHalf) continue;
    const score = dot * 2 - d / Math.max(range, 0.01);
    if (score > bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return best;
}
