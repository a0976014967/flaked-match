import { createServer } from "node:http";
import { server as matchServer, rooms, tickRooms } from "../server/match_server.mjs";
import { PLAY_STARTING_GOLD } from "../src/sim.js";

let failed = 0;
function assert(cond, name) {
  if (cond) console.log("ok  " + name);
  else { console.log("FAIL " + name); failed++; }
}

function rpc(ws, pred, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), timeout);
    const onmsg = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (pred(msg)) { clearTimeout(t); ws.removeEventListener("message", onmsg); resolve(msg); }
    };
    ws.addEventListener("message", onmsg);
  });
}

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", () => reject(new Error("ws error")));
  });
}

const httpServer = matchServer;
await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
const { port } = httpServer.address();
const url = `ws://127.0.0.1:${port}`;

try {
  const a = await openWs(url);
  const b = await openWs(url);
  a.send(JSON.stringify({ type: "create", name: "甲" }));
  const joined = await rpc(a, (m) => m.type === "joined");
  assert(joined.youAreHost && joined.room.code, "host receives a room code after create");
  const code = joined.room.code;
  b.send(JSON.stringify({ type: "join", code, name: "乙" }));
  const jb = await rpc(b, (m) => m.type === "joined");
  assert(jb.playerId !== joined.playerId, "joiner gets a different player id");
  a.send(JSON.stringify({ type: "start" }));
  const startA = await rpc(a, (m) => m.type === "matchStart");
  const startB = await rpc(b, (m) => m.type === "matchStart");
  assert(startA.snapshot.heroes.length === 2, "authority snapshot has two pigeons");
  assert(startB.snapshot.heroes.length === 2, "both clients see the same roster");
  const goldA = startA.snapshot.heroes.find((h) => h.playerId === joined.playerId).gold;
  assert(goldA === PLAY_STARTING_GOLD, "starting gold is authoritative play funds");
  a.send(JSON.stringify({ type: "setGold", gold: 9999 }));
  const err = await rpc(a, (m) => m.type === "error");
  assert(err.message.includes("金币"), "cheat setGold is rejected by the server");
  b.send(JSON.stringify({
    type: "intent",
    intent: { placeBase: true, placeBaseMinX: 10, placeBaseMinY: 10 }
  }));
  const guestTryP = rpc(a, (m) => m.type === "snapshot", 3000);
  await new Promise((r) => setTimeout(r, 80));
  for (let i = 0; i < 6; i++) tickRooms();
  const guestTry = await guestTryP;
  assert(!guestTry.snapshot.baseReady, "joiner placeBase is ignored until the host confirms");
  a.send(JSON.stringify({
    type: "intent",
    intent: { placeBase: true, placeBaseMinX: 8, placeBaseMinY: 8 }
  }));
  const snapP = rpc(a, (m) => m.type === "snapshot" && m.snapshot && m.snapshot.baseReady, 3000);
  await new Promise((r) => setTimeout(r, 80));
  for (let i = 0; i < 6; i++) tickRooms();
  const snap = await snapP;
  assert(snap.snapshot.baseReady && snap.snapshot.baseHp === snap.snapshot.baseMaxHp, "authoritative base placement is shared");
  assert(snap.snapshot.baseMinX === 8 && snap.snapshot.baseMinY === 8, "shared base uses the host origin, not the joiner's");
  a.send(JSON.stringify({
    type: "intent",
    intent: { placeBase: true, placeBaseMinX: 12, placeBaseMinY: 12 }
  }));
  const movedP = rpc(a, (m) => m.type === "snapshot", 3000);
  await new Promise((r) => setTimeout(r, 80));
  for (let i = 0; i < 6; i++) tickRooms();
  const moved = await movedP;
  assert(moved.snapshot.baseMinX === 8 && moved.snapshot.baseMinY === 8, "confirmed base cannot be relocated by a later intent");
  const after = snap.snapshot.heroes.find((h) => h.playerId === joined.playerId).gold;
  assert(after === goldA, "rejected gold cheat did not change the wallet");
  a.close(); b.close();
} finally {
  httpServer.close();
}

if (failed) { console.log("FAILED: " + failed); process.exit(1); }
console.log("ALL WS TESTS PASSED");
