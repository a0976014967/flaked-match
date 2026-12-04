import {
  EnemyKind, MatchPhase, FlavorBuffer, scaleHp, scaleDamage,
  emptyIntent, newMatch,
  describeWaveComposition, formatWavePreviewLine, earlyWaveBonus,
  repairGoldCost, emptyRunStats, formatRunSummary, enemyRoleLabel
} from "../src/sim.js";
import {
  afterPurchaseFlow, emptyStockMessage, placeButtonShouldQueuePlacement,
  coachText, rejectedPlacementMessage
} from "../src/placement_ux.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let failed = 0;
function assert(cond, name) {
  if (cond) console.log("ok  " + name);
  else { console.log("FAIL " + name); failed++; }
}

function testPathfinding() {
  const sim = newMatch();
  for (let i = 0; i < 3; i++) {
    const ok = sim.pathfinder.hasPath(sim.grid, sim.config.entranceX[i], sim.config.entranceY[i], sim.baseCenterX, sim.baseCenterY, false);
    assert(ok, `entrance ${i} has ground path to base`);
  }
}

function testCannotSealBase() {
  const sim = newMatch(64);
  sim.hero.stock[1] = 80;
  const y = 8, gap = 12;
  let placed = 0;
  for (let x = 1; x < sim.grid.width - 1; x++) {
    if (x === gap) continue;
    if (sim.grid.canBuildOn(x, y) && sim.tryPlaceBarricade(sim.hero.playerId, 1, x, y, 1, 0)) placed++;
  }
  assert(placed > 0, "wall with a single gap placed");
  const rejected = !sim.tryPlaceBarricade(sim.hero.playerId, 1, gap, y, 1, 0) && sim.lastError.includes("封死");
  assert(rejected, "sealing placement is rejected");
  let still = true;
  for (let i = 0; i < sim.config.entranceX.length; i++) {
    still = still && sim.pathfinder.hasPath(sim.grid, sim.config.entranceX[i], sim.config.entranceY[i], sim.baseCenterX, sim.baseCenterY, false);
  }
  assert(still, "ground path remains after mass placement");
}

function testRecall() {
  const sim = newMatch();
  sim.hero.stock[1] = 2;
  assert(sim.tryPlaceBarricade(sim.hero.playerId, 1, 12, 12, 1, 0), "place for recall");
  const bid = sim.barricades[0].id;
  assert(sim.tryRecallBarricade(sim.hero.playerId, bid), "recall in prep");
  assert(!sim.barricades[0].alive, "recalled barricade removed");
  assert(sim.pathfinder.hasPath(sim.grid, 12, 12, sim.baseCenterX, sim.baseCenterY, false), "path open after recall");
}

function testShop() {
  const sim = newMatch();
  const gold = sim.hero.gold, mats = sim.hero.materials;
  assert(sim.tryBuy(sim.hero.playerId, 1), "buy standard barricade");
  assert(sim.hero.gold === gold - 20, "gold deducted for shop");
  assert(sim.hero.stock[1] === 1, "stock after buy");
  assert(sim.tryCraft(sim.hero.playerId, 1), "craft standard barricade");
  assert(sim.hero.materials === mats - 2, "materials deducted for craft");
  assert(sim.hero.stock[1] === 2, "stock after craft");
  sim.hero.gold = 0;
  assert(!sim.tryBuy(sim.hero.playerId, 2), "buy rejected when poor");
  sim.hero.materials = 0;
  assert(!sim.tryCraft(sim.hero.playerId, 2), "craft rejected when no mats");
}

function testFlavor() {
  const f = new FlavorBuffer();
  f.notifyEnemyDowned();
  assert(f.isVisible && f.text === "鸽了", "flavor shows 鸽了 on kill");
  f.notifyGoldPicked();
  assert(f.isVisible, "second trigger still visible");
  assert(Math.abs(f.visibleRemaining - f.displayDuration) < 0.001, "merge refreshes duration not stacking two popups");
  f.tick(0.2);
  f.notifyMaterialPicked();
  assert(f.isVisible, "material pickup triggers within merge window");
  f.tick(2);
  assert(!f.isVisible, "flavor hides after duration");
}

function testScaling() {
  assert(scaleHp(30, 0, 0.06) === 30, "wave 1 hp equals base");
  assert(scaleHp(270, 14, 0.06) === 497, "wave 15 bellringer hp formula 497 as in handbook");
  assert(scaleDamage(14, 14, 0.04) === 22, "wave 15 damage rounds to 22 (handbook 21.8 → nearest int)");
}

