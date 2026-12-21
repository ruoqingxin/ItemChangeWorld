"""重建整备族三个预制体（行囊 / 坊市 / 符箓区域）为同一全屏骨架。

2026-12-20 结构改版：1280×720 全屏浮层，页头（标题 + 上下文 + 愿力 chip + 右上关闭）→
工作区三栏 252 / 496 / 468（栏距 12）：左栏 角色牌 + 装备（归真匣为具名按钮，点击在左栏滑出抽屉）+
容器负重；中栏 符箓匣（5×88×110）+ 行囊 8×7（56 格）；右栏 仓库 7 页签 + 页脚操作带。
坊市同骨架换右栏为类目页签 + 商品网格、出售落位到行囊页脚；符箓区域左两栏合并为 760 宽：
符箓匣 + 符箓区（12×6 普通格 / 18 个 110×110 槽，6×3）+ 右栏仓库。
只改节点结构与几何，不改玩法、规则与存档；可重复执行（幂等，每次整体重建）。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INV = ROOT / "assets/ui/prefab/module/inventory"
MARKET = ROOT / "assets/ui/prefab/module/market"

GRAPHITE = "ui/atlas/module/warehouse/graphite/"
REALM = "ui/texture/skillBattle/realm/"
GCELL_PREFAB = "43a9e84b-705b-44df-94a9-20eb046942b9"

PAPER = "#f4ecdf"
PAPER_SOFT = "#e7ddce"
PAPER_DIM = "#b8ab9b"
MUTED = "#a3978a"
COPPER = "#c8ad8f"

NUM = "Bahnschrift"
KAI = "KaiTi"


def image(vid, name, x, y, w, h, src, alpha=None, visible=None, **extra):
    node = {"_$id": vid, "_$type": "GImage", "name": name}
    if x: node["x"] = x
    if y: node["y"] = y
    node.update({"width": w, "height": h, "mouseEnabled": False, "src": src, "autoSize": False})
    if alpha is not None: node["alpha"] = alpha
    if visible is not None: node["visible"] = visible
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


def widget(vid, name, x, y, w, h, children=None, **extra):
    node = {"_$id": vid, "_$type": "GWidget", "name": name}
    if x: node["x"] = x
    if y: node["y"] = y
    node["width"] = w
    node["height"] = h
    node.update(extra)
    if children: node["_$child"] = children
    return node


class Builder:
    def __init__(self, view):
        self.view = view
        self.pre = f"{view}_"
        self.elements = []

    def vid(self, key):
        return self.pre + key

    def reg(self, node, bind=True):
        if bind:
            self.elements.append(node["_$id"])
        return node

    def w(self, key, name, x, y, w, h, children=None, bind=True, **extra):
        return self.reg(widget(self.vid(key), name, x, y, w, h, children, **extra), bind)

    def raw_w(self, key, name, x, y, w, h, children=None, **extra):
        return self.w(key, name, x, y, w, h, children, bind=False, **extra)

    def panel(self, key, name, x, y, w, h, children=None, bind=True, **extra):
        node = widget(self.vid(key), name, x, y, w, h, children, **extra)
        node["_$type"] = "GPanel"
        return self.reg(node, bind)

    def img(self, key, name, x, y, w, h, src, bind=True, **extra):
        return self.reg(image(self.vid(key), name, x, y, w, h, src, **extra), bind)

    def txt(self, key, name, x, y, w, h, value, size, color, font="Microsoft YaHei", bind=True, **extra):
        return self.reg(text(self.vid(key), name, x, y, w, h, value, size, color, font, **extra), bind)

    def btn(self, key, name, x, y, w, h, label, skin, color, icon=None, icon_size=(13, 13),
            icon_side="left", font=13, bold=False, tooltip=None, pad=10, icon_gap=5, bind=True):
        """按钮：九宫按钮底 + 居中文字 + 可选图标；子节点命名 img_{name}_skin / img_{name}_icon / txt_{name}。"""
        children = [self.img(f"{key}_skin", f"img_{name}_skin", 0, 0, w, h, skin, bind=bind)]
        text_x, text_w = pad, w - 2 * pad
        if icon:
            iw, ih = icon_size
            if icon_side == "left":
                ix, iy = pad + 2, (h - ih) // 2
                children.append(self.img(f"{key}_icon", f"img_{name}_icon", ix, iy, iw, ih, icon, bind=bind))
                text_x = ix + iw + icon_gap
                text_w = w - text_x - pad
            else:
                ix, iy = w - pad - 2 - iw, (h - ih) // 2
                children.append(self.img(f"{key}_icon", f"img_{name}_icon", ix, iy, iw, ih, icon, bind=bind))
                text_x = pad
                text_w = ix - pad - icon_gap
        if label is not None:
            children.append(self.txt(f"{key}_txt", f"txt_{name}", text_x, (h - 22) // 2, text_w, 22,
                                     label, font, color, bold=bold, align="center", valign="middle", bind=bind))
        extra = {}
        if tooltip:
            extra["tooltips"] = tooltip
        return self.w(key, name, x, y, w, h, children, bind=bind, mouseThrough=False, mouseEnabled=True, **extra)

    def glist(self, key, name, x, y, w, h, cols):
        tid = self.vid(key + "_template")
        template = {"_$id": tid, "_$prefab": GCELL_PREFAB, "name": "box_cell_template",
                    "active": True, "x": 0, "y": 0, "visible": True}
        node = {"_$id": self.vid(key), "_$type": "GList", "name": name}
        if x: node["x"] = x
        if y: node["y"] = y
        node.update({"width": w, "height": h, "mouseThrough": True,
                     "layout": {"type": 3, "columns": cols, "rowGap": 2, "columnGap": 2},
                     "_templateNode": {"_$ref": tid, "_$tmpl": "itemTemplate"},
                     "_initItemNum": None, "_$child": [template]})
        return self.reg(node)

    def scrollbar(self, key, name, x, y, w, h, grip_h=64):
        tid, gid = self.vid(key + "_track"), self.vid(key + "_grip")
        node = {"_$id": self.vid(key), "_$type": "GScrollBar", "name": name, "x": x, "y": y,
                "width": w, "height": h, "_mouseState": 2, "tooltips": "滚动行囊",
                "_bar": {"_$ref": tid}, "_gripButton": {"_$ref": gid},
                "_$child": [
                    {"_$id": tid, "_$type": "GImage", "name": "img_scroll_track", "x": 4, "y": 0,
                     "width": 4, "height": h, "src": GRAPHITE + "scroll-track.png", "autoSize": False, "mouseEnabled": False},
                    {"_$id": gid, "_$type": "GImage", "name": "img_scroll_grip", "x": 3, "y": 0,
                     "width": 6, "height": grip_h, "src": GRAPHITE + "scroll-normal.png", "autoSize": False},
                ]}
        self.elements.append(node["_$id"])
        return node

    def root(self, popup_children):
        pre = self.pre
        mapper = {
            "_$type": "3593fc26-337e-42e3-92dc-1b9c2bb8f988",
            "scriptPath": "../src/script/games/ui/components/ElementMapper.ts",
            "adapter": {"_$ref": pre + "adapter"},
            "mapperType": 2,
            "elements": [{"_$ref": i} for i in [pre + "bg", pre + "dim", pre + "adapter", pre + "popup"] + self.elements],
        }
        return {
            "_$ver": 1, "_$id": "page_" + self.view, "_$type": "GWidget", "name": self.view,
            "width": 1280, "height": 720,
            "_$comp": [mapper],
            "_$child": [
                {"_$id": pre + "bg", "_$type": "GImage", "name": "screenBackground", "width": 1280, "height": 720,
                 "src": "ui/texture/expedition/ancient-sect-ground-final.png", "autoSize": False, "mouseEnabled": False},
                {"_$id": pre + "dim", "_$type": "GImage", "name": "img_dim", "width": 1280, "height": 720,
                 "src": GRAPHITE + "dim.png", "autoSize": False, "mouseEnabled": False},
                {"_$id": pre + "adapter", "_$type": "GWidget", "name": "adapter", "width": 1280, "height": 720,
                 "mouseThrough": True,
                 "relations": [{"_$type": "Relation", "target": {"_$ref": "page_" + self.view}, "data": [1, 0, 2, 0]}],
                 "_$child": [
                     widget(pre + "popup", "box_inventory_popup", 0, 0, 1280, 720,
                            popup_children, mouseThrough=False,
                            relations=[{"_$type": "Relation", "target": {"_$ref": pre + "adapter"}, "data": [6, 0, 13, 0]}])
                 ]},
            ],
        }


# ---------------------------------------------------------------------------
# 通用部件
# ---------------------------------------------------------------------------

def header(b, title, ctx_x, context_text, close_tip):
    return [
        b.txt("title", "txt_page_title", 20, 13, 180, 40, title, 29, PAPER, font=KAI, bold=True,
              letterSpacing=4, valign="middle"),
        b.txt("hdiv", "txt_head_divider", ctx_x - 13, 25, 8, 22, "|", 14, COPPER, valign="middle"),
        b.txt("ctx", "txt_page_context", ctx_x, 25, 420, 22, context_text, 12, MUTED, letterSpacing=1, valign="middle"),
        b.w("chip", "box_wish_chip", 1046, 17, 112, 38, [
            b.img("chip_bg", "img_wish_chip_bg", 0, 0, 112, 38, GRAPHITE + "panel-strip.png"),
            b.img("chip_mark", "img_wish_mark", 12, 11, 16, 16, "ui/atlas/module/lobby/wish.png"),
            b.txt("chip_label", "txt_wish_label", 32, 10, 26, 18, "愿力", 11, MUTED, valign="middle"),
            b.txt("chip_amt", "txt_wish_amount", 58, 7, 44, 24, "0", 16, PAPER, font=NUM, bold=True,
                  align="right", valign="middle"),
        ], mouseThrough=True),
        b.btn("close", "btn_close", 1168, 17, 92, 38, "关闭", GRAPHITE + "button-normal.png", PAPER_SOFT,
              icon=GRAPHITE + "close.png", icon_side="left", icon_size=(13, 13), pad=15, icon_gap=5,
              tooltip=close_tip),
    ]


def small_icon_button(b, key, name, x, y, size, icon, tooltip=None):
    node = b.w(key, name, x, y, size, size, [
        b.img(f"{key}_skin", f"img_{name}_skin", 0, 0, size, size, GRAPHITE + "square-normal.png"),
        b.img(f"{key}_icon", f"img_{name}_icon", (size - 20) // 2, (size - 20) // 2, 20, 20, GRAPHITE + icon),
    ], mouseThrough=False, mouseEnabled=True)
    if tooltip:
        node["tooltips"] = tooltip
    return node


def role_card(b):
    return b.w("card_role", "card_role", 20, 70, 252, 104, [
        b.img("role_bg", "img_role_bg", 0, 0, 252, 104, GRAPHITE + "panel.png"),
        b.img("role_ring", "img_role_ring", 14, 20, 64, 64, REALM + "portrait-ring.png"),
        b.img("role_avatar", "img_role_avatar", 20, 26, 52, 52, REALM + "avatar-player.png"),
        b.txt("role_name", "txt_role_name", 90, 13, 150, 28, "散修", 21, PAPER, font=KAI, bold=True, letterSpacing=3),
        b.txt("role_atk", "txt_role_atk", 90, 41, 40, 16, "攻 0", 11, MUTED),
        b.txt("role_armor", "txt_role_armor", 128, 41, 40, 16, "甲 0", 11, MUTED),
        b.txt("role_speed", "txt_role_speed", 166, 41, 40, 16, "速 0", 11, MUTED),
        b.txt("role_hp_label", "txt_role_hp_label", 90, 64, 26, 16, "生命", 11, MUTED),
        b.img("role_hp_track", "img_role_hp_track", 116, 67, 76, 5, REALM + "prog-track.png"),
        b.img("role_hp_fill", "img_role_hp_fill", 116, 67, 76, 5, REALM + "hp-fill-ally.png"),
        b.txt("role_hp", "txt_role_hp", 194, 62, 48, 18, "0/0", 11, PAPER_DIM, font=NUM, align="right", valign="middle"),
        b.txt("role_mp_label", "txt_role_mp_label", 90, 82, 26, 16, "灵力", 11, MUTED),
        b.img("role_mp_track", "img_role_mp_track", 116, 85, 76, 5, REALM + "prog-track.png"),
        b.img("role_mp_fill", "img_role_mp_fill", 116, 85, 76, 5, REALM + "prog-fill-ally.png"),
        b.txt("role_mp", "txt_role_mp", 194, 80, 48, 18, "0/0", 11, PAPER_DIM, font=NUM, align="right", valign="middle"),
    ], mouseThrough=True)


def equip_slot_cells(b, key, name, w, h, cols, rows, inner_id=None):
    cells = []
    for i in range(cols * rows):
        cx, cy = (i % cols) * 56, (i // cols) * 56
        cells.append(b.img(f"{key}_cell_{i}", f"img_{name}_cell_{i}", cx, cy, 54, 54, GRAPHITE + "cell.png"))
    return b.w(key, f"box_{name}_cells", 0, 0, w, h, cells, bind=True)


def equip_card(b):
    weapon_children = [
        equip_slot_cells(b, "weapon_cells", "weapon", 110, 166, 2, 3),
        b.img("weapon_hint", "img_weapon_hint", 21, 33, 48, 68, GRAPHITE + "hint-weapon.png"),
        b.txt("weapon_empty", "txt_weapon_empty", 0, 138, 110, 16, "空", 11, MUTED, align="center"),
        b.w("invWeapon", "invWeapon", 0, 0, 110, 166, [
            b.img("invWeapon_bg", "invWeaponBg", 0, 0, 110, 166, "ui/atlas/module/inventory/item-frame.png", visible=False),
            b.txt("invWeapon_text", "invWeaponText", 8, 4, 94, 158, "", 15, PAPER, visible=False),
            b.img("invWeapon_icon", "invWeaponIcon", 6, 6, 98, 154, "ui/atlas/module/inventory/gold-sword.png", visible=False),
            b.w("invWeapon_sel", "invWeaponSelection", 0, 0, 110, 166, visible=False, mouseThrough=True),
        ]),
    ]
    armor_children = [
        equip_slot_cells(b, "armor_cells", "armor", 110, 166, 2, 3, "armor"),
        b.img("armor_hint", "img_armor_hint", 25, 35, 58, 68, GRAPHITE + "hint-armor.png"),
        b.txt("armor_empty", "txt_armor_empty", 0, 138, 110, 16, "空", 11, MUTED, align="center"),
        b.w("invArmor", "invArmor", 0, 0, 110, 166, [
            b.img("invArmor_bg", "invArmorBg", 0, 0, 110, 166, "ui/atlas/module/inventory/item-frame.png", visible=False),
            b.txt("invArmor_text", "invArmorText", 8, 4, 94, 158, "", 15, PAPER, visible=False),
            b.img("invArmor_icon", "invArmorIcon", 6, 6, 98, 154, "ui/atlas/module/inventory/gold-sword.png", visible=False),
            b.w("invArmor_sel", "invArmorSelection", 0, 0, 110, 166, visible=False, mouseThrough=True),
        ]),
    ]
    accessory_children = [
        equip_slot_cells(b, "accessory_cells", "accessory", 110, 110, 2, 2, "accessory"),
        b.img("accessory_hint", "img_accessory_hint", 29, 27, 52, 52, GRAPHITE + "hint-accessory.png"),
        b.txt("accessory_empty", "txt_accessory_empty", 0, 86, 110, 16, "空", 11, MUTED, align="center"),
        b.w("invAccessory", "invAccessory", 0, 0, 110, 110, [
            b.img("invAccessory_bg", "invAccessoryBg", 0, 0, 110, 110, "ui/atlas/module/inventory/item-frame.png", visible=False),
            b.txt("invAccessory_text", "invAccessoryText", 8, 4, 94, 102, "", 15, PAPER, visible=False),
            b.img("invAccessory_icon", "invAccessoryIcon", 6, 6, 98, 98, "ui/atlas/module/inventory/gold-sword.png", visible=False),
            b.w("invAccessory_sel", "invAccessorySelection", 0, 0, 110, 110, visible=False, mouseThrough=True),
        ]),
    ]
    drawer = b.w("box_safe_drawer", "box_safe_drawer", 0, 0, 252, 360, [
        b.img("safe_drawer_bg", "img_safe_drawer_bg", 0, 0, 252, 360, GRAPHITE + "panel-main.png"),
        b.txt("safe_title", "txt_safe_title", 14, 9, 100, 28, "归真匣", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.btn("safe_close", "btn_safe_close", 186, 9, 52, 26, "收起", GRAPHITE + "button-normal.png", PAPER_SOFT,
              font=11, pad=4, tooltip="收起归真匣"),
        b.txt("safe_name", "invSafeTitle", 14, 40, 130, 18, "普通归真匣", 12, COPPER),
        b.txt("safe_size", "txt_safe_size", 146, 40, 92, 18, "2 × 1", 12, MUTED, font=NUM, align="right"),
        b.img("safe_rule", "img_safe_rule", 14, 62, 224, 2, REALM + "title-line-r.png", alpha=0.5),
        b.w("box_safe_content", "box_safe_content", 12, 72, 228, 190, [
            b.glist("list_safe", "list_safe_cells", 59, 68, 110, 54, 2),
            b.img("safe_lock", "img_safe_lock", 90, 71, 48, 48, GRAPHITE + "lock.png", visible=False),
        ], mouseThrough=True),
        small_icon_button(b, "safe_left", "btn_safe_left", 50, 270, 48, "arrow-left.png", "上一档归真匣"),
        b.txt("safe_page", "txt_safe_page", 100, 270, 52, 48, "1 / 4", 12, MUTED, font=NUM, align="center", valign="middle"),
        small_icon_button(b, "safe_right", "btn_safe_right", 154, 270, 48, "arrow-right.png", "下一档归真匣"),
        b.txt("safe_note", "txt_safe_note", 14, 330, 224, 16, "切换档位预览容量 · 未解锁不可存取", 11, MUTED, align="center"),
    ], visible=False, mouseThrough=False)

    return b.w("card_equip", "card_equip", 20, 184, 252, 360, [
        b.img("equip_panel", "img_equip_panel", 0, 0, 252, 360, GRAPHITE + "panel.png"),
        b.txt("equip_title", "txt_equip_title", 14, 9, 120, 28, "装备", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("equip_readout", "txt_equip_readout", 150, 16, 88, 16, "0 / 3", 11, MUTED, font=NUM, align="right"),
        b.txt("label_weapon", "txt_label_weapon", 14, 38, 60, 16, "武器", 11, MUTED, letterSpacing=1),
        b.txt("label_armor", "txt_label_armor", 132, 38, 60, 16, "护甲", 11, MUTED, letterSpacing=1),
        b.w("box_weapon", "box_weapon", 12, 54, 110, 166, weapon_children),
        b.w("box_armor", "box_armor", 130, 54, 110, 166, armor_children),
        b.txt("label_accessory", "txt_label_accessory", 14, 230, 60, 16, "饰品", 11, MUTED, letterSpacing=1),
        b.txt("label_safe", "txt_label_safe", 132, 230, 60, 16, "归真匣", 11, MUTED, letterSpacing=1),
        b.w("box_accessory", "box_accessory", 12, 246, 110, 110, accessory_children),
        b.btn("safe_open", "btn_safe_open", 130, 258, 110, 48, "普通 2×1", GRAPHITE + "button-normal.png", PAPER_SOFT,
              font=12, pad=4, tooltip="展开归真匣"),
        b.txt("safe_hint", "txt_safe_hint", 130, 312, 110, 16, "点击展开", 11, MUTED, align="center"),
        drawer,
    ], mouseThrough=True)


def carry_card(b):
    return b.w("card_carry", "card_carry", 20, 554, 252, 152, [
        b.img("carry_panel", "img_carry_panel", 0, 0, 252, 152, GRAPHITE + "panel.png"),
        b.txt("label_container", "txt_label_container", 14, 10, 60, 16, "容器", 11, MUTED, letterSpacing=1),
        b.w("box_container", "box_container", 12, 26, 110, 110, [
            equip_slot_cells(b, "container_cells", "container", 110, 110, 2, 2, "container"),
            b.img("container_hint", "img_container_hint", 28, 28, 54, 54, GRAPHITE + "hint-container.png"),
            b.txt("container_empty", "txt_container_empty", 0, 86, 110, 16, "空", 11, MUTED, align="center"),
            b.w("invContainer", "invContainer", 0, 0, 110, 110, [
                b.img("invContainer_bg", "invContainerBg", 0, 0, 110, 110, "ui/atlas/module/inventory/item-frame.png", visible=False),
                b.txt("invContainer_text", "invContainerText", 8, 4, 94, 102, "", 15, PAPER, visible=False),
                b.img("invContainer_icon", "invContainerIcon", 6, 6, 98, 98, "ui/atlas/module/inventory/gold-sword.png", visible=False),
                b.w("invContainer_sel", "invContainerSelection", 0, 0, 110, 110, visible=False, mouseThrough=True),
            ]),
        ]),
        b.txt("weight_label", "txt_weight_label", 136, 28, 72, 16, "负重", 11, MUTED, letterSpacing=1),
        b.txt("weight_value", "txt_weight_value", 136, 42, 54, 28, "0", 22, PAPER, font=NUM, bold=True),
        b.txt("weight_limit", "txt_weight_limit", 190, 50, 48, 18, "/ 0", 13, MUTED, font=NUM),
        b.img("weight_track", "img_weight_track", 136, 78, 102, 5, REALM + "prog-track.png"),
        b.img("weight_fill", "img_weight_fill", 136, 78, 102, 5, REALM + "prog-fill-ally.png"),
        b.txt("weight_cap", "txt_weight_cap", 136, 90, 110, 16, "未装备纳虚器", 11, MUTED),
    ], mouseThrough=True)


def talisman_box_widget(b, index, x):
    """符箓匣单格：88×110 整卡槽。内部 invTalisman* 由控制器在运行时改名为 invTalismanSlot{i}*，不进映射表。"""
    k = f"tbox{index}"
    inv = widget(b.vid(k), "invTalisman", 0, 0, 88, 110, [
        image(b.vid(k + "_bg"), "invTalismanBg", 0, 0, 88, 110, "ui/atlas/module/inventory/item-frame.png", visible=False),
        text(b.vid(k + "_txt"), "invTalismanText", 4, 2, 80, 104, "", 13, PAPER, align="right", valign="bottom", visible=False),
        image(b.vid(k + "_icon"), "invTalismanIcon", 0, 0, 88, 110, "ui/atlas/module/inventory/gold-sword.png", visible=False),
        widget(b.vid(k + "_sel"), "invTalismanSelection", 0, 0, 88, 110, visible=False, mouseThrough=True),
    ])
    box = widget(b.vid(f"talisman{index}"), f"box_talisman{index}", x, 0, 88, 110, [
        image(b.vid(k + "_hint"), "img_talisman_hint", 23, 27, 42, 56, GRAPHITE + "hint-talisman.png"),
        inv,
    ])
    b.elements.append(box["_$id"])
    return box


def talisman_box_card(b, x, y, w):
    """符箓匣卡片：5 个 88×110 整卡槽，格距 8（总宽 472），在卡片内水平居中。"""
    left = (w - 472) // 2
    box = {"_$id": b.vid("box_talisman"), "_$type": "GBox", "name": "box_talisman", "width": 472, "height": 110,
           "layout": {"type": 3, "columnGap": 8},
           "_$child": [talisman_box_widget(b, i + 1, i * 96) for i in range(5)]}
    b.elements.append(box["_$id"])
    return b.w("card_talisman", "card_talisman", x, y, w, 160, [
        b.img("talisman_panel", "img_talisman_panel", 0, 0, w, 160, GRAPHITE + "panel.png"),
        b.txt("talisman_title", "txt_talisman_title", 14, 9, 140, 28, "符箓匣", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("talisman_readout", "txt_talisman_readout", w - 14 - 290, 16, 290, 16, "", 11, MUTED, align="right"),
        b.w("battleItemsArea", "battleItemsArea", left, 36, 472, 110, [box], mouseThrough=True),
    ], mouseThrough=True)


def page_tab(b, index, x):
    """仓库页签：Skin / Text / lock 三子节点顺序固定。"""
    k = f"loot{index}"
    page = widget(b.vid(k), f"expLootPage{index}", x, 0, 60, 36, [
        image(b.vid(k + "_skin"), f"expLootPage{index}Skin", 0, 0, 60, 36, GRAPHITE + "page-normal.png"),
        text(b.vid(k + "_txt"), f"expLootPage{index}Text", 0, 0, 60, 36, str(index), 13, MUTED, font=NUM,
             align="center", valign="middle"),
        image(b.vid(k + "_lock"), f"img_page_lock_{index}", 24, 12, 11, 12, GRAPHITE + "lock.png", visible=False),
    ], mouseThrough=False, mouseEnabled=True)
    b.elements.extend([page["_$id"], page["_$child"][0]["_$id"], page["_$child"][1]["_$id"], page["_$child"][2]["_$id"]])
    return page


def source_card_inventory(b):
    tabs = [page_tab(b, i, (i - 1) * 64) for i in range(1, 8)]
    return b.w("sourceArea", "sourceArea", 792, 70, 468, 636, [
        b.img("source_panel", "invRightPanel", 0, 0, 468, 636, GRAPHITE + "panel-main.png"),
        b.txt("source_title", "invSourceTitle", 14, 9, 160, 28, "仓库", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("source_tag", "txt_source_tag", 300, 16, 154, 16, "", 11, MUTED, align="right"),
        b.w("sourcePagesArea", "sourcePagesArea", 11, 44, 446, 36, tabs, mouseThrough=True),
        b.w("sourceItemsArea", "sourceItemsArea", 11, 92, 446, 390, [
            b.glist("list_source", "list_source_cells", 0, 0, 446, 390, 8),
            # 逐件搜索表现层：未揭示物品按自身占格显示尺寸轮廓（节点由控制器按运行时件数生成），活跃轮廓上叠旋转搜索圈。
            b.w("search_outline_layer", "expUnknownLayer", 0, 0, 446, 390, [], mouseThrough=True),
            b.w("search_spinner", "expSearchSpinner", 5, 5, 44, 44, [
                b.img("search_spinner_art", "expSearchSpinnerArt", 22, 22, 44, 44,
                      "ui/atlas/module/expedition/handpainted/inventory-search-spinner.png",
                      anchorX=0.5, anchorY=0.5, color="#f2f1ec"),
            ], visible=False, mouseThrough=True),
            b.w("search_reveal", "expRevealFx", 0, 0, 54, 54, [], visible=False, mouseThrough=True),
        ], mouseThrough=True),
        b.txt("feedback", "txt_inventory_feedback", 12, 496, 444, 22, "", 12, MUTED, valign="middle"),
        b.img("source_rule", "img_source_rule", 12, 532, 444, 2, REALM + "title-line-r.png", alpha=0.55),
        b.btn("sort", "btn_sort", 14, 550, 104, 40, "整理", GRAPHITE + "button-normal.png", PAPER_SOFT,
              font=13, tooltip="整理当前页物品"),
        b.btn("take_all", "btn_take_all", 314, 550, 140, 40, "全部取出", GRAPHITE + "page-selected.png", PAPER,
              icon=GRAPHITE + "arrow-left.png", icon_side="left", icon_size=(13, 13), bold=True,
              tooltip="将当前页物品移入背包"),
    ], mouseThrough=True)


def bag_card(b, hint_text, footer_button):
    return b.w("bagArea", "bagArea", 284, 240, 496, 466, [
        b.img("bag_panel", "invBagPanel", 0, 0, 496, 466, GRAPHITE + "panel.png"),
        b.txt("bag_title", "txt_bag_title", 14, 9, 120, 28, "行囊", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("bag_readout", "txt_bag_readout", 306, 16, 176, 16, "", 11, MUTED, align="right"),
        b.panel("bagItemsArea", "bagItemsArea", 14, 44, 446, 390, [
            *[b.img(f"bag_bg_{i}", f"img_bag_bg_{i}", (i % 8) * 56, (i // 8) * 56, 54, 54, GRAPHITE + "cell-locked.png", bind=False)
              for i in range(56)],
            b.glist("list_bag", "list_bag_cells", 0, 0, 446, 390, 8),
        ], mouseThrough=True),
        b.scrollbar("bag_scrollbar", "box_bag_scrollbar", 464, 44, 12, 390, 64),
        b.img("bag_empty", "img_bag_empty", 237, 239, 54, 54, GRAPHITE + "hint-container.png",
              alpha=0.25, visible=False, anchorX=0.5, anchorY=0.5, scaleX=2, scaleY=2),
        b.txt("bag_hint", "txt_bag_hint", 14, 446, 320, 16, hint_text, 11, MUTED),
        footer_button,
    ], mouseThrough=True)


def drag_feedback(b):
    return b.w("drag_feedback", "box_drag_feedback", 0, 0, 1280, 720, [], mouseThrough=True)


def item_template(b):
    """物品动态节点模板引用（不显示）：让加载器预载 InventoryItem.lh，运行时由控制器实例化。"""
    return {"_$id": b.vid("item_template"), "_$prefab": "dea68779-9e1b-480a-91aa-5c6403275757",
            "name": "box_item_template", "active": True, "x": 0, "y": 0, "visible": False}


# ---------------------------------------------------------------------------
# 行囊视图（SkillBattleInventoryView）
# ---------------------------------------------------------------------------

def build_inventory():
    view = "SkillBattleInventoryView"
    b = Builder(view)
    store_btn = b.btn("store_all", "btn_store_all", 380, 430, 104, 32, "全部存入", GRAPHITE + "button-normal.png",
                      PAPER_SOFT, icon=GRAPHITE + "arrow-right.png", icon_side="right", icon_size=(11, 11),
                      font=12, pad=8, icon_gap=4, tooltip="将背包内物品全部移回仓库")
    popup = header(b, "行囊", 112, "秘境中 · 第 1 / 6 批", "关闭仓库") + [
        role_card(b), equip_card(b), carry_card(b),
        talisman_box_card(b, 284, 70, 496),
        bag_card(b, "选择物品后可拖拽至符箓匣 / 仓库", store_btn),
        source_card_inventory(b),
        drag_feedback(b),
        item_template(b),
    ]
    return b.root(popup)


# ---------------------------------------------------------------------------
# 坊市视图（MarketView）
# ---------------------------------------------------------------------------

CATEGORIES = [
    ("weapon", "武器"), ("armor", "防具"), ("accessory", "饰品"),
    ("container", "纳虚"), ("material", "材料"), ("talisman", "符箓"),
]


def market_pages(b, y):
    return b.w("marketPagesArea", "marketPagesArea", 11, y, 446, 36, [
        small_icon_button(b, "market_prev", "btn_market_prev", 0, 0, 36, "arrow-left.png", "上一页"),
        b.txt("market_page", "txt_market_page", 46, 0, 354, 36, "1 / 1", 13, PAPER, font=NUM,
              align="center", valign="middle"),
        small_icon_button(b, "market_next", "btn_market_next", 410, 0, 36, "arrow-right.png", "下一页"),
    ], mouseThrough=True)


def build_market():
    view = "MarketView"
    b = Builder(view)
    tabs = []
    for i, (code, label) in enumerate(CATEGORIES):
        tabs.append(b.w(f"cat_{code}", f"btn_category_{code}", i * 75, 0, 71, 36, [
            b.img(f"cat_{code}_skin", f"img_category_{code}", 0, 0, 71, 36, GRAPHITE + "page-normal.png"),
            b.txt(f"cat_{code}_txt", f"txt_category_{code}", 3, 0, 65, 36, label, 13, MUTED,
                  align="center", valign="middle"),
        ], mouseThrough=False, mouseEnabled=True))
    sell_btn = b.btn("sell", "btn_sell", 380, 430, 104, 32, "出售", GRAPHITE + "page-selected.png", PAPER,
                     icon=GRAPHITE + "sell.png", icon_side="left", icon_size=(12, 12), font=12, bold=True,
                     pad=13, icon_gap=4, tooltip="出售选中的背包物品")
    source = b.w("sourceArea", "sourceArea", 792, 70, 468, 636, [
        b.img("source_panel", "invRightPanel", 0, 0, 468, 636, GRAPHITE + "panel-main.png"),
        b.txt("source_title", "invSourceTitle", 14, 9, 160, 28, "坊市", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("source_tag", "txt_source_tag", 300, 16, 154, 16, "", 11, MUTED, align="right"),
        b.w("box_market_categories", "box_market_categories", 11, 44, 446, 36, tabs, mouseThrough=True),
        market_pages(b, 88),
        b.w("sourceItemsArea", "sourceItemsArea", 11, 132, 446, 390, [
            b.glist("list_source", "list_source_cells", 0, 0, 446, 390, 8),
        ], mouseThrough=True),
        b.txt("market_empty", "txt_market_empty", 26, 305, 412, 44, "", 15, MUTED, align="center", valign="middle"),
        b.txt("feedback", "txt_inventory_feedback", 12, 536, 444, 22, "", 12, MUTED, valign="middle"),
        b.txt("market_hint", "txt_market_hint", 12, 566, 444, 32,
              "拖商品到行囊或符箓匣即可购买；把行囊物品拖到这里可出售。", 11, MUTED, leading=2),
    ], mouseThrough=True)
    popup = header(b, "坊市", 112, "持有愿力 0", "关闭坊市") + [
        role_card(b), equip_card(b), carry_card(b),
        talisman_box_card(b, 284, 70, 496),
        bag_card(b, "买到的商品会放进这里", sell_btn),
        source,
        drag_feedback(b),
        item_template(b),
    ]
    return b.root(popup)


# ---------------------------------------------------------------------------
# 符箓区域视图（TalismanAreaView）
# ---------------------------------------------------------------------------

def build_talisman():
    view = "TalismanAreaView"
    b = Builder(view)
    # 符箓区：12×6 普通格（72 个 54×54）+ 18 个 110×110 槽位（6 列 × 3 行，步距 112）。
    store_children = []
    for i in range(72):
        store_children.append(b.img(f"store_cell_{i}", f"storeCell{i + 1}", (i % 12) * 56, (i // 12) * 56, 54, 54,
                                    GRAPHITE + "cell.png", bind=False))
    for i in range(18):
        col, row = i % 6, i // 6
        k = f"store_slot_{i}"
        store_children.append(b.w(k, f"storeSlot{i + 1}", col * 112, row * 112, 110, 110, [
            b.img(k + "_bg", f"storeSlot{i + 1}Bg", 0, 0, 110, 110, "ui/atlas/module/inventory/item-frame.png", visible=False),
            b.img(k + "_icon", f"storeSlot{i + 1}Icon", 0, 0, 110, 110, "ui/atlas/module/inventory/gold-sword.png", visible=False),
            b.w(k + "_sel", f"storeSlot{i + 1}Selection", 0, 0, 110, 110, visible=False, mouseThrough=True),
        ], mouseEnabled=True))
    store_card = b.w("card_store", "card_store", 20, 240, 760, 466, [
        b.img("store_panel", "img_store_panel", 0, 0, 760, 466, GRAPHITE + "panel.png"),
        b.txt("store_title", "txt_store_title", 14, 9, 140, 28, "符箓区", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("store_hint", "txt_store_hint", 346, 16, 400, 16, "12 × 6 格 · 每张符箓占 2×2 格 · 共 18 张", 11, MUTED, align="right"),
        b.w("talismanStoreArea", "talismanStoreArea", 45, 44, 670, 334, store_children, mouseThrough=True),
        b.txt("talisman_help", "txt_talisman_help", 14, 392, 732, 44,
              "从右侧仓库 / 坊市拖入符箓存入，每张占 2×2 格、不可叠加，共 18 张。\n"
              "拖到上方符槽装配，拖回右侧放回仓库或出售；不占背包格、不计负重，探索结算不损失。",
              11, MUTED, leading=3),
    ], mouseThrough=True)

    tabs = [page_tab(b, i, (i - 1) * 64) for i in range(1, 8)]
    market_area = market_pages(b, 44)
    market_area["visible"] = False
    source = b.w("sourceArea", "sourceArea", 792, 70, 468, 636, [
        b.img("source_panel", "invRightPanel", 0, 0, 468, 636, GRAPHITE + "panel-main.png"),
        b.txt("source_title", "invSourceTitle", 14, 9, 160, 28, "仓库", 21, PAPER, font=KAI, bold=True, letterSpacing=2),
        b.txt("source_tag", "txt_source_tag", 300, 16, 154, 16, "", 11, MUTED, align="right"),
        b.w("sourcePagesArea", "sourcePagesArea", 11, 44, 446, 36, tabs, mouseThrough=True),
        market_area,
        b.w("sourceItemsArea", "sourceItemsArea", 11, 92, 446, 390, [
            b.glist("list_source", "list_source_cells", 0, 0, 446, 390, 8),
        ], mouseThrough=True),
        b.txt("market_empty", "txt_market_empty", 26, 265, 412, 44, "", 15, MUTED, align="center", valign="middle"),
        b.txt("feedback", "txt_inventory_feedback", 12, 496, 444, 22, "", 12, MUTED, valign="middle"),
        b.img("source_rule", "img_source_rule", 12, 532, 444, 2, REALM + "title-line-r.png", alpha=0.55),
        b.btn("sort", "btn_sort", 14, 550, 104, 40, "整理", GRAPHITE + "button-normal.png", PAPER_SOFT,
              font=13, tooltip="整理当前页物品"),
    ], mouseThrough=True)

    popup = header(b, "符箓区域", 176, "符箓区域 0 / 18 张", "关闭符箓区域") + [
        talisman_box_card(b, 20, 70, 760),
        store_card,
        source,
        drag_feedback(b),
        item_template(b),
    ]
    return b.root(popup)


def main():
    outputs = [
        (INV / "SkillBattleInventoryView.lh", build_inventory()),
        (MARKET / "MarketView.lh", build_market()),
        (INV / "TalismanAreaView.lh", build_talisman()),
    ]
    for path, data in outputs:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        mapper = data["_$comp"][0]
        print("rebuilt", path.relative_to(ROOT), "elements:", len(mapper["elements"]))


if __name__ == "__main__":
    main()
