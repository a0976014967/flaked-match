/** 权威对局循环：只接受意图，钱包/伤害/放置都在服务端结算。单机同样走这里。 */
import { emptyIntent, newPlayMatch, newMatch, MatchPhase } from "./sim.js";

const ALLOWED_INTENT_KEYS = new Set([
  "moveX", "moveZ", "yaw", "attack", "skill",
  "place", "placeTypeId", "placeCellX", "placeCellY", "placeAxisX", "placeAxisY",
  "buy", "craft", "shopTypeId",
  "startWaveEarly", "recall", "recallBarricadeId",
  "repair", "repairBarricadeId",
  "placeBase", "placeBaseMinX", "placeBaseMinY",
  "playerId"
]);

export function sanitizeIntent(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const intent = emptyIntent();
  for (const key of ALLOWED_INTENT_KEYS) {
    if (src[key] !== undefined) intent[key] = src[key];
  }
  intent.moveX = Number(intent.moveX) || 0;
  intent.moveZ = Number(intent.moveZ) || 0;
  intent.yaw = Number(intent.yaw) || 0;
  return intent;
}

function copyVec(v) {
  if (!v) return { x: 0, y: 0, z: 0 };
  return { x: v.x, y: v.y, z: v.z };
}

export function serializeMatch(sim) {
  return {
    phase: sim.phase,
    waveIndex: sim.waveIndex,
    baseHp: sim.baseHp,
    baseMaxHp: sim.config.baseMaxHp,
    baseMinX: sim.config.baseMinX,
    baseMinY: sim.config.baseMinY,
    baseMaxX: sim.config.baseMaxX,
    baseMaxY: sim.config.baseMaxY,
    baseReady: sim.baseReady,
    phaseTimer: sim.phaseTimer,
    lastError: sim.lastError,
    lastEarlyBonus: sim.lastEarlyBonus,
    placedBarricadeCount: sim.placedBarricadeCount,
    barricadeCap: sim.config.barricadeCap,
    startingGold: sim.config.startingGold,
    startingMaterials: sim.config.startingMaterials,
    earlyWaveBonusMax: sim.config.earlyWaveBonusMax || 0,
    shopRange: sim.config.shopRange,
    attackRange: sim.config.attackRange,
    skillRange: sim.config.skillRange,
    cellSize: sim.config.cellSize,
    heroes: sim.heroes.map((h) => ({
      playerId: h.playerId,
      position: copyVec(h.position),
      yaw: h.yaw,
      hp: h.hp,
      maxHp: h.maxHp,
      gold: h.gold,
      materials: h.materials,
      stock: h.stock.slice(),
      attackCd: h.attackCd,
      skillCd: h.skillCd,
      respawnTimer: h.respawnTimer,
      placePenaltyTimer: h.placePenaltyTimer,
      alive: h.alive
    })),
    barricades: sim.barricades.filter((b) => b.alive).map((b) => ({
      id: b.id, typeId: b.typeId, ownerId: b.ownerId,
      cellX: b.cellX, cellY: b.cellY, length: b.length,
      axisX: b.axisX, axisY: b.axisY, hp: b.hp, maxHp: b.maxHp, alive: true
    })),
    enemies: sim.enemies.filter((e) => e.alive).map((e) => ({
      id: e.id, kind: e.kind, position: copyVec(e.position),
      hp: e.hp, maxHp: e.maxHp, alive: true,
      ignoreBarricades: e.ignoreBarricades, smashBarricades: e.smashBarricades
    })),
    drops: sim.drops.filter((d) => d.alive).map((d) => ({
      id: d.id, position: copyVec(d.position), gold: d.gold, materials: d.materials, alive: true
    })),
    telegraphs: (sim.telegraphs || []).map((t) => ({ ...t })),
    flavor: { isVisible: sim.flavor.isVisible, text: sim.flavor.text, visibleRemaining: sim.flavor.visibleRemaining },
    stats: { ...sim.stats },
    combatEvents: (sim.combatEvents || []).map((e) => ({ ...e }))
  };
}

export class AuthoritySession {
  constructor({ play = true, playerIds = [1], hostId } = {}) {
    this.sim = play ? newPlayMatch() : newMatch();
    const ids = playerIds.length ? playerIds : [this.sim.config.localPlayerId];
    // 保证第一位与 localPlayerId 对齐，其余 addPlayer
    if (ids[0] !== this.sim.hero.playerId) {
      this.sim.hero.playerId = ids[0];
      this.sim.config.localPlayerId = ids[0];
    }
    for (const id of ids) {
      if (!this.sim.getHero(id)) this.sim.addPlayer(id);
    }
    this.hostId = hostId != null ? Number(hostId) : ids[0];
    this._intents = Object.create(null);
    this.rejected = [];
  }