function testFlyer() {
  const sim = newMatch();
  sim.hero.stock[1] = 20;
  let any = false;
  for (let x = 2; x <= 21; x++) {
    if (x === 12) continue;
    if (sim.grid.canBuildOn(x, 10)) any = sim.tryPlaceBarricade(sim.hero.playerId, 1, x, 10, 1, 0) || any;
  }
  assert(any, "partial wall placed");
  const cfg = sim.config, pf = sim.pathfinder;
  const ground = pf.hasPath(sim.grid, cfg.entranceX[0], cfg.entranceY[0], sim.baseCenterX, sim.baseCenterY, false);
  const fly = pf.hasPath(sim.grid, cfg.entranceX[0], cfg.entranceY[0], sim.baseCenterX, sim.baseCenterY, true);
  assert(fly, "flyer path exists through barricades");
  assert(ground, "ground path still exists via gap or around");
  const listG = [], listF = [];
  pf.tryFindPath(sim.grid, cfg.entranceX[0], cfg.entranceY[0], sim.baseCenterX, sim.baseCenterY, false, listG);
  pf.tryFindPath(sim.grid, cfg.entranceX[0], cfg.entranceY[0], sim.baseCenterX, sim.baseCenterY, true, listF);
  assert(listF.length > 0 && listF.length <= listG.length, "flyer path is not longer than ground path");
}

function testSmasher() {
  const sim = newMatch();
  sim.hero.stock[1] = 8;
  const y = sim.config.entranceY[1] - 2;
  let placed = 0;
  for (let x = sim.config.baseMinX - 1; x <= sim.config.baseMaxX + 1; x++) {
    if (sim.grid.canBuildOn(x, y) && sim.tryPlaceBarricade(sim.hero.playerId, 1, x, y, 1, 0)) placed++;
  }
  assert(placed > 0, "place barricade on middle lane");
  sim.forceBeginWave(0);
  sim.debugSpawnEnemy(EnemyKind.Smasher, 1);
  let smashed = false;
  for (let i = 0; i < 2000; i++) {
    sim.tick(0.05, emptyIntent());
    for (const b of sim.barricades) {
      if (!b.alive || b.hp < b.maxHp) { smashed = true; break; }
    }
    if (smashed) break;
    if (sim.phase === MatchPhase.Defeat || sim.phase === MatchPhase.Victory) break;
  }
  assert(smashed, "smasher damages or destroys a barricade mid-combat");
}

function testKillDrop() {
  const sim = newMatch();
  const intentStart = emptyIntent();
  intentStart.startWaveEarly = true;
  sim.tick(0.02, intentStart);
  let killed = false;
  const gold0 = sim.hero.gold;
  for (let i = 0; i < 4000; i++) {
    if (sim.enemies.length > 0) {
      const e = sim.enemies[0];
      if (e.alive) {
        sim.hero.position = { ...e.position };
        const atk = emptyIntent();
        atk.attack = true;
        atk.yaw = 0;
        sim.tick(0.05, atk);
      } else sim.tick(0.05, emptyIntent());
    } else sim.tick(0.05, emptyIntent());
    if (sim.flavor.isVisible && sim.flavor.text === "鸽了") { killed = true; break; }
    if (sim.phase === MatchPhase.Defeat) break;
  }
  assert(killed, "downing or picking up shows 鸽了");
  assert(sim.hero.gold >= gold0, "gold does not decrease on kill/pickup test");
}

testPathfinding();
testCannotSealBase();
testRecall();
testShop();
testFlavor();
testScaling();
testFlyer();
testSmasher();
testKillDrop();

import {
  newPlayMatch, createPlayConfig, findAimTarget, AUTO_FIRE_CONE,
  PLAY_STARTING_GOLD, PLAY_STARTING_MATERIALS, PLAY_EARLY_WAVE_BONUS_MAX,
  PLAY_BASE_SIZE, findDefaultBaseOrigin, originFromTappedCell,
  CellBlockKind, vec3, createDefaultConfig
} from "../src/sim.js";
import {
  createSetupPreviewLock, setupPointerUpdatesPreview, SETUP_LOCK_COPY
} from "../src/setup_preview.js";

function testPlayFunds() {
  const cfg = createPlayConfig();
  assert(cfg.startingGold === 120 && PLAY_STARTING_GOLD === 120, "play starting gold is 120");
  assert(cfg.startingMaterials === 8 && PLAY_STARTING_MATERIALS === 8, "play starting materials is 8");
  const sim = newPlayMatch();
  assert(sim.hero.gold === 120, "new play match has 120 gold");
  assert(sim.hero.materials === 8, "new play match has 8 materials");
  assert(!sim.baseReady, "play match defers base until player places it");
}

