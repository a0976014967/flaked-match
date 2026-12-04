import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  computeViewportVars,
  applyViewportVars,
  confirmButtonFitsView,
  simulateSetupButtonLayout
} from "../src/viewport.js";

let failed = 0;
function assert(cond, name) {
  if (cond) console.log("ok  " + name);
  else { console.log("FAIL " + name); failed++; }
}

const oldInflow = simulateSetupButtonLayout({
  strategy: "inflow-100vh",
  visualH: 640,
  vhH: 780,
  chromeBottom: 72
});
assert(!oldInflow.visible, "in-flow setup bar under a 100vh taller than the visible area is detected as off-screen");
assert(oldInflow.button.bottom > 640, "old 100vh layout puts the confirm button below a 640px visible view");

const fixed = simulateSetupButtonLayout({
  strategy: "fixed-visual",
  visualH: 640,
  vhH: 780,
  chromeBottom: 72
});
assert(fixed.visible, "fixed-to-visual setup bar keeps the confirm button inside a 640px view even when 100vh is 780");
assert(fixed.button.bottom <= 640 - 72, "confirm button sits above the 72px host badge");

const vars = computeViewportVars({ innerHeight: 780, visualHeight: 640, visualOffsetTop: 0 });
assert(vars.vvh === 640 && vars.vvBottom === 140, "viewport vars record the layout/visual mismatch");

const tight = confirmButtonFitsView({
  button: { top: 500, bottom: 556, height: 56 },
  view: { top: 0, bottom: 640 },
  chromeBottom: 72
});
assert(tight, "a 56px button ending at 556 fits above a 72px badge in a 640 view");
const clipped = confirmButtonFitsView({
  button: { top: 700, bottom: 756, height: 56 },
  view: { top: 0, bottom: 640 },
  chromeBottom: 72
});
assert(!clipped, "a button at y=700 is reported outside the visible rect");

const styleMock = {
  _p: {},
  _writes: 0,
  setProperty(k, v) { this._writes++; this._p[k] = v; },
  getPropertyValue(k) { return this._p[k] || ""; }
};
const vv = computeViewportVars({ innerHeight: 640, visualHeight: 640, visualOffsetTop: 0 });
const root = { style: styleMock };
const firstWrite = applyViewportVars(root, vv);
assert(firstWrite.changed, "first viewport apply writes CSS vars");
const writes = styleMock._writes;
const secondWrite = applyViewportVars(root, vv);
assert(!secondWrite.changed && styleMock._writes === writes, "applying the same viewport vars does not rewrite styles");



await checkInChrome();

if (failed) {
  console.log(failed + " SETUP LAYOUT TESTS FAILED");
  process.exit(1);
}
console.log("ALL SETUP LAYOUT TESTS PASSED");

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

function startStaticServer(dir, port) {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const filePath = path.join(dir, urlPath === "/" ? "index.html" : urlPath);
    if (!filePath.startsWith(dir)) { res.writeHead(403); res.end(); return; }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end("missing"); return; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

async function waitForDevtools(chrome, port, timeoutMs = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch("http://127.0.0.1:" + port + "/json/version");
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("devtools not ready");
}

async function cdpCall(ws, id, method, params) {
  const msg = JSON.stringify({ id, method, params });
  ws.send(msg);
  return new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      let data;
      try { data = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString()); }
      catch (e) { return; }
      if (data.id !== id) return;
      ws.removeEventListener("message", onMsg);
      if (data.error) reject(new Error(method + ": " + JSON.stringify(data.error)));
      else resolve(data.result || {});
    };
    ws.addEventListener("message", onMsg);
  });
}

