# -*- coding: utf-8 -*-
"""生成凡阶实时战斗界面预制体。坐标与 RealmCombatRenderer 中的常量保持一致。"""
import json
import uuid
from pathlib import Path

ROOT_ID = "0dc088c35211282df9e02be91842c097"
MAPPER = "3593fc26-337e-42e3-92dc-1b9c2bb8f988"
OUT = Path(r"E:\NowChange\ItemChangeWorld\assets\ui\prefab\module\skillBattle\RealmCombatTestView.lh")

PANEL = "ui/atlas/module/warehouse/graphite/panel-main.png"
CARD = "ui/atlas/module/warehouse/graphite/panel.png"
BUTTON = "ui/atlas/module/warehouse/graphite/button-normal.png"
LOCK = "ui/atlas/module/warehouse/graphite/lock.png"
BG = "ui/texture/skillBattle/cards/battle-bg-warm.png"
BAR_BG = "ui/texture/skillBattle/cards/ui/bar-bg.png"
BAR_HP = "ui/texture/skillBattle/cards/ui/bar-hp.png"
BAR_ENEMY = "ui/texture/skillBattle/cards/ui/bar-enemy.png"
FLASH = "ui/texture/skillBattle/cards/ui/flash.png"
PLAYER = "ui/texture/skillBattle/cards/card-player.png"
ENEMY = "ui/texture/skillBattle/cards/card-enemy-spear.png"

TEXT = "#ece4d5"
MUTED = "#a99d8c"
COPPER = "#c99d6c"
INK = "#1b1816"
EMBER = "#e59b5d"

bound = []


def nid():
    return uuid.uuid4().hex


def bind(node):
    bound.append(node["_$id"])
    return node


def widget(name, x, y, w, h, **extra):
    node = {"_$id": nid(), "_$type": "GWidget", "name": name, "x": x, "y": y, "width": w, "height": h}
    node.update(extra)
    return node


def image(name, x, y, w, h, src, **extra):
    node = {
        "_$id": nid(), "_$type": "GImage", "name": name,
        "x": x, "y": y, "width": w, "height": h,
        "src": src, "autoSize": False, "mouseEnabled": False,
    }
    node.update(extra)
    return node


def label(name, x, y, w, h, value, size, color, align="left", **extra):
    node = {
        "_$id": nid(), "_$type": "GTextField", "name": name,
        "x": x, "y": y, "width": w, "height": h,
        "text": value, "fontSize": size, "color": color,
        "align": align, "valign": "middle", "overflow": "shrink",
        "wordWrap": False, "mouseEnabled": False,
    }
    node.update(extra)
    return node


def card(index, x, y):
    box = widget(f"btn_card{index}", x, y, 132, 120)
    box["_$child"] = [
        image(f"img_cardFace{index}", 0, 0, 132, 120, CARD),
        bind(label(f"txt_cardMark{index}", 0, 2, 132, 56, "符", 36, COPPER, "center", font="KaiTi")),
        bind(label(f"txt_cardName{index}", 6, 58, 120, 26, "符箓", 16, TEXT, "center")),
        bind(label(f"txt_cardCount{index}", 0, 84, 132, 26, "×0", 15, COPPER, "center")),
        bind(label(f"txt_cardCd{index}", 0, 16, 132, 34, "", 18, TEXT, "center", visible=False, stroke=3, strokeColor=INK)),
    ]
    return bind(box)


def command(index, x):
    box = widget(f"btn_cmd{index}", x, 54, 100, 30)
    box["_$child"] = [
        image(f"img_cmdFace{index}", 0, 0, 100, 30, BUTTON),
        bind(label(f"txt_cmd{index}", 4, 0, 92, 30, "操作", 14, TEXT, "center")),
    ]
    return bind(box)


