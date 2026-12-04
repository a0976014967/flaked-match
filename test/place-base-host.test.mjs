import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage, rooms, tickRoom } from "../server/match_server.mjs";
import { canStart, createRoom, joinRoom, leaveRoom, publicRoom, startRoom } from "../src/room.js";
import { CellBlockKind, emptyIntent, newPlayMatch } from "../src/sim.js";

function fakeSocket() {
  const messages = [];
  return {
    destroyed: false,
    messages,
    write(buf) {
      const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
      const len = b[1] & 0x7f;
      let off = 2;
      let n = len;
      if (len === 126) {
        n = b.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        n = Number(b.readUInt32BE(6));
        off = 10;
      }
      messages.push(JSON.parse(b.subarray(off, off + n).toString("utf8")));
    },
    end() {},
    on() {}
  };
}

function send(sock, obj) {
  handleMessage(sock, null, JSON.stringify(obj));
}

function place(minX, minY, extra = {}) {
  return { placeBase: true, placeBaseMinX: minX, placeBaseMinY: minY, ...extra };
}

function baseOf(snap) {
  return {
    ready: snap.baseReady,
    minX: snap.baseMinX,
    minY: snap.baseMinY,
    maxX: snap.baseMaxX,
    maxY: snap.baseMaxY
  };
}

function positionsOf(snap) {
  return snap.heroes.map((h) => ({ playerId: h.playerId, x: h.position.x, y: h.position.y, z: h.position.z }));
}

function walletsOf(snap) {
  return snap.heroes.map((h) => ({ playerId: h.playerId, gold: h.gold, materials: h.materials }));
}

function openRoom() {
  const host = fakeSocket();
  send(host, { type: "create", name: "房主" });
  const code = host._roomCode;
  const guest = fakeSocket();
  send(guest, { type: "join", code, name: "队友" });
  return { host, guest, code, rec: rooms.get(code) };
}

function startMatch() {
  const ctx = openRoom();
  send(ctx.host, { type: "start" });
  return ctx;
}

test("start stays host-only, including after the lobby host leaves", () => {
  const { host, guest, rec } = openRoom();
  guest.messages.length = 0;
  send(guest, { type: "start" });
  assert.equal(rec.room.status, "lobby");
  assert.equal(guest.messages.at(-1).type, "error");
  assert.match(guest.messages.at(-1).message, /房主/);

  send(host, { type: "leave" });
  assert.equal(rec.room.hostId, guest._playerId);
  assert.equal(rec.room.players.length, 1);
  assert.equal(rec.room.players[0].isHost, true);
  send(host, { type: "start" });
  assert.equal(rec.room.status, "lobby");
  send(guest, { type: "start" });
  assert.equal(rec.room.status, "playing");
  assert.equal(rec.session.hostId, guest._playerId);

  send(guest, { type: "intent", intent: place(2, 3) });
  const snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), { ready: true, minX: 2, minY: 3, maxX: 5, maxY: 6 });
});

test("only the host can confirm the shared base, and a later place cannot move it", () => {
  const { host, guest, rec } = startMatch();
  const before = rec.session.snapshot();
  assert.equal(before.baseReady, false);

  guest.messages.length = 0;
  send(guest, {
    type: "intent",
    intent: place(8, 9, { playerId: host._playerId, hostId: host._playerId })
  });
  let snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), baseOf(before));
  assert.deepEqual(positionsOf(snap), positionsOf(before));
  assert.deepEqual(walletsOf(snap), walletsOf(before));
  assert.equal(snap.placedBarricadeCount, before.placedBarricadeCount);
  assert.equal(guest.messages.some((m) => m.type === "error"), false);

  // Guest intent is stored first. Applying every placeBase and keeping the last one would land on 8,9.
  send(host, { type: "intent", intent: place(2, 3) });
  snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), { ready: true, minX: 2, minY: 3, maxX: 5, maxY: 6 });
  assert.deepEqual(walletsOf(snap), walletsOf(before));

  rec.session.sim.baseHp = 40;
  const seated = positionsOf(snap);
  const timer = snap.phaseTimer;
  send(host, { type: "intent", intent: place(8, 9) });
  send(guest, { type: "intent", intent: place(6, 7, { playerId: host._playerId }) });
  snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), { ready: true, minX: 2, minY: 3, maxX: 5, maxY: 6 });
  assert.equal(snap.baseHp, 40);
  assert.ok(snap.phaseTimer < timer);
  assert.deepEqual(positionsOf(snap), seated);
});

