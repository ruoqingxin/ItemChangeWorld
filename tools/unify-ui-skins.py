# -*- coding: utf-8 -*-
"""按《UI 风格定版 · 温铜克制》统一全项目界面皮肤与场景底图（2026-12-19）。
- 重绘：弹窗主面板 warehouse-body、设置面板 settings-panel、地图进度条/槽位。
- 重着色：大厅青绿描金 HUD（名签、愿力条、公告条、玩家条、图标按钮、头像环、愿力图标）、
  通用背包蓝灰底（tooltip / topbar / cell / item-frame / lock）、地图手绘面板按钮与图标、地图徽记与路线点。
- 场景收敛：大厅庭院、秘境地面、弹窗背景降饱和 + 暖灰薄雾 + 明度分层（大厅 1.0 / 地图 0.82 档 / 弹窗更暗）。
原图可由 git 找回；首次运行前会备份到 tmp/backup-style/。脚本可重复运行。"""
import os, shutil
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def resolve(rel):
    return os.path.join(ROOT, rel)


def backup(rel):
    src = resolve(rel)
    dst = os.path.join(ROOT, "tmp", "backup-style", rel)
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)


def rgba(hexstr, alpha=255):
    h = hexstr.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), alpha)


# ---------- 暖铜重映射（保形重着色） ----------
def rgb_to_hsv(a):
    r, g, b = a[..., 0] / 255., a[..., 1] / 255., a[..., 2] / 255.
    mx = np.max(a[..., :3] / 255., axis=-1)
    mn = np.min(a[..., :3] / 255., axis=-1)
    d = mx - mn
    h = np.zeros_like(mx)
    mask = d > 1e-6
    rm = mask & (mx == r)
    gm = mask & (mx == g) & ~rm
    bm = mask & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = ((b - r)[gm] / d[gm]) + 2
    h[bm] = ((r - g)[bm] / d[bm]) + 4
    h = h * 60
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h, s, mx


def hsv_to_rgb(h, s, v):
    h = np.mod(h, 360) / 60.0
    i = np.floor(h).astype(int) % 6
    f = h - np.floor(h)
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    r = np.choose(i, [v, q, p, p, t, v])
    g = np.choose(i, [t, v, v, q, p, p])
    b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1) * 255.


def warm_remap(img):
    a = np.array(img.convert("RGBA")).astype(np.float32)
    h, s, v = rgb_to_hsv(a)
    nh, ns, nv = h.copy(), s.copy(), v.copy()
    cold = (h >= 60) & (h < 280)
    gold = (h >= 20) & (h < 60) & (s >= 0.06)
    red = (h < 20) | (h >= 330)
    neutral = (~cold) & (~gold) & (~red)
    nh[cold] = 30
    ns[cold] = np.clip(s[cold] * 0.50, 0.05, 0.34)
    nv[cold] = np.clip(v[cold] * 0.96, 0, 1)
    nh[gold] = 33
    ns[gold] = np.minimum(s[gold], 0.38)
    nv[gold] = np.minimum(v[gold] * 0.9, 0.82)
    nh[red] = 12
    ns[red] = np.minimum(s[red] * 0.75, 0.45)
    nv[red] = np.minimum(v[red] * 0.92, 0.9)
    nh[neutral] = 30
    ns[neutral] = np.clip(s[neutral], 0.02, 0.10)
    out = hsv_to_rgb(nh, ns, nv)
    res = np.concatenate([np.clip(out, 0, 255), a[..., 3:4]], -1).astype(np.uint8)
    return Image.fromarray(res, "RGBA")


def source_image(rel):
    """优先读取首次备份的原图，脚本重复运行不会二次调色。"""
    orig = os.path.join(ROOT, "tmp", "backup-style", rel)
    return orig if os.path.exists(orig) else resolve(rel)


def recolor(rel):
    p = resolve(rel)
    if not os.path.exists(p):
        print("跳过不存在的皮肤", rel)
        return
    backup(rel)
    warm_remap(Image.open(source_image(rel))).save(p)


# ---------- 矢量重绘 ----------
def chamfer_points(w, h, cut):
    return [(cut, 0), (w - cut - 1, 0), (w - 1, cut), (w - 1, h - cut - 1),
            (w - cut - 1, h - 1), (cut, h - 1), (0, h - cut - 1), (0, cut)]


def vertical_gradient(w, h, top, bottom):
    t = np.array(rgba(top)[:3], dtype=np.float32)
    b = np.array(rgba(bottom)[:3], dtype=np.float32)
    f = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    arr = (t[None, None, :] * (1 - f) + b[None, None, :] * f)
    arr = np.broadcast_to(arr, (h, w, 3)).astype(np.uint8)
    alpha = np.full((h, w, 1), 255, np.uint8)
    return Image.fromarray(np.concatenate([arr, alpha], -1), "RGBA")


