#!/usr/bin/env python3
"""Remove the "豆包AI生成" (Doubao AI) watermark from vocab scene images.

The watermark is a semi-transparent light-gray text pinned to the bottom-right
corner. All images are 800px wide, so its pixel footprint is constant:
right margin ~13px, bottom margin ~9px, size ~124x38.

Two sub-commands:
  detect  Scan images with template matching, print/write the watermarked list.
  fix     Inpaint the watermark out of each image in place (with backup).

Usage:
  python3 tools/remove_doubao_watermark.py detect [--min 0.35] [--out watermarked_images.txt]
  python3 tools/remove_doubao_watermark.py fix [--list watermarked_images.txt] [--dry-run]
  python3 tools/remove_doubao_watermark.py fix --all --min 0.35 [--dry-run]

Notes:
  - fix only overwrites existing .webp files; it never adds new files to images/.
  - originals are copied to tools/../.watermark_backup/ before editing.
  - detection threshold 0.35 was validated visually; below it are mostly false
    positives (bright textures). Review the borderline band before trusting it.
"""
import os
import sys
import json
import argparse

import numpy as np
import cv2
from PIL import Image, ImageFile

ImageFile.LOAD_TRUNCATED_IMAGES = True

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(BASE, "src", "main", "resources", "static", "images")
TEMPLATE = os.path.join(BASE, "tools", "doubao_wm_template.png")
BACKUP_DIR = os.path.join(BASE, ".watermark_backup")

# watermark geometry (pixels), constant because all images are 800 wide
RM, BM = 13, 9          # right / bottom margin of the text block
FIX_X0_FRAC = 650       # left edge of the inpaint box (px from left)
FIX_PAD_TOP, FIX_PAD_BOT = 56, 2  # box vertical extent from bottom


def _load_gray(path):
    return cv2.imread(path, cv2.IMREAD_GRAYSCALE)


def anchor_score(im, tmpl):
    """Template-match score at the fixed bottom-right anchor. ~1 = watermark."""
    th, tw = tmpl.shape
    h, w = im.shape
    x1, y1 = w - RM, h - BM
    x0, y0 = x1 - tw, y1 - th
    if x0 < 0 or y0 < 0:
        return None
    reg = im[y0:y1, x0:x1]
    return float(cv2.matchTemplate(reg, tmpl, cv2.TM_CCOEFF_NORMED)[0, 0])


def inpaint(path, thr=12):
    """Remove watermark pixels in the bottom-right box and return (rgb, mask_px)."""
    im = np.array(Image.open(path).convert("RGB"))
    h, w, _ = im.shape
    x0, x1 = FIX_X0_FRAC, w
    y0, y1 = h - FIX_PAD_TOP, h - FIX_PAD_BOT
    box = im[y0:y1, x0:x1]
    gray = cv2.cvtColor(box, cv2.COLOR_RGB2GRAY)
    bg = cv2.medianBlur(gray, 21).astype(int)
    # the watermark is light text: keep pixels brighter than their local background
    mask = ((gray.astype(int) - bg) > thr).astype(np.uint8) * 255
    mask = cv2.dilate(mask, np.ones((5, 5), np.uint8), iterations=2)
    full = np.zeros((h, w), np.uint8)
    full[y0:y1, x0:x1] = mask
    bgr = cv2.cvtColor(im, cv2.COLOR_RGB2BGR)
    res = cv2.inpaint(bgr, full, 5, cv2.INPAINT_TELEA)
    return cv2.cvtColor(res, cv2.COLOR_BGR2RGB), int((mask > 0).sum())


def _webp_files():
    return sorted(f for f in os.listdir(IMG_DIR) if f.lower().endswith(".webp"))


def cmd_detect(args):
    tmpl = _load_gray(TEMPLATE)
    rows = []
    for f in _webp_files():
        im = _load_gray(os.path.join(IMG_DIR, f))
        if im is None:
            continue
        s = anchor_score(im, tmpl)
        if s is not None:
            rows.append((s, f))
    rows.sort(reverse=True)
    hits = [(s, f) for s, f in rows if s >= args.min]
    if args.out:
        out = args.out if os.path.isabs(args.out) else os.path.join(BASE, args.out)
        with open(out, "w") as fh:
            fh.write("\n".join(n for _, n in hits))
        print(f"wrote {len(hits)} names -> {out}")
    else:
        for s, f in hits:
            print(f"{s:.3f}\t{f}")
        print(f"# {len(hits)} images >= {args.min}")


def cmd_fix(args):
    if args.all:
        names = _webp_files()
        min_thr = args.min
    else:
        list_path = args.list if os.path.isabs(args.list) else os.path.join(BASE, args.list)
        names = [l.strip() for l in open(list_path) if l.strip()]
        min_thr = None

    os.makedirs(BACKUP_DIR, exist_ok=True)
    tmpl = _load_gray(TEMPLATE) if min_thr is not None else None
    done, skipped, zero = 0, 0, []
    for n in names:
        p = os.path.join(IMG_DIR, n)
        if not os.path.exists(p):
            skipped += 1
            continue
        if min_thr is not None:
            g = _load_gray(p)
            s = anchor_score(g, tmpl) if g is not None else None
            if s is None or s < min_thr:
                skipped += 1
                continue
        if args.dry_run:
            print(f"[dry] would fix {n}")
            done += 1
            continue
        import shutil
        shutil.copy2(p, os.path.join(BACKUP_DIR, n))
        out, npx = inpaint(p, thr=args.thr)
        Image.fromarray(out).save(p, "WEBP", quality=90)
        done += 1
        if npx == 0:
            zero.append(n)
    print(f"fixed {done}, skipped {skipped}, zero_mask {len(zero)}")
    if zero:
        print("no watermark pixels found (likely false positives):", ", ".join(zero))


def main():
    ap = argparse.ArgumentParser(description="Remove Doubao watermark from vocab images.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    d = sub.add_parser("detect", help="scan and list watermarked images")
    d.add_argument("--min", type=float, default=0.35, help="anchor score threshold")
    d.add_argument("--out", default=None, help="write names to file (project-relative ok)")

    f = sub.add_parser("fix", help="inpaint watermark out, in place")
    f.add_argument("--list", default="watermarked_images.txt", help="file of names to fix")
    f.add_argument("--all", action="store_true", help="scan all webp and fix those >= --min")
    f.add_argument("--min", type=float, default=0.35, help="with --all: only fix >= this score")
    f.add_argument("--thr", type=int, default=12, help="brightness-above-bg threshold (lower=more aggressive)")
    f.add_argument("--dry-run", action="store_true")

    args = ap.parse_args()
    if args.cmd == "detect":
        cmd_detect(args)
    else:
        cmd_fix(args)


if __name__ == "__main__":
    main()
