from __future__ import annotations

import json
import math
import shutil
import uuid
from pathlib import Path

import cv2
import numpy as np
from openpyxl import load_workbook
from PIL import Image, ImageDraw, ImageFont


ITEM_IDS = [127, 128, 129, 130, 131, 132]
NAMES = ["破山斧", "精锻破山斧", "重锻破山斧", "断岩斧", "开岳斧", "辟天斧"]
SOURCE = Path(
    r"C:\Users\Administrator\.trae-cn\attachments\69408b19-7fae-47da-b106-e464209eb9c2_4fcdf5b2-7fad-4ba4-91db-66fc2344a1ce_1797855724742_a3bb6322c21a4b16b11d28e0d4c856b2.png"
)
PROJECT_ROOT = Path(r"E:\NowChange\ItemChangeWorld")
CONFIG_ROOT = Path(r"E:\NowChange\config")
REFERENCE_DIR = PROJECT_ROOT / "art" / "reference" / "equipment" / "poshan-axe"
RUNTIME_DIR = PROJECT_ROOT / "assets" / "ui" / "atlas" / "module" / "equipment"
OUTPUT_DIR = PROJECT_ROOT / "output" / "equipment" / "poshan-axe"
ITEM_BOOK = CONFIG_ROOT / "Datas" / "物品配置表.xlsx"
RUNTIME_SIZE = (196, 308)
MASTER_SIZE = (784, 1232)
ALPHA_FLOOR = 6


def font(size: int):
    return ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", size)


def extract_items(image: Image.Image) -> list[Image.Image]:
    """合图自带透明通道，且下排武器的顶部火焰/天光越过了等分横线，因此按连通域归属六件主体。"""
    pixels = np.array(image.convert("RGBA"))
    alpha = pixels[:, :, 3]
    mask = (alpha > ALPHA_FLOOR).astype(np.uint8)
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(mask, 8)
    components = [
        (label, int(stats[label, cv2.CC_STAT_AREA]), centroids[label])
        for label in range(1, count)
        if stats[label, cv2.CC_STAT_AREA] >= 4
    ]
    components.sort(key=lambda entry: entry[1], reverse=True)
    mains = components[:6]
    if len(mains) != 6 or mains[-1][1] < 20000:
        raise RuntimeError(f"未能识别六个主体，最大连通域：{[(c[0], c[1]) for c in mains]}")
    # 按上排/下排、左中右排序，对应物品表 ID 127-132。
    top = sorted([m for m in mains if m[2][1] < image.height / 2], key=lambda m: m[2][0])
    bottom = sorted([m for m in mains if m[2][1] >= image.height / 2], key=lambda m: m[2][0])
    ordered = top + bottom
    if len(top) != 3 or len(bottom) != 3:
        raise RuntimeError(f"主体行列分布异常：上排 {len(top)}，下排 {len(bottom)}")
    main_labels = [m[0] for m in ordered]
    main_centers = [m[2] for m in ordered]

    assigned = np.zeros_like(labels, dtype=np.uint8)
    for label, area, centroid in components:
        if label in main_labels:
            index = main_labels.index(label)
        else:
            distances = [float(np.hypot(centroid[0] - c[0], centroid[1] - c[1])) for c in main_centers]
            index = int(np.argmin(distances))
        assigned[labels == label] = index + 1

    items: list[Image.Image] = []
    for index in range(6):
        item_mask = assigned == index + 1
        ys, xs = np.where(item_mask)
        if not len(xs):
            raise RuntimeError(f"{ITEM_IDS[index]} 未找到有效主体")
        margin = 16
        left = max(0, int(xs.min()) - margin)
        right = min(image.width, int(xs.max()) + 1 + margin)
        top_y = max(0, int(ys.min()) - margin)
        bottom_y = min(image.height, int(ys.max()) + 1 + margin)
        cell = pixels[top_y:bottom_y, left:right].copy()
        keep = item_mask[top_y:bottom_y, left:right]
        cell[~keep] = 0
        a = cell[:, :, 3].astype(np.float32)
        a = np.where(a > ALPHA_FLOOR, np.clip((a - 4.0) * 255.0 / 250.0, 0, 255), 0.0)
        cell[:, :, 3] = a.astype(np.uint8)
        cell[cell[:, :, 3] == 0, :3] = 0
        items.append(Image.fromarray(cell, mode="RGBA"))
    return items