test("after the host leaves, the new host can place until the base is confirmed", () => {
  const { host, guest, code, rec } = startMatch();
  const before = rec.session.snapshot();

  send(guest, { type: "intent", intent: place(6, 7, { playerId: 1, hostId: 1 }) });
  let snap = tickRoom(rec);
  assert.equal(snap.baseReady, false);
  // Drop the sticky non-host place so the next tick only has the departing host's request.
  send(guest, { type: "intent", intent: {} });

  send(host, { type: "intent", intent: place(2, 3) });
  send(host, { type: "leave" });
  assert.equal(rec.room.status, "playing");
  assert.equal(rec.room.hostId, guest._playerId);
  assert.equal(rec.session.hostId, guest._playerId);
  assert.equal(rec.room.players.find((p) => p.id === host._playerId).connected, false);
  assert.equal(rec.room.players.find((p) => p.id === host._playerId).isHost, false);
  assert.equal(rec.room.players.find((p) => p.id === guest._playerId).isHost, true);
  assert.equal(publicRoom(rec.room).hostId, guest._playerId);

  snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), baseOf(before));

  const token = rec.room.players.find((p) => p.id === host._playerId).token;
  const returned = fakeSocket();
  send(returned, { type: "reconnect", code, token });
  const rejoined = returned.messages.find((m) => m.type === "rejoined");
  assert.equal(rejoined.youAreHost, false);
  assert.equal(rec.room.hostId, guest._playerId);

  // Lowest player id goes first in the intent map. A first-success-wins loop would keep 2,3.
  send(returned, { type: "intent", intent: place(2, 3, { playerId: guest._playerId, hostId: guest._playerId }) });
  send(guest, { type: "intent", intent: place(8, 9) });
  snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), { ready: true, minX: 8, minY: 9, maxX: 11, maxY: 12 });

  rec.session.sim.baseHp = 25;
  send(guest, { type: "intent", intent: place(2, 3) });
  send(returned, { type: "intent", intent: place(4, 5) });
  snap = tickRoom(rec);
  assert.deepEqual(baseOf(snap), { ready: true, minX: 8, minY: 9, maxX: 11, maxY: 12 });
  assert.equal(snap.baseHp, 25);
});

test("host leave skips disconnected teammates, and a tampered session host id is ignored", () => {
  const host = fakeSocket();
  send(host, { type: "create", name: "房主" });
  const code = host._roomCode;
  const middle = fakeSocket();
  send(middle, { type: "join", code, name: "中途" });
  const last = fakeSocket();
  send(last, { type: "join", code, name: "末位" });
  const rec = rooms.get(code);
  send(middle, { type: "start" });
  assert.equal(rec.room.status, "lobby");
  send(host, { type: "start" });
  assert.equal(rec.session.hostId, host._playerId);

  send(middle, { type: "leave" });
  assert.equal(rec.room.hostId, host._playerId);
  // Queued before the leave, then applied only after host has already moved on.
  send(host, { type: "intent", intent: place(2, 3) });
  send(host, { type: "leave" });
  assert.equal(rec.room.hostId, last._playerId);
  assert.equal(rec.room.players.find((p) => p.id === middle._playerId).isHost, false);
  assert.equal(rec.room.players.find((p) => p.id === last._playerId).isHost, true);
  let snap = tickRoom(rec);
  assert.equal(snap.baseReady, false);
  assert.equal(snap.baseMinX, 10);

  rec.session.hostId = host._playerId;
  send(host, { type: "intent", intent: place(2, 3, { playerId: last._playerId }) });
  send(middle, { type: "intent", intent: place(6, 7) });
  send(last, { type: "intent", intent: place(4, 5) });
  snap = tickRoom(rec);
  assert.equal(rec.session.hostId, last._playerId);
  assert.deepEqual(baseOf(snap), { ready: true, minX: 4, minY: 5, maxX: 7, maxY: 8 });

  send(last, { type: "intent", intent: place(2, 3) });
  snap = tickRoom(rec);
  assert.equal(snap.baseMinX, 4);
  assert.equal(snap.baseMinY, 5);
  assert.equal(snap.baseReady, true);
});