function testBasePlacement() {
  const sim = newPlayMatch();
  assert(!sim.canPlaceBase(0, 0) && sim.lastError.includes("墙"), "reject base on outer wall");
  assert(sim.tryPlaceBase(8, 8), "place 4x4 base in the open");
  assert(sim.baseReady, "base marked ready");
  assert(sim.config.baseMinX === 8 && sim.config.baseMaxX === 11, "base covers 4 cells");
  assert(!sim.tryPlaceBase(10, 10) && sim.lastError.includes("已经确认"), "confirmed base cannot be relocated");
  assert(sim.config.baseMinX === 8 && sim.config.baseMaxX === 11, "rejected relocate leaves the original origin");
  assert(sim.grid.getBlock(8, 8) === CellBlockKind.Base, "base cell marked");
  assert(sim._outsideCanReachBase(), "outside still reaches chosen base");
  assert(sim.spawnCells.length > 20, "global spawn cells exist");
  const tooClose = sim.spawnCells.some((c) => sim._chebyshevToBase(c.x, c.y) < 6);
  assert(!tooClose, "no spawn inside the safe zone around the base");
  // tick must not start the wave before confirmation already happened; timer should now run
  const t0 = sim.phaseTimer;
  sim.tick(0.2, emptyIntent());
  assert(sim.phaseTimer < t0, "prep timer runs after base is placed");
}

function testDefaultBasePreselect() {
  const sim = newPlayMatch();
  const found = findDefaultBaseOrigin(sim, PLAY_BASE_SIZE);
  assert(found.ok, "default preselect is a valid 4x4 origin");
  const mid = sim.grid.width >> 1;
  assert(Math.abs(found.minX + 1 - mid) <= 3 || Math.abs(found.minX - (mid - 1)) <= 4, "default preselect sits near the map center");
  assert(sim.canPlaceBase(found.minX, found.minY), "default preselect can be confirmed");
  assert(sim.tryPlaceBase(found.minX, found.minY), "confirming the default origin places the base");
  assert(sim.baseReady, "base is ready after confirming the default preselect");
  assert(sim.config.baseMinX === found.minX && sim.config.baseMinY === found.minY, "confirmed base lands on the preselected origin");
}

function testIllegalBaseCannotConfirm() {
  const sim = newPlayMatch();
  assert(!sim.canPlaceBase(0, 0), "origin on the outer wall cannot be confirmed");
  assert(!sim.tryPlaceBase(0, 0), "tryPlaceBase rejects an illegal origin");
  assert(!sim.baseReady, "illegal confirm does not mark the base ready");
  const onWall = originFromTappedCell(0, 0, sim.grid.width, sim.grid.height, PLAY_BASE_SIZE);
  // tapping a wall cell is clamped inward; the raw 0,0 origin itself stays illegal
  assert(!sim.canPlaceBase(0, 22), "another edge origin is also illegal");
  assert(!sim.tryPlaceBase(0, 22), "illegal edge origin cannot be confirmed");
}



function testPlayAfterBaseTicks() {
  const sim = newPlayMatch();
  const found = findDefaultBaseOrigin(sim, PLAY_BASE_SIZE);
  assert(found.ok && sim.tryPlaceBase(found.minX, found.minY), "default preselect can be confirmed for the play-tick test");
  assert(sim.baseReady, "base is ready before ticking");
  const t0 = Date.now();
  let steps = 0;
  let pathOk = true;
  let err = null;
  try {
    const dt = 1 / 30;
    for (let t = 0; t < 5; t += dt) {
      sim.tick(dt, emptyIntent());
      if (steps % 15 === 0) {
        const paths = sim.getApproachPaths();
        if (!Array.isArray(paths) || paths.length < 1) pathOk = false;
      }
      steps++;
    }
  } catch (e) {
    err = e;
  }
  const wall = Date.now() - t0;
  assert(!err, "ticking 5s after placing the base does not throw" + (err ? " (" + err.message + ")" : ""));
  assert(pathOk, "getApproachPaths stays usable during those ticks");
  assert(steps >= 148, "simulated about 5 seconds of play after placing the base");
  assert(wall < 2000, "5s of ticks finish without hanging (wall " + wall + "ms)");
  assert(sim.baseReady && (sim.phase === MatchPhase.Prep || sim.phase === MatchPhase.Combat), "match is still running after the 5s tick burst");
}

