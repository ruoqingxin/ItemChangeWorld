"""生成制符界面的两个预制体：制符主界面与配方列表项。

静态节点全部落在 .lh 中并显式绑定 ElementMapper；脚本只写数据与交互。
已存在 .lh.meta 时不覆盖 UUID，仅首次写入随机 v4 UUID，与 LayaAirIDE 导入格式一致。
"""
from __future__ import annotations

import json
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INVENTORY = ROOT / "assets" / "ui" / "prefab" / "module" / "inventory"

MAPPER = "3593fc26-337e-42e3-92dc-1b9c2bb8f988"
MAPPER_SCRIPT = "../src/script/games/ui/components/ElementMapper.ts"


def text(name: str, node_id: str, x: int, y: int, w: int, h: int, value: str, size: int, color: str,
         align: str = "left", valign: str = "top", font: str = "Microsoft YaHei") -> dict:
    return {
        "_$id": node_id, "_$type": "GTextField", "name": name,
        "x": x, "y": y, "width": w, "height": h, "text": value,
        "font": font, "fontSize": size, "color": color,
        "align": align, "valign": valign, "wordWrap": True, "overflow": "shrink",
        "mouseEnabled": False,
    }


def button(name: str, node_id: str, x: int, y: int, w: int, h: int, label: str, text_name: str) -> dict:
    return {
        "_$id": node_id, "_$type": "GWidget", "name": name,
        "x": x, "y": y, "width": w, "height": h, "mouseEnabled": True,
        "_$child": [
            {
                "_$id": f"{node_id}_skin", "_$type": "GImage", "name": f"{name}_skin",
                "x": 0, "y": 0, "width": w, "height": h,
                "src": "ui/atlas/module/warehouse/graphite/button-normal.png",
                "autoSize": False, "mouseEnabled": False,
            },
            text(text_name, f"{node_id}_text", 8, 8, w - 16, h - 16, label, 15,
                 "#ecc08a" if text_name == "txt_craft" else "#f4ecdf", "center", "middle"),
        ],
    }


def tab_button(name: str, node_id: str, x: int, y: int, w: int, h: int, label: str, text_name: str) -> dict:
    """配方列表上方的筛选页签：与小按钮同族的窄条底板，文字更小以适应一行四枚。"""
    return {
        "_$id": node_id, "_$type": "GWidget", "name": name,
        "x": x, "y": y, "width": w, "height": h, "mouseEnabled": True,
        "_$child": [
            {
                "_$id": f"{node_id}_skin", "_$type": "GImage", "name": f"{name}_skin",
                "x": 0, "y": 0, "width": w, "height": h,
                "src": "ui/atlas/module/warehouse/graphite/button-normal.png",
                "autoSize": False, "mouseEnabled": False,
            },
            text(text_name, f"{node_id}_text", 4, 1, w - 8, h - 2, label, 15, "#a3978a", "center", "middle"),
        ],
    }


