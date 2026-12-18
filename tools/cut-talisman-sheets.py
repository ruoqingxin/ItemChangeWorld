"""切出地阶、天阶、仙阶符箓，并把六阶全部 138 张符箓统一为同一尺寸与留白。

源图位于 document/10_最终定位/符箓设计 下：
- 地阶：2 张 3×3 合图，D001–D018
- 天阶：2 张 3×3 合图，T001–T018
- 仙阶：1 张 4×3 合图，S001–S012
- 凡、灵、玄：沿用 assets 内已有贴图，仅重新裁边、缩放、居中

统一规格：画布 296×370，内容区最大 280×350，等比缩放并居中。
所有符箓内容高度统一为 350，上下各留白 10；左右按原比例居中，留白不少于 8。
"""
from __future__ import annotations

import json
import uuid
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "document" / "10_最终定位" / "符箓设计"
OUT = ROOT / "assets" / "ui" / "texture" / "skillBattle" / "realm" / "talisman"
PREVIEW = ROOT / "output" / "talisman"

CANVAS = (296, 370)
CONTENT = (280, 350)
MARGIN_Y = (CANVAS[1] - CONTENT[1]) // 2

SHEETS = [
    ("D", 1, "地阶符箓", "1797580555719_99fdedf1db434e2c8a0bda045eabf8cd.png", [
        "铸锋符", "合璧符", "解甲符", "拔毒符", "催荣符", "盘根符", "玄武符", "易潮符", "封霜符",
    ]),
    ("D", 10, "地阶符箓", "1797580856187_8356671c948148f6a90dd85c5b744876.png", [
        "劫火符", "焚契符", "借阳符", "叠嶂符", "移山符", "陷地符", "嫁祸符", "窃法符", "颠倒符",
    ]),
    ("T", 1, "天阶符箓", "1797583483479_476c9ce6e5544c4691299533e0fa3bab.png", [
        "万剑符", "白虎符", "兵冢符", "长生符", "蛊王符", "建木符", "沧溟符", "寒狱符", "天河符",
    ]),
    ("T", 10, "天阶符箓", "1797584370413_3a2633e19e40497384deda73a86633a8.png", [
        "焚天符", "朱雀符", "燎原符", "不周符", "地脉符", "镇狱符", "天机符", "禁法符", "七星符",
    ]),
    ("S", 1, "仙阶符箓", "1797584254189_991a20131ec4490fafe2c750773da7f7.png", [
        "斩仙符", "开天符", "还魂符", "道果符", "溯光符", "移劫符", "劫尽符", "金乌符",
        "社稷符", "封禅符", "化身符", "归墟符",
    ]),
]


def find_runs(projection: np.ndarray, threshold: int, min_length: int) -> list[tuple[int, int]]:
    """按投影找出连续的内容区间。"""
    runs: list[tuple[int, int]] = []
    start = None
    for index, value in enumerate(projection):
        if value > threshold and start is None:
            start = index
        elif value <= threshold and start is not None:
            if index - start >= min_length:
                runs.append((start, index - 1))
            start = None
    if start is not None and len(projection) - start >= min_length:
        runs.append((start, len(projection) - 1))
    return runs


def split_bounds(runs: list[tuple[int, int]], length: int) -> list[tuple[int, int]]:
    """用相邻内容区间的中点作为切分边界，避免把邻格光晕带进来。"""
    bounds = []
    for index, (start, end) in enumerate(runs):
        left = 0 if index == 0 else (runs[index - 1][1] + start) // 2
        right = length if index == len(runs) - 1 else (end + runs[index + 1][0]) // 2
        bounds.append((left, right))
    return bounds


def clean_alpha(image: Image.Image) -> Image.Image:
    """清掉低透明度杂点并把透明像素的 RGB 归零，避免缩放时出现黑边。"""
    pixels = np.asarray(image).astype(np.float32).copy()
    alpha = pixels[..., 3]
    pixels[..., 3] = np.clip((alpha - 8.0) * 255.0 / 247.0, 0.0, 255.0)
    pixels[pixels[..., 3] <= 0.5] = 0.0
    return Image.fromarray(np.clip(pixels + 0.5, 0, 255).astype(np.uint8), "RGBA")


