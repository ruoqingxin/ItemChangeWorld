# -*- coding: utf-8 -*-
"""界面美术刷新（2026-12-20）：用重绘母图替换场景底图与主面板，并重绘炭铜按钮/页签/单元格。
- 母图：art/reference/ui_refresh_2026-12-19/（ImageGen 生成后人工选定，1920x1080 JPG / 原尺寸 PNG）。
- 场景：大厅庭院、通用弹窗背景、秘境地面、战斗背景，按各界面明度分层调色（暖铜、低饱和、薄雾与边缘压暗）。
- 面板：warehouse-body.png、settings-panel.png 取母图切出圆角面板并转暖炭灰；保留回纹角饰与铜线。
- 控件：graphite 的 button / square / page / cell / panel / detail-frame 以矢量化方式重绘，保证九宫格拉伸不糊。
原图可从 git 或 tmp/backup-style/ 找回；脚本幂等，可重复运行。
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTER = os.path.join(ROOT, "art", "reference", "ui_refresh_2026-12-19")


def resolve(rel):
    return os.path.join(ROOT, rel)


def rgb(hexstr):
    h = hexstr.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32)


def rgba(hexstr, alpha=255):
    r, g, b = rgb(hexstr)
    return (int(r), int(g), int(b), alpha)


# ---------------- 场景调色 ----------------
def shade_mask(h, w, bottom=0.0, bottom_start=0.55, side=0.0, top=0.0, top_end=0.16):
    """返回乘性明暗矩阵：底部/两侧/顶部压暗，用来托住界面面板与文字。"""
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    m = np.ones((h, w), dtype=np.float32)
    if bottom > 0:
        t = np.clip((yy - bottom_start) / (1 - bottom_start), 0, 1) ** 1.6
        m *= 1 - bottom * t
    if top > 0:
        t = np.clip((top_end - yy) / top_end, 0, 1) ** 1.5
        m *= 1 - top * t
    if side > 0:
        dx = np.minimum(xx, 1 - xx) / 0.5
        t = np.clip(1 - dx / 0.55, 0, 1) ** 1.8
        m *= 1 - side * t
    return m[:, :, None]


def grade_scene_array(a, sat=1.0, bright=1.0, contrast=1.0, tint=(1, 1, 1), mist=0.0,
                      mist_color=(160, 140, 116), shade=None):
    """a: HxWx3 float 0..1。先对比度，再饱和度、亮度与色偏，最后叠暖灰薄雾和明暗遮罩。"""
    a = np.clip((a - 0.5) * contrast + 0.5, 0, 1)
    lum = (a * np.array([0.299, 0.587, 0.114], dtype=np.float32)).sum(-1, keepdims=True)
    a = np.clip(lum + (a - lum) * sat, 0, 1)
    a = a * bright * np.array(tint, dtype=np.float32)
    if mist > 0:
        mc = np.array(mist_color, dtype=np.float32) / 255.0
        a = a * (1 - mist) + mc * mist
    if shade is not None:
        a = a * shade
    return np.clip(a, 0, 1)


def write_scene(master_name, dst_rel, size, grade, alpha=False):
    src = os.path.join(MASTER, master_name)
    im = Image.open(src).convert("RGB")
    if im.size != size:
        im = im.resize(size, Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255.0
    shade = shade_mask(size[1], size[0], **grade.pop("shade", {})) if "shade" in grade else None
    out = grade_scene_array(a, shade=shade, **grade)
    arr = (out * 255 + 0.5).astype(np.uint8)
    if alpha:
        arr = np.dstack([arr, np.full(arr.shape[:2], 255, np.uint8)])
        Image.fromarray(arr, "RGBA").save(resolve(dst_rel))
    else:
        Image.fromarray(arr, "RGB").save(resolve(dst_rel))
    print("scene", dst_rel, size)


SCENES = [
    # 大厅庭院：清晨暖阳改为较克制的金色，两侧与底部略压暗，让建筑立绘和名签更突出
    ("courtyard_dawn.jpg", "assets/ui/texture/lobby/lobby-courtyard.png", (1920, 1080),
     dict(sat=0.72, bright=0.86, contrast=1.04, tint=(1.04, 1.0, 0.92), mist=0.08,
          mist_color=(196, 172, 138), shade=dict(bottom=0.16, bottom_start=0.62, side=0.10, top=0.06, top_end=0.14))),
    # 通用弹窗背景（门厅、选图、结算、制符、市场等）：黄昏暖金压暗，中央偏亮但不抢面板
    ("hub_dusk.jpg", "assets/ui/texture/common/hub_background.png", (2752, 1536),
     dict(sat=0.80, bright=0.82, contrast=1.05, tint=(1.05, 1.0, 0.93), mist=0.06,
          mist_color=(170, 148, 122), shade=dict(bottom=0.20, bottom_start=0.58, side=0.12, top=0.08, top_end=0.18))),
    # 秘境地面：高饱和草绿压成橄榄赭石秋色并压暗，保证节点卡片与路线可读
    ("map_autumn.jpg", "assets/ui/texture/expedition/ancient-sect-ground-final.png", (1376, 768),
     dict(sat=0.56, bright=0.70, contrast=1.03, tint=(1.10, 1.0, 0.82), mist=0.09,
          mist_color=(150, 136, 108), shade=dict(bottom=0.14, bottom_start=0.6, side=0.10))),
    # 实时战斗背景：黄昏残景，底部与两侧压暗托住角色立绘与手牌
    ("battle_dusk.jpg", "assets/ui/texture/skillBattle/cards/battle-bg-warm.png", (1280, 720),
     dict(sat=0.78, bright=0.78, contrast=1.06, tint=(1.05, 1.0, 0.92), mist=0.05,
          mist_color=(160, 132, 104), shade=dict(bottom=0.34, bottom_start=0.50, side=0.20, top=0.10, top_end=0.14))),
]


def refresh_scenes():
    for master, dst, size, grade in SCENES:
        write_scene(master, dst, size, dict(grade), alpha=(dst.endswith("hub_background.png") or dst.endswith("ground-final.png")))


# ---------------- 主面板（母图内部石纹 + 细铜框重绘） ----------------
def panel_texture():
    """取母图干净的内部石纹/纸纹区域（避开原边框与角饰），转暖炭灰。"""
    # 母图四角回纹延伸较大（约 130px），裁中心 1600x1000 纯净纹理区，避免把原角饰带进平铺底纹
    im = Image.open(os.path.join(MASTER, "panel_frame.png")).convert("RGB").crop((448, 330, 2048, 1330))
    a = np.asarray(im).astype(np.float32) / 255.0
    lum = (a * np.array([0.299, 0.587, 0.114], dtype=np.float32)).sum(-1, keepdims=True)
    a = np.clip(lum + (a - lum) * 0.9, 0, 1)
    a = a * 0.97 * np.array([1.09, 1.0, 0.88], dtype=np.float32)
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")


def compose_panel(size, tex):
    """重绘主面板：10px 圆角、贴边细铜线 + 内缩发丝线、四角 15px 回纹小角饰、四边中点菱形铜钉。
    边框带压到 ~16px 以内，保证原有 20px 左右留白的内容不被角饰遮挡。"""
    w, h = size
    s = w / 1000.0
    ss = 4
    W, H = w * ss, h * ss
    S = s * ss
    body = tex.resize((W, H), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, H - 1), radius=int(10 * S), fill=255)
    body.putalpha(mask)
    d = ImageDraw.Draw(body)
    px = lambda v: int(round(v * S))
    # 外沿压暗一圈，贴着场景更稳
    d.rounded_rectangle((1 * S, 1 * S, W - 1 - 1 * S, H - 1 - 1 * S), radius=int(9 * S), outline=(12, 10, 9, 190), width=px(1.4))
    # 哑铜主线
    d.rounded_rectangle((2.2 * S, 2.2 * S, W - 1 - 2.2 * S, H - 1 - 2.2 * S), radius=int(8 * S),
                        outline=rgba("#9c8570", 240), width=max(1, px(1.5)))
    # 内缩发丝线
    d.rounded_rectangle((6.5 * S, 6.5 * S, W - 1 - 6.5 * S, H - 1 - 6.5 * S), radius=int(4.5 * S),
                        outline=rgba("#c8ad8f", 52), width=max(1, px(0.8)))
    # 四角回纹角饰（贴角 13px 的小折线 + 角点菱钉）
    L1, L2 = 13.0, 7.0
    a = rgba("#d3b898", 225)
    for cx, cy, sx, sy in ((0, 0, 1, 1), (W, 0, -1, 1), (0, H, 1, -1), (W, H, -1, -1)):
        x0 = cx + sx * 8.2 * S
        y0 = cy + sy * 8.2 * S
        pts = [(x0, y0 + sy * L1 * S), (x0, y0), (x0 + sx * L1 * S, y0)]
        d.line(pts, fill=a, width=max(1, px(1.15)), joint="curve")
        xi = cx + sx * 11.4 * S
        yi = cy + sy * 11.4 * S
        d.line([(xi + sx * 0, yi + sy * L2 * S), (xi, yi), (xi + sx * L2 * S, yi)], fill=rgba("#c8ad8f", 170), width=max(1, px(0.9)), joint="curve")
        # 角点小菱钉
        q = 2.4 * S
        mx, my = cx + sx * 4.6 * S, cy + sy * 4.6 * S
        d.polygon([(mx - q, my), (mx, my - q), (mx + q, my), (mx, my + q)], fill=rgba("#e2c9a6", 235))
    # 四边中点菱形铜钉
    for mx, my in ((w / 2, 4.2), (w / 2, h - 4.2), (4.2, h / 2), (w - 4.2, h / 2)):
        q = 2.8 * S
        X, Y = mx * S, my * S
        d.polygon([(X - q, Y), (X, Y - q), (X + q, Y), (X, Y + q)], fill=rgba("#e2c9a6", 230))
        d.polygon([(X - q, Y), (X, Y - q), (X + q, Y), (X, Y + q)], outline=rgba("#1a1613", 160))
    return body.resize((w, h), Image.LANCZOS)


def refresh_panels():
    tex = panel_texture()
    for rel, size in (("assets/ui/texture/inventory/warehouse-body.png", (1000, 624)),
                      ("assets/ui/texture/lobby/settings-panel.png", (520, 352))):
        compose_panel(size, tex).save(resolve(rel))
        print("panel", rel, size)


# ---------------- 九宫格控件重绘 ----------------
SS = 4


def rounded_mask(w, h, r):
    W, H, R = w * SS, h * SS, r * SS
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, W - 1, H - 1), radius=R, fill=255)
    return m.resize((w, h), Image.LANCZOS)


def paint_control(w, h, r=4, top="#4a433c", bottom="#322d29", border="#95806b", border_w=1.4,
                  hi=0.10, shadow=0.30, glow=None, gloss=0.06, inner_line=None):
    """哑光渐变底 + 铜描边 + 顶部内高光 + 底部内阴影；先 4x 画再缩回，保证小尺寸清晰。"""
    W, H = w * SS, h * SS
    t = rgb(top) / 255.0
    b = rgb(bottom) / 255.0
    f = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    g = t[None, None, :] * (1 - f) + b[None, None, :] * f
    g = np.broadcast_to(g, (H, W, 3)).copy()
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    # 顶部柔和受光 + 底部内阴影
    if gloss > 0:
        gl = np.clip(1 - yy / 0.48, 0, 1) ** 1.5 * gloss
        g = g + gl * np.array([1.0, 0.93, 0.82], dtype=np.float32)
    if shadow > 0:
        sh = np.clip((yy - 0.60) / 0.40, 0, 1) ** 1.4 * shadow
        g = g * (1 - sh * np.array([1.0, 1.0, 0.96], dtype=np.float32))
    if glow is not None:
        gc, ga = glow
        gg = np.clip((yy - 0.55) / 0.45, 0, 1) ** 1.5 * ga
        g = g * (1 - gg) + rgb(gc)[None, None, :] / 255.0 * gg
    canvas = Image.fromarray((np.clip(g, 0, 1) * 255).astype(np.uint8), "RGB").convert("RGBA")
    canvas.putalpha(rounded_mask(w, h, r).resize((W, H), Image.LANCZOS))
    d = ImageDraw.Draw(canvas)
    # 外描边（内缩半像素，避免糊边）
    ins = int(round(border_w * SS / 2))
    d.rounded_rectangle((ins, ins, W - 1 - ins, H - 1 - ins), radius=int(r * SS), outline=rgba(border), width=max(1, int(round(border_w * SS))))
    # 顶部内高光细线
    if hi > 0:
        d.rounded_rectangle((ins + 2 * SS, ins + 2 * SS, W - 1 - ins - 2 * SS, H - 1 - ins - 2 * SS),
                            radius=max(1, int((r - 1) * SS)), outline=(255, 240, 220, int(255 * hi)), width=SS)
    if inner_line is not None:
        ic, ia = inner_line
        d.rounded_rectangle((ins + 3 * SS, ins + 3 * SS, W - 1 - ins - 3 * SS, H - 1 - ins - 3 * SS),
                            radius=max(1, int((r - 2) * SS)), outline=rgba(ic, ia), width=max(1, SS // 2))
    return canvas.resize((w, h), Image.LANCZOS)


def refresh_controls():
    G = "assets/ui/atlas/module/warehouse/graphite/"
    controls = {
        # 主按钮：暖炭灰渐变 + 哑铜边；按下更深并向余烬色偏一点
        "button-normal.png": dict(w=160, h=48, r=4, top="#4c443d", bottom="#322d29", border="#9a846e", border_w=1.4),
        "button-pressed.png": dict(w=160, h=48, r=4, top="#282420", bottom="#3a332d", border="#ecc08a", border_w=1.6,
                                   shadow=0.0, glow=("#ecc08a", 0.10), gloss=0.0, hi=0.06),
        "button-disabled.png": dict(w=160, h=48, r=4, top="#3a3531", bottom="#2f2b28", border="#6b5f54", border_w=1.2, hi=0.03, gloss=0.0),
        # 方形小按钮
        "square-normal.png": dict(w=48, h=48, r=5, top="#4c443d", bottom="#322d29", border="#9a846e", border_w=1.4),
        "square-pressed.png": dict(w=48, h=48, r=5, top="#282420", bottom="#3a332d", border="#ecc08a", border_w=1.6,
                                   shadow=0.0, glow=("#ecc08a", 0.10), gloss=0.0, hi=0.06),
        "square-disabled.png": dict(w=48, h=48, r=5, top="#3a3531", bottom="#2f2b28", border="#6b5f54", border_w=1.2, hi=0.03, gloss=0.0),
        # 页签：常态深炭、选中余烬暖铜、锁定更暗
        "page-normal.png": dict(w=60, h=40, r=5, top="#403a35", bottom="#2e2a26", border="#75665a", border_w=1.2, hi=0.07, gloss=0.05),
        "page-selected.png": dict(w=60, h=40, r=5, top="#6a4a33", bottom="#3e2c1f", border="#ecc08a", border_w=1.6, hi=0.12,
                                  shadow=0.18, gloss=0.08, glow=("#d58a52", 0.10)),
        "page-locked.png": dict(w=60, h=40, r=5, top="#2c2926", bottom="#252220", border="#4a4038", border_w=1.1, hi=0.02, gloss=0.0, shadow=0.15),
        # 物品格：内凹炭色，弱铜边
        "cell.png": dict(w=54, h=54, r=3, top="#262220", bottom="#312c28", border="#5d5045", border_w=1.2, hi=0.04, gloss=0.0, shadow=0.0),
        # 九宫格面板：略亮于主弹窗，形成层级（整体压深一档，贴近炭黑主面板）
        "panel.png": dict(w=256, h=256, r=6, top="#39332f", bottom="#292522", border="#8a7563", border_w=1.6, hi=0.06, gloss=0.03),
        "panel-main.png": dict(w=256, h=256, r=8, top="#3e3733", bottom="#2b2723", border="#96806c", border_w=1.8, hi=0.07, gloss=0.03),
        "panel-strip.png": dict(w=256, h=64, r=6, top="#37312d", bottom="#292522", border="#86715f", border_w=1.5, hi=0.06, gloss=0.03),
        "detail-frame.png": dict(w=360, h=420, r=6, top="#342e2b", bottom="#24201d", border="#8f7a67", border_w=1.6, hi=0.05, gloss=0.02),
    }
    for name, spec in controls.items():
        name_clean = dict(spec)
        img = paint_control(**name_clean)
        img.save(resolve(G + name))
    print("controls", len(controls))


# ---------------- 六档品质框：压住荧光感，改为温铜体系里的宝石色 ----------------
def _rgb2hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(-1)
    mn = a.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rm = m & (mx == r)
    gm = m & (mx == g) & ~rm
    bm = m & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = ((b - r)[gm] / d[gm]) + 2
    h[bm] = ((r - g)[bm] / d[bm]) + 4
    h = h * 60
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h, s, mx


def _hsv2rgb(h, s, v):
    hh = np.mod(h, 360) / 60.0
    i = np.floor(hh).astype(int) % 6
    f = hh - np.floor(hh)
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


QUALITY_TONES = {
    # 档位: (色相°, 相对原饱和系数, 饱和上限, 明度系数)  普通暖灰 / 优秀灰玉 / 精良青瓷蓝 / 稀有暮紫 / 史诗古金 / 传说朱砂
    1: (34, 1.10, 0.16, 1.08),
    2: (146, 0.86, 0.34, 1.10),
    3: (206, 0.66, 0.42, 1.06),
    4: (266, 0.62, 0.38, 1.04),
    5: (40, 0.74, 0.50, 1.00),
    6: (6, 0.72, 0.50, 0.92),
}


def tone_quality_frames():
    for q, (hue, sk, smax, vk) in QUALITY_TONES.items():
        rel = "assets/ui/atlas/module/inventory/quality-%d.png" % q
        src = resolve(rel)
        bkp = os.path.join(ROOT, "tmp", "backup-style", rel)
        if not os.path.exists(bkp):
            os.makedirs(os.path.dirname(bkp), exist_ok=True)
            import shutil
            shutil.copy2(src, bkp)
        im = Image.open(bkp).convert("RGBA")
        arr = np.asarray(im).astype(np.float32) / 255.0
        h, s, v = _rgb2hsv(arr[..., :3])
        nh = np.full_like(h, float(hue))
        ns = np.clip(s * sk, 0.0, smax)
        nv = np.clip(v * vk, 0.0, 1.0)
        out = _hsv2rgb(nh, ns, nv)
        out = np.dstack([out, arr[..., 3]])
        Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(src)
    print("quality frames toned")


def main():
    which = sys.argv[1:] or ["scenes", "panels", "controls", "quality"]
    if "scenes" in which:
        refresh_scenes()
    if "panels" in which:
        refresh_panels()
    if "controls" in which:
        refresh_controls()
    if "quality" in which:
        tone_quality_frames()
    print("refresh-ui-art done")


if __name__ == "__main__":
    main()