def draw_chamfer_panel(w, h, cut, top, bottom, border, border_alpha, border_w, inner_inset, inner_alpha):
    ss = 4
    base = vertical_gradient(w, h, top, bottom)
    mask = Image.new("L", (w * ss, h * ss), 0)
    d = ImageDraw.Draw(mask)
    d.polygon([(x * ss, y * ss) for x, y in chamfer_points(w * ss, h * ss, cut * ss)], fill=255)
    mask = mask.resize((w, h), Image.LANCZOS)
    base.putalpha(mask)
    # 顶部受光面只保留均匀的炭灰到暖灰过渡，不再叠加斜向光斑（保持哑光平面质感）。
    out = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    base = base.resize((w * ss, h * ss), Image.LANCZOS)
    out = Image.alpha_composite(out, base)
    od = ImageDraw.Draw(out)
    pts = chamfer_points(w * ss, h * ss, cut * ss)
    bw = border_w * ss
    # 外框哑铜
    od.line(pts + [pts[0]], fill=rgba(border, border_alpha), width=bw, joint="curve")
    # 内缩一圈极淡细线
    inset = inner_inset * ss
    ipts = chamfer_points(w * ss, h * ss, cut * ss)[:]
    ipts = [(x, y) for x, y in ipts]
    # 手算内缩切角多边形
    ic = max(1, cut * ss - inset)
    ipts = [(ic, inset), (w * ss - ic, inset), (w * ss - inset, ic), (w * ss - inset, h * ss - ic),
            (w * ss - ic, h * ss - inset), (ic, h * ss - inset), (inset, h * ss - ic), (inset, ic)]
    od.line(ipts + [ipts[0]], fill=rgba("#c8ad8f", inner_alpha), width=max(1, ss), joint="curve")
    # 裁掉圆角外溢（线宽向外溢出部分）
    final = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    final = Image.alpha_composite(final, out.resize((w, h), Image.LANCZOS))
    return final


def rebuild_modal_panel():
    rel = "assets/ui/texture/inventory/warehouse-body.png"
    if os.path.exists(resolve(rel)):
        backup(rel)
    img = draw_chamfer_panel(1000, 624, 10, "#3b3733", "#2e2a27", "#95806b", 210, 2, 5, 40)
    img.save(resolve(rel))
    return img


def rebuild_settings_panel():
    rel = "assets/ui/texture/lobby/settings-panel.png"
    if os.path.exists(resolve(rel)):
        backup(rel)
    img = draw_chamfer_panel(520, 352, 10, "#3b3733", "#2d2926", "#95806b", 220, 2, 5, 44)
    # 四角小铜饰点，呼应温铜克制
    d = ImageDraw.Draw(img)
    for cx, cy in ((18, 18), (502, 18), (18, 334), (502, 334)):
        d.rectangle((cx - 2, cy - 2, cx + 2, cy + 2), fill=rgba("#c8ad8f", 150))
    img.save(resolve(rel))
    return img