def zero_transparent_rgb(image: Image.Image) -> Image.Image:
    pixels = np.array(image.convert("RGBA"))
    pixels[pixels[:, :, 3] == 0, :3] = 0
    return Image.fromarray(pixels, mode="RGBA")


def normalize(image: Image.Image, target_angle: float | None = 18) -> tuple[Image.Image, Image.Image, float]:
    pixels = np.array(image.convert("RGBA"))
    alpha = pixels[:, :, 3]
    y, x = np.where(alpha > 8)
    if not len(x):
        raise RuntimeError("切图没有有效主体")
    _, axes = np.linalg.eigh(np.cov(np.stack([x, y])))
    direction = axes[:, -1]
    if direction[1] > 0:
        direction = -direction
    angle = math.degrees(math.atan2(direction[0], -direction[1]))
    padded = Image.new("RGBA", (image.width + 48, image.height + 48), (0, 0, 0, 0))
    padded.alpha_composite(image, (24, 24))
    if target_angle is None:
        rotated = padded
        applied_angle = 0.0
    else:
        applied_angle = angle - target_angle
        rotated = padded.rotate(applied_angle, resample=Image.Resampling.BICUBIC, expand=True)
    bbox = rotated.getchannel("A").getbbox()
    if bbox is None:
        raise RuntimeError("旋转后没有有效主体")
    rotated = rotated.crop(
        (
            max(0, bbox[0] - 8),
            max(0, bbox[1] - 8),
            min(rotated.width, bbox[2] + 8),
            min(rotated.height, bbox[3] + 8),
        )
    )
    cropped_alpha = np.array(rotated.getchannel("A"), dtype=np.float32) / 255.0
    cy, cx = np.where(cropped_alpha > 0.03)
    points = np.column_stack((cx, cy)).astype(np.float32)
    center = points.mean(axis=0)
    _, axes = np.linalg.eigh(np.cov(points.T))
    body_axis = axes[:, -1]
    if np.dot(body_axis, direction) < 0:
        body_axis = -body_axis
    normal = np.array([-body_axis[1], body_axis[0]], dtype=np.float32)
    projections = (points - center) @ body_axis
    lateral = (points - center) @ normal
    axis_center = center + body_axis * ((projections.min() + projections.max()) * 0.5) + normal * np.median(lateral)
    scale = min((MASTER_SIZE[0] - 64) / rotated.width, (MASTER_SIZE[1] - 64) / rotated.height)
    resized = rotated.resize((round(rotated.width * scale), round(rotated.height * scale)), Image.Resampling.LANCZOS)
    master = Image.new("RGBA", MASTER_SIZE, (0, 0, 0, 0))
    scaled_axis_center = axis_center * scale
    # 默认让斧柄主轴居中；带悬浮碎石等侧向特效的武器，将整体夹在画布安全边距内避免裁切。
    paste_x = round(master.width * 0.5 - scaled_axis_center[0])
    paste_x = min(max(paste_x, 16), master.width - resized.width - 16)
    paste_y = (master.height - resized.height) // 2
    master.alpha_composite(resized, (paste_x, paste_y))
    runtime = master.resize(RUNTIME_SIZE, Image.Resampling.LANCZOS)
    return zero_transparent_rgb(master), zero_transparent_rgb(runtime), applied_angle


