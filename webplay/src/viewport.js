/** 把布局钉在可见视口上，避免手机浏览器 100vh 高于可视区域。 */

export function computeViewportVars({ innerHeight, visualHeight, visualOffsetTop = 0 }) {
  const layout = Math.max(1, Number(innerHeight) || 1);
  const visual = Math.max(1, Number(visualHeight) || layout);
  const offsetTop = Math.max(0, Number(visualOffsetTop) || 0);
  return {
    vvh: Math.round(visual),
    vvTop: Math.round(offsetTop),
    vvBottom: Math.max(0, Math.round(layout - visual - offsetTop))
  };
}

export function readViewportMetrics(win) {
  const vv = win.visualViewport;
  return {
    innerHeight: win.innerHeight,
    visualHeight: vv && vv.height ? vv.height : win.innerHeight,
    visualOffsetTop: vv && typeof vv.offsetTop === "number" ? vv.offsetTop : 0
  };
}

export function applyViewportVars(root, vars) {
  if (!root || !root.style) return { ...vars, changed: false };
  const next = {
    "--vvh": vars.vvh + "px",
    "--vv-top": vars.vvTop + "px",
    "--vv-bottom": vars.vvBottom + "px"
  };
  let changed = false;
  for (const [key, value] of Object.entries(next)) {
    if (root.style.getPropertyValue(key) !== value) {
      root.style.setProperty(key, value);
      changed = true;
    }
  }
  return { ...vars, changed };
}

export function confirmButtonFitsView({ button, view, chromeBottom = 0 }) {
  if (!button || !view) return false;
  const slack = 1;
  const badgeTop = view.bottom - Math.max(0, chromeBottom);
  return button.top >= view.top - slack
    && button.bottom <= view.bottom + slack
    && button.bottom <= badgeTop + slack
    && button.height >= 44;
}

/** 模拟「100vh 比可见区更高」时，流式底栏 vs 固定可视底栏。 */
export function simulateSetupButtonLayout({
  strategy,
  visualH = 640,
  vhH = 780,
  chromeBottom = 72,
  buttonH = 56,
  copyH = 20,
  padTop = 8
}) {
  const gap = 8;
  const contentAbove = padTop + copyH + gap;
  let buttonTop;
  let buttonBottom;
  if (strategy === "inflow-100vh") {
    const barBottom = vhH;
    buttonBottom = barBottom - chromeBottom;
    buttonTop = buttonBottom - buttonH;
  } else if (strategy === "fixed-visual") {
    const barBottom = visualH;
    buttonBottom = barBottom - chromeBottom;
    buttonTop = buttonBottom - buttonH;
  } else {
    throw new Error("unknown strategy " + strategy);
  }
  const view = { top: 0, bottom: visualH };
  const button = { top: buttonTop, bottom: buttonBottom, height: buttonH };
  return {
    button,
    view,
    visible: confirmButtonFitsView({ button, view, chromeBottom })
  };
}

export function bindViewport(win, opts) {
  const root = (opts && opts.root) || (win.document && win.document.documentElement);
  const onChange = opts && opts.onChange;
  let ticking = false;
  let last = null;
  const run = () => {
    ticking = false;
    const vars = applyViewportVars(root, computeViewportVars(readViewportMetrics(win)));
    const key = vars.vvh + ":" + vars.vvTop + ":" + vars.vvBottom;
    if (last === key && !vars.changed) return vars;
    last = key;
    if (vars.changed && typeof onChange === "function") onChange(vars);
    return vars;
  };
  const sync = () => {
    if (ticking) return last;
    ticking = true;
    if (win.requestAnimationFrame) win.requestAnimationFrame(run);
    else run();
    return last;
  };
  ticking = false;
  run();
  win.addEventListener("resize", sync);
  win.addEventListener("orientationchange", sync);
  if (win.visualViewport) {
    win.visualViewport.addEventListener("resize", sync);
    win.visualViewport.addEventListener("scroll", sync);
  }
  return sync;
}
