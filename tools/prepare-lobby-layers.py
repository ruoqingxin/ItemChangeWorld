"""按云海整景参考图分离背景与 7 座功能建筑，输出可独立叠放的透明精灵与干净底图。

布局坐标统一维护在 tools/lobby-cloudsea-layout.json：
- 建筑 sprite 从 1920x1080 原图按多边形蒙版裁切，像素与原图完全一致，叠回同一位置无拼接缝；
- 背景把建筑区域用两侧环境色插值并柔化去除，成为不含建筑的干净底图；
- 7 个入口：炼丹、炼器、制符、仓库、坊市、秘境入口、图鉴。
"""
import json
import uuid
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
LAYOUT = json.loads((ROOT / "tools/lobby-cloudsea-layout.json").read_text(encoding="utf-8"))
TEXTURES = ROOT / "assets/ui/texture/lobby"
OUT = ROOT / "tmp/lobby-cut"


def save_webp(image, path, rgb=False):
    """保存 WebP，并按 IDE 规格维护 .meta（已存在的 uuid 保持不变）。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, quality=93, method=6)
    meta_path = path.with_suffix(path.suffix + ".meta")
    data = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {"uuid": str(uuid.uuid4())}
    data["importer"] = {
        "textureType": 2,
        "sRGB": True,
        "premultiplyAlpha": True,
        "generateMipmap": False,
    }
    meta_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def polygon_mask(size, points, feather=1.2):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon([tuple(p) for p in points], fill=255)
    return mask.filter(ImageFilter.GaussianBlur(feather)) if feather else mask


def row_inpaint(background, cover):
    """沿每行用区域左右两端的环境色线性插值，先粗略抹掉建筑，再整体柔化。"""
    pixels = background.load()
    width, height = background.size
    mask = cover.load()
    for y in range(height):
        x = 0
        while x < width:
            while x < width and mask[x, y] < 64:
                x += 1
            if x >= width:
                break
            x0 = x
            while x < width and mask[x, y] >= 64:
                x += 1
            x1 = x - 1
            left = pixels[max(0, x0 - 2), y] if x0 > 0 else pixels[min(width - 1, x1 + 2), y]
            right = pixels[min(width - 1, x1 + 2), y] if x1 < width - 1 else left
            span = max(1, x1 - x0)
            for px in range(x0, x1 + 1):
                t = (px - x0) / span
                pixels[px, y] = tuple(int(left[i] * (1 - t) + right[i] * t) for i in range(3))
    # 只对建筑区域反复柔化，让插值色带过渡成干净的云雾/山石底色。
    for radius in (14, 9, 6):
        blurred = background.filter(ImageFilter.GaussianBlur(radius))
        background.paste(blurred, (0, 0), cover)
    return background


def light_portal(sprite):
    """洞内的天光沿石阶散开，保留石门结构与切图透明边界。"""
    light = Image.new('RGBA', sprite.size)
    for x, y, rx, ry, blur, rgba in [
        (152, 159, 56, 61, 23, (108, 221, 223, 104)),
        (153, 164, 36, 41, 9, (132, 234, 229, 148)),
        (158, 180, 26, 17, 8, (239, 255, 235, 206)),
        (145, 211, 39, 6, 6, (173, 249, 243, 125)),
    ]:
        layer = Image.new('RGBA', sprite.size, rgba)
        mask = Image.new('L', sprite.size)
        ImageDraw.Draw(mask).ellipse((x-rx, y-ry, x+rx, y+ry), fill=rgba[3])
        layer.putalpha(mask.filter(ImageFilter.GaussianBlur(blur)))
        light.alpha_composite(layer)
    pen = ImageDraw.Draw(light)
    for x, y, r in [(129, 150, 2), (164, 122, 1), (148, 170, 1), (177, 157, 2), (144, 133, 1), (120, 181, 1)]:
        pen.polygon([(x-r,y), (x,y-r*2), (x+r,y), (x,y+r*2)], (255, 247, 200, 232))
    result = Image.alpha_composite(sprite, light)
    result.putalpha(sprite.getchannel('A'))
    return result


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    source = Image.open(ROOT / LAYOUT["reference"]).convert("RGB")
    src_size = tuple(LAYOUT["referenceSize"])
    if source.size != src_size:
        raise ValueError(f"参考图应为 {src_size}，实际 {source.size}")
    width, height = src_size

    union = Image.new("L", src_size, 0)
    sprites = {}
    for facility in LAYOUT["facilities"]:
        key = facility["id"]
        mask = polygon_mask(src_size, facility["polygon"])
        union = Image.composite(Image.new("L", src_size, 255), union, mask)
        box = tuple(facility["bbox"])
        sprite = source.convert("RGBA").crop(box)
        alpha = mask.crop(box)
        # 只保留轮廓内像素的透明度，轮廓外的 RGB 保留但不显示，便于压缩。
        sprite.putalpha(alpha)
        if key == "realm":
            sprite = light_portal(sprite)
        save_webp(sprite, TEXTURES / f"building-{key}.webp")
        sprites[key] = sprite
        print(f"building-{key}: {sprite.width}x{sprite.height}")

    # 轻微外扩蒙版，确保建筑边缘抗锯齿也进入底图修补范围。
    cover = union.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2))
    clean = row_inpaint(source.copy(), cover)
    save_webp(clean, TEXTURES / "lobby-courtyard.webp", rgb=True)

    # 旧版独立书阁建筑不再使用，移除残留资源，避免依赖表引用过期建筑。
    for stale in ("building-library.png", "building-library.png.meta"):
        path = TEXTURES / stale
        if path.exists():
            path.unlink()
            print(f"removed {stale}")

    # 处理预览：干净底图、独立建筑棋盘格、原位合成复核图（仅输出的 tmp 目录，不入库）。
    clean.save(OUT / "preview-background.png")
    check = Image.new("RGB", (1280, 720), "#d9e3e0")
    draw = ImageDraw.Draw(check)
    tile = 20
    for y in range(0, 720, tile):
        for x in range(0, 1280, tile):
            if (x // tile + y // tile) % 2:
                draw.rectangle((x, y, x + tile - 1, y + tile - 1), fill="#c2d0cc")
    sheet = check.copy()
    cell = 320
    for index, facility in enumerate(LAYOUT["facilities"]):
        sprite = sprites[facility["id"]].copy()
        sprite.thumbnail((cell - 24, cell - 24), Image.Resampling.LANCZOS)
        cx = (index % 4) * 320 + (320 - sprite.width) // 2
        cy = (index // 4) * 360 + 40 + (320 - sprite.height) // 2
        sheet.paste(sprite, (cx, cy), sprite)
    sheet.save(OUT / "preview-sprites.png")

    composed = clean.convert("RGBA")
    scale = width / LAYOUT["designSize"][0]
    for facility in LAYOUT["facilities"]:
        sprite = sprites[facility["id"]]
        x0, y0 = facility["bbox"][0], facility["bbox"][1]
        composed.alpha_composite(sprite, (x0, y0))
    composed.convert("RGB").save(OUT / "preview-composed.png")
    print("已输出干净背景、7 张独立建筑精灵与预览图。")


if __name__ == "__main__":
    main()
