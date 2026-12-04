/** 好友房间状态机：创建、加入、准备、开始。不含传输层。 */
export const ROOM_CAP = 3;
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const RECONNECT_MS = 60_000;

export function generateRoomCode(rng = Math.random) {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[(rng() * ROOM_CODE_ALPHABET.length) | 0];
  }
  return code;
}

export function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    ready: !!p.ready,
    connected: !!p.connected,
    isHost: !!p.isHost
  };
}

export function publicRoom(room) {
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    maxPlayers: room.maxPlayers,
    players: room.players.filter((p) => p.connected || (room.disconnectUntil[p.id] || 0) > 0)
      .map(publicPlayer)
  };
}

export function createRoom(name, now = Date.now(), rng = Math.random) {
  const trimmed = String(name || "").trim() || "鸽子一号";
  const id = 1;
  const token = "p" + id + "-" + ((rng() * 1e9) | 0).toString(36);
  const room = {
    code: generateRoomCode(rng),
    status: "lobby",
    hostId: id,
    maxPlayers: ROOM_CAP,
    nextPlayerId: 2,
    players: [{ id, name: trimmed, ready: false, connected: true, isHost: true, token }],
    disconnectUntil: {},
    createdAt: now
  };
  return { room, playerId: id, token };
}

export function joinRoom(room, name, now = Date.now(), rng = Math.random) {
  if (!room) return { ok: false, error: "房间不存在" };
  if (room.status !== "lobby") return { ok: false, error: "对局已经开始，不能中途加入" };
  const seated = room.players.filter((p) => p.connected).length;
  if (seated >= room.maxPlayers) return { ok: false, error: "房间已满（最多 3 人）" };
  const trimmed = String(name || "").trim() || ("鸽子" + room.nextPlayerId);
  const id = room.nextPlayerId++;
  const token = "p" + id + "-" + ((rng() * 1e9) | 0).toString(36);
  room.players.push({ id, name: trimmed, ready: false, connected: true, isHost: false, token });
  return { ok: true, playerId: id, token };
}

export function setReady(room, playerId, ready) {
  if (!room) return { ok: false, error: "房间不存在" };
  if (room.status !== "lobby") return { ok: false, error: "对局已经开始" };
  const p = room.players.find((x) => x.id === playerId && x.connected);
  if (!p) return { ok: false, error: "你不在这个房间里" };
  p.ready = !!ready;
  return { ok: true };
}

export function canStart(room, playerId) {
  if (!room || room.status !== "lobby") return { ok: false, error: "现在不能开始" };
  if (playerId !== room.hostId) return { ok: false, error: "只有房主可以开始对局" };
  const seated = room.players.filter((p) => p.connected);
  if (seated.length < 1 || seated.length > room.maxPlayers) {
    return { ok: false, error: "需要 1 到 3 名玩家才能开始" };
  }
  return { ok: true, count: seated.length };
}

export function startRoom(room, playerId) {
  const gate = canStart(room, playerId);
  if (!gate.ok) return gate;
  room.status = "playing";
  for (const p of room.players) p.ready = true;
  return { ok: true, playerIds: room.players.filter((p) => p.connected).map((p) => p.id) };
}

/** 当前房主不在线时，把房主交给下一位在线玩家。 */
export function transferHostIfNeeded(room) {
  if (!room || !room.players.length) return false;
  const host = room.players.find((p) => p.id === room.hostId);
  if (host && host.connected) return false;
  const next = room.players.find((p) => p.connected);
  if (!next) return false;
  room.hostId = next.id;
  for (const p of room.players) p.isHost = p.id === next.id;
  return true;
}

export function leaveRoom(room, playerId, now = Date.now()) {
  if (!room) return { ok: false, error: "房间不存在" };
  const p = room.players.find((x) => x.id === playerId);
  if (!p) return { ok: false, error: "你不在这个房间里" };
  p.connected = false;
  p.ready = false;
  if (room.status === "playing") {
    room.disconnectUntil[playerId] = now + RECONNECT_MS;
  } else {
    room.players = room.players.filter((x) => x.id !== playerId);
  }
  const transferred = transferHostIfNeeded(room);
  return { ok: true, transferred, hostId: room.hostId };
}

export function reconnectRoom(room, token, now = Date.now()) {
  if (!room) return { ok: false, error: "房间不存在" };
  const p = room.players.find((x) => x.token === token);
  if (!p) return { ok: false, error: "重连凭证无效" };
  const until = room.disconnectUntil[p.id] || 0;
  if (!p.connected && room.status === "playing" && until && now > until) {
    return { ok: false, error: "重连窗口已过" };
  }
  if (room.status !== "lobby" && room.status !== "playing") {
    return { ok: false, error: "对局已结束" };
  }
  p.connected = true;
  delete room.disconnectUntil[p.id];
  return { ok: true, playerId: p.id, token: p.token };
}

export function expireDisconnects(room, now = Date.now()) {
  if (!room || room.status !== "playing") return [];
  const gone = [];
  for (const p of room.players) {
    if (p.connected) continue;
    const until = room.disconnectUntil[p.id] || 0;
    if (until && now > until) {
      gone.push(p.id);
      delete room.disconnectUntil[p.id];
    }
  }
  transferHostIfNeeded(room);
  return gone;
}
