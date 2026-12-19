# -*- coding: utf-8 -*-
"""按《UI 风格定版 · 温铜克制》统一全部 .lh 预制体的文字样式。
- 字体：KaiTi 只用于标题/名号/符名/符匣类标签；按钮、数值、说明统一 Microsoft YaHei。
- 字号：归并到定版字号阶（29/21/17/15/13/11–12）。
- 颜色：归并到 paper-100/300、muted、copper-300、ember-300、jade、crimson、bone、ink 令牌。
脚本幂等：已是令牌的色值保持不变。"""
import io, json, glob, os, sys

PAPER = "#f4ecdf"; PAPER2 = "#d0c4b4"; MUTED = "#a3978a"
COPPER = "#c8ad8f"; EMBER = "#ecc08a"; JADE = "#8fa591"
DANGER = "#d0907f"; BONE = "#efe3cf"; INK = "#171412"

COLOR_MAP = {
    "#ecefe7": PAPER2, "#e8edf0": PAPER2, "#e4dccd": PAPER, "#fff0c9": PAPER,
    "#ece4d5": PAPER2, "#e7e1d4": PAPER, "#fff2d2": PAPER, "#a99d8c": MUTED,
    "#e3e8de": PAPER2, "#f0e2c4": PAPER, "#f0d79c": PAPER, "#f6cf9f": EMBER,
    "#fbf2e2": PAPER, "#f3eadc": PAPER, "#cba982": COPPER, "#d9cab5": MUTED,
    "#c99d6c": COPPER, "#d6c9b8": PAPER2, "#dfc58d": EMBER, "#e3907a": DANGER,
    "#f2dfab": EMBER, "#1b1816": INK, "#a5d8b9": COPPER, "#a9b8ac": MUTED,
    "#efe3cf": BONE, "#d5a06c": EMBER, "#f7eddd": BONE, "#e6b98c": EMBER,
    "#d9dfda": MUTED, "#aab6b2": MUTED, "#aeb8b4": MUTED, "#eab77f": EMBER,
    "#f0e8da": PAPER, "#dca173": "#d58a52", "#dfa092": DANGER, "#c8ad8f": COPPER,
    "#a3978a": MUTED, "#bfb2a1": MUTED, "#e3e5d7": PAPER2, "#ecc08a": EMBER,
    "#e4e2ca": PAPER2, "#b9c8b6": MUTED, "#ffc4b6": DANGER, "#ffd1ba": DANGER,
    "#d5dfc8": MUTED, "#d5e2ea": PAPER2, "#f0e6d6": BONE, "#ecebe1": PAPER2,
    "#f4ecdf": PAPER, "#998d7f": MUTED, "#b3a696": MUTED, "#9e9284": MUTED,
    "#f3d68a": EMBER, "#a1d7ba": JADE, "#b9c3bf": MUTED, "#fff6ea": PAPER,
    "#d0907f": DANGER, "#8fa591": JADE,
}

# 需要从楷体改为黑体的按钮、页签、数值与说明标签
KAI_BACK_TO_YAHEI = {
    "txt_sort", "txt_bagWeightLimit", "txt_btn_lobby_back", "txt_sell",
    "txt_category_weapon", "txt_category_armor", "txt_category_accessory",
    "txt_category_container", "txt_category_material", "txt_category_talisman",
    "txt_market_empty", "txt_wish_amount", "txt_player_realm", "txt_roundCard",
    "txt_pouchLabel", "txt_groupTag", "txt_talisman_help",
}
TITLE29 = {"txt_title", "invTitle", "txt_save_title", "txt_settings_title", "dialogTitle", "reportTitle"}
SIZE29_SPECIAL = {"txt_damage"}