def trim(image: Image.Image, threshold: int) -> Image.Image:
    alpha = np.asarray(image)[..., 3]
    ys, xs = np.where(alpha > threshold)
    if not len(xs):
        raise RuntimeError("切图没有有效主体")
    return image.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def resize_premultiplied(image: Image.Image, size: tuple[int, int]) -> Image.Image:
    """在预乘 alpha 空间中缩放，避免透明边缘发黑。"""
    pixels = np.asarray(image).astype(np.float32)
    alpha = pixels[..., 3:4] / 255.0
    premultiplied = np.concatenate([pixels[..., :3] * alpha, pixels[..., 3:4]], axis=-1)
    channel_images = [Image.fromarray(premultiplied[..., index], "F").resize(size, Image.Resampling.LANCZOS) for index in range(4)]
    resized = np.stack([np.asarray(channel, dtype=np.float32) for channel in channel_images], axis=-1)
    out_alpha = np.clip(resized[..., 3:4], 0.0, 255.0)
    rgb = np.zeros_like(resized[..., :3])
    np.divide(resized[..., :3] * 255.0, out_alpha, out=rgb, where=out_alpha > 0.5)
    result = np.concatenate([np.clip(rgb, 0.0, 255.0), out_alpha], axis=-1)
    result[result[..., 3] < 0.5] = 0.0
    return Image.fromarray(np.clip(result + 0.5, 0, 255).astype(np.uint8), "RGBA")


