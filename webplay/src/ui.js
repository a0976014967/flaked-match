/* 网页呈现与输入。美术为原创几何图形，不使用未授权的角色表。 */
(function () {
  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) {
      this.rect(x, y, w, h);
    };
  }
  const PHASE = { 0: "准备", 1: "战斗", 2: "胜利", 3: "失败" };

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const hudEl = document.getElementById("hud");
  const hintEl = document.getElementById("hint");
  const flavorEl = document.getElementById("flavor");
  const shopEl = document.getElementById("shop");
  const overlayEl = document.getElementById("overlay");
  const stockEl = document.getElementById("stocks");
  const bannerEl = document.getElementById("banner");
  const setupBar = document.getElementById("setup-bar");
  const confirmBtn = document.getElementById("confirm-base");
  const coachEl = document.getElementById("coach");
  const toastEl = document.getElementById("place-toast");
  const placeBtn = document.querySelector('#btns button[data-act="place"]');
  const wavePanel = document.getElementById("wave-panel");
  const waveBtn = document.querySelector('#btns button[data-act="wave"]');
  const skillBtn = document.querySelector('#btns button[data-act="skill"]');
  const repairBtn = document.querySelector('#btns button[data-act="repair"]');

  let sim = newPlayMatch();
  let mode = "intro"; // intro | setup | play | end
  let selectedType = 1;
  let axisX = 1, axisY = 0;
  let shopOpen = false;
  let placing = true;
  let selectedBarricadeId = 0;
  let hint = "";
  let camX = 0, camZ = 0;
  let moveX = 0, moveZ = 0;
  let keys = Object.create(null);
  let pointerWorld = null;
  let mouseOnCanvas = false;
  let attackQueued = false, skillQueued = false, placeQueued = false, startQueued = false;
  let buyQueued = false, craftQueued = false, recallQueued = false, repairQueued = false;
  let lastShopKey = "";
  let pendingPurchase = null;
  let selectedEnemyId = 0;
  let floaters = [];
  let shake = 0;
  let aimYaw = 0;
  let aimStickActive = false;
  let lastTs = 0;
  let flashAtk = 0, flashSkill = 0;
  let previewBase = null; // {minX,minY,ok,err}
  let bannerText = "";
  let bannerTime = 0;
  let toastText = "";
  let toastTime = 0;
  let lastPhase = -1;
  let openedShopOnce = false;
  const tracers = [];

  const moveStick = { active: false, id: null };
  const aimStick = { active: false, id: null };
  let netClient = null;
  let online = false;
  let lobbyName = "鸽子";
  const PLAY_URL = "https://flaked-v1-solo-1c4132.deed.page/";

  function syncDockSpace() {
    const root = document.documentElement;
    if (mode === "setup" && setupBar && !setupBar.classList.contains("hidden")) {
      const h = Math.ceil(setupBar.getBoundingClientRect().height);
      if (h > 0) root.style.setProperty("--setup-dock-space", h + "px");
    }
  }

  function setMode(next) {
    mode = next;
    document.body.classList.toggle("setup-mode", next === "setup");
    document.body.classList.toggle("intro-mode", next === "intro");
    document.body.classList.toggle("lobby-mode", next === "lobby");
    document.body.classList.toggle("end-mode", next === "end");
    document.body.classList.toggle("play-mode", next === "play");
    setupBar.classList.toggle("hidden", next !== "setup");
    requestAnimationFrame(() => { syncDockSpace(); resize(); });
  }

  function matchServerUrl() {
    const el = document.getElementById("server-url");
    const typed = el ? el.value.trim() : "";
    return typed || (typeof DEFAULT_MATCH_SERVER === "string" ? DEFAULT_MATCH_SERVER : "");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const a = document.createElement("textarea");
    a.value = text;
    document.body.appendChild(a);
    a.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(a);
  }

  function ensureNetClient() {
    if (netClient) { try { netClient.close(); } catch (e) {} }
    netClient = createNetClient({
      onRoom(room) {
        if (mode === "lobby" || mode === "intro") renderLobby(room);
        else if (mode === "setup") syncSetupHostUi();
      },
      onSnapshot(snap, msg) { handleNetSnapshot(snap, msg); },
      onError(err) {
        showPlaceToast(err, 3.2);
        hint = err;
        if (mode === "lobby") renderLobby(netClient && netClient.room);
      },
      onClose() {
        if (online && mode !== "intro") {
          hint = "与对局服断开连接";
          showPlaceToast("与对局服断开连接", 3);
        }
      }
    });
    return netClient;
  }

  function renderLobby(room) {
    setMode("lobby");
    overlayEl.classList.remove("hidden");
    const url = matchServerUrl();
    if (!room) {
      overlayEl.innerHTML = `<div class="card lobby sheet"><div class="sheet-body"><h2>好友房间</h2>` +
        `<p>对局服还连不上。请检查对局服地址，或先「一人练习」。</p>` +
        `<p class="lobby-status">${hint || "尚未加入房间"}</p></div>` +
        `<div class="sheet-actions menu-actions"><button type="button" id="back-intro">返回</button></div></div>`;
      return;
    }
    const me = netClient ? netClient.playerId : 0;
    const host = netClient && netClient.isHost;
    const seats = (room.players || []).map((p) => {
      const tags = [];
      if (p.isHost) tags.push("房主");
      if (p.id === me) tags.push("我");
      if (p.ready) tags.push("已准备");
      if (!p.connected) tags.push("掉线");
      return `<li>${p.name}<span class="tag">${tags.join(" · ")}</span></li>`;
    }).join("");
    const mine = (room.players || []).find((p) => p.id === me);
    overlayEl.innerHTML = `<div class="card lobby sheet"><div class="sheet-body"><h2>好友房间</h2>` +
      `<div class="room-code" id="room-code">${room.code}</div>` +
      `<p>把房间号发给朋友，最多 3 人。1 人也可以先开始练习。</p>` +
      `<div class="menu-actions">` +
      `<button type="button" class="copy" id="copy-code">复制房间号</button>` +
      `<button type="button" class="copy" id="copy-share">复制邀请文案</button></div>` +
      `<ul class="seat-list">${seats || "<li>等待好友加入…</li>"}</ul>` +
      `<p class="lobby-status">${(room.players || []).length}/${room.maxPlayers || 3} 人在座</p></div>` +
      `<div class="sheet-actions menu-actions">` +
      `<button type="button" id="toggle-ready">${mine && mine.ready ? "取消准备" : "准备"}</button>` +
      (host ? `<button type="button" id="start-room">开始对局</button>` : `<p class="tiny">等待房主开始。</p>`) +
      `<button type="button" id="leave-room">离开房间</button></div></div>`;
  }

  function handleNetSnapshot(snap, msg) {
    if (!online || !snap) return;
    applySnapshot(sim, snap, netClient ? netClient.playerId : sim.config.localPlayerId);
    for (const ev of (snap.combatEvents || [])) pushFloater(ev);
    if (mode === "lobby" && (msg && msg.type === "matchStart" || snap.baseReady === false || snap.phase === MatchPhase.Prep)) {
      overlayEl.classList.add("hidden");
      const mid = mapCenter();
      camX = mid.x; camZ = mid.z;
      selectedType = 1; axisX = 1; axisY = 0;
      shopOpen = false; openedShopOnce = false;
      placing = false; selectedBarricadeId = 0; selectedEnemyId = 0;
      floaters = []; shake = 0;
      suggestAndPreviewBase();
      setMode("setup");
      syncSetupHostUi();
    }
    if (mode === "setup" && sim.baseReady) {
      camX = sim.hero.position.x;
      camZ = sim.hero.position.z;
      hint = "地基已确认。先在商店买路障，买完后点地图空地放下。商店只在基地附近可用。";
      setMode("play");
      bannerText = "先买路障，再点地图放置";
      bannerTime = 2.2;
    }
    if (pendingPurchase) {
      const resolved = resolvePendingPurchase(pendingPurchase, sim.hero, sim.lastError || "");
      pendingPurchase = resolved.pending;
      if (resolved.result) applyPurchaseResult(resolved.result.ok, resolved.result.lastError);
    }
  }

  async function connectAnd(action) {
    const url = matchServerUrl();
    if (!url) {
      hint = "还没有可用的对局服务器。你可以先一人练习；有对局服地址后再填入并创建房间。";
      showPlaceToast(hint, 3.4);
      showStart(hint);
      return;
    }
    try {
      const c = ensureNetClient();
      await c.connect(url);
      online = true;
      action(c);
    } catch (err) {
      online = false;
      hint = "对局服连接失败。请稍后重试，或先一人练习。";
      showPlaceToast(hint, 3.4);
      showStart(hint);
    }
  }

  function resize() {
    const stage = document.getElementById("stage");
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    const cssW = Math.max(0, Math.round(rect.width * 100) / 100) + "px";
    const cssH = Math.max(0, Math.round(rect.height * 100) / 100) + "px";
    if (canvas.width === w && canvas.height === h && canvas.style.width === cssW && canvas.style.height === cssH) return;
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = cssW;
    canvas.style.height = cssH;
  }
  bindViewport(window, {
    root: document.documentElement,
    onChange: () => { syncDockSpace(); resize(); }
  });

  function mapCenter() {
    return sim.grid.cellCenter(sim.grid.width >> 1, sim.grid.height >> 1);
  }
  function currentScale() {
    const cs = sim.config.cellSize;
    if (mode === "setup" || mode === "intro") {
      return Math.min(canvas.width, canvas.height) / ((sim.grid.width + 1.2) * cs);
    }
    return Math.min(canvas.width, canvas.height) / (12.5 * cs);
  }
  function worldToScreen(wx, wz) {
    const s = currentScale();
    return { x: (wx - camX) * s + canvas.width / 2, y: canvas.height / 2 - (wz - camZ) * s };
  }
  function screenToWorld(sx, sy) {
    const s = currentScale();
    return vec3((sx - canvas.width / 2) / s + camX, 0, camZ - (sy - canvas.height / 2) / s);
  }
  function eventToWorld(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return screenToWorld((clientX - r.left) * (canvas.width / r.width), (clientY - r.top) * (canvas.height / r.height));
  }

  function originFromCell(cx, cy) {
    return originFromTappedCell(cx, cy, sim.grid.width, sim.grid.height, PLAY_BASE_SIZE);
  }
  function setSetupCopy(text) {
    const el = document.getElementById("setup-copy");
    if (el) el.innerHTML = text;
  }
  function isOnlineGuest() {
    return !!(online && netClient && !netClient.isHost);
  }
  function isOnlineHost() {
    return !!(online && netClient && netClient.isHost);
  }
  function syncConfirmButton() {
    if (isOnlineGuest()) {
      confirmBtn.classList.add("hidden");
      confirmBtn.disabled = true;
    } else {
      confirmBtn.classList.remove("hidden");
      confirmBtn.disabled = !(previewBase && previewBase.ok);
    }
    requestAnimationFrame(() => { syncDockSpace(); });
  }
  function applyGuestSetupCopy() {
    hint = SETUP_LOCK_COPY.waitHost;
    setSetupCopy(SETUP_LOCK_COPY.waitHost);
    syncConfirmButton();
  }
  let setupLock = createSetupPreviewLock(null);
  function applyBasePreview(preview, copyKind) {
    previewBase = preview;
    setupLock.onPointer("pointerdown", preview);
    if (isOnlineGuest()) {
      applyGuestSetupCopy();
      return;
    }
    syncConfirmButton();
    if (preview && preview.ok) {
      const host = isOnlineHost();
      hint = copyKind === "retarget" ? "已改选并定住这块地基" : "已预选并锁定这块地基";
      setSetupCopy(copyKind === "retarget"
        ? (host ? SETUP_LOCK_COPY.hostRetarget : SETUP_LOCK_COPY.retargetOk)
        : (host ? SETUP_LOCK_COPY.hostOk : SETUP_LOCK_COPY.defaultOk));
    } else {
      hint = (preview && preview.err) || "这里不能放地基，请改点一块空地。";
      setSetupCopy(hint);
    }
  }
  function syncSetupHostUi() {
    if (mode !== "setup") return;
    if (isOnlineGuest()) {
      applyGuestSetupCopy();
      return;
    }
    applyBasePreview(previewBase || setupLock.get(), "default");
  }
  function suggestAndPreviewBase() {
    const found = findDefaultBaseOrigin(sim, PLAY_BASE_SIZE);
    setupLock = createSetupPreviewLock(null);
    applyBasePreview({
      minX: found.minX,
      minY: found.minY,
      ok: !!found.ok,
      err: found.ok ? "" : (found.err || sim.lastError || "找不到可放的地基")
    }, "default");
  }
  function previewFromWorld(world) {
    const c = sim.tryGetCellUnder(world);
    if (!c.ok) return { minX: 0, minY: 0, ok: false, err: "请点在地图空地上选择地基" };
    const o = originFromCell(c.x, c.y);
    const ok = sim.canPlaceBase(o.minX, o.minY);
    return { minX: o.minX, minY: o.minY, ok, err: ok ? "" : (sim.lastError || "这里不能放地基") };
  }
  function handleSetupPointer(type, world) {
    if (mode !== "setup") return setupLock.get();
    if (isOnlineGuest()) return setupLock.get();
    if (!setupPointerUpdatesPreview(type)) return setupLock.get();
    if (!world) return setupLock.get();
    const next = previewFromWorld(world);
    const already = setupLock.get();
    const same = already && already.minX === next.minX && already.minY === next.minY && !!already.ok === !!next.ok;
    applyBasePreview(next, same && already && already.ok ? "default" : (next.ok ? "retarget" : "error"));
    return setupLock.get();
  }

  function beginSetup() {
    online = false;
    if (netClient) { try { netClient.close(); } catch (e) {} netClient = null; }
    sim = newPlayMatch();
    const mid = mapCenter();
    camX = mid.x; camZ = mid.z;
    selectedType = 1; axisX = 1; axisY = 0;
    shopOpen = false; openedShopOnce = false;
    placing = false; selectedBarricadeId = 0; selectedEnemyId = 0;
    floaters = []; shake = 0; repairQueued = false;
    shopEl.classList.add("hidden");
    overlayEl.classList.add("hidden");
    suggestAndPreviewBase();
    setMode("setup");
  }

  function confirmBase() {
    if (isOnlineGuest()) return;
    if (!previewBase || !previewBase.ok) return;
    if (online && netClient) {
      const it = emptyIntent();
      it.placeBase = true;
      it.placeBaseMinX = previewBase.minX;
      it.placeBaseMinY = previewBase.minY;
      netClient.intent(it);
      return;
    }
    if (!sim.tryPlaceBase(previewBase.minX, previewBase.minY)) {
      hint = sim.lastError || "无法在这里确认地基";
      return;
    }
    camX = sim.hero.position.x;
    camZ = sim.hero.position.z;
    hint = "地基已确认。靠近基地打开商店买路障，买完后点地图空地放下。";
    setMode("play");
    bannerText = "靠近基地，点「商店」买路障";
    bannerTime = 2.4;
    shopOpen = false;
    shopEl.classList.add("hidden");
  }

  function restart() { beginSetup(); }

  function toggleShop() {
    if (mode !== "play") return;
    if (!sim.shopAvailable) {
      hint = "请先回到基地附近再开商店";
      shopOpen = false;
    } else shopOpen = !shopOpen;
    shopEl.classList.toggle("hidden", !shopOpen);
    renderShop();
  }
  function rotateAxis() {
    const tx = axisX; axisX = -axisY; axisY = tx;
    if (axisX === 0 && axisY === 0) axisX = 1;
  }
  function closeShopPanel() {
    shopOpen = false;
    shopEl.classList.add("hidden");
  }
  function showPlaceToast(msg, seconds) {
    toastText = msg || "";
    toastTime = seconds == null ? 2.6 : seconds;
  }
  function selectedTypeName() {
    const def = sim.getBarricadeType(selectedType);
    return def ? def.name : "路障";
  }
  function selectedStock() {
    return (sim.hero && sim.hero.stock[selectedType]) || 0;
  }
  function ensureGhostPreview() {
    if (pointerWorld) return;
    const step = sim.config.cellSize;
    const fx = Math.sin(aimYaw), fz = Math.cos(aimYaw);
    pointerWorld = vadd(sim.hero.position, vec3(fx * step, 0, fz * step));
  }
  function enterPlaceMode(typeId) {
    if (typeId) selectedType = typeId;
    if (!selectedType) selectedType = 1;
    placing = true;
    closeShopPanel();
    const n = selectedStock();
    if (n <= 0) {
      promptBuyFirst();
      return false;
    }
    const flow = afterPurchaseFlow(true, "", selectedTypeName(), n);
    hint = "点地图放置路障（已选" + selectedTypeName() + " ×" + n + "）";
    ensureGhostPreview();
    return true;
  }
  function promptBuyFirst() {
    const msg = emptyStockMessage(!!sim.shopAvailable);
    hint = msg;
    showPlaceToast(msg, 3.2);
    if (sim.shopAvailable) {
      shopOpen = true;
      shopEl.classList.remove("hidden");
      renderShop();
    }
  }
  function applyPurchaseResult(ok, lastError) {
    const flow = afterPurchaseFlow(ok, lastError, selectedTypeName(), selectedStock());
    hint = flow.hint;
    showPlaceToast(flow.toast, ok ? 2.8 : 3.2);
    if (flow.closeShop && flow.placing) enterPlaceMode(selectedType);
    return flow;
  }
  function cellAtPointer() {
    if (!pointerWorld) return null;
    const c = sim.tryGetCellUnder(pointerWorld);
    return c.ok ? c : null;
  }
  function aimToward(world) {
    const d = vsub(world, sim.hero.position);
    if (d.x * d.x + d.z * d.z > 0.0001) aimYaw = Math.atan2(d.x, d.z);
  }

  function collectIntent() {
    const intent = emptyIntent();
    if (mode !== "play") return intent;
    let mx = moveX, mz = moveZ;
    if (keys["KeyA"] || keys["ArrowLeft"]) mx -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) mx += 1;
    if (keys["KeyW"] || keys["ArrowUp"]) mz += 1;
    if (keys["KeyS"] || keys["ArrowDown"]) mz -= 1;
    /* 底部货架商店不再锁移动，避免一进对局就不能走 */
    if (mouseOnCanvas && pointerWorld && !aimStickActive) aimToward(pointerWorld);
    intent.moveX = mx;
    intent.moveZ = mz;
    intent.yaw = aimYaw;
    intent.shopTypeId = selectedType > 0 ? selectedType : 1;
    intent.placeTypeId = selectedType;
    intent.placeAxisX = axisX;
    intent.placeAxisY = axisY;
    if (startQueued || keys["_spaceOnce"]) intent.startWaveEarly = sim.phase === MatchPhase.Prep;
    if (buyQueued) intent.buy = true;
    if (craftQueued) intent.craft = true;
    if ((intent.buy || intent.craft) && online && netClient) {
      pendingPurchase = beginPendingPurchase({
        kind: intent.buy ? "buy" : "craft",
        typeId: intent.shopTypeId,
        gold: sim.hero.gold,
        materials: sim.hero.materials,
        stock: (sim.hero.stock && sim.hero.stock[intent.shopTypeId]) || 0,
        lastError: sim.lastError || ""
      });
    }
    const c = cellAtPointer();
    if (placing && selectedType > 0 && !shopOpen && (placeQueued || keys["_placeOnce"])) {
      if (c) { intent.place = true; intent.placeCellX = c.x; intent.placeCellY = c.y; }
      else hint = "把点按落在空地上";
    }
    if (recallQueued && selectedBarricadeId) {
      intent.recall = true;
      intent.recallBarricadeId = selectedBarricadeId;
    }
    if (repairQueued && selectedBarricadeId) {
      intent.repair = true;
      intent.repairBarricadeId = selectedBarricadeId;
    }
    const wantSkill = skillQueued || keys["_skillOnce"];
    const wantAtk = attackQueued || keys["_atkOnce"];
    if (!shopOpen && !intent.place && sim.hero.alive) {
      const range = wantSkill ? sim.config.skillRange : sim.config.attackRange;
      let auto = null;
      if (!wantSkill) {
        auto = findAimTarget(sim.hero.position, aimYaw, sim.enemies, sim.config.attackRange, AUTO_FIRE_CONE);
        if (!auto && !aimStickActive && !mouseOnCanvas) {
          // 尚未瞄准时，自动打最近的敌人，枪口转向目标
          let best = null, bestD = sim.config.attackRange;
          for (const e of sim.enemies) {
            if (!e.alive) continue;
            const d = vdist(e.position, sim.hero.position);
            if (d <= bestD) { best = e; bestD = d; }
          }
          if (best) { auto = best; aimToward(best.position); }
        }
      }
      if (wantSkill) {
        const n = findAimTarget(sim.hero.position, aimYaw, sim.enemies, range, AUTO_FIRE_CONE * 1.3);
        intent.skill = true;
        if (n) aimToward(n.position);
      }
      intent.attack = !wantSkill && (wantAtk || !!auto);
      intent.yaw = aimYaw;
    }
    if (intent.attack) {
      flashAtk = 0.12;
      const hp = sim.hero.position;
      const fx = Math.sin(aimYaw), fz = Math.cos(aimYaw);
      tracers.push({ x: hp.x, z: hp.z, fx, fz, life: 0.1 });
    }
    if (intent.skill) flashSkill = 0.2;
    attackQueued = skillQueued = placeQueued = startQueued = false;
    buyQueued = craftQueued = recallQueued = repairQueued = false;
    keys["_spaceOnce"] = keys["_placeOnce"] = keys["_skillOnce"] = keys["_atkOnce"] = false;
    return intent;
  }

  function tick(ts) {
    requestAnimationFrame(tick);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    flashAtk = Math.max(0, flashAtk - dt);
    flashSkill = Math.max(0, flashSkill - dt);
    if (bannerTime > 0) {
      bannerTime -= dt;
      if (bannerTime <= 0) { bannerTime = 0; bannerText = ""; }
    }
    if (toastTime > 0) {
      toastTime -= dt;
      if (toastTime <= 0) { toastTime = 0; toastText = ""; }
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 2.8);
    for (let i = floaters.length - 1; i >= 0; i--) {
      floaters[i].life -= dt;
      floaters[i].rise += dt * 26;
      if (floaters[i].life <= 0) floaters.splice(i, 1);
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      tracers[i].life -= dt;
      if (tracers[i].life <= 0) tracers.splice(i, 1);
    }

    if (mode === "play" && online && netClient) {
      netClient.intent(collectIntent());
    } else if (mode === "play") {
      const intent = collectIntent();
      sim.tick(dt, intent);
      if (intent.place) {
        if (sim.lastError) {
          const msg = rejectedPlacementMessage(sim.lastError);
          hint = msg;
          showPlaceToast(msg, 3.2);
        } else {
          hint = "已放置。还可继续点地图放下，或再开商店补充。";
          selectedBarricadeId = 0;
          placing = selectedStock() > 0 || sim.phase === MatchPhase.Prep;
          if (placing && selectedStock() > 0) ensureGhostPreview();
        }
      } else if (intent.buy || intent.craft) {
        applyPurchaseResult(!sim.lastError, sim.lastError);
      } else if (intent.recall) {
        hint = sim.lastError ? sim.lastError : "已收回（返还一半花费）";
        if (!sim.lastError) selectedBarricadeId = 0;
      } else if (intent.repair) {
        if (sim.lastError) {
          hint = sim.lastError;
          showPlaceToast(sim.lastError, 2.8);
        } else {
          hint = "路障已修好";
          showPlaceToast("路障已修好", 1.8);
        }
      }
      for (const ev of sim.combatEvents) pushFloater(ev);
      if (sim.phase !== lastPhase) {
        if (sim.phase === MatchPhase.Combat) {
          bannerText = "第 " + (sim.waveIndex + 1) + " 波来袭" +
            (sim.lastEarlyBonus > 0 ? " · 提前开波 +" + sim.lastEarlyBonus + " 金" : "");
          bannerTime = 2.0;
        } else if (sim.phase === MatchPhase.Prep && sim.waveIndex > 0) {
          const hurt = sim.barricades.some((b) => b.alive && b.hp < b.maxHp);
          bannerText = hurt ? "休整：点受损路障按「修理」，或提前开波拿金币" : "休整中：布置防线，提前开波可获金币";
          bannerTime = 2.4;
        }
        lastPhase = sim.phase;
      }
      const k = 1 - Math.pow(0.001, dt);
      camX += (sim.hero.position.x - camX) * k;
      camZ += (sim.hero.position.z - camZ) * k;
    } else if (mode === "setup") {
      const mid = mapCenter();
      camX += (mid.x - camX) * 0.15;
      camZ += (mid.z - camZ) * 0.15;
    }

    if (mode === "play" && shopOpen && !sim.shopAvailable) {
      shopOpen = false;
      shopEl.classList.add("hidden");
      hint = "离开了商店范围";
    }

    updateHud();
    if (shopOpen) renderShop();
    bannerEl.textContent = bannerText;
    bannerEl.classList.toggle("hidden", !bannerText);
    if (toastEl) {
      toastEl.textContent = toastText;
      toastEl.classList.toggle("hidden", !toastText);
    }
    if (placeBtn) placeBtn.classList.toggle("on", mode === "play" && placing && selectedType > 0 && !shopOpen && selectedStock() > 0);
    draw();
    maybeEnd();
  }

  function updateHud() {
    const h = sim.hero;
    if (mode === "setup") {
      hudEl.innerHTML = `<div class="row"><span>选 4×4 地基</span>` +
        `<span class="funds"><b>${PLAY_STARTING_GOLD}</b> 金 · <b>${PLAY_STARTING_MATERIALS}</b> 材</span></div>`;
      hintEl.textContent = "";
      flavorEl.classList.add("hidden");
      if (coachEl) coachEl.classList.add("hidden");
      if (wavePanel) wavePanel.classList.add("hidden");
      return;
    }
    if (mode !== "play") {
      hudEl.innerHTML = "";
      hintEl.textContent = "";
      if (coachEl) coachEl.classList.add("hidden");
      if (wavePanel) wavePanel.classList.add("hidden");
      return;
    }
    const waveNo = Math.min(sim.waveIndex + 1, sim.config.waves.length);
    let time = "";
    if (sim.phase === MatchPhase.Prep) time = "准备 " + Math.ceil(Math.max(0, sim.phaseTimer)) + "s";
    else if (sim.phase === MatchPhase.Combat) time = "战斗中 · 自动射击";
    else time = PHASE[sim.phase] || "";
    hudEl.innerHTML =
      `<div class="row"><span>基地 <b>${sim.baseHp}</b>/${sim.config.baseMaxHp}</span>` +
      `<span>鸽子 <b>${h.alive ? h.hp : 0}</b>/${h.maxHp}${h.alive ? "" : "（复活 " + Math.ceil(Math.max(0, h.respawnTimer)) + "s）"}</span></div>` +
      `<div class="row"><span>金币 <b>${h.gold}</b></span><span>材料 <b>${h.materials}</b></span>` +
      `<span>路障 <b>${sim.placedBarricadeCount}</b>/${sim.config.barricadeCap}</span></div>` +
      `<div class="row"><span>第 <b>${waveNo}</b>/${sim.config.waves.length} 波</span><span class="wave-soon">${time}</span>` +
      `<span>${sim.shopAvailable ? "商店可开" : "远离商店"}</span></div>`;
    stockEl.innerHTML = sim.config.barricadeTypes.map((t) => {
      const on = selectedType === t.id;
      const empty = (h.stock[t.id] || 0) <= 0;
      return `<button type="button" class="chip ${on ? "on" : ""} ${empty ? "empty" : ""}" data-type="${t.id}">${t.name} ×${h.stock[t.id]}${on ? "（已选）" : ""}</button>`;
    }).join("");
    hintEl.textContent = hint;
    renderWavePanel();
    if (waveBtn) {
      const bonus = sim.previewEarlyBonus();
      waveBtn.textContent = (sim.phase === MatchPhase.Prep && bonus > 0) ? ("开波 +" + bonus + "金") : "开波";
      waveBtn.classList.toggle("reward", sim.phase === MatchPhase.Prep && bonus > 0);
    }
    if (skillBtn) {
      const cd = sim.hero.skillCd;
      skillBtn.textContent = cd > 0.05 ? ("技能 " + Math.ceil(cd) + "s") : "技能";
    }
    if (repairBtn) {
      const sel = sim.barricades.find((b) => b.alive && b.id === selectedBarricadeId);
      if (sel && sel.hp < sel.maxHp && sim.phase === MatchPhase.Prep) {
        const def = sim.getBarricadeType(sel.typeId);
        const cost = repairGoldCost(sel.hp, sel.maxHp, def ? def.goldCost : 20);
        repairBtn.textContent = "修理 " + cost + "金";
      } else repairBtn.textContent = "修理";
    }
    if (coachEl) {
      const canPlace = sim.phase === MatchPhase.Prep || sim.phase === MatchPhase.Combat;
      if (canPlace) {
        coachEl.textContent = coachText({
          shopOpen,
          stock: selectedStock(),
          typeName: selectedTypeName(),
          shopAvailable: !!sim.shopAvailable
        });
        coachEl.classList.remove("hidden");
      } else coachEl.classList.add("hidden");
    }
    if (sim.flavor.isVisible) {
      flavorEl.textContent = sim.flavor.text;
      flavorEl.style.opacity = String(Math.min(1, sim.flavor.visibleRemaining / 0.25));
      flavorEl.classList.remove("hidden");
    } else flavorEl.classList.add("hidden");
  }

  function renderShop(force) {
    const h = sim.hero || { gold: 0, materials: 0 };
    const plan = shopRenderPlan({
      open: shopOpen,
      gold: h.gold,
      materials: h.materials,
      selectedType,
      catalog: sim.config.barricadeTypes
    }, lastShopKey, force);
    lastShopKey = plan.key;
    if (!shopOpen) return;
    if (!plan.rewrite) return;
    shopEl.innerHTML = plan.html;
  }

  function maybeEnd() {
    if (mode !== "play") return;
    if (sim.phase !== MatchPhase.Victory && sim.phase !== MatchPhase.Defeat) return;
    const sum = formatRunSummary(sim.stats, sim.phase);
    const win = sum.win;
    overlayEl.innerHTML = `<div class="card sheet"><div class="sheet-body"><h2>${sum.title}</h2>` +
      `<p>${win ? "十波守住了。鸽子没有鸽。" : "入侵者冲进了基地。再选一次基地位置？"}</p>` +
      `<ul class="stats">${sum.lines.map((l) => "<li>" + l + "</li>").join("")}</ul></div>` +
      `<div class="sheet-actions"><button type="button" id="again">再来一局</button></div></div>`;
    overlayEl.classList.remove("hidden");
    setMode("end");
  }

  function renderWavePanel() {
    if (!wavePanel) return;
    if (mode !== "play" || !sim.baseReady) { wavePanel.classList.add("hidden"); return; }
    const total = sim.config.waves.length;
    const rows = sim.nextWavePreview();
    const line = formatWavePreviewLine(rows);
    const bits = rows.map((r) => {
      const cls = r.role === "砸墙" ? "role-smash" : r.role === "飞行" ? "role-fly" : "";
      const tag = r.role !== "地面" ? "（" + r.role + "）" : "";
      return `<span class="${cls}">${r.name}×${r.count}${tag}</span>`;
    }).join("　");
    if (sim.phase === MatchPhase.Prep) {
      const bonus = sim.previewEarlyBonus();
      wavePanel.innerHTML =
        `<div class="wave-title">下一波 第 ${sim.waveIndex + 1}/${total}</div>` +
        `<div class="wave-line">${bits || line || "无"}</div>` +
        `<div class="wave-hint">${bonus > 0 ? "提前开波可获 " + bonus + " 金。" : "准备时间即将结束。"}地图黄线是地面来路，青线是飞行来路。</div>`;
      wavePanel.classList.remove("hidden");
    } else if (sim.phase === MatchPhase.Combat) {
      const left = sim.enemies.filter((e) => e.alive).length;
      wavePanel.innerHTML =
        `<div class="wave-title">本波 第 ${sim.waveIndex + 1}/${total} · 剩余 ${left}</div>` +
        `<div class="wave-line">${bits || line || "无"}</div>` +
        `<div class="wave-hint">处决者会砸墙，骨龙走青线飞越路障。点敌人可查看生命。</div>`;
      wavePanel.classList.remove("hidden");
    } else wavePanel.classList.add("hidden");
  }
  function pushFloater(ev) {
    let text, color;
    if (ev.kind === "gold") { text = "+" + ev.amount + "金"; color = "#ffe08a"; }
    else if (ev.kind === "mat") { text = "+" + ev.amount + "材"; color = "#d4b08a"; }
    else if (ev.kind === "hero" || ev.kind === "base") { text = "-" + ev.amount; color = "#ff6b5a"; }
    else if (ev.kind === "barricade") { text = "-" + ev.amount; color = "#ffb070"; }
    else { text = "-" + ev.amount; color = ev.kill ? "#fff4a8" : "#fff1d0"; }
    floaters.push({ x: ev.x, z: ev.z, text, color, life: 0.85, max: 0.85, rise: 0 });
    if (ev.kind === "hero" || ev.kind === "base") shake = Math.max(shake, 0.2);
  }
  function drawApproachPaths(cell) {
    if (mode !== "play" || sim.phase !== MatchPhase.Prep || !sim.baseReady) return;
    const paths = sim.getApproachPaths();
    for (const path of paths) {
      ctx.strokeStyle = path.flying ? "rgba(110,190,255,0.55)" : "rgba(255,200,80,0.5)";
      ctx.fillStyle = path.flying ? "rgba(110,190,255,0.35)" : "rgba(255,200,80,0.32)";
      ctx.lineWidth = path.flying ? 2.5 : 3;
      ctx.beginPath();
      let started = false;
      for (const c of path.cells) {
        const w = sim.grid.cellCenter(c.x, c.y);
        const p = worldToScreen(w.x, w.z);
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      // dots every few cells so the route stays readable on a phone
      for (let i = 0; i < path.cells.length; i += 2) {
        const c = path.cells[i];
        const w = sim.grid.cellCenter(c.x, c.y);
        const p = worldToScreen(w.x, w.z);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2, cell * 0.1), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  function drawFloaters() {
    for (const f of floaters) {
      const p = worldToScreen(f.x, f.z);
      const t = f.life / f.max;
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = f.color;
      ctx.font = "bold 15px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 3;
      const y = p.y - (f.rise || 0);
      ctx.strokeText(f.text, p.x, y);
      ctx.fillText(f.text, p.x, y);
      ctx.globalAlpha = 1;
    }
  }
  function enemyAtPointer() {
    if (!pointerWorld) return null;
    let best = null, bestD = sim.config.cellSize * 0.95;
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      const d = vdist(e.position, pointerWorld);
      if (d < bestD) { best = e; bestD = d; }
    }
    return best;
  }
  function drawGrid() {
    const g = sim.grid, s = currentScale();
    const cell = sim.config.cellSize * s;
    for (let y = 0; y < g.height; y++) {
      for (let x = 0; x < g.width; x++) {
        const c = g.cellCenter(x, y);
        const p = worldToScreen(c.x, c.z);
        const block = g.getBlock(x, y);
        if (block === CellBlockKind.Solid) ctx.fillStyle = "#2a2e36";
        else if (block === CellBlockKind.Base) ctx.fillStyle = "#6b4b2a";
        else ctx.fillStyle = ((x + y) & 1) ? "#3b5c3a" : "#345434";
        ctx.fillRect(p.x - cell / 2, p.y - cell / 2, cell + 0.5, cell + 0.5);
      }
    }
    if (sim.baseReady) {
      const bc = sim.baseWorldCenter;
      const bp = worldToScreen(bc.x, bc.z);
      drawBase(ctx, bp.x, bp.y, cell * 2.2);
    }
    if (mode === "setup" && previewBase) {
      const size = PLAY_BASE_SIZE;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const w = sim.grid.cellCenter(previewBase.minX + x, previewBase.minY + y);
          const p = worldToScreen(w.x, w.z);
          ctx.fillStyle = previewBase.ok ? "rgba(90,180,80,0.45)" : "rgba(200,50,40,0.45)";
          ctx.fillRect(p.x - cell / 2, p.y - cell / 2, cell, cell);
          ctx.strokeStyle = previewBase.ok ? "rgba(220,255,200,0.9)" : "rgba(255,180,180,0.9)";
          ctx.strokeRect(p.x - cell / 2, p.y - cell / 2, cell, cell);
        }
      }
    }
  }

  function drawBase(c, x, y, size) {
    c.save();
    c.translate(x, y);
    c.fillStyle = "#c9b394";
    c.beginPath();
    c.roundRect(-size * 0.35, -size * 0.05, size * 0.7, size * 0.35, 6);
    c.fill();
    c.fillStyle = "#b4452c";
    c.beginPath();
    c.moveTo(0, -size * 0.42);
    c.lineTo(size * 0.42, -size * 0.02);
    c.lineTo(-size * 0.42, -size * 0.02);
    c.closePath();
    c.fill();
    c.fillStyle = "#eee8dc";
    c.beginPath();
    c.ellipse(0, size * 0.18, size * 0.16, size * 0.08, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawPigeon(c, x, y, yaw, size, alive) {
    c.save();
    c.translate(x, y);
    // 让本地 +X 对准瞄准方向（屏幕上 yaw=0 朝上）
    c.rotate(Math.atan2(-Math.cos(yaw), Math.sin(yaw)));
    if (!alive) c.globalAlpha = 0.4;
    // 尾巴
    c.fillStyle = "#b7b0a4";
    c.beginPath();
    c.moveTo(-size * 0.42, 0);
    c.lineTo(-size * 0.78, -size * 0.18);
    c.lineTo(-size * 0.7, 0);
    c.lineTo(-size * 0.78, size * 0.18);
    c.closePath();
    c.fill();
    // 身体
    c.fillStyle = "#efeae1";
    c.beginPath(); c.ellipse(-size * 0.06, 0, size * 0.42, size * 0.3, 0, 0, Math.PI * 2); c.fill();
    // 翅膀
    c.fillStyle = "#cfc8bc";
    c.beginPath(); c.ellipse(-size * 0.08, size * 0.2, size * 0.34, size * 0.16, 0.35, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#ddd7cc";
    c.beginPath(); c.ellipse(-size * 0.1, -size * 0.18, size * 0.28, size * 0.13, -0.25, 0, Math.PI * 2); c.fill();
    // 虹彩颈
    const neck = c.createLinearGradient(size * 0.1, 0, size * 0.28, 0);
    neck.addColorStop(0, "#efeae1");
    neck.addColorStop(0.5, "#6fbf9a");
    neck.addColorStop(1, "#7a6aad");
    c.fillStyle = neck;
    c.beginPath(); c.ellipse(size * 0.18, 0, size * 0.16, size * 0.18, 0, 0, Math.PI * 2); c.fill();
    // 头
    c.fillStyle = "#f6f2ea";
    c.beginPath(); c.arc(size * 0.38, -size * 0.04, size * 0.2, 0, Math.PI * 2); c.fill();
    // 小红巾，增加辨识
    c.fillStyle = "#c4453a";
    c.beginPath(); c.ellipse(size * 0.3, size * 0.08, size * 0.1, size * 0.05, 0.2, 0, Math.PI * 2); c.fill();
    // 眼
    c.fillStyle = "#1a1a1a";
    c.beginPath(); c.arc(size * 0.44, -size * 0.1, size * 0.045, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff";
    c.beginPath(); c.arc(size * 0.455, -size * 0.115, size * 0.018, 0, Math.PI * 2); c.fill();
    // 喙
    c.fillStyle = "#e3942e";
    c.beginPath();
    c.moveTo(size * 0.54, -size * 0.04);
    c.lineTo(size * 0.78, 0.0);
    c.lineTo(size * 0.54, size * 0.07);
    c.closePath(); c.fill();
    c.fillStyle = "#c46a6a";
    c.beginPath(); c.arc(size * 0.5, -size * 0.01, size * 0.035, 0, Math.PI * 2); c.fill();
    // 枪：沿 +X，从身侧伸出，枪口朝瞄准方向
    c.fillStyle = "#2b3038";
    c.fillRect(size * 0.12, size * 0.12, size * 0.72, size * 0.1);
    c.fillStyle = "#1a1d22";
    c.fillRect(size * 0.78, size * 0.1, size * 0.16, size * 0.14);
    c.fillStyle = "#5a4632";
    c.fillRect(size * 0.22, size * 0.2, size * 0.12, size * 0.16);
    c.fillStyle = "#6d747c";
    c.beginPath(); c.arc(size * 0.28, size * 0.17, size * 0.05, 0, Math.PI * 2); c.fill();
    if (flashAtk > 0) {
      const a = flashAtk / 0.12;
      c.fillStyle = `rgba(255,220,120,${a})`;
      c.beginPath();
      c.moveTo(size * 0.94, size * 0.17);
      c.lineTo(size * 1.28, size * 0.02);
      c.lineTo(size * 1.2, size * 0.17);
      c.lineTo(size * 1.28, size * 0.32);
      c.closePath(); c.fill();
    }
    c.restore();
  }

  function hpBar(c, x, y, w, hp, max) {
    const t = Math.max(0, hp / Math.max(1, max));
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.fillRect(x - w / 2, y, w, 5);
    c.fillStyle = t > 0.45 ? "#7dcc62" : t > 0.2 ? "#e0b24a" : "#d4544a";
    c.fillRect(x - w / 2, y, w * t, 5);
  }
  function drawWalker(c, x, y, s) {
    c.save(); c.translate(x, y);
    c.fillStyle = "#4a5d72";
    c.beginPath(); c.roundRect(-s * 0.28, -s * 0.15, s * 0.56, s * 0.5, 4); c.fill();
    c.fillStyle = "#d8c39a";
    c.beginPath(); c.arc(0, -s * 0.28, s * 0.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#c4a36a";
    c.beginPath(); c.arc(-s * 0.32, s * 0.08, s * 0.22, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#8a6a38"; c.lineWidth = 2;
    c.beginPath(); c.arc(-s * 0.32, s * 0.08, s * 0.22, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "#bcc6d0";
    c.fillRect(s * 0.18, -s * 0.05, s * 0.38, s * 0.1);
    c.restore();
  }
  function drawArcher(c, x, y, s) {
    c.save(); c.translate(x, y);
    c.fillStyle = "#2f6b3a";
    c.beginPath(); c.roundRect(-s * 0.22, -s * 0.1, s * 0.44, s * 0.48, 5); c.fill();
    c.fillStyle = "#d8c39a";
    c.beginPath(); c.arc(0, -s * 0.26, s * 0.18, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#c9a45a"; c.lineWidth = 2; c.beginPath();
    c.arc(-s * 0.28, 0, s * 0.32, -1.1, 1.1); c.stroke();
    c.strokeStyle = "#edd9a0"; c.beginPath();
    c.moveTo(-s * 0.28, -s * 0.3); c.lineTo(-s * 0.28, s * 0.3); c.stroke();
    c.restore();
  }
  function drawSmasher(c, x, y, s) {
    c.save(); c.translate(x, y);
    c.fillStyle = "#5a2c38";
    c.beginPath(); c.roundRect(-s * 0.36, -s * 0.1, s * 0.72, s * 0.58, 6); c.fill();
    c.fillStyle = "#c9b08a";
    c.beginPath(); c.arc(0, -s * 0.32, s * 0.24, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#3a1c24";
    c.beginPath(); c.ellipse(0, -s * 0.38, s * 0.3, s * 0.16, 0, Math.PI, 0); c.fill();
    c.fillStyle = "#6d6a66";
    c.fillRect(s * 0.22, -s * 0.55, s * 0.14, s * 0.7);
    c.fillRect(s * 0.08, -s * 0.62, s * 0.42, s * 0.16);
    c.restore();
  }
  function drawFlyer(c, x, y, s) {
    c.save(); c.translate(x, y);
    c.fillStyle = "#6e8b8a";
    c.beginPath();
    c.moveTo(-s * 0.55, 0); c.lineTo(-s * 0.1, -s * 0.2); c.lineTo(-s * 0.05, 0.1); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(s * 0.55, 0); c.lineTo(s * 0.1, -s * 0.2); c.lineTo(s * 0.05, 0.1); c.closePath(); c.fill();
    c.fillStyle = "#9aa7a4";
    c.beginPath(); c.ellipse(0, 0, s * 0.28, s * 0.18, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#d6d0c6";
    c.beginPath(); c.ellipse(s * 0.16, -s * 0.12, s * 0.16, s * 0.12, -0.3, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#2a2a2a";
    c.beginPath(); c.arc(s * 0.22, -s * 0.16, s * 0.04, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  function drawBarricade(c, b, cell) {
    const g = sim.grid;
    for (let i = 0; i < b.length; i++) {
      const cx = b.cellX + b.axisX * i;
      const cy = b.cellY + b.axisY * i;
      const w = g.cellCenter(cx, cy);
      const p = worldToScreen(w.x, w.z);
      c.fillStyle = b.typeId === 2 ? "#6a4630" : b.typeId === 3 ? "#8a5a30" : "#7a5230";
      const pad = cell * 0.12;
      c.fillRect(p.x - cell / 2 + pad, p.y - cell / 2 + pad, cell - pad * 2, cell - pad * 2);
      c.strokeStyle = b.id === selectedBarricadeId ? "#ffe08a" : "#3a2416";
      c.lineWidth = b.id === selectedBarricadeId ? 3 : 1.5;
      c.strokeRect(p.x - cell / 2 + pad, p.y - cell / 2 + pad, cell - pad * 2, cell - pad * 2);
      if (i === 0) hpBar(c, p.x, p.y - cell * 0.42, cell * 0.7, b.hp, b.maxHp);
    }
  }
  function drawGhost() {
    if (mode !== "play" || !placing || selectedType <= 0 || shopOpen) return;
    if (selectedStock() <= 0) return;
    ensureGhostPreview();
    const c = cellAtPointer();
    if (!c) return;
    const def = sim.getBarricadeType(selectedType);
    if (!def) return;
    const cell = sim.config.cellSize * currentScale();
    let ok = true;
    let first = null;
    for (let i = 0; i < def.cellLength; i++) {
      const x = c.x + axisX * i, y = c.y + axisY * i;
      if (!sim.grid.canBuildOn(x, y)) ok = false;
      const w = sim.grid.cellCenter(x, y);
      const p = worldToScreen(w.x, w.z);
      if (i === 0) first = p;
      ctx.fillStyle = ok ? "rgba(255,220,80,0.42)" : "rgba(200,40,40,0.45)";
      ctx.strokeStyle = ok ? "rgba(255,230,120,0.95)" : "rgba(255,90,70,0.95)";
      ctx.lineWidth = 2;
      ctx.fillRect(p.x - cell / 2, p.y - cell / 2, cell, cell);
      ctx.strokeRect(p.x - cell / 2 + 1, p.y - cell / 2 + 1, cell - 2, cell - 2);
    }
    if (first) {
      ctx.fillStyle = ok ? "#ffe9a8" : "#ffd0c8";
      ctx.font = `bold ${Math.max(12, cell * 0.28)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.lineWidth = 3;
      const label = "点地图放置路障";
      ctx.strokeText(label, first.x, first.y - cell * 0.52);
      ctx.fillText(label, first.x, first.y - cell * 0.52);
    }
  }
  function drawTelegraphs(cell) {
    const t = performance.now() / 1000;
    for (const tg of sim.telegraphs) {
      const w = sim.grid.cellCenter(tg.x, tg.y);
      const p = worldToScreen(w.x, w.z);
      const pulse = 0.55 + 0.45 * Math.sin(t * 8);
      const r = cell * (0.55 + (1 - tg.remaining / Math.max(tg.duration, 0.01)) * 0.35);
      ctx.strokeStyle = `rgba(255,160,60,${0.35 + pulse * 0.5})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(255,120,40,${0.2 + pulse * 0.2})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffe0b0";
      ctx.font = `bold ${Math.max(11, cell * 0.28)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("来袭", p.x, p.y - r * 0.7);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1a1d24";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!canvas.width) return;
    const cell = sim.config.cellSize * currentScale();
    const ox = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0;
    const oy = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0;
    ctx.save();
    if (shake > 0) ctx.translate(ox, oy);
    drawGrid();
    if (mode === "play" || mode === "end") {
      drawApproachPaths(cell);
      for (const b of sim.barricades) if (b.alive) drawBarricade(ctx, b, cell);
      drawTelegraphs(cell);
      for (const d of sim.drops) if (d.alive) {
        const p = worldToScreen(d.position.x, d.position.z);
        ctx.fillStyle = d.materials > 0 && d.gold <= 0 ? "#8a6a44" : "#e6b800";
        ctx.beginPath(); ctx.arc(p.x, p.y, cell * 0.16, 0, Math.PI * 2); ctx.fill();
      }
      const drawers = { 0: drawWalker, 1: drawArcher, 2: drawSmasher, 3: drawFlyer };
      for (const e of sim.enemies) if (e.alive) {
        const p = worldToScreen(e.position.x, e.position.z);
        const s = cell * (e.kind === EnemyKind.Flyer ? 0.95 : e.kind === EnemyKind.Smasher ? 0.9 : 0.75);
        (drawers[e.kind] || drawWalker)(ctx, p.x, p.y, s);
        hpBar(ctx, p.x, p.y - s * 0.7, s * 1.1, e.hp, e.maxHp);
        const def = sim.getEnemyType(e.kind);
        const role = enemyRoleLabel(def);
        const inspect = e.id === selectedEnemyId;
        if (inspect || role !== "地面") {
          ctx.fillStyle = role === "砸墙" ? "#ffb090" : role === "飞行" ? "#b8e0ff" : "#f4e8c8";
          ctx.font = `bold ${Math.max(10, cell * 0.22)}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          const label = inspect ? ((def ? def.name : "敌人") + " " + Math.ceil(e.hp) + "/" + e.maxHp + " " + role) : role;
          ctx.strokeStyle = "rgba(0,0,0,0.6)";
          ctx.lineWidth = 3;
          ctx.strokeText(label, p.x, p.y - s * 0.86);
          ctx.fillText(label, p.x, p.y - s * 0.86);
        }
      }
      const hp = worldToScreen(sim.hero.position.x, sim.hero.position.z);
      // 瞄准线
      if (sim.hero.alive) {
        const fx = Math.sin(aimYaw), fz = Math.cos(aimYaw);
        const reach = sim.config.attackRange;
        const a = worldToScreen(sim.hero.position.x, sim.hero.position.z);
        const b = worldToScreen(sim.hero.position.x + fx * reach, sim.hero.position.z + fz * reach);
        ctx.strokeStyle = "rgba(180,220,255,0.28)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const tr of tracers) {
        const a = worldToScreen(tr.x, tr.z);
        const b = worldToScreen(tr.x + tr.fx * 3.2, tr.z + tr.fz * 3.2);
        ctx.strokeStyle = `rgba(255,230,120,${tr.life / 0.1})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      if (flashSkill > 0) {
        ctx.strokeStyle = `rgba(120,200,255,${flashSkill / 0.2})`;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(hp.x, hp.y, cell * 1.2, 0, Math.PI * 2); ctx.stroke();
      }
      if (sim.heroes) {
        for (const h of sim.heroes) {
          if (!h || h.playerId === sim.hero.playerId) continue;
          const tp = worldToScreen(h.position.x, h.position.z);
          drawPigeon(ctx, tp.x, tp.y, h.yaw || 0, cell * 0.88, h.alive);
          if (h.alive) hpBar(ctx, tp.x, tp.y + cell * 0.5, cell * 0.8, h.hp, h.maxHp);
          ctx.fillStyle = "#d7e6ff";
          ctx.font = `bold ${Math.max(11, cell * 0.24)}px sans-serif`;
          ctx.textAlign = "center";
          ctx.strokeStyle = "rgba(0,0,0,0.6)";
          ctx.lineWidth = 3;
          const nm = "队友";
          ctx.strokeText(nm, tp.x, tp.y - cell * 0.7);
          ctx.fillText(nm, tp.x, tp.y - cell * 0.7);
        }
      }
      drawPigeon(ctx, hp.x, hp.y, aimYaw, cell * 0.92, sim.hero.alive);
      if (sim.hero.alive) hpBar(ctx, hp.x, hp.y + cell * 0.5, cell * 0.85, sim.hero.hp, sim.hero.maxHp);
      drawGhost();
      drawFloaters();
    }
    ctx.restore();
  }

  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "Space") { e.preventDefault(); if (mode === "setup") confirmBase(); else keys["_spaceOnce"] = true; }
    if (e.code === "Enter" && mode === "setup") confirmBase();
    if (e.code === "KeyQ") keys["_skillOnce"] = true;
    if (e.code === "KeyE") toggleShop();
    if (e.code === "KeyB" && shopOpen) buyQueued = true;
    if (e.code === "KeyR") rotateAxis();
    if (e.code === "Escape") { selectedType = selectedType ? 0 : 1; placing = selectedType > 0; }
    if (e.code === "Digit1") { selectedType = 1; placing = true; }
    if (e.code === "Digit2") { selectedType = 2; placing = true; }
    if (e.code === "Digit3") { selectedType = 3; placing = true; }
    if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code)) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });

  function handleCanvasTap() {
    if (mode === "setup") {
      handleSetupPointer("pointerdown", pointerWorld);
      return;
    }
    if (mode !== "play") return;
    if (shopOpen) return;
    const c = cellAtPointer();
    if (!c) return;
    const bid = sim.grid.getBarricadeId(c.x, c.y);
    if (bid > 0 && sim.phase === MatchPhase.Prep && !(placing && selectedStock() > 0)) {
      selectedBarricadeId = bid;
      hint = "已选路障，可按「收回」";
      return;
    }
    if (selectedType <= 0) selectedType = 1;
    const wantPlace = placing || sim.phase === MatchPhase.Prep;
    if (wantPlace && selectedStock() <= 0) { promptBuyFirst(); return; }
    if (placing && selectedStock() > 0) { placeQueued = true; return; }
    if (sim.phase === MatchPhase.Prep && selectedStock() > 0) {
      placing = true;
      placeQueued = true;
      return;
    }
    const en = enemyAtPointer();
    if (en) {
      selectedEnemyId = en.id;
      const def = sim.getEnemyType(en.kind);
      hint = (def ? def.name : "敌人") + "　" + enemyRoleLabel(def) + "　生命 " + Math.ceil(en.hp) + "/" + en.maxHp;
      return;
    }
    aimToward(pointerWorld);
    attackQueued = true;
  }

  canvas.addEventListener("mousedown", (e) => {
    pointerWorld = eventToWorld(e.clientX, e.clientY);
    mouseOnCanvas = true;
    if (e.button === 2) { skillQueued = true; e.preventDefault(); return; }
    handleCanvasTap();
  });
  canvas.addEventListener("mousemove", (e) => {
    pointerWorld = eventToWorld(e.clientX, e.clientY);
    mouseOnCanvas = true;
    if (mode === "setup") handleSetupPointer("mousemove", pointerWorld);
    else if (mode === "play" && !aimStickActive) aimToward(pointerWorld);
  });
  canvas.addEventListener("mouseleave", () => { mouseOnCanvas = false; });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    pointerWorld = eventToWorld(t.clientX, t.clientY);
    handleCanvasTap();
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    pointerWorld = eventToWorld(t.clientX, t.clientY);
    if (mode === "setup") handleSetupPointer("touchmove", pointerWorld);
  }, { passive: false });

  function bindStick(el, knob, onMove, onEnd, state) {
    function pos(clientX, clientY) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = clientX - cx, dy = clientY - cy;
      const max = r.width * 0.36;
      const m = Math.sqrt(dx * dx + dy * dy) || 1;
      if (m > max) { dx = dx / m * max; dy = dy / m * max; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      onMove(dx / max, -dy / max);
    }
    el.addEventListener("pointerdown", (e) => {
      state.active = true; state.id = e.pointerId;
      el.setPointerCapture(e.pointerId);
      pos(e.clientX, e.clientY);
      e.preventDefault();
    });
    el.addEventListener("pointermove", (e) => {
      if (!state.active || e.pointerId !== state.id) return;
      pos(e.clientX, e.clientY);
    });
    const end = () => {
      knob.style.transform = "translate(0,0)";
      state.active = false; state.id = null;
      onEnd();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }
  bindStick(document.getElementById("joy"), document.getElementById("knob"), (x, z) => { moveX = x; moveZ = z; }, () => { moveX = 0; moveZ = 0; }, moveStick);
  bindStick(document.getElementById("aim-joy"), document.getElementById("aim-knob"), (x, z) => {
    aimStickActive = true;
    if (x * x + z * z > 0.04) aimYaw = Math.atan2(x, z);
  }, () => { aimStickActive = false; }, aimStick);

  document.getElementById("controls").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn || mode !== "play") return;
    const act = btn.dataset.act;
    if (act === "atk") attackQueued = true;
    if (act === "skill") skillQueued = true;
    if (act === "place") {
      if (placeButtonShouldQueuePlacement()) return;
      if (placing && selectedStock() > 0 && !shopOpen) {
        placing = false;
        hint = "已退出放置。再点「放置」或库存按钮，然后点地图放下。";
        return;
      }
      if (selectedStock() <= 0) promptBuyFirst();
      else {
        enterPlaceMode(selectedType);
        hint = "点地图放置路障（已选" + selectedTypeName() + " ×" + selectedStock() + "）";
      }
    }
    if (act === "rotate") rotateAxis();
    if (act === "shop") toggleShop();
    if (act === "wave") startQueued = true;
    if (act === "repair") {
      if (sim.phase !== MatchPhase.Prep) {
        showPlaceToast("战斗中不能修理，等休整再修。", 2.4);
        hint = "战斗中不能修理，等休整再修。";
      } else if (!selectedBarricadeId) {
        showPlaceToast("先点选一道受损路障，再按「修理」。", 2.6);
        hint = "先点选一道受损路障，再按「修理」。";
      } else repairQueued = true;
    }
    if (act === "recall") recallQueued = true;
  });
  stockEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-type]");
    if (!btn) return;
    selectedType = Number(btn.dataset.type);
    if (selectedStock() <= 0) promptBuyFirst();
    else enterPlaceMode(selectedType);
  });
  shopEl.addEventListener("click", (e) => {
    if (e.target.closest("#shopClose")) { closeShopPanel(); return; }
    if (e.target.closest("#goPlace")) {
      if (selectedStock() <= 0) {
        showPlaceToast("请先购买一种路障，再去放置。", 2.8);
        hint = "请先购买一种路障，再去放置。";
        return;
      }
      enterPlaceMode(selectedType);
      return;
    }
    const buy = buyFromShopTarget(e.target);
    if (buy) {
      selectedType = buy.typeId;
      buyQueued = true;
    }
  });
  confirmBtn.addEventListener("click", confirmBase);
  overlayEl.addEventListener("click", (e) => {
    const id = e.target.id;
    if (id === "again" || id === "go") beginSetup();
    if (id === "go-create") {
      const nameEl = document.getElementById("player-name");
      lobbyName = (nameEl && nameEl.value.trim()) || "鸽子";
      connectAnd((c) => { setMode("lobby"); c.create(lobbyName); renderLobby(null); });
    }
    if (id === "go-join") {
      const nameEl = document.getElementById("player-name");
      const codeEl = document.getElementById("room-input");
      lobbyName = (nameEl && nameEl.value.trim()) || "鸽子";
      const code = codeEl ? codeEl.value.trim().toUpperCase() : "";
      if (!code) { showPlaceToast("请先输入房间号", 2.2); return; }
      connectAnd((c) => { setMode("lobby"); c.join(code, lobbyName); renderLobby(null); });
    }
    if (id === "copy-code") {
      const code = document.getElementById("room-code");
      if (code) { copyText(code.textContent.trim()); showPlaceToast("房间号已复制", 1.6); }
    }
    if (id === "copy-share") {
      const code = document.getElementById("room-code");
      if (code) { copyText(roomShareText(code.textContent.trim(), PLAY_URL)); showPlaceToast("邀请文案已复制", 1.6); }
    }
    if (id === "toggle-ready" && netClient) {
      const me = (netClient.room && netClient.room.players || []).find((p) => p.id === netClient.playerId);
      netClient.ready(!(me && me.ready));
    }
    if (id === "start-room" && netClient) netClient.start();
    if (id === "leave-room" || id === "back-intro") {
      if (netClient) { netClient.leave(); netClient.close(); }
      online = false;
      showStart();
    }
  });

  function showStart(extra) {
    online = false;
    setMode("intro");
    const mid = mapCenter();
    camX = mid.x; camZ = mid.z;
    const defaultServer = (typeof DEFAULT_MATCH_SERVER === "string" && DEFAULT_MATCH_SERVER) ? DEFAULT_MATCH_SERVER : "";
    overlayEl.innerHTML = `<div class="card start sheet"><div class="sheet-body"><h1>flaked</h1><p class="sub">鸽子守家 · 网页试玩切片</p>` +
      `<p>${SETUP_LOCK_COPY.intro}开局有 <b>${PLAY_STARTING_GOLD}</b> 金币和 <b>${PLAY_STARTING_MATERIALS}</b> 材料。</p>` +
      `<details class="howto"><summary>玩法说明</summary>` +
      `<p>放路障：靠近基地打开商店 → 点路障购买 → 点地图空地放下。商店只在基地附近可用。准备阶段可修理受损路障。</p>` +
      `<p>准备阶段会显示下一波兵种，地图上的黄线是地面来路、青线是飞行来路。提前开波能拿到金币奖励。</p>` +
      `<p>鸽子持枪自动射击：电脑用鼠标控制射击方向，手机用右侧瞄准摇杆。左侧摇杆或 WASD 负责移动。敌人会从基地外围各处出现，注意橙色「来袭」预警。</p>` +
      `<p class="tiny">处决者会砸路障，骨龙会飞过路障。不能把通往基地的路完全封死。击倒或拾取时会出现「鸽了」。</p>` +
      `</details>` +
      (extra ? `<p class="lobby-status">${extra}</p>` : "") +
      `<div class="field-row"><label>昵称</label><input type="text" id="player-name" maxlength="12" value="${lobbyName}" placeholder="鸽子">` +
      `<label>房间号（加入时填写）</label><input type="text" id="room-input" maxlength="8" placeholder="例如 7K3M2P" autocomplete="off">` +
      `<details class="howto"><summary>对局服地址（好友房可选）</summary>` +
      `<label>对局服地址（好友房需要独立服务器）</label><input type="text" id="server-url" placeholder="wss://对局服地址" value="${defaultServer}"></details></div></div>` +
      `<div class="sheet-actions menu-actions">` +
      `<button type="button" id="go" class="go">一人练习</button>` +
      `<button type="button" id="go-create">创建好友房</button>` +
      `<button type="button" id="go-join">加入好友房</button>` +
      `</div></div>`;
    overlayEl.classList.remove("hidden");
  }

  showStart();
  resize();
  updateHud();
  requestAnimationFrame(tick);
})();