test("leaveRoom hands host to the next connected player without dropping a live match", () => {
  const created = createRoom("房主");
  const room = created.room;
  const second = joinRoom(room, "二号");
  const third = joinRoom(room, "三号");
  assert.equal(canStart(room, second.playerId).ok, false);
  assert.equal(canStart(room, created.playerId).ok, true);

  leaveRoom(room, created.playerId);
  assert.equal(room.hostId, second.playerId);
  assert.equal(room.players.some((p) => p.id === created.playerId), false);
  assert.equal(room.players.find((p) => p.id === second.playerId).isHost, true);
  assert.equal(canStart(room, created.playerId).ok, false);
  assert.equal(canStart(room, second.playerId).ok, true);

  const live = createRoom("房主");
  const b = joinRoom(live.room, "二号");
  const c = joinRoom(live.room, "三号");
  assert.equal(startRoom(live.room, live.playerId).ok, true);
  leaveRoom(live.room, b.playerId);
  assert.equal(live.room.hostId, live.playerId);
  assert.equal(live.room.players.find((p) => p.id === b.playerId).connected, false);
  leaveRoom(live.room, live.playerId);
  assert.equal(live.room.status, "playing");
  assert.equal(live.room.players.length, 3);
  assert.equal(live.room.hostId, c.playerId);
  assert.equal(live.room.players.find((p) => p.id === live.playerId).isHost, false);
  assert.equal(live.room.players.find((p) => p.id === b.playerId).isHost, false);
  assert.equal(live.room.players.find((p) => p.id === c.playerId).isHost, true);
  assert.equal(publicRoom(live.room).hostId, c.playerId);
});

test("tryPlaceBase keeps the first successful confirm and ignores every other player", () => {
  const hostIsHigherId = newPlayMatch();
  hostIsHigherId.addPlayer(2);
  hostIsHigherId.hostPlayerId = 2;
  const lowerIdFirst = Object.create(null);
  lowerIdFirst[1] = { ...emptyIntent(), placeBase: true, placeBaseMinX: 8, placeBaseMinY: 9, playerId: 1 };
  lowerIdFirst[2] = { ...emptyIntent(), placeBase: true, placeBaseMinX: 2, placeBaseMinY: 3, playerId: 2 };
  hostIsHigherId.tick(0.05, { intents: lowerIdFirst });
  assert.equal(hostIsHigherId.baseReady, true);
  assert.equal(hostIsHigherId.config.baseMinX, 2);
  assert.equal(hostIsHigherId.config.baseMinY, 3);
  assert.equal(hostIsHigherId.grid.getBlock(2, 3), CellBlockKind.Base);
  assert.equal(hostIsHigherId.grid.getBlock(8, 9), CellBlockKind.None);

  hostIsHigherId.baseHp = 40;
  hostIsHigherId.phaseTimer = 3;
  const positions = hostIsHigherId.heroes.map((h) => ({ ...h.position }));
  assert.equal(hostIsHigherId.tryPlaceBase(8, 9), false);
  assert.equal(hostIsHigherId.tryPlaceBase(2, 3), false);
  assert.equal(hostIsHigherId.baseHp, 40);
  assert.equal(hostIsHigherId.phaseTimer, 3);
  assert.equal(hostIsHigherId.config.baseMinX, 2);
  assert.equal(hostIsHigherId.config.baseMinY, 3);
  assert.equal(hostIsHigherId.config.baseMaxX, 5);
  assert.equal(hostIsHigherId.config.baseMaxY, 6);
  assert.deepEqual(hostIsHigherId.heroes.map((h) => ({ ...h.position })), positions);
  assert.equal(hostIsHigherId.grid.getBlock(8, 9), CellBlockKind.None);

  const hostIsLowerId = newPlayMatch();
  hostIsLowerId.addPlayer(2);
  hostIsLowerId.hostPlayerId = 1;
  const higherIdLast = Object.create(null);
  higherIdLast[1] = { ...emptyIntent(), placeBase: true, placeBaseMinX: 2, placeBaseMinY: 3, playerId: 1 };
  higherIdLast[2] = { ...emptyIntent(), placeBase: true, placeBaseMinX: 8, placeBaseMinY: 9, playerId: 2 };
  hostIsLowerId.tick(0.05, { intents: higherIdLast });
  assert.equal(hostIsLowerId.baseReady, true);
  assert.equal(hostIsLowerId.config.baseMinX, 2);
  assert.equal(hostIsLowerId.config.baseMinY, 3);
  assert.equal(hostIsLowerId.grid.getBlock(8, 9), CellBlockKind.None);

  const ignored = newPlayMatch();
  ignored.addPlayer(2);
  ignored.hostPlayerId = 1;
  ignored.tick(0.05, {
    intents: {
      2: { ...emptyIntent(), placeBase: true, placeBaseMinX: 8, placeBaseMinY: 9, playerId: 1 }
    }
  });
  assert.equal(ignored.baseReady, false);
  assert.equal(ignored.config.baseMinX, 10);
  assert.equal(ignored.config.baseMinY, 1);
  assert.equal(ignored.tryPlaceBase(4, 5), true);
  assert.equal(ignored.tryPlaceBase(8, 9), false);
  assert.equal(ignored.config.baseMinX, 4);
  assert.equal(ignored.config.baseMinY, 5);
});