async function checkInChrome() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const built = path.join(root, "dist", "index.html");
  if (!fs.existsSync(built)) {
    assert(false, "dist/index.html exists for chrome layout check");
    return;
  }
  const chromeBin = process.env.CHROME_BIN || "google-chrome";
  const port = await freePort();
  const dbg = await freePort();
  const server = await startStaticServer(path.join(root, "dist"), port);
  const profile = fs.mkdtempSync("/tmp/flaked-chrome-layout-");
  const chrome = spawn(chromeBin, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--window-size=360,640",
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=" + dbg,
    "--user-data-dir=" + profile,
    "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  chrome.stderr.on("data", (d) => { stderr += d.toString(); });
  try {
    await waitForDevtools(chrome, dbg);
    const tabs = await (await fetch("http://127.0.0.1:" + dbg + "/json/list")).json();
    let target = tabs.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    if (!target) {
      const created = await (await fetch("http://127.0.0.1:" + dbg + "/json/new?about:blank", { method: "PUT" })).json();
      target = created;
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", () => reject(new Error("cdp ws error")));
    });
    await cdpCall(ws, 1, "Runtime.enable", {});
    await cdpCall(ws, 2, "Page.enable", {});
    await cdpCall(ws, 3, "Emulation.setDeviceMetricsOverride", {
      width: 360,
      height: 640,
      deviceScaleFactor: 2,
      mobile: true
    });
    const url = "http://127.0.0.1:" + port + "/?layout=1";
    const nav = cdpCall(ws, 4, "Page.navigate", { url });
    const loaded = new Promise((resolve) => {
      const onMsg = (ev) => {
        let data;
        try { data = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString()); }
        catch (e) { return; }
        if (data.method === "Page.loadEventFired") {
          ws.removeEventListener("message", onMsg);
          resolve();
        }
      };
      ws.addEventListener("message", onMsg);
    });
    await nav;
    await Promise.race([loaded, new Promise((r) => setTimeout(r, 5000))]);
    await cdpCall(ws, 5, "Runtime.evaluate", {
      expression: `new Promise((resolve) => {
        const clickGo = () => {
          const go = document.getElementById("go");
          if (!go) return resolve({ error: "missing go" });
          go.click();
          requestAnimationFrame(() => requestAnimationFrame(() => resolve({ ok: true })));
        };
        if (document.getElementById("go")) clickGo();
        else setTimeout(clickGo, 200);
      })`,
      awaitPromise: true
    });
    await new Promise((r) => setTimeout(r, 250));
    const measureExpr = `(() => {
      const btn = document.getElementById("confirm-base");
      const bar = document.getElementById("setup-bar");
      const app = document.getElementById("app");
      if (!btn || !bar) return { error: "missing confirm button" };
      const r = btn.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      const vv = window.visualViewport;
      const viewTop = vv ? vv.offsetTop : 0;
      const viewH = vv ? vv.height : window.innerHeight;
      const viewBottom = viewTop + viewH;
      const chromeBottom = 72;
      const visible = r.top >= viewTop - 1 && r.bottom <= viewBottom + 1 && r.bottom <= viewBottom - chromeBottom + 1 && r.height >= 44;
      return {
        error: null,
        text: (btn.textContent || "").trim(),
        disabled: !!btn.disabled,
        hidden: bar.classList.contains("hidden") || getComputedStyle(bar).display === "none",
        btn: { top: r.top, bottom: r.bottom, height: r.height, width: r.width },
        bar: { top: br.top, bottom: br.bottom, height: br.height },
        view: { top: viewTop, bottom: viewBottom, height: viewH },
        innerHeight: window.innerHeight,
        appHeight: app ? app.getBoundingClientRect().height : 0,
        vvh: getComputedStyle(document.documentElement).getPropertyValue("--vvh").trim(),
        vvBottom: getComputedStyle(document.documentElement).getPropertyValue("--vv-bottom").trim(),
        setupMode: document.body.classList.contains("setup-mode"),
        visible
      };
    })()`;

    async function measure(id) {
      const res = await cdpCall(ws, id, "Runtime.evaluate", { expression: measureExpr, returnByValue: true });
      return res.result && res.result.value;
    }

    const first = await measure(6);
    if (!first || first.error) {
      assert(false, "chrome reached setup and found 确认地基 (" + ((first && first.error) || "no result") + ")");
    } else {
      assert(first.setupMode && !first.hidden, "chrome entered setup and the setup bar is shown");
      assert(first.text === "确认地基", "confirm button label is 确认地基");
      assert(!first.disabled, "preselected foundation keeps the confirm button enabled");
      assert(first.visible, "confirm button is fully inside the 360x640 visible rect and above the host badge (first layout)");
      assert(first.appHeight <= first.view.height + 2, "app height does not exceed the visible viewport");
    }

    // Make the document taller than the visible view (classic 100vh trap).
    // The confirm button must stay pinned to the visible viewport, not ride the tall document.
    await cdpCall(ws, 7, "Runtime.evaluate", {
      expression: `(() => {
        document.documentElement.style.minHeight = "780px";
        document.body.style.minHeight = "780px";
        window.dispatchEvent(new Event("resize"));
        return true;
      })()`
    });
    await new Promise((r) => setTimeout(r, 200));
    const second = await measure(8);
    if (!second || second.error) {
      assert(false, "chrome still has the confirm button after a 100vh mismatch");
    } else {
      assert(second.visible, "confirm button stays inside the visible rect when 100vh is taller than the visible area");
      assert(second.btn.bottom <= second.view.bottom - 71, "confirm button remains above the 72px badge after the mismatch");
    }

    // Home screen buttons should also stay on-screen in the same short view.
    await cdpCall(ws, 10, "Page.navigate", { url });
    await new Promise((r) => setTimeout(r, 500));
    const home = await cdpCall(ws, 11, "Runtime.evaluate", {
      expression: `(() => {
        const ids = ["go", "go-create", "go-join"];
        const vv = window.visualViewport;
        const viewTop = vv ? vv.offsetTop : 0;
        const viewBottom = viewTop + (vv ? vv.height : window.innerHeight);
        const chromeBottom = 72;
        const items = ids.map((id) => {
          const el = document.getElementById(id);
          if (!el) return { id, missing: true };
          const r = el.getBoundingClientRect();
          return {
            id,
            text: (el.textContent || "").trim(),
            top: r.top,
            bottom: r.bottom,
            height: r.height,
            visible: r.top >= viewTop - 1 && r.bottom <= viewBottom - chromeBottom + 1 && r.height >= 40
          };
        });
        return items;
      })()`,
      returnByValue: true
    });
    const buttons = (home.result && home.result.value) || [];
    const allHome = buttons.length === 3 && buttons.every((b) => b.visible);
    assert(allHome, "home actions 一人练习 / 创建好友房 / 加入好友房 are all visible above the badge on 360x640");

    await cdpCall(ws, 20, "Runtime.evaluate", {
      expression: `new Promise((resolve) => {
        const go = document.getElementById("go");
        if (!go) return resolve({ error: "no go" });
        go.click();
        requestAnimationFrame(() => {
          const btn = document.getElementById("confirm-base");
          if (!btn || btn.disabled) return resolve({ error: "confirm disabled" });
          btn.click();
          requestAnimationFrame(() => requestAnimationFrame(() => resolve({ ok: true })));
        });
      })`,
      awaitPromise: true
    });
    await new Promise((r) => setTimeout(r, 300));
    const play = await cdpCall(ws, 21, "Runtime.evaluate", {
      expression: `(() => {
        const shop = document.getElementById("shop");
        const stage = document.getElementById("stage");
        const vv = window.visualViewport;
        const viewH = vv ? vv.height : window.innerHeight;
        const sr = stage.getBoundingClientRect();
        return {
          playMode: document.body.classList.contains("play-mode"),
          shopHidden: !shop || shop.classList.contains("hidden") || getComputedStyle(shop).display === "none",
          shopPE: shop ? getComputedStyle(shop).pointerEvents : null,
          stageH: sr.height,
          viewH,
          stageVisible: sr.height >= Math.min(240, viewH * 0.34) && sr.top < viewH && sr.bottom > 0
        };
      })()`,
      returnByValue: true
    });
    const playInfo = (play.result && play.result.value) || {};
    assert(playInfo.playMode, "confirming the base enters play mode");
    assert(playInfo.shopHidden, "shop does not auto-open after confirming the base");
    assert(playInfo.stageVisible, "play canvas keeps a usable height after confirming the base (stage " + playInfo.stageH + " / view " + playInfo.viewH + ")");

    await cdpCall(ws, 22, "Runtime.evaluate", {
      expression: `(() => { const btn = document.querySelector('#btns button[data-act="shop"]'); if (btn) btn.click(); return !!btn; })()`,
      returnByValue: true
    });
    await new Promise((r) => setTimeout(r, 250));
    const shopLayout = await cdpCall(ws, 23, "Runtime.evaluate", {
      expression: `(() => {
        const shop = document.getElementById("shop");
        const panel = shop && shop.querySelector(".shop-panel");
        const close = document.getElementById("shopClose");
        const place = document.getElementById("goPlace");
        const stage = document.getElementById("stage");
        const vv = window.visualViewport;
        const viewTop = vv ? vv.offsetTop : 0;
        const viewH = vv ? vv.height : window.innerHeight;
        const viewBottom = viewTop + viewH;
        const chrome = 72;
        function box(el) {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            top: r.top, bottom: r.bottom, height: r.height, width: r.width,
            visible: r.height >= 36 && r.top >= viewTop - 1 && r.bottom <= viewBottom - chrome + 1
          };
        }
        return {
          shopOpen: !!(shop && !shop.classList.contains("hidden")),
          shopPE: shop ? getComputedStyle(shop).pointerEvents : null,
          shopH: shop ? shop.getBoundingClientRect().height : 0,
          shopFullScreen: !!(shop && Math.abs(shop.getBoundingClientRect().height - viewH) < 8 && getComputedStyle(shop).pointerEvents === "auto"),
          panel: box(panel),
          close: box(close),
          goPlace: box(place),
          stageH: stage.getBoundingClientRect().height,
          viewH
        };
      })()`,
      returnByValue: true
    });
    const shopInfo = (shopLayout.result && shopLayout.result.value) || {};
    assert(shopInfo.shopOpen, "tapping 商店 opens the compact shop shelf");
    assert(!shopInfo.shopFullScreen, "open shop is not a full-screen pointer-blocking modal");
    assert(shopInfo.shopPE === "none", "shop overlay lets pointer events fall through to the map");
    assert(shopInfo.close && shopInfo.close.visible, "关闭商店 stays inside the visible rect above the host badge");
    assert(shopInfo.goPlace && shopInfo.goPlace.visible, "去放置 stays inside the visible rect above the host badge");
    assert(shopInfo.panel && shopInfo.panel.height <= shopInfo.viewH * 0.5, "shop shelf stays a compact panel, not a full-screen card");
    assert(shopInfo.stageH >= Math.min(240, shopInfo.viewH * 0.34), "map stays visible while the shop shelf is open");

    ws.close();
  } catch (err) {
    assert(false, "chrome layout check ran (" + err.message + ")");
    if (stderr.trim()) console.log("chrome stderr (truncated):", stderr.slice(-800));
  } finally {
    chrome.kill("SIGKILL");
    server.close();
  }
}
