#!/usr/bin/env python3
"""将 6x6 像素风骷髅角色表切成单独 PNG。

原表常带上下黑边，不能按整张图直接等分。本脚本会先检出中间方形内容区，
把浅底Flood成透明，再按角色连通域提取，避免切到邻格的兵器或裁掉越界的手脚。

授权未核前仅作开发占位，不要把输出当作已获授权的发行素材。
源角色表不在这个公开仓库里。不要把原图或切片 PNG 提交进来。
"""
from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    raise SystemExit("需要 Pillow：pip install pillow")

try:
    import numpy as np
except ImportError:
    raise SystemExit("需要 numpy：pip install numpy")

# v1 使用的角色在表中的格子（行、列皆从 0 起，自上而下、从左到右）。
# 对照原表：
#   (0,0) 盾剑士    (0,3) 绿袍弓箭手
#   (2,4) 黑袍斧处决者（砸路障；同表右下角巨像未采用）
#   (5,1) 骨龙（飞行/绕路）
DEFAULT_SLOTS = {
    "shield_swordsman": (0, 0),
    "archer": (0, 3),
    "executioner": (2, 4),
    "bone_dragon": (5, 1),
}

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SHEET = REPO_ROOT / "Assets/_Game/Art/Source/skeleton-roster.jpg"
DEFAULT_OUT = REPO_ROOT / "Assets/StreamingAssets/Enemies"


def detect_content(rgb: np.ndarray, black_th: int = 18):
    black = (rgb[:, :, 0] <= black_th) & (rgb[:, :, 1] <= black_th) & (rgb[:, :, 2] <= black_th)
    ys, xs = np.where(~black)
    if len(xs) == 0:
        raise SystemExit("原表几乎全黑，无法检出角色表区域")
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def flood_key(rgb: np.ndarray, tol: int = 22, grow_tol: int = 28) -> np.ndarray:
    """从画面边缘把浅色底flood为透明，保留描边内的骨骼填色。返回 alpha（255=角色）。"""
    h, w, _ = rgb.shape
    pix = rgb.astype(np.int16)
    edges = np.concatenate([rgb[0, :], rgb[-1, :], rgb[:, 0], rgb[:, -1]])
    bg = np.median(edges, axis=0).astype(np.int16)
    diff = np.abs(pix - bg).sum(axis=2)
    is_bg = diff <= tol
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    def seed(x, y):
        if is_bg[y, x] and not visited[y, x]:
            visited[y, x] = True
            q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)

    while q:
        x, y = q.popleft()
        if x > 0 and is_bg[y, x - 1] and not visited[y, x - 1]:
            visited[y, x - 1] = True
            q.append((x - 1, y))
        if x + 1 < w and is_bg[y, x + 1] and not visited[y, x + 1]:
            visited[y, x + 1] = True
            q.append((x + 1, y))
        if y > 0 and is_bg[y - 1, x] and not visited[y - 1, x]:
            visited[y - 1, x] = True
            q.append((x, y - 1))
        if y + 1 < h and is_bg[y + 1, x] and not visited[y + 1, x]:
            visited[y + 1, x] = True
            q.append((x, y + 1))

    # 沿已透明边缘再吞一圈接近底色的 JPEG 杂边，不进入描线内部。
    ring = np.zeros_like(visited)
    ys, xs = np.where((~visited) & (diff <= grow_tol))
    for x, y in zip(xs.tolist(), ys.tolist()):
        if ((x > 0 and visited[y, x - 1]) or (x + 1 < w and visited[y, x + 1])
                or (y > 0 and visited[y - 1, x]) or (y + 1 < h and visited[y + 1, x])):
            ring[y, x] = True
    visited |= ring
    return np.where(visited, 0, 255).astype(np.uint8)


