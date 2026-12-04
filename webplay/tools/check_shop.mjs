import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  shopCatalogKey, shopViewKey, buildShopHtml, shopRenderPlan,
  beginPendingPurchase, resolvePendingPurchase, isShopPurchaseError,
  buyFromShopTarget
} from "../src/shop_ux.js";
import { afterPurchaseFlow } from "../src/placement_ux.js";

let failed = 0;
function assert(cond, name) {
  if (cond) console.log("ok  " + name);
  else { console.log("FAIL " + name); failed++; }
}

const catalog = [
  { id: 1, name: "标准路障", maxHp: 40, cellLength: 1, goldCost: 20, materialCost: 2 },
  { id: 2, name: "加长路障", maxHp: 60, cellLength: 2, goldCost: 40, materialCost: 4 }
];

function assertBuyOnlyRowLayout(html, name) {
  assert(!/data-craft/.test(html), name + " has no craft hooks");
  assert(!/合成/.test(html), name + " has no 合成 action");
  assert(!/<button[^>]*(data-buy|data-craft)/.test(html), name + " has no separate buy/craft pills");
  assert(!/>买\s*\d+\s*金</.test(html), name + " no longer uses a 买 button");
  const info = html.indexOf('class="goods-info"');
  const price = html.indexOf('class="goods-price"');
  const price20 = html.indexOf("20金");
  const price40 = html.indexOf("40金");
  assert(info >= 0 && price > info, name + " puts the price to the right of the name");
  assert(price20 > price && price40 > price, name + " shows gold prices such as 20金 and 40金");
  assert(/class="goods[^"]*" data-type="1" data-buy="1"/.test(html), name + " makes the whole row a buy target");
}

function mockNode(kind, typeId) {
  const row = {
    dataset: { type: String(typeId), buy: String(typeId) },
    closest(sel) {
      if (sel.includes("#shopClose") || sel.includes("#goPlace")) return null;
      if (sel.includes(".goods")) return this;
      return null;
    }
  };
  if (kind === "row") return row;
  if (kind === "child") {
    return {
      closest(sel) {
        if (sel.includes("#shopClose") || sel.includes("#goPlace")) return null;
        if (sel.includes(".goods")) return row;
        return null;
      }
    };
  }
  if (kind === "close") {
    return {
      closest(sel) { return sel.includes("#shopClose") ? { id: "shopClose" } : null; }
    };
  }
  return {
    closest() { return null; }
  };
}

function testShopRenderDirtiness() {
  const state = { open: true, gold: 80, materials: 4, selectedType: 1, catalog };
  const first = shopRenderPlan(state, "");
  assert(first.rewrite && first.html.includes("data-buy=\"1\"") && first.html.includes("金币 80"), "first open rewrites shop DOM");
  assert(first.html.includes("id=\"goPlace\"") && first.html.includes("id=\"shopClose\""), "shop actions are present");
  assertBuyOnlyRowLayout(first.html, "shop markup");
  const again = shopRenderPlan(state, first.key);
  assert(!again.rewrite && again.html === "", "unchanged gold/materials/type/catalog does not rewrite shop DOM");
  assert(again.key === first.key, "stable view key when shop data is unchanged");

  const writes = [];
  function apply(plan) { if (plan.rewrite) writes.push(plan.html); }
  let key = "";
  for (let i = 0; i < 12; i++) {
    const plan = shopRenderPlan(state, key);
    apply(plan);
    key = plan.key;
  }
  assert(writes.length === 1, "twelve frames of identical shop state only write innerHTML once");

  const goldChanged = shopRenderPlan({ ...state, gold: 60 }, key);
  assert(goldChanged.rewrite && goldChanged.html.includes("金币 60"), "gold change rewrites shop DOM");
  const matChanged = shopRenderPlan({ ...state, gold: 60, materials: 2 }, goldChanged.key);
  assert(matChanged.rewrite && matChanged.html.includes("材料 2"), "material change rewrites shop DOM");
  const typeChanged = shopRenderPlan({ ...state, gold: 60, materials: 2, selectedType: 2 }, matChanged.key);
  assert(typeChanged.rewrite, "selected type change rewrites shop DOM");
  assert(typeChanged.html.includes('class="goods on" data-type="2" data-buy="2"'), "selected type gets the on class");
  const closed = shopRenderPlan({ ...state, open: false }, typeChanged.key);
  assert(!closed.rewrite && closed.key === "closed", "closing the shop does not rewrite hidden DOM");
  const reopened = shopRenderPlan(state, closed.key);
  assert(reopened.rewrite, "reopening after a close with a different view key rewrites shop DOM");

  const force = shopRenderPlan(state, reopened.key, true);
  assert(force.rewrite && force.html.includes("基地商店"), "force flag still rewrites even when the key is unchanged");
  assert(shopViewKey({ open: false, gold: 1 }) === "closed", "closed shop key ignores wallet");
  assert(shopCatalogKey(catalog).includes("1:标准路障"), "catalog key includes type identity");
  assert(buildShopHtml({ ...state, gold: 10 }).includes("poor"), "unaffordable rows stay tappable and are marked poor");
  assert(buildShopHtml({ ...state, gold: 10 }).includes("data-buy=\"1\""), "unaffordable rows can still be bought (server will reject)");
}

