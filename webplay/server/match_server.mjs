#!/usr/bin/env node
/** 独立对局服：WebSocket + 权威模拟。玩家浏览器不当主机。 */
import http from "node:http";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  createRoom, joinRoom, setReady, startRoom, leaveRoom, reconnectRoom,
  publicRoom, expireDisconnects, transferHostIfNeeded, ROOM_CAP
} from "../src/room.js";
import { AuthoritySession, endedPhase } from "../src/authority.js";

const PORT = Number(process.env.PORT || process.env.MATCH_PORT || 8788);
const HOST = process.env.HOST || "0.0.0.0";
const TICK_MS = 50;

const rooms = new Map(); // code -> { room, session, clients: Map(playerId -> socket) }

function json(socket, msg) {
  sendText(socket, JSON.stringify(msg));
}

function broadcast(code, msg) {
  const rec = rooms.get(code);
  if (!rec) return;
  const raw = JSON.stringify(msg);
  for (const sock of rec.clients.values()) sendText(sock, raw);
}

function findRoom(code) {
  if (!code) return null;
  return rooms.get(String(code).trim().toUpperCase()) || null;
}

function handleMessage(sock, recRef, data) {
  let msg;
  try { msg = JSON.parse(data); } catch { json(sock, { type: "error", message: "无法解析消息" }); return; }
  const typ = msg && msg.type;
  if (typ === "create") {
    const { room, playerId, token } = createRoom(msg.name);
    const rec = { room, session: null, clients: new Map() };
    rooms.set(room.code, rec);
    rec.clients.set(playerId, sock);
    sock._roomCode = room.code;
    sock._playerId = playerId;
    json(sock, { type: "joined", playerId, token, youAreHost: true, room: publicRoom(room) });
    return;
  }
  if (typ === "join") {
    const rec = findRoom(msg.code);
    if (!rec) { json(sock, { type: "error", message: "找不到这个房间号" }); return; }
    const res = joinRoom(rec.room, msg.name);
    if (!res.ok) { json(sock, { type: "error", message: res.error }); return; }
    rec.clients.set(res.playerId, sock);
    sock._roomCode = rec.room.code;
    sock._playerId = res.playerId;
    json(sock, { type: "joined", playerId: res.playerId, token: res.token, youAreHost: false, room: publicRoom(rec.room) });
    broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
    return;
  }
  if (typ === "reconnect") {
    const rec = findRoom(msg.code);
    const res = rec ? reconnectRoom(rec.room, msg.token) : { ok: false, error: "找不到这个房间号" };
    if (!res.ok) { json(sock, { type: "error", message: res.error }); return; }
    rec.clients.set(res.playerId, sock);
    sock._roomCode = rec.room.code;
    sock._playerId = res.playerId;
    json(sock, { type: "rejoined", playerId: res.playerId, token: res.token, youAreHost: rec.room.hostId === res.playerId, room: publicRoom(rec.room) });
    if (rec.session) json(sock, { type: "snapshot", snapshot: rec.session.snapshot() });
    broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
    return;
  }
  const rec = sock._roomCode ? rooms.get(sock._roomCode) : null;
  if (!rec) { json(sock, { type: "error", message: "请先创建或加入房间" }); return; }
  const playerId = sock._playerId;
  if (typ === "ready") {
    const res = setReady(rec.room, playerId, msg.ready);
    if (!res.ok) { json(sock, { type: "error", message: res.error }); return; }
    broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
    return;
  }
  if (typ === "start") {
    const res = startRoom(rec.room, playerId);
    if (!res.ok) { json(sock, { type: "error", message: res.error }); return; }
    rec.session = new AuthoritySession({ play: true, playerIds: res.playerIds, hostId: rec.room.hostId });
    broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
    broadcast(rec.room.code, { type: "matchStart", snapshot: rec.session.snapshot() });
    return;
  }
  if (typ === "intent") {
    if (!rec.session) return;
    rec.session.submitIntent(playerId, msg.intent);
    return;
  }
  if (typ === "setGold" || typ === "cheat") {
    json(sock, { type: "error", message: "客户端不能改金币或生命" });
    return;
  }
  if (typ === "leave") {
    leaveRoom(rec.room, playerId);
    rec.clients.delete(playerId);
    if (rec.session) rec.session.hostId = rec.room.hostId;
    broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
    return;
  }
}