def normalize(crop: Image.Image) -> Image.Image:
    """等比缩放到统一内容区并居中放入固定画布。"""
    scale = min(CONTENT[0] / crop.width, CONTENT[1] / crop.height)
    size = (max(1, round(crop.width * scale)), max(1, round(crop.height * scale)))
    resized = resize_premultiplied(crop, size)
    canvas = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    offset = ((CANVAS[0] - size[0]) // 2, (CANVAS[1] - size[1]) // 2)
    canvas.paste(resized, offset)
    return canvas


def meta_text() -> str:
    data = {
        "uuid": str(uuid.uuid4()),
        "importer": {"textureType": 2, "sRGB": True, "premultiplyAlpha": True},
    }
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def cut_sheet(sheet: dict) -> list[tuple[str, str, Image.Image]]:
    prefix, first, folder, filename, names = sheet
    source = DESIGN / folder / filename
    image = Image.open(source).convert("RGBA")
    alpha = np.asarray(image)[..., 3]
    cols = split_bounds(find_runs((alpha > 100).sum(axis=0), 4, 40), image.width)
    rows = split_bounds(find_runs((alpha > 100).sum(axis=1), 4, 40), image.height)
    expected_cols = 4 if prefix == "S" else 3
    if len(cols) != expected_cols or len(rows) != 3:
        raise RuntimeError(f"{source.name} 网格异常：{len(cols)} 列 × {len(rows)} 行")
    result = []
    index = 0
    for top, bottom in rows:
        for left, right in cols:
            cell = image.crop((left, top, right, bottom))
            crop = clean_alpha(trim(cell, 48))
            code = f"{prefix}{first + index:03d}"
            result.append((code, names[index], normalize(crop)))
            index += 1
    return result


def existing_icons() -> list[tuple[str, Image.Image]]:
    """已有凡、灵、玄符箓：裁掉旧画布留白后重新统一规格。"""
    result = []
    for prefix, count in (("F", 36), ("L", 30), ("X", 24)):
        for number in range(1, count + 1):
            code = f"{prefix}{number:03d}"
            path = OUT / f"{code}.png"
            image = Image.open(path).convert("RGBA")
            result.append((code, normalize(trim(image, 8))))
    return result


def build_preview(icons: list[tuple[str, Image.Image]], path: Path, background: tuple[int, int, int, int], label: bool) -> None:
    cell_w, cell_h = 160, 216
    cols = 10
    rows = (len(icons) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), background)
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 14)
    for index, (code, icon) in enumerate(icons):
        x = (index % cols) * cell_w + (cell_w - 100) // 2
        y = (index // cols) * cell_h + 8
        thumb = icon.resize((100, 125), Image.Resampling.LANCZOS)
        sheet.alpha_composite(thumb, (x, y))
        if label:
            draw.text((x, y + 132), code, font=font, fill=(238, 238, 232, 255))
    sheet.save(path, "PNG", optimize=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    new_icons: list[tuple[str, str, Image.Image]] = []
    for sheet in SHEETS:
        new_icons.extend(cut_sheet(sheet))
    if len(new_icons) != 48:
        raise RuntimeError(f"新切符箓数量异常：{len(new_icons)}")

    # 先写新图与新 meta；已存在的 .meta 一律不覆盖，保住 IDE 分配的 uuid。
    for code, _name, icon in new_icons:
        path = OUT / f"{code}.png"
        icon.save(path, "PNG", optimize=True)
        meta = path.with_suffix(".png.meta")
        if not meta.exists():
            meta.write_text(meta_text(), encoding="utf-8", newline="\n")

    existing = existing_icons()
    for code, icon in existing:
        path = OUT / f"{code}.png"
        icon.save(path, "PNG", optimize=True)
        if not path.with_suffix(".png.meta").exists():
            raise RuntimeError(f"已有符箓缺少 meta：{code}")

    # 汇总校验：全部 138 张同尺寸、同高度、同上下留白，左右居中。
    report = []
    all_icons = sorted(existing + [(code, icon) for code, _name, icon in new_icons], key=lambda row: row[0])
    if len(all_icons) != 138:
        raise RuntimeError(f"符箓总数异常：{len(all_icons)}")
    for code, icon in all_icons:
        if icon.size != CANVAS or icon.mode != "RGBA":
            raise RuntimeError(f"{code} 尺寸异常：{icon.size} {icon.mode}")
        alpha = np.asarray(icon)[..., 3]
        ys, xs = np.where(alpha > 8)
        top, bottom = int(ys.min()), CANVAS[1] - 1 - int(ys.max())
        left, right = int(xs.min()), CANVAS[0] - 1 - int(xs.max())
        # 抗锯齿边缘的最低透明度像素会让 alpha>8 的包围盒比画布内容少 1px，允许 1px 误差。
        if abs(top - MARGIN_Y) > 1 or abs(bottom - MARGIN_Y) > 1 or left < 8 or right < 8 or abs(left - right) > 1:
            raise RuntimeError(f"{code} 留白异常：上{top} 下{bottom} 左{left} 右{right}")
        report.append({"code": code, "top": top, "bottom": bottom, "left": left, "right": right,
                       "content": [int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]})

    build_preview(all_icons, PREVIEW / "preview-dark.png", (32, 34, 38, 255), True)
    build_preview(all_icons, PREVIEW / "preview-light.png", (236, 236, 232, 255), False)
    # 新切 48 张单独一张大预览，便于按编号核对。
    new_sorted = sorted([(code, icon) for code, _name, icon in new_icons], key=lambda row: row[0])
    build_preview(new_sorted, PREVIEW / "preview-new-48.png", (32, 34, 38, 255), True)
    (PREVIEW / "manifest.json").write_text(json.dumps({
        "canvas": list(CANVAS), "content": list(CONTENT), "margin_y": MARGIN_Y,
        "talismans": len(all_icons),
        "new": [{"code": code, "name": name} for code, name, _icon in new_icons],
        "alpha_boxes": report,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    widths = sorted({row["content"][0] for row in report})
    print(f"完成：共 {len(all_icons)} 张，画布 {CANVAS[0]}×{CANVAS[1]}，内容高度 350，上下留白 {MARGIN_Y}，左右留白 8–{min(r['left'] for r in report)}，内容宽度 {widths[0]}–{widths[-1]}")
    for code, name, _icon in new_icons:
        print(code, name)


if __name__ == "__main__":
    main()