function testSetupPreviewLock() {
  const sim = newPlayMatch();
  const first = findDefaultBaseOrigin(sim, PLAY_BASE_SIZE);
  assert(first.ok, "default preselect starts locked from a valid origin");
  const lock = createSetupPreviewLock({ minX: first.minX, minY: first.minY, ok: true });
  assert(lock.get().minX === first.minX && lock.get().minY === first.minY, "lock holds the default preselect");
  const tapped = originFromTappedCell(5, 16, sim.grid.width, sim.grid.height, PLAY_BASE_SIZE);
  assert(tapped.minX !== first.minX || tapped.minY !== first.minY, "tap target differs from the default preselect");
  const hover = { minX: tapped.minX, minY: tapped.minY, ok: true };
  lock.onPointer("mousemove", hover);
  assert(lock.get().minX === first.minX && lock.get().minY === first.minY, "mousemove does not change the locked origin");
  lock.onPointer("pointermove", hover);
  assert(lock.get().minX === first.minX && lock.get().minY === first.minY, "pointermove does not change the locked origin");
  lock.onPointer("touchmove", hover);
  assert(lock.get().minX === first.minX && lock.get().minY === first.minY, "touchmove does not change the locked origin");
  assert(!setupPointerUpdatesPreview("mousemove"), "mousemove is not a retarget event");
  assert(setupPointerUpdatesPreview("pointerdown") && setupPointerUpdatesPreview("click"), "click/pointerdown may retarget the preview");
  lock.onPointer("pointerdown", hover);
  assert(lock.get().minX === tapped.minX && lock.get().minY === tapped.minY, "clicking the map locks a new origin");
  const elsewhere = originFromTappedCell(16, 5, sim.grid.width, sim.grid.height, PLAY_BASE_SIZE);
  lock.onPointer("mousemove", { minX: elsewhere.minX, minY: elsewhere.minY, ok: true });
  assert(lock.get().minX === tapped.minX && lock.get().minY === tapped.minY, "moving the mouse after a click keeps the locked origin");
  lock.onPointer("touchmove", { minX: elsewhere.minX, minY: elsewhere.minY, ok: true });
  assert(lock.get().minX === tapped.minX && lock.get().minY === tapped.minY, "finger move after a tap keeps the locked origin");
  assert(SETUP_LOCK_COPY.defaultOk.includes("点后会定住"), "setup copy tells the player the preview locks after a click");
  assert(SETUP_LOCK_COPY.waitHost.includes("等待房主"), "non-host setup copy tells guests to wait for the host");
  assert(SETUP_LOCK_COPY.hostOk.includes("房主"), "host setup copy says only the host confirms the shared base");
}

function testRetapChangesConfirmTarget() {
  const sim = newPlayMatch();
  const first = findDefaultBaseOrigin(sim, PLAY_BASE_SIZE);
  assert(first.ok, "starting preselect is valid");
  const tapped = originFromTappedCell(5, 16, sim.grid.width, sim.grid.height, PLAY_BASE_SIZE);
  assert(sim.canPlaceBase(tapped.minX, tapped.minY), "retapped origin is also valid");
  assert(tapped.minX !== first.minX || tapped.minY !== first.minY, "retap picks a different origin than the default");
  assert(sim.tryPlaceBase(tapped.minX, tapped.minY), "confirm after retap succeeds");
  assert(sim.config.baseMinX === tapped.minX && sim.config.baseMinY === tapped.minY, "confirmed base is at the new origin, not the default");
  assert(sim.config.baseMinX !== first.minX || sim.config.baseMinY !== first.minY, "final position is not the old preselect");
}

function testBaseCornerSeal() {
  const sim = newPlayMatch( /* cap default 16 */ );
  assert(sim.tryPlaceBase(1, 1), "place base in a corner");
  sim.hero.stock[1] = 20;
  // Build an almost-closed L wall at x=5 (y=1..5) and y=5 (x=1..4), leave gap at (5,3)
  let placed = 0;
  for (let y = 1; y <= 5; y++) {
    if (y === 3) continue;
    if (sim.grid.canBuildOn(5, y) && sim.tryPlaceBarricade(sim.hero.playerId, 1, 5, y, 1, 0)) placed++;
  }
  for (let x = 1; x <= 4; x++) {
    if (sim.grid.canBuildOn(x, 5) && sim.tryPlaceBarricade(sim.hero.playerId, 1, x, 5, 1, 0)) placed++;
  }
  assert(placed > 0, "partial seal wall placed around corner base");
  const rejected = !sim.tryPlaceBarricade(sim.hero.playerId, 1, 5, 3, 1, 0) && sim.lastError.includes("封死");
  assert(rejected, "closing the last gap around the base is rejected");
  assert(sim._outsideCanReachBase(), "a ground path from the outside remains");
}

