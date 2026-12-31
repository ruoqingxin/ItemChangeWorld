"""重建流程弹窗族四个预制体（进入秘境 / 选择地图 / 本场击杀 / 探索结算）为同一骨架。

2026-12-20 结构改版：1000×624 面板（warehouse-body.png 原尺寸），页头（眉标 + 标题 + 身份条）→
左列 2×2 数值块 + 键值行 / 右列编号说明盒 → 页脚发丝线 + 左次右主按钮带。
只改节点结构与几何，不改玩法、文案来源与数值；可重复执行（幂等，每次重建内部节点）。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFAB_DIR = ROOT / "assets/ui/prefab/module/expedition"
# 选择地图已改为三档古宗区域卡片布局，由 tools/rebuild-map-select-view-2026-12-21.py 单独重建。
VIEWS = ["RealmEntryView", "RealmBattleResultView", "RealmRunResultView"]

GRAPHITE = "ui/atlas/module/warehouse/graphite/"
REALM = "ui/texture/skillBattle/realm/"

PAPER = "#f4ecdf"
PAPER_SOFT = "#e7ddce"
PAPER_300 = "#d0c4b4"
MUTED = "#a3978a"
COPPER = "#c8ad8f"
EMBER = "#ecc08a"
ERROR = "#d0907f"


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


def button(p, vid, name, x, y, w, h, label, skin, txt_color, txt_name=None, icon=None, bold=False, bind=None):
    """页脚按钮：九宫按钮底 + 居中文字 + 可选方向箭头。"""
    reg = bind or (lambda node: node)
    children = [reg(image(f"{vid}_skin", f"{name}_skin", 0, 0, w, h, skin))]
    if icon:
        side, src = icon
        if side == "left":
            children.append(reg(image(f"{vid}_icon", f"img_{name}_icon", 15, (h - 13) // 2, 13, 13, src)))
            children.append(reg(text(f"{vid}_text", txt_name or f"txt_{name}", 32, (h - 22) // 2, w - 46, 22, label, 14, txt_color,
                                 align="center", bold=bold)))
        else:
            children.append(reg(text(f"{vid}_text", txt_name or f"txt_{name}", 14, (h - 22) // 2, w - 46, 22, label, 14, txt_color,
                                 align="center", bold=bold)))
            children.append(reg(image(f"{vid}_icon", f"img_{name}_icon", w - 28, (h - 13) // 2, 13, 13, src)))
    else:
        children.append(reg(text(f"{vid}_text", txt_name or f"txt_{name}", 8, (h - 22) // 2, w - 16, 22, label, 14, txt_color,
                             align="center", bold=bold)))
    return widget(vid, name, x, y, w, h, children, mouseThrough=False, mouseEnabled=True)


def build(view):
    pre = f"{view}_"
    elements = []

    def bind(node):
        elements.append(node["_$id"])
        return node

    # ---------- 页头 ----------
    head = [
        bind(text(f"{pre}kicker", "txt_kicker", 44, 30, 460, 16, "秘境 · 出发前", 11, COPPER, letterSpacing=2)),
        bind(text(f"{pre}title", "txt_title", 42, 46, 560, 44, "标题", 29, PAPER, font="KaiTi", bold=True, letterSpacing=4)),
        bind(image(f"{pre}rule", "img_head_rule", 44, 112, 912, 2, REALM + "title-line-r.png", alpha=0.6)),
        bind(image(f"{pre}id_ring", "img_id_ring", 700, 26, 42, 42, REALM + "portrait-ring.png")),
        bind(image(f"{pre}id_avatar", "img_id_avatar", 704, 30, 34, 34, REALM + "avatar-player.png")),
        bind(text(f"{pre}id_name", "txt_id_name", 750, 31, 64, 26, "散修", 17, PAPER, font="KaiTi")),
        bind(text(f"{pre}id_meta", "txt_id_meta", 812, 38, 144, 16, "", 11, MUTED, align="right")),
    ]

    # ---------- 左列：分区标题 + 2×2 数值块 + 键值行 ----------
    left = [bind(text(f"{pre}left_title", "txt_left_title", 44, 134, 470, 18, "— 当前行囊", 12, COPPER, letterSpacing=1))]

    tiles = [(44, 160), (283, 160), (44, 240), (283, 240)]
    for i, (x, y) in enumerate(tiles, start=1):
        children = [
            bind(image(f"{pre}stat{i}_bg", f"img_stat{i}_bg", 0, 0, 231, 74, GRAPHITE + "panel.png")),
            bind(text(f"{pre}stat{i}_label", f"txt_stat{i}_label", 14, 7, 170, 16, "", 11, MUTED, letterSpacing=1)),
            bind(text(f"{pre}stat{i}_value", f"txt_stat{i}_value", 14, 23, 130, 28, "", 21, PAPER, bold=True)),
            bind(text(f"{pre}stat{i}_sub", f"txt_stat{i}_sub", 76, 32, 110, 18, "", 13, MUTED)),
            bind(text(f"{pre}stat{i}_cap", f"txt_stat{i}_cap", 14, 50, 203, 16, "", 11, MUTED)),
            bind(image(f"{pre}stat{i}_track", f"img_stat{i}_track", 14, 59, 203, 5, REALM + "prog-track.png")),
            bind(image(f"{pre}stat{i}_fill", f"img_stat{i}_fill", 14, 59, 203, 5, REALM + "prog-fill-ally.png")),
        ]
        left.append(bind(widget(f"{pre}box_stat{i}", f"box_stat{i}", x, y, 231, 74, children, mouseThrough=True)))

    for i in range(4):
        y = 330 + i * 38
        children = [
            bind(image(f"{pre}kv{i + 1}_rule", f"img_kv{i + 1}_rule", 0, 0, 470, 2, REALM + "title-line-r.png", alpha=0.42)),
            bind(text(f"{pre}kv{i + 1}_label", f"txt_kv{i + 1}_label", 0, 10, 150, 18, "", 13, MUTED, letterSpacing=1)),
            bind(text(f"{pre}kv{i + 1}_value", f"txt_kv{i + 1}_value", 120, 8, 350, 22, "", 14, PAPER_300, align="right")),
        ]
        left.append(bind(widget(f"{pre}box_kv{i + 1}", f"box_kv{i + 1}", 44, y, 470, 38, children, mouseThrough=True)))
    left.append(bind(image(f"{pre}kv_end", "img_kv_end", 44, 482, 470, 2, REALM + "title-line-r.png", alpha=0.42)))

    # ---------- 右列：分区标题 + 内嵌说明盒 + 编号要点 ----------
    right = [
        bind(text(f"{pre}right_title", "txt_right_title", 554, 134, 402, 18, "— 出发之前", 12, COPPER, letterSpacing=1)),
        bind(image(f"{pre}notes_bg", "img_notes_bg", 554, 160, 402, 236, GRAPHITE + "panel.png")),
    ]
    for i in range(3):
        y = 172 + i * 72
        children = [
            bind(text(f"{pre}note{i + 1}_no", f"txt_note{i + 1}_no", 18, 7, 24, 16, f"0{i + 1}", 11, EMBER)),
            bind(text(f"{pre}note{i + 1}_title", f"txt_note{i + 1}_title", 46, 2, 340, 22, "", 15, PAPER, bold=True, letterSpacing=1)),
            bind(text(f"{pre}note{i + 1}_desc", f"txt_note{i + 1}_desc", 46, 26, 340, 40, "", 13, PAPER_300, leading=3)),
        ]
        right.append(bind(widget(f"{pre}box_note{i + 1}", f"box_note{i + 1}", 554, y, 402, 70, children, mouseThrough=True)))

    # ---------- 页脚 ----------
    foot = [
        bind(text(f"{pre}error", "txt_error", 44, 494, 912, 22, "", 13, ERROR)),
        bind(image(f"{pre}foot_rule", "img_foot_rule", 44, 524, 912, 2, REALM + "title-line-r.png", alpha=0.6)),
        bind(button(pre, f"{pre}back", "btn_back", 44, 544, 128, 44, "返回大厅", GRAPHITE + "button-normal.png", PAPER_SOFT,
                    txt_name="txt_back", icon=("left", GRAPHITE + "arrow-left.png"), bind=bind)),
        bind(button(pre, f"{pre}secondary", "btn_secondary", 180, 544, 132, 44, "整理行囊", GRAPHITE + "button-normal.png", PAPER_SOFT,
                    txt_name="txt_secondary", bind=bind)),
        bind(button(pre, f"{pre}craft", "btn_craft", 320, 544, 104, 44, "制符", GRAPHITE + "button-normal.png", PAPER_SOFT,
                    txt_name="txt_craft", bind=bind)),
        bind(button(pre, f"{pre}primary", "btn_primary", 760, 544, 196, 44, "选择地图", GRAPHITE + "page-selected.png", PAPER,
                    txt_name="txt_primary", icon=("right", GRAPHITE + "arrow-right.png"), bold=True, bind=bind)),
    ]

    panel = widget(f"{pre}panel", "box_panel", 140, 48, 1000, 624,
                   [bind(image(f"{pre}panel_img", "img_panel", 0, 0, 1000, 624, "ui/texture/inventory/warehouse-body.png"))] + head + left + right + foot,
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
        "_$ver": 1, "_$id": pre + "root", "_$type": "GWidget", "name": view, "width": 1280, "height": 720,
        "_$comp": [mapper],
        "_$child": [
            {"_$id": pre + "bg", "_$type": "GImage", "name": "screenBackground", "width": 1280, "height": 720,
             "src": "ui/texture/expedition/ancient-sect-outer-bg.png", "autoSize": False, "mouseEnabled": False},
            widget(pre + "adapter", "adapter", 0, 0, 1280, 720, [panel], mouseThrough=True),
        ],
    }


def main():
    for view in VIEWS:
        path = PREFAB_DIR / f"{view}.lh"
        data = build(view)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("rebuilt", path.relative_to(ROOT))


if __name__ == "__main__":
    main()