def new_size(name, old_font, size):
    if name in TITLE29:
        return 29
    if name in SIZE29_SPECIAL:
        return 29
    if size in (36, 30, 28):
        return 29
    if size == 26:
        return 21
    if size == 27:
        return 21
    if size == 24:
        return 21 if old_font == "KaiTi" else 15
    if size == 23:
        return 21
    if size == 25:
        return 17
    if size == 22:
        if old_font == "KaiTi":
            return 21
        return 17 if name in ("invEmptyBag", "expPlayerName") else 15
    if size == 20:
        if old_font == "KaiTi":
            return 21
        if name in ("txt_left_title", "txt_right_title"):
            return 17
        return 17 if old_font == "" else 15
    if size == 19:
        if old_font == "KaiTi":
            return 21
        return 21 if name in ("txt_store_title", "txt_equip_title") else 15
    if size == 18:
        return 15
    if size == 17:
        return 17
    if size == 16:
        if name in ("txt_kicker", "invProtection", "txt_save_status", "txt_save_error",
                    "txt_settings_message", "txt_pouchLabel", "txt_player_realm"):
            return 13
        return 15
    if size == 15:
        return 15
    if size == 14:
        return 13
    if size == 13:
        return 13
    if size == 12:
        return 12
    if size == 11:
        return 11
    if size <= 10:
        return 11
    return size


def new_color(name, old):
    key = (old or "").lower()
    if name in ("txt_primary", "txt_craft", "txt_save_confirm", "txt_wish_amount",
                "txt_cardCool0", "txt_cardCool1", "txt_cardCool2", "txt_cardCool3", "txt_cardCool4",
                "txt_playerNext", "txt_floatPlayerNote", "txt_floatEnemyNote",
                "txt_cdValue", "txt_playerStatus", "txt_enemyStatus"):
        return EMBER
    if name in ("txt_error", "txt_save_error", "txt_settings_message", "txt_save_reset", "txt_enemyNext"):
        return DANGER
    if name == "txt_detail_unlock":
        return JADE
    if name.startswith("txt_cardCount") or name == "txt_trayTitle":
        return COPPER
    if name.startswith("txt_cardName") or name.startswith("txt_cardSeal"):
        return PAPER
    if name.startswith("txt_cardRole") or name.startswith("txt_cardState"):
        return MUTED
    if name.startswith("txt_float"):
        return BONE
    if name in ("txt_playerNextLabel", "txt_enemyNextLabel", "txt_playerStats", "txt_enemyStats",
                "txt_playerHpMax", "txt_enemyHpMax", "txt_cd", "txt_lock",
                "txt_player_realm", "txt_save_status", "txt_subtitle", "txt_preview_status",
                "txt_item_state", "txt_item_meta", "txt_store_hint", "txt_talisman_help",
                "txt_market_empty", "txt_feedback", "txt_kicker", "card_hero_hp", "card_enemy_hp"):
        return MUTED
    if name in ("txt_left_title", "txt_right_title", "txt_skin_preview", "txt_progress"):
        return COPPER
    if name.endswith("Title") or name.endswith("title"):
        return PAPER
    if name in ("txt_talisman_title", "txt_store_title", "txt_equip_title", "txt_detail_name"):
        return PAPER
    mapped = COLOR_MAP.get(key)
    if mapped:
        return mapped
    return old


def walk(node, stats, path):
    if not isinstance(node, dict):
        return
    if node.get("_$type") == "GTextField":
        name = node.get("name", "")
        old_font = node.get("font", "")
        font = "KaiTi" if old_font == "KaiTi" and name not in KAI_BACK_TO_YAHEI else "Microsoft YaHei"
        old_size = node.get("fontSize")
        old_color = node.get("color")
        if old_size is not None:
            size = new_size(name, old_font, int(old_size))
            if size != old_size:
                stats["size"] += 1
                node["fontSize"] = size
        color = new_color(name, old_color) if old_color else old_color
        if old_color and color.lower() != old_color.lower():
            stats["color"] += 1
            node["color"] = color
        if node.get("font", "") != font:
            stats["font"] += 1
            node["font"] = font
    for child in node.get("_$child", []) or []:
        walk(child, stats, path)


def main():
    files = sorted(glob.glob("assets/ui/prefab/**/*.lh", recursive=True))
    total = {"size": 0, "color": 0, "font": 0}
    for p in files:
        raw = io.open(p, encoding="utf-8").read()
        data = json.loads(raw)
        stats = {"size": 0, "color": 0, "font": 0}
        walk(data, stats, p)
        for k in total:
            total[k] += stats[k]
        out = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        if out != raw:
            io.open(p, "w", encoding="utf-8", newline="\n").write(out)
        print(f"{os.path.basename(p):28s} font={stats['font']:3d} size={stats['size']:3d} color={stats['color']:3d}")
    print("TOTAL", total)


if __name__ == "__main__":
    main()
