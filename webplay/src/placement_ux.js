/** 路障放置流程的纯逻辑，供界面和自动化测试共用。 */
export function afterPurchaseFlow(ok, lastError, typeName, stock) {
  if (!ok) {
    const msg = lastError || "购买失败";
    return { closeShop: false, placing: false, hint: msg, toast: msg };
  }
  const name = typeName || "路障";
  return {
    closeShop: true,
    placing: true,
    hint: "点地图放置路障（已选" + name + " ×" + stock + "）",
    toast: "已入手" + name + "，点地图放置路障"
  };
}

export function emptyStockMessage(shopAvailable) {
  return shopAvailable
    ? "库存是 0，请先在商店购买路障。已为你打开商店。"
    : "库存是 0。请先走回基地附近，打开商店购买，再点地图放置。";
}

export function placeButtonShouldQueuePlacement() {
  // 「放置」只进入放置模式并显示预览，真正放下要等玩家点地图。
  return false;
}

export function coachText(state) {
  const name = state.typeName || "路障";
  const stock = state.stock || 0;
  const steps = "放路障：靠近基地开商店 → 点路障购买 → 点地图空地放下。商店只在基地附近可用。";
  let now;
  if (state.shopOpen) now = "商店已打开：先买路障，再点「去放置」。";
  else if (stock <= 0) now = state.shopAvailable ? "还没有路障，点「商店」买一个，再点地图放置。" : "还没有路障。先走回基地附近打开商店。";
  else now = "已选" + name + " ×" + stock + "：现在点地图空地放置。";
  return steps + " " + now;
}

export function rejectedPlacementMessage(lastError) {
  return lastError || "这里不能放置";
}
