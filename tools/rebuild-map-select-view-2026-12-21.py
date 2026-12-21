"""重建地图选择预制体 RealmMapSelectView.lh（古宗遗迹三档区域）。

1000×624 居中弹窗（warehouse-body.png 原尺寸）：页头（眉标 + 标题 + 身份条）→
三张区域卡片（外围 / 内部 / 核心，16:9 背景预览 + 名称底板）→ 所选区域详情与本次入场读数 → 页脚按钮带。
静态界面全部落在预制体，脚本只负责节点绑定、选中态与文字刷新。可重复执行（幂等）。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFAB_DIR = ROOT / "assets/ui/prefab/module/expedition"
VIEW = "RealmMapSelectView"

GRAPHITE = "ui/atlas/module/warehouse/graphite/"
REALM = "ui/texture/skillBattle/realm/"
EXPEDITION = "ui/texture/expedition/"

PAPER = "#f4ecdf"
PAPER_SOFT = "#e7ddce"
PAPER_300 = "#d0c4b4"
MUTED = "#a3978a"
COPPER = "#c8ad8f"
EMBER = "#ecc08a"
ERROR = "#d0907f"

REGIONS = [
    ("outer", "外围", "云雾山门", "ancient-sect-outer-bg.png"),
    ("inner", "内部", "湖畔殿群", "ancient-sect-inner-bg.png"),
    ("core", "核心", "暮色主峰", "ancient-sect-core-bg.png"),
]


def widget(vid, name, x, y, w, h, children=None, **extra):
    node = {"_$id": vid, "_$type": "GWidget", "name": name}
    if x: node["x"] = x
    if y: node["y"] = y
    node["width"] = w
    node["height"] = h
    node.update(extra)
    if children: node["_$child"] = children
    return node


def image(vid, name, x, y, w, h, src, alpha=None, **extra):
    node = {"_$id": vid, "_$type": "GImage", "name": name}
    if x: node["x"] = x
    if y: node["y"] = y
    node.update({"width": w, "height": h, "mouseEnabled": False, "src": src, "autoSize": False})
    if alpha is not None: node["alpha"] = alpha
    node.update(extra)
    return node


def text(vid, name, x, y, w, h, value, size, color, font="Microsoft YaHei", **extra):
    node = {"_$id": vid, "_$type": "GTextField", "name": name}
    if x: node["x"] = x
    if y: node["y"] = y
    node.update({"width": w, "height": h, "mouseEnabled": False, "text": value, "font": font,
                 "fontSize": size, "color": color, "align": "left", "valign": "top", "overflow": "shrink"})
    node.update(extra)
    return node


def button(bind, pre, vid, name, x, y, w, h, label, skin, txt_color, txt_name, icon=None, bold=False):
    """页脚按钮：九宫按钮底 + 居中文字 + 可选方向箭头。"""
    children = [bind(image(f"{vid}_skin", f"{name}_skin", 0, 0, w, h, skin))]
    if icon:
        side, src = icon
        if side == "left":
            children.append(bind(image(f"{vid}_icon", f"img_{name}_icon", 15, (h - 13) // 2, 13, 13, src)))
            children.append(bind(text(f"{vid}_text", txt_name, 32, (h - 22) // 2, w - 46, 22, label, 14, txt_color, align="center", bold=bold)))
        else:
            children.append(bind(text(f"{vid}_text", txt_name, 14, (h - 22) // 2, w - 46, 22, label, 14, txt_color, align="center", bold=bold)))
            children.append(bind(image(f"{vid}_icon", f"img_{name}_icon", w - 28, (h - 13) // 2, 13, 13, src)))
    else:
        children.append(bind(text(f"{vid}_text", txt_name, 8, (h - 22) // 2, w - 16, 22, label, 14, txt_color, align="center", bold=bold)))
    return widget(vid, name, x, y, w, h, children, mouseThrough=False, mouseEnabled=True)


def build():
    pre = f"{VIEW}_"
    elements = []

    def bind(node):
        elements.append(node["_$id"])
        return node

    # ---------- 页头 ----------
    head = [
        bind(text(f"{pre}kicker", "txt_kicker", 44, 30, 460, 16, "秘境 · 出发前", 11, COPPER, letterSpacing=2)),
        bind(text(f"{pre}title", "txt_title", 42, 46, 560, 44, "选择地图", 29, PAPER, font="KaiTi", bold=True, letterSpacing=4)),
        bind(image(f"{pre}rule", "img_head_rule", 44, 112, 912, 2, REALM + "title-line-r.png", alpha=0.6)),
        bind(image(f"{pre}id_ring", "img_id_ring", 700, 26, 42, 42, REALM + "portrait-ring.png")),
        bind(image(f"{pre}id_avatar", "img_id_avatar", 704, 30, 34, 34, REALM + "avatar-player.png")),
        bind(text(f"{pre}id_name", "txt_id_name", 750, 31, 64, 26, "散修", 17, PAPER, font="KaiTi")),
        bind(text(f"{pre}id_meta", "txt_id_meta", 812, 38, 144, 16, "", 11, MUTED, align="right")),
    ]

    # ---------- 区域选择：三张 288×204 卡片（16:9 背景预览 288×162 + 42 高名称底板） ----------
    body = [bind(text(f"{pre}left_title", "txt_left_title", 44, 134, 470, 18, "— 选择古宗区域", 12, COPPER, letterSpacing=1))]
    for index, (rid, name, subtitle, bg) in enumerate(REGIONS, start=1):
        x = 44 + (index - 1) * 312
        children = [
            bind(image(f"{pre}region{index}_art", f"img_region{index}_art", 0, 0, 288, 162, EXPEDITION + bg)),
            bind(image(f"{pre}region{index}_plate", f"img_region{index}_plate", 0, 162, 288, 42, GRAPHITE + "panel.png")),
            bind(text(f"{pre}region{index}_name", f"txt_region{index}_name", 14, 168, 158, 28, name, 21, PAPER, font="KaiTi", bold=True, letterSpacing=2)),
            bind(text(f"{pre}region{index}_diff", f"txt_region{index}_diff", 168, 174, 106, 18, subtitle, 12, MUTED, align="right")),
            bind(image(f"{pre}region{index}_sel", f"img_region{index}_sel", 0, 202, 288, 2, REALM + "title-line-r.png", alpha=0.95, visible=False)),
        ]
        body.append(bind(widget(f"{pre}box_region{index}", f"box_region{index}", x, 158, 288, 204, children,
                                mouseThrough=False, mouseEnabled=True)))

    # ---------- 所选区域详情与本次入场读数 ----------
    body += [
        bind(text(f"{pre}detail_title", "txt_detail_title", 44, 374, 560, 28, "外围 · 云雾山门", 21, PAPER, font="KaiTi", bold=True, letterSpacing=2)),
        bind(text(f"{pre}detail_meta", "txt_detail_meta", 650, 380, 306, 18, "难度 · 外围", 12, COPPER, align="right", letterSpacing=1)),
        bind(image(f"{pre}detail_rule", "img_detail_rule", 44, 406, 912, 2, REALM + "title-line-r.png", alpha=0.42)),
        bind(text(f"{pre}detail_desc", "txt_detail_desc", 44, 412, 912, 34, "", 13, PAPER_300, leading=4)),
        bind(text(f"{pre}detail_info", "txt_detail_info", 44, 448, 912, 18, "", 12, PAPER_SOFT)),
        bind(text(f"{pre}detail_cost", "txt_detail_cost", 44, 466, 912, 18, "", 12, PAPER_300)),
        bind(text(f"{pre}detail_notes", "txt_detail_notes", 44, 484, 912, 16, "", 12, MUTED)),
    ]

    # ---------- 页脚 ----------
    foot = [
        bind(text(f"{pre}error", "txt_error", 44, 502, 912, 18, "", 13, ERROR)),
        bind(image(f"{pre}foot_rule", "img_foot_rule", 44, 524, 912, 2, REALM + "title-line-r.png", alpha=0.6)),
        bind(button(bind, pre, f"{pre}secondary", "btn_secondary", 44, 544, 128, 44, "返回", GRAPHITE + "button-normal.png",
                    PAPER_SOFT, txt_name="txt_secondary")),
        bind(button(bind, pre, f"{pre}primary", "btn_primary", 760, 544, 196, 44, "进入此地", GRAPHITE + "page-selected.png",
                    PAPER, txt_name="txt_primary", icon=("right", GRAPHITE + "arrow-right.png"), bold=True)),
    ]

    panel = widget(f"{pre}panel", "box_panel", 140, 48, 1000, 624,
                   [bind(image(f"{pre}panel_img", "img_panel", 0, 0, 1000, 624, "ui/texture/inventory/warehouse-body.png"))]
                   + head + body + foot,
                   mouseThrough=False,
                   relations=[{"_$type": "Relation", "target": {"_$ref": pre + "adapter"}, "data": [6, 0, 13, 0]}])

    mapper = {
        "_$type": "3593fc26-337e-42e3-92dc-1b9c2bb8f988",
        "scriptPath": "../src/script/games/ui/components/ElementMapper.ts",
        "adapter": {"_$ref": pre + "adapter"},
        "mapperType": 2,
        "elements": [{"_$ref": i} for i in [pre + "bg", pre + "adapter"] + elements],
    }

    return {
        "_$ver": 1, "_$id": pre + "root", "_$type": "GWidget", "name": VIEW, "width": 1280, "height": 720,
        "_$comp": [mapper],
        "_$child": [
            {"_$id": pre + "bg", "_$type": "GImage", "name": "screenBackground", "width": 1280, "height": 720,
             "src": EXPEDITION + "ancient-sect-outer-bg.png", "autoSize": False, "mouseEnabled": False},
            widget(pre + "adapter", "adapter", 0, 0, 1280, 720, [panel], mouseThrough=True),
        ],
    }


def main():
    path = PREFAB_DIR / f"{VIEW}.lh"
    path.write_text(json.dumps(build(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("rebuilt", path.relative_to(ROOT))


if __name__ == "__main__":
    main()