  submitIntent(playerId, raw) {
    if (!this.sim.getHero(playerId)) {
      this.rejected.push({ playerId, reason: "不是本局玩家" });
      return false;
    }
    if (raw && (raw.gold !== undefined || raw.setGold !== undefined || raw.baseHp !== undefined || raw.hp !== undefined || raw.type === "setGold")) {
      this.rejected.push({ playerId, reason: "客户端不能改金币或生命" });
      // 仍然接受其中合法的意图字段，忽略作弊字段
    }
    const intent = sanitizeIntent(raw);
    intent.playerId = playerId;
    if (intent.placeBase && playerId !== this.hostId) {
      this.rejected.push({ playerId, reason: "只有房主可以确认地基" });
      intent.placeBase = false;
    }
    this._intents[playerId] = intent;
    return true;
  }

  applyCheat() {
    // 公开接口：任何直接改钱包的请求都被拒绝
    return false;
  }

  tick(dt) {
    this.rejected.length = 0;
    for (const [pid, it] of Object.entries(this._intents)) {
      const id = Number(pid);
      if (it && it.placeBase && id !== this.hostId) {
        this.rejected.push({ playerId: id, reason: "只有房主可以确认地基" });
        it.placeBase = false;
      }
    }
    this.sim.tick(dt, { intents: this._intents });
    return this.snapshot();
  }

  snapshot() {
    return serializeMatch(this.sim);
  }
}

export function endedPhase(phase) {
  return phase === MatchPhase.Victory || phase === MatchPhase.Defeat;
}

export function applySnapshot(sim, snap, localPlayerId) {
  if (!sim || !snap) return sim;
  sim.phase = snap.phase;
  sim.waveIndex = snap.waveIndex;
  sim.baseHp = snap.baseHp;
  sim.baseReady = !!snap.baseReady;
  sim.phaseTimer = snap.phaseTimer;
  sim.lastError = snap.lastError || "";
  sim.lastEarlyBonus = snap.lastEarlyBonus || 0;
  sim.placedBarricadeCount = snap.placedBarricadeCount || 0;
  sim.stats = { ...(snap.stats || sim.stats) };
  if (snap.baseReady) {
    sim.config.baseMinX = snap.baseMinX;
    sim.config.baseMinY = snap.baseMinY;
    sim.config.baseMaxX = snap.baseMaxX;
    sim.config.baseMaxY = snap.baseMaxY;
  }
  const id = localPlayerId || sim.config.localPlayerId;
  sim.config.localPlayerId = id;
  sim.heroes = (snap.heroes || []).map((h) => ({
    ...h,
    position: { x: h.position.x, y: h.position.y || 0, z: h.position.z },
    stock: (h.stock || []).slice()
  }));
  sim.hero = sim.heroes.find((h) => h.playerId === id) || sim.heroes[0] || sim.hero;
  sim._enemies = (snap.enemies || []).map((e) => ({
    ...e,
    position: { x: e.position.x, y: e.position.y || 0, z: e.position.z },
    path: e.path || [],
    pathIndex: 0,
    attackTimer: 0
  }));
  sim._drops = (snap.drops || []).map((d) => ({
    ...d,
    position: { x: d.position.x, y: d.position.y || 0, z: d.position.z }
  }));
  sim._telegraphs = (snap.telegraphs || []).slice();
  sim._barricades = (snap.barricades || []).map((b) => ({ ...b }));
  if (snap.flavor) {
    sim.flavor.isVisible = !!snap.flavor.isVisible;
    sim.flavor.text = snap.flavor.text || "鸽了";
    sim.flavor.visibleRemaining = snap.flavor.visibleRemaining || 0;
  }
  sim.combatEvents = (snap.combatEvents || []).slice();
  if (typeof sim.grid.clearBarricade === "function") {
    const g = sim.grid;
    for (let y = 0; y < g.height; y++) {
      for (let x = 0; x < g.width; x++) {
        if (g.getBarricadeId(x, y) > 0) g.clearBarricade(x, y);
      }
    }
    if (snap.baseReady && typeof g.markBase === "function") {
      for (let y = snap.baseMinY; y <= snap.baseMaxY; y++) {
        for (let x = snap.baseMinX; x <= snap.baseMaxX; x++) g.markBase(x, y);
      }
    }
    for (const b of sim._barricades) {
      if (!b.alive) continue;
      for (let i = 0; i < b.length; i++) {
        const x = b.cellX + b.axisX * i;
        const y = b.cellY + b.axisY * i;
        g.tryPlaceBarricade(x, y, b.id);
      }
    }
  }
  if (typeof sim._invalidatePathPreview === "function") sim._invalidatePathPreview();
  if (sim.baseReady && typeof sim._rebuildSpawnCells === "function" && !sim.spawnCells.length) sim._rebuildSpawnCells();
  return sim;
}
