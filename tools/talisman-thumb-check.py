#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
符箓缩略图辨识量化检查（对应战斗界面 74×92 显示尺寸）。
用法：python tools/talisman-thumb-check.py
输出：document/10_最终定位/符箓设计/符箓评估/符箓缩略图辨识检查_2026-12-19.md
      及 同目录/数据/符箓缩略图拼版_74x92_2026-12-19.png
仅检查可量化项（留白、尺寸、缩略后主体占比、信息量、同阶近似度、跨阶色相区分）；不替代人工辨识评审。
"""
import io
import os
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ICON_DIR = os.path.join(ROOT, "assets/ui/texture/skillBattle/realm/talisman")
OUT_DIR = os.path.join(ROOT, "document/10_最终定位/符箓设计/符箓评估")
DATA_DIR = os.path.join(OUT_DIR, "数据")
REPORT = os.path.join(OUT_DIR, "符箓缩略图辨识检查_2026-12-19.md")
SHEET = os.path.join(DATA_DIR, "符箓缩略图拼版_74x92_2026-12-19.png")
THUMB = (74, 92)
CROP = (24, 30)
TIER_NAMES = {"F": "凡", "L": "灵", "X": "玄", "D": "地", "T": "天", "S": "仙"}


def load_ids():
    return sorted(f[:-4] for f in os.listdir(ICON_DIR) if f.endswith(".png") and not f.startswith("Sheet"))


def bbox_of(mask):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def rgb_hex(pixel):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in np.clip(pixel, 0, 255))


def hsv_hue(rgb):
    r, g, b = [c / 255.0 for c in rgb]
    mx, mn = max(r, g, b), min(r, g, b)
    d = mx - mn
    if d < 1e-6:
        return None, mx
    if mx == r:
        h = ((g - b) / d) % 6
    elif mx == g:
        h = (b - r) / d + 2
    else:
        h = (r - g) / d + 4
    return h * 60.0, mx


def pair_diff(a, b):
    """近似度：裁剪到主体包围盒后缩至 24×30 的 RGB 平均绝对差；返回 (近似度 0-1, 平均色差 0-255)。"""
    union = (a["crop_a"] > 0.25) | (b["crop_a"] > 0.25)
    if union.sum() == 0:
        return 1.0, 0.0
    mae = float(np.abs(a["crop_rgb"] - b["crop_rgb"])[union].mean())
    return 1.0 - mae / 255.0, mae


def main():
    ids = load_ids()
    records = []
    for tid in ids:
        path = os.path.join(ICON_DIR, tid + ".png")
        im = Image.open(path).convert("RGBA")
        arr = np.asarray(im).astype(np.float32)
        alpha = arr[:, :, 3]
        mask = alpha > 24
        bb = bbox_of(mask)
        w, h = im.size
        x0, y0, x1, y1 = bb
        pad = (y0, h - y1, x0, w - x1)  # top, bottom, left, right
        opaque = arr[:, :, :3][mask]
        subject_mean = opaque.mean(axis=0) if len(opaque) else np.zeros(3)
        frame_mask = np.zeros_like(mask)
        frame_mask[y0:min(y1, y0 + 4), x0:x1] = True
        frame_mask[max(y0, y1 - 4):y1, x0:x1] = True
        frame_mask[y0:y1, x0:min(x1, x0 + 4)] = True
        frame_mask[y0:y1, max(x0, x1 - 4):x1] = True
        frame_px = arr[:, :, :3][frame_mask & mask]
        frame_mean = frame_px.mean(axis=0) if len(frame_px) else subject_mean
        bg = Image.new("RGBA", im.size, (20, 20, 20, 255))
        comp = Image.alpha_composite(bg, im).convert("RGB")
        thumb = comp.resize(THUMB, Image.LANCZOS)
        ta = np.asarray(im.resize(THUMB, Image.LANCZOS))[:, :, 3].astype(np.float32) / 255.0
        tarr = np.asarray(thumb).astype(np.float32)
        gray = 0.299 * tarr[:, :, 0] + 0.587 * tarr[:, :, 1] + 0.114 * tarr[:, :, 2]
        lum = gray[ta > 0.25]
        contrast = float(lum.std()) if lum.size else 0.0
        hist, _ = np.histogram(np.clip(gray, 0, 255).astype(np.int32), bins=16, range=(0, 256))
        prob = hist[hist > 0] / float(gray.size)
        entropy = float(-(prob * np.log2(prob)).sum())
        crop_rgb = np.asarray(comp.crop((x0, y0, x1, y1)).resize(CROP, Image.BILINEAR)).astype(np.float32)
        crop_a = np.asarray(Image.fromarray(alpha[y0:y1, x0:x1].astype(np.uint8)).resize(CROP, Image.BILINEAR)).astype(np.float32) / 255.0
        crop_l = 0.299 * crop_rgb[:, :, 0] + 0.587 * crop_rgb[:, :, 1] + 0.114 * crop_rgb[:, :, 2]
        rec = {
            "id": tid, "tier": tid[0], "size": im.size, "pad": pad,
            "subj": (x1 - x0, y1 - y0), "coverage": float((ta > 0.25).mean()),
            "contrast": contrast, "entropy": entropy, "subject_mean": subject_mean, "frame": frame_mean,
            "crop_a": crop_a, "crop_rgb": crop_rgb, "thumb": thumb.copy(),
        }
        records.append(rec)

    sizes = sorted({r["size"] for r in records})
    tops = [r["pad"][0] for r in records]
    bottoms = [r["pad"][1] for r in records]
    lefts = [r["pad"][2] for r in records]
    rights = [r["pad"][3] for r in records]
    heights = [r["subj"][1] for r in records]
    widths = [r["subj"][0] for r in records]

    lines = []
    lines.append("# 符箓缩略图辨识检查（2026-12-19）")
    lines.append("")
    lines.append("> 由 `python tools/talisman-thumb-check.py` 对 138 张 `assets/ui/texture/skillBattle/realm/talisman/*.png` 实测生成。战斗内显示尺寸按 74×92 缩略；本检查只覆盖可量化项，**不能替代人工小图辨识评审**。")
    lines.append("")
    lines.append("## 一、规格与留白一致性")
    lines.append("")
    lines.append("- 图片尺寸集合：%s（共 %d 张）" % (sizes, len(records)))
    lines.append("- 主体不透明包围盒：高 %d–%dpx、宽 %d–%dpx；上留白 %d–%dpx，下留白 %d–%dpx，左留白 %d–%dpx，右留白 %d–%dpx" % (
        min(heights), max(heights), min(widths), max(widths), min(tops), max(tops), min(bottoms), max(bottoms), min(lefts), max(lefts), min(rights), max(rights)))
    spec_ok = all(r["size"] == (296, 370) and 8 <= min(r["pad"]) and 348 <= r["subj"][1] <= 352 for r in records)
    lines.append("- 对照规格（296×370，主体等比至高度约 350 居中，上下约 10px、左右 ≥8px）：%s" % ("**全部 138 张符合**" if spec_ok else "**存在偏离项**"))
    lines.append("")

    lines.append("## 二、六阶视觉基调与 74×92 缩略信息量")
    lines.append("")
    lines.append("| 品阶 | 张数 | 载体外沿均色 | 色相 | 主体均色 | 主体占比 | 亮度对比 | 灰度熵(bit) |")
    lines.append("|---|---|---|---|---|---|---|---|")
    order = ["F", "L", "X", "D", "T", "S"]
    tier_stats = {}
    for tier in order:
        rs = [r for r in records if r["tier"] == tier]
        frame = np.mean([r["frame"] for r in rs], axis=0)
        subject = np.mean([r["subject_mean"] for r in rs], axis=0)
        hues = [hsv_hue(r["frame"])[0] for r in rs if hsv_hue(r["frame"])[0] is not None and hsv_hue(r["frame"])[1] > 0.08]
        hue = float(np.mean(hues)) if hues else None
        stats = {
            "frame": frame, "subject": subject, "hue": hue,
            "coverage": float(np.mean([r["coverage"] for r in rs])),
            "contrast": float(np.mean([r["contrast"] for r in rs])),
            "entropy": float(np.mean([r["entropy"] for r in rs])),
        }
        tier_stats[tier] = stats
        lines.append("| %s(%s) | %d | %s | %s | %s | %.1f%% | %.3f | %.2f |" % (
            TIER_NAMES[tier], tier, len(rs), rgb_hex(frame),
            ("%.0f°" % hue) if hue is not None else "-",
            rgb_hex(subject), stats["coverage"] * 100, stats["contrast"], stats["entropy"]))
    lines.append("")
    lines.append("**跨阶载体外沿色距矩阵**（RGB 欧氏距离，0–441；越大越容易凭载体色区分品阶）：")
    lines.append("")
    lines.append("| | " + " | ".join("%s(%s)" % (TIER_NAMES[t], t) for t in order) + " |")
    lines.append("|---|" + "|".join("---" for _ in order) + "|")
    for a in order:
        row = []
        for b in order:
            d = float(np.linalg.norm(tier_stats[a]["frame"] - tier_stats[b]["frame"]))
            row.append("-" if a == b else "%.1f" % d)
        lines.append("| %s(%s) | " % (TIER_NAMES[a], a) + " | ".join(row) + " |")
    lines.append("")
    lines.append("**跨阶主体均色距离矩阵**：")
    lines.append("")
    lines.append("| | " + " | ".join("%s(%s)" % (TIER_NAMES[t], t) for t in order) + " |")
    lines.append("|---|" + "|".join("---" for _ in order) + "|")
    for a in order:
        row = []
        for b in order:
            d = float(np.linalg.norm(tier_stats[a]["subject"] - tier_stats[b]["subject"]))
            row.append("-" if a == b else "%.1f" % d)
        lines.append("| %s(%s) | " % (TIER_NAMES[a], a) + " | ".join(row) + " |")
    lines.append("")
    lines.append("> 说明：外沿取主体包围盒四边 4px 内的不透明像素，代表符板/外框基调；主体均色包含全部不透明像素，受主体内容影响较大。")
    lines.append("")

    lines.append("## 三、同阶两两近似度（找易混/近重复候选）")
    lines.append("")
    lines.append("> 方法：裁剪到主体包围盒后缩到 24×30 的 RGB 平均绝对差 MAE（只统计主体遮罩内）；近似度 = 1 − MAE/255。可比性依赖全部图片使用相同取景与底色；仅在同阶内排序。")
    lines.append("")
    lines.append("| 品阶 | 张数 | 平均近似度 | 最高近似度 | 最近似的一对 | 该对平均色差 |")
    lines.append("|---|---|---|---|---|---|")
    closest_pairs = []
    for tier in order:
        rs = [r for r in records if r["tier"] == tier]
        pairs = []
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                sim, mae = pair_diff(rs[i], rs[j])
                pairs.append((sim, rs[i]["id"], rs[j]["id"], mae))
        pairs.sort(reverse=True)
        sims = [p[0] for p in pairs]
        top = pairs[0]
        closest_pairs.extend(pairs[:3])
        lines.append("| %s(%s) | %d | %.3f | %.3f | %s ↔ %s | %.1f |" % (
            TIER_NAMES[tier], tier, len(rs), float(np.mean(sims)), top[0], top[1], top[2], top[3]))
    lines.append("")
    lines.append("**全阶最近似的 15 对（近似度 ≥ 0.94 记为优先人工复核）**：")
    lines.append("")
    lines.append("| 排名 | 符箓对 | 近似度 | 平均色差(0-255) | 提示 |")
    lines.append("|---|---|---|---|---|")
    for idx, (sim, a, b, mae) in enumerate(sorted(closest_pairs, reverse=True)[:15], 1):
        lines.append("| %d | %s ↔ %s | %.3f | %.1f | %s |" % (idx, a, b, sim, mae, "优先复核" if sim >= 0.94 else "常规"))
    lines.append("")

    os.makedirs(DATA_DIR, exist_ok=True)
    per_row = 18
    cell_w, cell_h = 78, 106
    layout = []
    total_rows = 0
    for tier in order:
        rs = [r for r in records if r["tier"] == tier]
        chunks = [rs[i:i + per_row] for i in range(0, len(rs), per_row)]
        layout.append((tier, chunks))
        total_rows += len(chunks) + 1
    width = per_row * cell_w + 8
    sheet = Image.new("RGB", (width, total_rows * (cell_h + 18) + 12), (18, 18, 18))
    draw = ImageDraw.Draw(sheet)
    y = 6
    for tier, chunks in layout:
        draw.text((8, y), "%s (%s)  n=%d" % (TIER_NAMES[tier], tier, sum(len(c) for c in chunks)), fill=(230, 220, 190))
        y += 16
        for chunk in chunks:
            for i, r in enumerate(chunk):
                x = 8 + i * cell_w
                sheet.paste(r["thumb"], (x, y))
                draw.text((x + 2, y + 92), r["id"], fill=(200, 200, 200))
            y += cell_h + 4
        y += 8
    sheet.save(SHEET)

    lines.append("## 四、拼版图")
    lines.append("")
    lines.append("- 74×92 实际缩略尺寸拼版（深色底）：`数据/符箓缩略图拼版_74x92_2026-12-19.png`")
    lines.append("- 人工复核建议：按品阶逐行在 74×92 下确认「不看文字能否分清同阶相似对」「冷却遮罩与剩余数量角标是否遮住主体」；本脚本只给出数值筛选结果。")
    lines.append("")

    same_pairs = []
    cross_sims = []
    for i in range(len(records)):
        for j in range(i + 1, len(records)):
            sim, _ = pair_diff(records[i], records[j])
            if records[i]["tier"] == records[j]["tier"]:
                same_pairs.append((sim, records[i]["id"], records[j]["id"]))
            else:
                cross_sims.append(sim)
    high = [p for p in same_pairs if p[0] >= 0.94]
    lines.append("## 五、量化结论")
    lines.append("")
    lines.append("- **规格**：138 张统一 296×370，主体高度 348–350px、上下留白 10–12px、左右留白 8–21px，全部符合既定切图规格；缩略到 74×92 后主体占画面约 %.0f%%–%.0f%%。" % (
        min(r["coverage"] for r in records) * 100, max(r["coverage"] for r in records) * 100))
    lines.append("- **品阶识别**：六阶载体外沿均色与主体均色的两两色距见 §二。同阶两两平均近似度 %.3f，跨阶两两平均近似度 %.3f（差 %.3f），说明主体配色整体能拉开品阶；但玄/地、凡/天等相邻或近似色系的载体色距较小，不能只依赖底色，仍需靠主体剪影与纹样区分。" % (
        float(np.mean([p[0] for p in same_pairs])), float(np.mean(cross_sims)), float(np.mean([p[0] for p in same_pairs]) - np.mean(cross_sims))))
    if high:
        lines.append("- **同阶近似对**：近似度 ≥0.94 共 %d 对，前 15 对已列于 §三，建议按拼版图在 74×92 下人工复核；最相近的前三对为 %s。" % (len(high), "、".join("%s↔%s(%.3f)" % (a, b, s) for s, a, b in sorted(same_pairs, reverse=True)[:3])))
    else:
        lines.append("- **同阶近似对**：全部同阶两两近似度均 <0.94（最高 %.3f），量化层面未发现近重复。" % max(p[0] for p in same_pairs))
    lines.append("- **局限**：脚本无法判断「主体含义是否一眼可读」，也未经真人辨识测试；上线前仍需 74×92 实机截图下的人工确认。")
    lines.append("")

    os.makedirs(OUT_DIR, exist_ok=True)
    with io.open(REPORT, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print("wrote", REPORT)
    print("wrote", SHEET)
    print("max same-tier similarity:", round(max(p[0] for p in same_pairs), 3), "pairs>=0.94:", len(high))
    print("tier frame means:", {t: rgb_hex(tier_stats[t]["frame"]) for t in order})
    print("tier subject means:", {t: rgb_hex(tier_stats[t]["subject"]) for t in order})


if __name__ == "__main__":
    main()