function testRowClickBuys() {
  const onRow = buyFromShopTarget(mockNode("row", 1));
  assert(onRow && onRow.buy && onRow.typeId === 1, "clicking the goods row buys that type");
  const onChild = buyFromShopTarget(mockNode("child", 2));
  assert(onChild && onChild.buy && onChild.typeId === 2, "clicking the name or price inside a row still buys");
  assert(buyFromShopTarget(mockNode("close")) === null, "close and footer buttons do not buy");
  assert(buyFromShopTarget(mockNode("empty")) === null, "clicks outside a goods row do not buy");
}

function testOnlinePurchaseResolution() {
  const pendingBuy = beginPendingPurchase({
    kind: "buy", typeId: 1, gold: 80, materials: 4, stock: 0, lastError: ""
  });
  assert(pendingBuy.clearSeen, "pending buy starts armed when lastError was empty");
  const waiting = resolvePendingPurchase(pendingBuy, { gold: 80, materials: 4, stock: [0, 0] }, "");
  assert(!waiting.result && waiting.pending, "snapshot without a stock change stays pending");
  const ok = resolvePendingPurchase(waiting.pending, { gold: 60, materials: 4, stock: [0, 1] }, "");
  assert(ok.result && ok.result.ok && !ok.pending, "successful buy snapshot closes pending and reports ok");
  const okFlow = afterPurchaseFlow(ok.result.ok, ok.result.lastError, "标准路障", 1);
  assert(okFlow.closeShop && okFlow.placing, "successful online buy still closes shop and enters placement");

  const failPending = beginPendingPurchase({
    kind: "buy", typeId: 1, gold: 10, materials: 4, stock: 0, lastError: ""
  });
  const fail = resolvePendingPurchase(failPending, { gold: 10, materials: 4, stock: [0, 0] }, "金币不足");
  assert(fail.result && !fail.result.ok && fail.result.lastError === "金币不足" && !fail.pending, "failed buy snapshot applies the shop error");
  const failFlow = afterPurchaseFlow(fail.result.ok, fail.result.lastError, "标准路障", 0);
  assert(!failFlow.closeShop && !failFlow.placing && failFlow.toast.includes("金币不足"), "failed buy keeps the shop open and shows a prompt");

  const stale = beginPendingPurchase({
    kind: "buy", typeId: 1, gold: 10, materials: 4, stock: 0, lastError: "金币不足"
  });
  assert(!stale.clearSeen, "stale shop error does not immediately arm failure");
  const stillStale = resolvePendingPurchase(stale, { gold: 10, materials: 4, stock: [0, 0] }, "金币不足");
  assert(!stillStale.result && stillStale.pending, "same leftover shop error is not treated as a new failure");
  const cleared = resolvePendingPurchase(stillStale.pending, { gold: 10, materials: 4, stock: [0, 0] }, "");
  assert(!cleared.result && cleared.pending && cleared.pending.clearSeen, "empty lastError arms the pending purchase");
  const laterFail = resolvePendingPurchase(cleared.pending, { gold: 10, materials: 4, stock: [0, 0] }, "金币不足");
  assert(laterFail.result && !laterFail.result.ok && laterFail.result.lastError === "金币不足", "shop error after a clear is a failed buy");

  const placeErr = resolvePendingPurchase(
    beginPendingPurchase({ kind: "buy", typeId: 1, gold: 80, materials: 4, stock: 0, lastError: "" }),
    { gold: 80, materials: 4, stock: [0, 0] },
    "这里不能放置"
  );
  assert(!placeErr.result && placeErr.pending, "non-shop lastError does not resolve a pending purchase");
  assert(isShopPurchaseError("请回到基地商店") && !isShopPurchaseError("金币不足，修理需要 5 金"), "shop error matcher is exact");
}