def save_meta(path: Path):
    path.write_text(
        json.dumps(
            {
                "uuid": str(uuid.uuid4()),
                "importer": {"textureType": 2, "sRGB": True, "premultiplyAlpha": True},
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )


def update_item_config():
    workbook = load_workbook(ITEM_BOOK, data_only=False)
    sheet = workbook["item"]
    rows = {}
    for row in range(1, sheet.max_row + 1):
        item_id = sheet.cell(row, 2).value
        if item_id in ITEM_IDS:
            rows[item_id] = row
    if set(rows) != set(ITEM_IDS):
        raise RuntimeError(f"物品表缺少破山斧 ID：{sorted(set(ITEM_IDS) - set(rows))}")
    for item_id in ITEM_IDS:
        sheet.cell(rows[item_id], 11).value = f"ui/atlas/module/equipment/icon_{item_id}.png"
    workbook.save(ITEM_BOOK)


def create_preview(icons: list[Image.Image]):
    result = Image.new("RGBA", (660, 660), (35, 35, 35, 255))
    draw = ImageDraw.Draw(result)
    for index, icon in enumerate(icons):
        x = (index % 3) * 220 + 12
        y = (index // 3) * 330 + 12
        result.alpha_composite(icon, (x, y))
        draw.text((x + 4, y + 314), f"ID {ITEM_IDS[index]}  {NAMES[index]}", font=font(14), fill="#f0f1ee")
    result.save(OUTPUT_DIR / "preview.png", "PNG", optimize=True)


def create_alpha_check(icons: list[Image.Image]):
    result = Image.new("RGBA", (660, 660), (242, 242, 238, 255))
    for index, icon in enumerate(icons):
        x = (index % 3) * 220 + 12
        y = (index // 3) * 330 + 12
        result.alpha_composite(icon, (x, y))
    result.save(OUTPUT_DIR / "alpha-check.png", "PNG", optimize=True)


def create_compare_qinggang(icons: list[Image.Image]):
    width = 6 * 208 + 12
    height = 2 * 330 + 52
    result = Image.new("RGBA", (width, height), (35, 35, 36, 255))
    draw = ImageDraw.Draw(result)
    draw.text((12, 8), "青钢剑占位（ID 109-114）", font=font(14), fill="#f0f1ee")
    for index in range(6):
        base = Image.open(RUNTIME_DIR / f"icon_{109 + index}.png").convert("RGBA")
        result.alpha_composite(base, (index * 208 + 18, 30))
    draw.text((12, 30 + 330), "破山斧新图（ID 127-132）", font=font(14), fill="#f0f1ee")
    for index, icon in enumerate(icons):
        result.alpha_composite(icon, (index * 208 + 6, 30 + 350))
    result.save(OUTPUT_DIR / "compare-qinggang.png", "PNG", optimize=True)


def main():
    if not SOURCE.exists():
        raise FileNotFoundError(SOURCE)
    REFERENCE_DIR.mkdir(parents=True, exist_ok=True)
    RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SOURCE, REFERENCE_DIR / "source.png")
    image = Image.open(SOURCE).convert("RGBA")
    raw_items = extract_items(image)
    icons = []
    entries = []
    for index, item_id in enumerate(ITEM_IDS):
        source = raw_items[index]
        master, runtime, angle = normalize(source, target_angle=18)
        master_path = REFERENCE_DIR / f"icon_{item_id}.png"
        runtime_path = RUNTIME_DIR / f"icon_{item_id}.png"
        output_path = OUTPUT_DIR / f"icon_{item_id}.png"
        master.save(master_path, "PNG", optimize=True)
        runtime.save(runtime_path, "PNG", optimize=True)
        runtime.save(output_path, "PNG", optimize=True)
        save_meta(runtime_path.with_suffix(".png.meta"))
        shutil.copy2(runtime_path.with_suffix(".png.meta"), OUTPUT_DIR / f"icon_{item_id}.png.meta")
        bbox = runtime.getchannel("A").getbbox()
        if bbox is None or runtime.size != RUNTIME_SIZE:
            raise RuntimeError(f"{item_id} 运行图尺寸或主体为空")
        if bbox[0] <= 0 or bbox[1] <= 0 or bbox[2] >= RUNTIME_SIZE[0] or bbox[3] >= RUNTIME_SIZE[1]:
            raise RuntimeError(f"{item_id} 主体贴边：{bbox}")
        entries.append({
            "id": item_id,
            "name": NAMES[index],
            "runtime_size": list(runtime.size),
            "alpha_bbox": list(bbox),
            "rotation_angle": round(angle, 2),
        })
        icons.append(runtime)
        print(f"{item_id} {NAMES[index]}: runtime={runtime.size}, alpha_bbox={bbox}, angle={angle:.2f}")
    create_preview(icons)
    create_alpha_check(icons)
    create_compare_qinggang(icons)
    (OUTPUT_DIR / "manifest.json").write_text(
        json.dumps(
            {
                "source": str(SOURCE),
                "sheet_size": list(image.size),
                "background": "transparent",
                "items": entries,
                "config_icon_column": "icon",
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    update_item_config()
    print(f"配置已更新：{ITEM_BOOK}")


if __name__ == "__main__":
    main()