def write_prefab(name: str, data: dict) -> None:
    path = INVENTORY / f"{name}.lh"
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    meta = INVENTORY / f"{name}.lh.meta"
    if not meta.exists():
        meta.write_text(json.dumps({"uuid": str(uuid.uuid4())}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def build_item() -> str:
    root = {
        "_$ver": 1, "_$id": "talisman_recipe_item_root", "_$type": "GWidget",
        "name": "TalismanRecipeItem", "width": 428, "height": 48, "visible": False, "mouseEnabled": True,
        "_$child": [
            {
                "_$id": "talisman_recipe_item_bg", "_$type": "GImage", "name": "img_item_bg",
                "x": 0, "y": 0, "width": 428, "height": 48, "autoSize": False, "mouseEnabled": False,
                "src": "ui/atlas/module/warehouse/graphite/page-normal.png",
            },
            {
                "_$id": "talisman_recipe_item_icon", "_$type": "GImage", "name": "img_item_icon",
                "x": 6, "y": 4, "width": 40, "height": 40, "autoSize": False, "mouseEnabled": False,
            },
            text("txt_item_name", "talisman_recipe_item_name", 52, 2, 214, 44, "", 15, "#f4ecdf", valign="middle"),
            text("txt_item_state", "talisman_recipe_item_state", 272, 2, 148, 44, "", 13, "#a3978a",
                 align="right", valign="middle"),
        ],
    }
    write_prefab("TalismanRecipeItem", root)
    meta = json.loads((INVENTORY / "TalismanRecipeItem.lh.meta").read_text(encoding="utf-8"))
    return meta["uuid"]


def build_view(template_uuid: str) -> None:
    panel_id = "talisman_craft_panel"
    adapter_id = "talisman_craft_adapter"
    bg_id = "talisman_craft_bg"
    kicker = text("txt_kicker", "talisman_craft_kicker", 48, 36, 904, 24, "末法寻仙 · 符箓", 13, "#a3978a")
    title = text("txt_title", "talisman_craft_title", 48, 64, 400, 52, "制符", 29, "#f4ecdf", font="KaiTi")
    wish = text("txt_wish", "talisman_craft_wish", 510, 78, 442, 28, "", 15, "#c8ad8f", align="right")
    recipe_list = {
        "_$id": "talisman_craft_list", "_$type": "GList", "name": "list_recipes",
        "x": 48, "y": 148, "width": 432, "height": 362, "mouseThrough": True,
        "layout": {"type": 3, "columns": 1, "rowGap": 4, "columnGap": 0},
        "_templateNode": {"_$ref": "talisman_craft_template", "_$tmpl": "itemTemplate"},
        "_initItemNum": None,
        "_$child": [{
            "_$id": "talisman_craft_template", "_$prefab": template_uuid,
            "name": "TalismanRecipeItem", "active": True, "x": 0, "y": 0, "visible": True,
        }],
    }
    detail_name = text("txt_detail_name", "talisman_craft_detail_name", 510, 136, 442, 38, "", 21, "#f4ecdf")
    detail_meta = text("txt_detail_meta", "talisman_craft_detail_meta", 510, 178, 442, 24, "", 15, "#a3978a")
    detail_desc = text("txt_detail_desc", "talisman_craft_detail_desc", 510, 206, 442, 148, "", 15, "#d0c4b4")
    detail_materials = text("txt_detail_materials", "talisman_craft_detail_materials", 510, 358, 442, 104, "", 15, "#d0c4b4")
    detail_cost = text("txt_detail_cost", "talisman_craft_detail_cost", 510, 466, 442, 22, "", 15, "#ecc08a")
    detail_unlock = text("txt_detail_unlock", "talisman_craft_detail_unlock", 510, 492, 442, 22, "", 15, "#8fa591")
    feedback = text("txt_feedback", "talisman_craft_feedback", 268, 540, 464, 38, "", 15, "#a3978a")
    # 配方筛选页签：全部 / 可制符 / 已解锁 / 未解锁，位于标题与列表之间。
    filter_tabs = [
        tab_button("btn_filter_all", "talisman_craft_filter_all", 48, 116, 100, 26, "全部", "txt_filter_all"),
        tab_button("btn_filter_craftable", "talisman_craft_filter_craftable", 156, 116, 100, 26, "可制符", "txt_filter_craftable"),
        tab_button("btn_filter_unlocked", "talisman_craft_filter_unlocked", 264, 116, 100, 26, "已解锁", "txt_filter_unlocked"),
        tab_button("btn_filter_locked", "talisman_craft_filter_locked", 372, 116, 100, 26, "未解锁", "txt_filter_locked"),
    ]
    back = button("btn_back", "talisman_craft_back", 48, 536, 200, 46, "返回", "txt_back")
    craft = button("btn_craft", "talisman_craft_craft", 752, 536, 200, 46, "制符", "txt_craft")

    panel = {
        "_$id": panel_id, "_$type": "GWidget", "name": "box_panel",
        "x": 140, "y": 48, "width": 1000, "height": 624, "mouseThrough": False,
        "relations": [{"_$type": "Relation", "target": {"_$ref": adapter_id}, "data": [6, 0, 13, 0]}],
        "_$child": [
            {
                "_$id": "talisman_craft_panel_img", "_$type": "GImage", "name": "img_panel",
                "width": 1000, "height": 624,
                "src": "ui/texture/inventory/warehouse-body.png", "autoSize": False, "mouseEnabled": False,
            },
            kicker, title, wish, *filter_tabs, recipe_list, detail_name, detail_meta, detail_desc, detail_materials,
            detail_cost, detail_unlock, feedback, back, craft,
        ],
    }
    root = {
        "_$ver": 1, "_$id": "talisman_craft_root", "_$type": "GWidget",
        "name": "TalismanCraftView", "width": 1280, "height": 720,
        "_$child": [
            {
                "_$id": bg_id, "_$type": "GImage", "name": "screenBackground",
                "width": 1280, "height": 720,
                "src": "ui/texture/common/hub_background.png", "autoSize": False, "mouseEnabled": False,
            },
            {"_$id": adapter_id, "_$type": "GWidget", "name": "adapter", "width": 1280, "height": 720,
             "mouseThrough": True, "_$child": [panel]},
        ],
        "_$comp": [{
            "_$type": MAPPER, "scriptPath": MAPPER_SCRIPT,
            "adapter": {"_$ref": adapter_id}, "mapperType": 2,
            "elements": [{"_$ref": ref} for ref in [
                bg_id, adapter_id, panel_id, "talisman_craft_panel_img", "talisman_craft_kicker",
                "talisman_craft_title", "talisman_craft_wish", "talisman_craft_list",
                "talisman_craft_filter_all", "talisman_craft_filter_all_text", "talisman_craft_filter_all_skin",
                "talisman_craft_filter_craftable", "talisman_craft_filter_craftable_text", "talisman_craft_filter_craftable_skin",
                "talisman_craft_filter_unlocked", "talisman_craft_filter_unlocked_text", "talisman_craft_filter_unlocked_skin",
                "talisman_craft_filter_locked", "talisman_craft_filter_locked_text", "talisman_craft_filter_locked_skin",
                "talisman_craft_detail_name", "talisman_craft_detail_meta", "talisman_craft_detail_desc",
                "talisman_craft_detail_materials", "talisman_craft_detail_cost", "talisman_craft_detail_unlock",
                "talisman_craft_feedback", "talisman_craft_back", "talisman_craft_back_text",
                "talisman_craft_craft", "talisman_craft_craft_text",
            ]],
        }],
    }
    write_prefab("TalismanCraftView", root)


def main() -> None:
    template_uuid = build_item()
    build_view(template_uuid)
    print("制符界面预制体已生成")


if __name__ == "__main__":
    main()
