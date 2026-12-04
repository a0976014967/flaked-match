/** 浏览器对局客户端：只发送意图，只渲染权威快照。 */
export const DEFAULT_MATCH_SERVER = ""; // 构建时可由 MATCH_SERVER_URL 写入

export function roomShareText(code, playUrl) {
  return "来一起守家（flaked 好友房）\n房间号：" + code + (playUrl ? "\n打开：" + playUrl + " 点「加入好友房」输入房间号。" : "");
}

export function createNetClient({ url, onRoom, onSnapshot, onError, onClose, onOpen } = {}) {
  let ws = null;
  let playerId = 0;
  let token = "";
  let host = false;
  let room = null;
  let lastError = "";
  let connected = false;

  function send(msg) {
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }

  function handle(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === "error") {
      lastError = msg.message || "房间出错";
      if (onError) onError(lastError);
      return;
    }
    if (msg.type === "joined" || msg.type === "rejoined") {
      playerId = msg.playerId;
      token = msg.token;
      room = msg.room;
      host = !!(msg.youAreHost || (room && room.hostId === playerId));
      if (onRoom) onRoom(room, { playerId, token, host });
      return;
    }
    if (msg.type === "room") {
      room = msg.room;
      host = !!(room && room.hostId === playerId);
      if (onRoom) onRoom(room, { playerId, token, host });
      return;
    }
    if (msg.type === "snapshot" || msg.type === "matchStart") {
      if (onSnapshot) onSnapshot(msg.snapshot, msg);
    }
  }

  return {
    get playerId() { return playerId; },
    get token() { return token; },
    get isHost() { return host; },
    get room() { return room; },
    get lastError() { return lastError; },
    get connected() { return connected; },
    connect(serverUrl) {
      return new Promise((resolve, reject) => {
        const target = serverUrl || url || DEFAULT_MATCH_SERVER;
        if (!target) {
          lastError = "还没有可用的对局服务器";
          reject(new Error(lastError));
          return;
        }
        try { ws = new WebSocket(target); }
        catch (err) { lastError = "无法连接对局服"; reject(err); return; }
        const timer = setTimeout(() => { reject(new Error("连接对局服超时")); }, 8000);
        ws.onopen = () => {
          connected = true;
          clearTimeout(timer);
          if (onOpen) onOpen();
          resolve(true);
        };
        ws.onmessage = (ev) => {
          try { handle(JSON.parse(ev.data)); }
          catch (e) { lastError = "协议解析失败"; if (onError) onError(lastError); }
        };
        ws.onerror = () => { lastError = "对局服连接失败"; };
        ws.onclose = () => {
          connected = false;
          if (onClose) onClose();
        };
      });
    },
    create(name) { return send({ type: "create", name }); },
    join(code, name) { return send({ type: "join", code: String(code || "").trim().toUpperCase(), name }); },
    ready(ready) { return send({ type: "ready", ready: !!ready }); },
    start() { return send({ type: "start" }); },
    intent(intent) { return send({ type: "intent", intent }); },
    leave() { return send({ type: "leave" }); },
    reconnect(existingToken, code) { return send({ type: "reconnect", token: existingToken, code }); },
    close() { if (ws) try { ws.close(); } catch (e) {} connected = false; }
  };
}