function assertRenderShopGuarded(source, label) {
  const start = source.indexOf("function renderShop");
  assert(start >= 0, label + " defines renderShop");
  if (start < 0) return;
  const slice = source.slice(start, start + 1400);
  const planUse = slice.indexOf("shopRenderPlan");
  const htmlWrite = slice.indexOf("innerHTML");
  assert(planUse >= 0, label + " consults shopRenderPlan before writing shop DOM");
  assert(htmlWrite >= 0 && planUse < htmlWrite, label + " checks the rewrite plan before assigning shop innerHTML");
  assert(/if\s*\(\s*!plan\.rewrite\s*\)\s*return/.test(slice), label + " skips innerHTML when the shop view is unchanged");
}

function testSourceAndBuiltDoNotRebuildEveryFrame() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const src = fs.readFileSync(path.join(root, "src", "ui.js"), "utf8");
  assertRenderShopGuarded(src, "src/ui.js");
  assert(!/if\s*\(\s*shopOpen\s*&&\s*!sim\.shopAvailable[\s\S]{0,200}intent\.moveX\s*=\s*0/.test(src), "shop being open does not zero movement");
  assert(src.includes("底部货架商店不再锁移动"), "shop movement remains unlocked");
  assert(src.includes("resolvePendingPurchase"), "online snapshots resolve pending purchases");
  assert(src.includes("buyFromShopTarget"), "shop clicks go through buyFromShopTarget");
  assert(!/craftQueued\s*=\s*true/.test(src), "shop UI does not queue craft intents");
  assert(!/KeyC.*\n.*craftQueued/.test(src), "KeyC no longer crafts from the shop");

  const built = path.join(root, "dist", "index.html");
  if (!fs.existsSync(built)) {
    assert(false, "dist/index.html exists for shop rebuild check");
    return;
  }
  const html = fs.readFileSync(built, "utf8");
  assertRenderShopGuarded(html, "dist/index.html");
  const tickAt = html.indexOf("function tick");
  const tickSlice = tickAt >= 0 ? html.slice(tickAt, tickAt + 5000) : "";
  assert(tickSlice.includes("if (shopOpen) renderShop()"), "tick still refreshes an open shop");
  assert(html.includes("shopRenderPlan") && html.includes("beginPendingPurchase"), "built page includes shop dirty-check and online purchase helpers");
  assert(html.includes("buyFromShopTarget") && html.includes("goods-price"), "built page uses row click-to-buy with a right-side price");
  assert(!/data-craft/.test(html), "built page has no craft shop hooks");
  assert(!/<button[^>]*>\s*合成/.test(html), "built page has no 合成 buttons");
  const shopFn = html.indexOf("function buildShopHtml");
  const shopEnd = html.indexOf("function shopRenderPlan", shopFn);
  const shopSlice = shopFn >= 0 ? html.slice(shopFn, shopEnd > shopFn ? shopEnd : shopFn + 1200) : "";
  const rowFn = html.indexOf("function buildShopRowHtml");
  const rowSlice = rowFn >= 0 ? html.slice(rowFn, shopFn > rowFn ? shopFn : rowFn + 800) : "";
  assert(shopSlice.includes("buildShopRowHtml") && rowSlice.includes("goods-price") && !/合成/.test(shopSlice + rowSlice), "built shop renderer is buy-only");
}

testShopRenderDirtiness();
testRowClickBuys();
testOnlinePurchaseResolution();
testSourceAndBuiltDoNotRebuildEveryFrame();

if (failed) {
  console.log("FAILED: " + failed);
  process.exit(1);
}
console.log("ALL SHOP TESTS PASSED");
