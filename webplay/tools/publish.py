#!/usr/bin/env python3
"""Upload dist/index.html to deed.page. Never prints the token."""
import json, os, secrets, stat, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "dist" / "index.html"
TOKEN_PATH = Path.home() / ".config" / "deed-page" / "token"
SLUG_PATH = Path.home() / ".config" / "deed-page" / "flaked-webplay-slug"

def read_token():
    if TOKEN_PATH.is_file():
        t = TOKEN_PATH.read_text().strip()
        return t or None
    env = os.environ.get("DEEDPAGE_TOKEN") or os.environ.get("DEED_PAGE_TOKEN")
    return env.strip() if env else None

def save_token(tok: str):
    TOKEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    if TOKEN_PATH.exists():
        return "already_present"
    TOKEN_PATH.write_text(tok + "\n")
    TOKEN_PATH.chmod(stat.S_IRUSR | stat.S_IWUSR)
    return "written"

def main():
    if not HTML.is_file():
        print("missing dist/index.html", file=sys.stderr)
        return 1
    body = HTML.read_bytes()
    # refuse unlicensed art
    text = body.decode("utf-8", "ignore")
    if "skeleton-roster" in text or "shield_swordsman.png" in text:
        print("refusing upload: unlicensed art path found", file=sys.stderr)
        return 1
    slug = None
    if SLUG_PATH.is_file():
        slug = SLUG_PATH.read_text().strip() or None
    if not slug:
        slug = "flaked-v1-solo-" + secrets.token_hex(3)
        SLUG_PATH.parent.mkdir(parents=True, exist_ok=True)
        SLUG_PATH.write_text(slug + "\n")
        SLUG_PATH.chmod(stat.S_IRUSR | stat.S_IWUSR)
    url = f"https://deed.page/v1/sites?slug={slug}&ref=flaked-webplay"
    headers = {
        "Content-Type": "text/html; charset=utf-8",
        "X-Client": "flaked-webplay",
        "User-Agent": "flaked-webplay-publish/1.0",
    }
    token = read_token()
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, data=body, method="PUT", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read()
            status = resp.status
    except urllib.error.HTTPError as e:
        raw = e.read()
        print("publish_http_error", e.code, file=sys.stderr)
        # do not print body if it might contain a token; print only safe keys
        try:
            data = json.loads(raw.decode())
            safe = {k: data[k] for k in data if k not in ("token", "agent_hint", "agent_note", "token_note", "next_steps")}
            print(json.dumps(safe, ensure_ascii=False))
        except Exception:
            print("error_body_bytes", len(raw), file=sys.stderr)
        return 1
    data = json.loads(raw.decode())
    if data.get("token"):
        how = save_token(data["token"])
        print("token_saved", how)
    site = data.get("url") or data.get("path_url")
    print("ok", data.get("ok"))
    print("status", status)
    print("slug", data.get("slug") or slug)
    print("site_url", site)
    print("bytes", data.get("bytes"))
    print("files", data.get("files"))
    if site:
        Path("/tmp/flaked-webplay-url.txt").write_text(site + "\n")
    return 0 if data.get("ok") and site else 1

if __name__ == "__main__":
    raise SystemExit(main())
