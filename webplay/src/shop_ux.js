/** 商店面板渲染与联机购买结算的纯逻辑，供界面和自动化测试共用。 */

const SHOP_PURCHASE_ERRORS = new Set([
  "无法购买",
  "请回到基地商店",
  "未知路障",
  "金币不足",
  "无法合成",
  "请回到基地合成",
  "材料不足"
]);

export function isShopPurchaseError(msg) {
  return SHOP_PURCHASE_ERRORS.has(msg || "");
}

export function shopCatalogKey(catalog) {
  return (catalog || []).map((t) =>
    [t.id, t.name, t.maxHp, t.cellLength, t.goldCost, t.materialCost].join(":")
  ).join("|");
}

export function shopViewKey(state) {
  if (!state || !state.open) return "closed";
  return ["open", state.gold | 0, state.materials | 0, state.selectedType | 0, shopCatalogKey(state.catalog)].join("|");
}

function typeLengthHint(type) {
  return type.cellLength > 1 ? "　占 " + type.cellLength + " 格" : "";
}

export function buildShopRowHtml(type, selectedType, gold) {
  const selected = selectedType === type.id ? " on" : "";
  const poor = gold < type.goldCost ? " poor" : "";
  return `<div class="goods${selected}${poor}" data-type="${type.id}" data-buy="${type.id}" role="button">` +
    `<div class="goods-info"><b>${type.name}</b>　生命 ${type.maxHp}${typeLengthHint(type)}</div>` +
    `<div class="goods-price">${type.goldCost}金</div></div>`;
}

export function buildShopHtml(state) {
  const gold = state.gold | 0;
  const materials = state.materials | 0;
  const selectedType = state.selectedType | 0;
  const catalog = state.catalog || [];
  return `<div class="shop-panel"><h3>基地商店</h3><p>金币 ${gold} · 材料 ${materials}</p>` +
    `<div class="shop-list">` +
    catalog.map((t) => buildShopRowHtml(t, selectedType, gold)).join("") +
    `<p class="tiny">点一种路障即可购买。买好后商店会关掉，再点地图空地放下。商店只在基地附近可用。准备阶段点受损路障按「修理」，或按「收回」返还一半花费。</p></div>` +
    `<div class="shop-actions"><button type="button" id="goPlace">去放置</button>` +
    `<button type="button" id="shopClose">关闭商店</button></div></div>`;
}

/** 只有展示数据变化（或强制刷新）时才重写商店 DOM，避免每帧 innerHTML 打断点击。 */
export function shopRenderPlan(state, prevKey, force) {
  const key = shopViewKey(state);
  if (!state || !state.open) return { key, rewrite: false, html: "" };
  const rewrite = !!force || key !== prevKey;
  return { key, rewrite, html: rewrite ? buildShopHtml(state) : "" };
}

/** 点整行就购买，不需要再点单独的「买」按钮；商店不再提供合成。 */
export function buyFromShopTarget(target) {
  if (!target || typeof target.closest !== "function") return null;
  if (target.closest("#shopClose") || target.closest("#goPlace")) return null;
  const row = target.closest(".goods[data-buy], .goods[data-type]");
  if (!row) return null;
  const typeId = Number((row.dataset && (row.dataset.buy || row.dataset.type)) || 0);
  if (!typeId) return null;
  return { typeId, buy: true };
}

export function beginPendingPurchase(info) {
  const src = info || {};
  return {
    kind: src.kind === "craft" ? "craft" : "buy",
    typeId: Number(src.typeId) || 1,
    gold: Number(src.gold) || 0,
    materials: Number(src.materials) || 0,
    stock: Number(src.stock) || 0,
    clearSeen: !(src.lastError || "")
  };
}

/**
 * 根据权威快照判断一笔已发出的购买是否完成。
 * 库存增加视为成功；在已经见过空错误之后出现商店错误视为失败。
 * 快照尚未包含该意图时保持 pending。
 */
export function resolvePendingPurchase(pending, hero, lastError) {
  if (!pending) return { pending: null, result: null };
  const stock = (hero && hero.stock && hero.stock[pending.typeId]) || 0;
  if (stock > pending.stock) {
    return { pending: null, result: { ok: true, lastError: "" } };
  }
  const err = lastError || "";
  const next = err ? pending : { ...pending, clearSeen: true };
  if (err && isShopPurchaseError(err) && next.clearSeen) {
    return { pending: null, result: { ok: false, lastError: err } };
  }
  return { pending: next, result: null };
}
