# -*- coding: utf-8 -*-
"""2026-12-20 全局观感精修（幂等）：
1. UIMessageTipView：默认白底 29px 大字 → 温铜提示胶囊（map-notice-panel 九宫格 + 15px），顶栏下方居中；
2. LobbySaveView：去掉开发用「Spine 皮肤组合测试」入口；弹窗回到 settings-panel 原生 520×352（不再拉伸）；
   主按钮改余烬亮面、次要改 ghost，并为标题加发丝线；
3. LobbySettingsView：标题发丝线、两行等高居中、图标/勾选收敛一档；
4. SkillBattleConfirmView：弃用拉伸的 warehouse-body 与 tooltip 按钮，改为 560×340 面板 + 压暗层 + 楷体标题 +
   ghost/primary 页脚；层级与文案延续（对话框节点名保持兼容）；
5. TalismanCraftView：页头加发丝线、筛选页签 32 高（选中 page-selected）、右侧详情收进面板、页脚 ghost/primary 与箭头；
6. LobbyView：移除未使用的底部公告条（box_notice）并修正角色副标题占位。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PREFAB = ROOT / "assets/ui/prefab/module"

RULE = "ui/texture/skillBattle/realm/title-line-r.png"
GRAPHITE = "ui/atlas/module/warehouse/graphite/"


def load(rel):
    return json.loads((PREFAB / rel).read_text(encoding="utf-8"))


def save(rel, data):
    (PREFAB / rel).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def nodes(data):
    out = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("_$id") and node.get("_$type"):
                out.append(node)
            for child in node.get("_$child", []):
                walk(child)
    walk(data)
    return out


def find(data, name):
    hits = [n for n in nodes(data) if n.get("name") == name]
    assert len(hits) == 1, f"{name}: {len(hits)}"
    return hits[0]


def children(node):
    return node.setdefault("_$child", [])


def set_geom(node, x=None, y=None, width=None, height=None):
    for key, value in (("x", x), ("y", y), ("width", width), ("height", height)):
        if value is not None:
            node[key] = value


def img(nid, name, x, y, w, h, src, alpha=None, mouse=False, grid=None):
    out = {"_$id": nid, "_$type": "GImage", "name": name, "x": x, "y": y, "width": w, "height": h,
           "src": src, "autoSize": False, "mouseEnabled": mouse}
    if alpha is not None:
        out["alpha"] = alpha
    if grid:
        out["sizeGrid"] = grid
    return out


def text(nid, name, x, y, w, h, value, size, color, font="Microsoft YaHei", align="left",
         valign="middle", bold=None, wrap=None, shrink=True, leading=None):
    out = {"_$id": nid, "_$type": "GTextField", "name": name, "x": x, "y": y, "width": w, "height": h,
           "text": value, "font": font, "fontSize": size, "color": color, "align": align,
           "valign": valign, "mouseEnabled": False}
    if bold is not None:
        out["bold"] = bold
    if wrap is not None:
        out["wordWrap"] = wrap
    if shrink:
        out["overflow"] = "shrink"
    if leading is not None:
        out["leading"] = leading
    return out


def ensure_mapper(data, ids):
    comp = data["_$comp"][0]
    elements = comp.setdefault("elements", [])
    have = {item.get("_$ref") for item in elements}
    for nid in ids:
        if nid not in have:
            elements.append({"_$ref": nid})
            have.add(nid)


def drop_mapper(data, ids):
    elements = data["_$comp"][0]["elements"]
    drop = set(ids)
    data["_$comp"][0]["elements"] = [item for item in elements if item.get("_$ref") not in drop]


def ensure_child(parent, node, before=None):
    kids = children(parent)
    replaced = False
    for index, kid in enumerate(kids):
        if kid.get("name") == node["name"]:
            kids[index] = node
            replaced = True
            break
    if not replaced:
        index = next((i for i, k in enumerate(kids) if before and k.get("name") == before), len(kids))
        kids.insert(index, node)


# ---------------------------------------------------------------- 1. 浮动提示
def polish_tip():
    rel = "tips/UIMessageTipView.lh"
    data = load(rel)
    bg = find(data, "img_bg")
    bg.update({
        "x": 640, "y": 92, "width": 280, "height": 44,
        "anchorX": 0.5, "anchorY": 0.5,
        "src": "ui/atlas/module/expedition/handpainted/map-notice-panel.png",
        "alpha": 0.97, "autoSize": False, "mouseEnabled": False, "sizeGrid": "10,10,10,10,0",
        "relations": [{"_$type": "Relation", "target": {"_$ref": data["_$id"]}, "data": [6, 0]}],
    })
    content = find(data, "txt_content")
    content.pop("maxWidth", None)
    content.update({
        "x": 140, "y": 22, "width": 240, "height": 24,
        "font": "Microsoft YaHei", "fontSize": 15, "color": "#f4ecdf",
        "align": "center", "valign": "middle", "overflow": "shrink", "wordWrap": False,
        "html": False,
    })
    save(rel, data)


# ---------------------------------------------------------------- 2. 创建/发现存档
def polish_save():
    rel = "lobby/LobbySaveView.lh"
    data = load(rel)
    dialog = find(data, "box_save_dialog")
    set_geom(dialog, y=184, width=520, height=352)
    find(data, "img_save_panel").update({"width": 520, "height": 352})

    # 去掉开发用皮肤组合测试入口。
    removed = {"save_skin_preview"}
    prefix = dialog.get("_$child", [])
    dialog["_$child"] = [c for c in prefix if c.get("name") != "btn_skin_preview"]
    drop_mapper(data, removed)

    set_geom(find(data, "txt_save_title"), 0, 20, 520, 42)
    ensure_child(dialog, img("save_rule", "img_save_rule", 44, 76, 432, 2, RULE, alpha=0.45), before="txt_save_title")
    find(data, "txt_save_detail").update({"x": 44, "y": 88, "width": 432, "height": 56, "fontSize": 15})
    find(data, "txt_save_status").update({"x": 44, "y": 146, "width": 432, "height": 46, "fontSize": 13})
    find(data, "txt_save_error").update({"x": 44, "y": 194, "width": 432, "height": 44, "fontSize": 13})

    confirm = find(data, "btn_save_confirm")
    set_geom(confirm, 266, 268, 152, 46)
    find(data, "img_save_confirm").update({"width": 152, "height": 46, "src": GRAPHITE + "page-selected.png"})
    label = find(data, "txt_save_confirm")
    set_geom(label, 8, 4, 136, 38)
    label.update({"fontSize": 15, "color": "#f4ecdf", "bold": True})
    reset = find(data, "btn_save_reset")
    set_geom(reset, 102, 268, 152, 46)
    find(data, "img_save_reset").update({"width": 152, "height": 46, "src": GRAPHITE + "button-normal.png"})
    label = find(data, "txt_save_reset")
    set_geom(label, 8, 4, 136, 38)
    label.update({"fontSize": 15, "color": "#d0907f"})
    ensure_mapper(data, ["save_rule"])
    # 确保按钮文字在皮肤之后渲染，且皮肤在按钮内原点对齐。
    for button, skin_name, text_name in (("btn_save_confirm", "img_save_confirm", "txt_save_confirm"),
                                         ("btn_save_reset", "img_save_reset", "txt_save_reset")):
        node = find(data, button)
        skin, label = find(data, skin_name), find(data, text_name)
        others = [c for c in node.get("_$child", []) if c.get("name") not in (skin_name, text_name)]
        node["_$child"] = [skin, label] + others
        skin.setdefault("x", 0)
        skin.setdefault("y", 0)
    save(rel, data)


# ---------------------------------------------------------------- 3. 设置
def polish_settings():
    rel = "lobby/LobbySettingsView.lh"
    data = load(rel)
    dialog = find(data, "box_settings")
    set_geom(find(data, "txt_settings_title"), 0, 24, 520, 40)
    close = find(data, "btn_close")
    set_geom(close, 456, 20, 44, 44)
    ensure_child(dialog, img("settings_rule", "img_settings_rule", 44, 78, 432, 2, RULE, alpha=0.45), before="btn_music")
    for button_name, icon_name, text_name, check_name, y in (
        ("btn_music", "img_music", "txt_music", "img_music_check", 98),
        ("btn_sound", "img_sound", "txt_sound", "img_sound_check", 170),
    ):
        button = find(data, button_name)
        set_geom(button, 60, y, 400, 60)
        find(data, icon_name).update({"x": 10, "y": 18, "width": 24, "height": 24})
        find(data, text_name).update({"x": 48, "y": 18, "width": 256, "height": 24, "fontSize": 15, "valign": "middle"})
        box = find(data, "img_" + button_name[4:] + "_box")
        box.update({"x": 352, "y": 14, "width": 32, "height": 32})
        check = find(data, check_name)
        check.update({"x": 357, "y": 19, "width": 22, "height": 22})
    ensure_child(dialog, img("settings_row_rule", "img_settings_row_rule", 72, 162, 376, 2, RULE, alpha=0.28),
                 before="btn_sound")
    find(data, "txt_settings_message").update({"x": 52, "y": 298, "width": 416, "height": 32})
    ensure_mapper(data, ["settings_rule", "settings_row_rule"])
    save(rel, data)


# ---------------------------------------------------------------- 4. 通用确认弹窗
def polish_confirm():
    rel = "gameplay/SkillBattleConfirmView.lh"
    old = load(rel)
    adapter_id = "region_94"
    data = {
        "_$ver": 1,
        "_$id": "page_SkillBattleConfirmView",
        "_$type": "GWidget",
        "name": "SkillBattleConfirmView",
        "width": 1280,
        "height": 720,
        "_$comp": [{
            "_$type": old["_$comp"][0]["_$type"],
            "scriptPath": "../src/script/games/ui/components/ElementMapper.ts",
            "adapter": {"_$ref": adapter_id},
            "elements": [
                {"_$ref": adapter_id},
                {"_$ref": "dialog_dim"},
                {"_$ref": "region_93"},
                {"_$ref": "dialog_82"},
                {"_$ref": "dialog_rule"},
                {"_$ref": "dialog_83"},
                {"_$ref": "dialog_84"},
                {"_$ref": "dialog_85"},
                {"_$ref": "dialog_87"},
                {"_$ref": "dialog_88"},
                {"_$ref": "dialog_86"},
                {"_$ref": "dialog_90"},
                {"_$ref": "dialog_91"},
                {"_$ref": "dialog_89"},
            ],
            "mapperType": 2,
        }],
        "_$child": [{
            "_$id": adapter_id, "_$type": "GWidget", "name": "adapter",
            "x": 0, "y": 0, "width": 1280, "height": 720, "mouseThrough": True,
            "relations": [{"_$type": "Relation", "target": {"_$ref": "page_SkillBattleConfirmView"}, "data": [1, 0, 2, 0]}],
            "_$child": [
                dict(img("dialog_dim", "dialogDim", 0, 0, 1280, 720, GRAPHITE + "dim.png", mouse=True), relations=[
                    {"_$type": "Relation", "target": {"_$ref": adapter_id}, "data": [1, 0, 2, 0]}]),
                {
                    "_$id": "region_93", "_$type": "GWidget", "name": "dialogArea",
                    "x": 360, "y": 212, "width": 560, "height": 296, "mouseThrough": False,
                    "relations": [{"_$type": "Relation", "target": {"_$ref": adapter_id}, "data": [6, 0, 13, 0]}],
                    "_$child": [
                        img("dialog_82", "dialogBackground", 0, 0, 560, 296, GRAPHITE + "panel.png"),
                        img("dialog_rule", "dialogRule", 36, 68, 488, 2, RULE, alpha=0.55),
                        text("dialog_83", "dialogTitle", 36, 22, 488, 40, "确认", 29, "#f4ecdf", font="KaiTi",
                             wrap=False),
                        text("dialog_84", "dialogDetail", 36, 86, 488, 88, "", 15, "#d0c4b4",
                             valign="top", wrap=True, leading=7),
                        text("dialog_85", "dialogError", 36, 178, 488, 38, "", 13, "#d0907f", wrap=True),
                        {
                            "_$id": "dialog_87", "_$type": "GWidget", "name": "dialogCancel",
                            "x": 212, "y": 230, "width": 140, "height": 44, "mouseEnabled": True,
                            "_$child": [
                                img("dialog_88", "dialogCancelSkin", 0, 0, 140, 44, GRAPHITE + "button-normal.png"),
                                text("dialog_86", "dialogCancelText", 12, 11, 116, 22, "取消", 14, "#d0c4b4",
                                     align="center"),
                            ],
                        },
                        {
                            "_$id": "dialog_90", "_$type": "GWidget", "name": "dialogConfirm",
                            "x": 368, "y": 230, "width": 156, "height": 44, "mouseEnabled": True,
                            "_$child": [
                                img("dialog_91", "dialogConfirmSkin", 0, 0, 156, 44, GRAPHITE + "page-selected.png"),
                                text("dialog_89", "dialogConfirmText", 10, 11, 136, 22, "确认", 14, "#f4ecdf",
                                     align="center", bold=True),
                            ],
                        },
                    ],
                },
            ],
        }],
    }
    save(rel, data)


# ---------------------------------------------------------------- 5. 制符
def polish_craft():
    rel = "inventory/TalismanCraftView.lh"
    data = load(rel)
    panel = find(data, "box_panel")
    kicker = find(data, "txt_kicker")
    kicker.update({"x": 48, "y": 29, "width": 460, "height": 18, "fontSize": 11, "color": "#c8ad8f",
                   "valign": "middle", "wordWrap": False})
    title = find(data, "txt_title")
    title.update({"x": 48, "y": 46, "width": 400, "height": 44, "valign": "middle", "wordWrap": False})
    wish = find(data, "txt_wish")
    wish.update({"x": 470, "y": 62, "width": 482, "height": 22, "fontSize": 13, "color": "#c8ad8f",
                 "align": "right", "valign": "middle", "wordWrap": False})
    ensure_child(panel, img("talisman_craft_head_rule", "img_head_rule", 48, 104, 904, 2, RULE, alpha=0.6),
                 before="btn_filter_all")
    for index, key in enumerate(("all", "craftable", "unlocked", "locked")):
        button = find(data, f"btn_filter_{key}")
        set_geom(button, 48 + index * 112, 116, 104, 32)
        skin = find(data, f"btn_filter_{key}_skin")
        skin.update({"x": 0, "y": 0, "width": 104, "height": 32, "src": GRAPHITE + "page-normal.png"})
        label = find(data, f"txt_filter_{key}")
        label.update({"x": 4, "y": 5, "width": 96, "height": 22, "fontSize": 13, "color": "#a3978a",
                      "align": "center", "valign": "middle", "wordWrap": False})
    find(data, "list_recipes").update({"x": 48, "y": 158, "width": 432, "height": 352})
    ensure_child(panel, img("talisman_craft_detail_bg", "img_detail_bg", 494, 112, 458, 400, GRAPHITE + "panel.png"),
                 before="txt_detail_name")
    find(data, "txt_detail_name").update({
        "x": 514, "y": 128, "width": 418, "height": 36, "font": "KaiTi", "fontSize": 21,
        "color": "#f4ecdf", "valign": "middle", "wordWrap": False, "overflow": "shrink"})
    find(data, "txt_detail_meta").update({
        "x": 514, "y": 166, "width": 418, "height": 22, "fontSize": 13, "color": "#a3978a",
        "valign": "middle", "wordWrap": False, "overflow": "shrink"})
    find(data, "txt_detail_desc").update({
        "x": 514, "y": 192, "width": 418, "height": 148, "fontSize": 15, "color": "#d0c4b4",
        "valign": "top", "wordWrap": True, "leading": 6})
    find(data, "txt_detail_materials").update({
        "x": 514, "y": 344, "width": 418, "height": 104, "fontSize": 15, "color": "#d0c4b4",
        "valign": "top", "wordWrap": True, "leading": 4})
    find(data, "txt_detail_cost").update({
        "x": 514, "y": 452, "width": 418, "height": 22, "fontSize": 14, "color": "#ecc08a",
        "valign": "middle", "wordWrap": False, "overflow": "shrink"})
    find(data, "txt_detail_unlock").update({
        "x": 514, "y": 478, "width": 418, "height": 22, "fontSize": 14, "color": "#8fa591",
        "valign": "middle", "wordWrap": False, "overflow": "shrink"})
    find(data, "txt_feedback").update({
        "x": 196, "y": 542, "width": 540, "height": 32, "fontSize": 13, "color": "#a3978a",
        "align": "center", "valign": "middle", "wordWrap": True, "overflow": "shrink"})

    back = find(data, "btn_back")
    set_geom(back, 48, 536, 128, 44)
    back_skin = find(data, "btn_back_skin")
    back_skin.update({"x": 0, "y": 0, "width": 128, "height": 44, "src": GRAPHITE + "button-normal.png"})
    back_text = find(data, "txt_back")
    back_text.update({"x": 32, "y": 11, "width": 82, "height": 22, "fontSize": 14, "color": "#e7ddce",
                      "align": "center", "valign": "middle", "wordWrap": False})
    others = [c for c in back.get("_$child", []) if c.get("name") not in ("btn_back_skin", "txt_back", "img_btn_back_icon")]
    back["_$child"] = [back_skin, img("talisman_craft_back_icon", "img_btn_back_icon", 15, 15, 13, 13,
                                      GRAPHITE + "arrow-left.png"), back_text] + others

    craft = find(data, "btn_craft")
    set_geom(craft, 752, 536, 200, 44)
    craft_skin = find(data, "btn_craft_skin")
    craft_skin.update({"x": 0, "y": 0, "width": 200, "height": 44, "src": GRAPHITE + "page-selected.png"})
    craft_text = find(data, "txt_craft")
    craft_text.update({"x": 14, "y": 11, "width": 172, "height": 22, "fontSize": 14, "color": "#f4ecdf",
                       "align": "center", "valign": "middle", "bold": True, "wordWrap": False})
    ensure_mapper(data, ["talisman_craft_head_rule", "talisman_craft_detail_bg",
                         "talisman_craft_back_icon", "talisman_craft_filter_all_skin",
                         "talisman_craft_filter_craftable_skin", "talisman_craft_filter_unlocked_skin",
                         "talisman_craft_filter_locked_skin", "talisman_craft_back_skin", "talisman_craft_craft_skin"])
    save(rel, data)


# ---------------------------------------------------------------- 6. 大厅
def polish_lobby():
    rel = "lobby/LobbyView.lh"
    data = load(rel)
    realm = find(data, "txt_player_realm")
    realm["text"] = "散修 · 未入境"
    scene = find(data, "box_courtyard")
    scene["_$child"] = [c for c in scene.get("_$child", []) if c.get("name") != "box_notice"]
    drop_mapper(data, ["lobby_notice", "notice_skin", "notice_text"])
    save(rel, data)


if __name__ == "__main__":
    polish_tip()
    polish_save()
    polish_settings()
    polish_confirm()
    polish_craft()
    polish_lobby()
    print("polished: tip, save, settings, confirm, craft, lobby")
