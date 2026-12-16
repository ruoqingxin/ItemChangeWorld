# -*- coding: utf-8 -*-
"""生成凡阶实时战斗界面预制体（最终定版「末法残景 · 温铜克制」）。
坐标与 RealmCombatRenderer.ts 中的常量、切图脚本 prepare-realm-combat-ui.cjs 保持一致。
"""
import json
import uuid
from pathlib import Path

ROOT_ID = "0dc088c35211282df9e02be91842c097"
MAPPER = "3593fc26-337e-42e3-92dc-1b9c2bb8f988"
OUT = Path(__file__).resolve().parents[1] / "assets/ui/prefab/module/skillBattle/RealmCombatTestView.lh"

BG = "ui/texture/skillBattle/cards/battle-bg-warm.png"
FLASH = "ui/texture/skillBattle/cards/ui/flash.png"
PLAYER = "ui/texture/skillBattle/cards/card-player.png"
ENEMY = "ui/texture/skillBattle/cards/card-enemy-wolf.png"
UI = "ui/texture/skillBattle/realm/"

TEXT = "#f4ecdf"
PAPER = "#f0e8da"
MUTED = "#9e9284"
DIM = "#998d7f"
COPPER = "#c8ad8f"
EMBER = "#ecc08a"
INK = "#12100e"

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


def plate(is_player):
    """顶栏状态牌：466×104，含头像环、名号、气血、下一击/进度、属性、护盾徽标。"""
    nodes = []
    if is_player:
        ix = 114                  # 信息列左缘
        nodes += [
            image("img_playerPlate", 18, 16, 466, 104, UI + "plate.png"),
            image("img_playerRing", 35, 36, 66, 66, UI + "portrait-ring.png"),
            bind(image("img_playerAvatar", 38, 39, 60, 60, UI + "avatar-player.png", mouseEnabled=True)),
            bind(label("txt_playerName", ix, 32, 130, 34, "散修", 28, TEXT, font="KaiTi", bold=True)),
            bind(label("txt_playerHp", 329, 37, 100, 22, "0", 17, TEXT, "right", bold=True)),
            bind(label("txt_playerHpMax", 431, 40, 36, 18, "/ 0", 12, DIM)),
            image("img_playerHpTrack", ix, 68, 353, 13, UI + "hp-track.png"),
            bind(image("img_playerHpGhost", ix + 1, 69, 351, 11, UI + "hp-ghost.png")),
            bind(image("img_playerHpFill", ix + 1, 69, 351, 11, UI + "hp-fill-ally.png")),
            image("img_playerHpTicks", ix, 68, 353, 13, UI + "hp-ticks.png"),
            bind(label("txt_playerNextLabel", ix, 87, 42, 18, "下一击", 11, "#b3a696")),
            bind(label("txt_playerNext", 154, 85, 46, 20, "—", 14, EMBER, bold=True)),
            image("img_playerProgTrack", 203, 93, 46, 4, UI + "prog-track.png"),
            bind(image("img_playerProgFill", 204, 94, 44, 2, UI + "prog-fill-ally.png")),
            bind(label("txt_playerStats", 256, 87, 149, 18, "攻 0  甲 0  速 0", 11, MUTED, "right")),
            bind(image("img_playerShieldChip", 413, 87, 54, 18, UI + "shield-chip.png", visible=False)),
            bind(label("txt_playerShield", 413, 87, 54, 18, "", 11, "#efe3cf", "center", bold=True, visible=False)),
            bind(label("txt_playerStatus", ix, 122, 220, 16, "", 11, "#d5a06c", visible=False)),
        ]
    else:
        ix = 813                  # 信息列左缘
        nodes += [
            image("img_enemyPlate", 796, 16, 466, 104, UI + "plate.png"),
            image("img_enemyRing", 1179, 36, 66, 66, UI + "portrait-ring.png"),
            bind(image("img_enemyAvatar", 1182, 39, 60, 60, UI + "avatar-wolf.png", mouseEnabled=True)),
            bind(label("txt_enemyName", 1010, 32, 156, 34, "敌人", 28, TEXT, "right", font="KaiTi", bold=True)),
            bind(label("txt_enemyHp", 813, 37, 50, 22, "0", 17, TEXT, bold=True)),
            bind(label("txt_enemyHpMax", 864, 40, 44, 18, "/ 0", 12, DIM)),
            image("img_enemyHpTrack", ix, 68, 353, 13, UI + "hp-track.png"),
            bind(image("img_enemyHpGhost", ix + 1, 69, 351, 11, UI + "hp-ghost.png")),
            bind(image("img_enemyHpFill", ix + 1, 69, 351, 11, UI + "hp-fill-foe.png")),
            bind(image("img_enemyHpEdge", ix + 1, 69, 2, 11, UI + "hp-foe-edge.png", visible=False)),
            image("img_enemyHpTicks", ix, 68, 353, 13, UI + "hp-ticks.png"),
            bind(label("txt_enemyStats", 875, 87, 190, 18, "攻 0  甲 0  速 0", 11, MUTED, "left")),
            bind(image("img_enemyShieldChip", 813, 87, 54, 18, UI + "shield-chip.png", visible=False)),
            bind(label("txt_enemyShield", 813, 87, 54, 18, "", 11, "#efe3cf", "center", bold=True, visible=False)),
            bind(label("txt_enemyNextLabel", 1063, 87, 42, 18, "下一击", 11, "#b3a696")),
            bind(label("txt_enemyNext", 1105, 85, 61, 20, "—", 14, "#dfa092", bold=True)),
            image("img_enemyProgTrack", 1012, 93, 46, 4, UI + "prog-track.png"),
            bind(image("img_enemyProgFill", 1013, 94, 44, 2, UI + "prog-fill-foe.png")),
            bind(label("txt_enemyStatus", 920, 122, 246, 16, "", 11, "#d5a06c", "right", visible=False)),
        ]
    return nodes