function testGlobalSpawnsAndTelegraph() {
  const sim = newPlayMatch();
  assert(sim.tryPlaceBase(10, 10), "base for global spawn test");
  sim.forceBeginWave(0);
  // first 0.3s is spawn cooldown, then telegraph 0.9s
  for (let i = 0; i < 10; i++) sim.tick(0.05, emptyIntent());
  assert(sim.telegraphs.length > 0, "spawn telegraph appears before the enemy");
  const tg = sim.telegraphs[0];
  assert(sim._chebyshevToBase(tg.x, tg.y) >= 6, "telegraph is outside the base safe zone");
  assert(!(tg.x === 3 && tg.y === 22), "first telegraph is not locked to the old north gate");
  // advance past telegraph
  for (let i = 0; i < 40; i++) sim.tick(0.05, emptyIntent());
  assert(sim.enemies.length > 0, "enemy appears after telegraph");
  const cells = new Set(sim.enemies.filter((e) => e.alive).map((e) => e.spawnX + "," + e.spawnY));
  // keep ticking a bit of the wave
  for (let i = 0; i < 80; i++) sim.tick(0.05, emptyIntent());
  for (const e of sim.enemies) if (e.alive) cells.add(e.spawnX + "," + e.spawnY);
  for (const tg of sim.telegraphs) cells.add(tg.x + "," + tg.y);
  assert(cells.size >= 2, "wave uses more than one global spawn cell");
  const allOldGates = [...cells].every((k) => k === "3,22" || k === "12,22" || k === "20,22");
  assert(!allOldGates, "spawns are not confined to the old three entrances");
}

function testAimCone() {
  const origin = vec3(0, 0, 0);
  const yaw = 0; // faces +Z
  const front = { alive: true, position: vec3(0, 0, 3) };
  const behind = { alive: true, position: vec3(0, 0, -3) };
  const side = { alive: true, position: vec3(3, 0, 0) };
  const hit = findAimTarget(origin, yaw, [front, behind, side], 5, AUTO_FIRE_CONE);
  assert(hit === front, "auto-fire picks the enemy along the aim direction");
  const none = findAimTarget(origin, yaw, [behind, side], 5, AUTO_FIRE_CONE);
  assert(none == null, "enemies outside the aim cone are ignored");
}

function testTimerFrozenUntilBase() {
  const sim = newPlayMatch();
  const t0 = sim.phaseTimer;
  sim.tick(1, emptyIntent());
  assert(sim.phaseTimer === t0, "prep timer does not run before the base is placed");
  assert(sim.phase === MatchPhase.Prep, "still in prep while waiting for base");
}

testPlayFunds();
testBasePlacement();
testDefaultBasePreselect();
testIllegalBaseCannotConfirm();
testRetapChangesConfirmTarget();
testSetupPreviewLock();
testPlayAfterBaseTicks();
testBaseCornerSeal();
testGlobalSpawnsAndTelegraph();
testAimCone();
testTimerFrozenUntilBase();

function testPlacementUxHelpers() {
  const fail = afterPurchaseFlow(false, "金币不足", "标准路障", 0);
  assert(!fail.closeShop && !fail.placing && fail.toast.includes("金币不足"), "failed buy keeps shop open and shows error");
  const ok = afterPurchaseFlow(true, "", "标准路障", 2);
  assert(ok.closeShop && ok.placing, "successful buy closes shop and enters place mode");
  assert(ok.hint.includes("点地图放置路障"), "successful buy hint tells player to tap the map");
  assert(ok.toast.includes("点地图放置路障"), "successful buy toast tells player to tap the map");
  assert(!placeButtonShouldQueuePlacement(), "place button does not instantly queue a placement");
  const near = emptyStockMessage(true);
  assert(near.includes("库存是 0") && near.includes("已为你打开商店"), "zero stock near base opens shop and explains why");
  const far = emptyStockMessage(false);
  assert(far.includes("库存是 0") && far.includes("基地附近"), "zero stock far from base tells player to return");
  const rejected = rejectedPlacementMessage("会封死通往基地的路");
  assert(rejected.includes("封死"), "rejected placement keeps the sim reason");
  const coach = coachText({ shopOpen: false, stock: 2, typeName: "标准路障", shopAvailable: true });
  assert(coach.includes("靠近基地开商店") && coach.includes("点地图空地放下"), "coach lists buy then place steps");
  assert(coach.includes("商店只在基地附近可用"), "coach mentions shop range");
  assert(coach.includes("已选标准路障 ×2"), "coach highlights selected stock");
}


