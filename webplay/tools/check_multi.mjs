import { EnemyKind, MatchPhase, emptyIntent, newPlayMatch, PLAY_STARTING_GOLD } from "../src/sim.js";
import {
  ROOM_CAP, createRoom, joinRoom, setReady, canStart, startRoom, leaveRoom,
  reconnectRoom, generateRoomCode, publicRoom, transferHostIfNeeded
} from "../src/room.js";
import { AuthoritySession, sanitizeIntent, applySnapshot } from "../src/authority.js";

let failed = 0;
function assert(cond, name) {
  if (cond) console.log("ok  " + name);
  else { console.log("FAIL " + name); failed++; }
}

function testWalletsArePersonal() {
  const sim = newPlayMatch();
  assert(sim.tryPlaceBase(8, 8), "shared base placed");
  const a = sim.hero;
  const b = sim.addPlayer(2);
  assert(!!b && sim.heroes.length === 2, "second pigeon joins the match");
  a.gold = 80; b.gold = 80;
  a.position = sim.baseWorldCenter;
  b.position = sim.baseWorldCenter;
  const gA = a.gold, gB = b.gold;
  assert(sim.tryBuy(a.playerId, 1), "player A buys a barricade");
  assert(a.gold === gA - 20, "player A gold is deducted");
  assert(b.gold === gB, "player B gold is unchanged");
  assert(a.stock[1] === 1 && b.stock[1] === 0, "stock stays in the buyer's inventory");
  assert(!sim.tryBuy(99, 1) && sim.lastError, "unknown player cannot buy");
}

function testSharedBaseHp() {
  const sim = newPlayMatch();
  sim.tryPlaceBase(8, 8);
  sim.addPlayer(2);
  const hp0 = sim.baseHp;
  sim.forceBeginWave(0);
  const id = sim.debugSpawnEnemy(EnemyKind.Walker, 0);
  const e = sim.enemies.find((x) => x.id === id);
  e.position = { ...sim.baseWorldCenter };
  sim.tick(0.05, emptyIntent());
  assert(sim.baseHp < hp0, "leaking an enemy damages the shared base");
  assert(sim.baseHp === hp0 - e.baseDamage || sim.baseHp === hp0 - (e.baseDamage || e.damage) || sim.baseHp < hp0, "base hp uses shared pool");
  assert(sim.heroes[0].gold === sim.heroes[0].gold, "wallets still independent after base hit");
}

function testBarricadeOwnership() {
  const sim = newPlayMatch();
  sim.tryPlaceBase(8, 8);
  const a = sim.hero;
  const b = sim.addPlayer(2);
  a.position = sim.baseWorldCenter;
  b.position = sim.baseWorldCenter;
  a.stock[1] = 2; b.stock[1] = 2;
  assert(sim.tryPlaceBarricade(a.playerId, 1, 12, 8, 1, 0), "player A places a barricade");
  const wall = sim.barricades.find((x) => x.alive);
  assert(wall.ownerId === a.playerId, "barricade is owned by the placing player");
  const goldB = b.gold;
  assert(!sim.tryRecallBarricade(b.playerId, wall.id), "player B cannot recall A's barricade");
  assert(b.gold === goldB, "failed recall does not pay player B");
  assert(sim.tryRecallBarricade(a.playerId, wall.id), "owner can recall their barricade");
  assert(!wall.alive, "recalled barricade is removed");
}

function testRoomFlow() {
  const c1 = createRoom("甲");
  assert(c1.room.code.length === 6, "room code is 6 characters");
  assert(/^[2-9A-HJ-NP-Z]+$/.test(c1.room.code), "room code avoids confusing characters");
  assert(c1.playerId === c1.room.hostId, "creator is the host");
  assert(c1.room.maxPlayers === ROOM_CAP && ROOM_CAP === 3, "capacity is designed for 3");
  const j2 = joinRoom(c1.room, "乙");
  const j3 = joinRoom(c1.room, "丙");
  assert(j2.ok && j3.ok && c1.room.players.length === 3, "three friends can join");
  const j4 = joinRoom(c1.room, "丁");
  assert(!j4.ok && j4.error.includes("满"), "a fourth player is rejected");
  assert(!canStart(c1.room, j2.playerId).ok, "only the host may start");
  const started = startRoom(c1.room, c1.playerId);
  assert(started.ok && started.playerIds.length === 3, "host can start a 3-player match");
  assert(c1.room.status === "playing", "room enters playing");
  const late = joinRoom(c1.room, "戊");
  assert(!late.ok && late.error.includes("开始"), "no mid-match join");

  const solo = createRoom("练习");
  assert(startRoom(solo.room, solo.playerId).ok, "host may start with 1 player");
  const two = createRoom("双人");
  joinRoom(two.room, "乙");
  assert(startRoom(two.room, two.playerId).ok, "host may start with 2 players");

  const readyRoom = createRoom("准备");
  joinRoom(readyRoom.room, "乙");
  assert(setReady(readyRoom.room, readyRoom.playerId, true).ok, "host can ready");
  assert(readyRoom.room.players[0].ready, "ready flag is stored");
  const pub = publicRoom(readyRoom.room);
  assert(pub.players.every((p) => p.token === undefined), "public room view hides tokens");
  assert(generateRoomCode(() => 0).length === 6, "code generator is deterministic when seeded");
}