def rounded_meter(w, h, radius, top, bottom, border=None, border_alpha=255, highlight=0):
    ss = 4
    W, H, R = w * ss, h * ss, radius * ss
    base = vertical_gradient(W, H, top, bottom)
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, H - 1), radius=R, fill=255)
    base.putalpha(mask)
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out = Image.alpha_composite(out, base)
    d = ImageDraw.Draw(out)
    if highlight:
        d.rounded_rectangle((ss, ss, W - ss - 1, H // 2), radius=max(1, R - ss), fill=(255, 244, 226, highlight))
    if border:
        d.rounded_rectangle((ss, ss, W - ss - 1, H - ss - 1), radius=max(1, R - ss),
                            outline=rgba(border, border_alpha), width=ss)
    return out.resize((w, h), Image.LANCZOS)


def rebuild_map_meters():
    items = {}
    # 槽位与边框：炭灰底 + 哑铜细线
    items["assets/ui/atlas/module/expedition/handpainted/map-slot.png"] = rounded_meter(
        32, 32, 5, "#1d1a17", "#171412", "#8a7662", 200)
    items["assets/ui/atlas/module/expedition/handpainted/map-bar-frame.png"] = rounded_meter(
        128, 24, 6, "#221e1b", "#171412", "#8a7662", 210)
    items["assets/ui/atlas/module/expedition/handpainted/map-bar-track.png"] = rounded_meter(
        128, 20, 5, "#12100e", "#1d1a17", "#443e39", 255)
    # 进度条填充：我方气血灰玉、灵力/负重哑铜、体力余烬
    items["assets/ui/atlas/module/expedition/handpainted/map-bar-hp.png"] = rounded_meter(
        128, 20, 5, "#6f8977", "#9fb7a2", None, 255, 44)
    items["assets/ui/atlas/module/expedition/handpainted/map-bar-mp.png"] = rounded_meter(
        128, 20, 5, "#8f7b66", "#c8ad8f", None, 255, 40)
    items["assets/ui/atlas/module/expedition/handpainted/map-bar-stamina.png"] = rounded_meter(
        128, 20, 5, "#bd7b4b", "#ecc08a", None, 255, 46)
    items["assets/ui/atlas/module/expedition/handpainted/map-bar-weight.png"] = rounded_meter(
        128, 20, 5, "#8a7662", "#b8a288", None, 255, 38)
    for rel, img in items.items():
        if os.path.exists(resolve(rel)):
            backup(rel)
        img.save(resolve(rel))


# ---------- 场景收敛 ----------
def grade_scene(rel, sat, bright, mist, mist_color=(154, 128, 102), tint=(1.05, 1.0, 0.88)):
    p = resolve(rel)
    if not os.path.exists(p):
        print("跳过不存在的底图", rel)
        return
    backup(rel)
    raw = Image.open(source_image(rel))
    has_alpha = raw.mode in ("RGBA", "LA") or (raw.mode == "P" and "transparency" in raw.info)
    arr = np.array(raw.convert("RGBA")).astype(np.float32)
    a, alpha = arr[..., :3], arr[..., 3]
    L = a.mean(-1, keepdims=True)
    a = L + (a - L) * sat
    a *= bright
    a *= np.array(tint, dtype=np.float32)
    wc = np.array(mist_color, dtype=np.float32)
    a = a * (1 - mist) + wc * mist
    # 透明像素保留原样（透明底的立绘不能丢 alpha，也不能给全透明区染色免得缩放时出现描边）
    mask = alpha > 0
    out = arr.copy()
    out[..., :3] = np.where(mask[..., None], np.clip(a, 0, 255), arr[..., :3])
    res = Image.fromarray(out.astype(np.uint8), "RGBA")
    res = res if has_alpha else res.convert("RGB")
    res.save(p)


RECOLOR_SKINS = [
    # 大厅 HUD 青绿描金 → 炭灰哑铜
    "assets/ui/atlas/module/lobby/facility-nameplate.png",
    "assets/ui/atlas/module/lobby/currency-strip.png",
    "assets/ui/atlas/module/lobby/notice-strip.png",
    "assets/ui/atlas/module/lobby/player-info-strip.png",
    "assets/ui/atlas/module/lobby/icon-button.png",
    "assets/ui/atlas/module/lobby/avatar-frame.png",
    "assets/ui/atlas/module/lobby/wish.png",
    "assets/ui/atlas/module/lobby/hud-strip.png",
    # 通用背包/弹窗蓝灰底与冷色图标
    "assets/ui/texture/inventory/tooltip.png",
    "assets/ui/texture/inventory/topbar.png",
    "assets/ui/atlas/module/inventory/cell.png",
    "assets/ui/atlas/module/inventory/item-frame.png",
    "assets/ui/atlas/module/inventory/lock.png",
    # 地图手绘面板、按钮、提示牌、徽记与路线点
    "assets/ui/atlas/module/expedition/handpainted/map-panel.png",
    "assets/ui/atlas/module/expedition/handpainted/map-header-panel.png",
    "assets/ui/atlas/module/expedition/handpainted/map-player-panel.png",
    "assets/ui/atlas/module/expedition/handpainted/map-notice-panel.png",
    "assets/ui/atlas/module/expedition/handpainted/map-button-normal.png",
    "assets/ui/atlas/module/expedition/handpainted/map-button-hover.png",
    "assets/ui/atlas/module/expedition/handpainted/map-button-pressed.png",
    "assets/ui/atlas/module/expedition/handpainted/map-button-disabled.png",
    "assets/ui/atlas/module/expedition/handpainted/map-toolbar-normal.png",
    "assets/ui/atlas/module/expedition/handpainted/map-toolbar-hover.png",
    "assets/ui/atlas/module/expedition/handpainted/map-toolbar-pressed.png",
    "assets/ui/atlas/module/expedition/handpainted/map-toolbar-disabled.png",
    "assets/ui/atlas/module/expedition/handpainted/map-completed-badge.png",
    "assets/ui/atlas/module/expedition/handpainted/map-route-dash.png",
    "assets/ui/atlas/module/expedition/handpainted/map-avatar-frame.png",
]
for _name in ["build", "clock", "exit", "hp", "inventory", "mp"]:
    RECOLOR_SKINS.append("assets/ui/atlas/module/expedition/handpainted/map-icon-%s.png" % _name)


def main():
    for rel in RECOLOR_SKINS:
        recolor(rel)
    rebuild_map_meters()
    # 主弹窗/设置面板、大厅/弹窗/地图/战斗场景由 tools/refresh_ui_art.py 用重绘母图重新出图，这里不再覆盖。
    # 大厅六座建筑立绘属于内容层，保留原画造型，只做轻度降饱和 + 暖灰薄雾，压住青蓝屋瓦与过亮高光
    for _b in ("alchemy", "forge", "library", "market", "realm", "warehouse"):
        grade_scene("assets/ui/texture/lobby/building-%s.png" % _b, 0.78, 0.96, 0.07)
    print("unify-ui-skins done")


if __name__ == "__main__":
    main()
