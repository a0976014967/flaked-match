/** 选地基预览只在点击/点按地图时改选并锁定，指针移动不得改位置。 */

export function setupPointerUpdatesPreview(type) {
  return type === "pointerdown" || type === "mousedown" || type === "touchstart" || type === "click";
}

export function createSetupPreviewLock(initial) {
  let preview = initial ? { ...initial } : null;
  return {
    get() {
      return preview;
    },
    onPointer(type, nextPreview) {
      if (!setupPointerUpdatesPreview(type)) return preview;
      if (nextPreview) preview = { ...nextPreview };
      return preview;
    }
  };
}

export const SETUP_LOCK_COPY = {
  defaultOk: "点地图选定位置（点后会定住），再点「确认地基」。",
  retargetOk: "已改选并定住。再点「确认地基」，或再点地图改位置。",
  intro: "开局已预选并锁定一块 4×4 共享地基。想换位置请点地图空地（点后会定住），再点底部「确认地基」。",
  waitHost: "请等待房主确认全队共用的地基。只有房主可以选择位置并确认。",
  hostOk: "全队共用这块地基，由你（房主）确认。点地图可改选（点后会定住），再点「确认地基」。",
  hostRetarget: "已改选并定住。作为房主再点「确认地基」，或再点地图改位置。"
};