def command(index, x):
    box = widget(f"btn_cmd{index}", x, 64, 68, 24)
    box["_$child"] = [
        bind(image(f"img_cmdFace{index}", 0, 0, 68, 24, UI + "btn-cmd.png", mouseEnabled=True)),
        bind(label(f"txt_cmd{index}", 0, 0, 68, 24, "操作", 12, "#d6c9b8", "center")),
    ]
    return bind(box)


def card(index, x, y=571):
    """五格符匣中的一格：222×110，74×92 插画窗 + 五行朱印 + 符名/库存/类型/效果/状态。"""
    box = widget(f"btn_card{index}", x, y, 222, 110)
    box["_$child"] = [
        bind(image(f"img_cardFace{index}", 0, 0, 222, 110, UI + "slot.png", mouseEnabled=True)),
        bind(image(f"img_cardArt{index}", 10, 9, 74, 92, UI + "art-fire.png")),
        bind(image(f"img_cardVeil{index}", 10, 9, 74, 92, UI + "cool-veil-00.png", visible=False)),
        bind(label(f"txt_cardCool{index}", 10, 9, 74, 92, "", 19, "#f6cf9f", "center", bold=True,
                   visible=False, stroke=2, strokeColor="#0b0908")),
        bind(image(f"img_cardSealBg{index}", 15, 14, 20, 20, UI + "seal-fire.png")),
        bind(label(f"txt_cardSeal{index}", 15, 14, 20, 20, "火", 13, "#fbf2e2", "center", font="KaiTi", bold=True)),
        bind(label(f"txt_cardName{index}", 93, 16, 82, 24, "符箓", 20, "#f3eadc", font="KaiTi", bold=True)),
        bind(label(f"txt_cardCount{index}", 168, 18, 42, 20, "×0", 15, "#cba982", "right", bold=True)),
        bind(image(f"img_cardChipBg{index}", 93, 44, 36, 17, UI + "chip.png")),
        bind(label(f"txt_cardRole{index}", 93, 44, 36, 17, "攻伐", 11, "#d9cab5", "center")),
        bind(label(f"txt_cardEffect{index}", 133, 45, 77, 15, "", 11, "#a19587")),
        bind(image(f"img_cardDot{index}", 93, 73, 4, 4, UI + "status-dot.png")),
        bind(label(f"txt_cardState{index}", 101, 68, 110, 15, "可用", 11, "#a19587")),
        bind(image(f"img_cardCoolTrackBg{index}", 93, 89, 117, 2, UI + "cool-track-bg.png", visible=False)),
        bind(image(f"img_cardCoolTrackFill{index}", 93, 89, 117, 2, UI + "cool-track-fill.png", visible=False)),
    ]
    return bind(box)