def label_components(opaque: np.ndarray):
    h, w = opaque.shape
    labels = np.zeros((h, w), dtype=np.int32)
    comps = []
    lid = 0
    for y in range(h):
        for x in range(w):
            if not opaque[y, x] or labels[y, x]:
                continue
            lid += 1
            q = deque([(x, y)])
            labels[y, x] = lid
            area = sx = sy = 0
            minx = maxx = x
            miny = maxy = y
            while q:
                cx, cy = q.popleft()
                area += 1
                sx += cx
                sy += cy
                if cx < minx:
                    minx = cx
                if cy < miny:
                    miny = cy
                if cx > maxx:
                    maxx = cx
                if cy > maxy:
                    maxy = cy
                if cx > 0 and opaque[cy, cx - 1] and labels[cy, cx - 1] == 0:
                    labels[cy, cx - 1] = lid
                    q.append((cx - 1, cy))
                if cx + 1 < w and opaque[cy, cx + 1] and labels[cy, cx + 1] == 0:
                    labels[cy, cx + 1] = lid
                    q.append((cx + 1, cy))
                if cy > 0 and opaque[cy - 1, cx] and labels[cy - 1, cx] == 0:
                    labels[cy - 1, cx] = lid
                    q.append((cx, cy - 1))
                if cy + 1 < h and opaque[cy + 1, cx] and labels[cy + 1, cx] == 0:
                    labels[cy + 1, cx] = lid
                    q.append((cx, cy + 1))
            comps.append({
                "id": lid,
                "area": area,
                "cx": sx / area,
                "cy": sy / area,
                "bbox": (minx, miny, maxx, maxy),
            })
    return labels, comps


def square_bottom_center(rgba: np.ndarray, pad: int = 2) -> np.ndarray:
    h, w, _ = rgba.shape
    side = max(w, h) + pad * 2
    canvas = np.zeros((side, side, 4), dtype=np.uint8)
    dx = (side - w) // 2
    dy = side - h - pad
    canvas[dy:dy + h, dx:dx + w] = rgba
    return canvas


def slice_sheet(sheet: Path, out: Path, cols: int = 6, rows: int = 6, slots=None, min_area: int = 15):
    im = Image.open(sheet).convert("RGB")
    full = np.array(im)
    l, t, r, b = detect_content(full)
    content = full[t:b, l:r]
    ch, cw = content.shape[0], content.shape[1]
    if cw % cols or ch % rows:
        # 仍按整数格子切质心归属；警告但不失败。
        print(f"warning: content {cw}x{ch} is not divisible by {cols}x{rows}")
    cell_w, cell_h = cw // cols, ch // rows
    if cell_w <= 0 or cell_h <= 0:
        raise SystemExit(f"无法按 {cols}x{rows} 切割，内容区为 {cw}x{ch}")

    alpha = flood_key(content)
    rgba = np.dstack([content, alpha])
    labels, comps = label_components(alpha > 0)

    out.mkdir(parents=True, exist_ok=True)
    slots = slots or DEFAULT_SLOTS
    written = []
    for name, (row, col) in slots.items():
        if not (0 <= col < cols and 0 <= row < rows):
            print("skip invalid slot", name, row, col)
            continue
        cell_l, cell_t = col * cell_w, row * cell_h
        cell_r, cell_b = cell_l + cell_w, cell_t + cell_h
        keep = [c["id"] for c in comps
                if c["area"] >= min_area and cell_l <= c["cx"] < cell_r and cell_t <= c["cy"] < cell_b]
        if not keep:
            print("skip empty slot", name, row, col)
            continue
        mask = np.isin(labels, keep)
        ys, xs = np.where(mask)
        minx, maxx = int(xs.min()), int(xs.max())
        miny, maxy = int(ys.min()), int(ys.max())
        region = rgba[miny:maxy + 1, minx:maxx + 1].copy()
        region[~mask[miny:maxy + 1, minx:maxx + 1]] = (0, 0, 0, 0)
        sprite = square_bottom_center(region, pad=2)
        dest = out / f"{name}.png"
        Image.fromarray(sprite).save(dest)
        written.append(dest)
        print(f"wrote {dest} {sprite.shape[1]}x{sprite.shape[0]} from cell ({row},{col}) comps={keep}")
    return written


def main():
    p = argparse.ArgumentParser(description="Slice a 6x6 pixel-art roster (letterbox-aware)")
    p.add_argument("--sheet", default=str(DEFAULT_SHEET))
    p.add_argument("--out", default=str(DEFAULT_OUT))
    p.add_argument("--cols", type=int, default=6)
    p.add_argument("--rows", type=int, default=6)
    args = p.parse_args()
    slice_sheet(Path(args.sheet), Path(args.out), args.cols, args.rows)


if __name__ == "__main__":
    main()
