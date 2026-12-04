import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");

function stripModule(text) {
  return text
    .replace(/^export /gm, "")
    .replace(/^import\s.+\sfrom\s.+;?\s*$/gm, "");
}

const parts = ["sim.js", "placement_ux.js", "shop_ux.js", "authority.js", "net_client.js", "viewport.js", "setup_preview.js", "ui.js"];
let js = "";
for (const name of parts) {
  js += stripModule(fs.readFileSync(path.join(src, name), "utf8")) + "\n";
}
const css = fs.readFileSync(path.join(src, "style.css"), "utf8");
let html = fs.readFileSync(path.join(src, "shell.html"), "utf8");
if (/\bskeleton-roster\b|shield_swordsman\.png|StreamingAssets\/Enemies/.test(js + html)) {
  console.error("refusing to build: unlicensed art path found");
  process.exit(1);
}
const server = process.env.MATCH_SERVER_URL || "";
js = js.replace('const DEFAULT_MATCH_SERVER = "";', "const DEFAULT_MATCH_SERVER = " + JSON.stringify(server) + ";");
html = html.replace("/*__CSS__*/", css).replace("/*__JS__*/", js);
const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, "index.html"), html);
console.log("wrote dist/index.html", fs.statSync(path.join(dist, "index.html")).size, "bytes", "server", server || "(none)");