adapter_id = nid()
children = [
    image("screenBackground", 0, 0, 1280, 720, BG),
    image("img_sceneGrade", 0, 0, 1280, 720, UI + "scene-grade.png"),
    image("img_shadowPlayer", 216, 536, 158, 20, UI + "shadow-player.png"),
    image("img_shadowEnemy", 892, 534, 252, 20, UI + "shadow-enemy.png"),
    bind(image("img_player", 171, 101, 275, 458, PLAYER)),
    bind(image("img_flashPlayer", 171, 101, 275, 458, FLASH, visible=False, alpha=0)),
    bind(image("img_enemy", 868, 198, 316, 352, ENEMY)),
    bind(image("img_flashEnemy", 868, 198, 316, 352, FLASH, visible=False, alpha=0)),
]
children += plate(True)
children += [
    image("img_titleLineL", 512, 39, 28, 1, UI + "title-line-l.png"),
    image("img_titleLineR", 740, 39, 28, 1, UI + "title-line-r.png"),
    bind(label("txt_autoTitle", 550, 20, 180, 36, "自动普攻", 28, PAPER, "center", font="KaiTi", bold=True)),
    command(0, 498),
    command(1, 570),
    command(2, 642),
    command(3, 714),
    bind(label("txt_notice", 240, 94, 800, 20, "", 13, "#dca173", "center", stroke=1, strokeColor=INK)),
]
children += plate(False)
children += [
    image("img_pouchFade", 0, 538, 1280, 182, UI + "pouch-fade.png"),
    image("img_pouchRuleL", 444, 556, 112, 1, UI + "pouch-rule-l.png"),
    image("img_pouchRuleR", 724, 556, 112, 1, UI + "pouch-rule-r.png"),
    bind(label("txt_trayTitle", 560, 545, 48, 22, "符匣", 21, COPPER, "center", font="KaiTi", bold=True)),
    image("img_lock", 622, 550, 13, 13, UI + "lock-icon.png"),
    bind(label("txt_lock", 640, 545, 90, 22, "战中不可补符", 11, "#a3978a")),
]
children += [card(i, 65 + i * 232) for i in range(5)]
children += [
    bind(label("txt_cd", 397, 682, 58, 18, "共用冷却", 11, "#bfb2a1", "right")),
    image("img_cdTrack", 465, 689, 360, 4, UI + "shared-track-bg.png"),
    bind(image("img_cdFill", 466, 690, 358, 2, UI + "shared-track-fill.png")),
    bind(label("txt_cdValue", 835, 680, 66, 20, "就绪", 14, "#eab77f", bold=True)),
    bind(label("txt_floatPlayer", 170, 150, 220, 48, "", 44, "#f7eddd", "center", bold=True,
               visible=False, stroke=4, strokeColor="#221914")),
    bind(label("txt_floatPlayerNote", 170, 198, 220, 18, "", 11, "#e6b98c", "center", visible=False,
               stroke=2, strokeColor="#0b0908")),
    bind(label("txt_floatEnemy", 948, 132, 220, 48, "", 44, "#f7eddd", "center", bold=True,
               visible=False, stroke=4, strokeColor="#221914")),
    bind(label("txt_floatEnemyNote", 948, 180, 220, 18, "", 11, "#e6b98c", "center", visible=False,
               stroke=2, strokeColor="#0b0908")),
]


# 所有节点统一绑定，确保脚本访问的节点都在 ElementMapper 中显式登记。
def bind_all(node):
    if isinstance(node, dict):
        if "_$id" in node and node["_$id"] != adapter_id and node["_$id"] not in bound:
            bound.append(node["_$id"])
        for child in node.get("_$child", []):
            bind_all(child)


for node in children:
    bind_all(node)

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