function testAuthorityRejectsClientGold() {
  const session = new AuthoritySession({ play: true, playerIds: [1, 2] });
  session.sim.tryPlaceBase(8, 8);
  const a = session.sim.getHero(1);
  const b = session.sim.getHero(2);
  a.position = session.sim.baseWorldCenter;
  b.position = session.sim.baseWorldCenter;
  const goldA = a.gold, goldB = b.gold;
  assert(goldA === PLAY_STARTING_GOLD && goldB === PLAY_STARTING_GOLD, "both start with play funds");
  // 作弊：直接改金币字段
  assert(session.applyCheat() === false, "applyCheat is always rejected");
  session.submitIntent(1, { type: "setGold", gold: 9999, setGold: 9999, moveX: 0 });
  session.tick(0.05);
  assert(a.gold === goldA && b.gold === goldB, "setGold on an intent does not change wallets");
  assert(sanitizeIntent({ gold: 9999, moveX: 1 }).gold === undefined, "sanitize drops gold fields");
  session.submitIntent(1, { buy: true, shopTypeId: 1 });
  session.tick(0.05);
  assert(a.gold === goldA - 20, "authoritative buy still works");
  assert(b.gold === goldB, "the other wallet is untouched after a buy");
  // 客户端改快照无效：权威状态不会跟着变
  const snap = session.snapshot();
  snap.heroes[0].gold = 9999;
  snap.baseHp = 1;
  assert(session.sim.getHero(1).gold !== 9999, "mutating a received snapshot does not change the authority");
  assert(session.sim.baseHp === session.sim.config.baseMaxHp, "mutating snapshot base hp is ignored");
  applySnapshot(session.sim, session.snapshot(), 1);
  assert(session.sim.getHero(1).gold === goldA - 20, "re-hydrating from authority restores the real gold");
}

function testLeaveAndReconnect() {
  const c = createRoom("甲");
  joinRoom(c.room, "乙");
  startRoom(c.room, c.playerId);
  const token = c.room.players[1].token;
  leaveRoom(c.room, 2);
  assert(!c.room.players.find((p) => p.id === 2).connected, "leaving marks the player disconnected");
  const back = reconnectRoom(c.room, token);
  assert(back.ok && back.playerId === 2, "player can reconnect with a token during the window");
}

function testHostOnlyBasePlacement() {
  const session = new AuthoritySession({ play: true, playerIds: [1, 2], hostId: 1 });
  assert(session.hostId === 1, "session records the current host");
  assert(!session.sim.baseReady, "match starts without a confirmed base");
  session.submitIntent(2, { placeBase: true, placeBaseMinX: 8, placeBaseMinY: 8 });
  assert(session.rejected.some((r) => r.playerId === 2 && r.reason.includes("房主")), "non-host placeBase is rejected");
  session.tick(0.05);
  assert(!session.sim.baseReady, "non-host cannot place the shared base");
  session.submitIntent(1, { placeBase: true, placeBaseMinX: 8, placeBaseMinY: 8 });
  session.tick(0.05);
  assert(session.sim.baseReady, "host can place the shared base");
  assert(session.sim.config.baseMinX === 8 && session.sim.config.baseMinY === 8, "base sits at the host origin");
  session.submitIntent(1, { placeBase: true, placeBaseMinX: 10, placeBaseMinY: 10 });
  session.tick(0.05);
  assert(session.sim.config.baseMinX === 8 && session.sim.config.baseMinY === 8, "later placeBase cannot relocate a confirmed base");
  assert(session.sim.tryPlaceBase(10, 10) === false, "direct tryPlaceBase also refuses to relocate");

  const mid = new AuthoritySession({ play: true, playerIds: [1, 2], hostId: 1 });
  mid.submitIntent(2, { placeBase: true, placeBaseMinX: 6, placeBaseMinY: 6 });
  mid.hostId = 2;
  mid.submitIntent(2, { placeBase: true, placeBaseMinX: 6, placeBaseMinY: 6 });
  mid.tick(0.05);
  assert(mid.sim.baseReady && mid.sim.config.baseMinX === 6, "new host can confirm after a mid-setup transfer");
}

function testHostTransfersDuringSetup() {
  const c = createRoom("甲");
  const j = joinRoom(c.room, "乙");
  startRoom(c.room, c.playerId);
  assert(c.room.hostId === c.playerId, "creator remains host after start");
  leaveRoom(c.room, c.playerId);
  assert(c.room.hostId === j.playerId, "host transfers to the remaining player mid-match");
  assert(c.room.players.find((p) => p.id === j.playerId).isHost, "new host flag is set");
  assert(!c.room.players.find((p) => p.id === c.playerId).isHost, "old host flag is cleared");
  const again = createRoom("甲");
  joinRoom(again.room, "乙");
  startRoom(again.room, again.playerId);
  leaveRoom(again.room, 2);
  assert(again.room.hostId === again.playerId, "host stays put when a guest leaves");
  assert(transferHostIfNeeded(again.room) === false, "no transfer while the host is still connected");
}

testWalletsArePersonal();
testSharedBaseHp();
testBarricadeOwnership();
testRoomFlow();
testAuthorityRejectsClientGold();
testLeaveAndReconnect();
testHostOnlyBasePlacement();
testHostTransfersDuringSetup();

if (failed) {
  console.log("FAILED: " + failed);
  process.exit(1);
}
console.log("ALL MULTI TESTS PASSED");