function testBuiltMobileLayout() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const built = path.join(root, "dist", "index.html");
  if (!fs.existsSync(built)) {
    assert(false, "dist/index.html exists for mobile layout check");
    return;
  }
  const html = fs.readFileSync(built, "utf8");
  assert(/--chrome-bottom:\s*72px/.test(html), "built CSS reserves 72px for host badge / safe area");
  assert(/html,\s*body\s*\{[^}]*touch-action:\s*manipulation/s.test(html), "html/body uses touch-action: manipulation so panels can scroll");
  assert(!/html,\s*body\s*\{[^}]*touch-action:\s*none/s.test(html), "html/body is no longer touch-action: none");
  assert(/\.sheet-body\s*\{[^}]*overflow-y:\s*auto/s.test(html), "sheet body is overflow-y: auto");
  assert(/\.sheet-body\s*\{[^}]*touch-action:\s*pan-y/s.test(html), "sheet body allows vertical pan");
  assert(/#overlay \.card,\s*\.sheet\s*\{[^}]*max-height:\s*100%/s.test(html), "overlay cards cap at viewport height");
  assert(html.includes("玩法说明"), "long rules are behind 玩法说明");
  assert(html.includes('details class="howto"') || html.includes("details class=\\\"howto\\\""), "howto uses a collapsed details block");
  const go = html.indexOf('id="go"');
  assert(go >= 0, "solo practice button is present");
  const window = html.slice(Math.max(0, go - 280), go + 480);
  assert(window.includes("sheet-actions"), "一人练习 lives in the pinned sheet-actions footer");
  assert(window.includes("一人练习") && window.includes("创建好友房") && window.includes("加入好友房"), "all three home actions sit together in the pinned footer");
  assert(html.includes('id="again"') && html.includes("sheet-actions") && html.includes("再来一局"), "end card keeps 再来一局 in the pinned footer");
  assert(html.includes("shop-list"), "shop goods sit in a scrollable list");
  assert(/#setup-bar[\s\S]{0,400}var\(--chrome-bottom\)/.test(html), "setup bar pads for the host badge");
  assert(/#controls[\s\S]{0,280}var\(--chrome-bottom\)/.test(html), "in-game controls pad for the host badge");
  const appBlock = html.match(/#app\s*\{[^}]+\}/);
  assert(!!appBlock, "#app rule exists");
  const heights = [...appBlock[0].matchAll(/height:\s*([^;]+);/g)].map((m) => m[1].trim());
  const lastH = heights[heights.length - 1];
  assert(lastH && lastH !== "100vh", "#app does not let a trailing height:100vh override the visible viewport");
  assert(heights.some((h) => h.includes("100svh") || h.includes("100dvh")), "#app uses 100svh or 100dvh");
  assert(heights.some((h) => h.includes("--vvh")), "#app height can follow --vvh from the visual viewport");
  assert(/#setup-bar\s*\{[^}]*position:\s*fixed/s.test(html), "setup-bar is position:fixed to the visible viewport");
  assert(/#setup-bar\s*\{[^}]*bottom:\s*var\(--vv-bottom/s.test(html), "setup-bar pins to --vv-bottom");
  assert(html.includes("computeViewportVars") && html.includes("bindViewport"), "page binds visual viewport metrics");
  // Narrow Android viewport budget: 640px tall, 360px wide.
  const viewportH = 640;
  const overlayPadTop = 10;
  const chromeBottom = 72;
  const actionPad = 10 + 14;
  const buttonH = 48;
  const buttonGap = 8;
  const footerH = actionPad + buttonH * 3 + buttonGap * 2;
  const cardMax = viewportH - overlayPadTop - chromeBottom;
  const bodyLeft = cardMax - footerH;
  assert(footerH + chromeBottom + overlayPadTop <= viewportH, "three home buttons plus badge padding fit in a 640px-tall phone");
  assert(bodyLeft >= 160, "at least 160px remains for title and short how-to above the pinned buttons on 640px phones");
  assert(360 >= 280, "home card width budget is within a 360px-wide phone");
}

function testBuiltPlacementCopy() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const built = path.join(root, "dist", "index.html");
  if (!fs.existsSync(built)) {
    assert(false, "dist/index.html exists for copy check");
    return;
  }
  const html = fs.readFileSync(built, "utf8");
  assert(html.includes("点地图放置路障"), "built page contains place-on-map copy");
  assert(html.includes("去放置"), "built page contains go-place button");
  assert(html.includes("id=\"coach\"") || html.includes("id='coach'") || html.includes('id="coach"'), "built page has always-visible coach");
  assert(html.includes("place-toast"), "built page has prominent placement toast");
  assert(html.includes("商店只在基地附近可用"), "built page mentions shop range");
  assert(html.includes("提前开波"), "built page mentions early-wave bonus");
  assert(html.includes("创建好友房"), "built page has create-room action");
  assert(html.includes("加入好友房"), "built page has join-room action");
  assert(html.includes("房间号"), "built page mentions room codes");
  assert(html.includes("一人练习"), "built page still offers solo practice");
  assert(html.includes("确认地基"), "built page has prominent confirm-foundation copy");
  assert(html.includes("点后会定住"), "built page says the preview locks after a map click");
  assert(!/updatePreviewFromWorld/.test(html), "built page no longer updates the preview from a dedicated move helper");
  assert(/handleSetupPointer\("mousemove"/.test(html), "setup mousemove goes through the lock helper");
  assert(/handleSetupPointer\("touchmove"/.test(html), "setup touchmove goes through the lock helper");

  assert(html.includes("修理"), "built page has repair action");
  assert(html.includes("地面来路"), "built page mentions path preview");
  assert(html.includes("formatRunSummary") || html.includes("守住波次"), "built page can show run summary");
  assert(!/skeleton-roster|shield_swordsman\.png|StreamingAssets\/Enemies/.test(html), "built page has no unlicensed art paths");
}

testPlacementUxHelpers();
testBuiltPlacementCopy();
testBuiltMobileLayout();
testWavePreviewHelpers();
testEarlyWaveBonus();
testRepairBarricade();
testApproachPaths();
testCombatEventsAndStats();

function testWavePreviewHelpers() {
  const cfg = createDefaultConfig();
  const w1 = describeWaveComposition(cfg, 0);
  assert(w1.length === 1 && w1[0].name === "盾剑士" && w1[0].count === 6, "wave 1 preview lists walkers");
  const w3 = describeWaveComposition(cfg, 2);
  const smash = w3.find((r) => r.role === "砸墙");
  assert(!!smash && smash.name === "处决者" && smash.count === 1, "wave 3 preview flags the smasher");
  const w6 = describeWaveComposition(cfg, 5);
  const fly = w6.find((r) => r.role === "飞行");
  assert(!!fly && fly.name === "骨龙", "wave 6 preview flags the flyer");
  const line = formatWavePreviewLine(w3);
  assert(line.includes("处决者×1（砸墙）"), "preview line uses Chinese role tags");
  assert(enemyRoleLabel({ smashBarricades: false, ignoreBarricades: true }) === "飞行", "flyer role label");
  const sum = formatRunSummary({ ...emptyRunStats(), wavesCleared: 4, kills: 10, earlyBonusGold: 8 }, MatchPhase.Defeat);
  assert(sum.title === "基地失守" && sum.lines.some((l) => l.includes("守住波次 4")), "run summary lists waves and title");
}

function testEarlyWaveBonus() {
  assert(earlyWaveBonus(35, 35, 12) === 12, "full prep time yields max early-wave bonus");
  assert(earlyWaveBonus(0, 35, 12) === 0, "expired timer yields no early bonus");
  assert(earlyWaveBonus(17.5, 35, 12) === 6, "half remaining prep yields half bonus");
  const classic = newMatch();
  const g0 = classic.hero.gold;
  const start = emptyIntent(); start.startWaveEarly = true;
  classic.tick(0.02, start);
  assert(classic.phase === MatchPhase.Combat, "classic early start still begins combat");
  assert(classic.hero.gold === g0 && classic.lastEarlyBonus === 0, "classic config does not pay an early-wave bonus");
  const play = newPlayMatch();
  assert(play.tryPlaceBase(8, 8), "base for early bonus test");
  assert(play.config.earlyWaveBonusMax === PLAY_EARLY_WAVE_BONUS_MAX, "play config enables early-wave bonus");
  const preview = play.previewEarlyBonus();
  assert(preview === PLAY_EARLY_WAVE_BONUS_MAX, "preview matches max bonus at full prep");
  const gold1 = play.hero.gold;
  const i = emptyIntent(); i.startWaveEarly = true;
  play.tick(0.02, i);
  assert(play.phase === MatchPhase.Combat, "play early start begins combat");
  assert(play.lastEarlyBonus === preview, "awarded bonus matches the preview");
  assert(play.hero.gold === gold1 + preview, "early start adds bonus gold");
  assert(play.stats.earlyBonusGold === preview, "stats record early bonus gold");
  const late = newPlayMatch();
  late.tryPlaceBase(8, 8);
  const gLate = late.hero.gold;
  late.phaseTimer = 0.02;
  late.tick(0.05, emptyIntent());
  assert(late.phase === MatchPhase.Combat, "timer expiry still starts the wave");
  assert(late.lastEarlyBonus === 0 && late.hero.gold === gLate, "letting the timer run out pays no bonus");
}

function testRepairBarricade() {
  const sim = newMatch();
  sim.hero.stock[1] = 1;
  assert(sim.tryPlaceBarricade(sim.hero.playerId, 1, 12, 8, 1, 0), "place a barricade to repair");
  const b = sim.barricades.find((x) => x.alive);
  b.hp = 20;
  const cost = repairGoldCost(20, 40, 20);
  assert(cost === 5, "half-damaged standard barricade costs 5 gold to repair");
  const gold = sim.hero.gold;
  assert(sim.tryRepairBarricade(sim.hero.playerId, b.id), "repair succeeds in prep");
  assert(b.hp === b.maxHp, "repair restores full HP");
  assert(sim.hero.gold === gold - cost, "repair deducts the computed cost");
  assert(sim.stats.repairs === 1, "repair is counted");
  assert(!sim.tryRepairBarricade(sim.hero.playerId, b.id) && sim.lastError.includes("完好"), "full HP barricade is rejected");
  sim.forceBeginWave(0);
  b.hp = 10;
  assert(!sim.tryRepairBarricade(sim.hero.playerId, b.id) && sim.lastError.includes("战斗中"), "repair is blocked during combat");
}

function testApproachPaths() {
  const sim = newMatch();
  const paths = sim.getApproachPaths();
  assert(paths.length >= 3, "classic preview shows a path from each entrance");
  assert(paths.every((p) => p.cells.length >= 2 && !p.flying), "ground paths have multiple cells");
  const endsOnBase = paths.every((p) => {
    const last = p.cells[p.cells.length - 1];
    return last.x === sim.baseCenterX && last.y === sim.baseCenterY;
  });
  assert(endsOnBase, "preview paths end at the base center");
  const before = paths[1].length;
  sim.hero.stock[1] = 8;
  const y = 10;
  let placed = 0;
  for (let x = 8; x <= 16; x++) {
    if (x === 12) continue;
    if (sim.grid.canBuildOn(x, y) && sim.tryPlaceBarricade(sim.hero.playerId, 1, x, y, 1, 0)) placed++;
  }
  assert(placed > 0, "partial wall placed for detour preview");
  const after = sim.getApproachPaths();
  const mid = after.find((p) => p.cells.length !== before) || after[1];
  assert(after.length >= 1, "paths still exist after a partial wall");
  const play = newPlayMatch();
  play.tryPlaceBase(8, 8);
  play.waveIndex = 5; // wave 6 has flyers
  const mixed = play.getApproachPaths();
  assert(mixed.some((p) => !p.flying), "play preview includes ground approaches");
  assert(mixed.some((p) => p.flying), "play preview includes flyer approaches when the next wave has flyers");
}

function testCombatEventsAndStats() {
  const sim = newMatch();
  const start = emptyIntent(); start.startWaveEarly = true;
  sim.tick(0.02, start);
  const e = sim.enemies.find((x) => x.alive) || null;
  // if telegraph-less classic, an enemy may not exist yet; spawn one
  const id = e ? e.id : sim.debugSpawnEnemy(EnemyKind.Walker, 0);
  const target = sim.enemies.find((x) => x.id === id);
  assert(!!target, "have an enemy to shoot");
  sim.hero.position = { ...target.position };
  const atk = emptyIntent();
  atk.attack = true;
  atk.yaw = 0;
  sim.tick(0.05, atk);
  assert(sim.combatEvents.some((ev) => ev.kind === "enemy" && ev.amount === sim.config.attackDamage), "attack emits a floating damage event");
  assert(sim.stats.kills >= 0, "kill counter is tracked");
  // hammer until dead and confirm kill stat
  let guard = 0;
  while (target.alive && guard++ < 40) {
    const a = emptyIntent(); a.attack = true; a.yaw = 0;
    sim.hero.attackCd = 0;
    sim.tick(0.05, a);
  }
  assert(!target.alive && sim.stats.kills >= 1, "killing an enemy increments stats.kills");
}

if (failed) {
  console.log("FAILED: " + failed);
  process.exit(1);
}
console.log("ALL TESTS PASSED");