adapter_id = nid()
children = [
    image("screenBackground", 0, 0, 1280, 720, BG),
    image("img_player", 136, 126, 277, 460, PLAYER),
    image("img_flashPlayer", 136, 126, 277, 460, FLASH, visible=False, alpha=0),
    image("img_enemy", 797, 186, 323, 400, ENEMY),
    image("img_flashEnemy", 797, 186, 323, 400, FLASH, visible=False, alpha=0),
    image("img_playerPlate", 12, 12, 408, 86, PANEL),
    image("img_enemyPlate", 860, 12, 408, 86, PANEL),
    bind(label("txt_playerName", 28, 20, 84, 34, "散修", 24, TEXT, font="KaiTi")),
    image("img_playerHpTrack", 112, 32, 286, 12, BAR_BG),
    bind(image("img_playerHpFill", 113, 34, 284, 8, BAR_HP)),
    bind(label("txt_playerHp", 112, 22, 286, 28, "0/0", 15, TEXT, "center", stroke=3, strokeColor=INK)),
    bind(label("txt_playerNext", 28, 54, 188, 30, "下一击", 16, COPPER)),
    bind(label("txt_playerStatus", 214, 54, 188, 30, "", 13, MUTED, "right")),
    bind(label("txt_enemyName", 1164, 20, 88, 34, "敌人", 24, TEXT, "right", font="KaiTi")),
    image("img_enemyHpTrack", 882, 32, 286, 12, BAR_BG),
    bind(image("img_enemyHpFill", 883, 34, 284, 8, BAR_ENEMY)),
    bind(label("txt_enemyHp", 882, 22, 286, 28, "0/0", 15, TEXT, "center", stroke=3, strokeColor=INK)),
    bind(label("txt_enemyNext", 980, 54, 270, 30, "下一击", 16, COPPER, "right")),
    bind(label("txt_enemyStatus", 878, 54, 180, 30, "", 13, MUTED)),
    bind(label("txt_autoTitle", 430, 12, 420, 36, "自动普攻", 28, COPPER, "center", font="KaiTi")),
    command(0, 431),
    command(1, 537),
    command(2, 643),
    command(3, 749),
    bind(label("txt_notice", 240, 108, 800, 26, "", 16, EMBER, "center", stroke=3, strokeColor=INK)),
    image("img_tray", 170, 512, 940, 200, PANEL),
    label("txt_trayTitle", 430, 518, 420, 28, "符匣", 20, TEXT, "center", font="KaiTi"),
    image("img_lock", 742, 522, 20, 20, LOCK),
    label("txt_lock", 766, 518, 160, 28, "战中不可补符", 14, MUTED),
    bind(label("txt_cd", 188, 518, 250, 28, "共用冷却", 15, COPPER)),
]
children.extend(card(i, 282 + i * 146, 554) for i in range(5))
children.extend([
    image("img_cdTrack", 282, 684, 716, 8, BAR_BG),
    bind(image("img_cdFill", 283, 685, 714, 6, BAR_ENEMY)),
    bind(label("txt_floatPlayer", 180, 250, 180, 40, "", 28, "#fff6ea", "center", visible=False, stroke=4, strokeColor=INK)),
    bind(label("txt_floatEnemy", 860, 260, 200, 40, "", 28, "#fff6ea", "center", visible=False, stroke=4, strokeColor=INK)),
])
for node in children:
    if node["name"] in ("img_player", "img_flashPlayer", "img_enemy", "img_flashEnemy"):
        bind(node)

adapter = {
    "_$id": adapter_id,
    "_$type": "GWidget",
    "name": "adapter",
    "width": 1280,
    "height": 720,
    "mouseThrough": True,
    "_$child": children,
}
root = {
    "_$ver": 1,
    "_$id": ROOT_ID,
    "_$type": "GWidget",
    "name": "RealmCombatTestView",
    "width": 1280,
    "height": 720,
    "_$comp": [{
        "_$type": MAPPER,
        "scriptPath": "../src/script/games/ui/components/ElementMapper.ts",
        "adapter": {"_$ref": adapter_id},
        "elements": [{"_$ref": item} for item in bound],
        "prefabs": None,
        "mapperType": 4,
    }],
    "_$child": [adapter],
}
OUT.write_text(json.dumps(root, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"nodes bound {len(bound)} -> {OUT}")