function tickRooms() {
  const now = Date.now();
  const dt = TICK_MS / 1000;
  for (const rec of rooms.values()) {
    const prevHost = rec.room.hostId;
    expireDisconnects(rec.room, now);
    if (transferHostIfNeeded(rec.room) || rec.room.hostId !== prevHost) {
      if (rec.session) rec.session.hostId = rec.room.hostId;
      broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
    }
    if (!rec.session || rec.room.status !== "playing") continue;
    const snap = rec.session.tick(dt);
    broadcast(rec.room.code, { type: "snapshot", snapshot: snap });
    if (endedPhase(snap.phase)) rec.room.status = "ended";
  }
}

/* --- 极简 WebSocket（RFC6455 文本帧） --- */
function acceptKey(key) {
  return crypto.createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");
}

function sendText(socket, text) {
  if (!socket || socket.destroyed) return;
  const payload = Buffer.from(String(text), "utf8");
  let header;
  if (payload.length < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = payload.length;
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(payload.length, 6);
  }
  try { socket.write(Buffer.concat([header, payload])); } catch {}
}

function readFrames(state, chunk, onText, onClose) {
  state.buf = state.buf ? Buffer.concat([state.buf, chunk]) : chunk;
  while (state.buf && state.buf.length >= 2) {
    const b0 = state.buf[0], b1 = state.buf[1];
    const opcode = b0 & 0x0f;
    const masked = !!(b1 & 0x80);
    let len = b1 & 0x7f;
    let off = 2;
    if (len === 126) {
      if (state.buf.length < 4) return;
      len = state.buf.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (state.buf.length < 10) return;
      len = Number(state.buf.readUInt32BE(6)); off = 10;
    }
    const maskLen = masked ? 4 : 0;
    if (state.buf.length < off + maskLen + len) return;
    let payload = state.buf.subarray(off + maskLen, off + maskLen + len);
    if (masked) {
      const mask = state.buf.subarray(off, off + 4);
      const out = Buffer.alloc(len);
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i % 4];
      payload = out;
    }
    state.buf = state.buf.subarray(off + maskLen + len);
    if (opcode === 0x8) { onClose(); return; }
    if (opcode === 0x9) { /* ping: ignore or pong omitted for brevity */ }
    if (opcode === 0x1) onText(payload.toString("utf8"));
  }
}

function attachSocket(socket) {
  const state = { buf: null };
  socket._roomCode = null;
  socket._playerId = 0;
  socket.on("data", (chunk) => {
    readFrames(state, chunk, (text) => handleMessage(socket, null, text), () => socket.end());
  });
  socket.on("close", () => {
    const rec = socket._roomCode ? rooms.get(socket._roomCode) : null;
    if (!rec || !socket._playerId) return;
    leaveRoom(rec.room, socket._playerId);
    rec.clients.delete(socket._playerId);
    if (rec.session) rec.session.hostId = rec.room.hostId;
    broadcast(rec.room.code, { type: "room", room: publicRoom(rec.room) });
  });
  socket.on("error", () => {});
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, service: "flaked-match", rooms: rooms.size, cap: ROOM_CAP }));
    return;
  }
  res.writeHead(404); res.end();
});

server.on("upgrade", (req, socket, head) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  const headers = [
    "HTTP/1.1 101 Switching Protocols",
    "Upgrade: websocket",
    "Connection: Upgrade",
    "Sec-WebSocket-Accept: " + acceptKey(key),
    "\r\n"
  ].join("\r\n");
  socket.write(headers);
  if (head && head.length) socket.unshift(head);
  attachSocket(socket);
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => {
    console.log("flaked-match listening on " + HOST + ":" + PORT + " cap=" + ROOM_CAP);
  });
  setInterval(tickRooms, TICK_MS);
}

export { server, rooms, tickRooms, handleMessage, PORT };
