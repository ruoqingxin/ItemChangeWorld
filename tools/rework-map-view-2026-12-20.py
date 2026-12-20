"""地图底栏与节点卡结构改版（2026-12-20）：幂等重写 SkillBattleMapView.lh。

- 底栏 mapActionsArea 改为 y=640..704 高 64，三块等高：行囊 140×64 居左、节点卡（nodeActionArea）380×64 居中、放弃本局 132×64 居右；
  移除「测试·怪物拦路」调试复选框 expEnemyBlocking 及文本 txt_expEnemyBlocking。
- 节点卡（地图上的节点）208×72：panel.png 底图 94% 不透明；图标 56；名称 16 加粗；类型/状态 12（新增 expNodeNType 文本并登记 mapper）。
- 清除底栏节点参与旧 mapLayout 档位缩放（gears）与锚定（relations），固定为设计坐标。
- 批次读数升级为右上 HUD 胶囊 mapBatchArea（264×30，map-notice-panel 九宫格底图 + txt_map_batch），与整备面板左对齐呼应。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFAB = ROOT / "assets/ui/prefab/module/expedition/SkillBattleMapView.lh"

PANEL = "ui/atlas/module/warehouse/graphite/panel.png"
NOTICE = "ui/atlas/module/expedition/handpainted/map-notice-panel.png"


def find_all(node, pred, out=None):
    if out is None:
        out = []
    if isinstance(node, dict):
        if "name" in node and pred(node):
            out.append(node)
        for child in node.get("_$child", []):
            find_all(child, pred, out)
    return out


def one(node, name):
    found = find_all(node, lambda n: n.get("name") == name)
    assert len(found) == 1, f"{name}: found {len(found)}"
    return found[0]


def find_parent(node, name):
    for child in node.get("_$child", []):
        if isinstance(child, dict):
            if child.get("name") == name:
                return node
            parent = find_parent(child, name)
            if parent:
                return parent
    return None


def strip_layout(node):
    node.pop("gears", None)
    node.pop("relations", None)


def set_geom(node, **values):
    node.update(values)


def main():
    data = json.loads(PREFAB.read_text(encoding="utf-8"))
    mapper = next(c for c in data["_$comp"] if isinstance(c.get("elements"), list))
    elements = mapper["elements"]

    # 移除调试复选框与文本
    removed_ids = set()
    blocking = find_all(data, lambda n: n.get("name") == "expEnemyBlocking")
    if blocking:
        assert len(blocking) == 1
        for node in find_all(blocking[0], lambda n: "name" in n):
            removed_ids.add(node.get("_$id"))
        parents = find_all(data, lambda n: any(
            isinstance(c, dict) and c.get("name") == "expEnemyBlocking" for c in n.get("_$child", [])))
        assert len(parents) == 1
        parents[0]["_$child"] = [c for c in parents[0]["_$child"] if c.get("name") != "expEnemyBlocking"]
        elements[:] = [ref for ref in elements if ref.get("_$ref") not in removed_ids]

    # 底栏
    bar = one(data, "mapActionsArea")
    strip_layout(bar)
    set_geom(bar, x=20, y=640, width=1240, height=64)

    storage = one(data, "expStorage")
    strip_layout(storage)
    set_geom(storage, x=0, y=0, width=140, height=64)
    skin = one(data, "expStorageSkin")
    strip_layout(skin)
    set_geom(skin, x=0, y=0, width=140, height=64)
    text = one(data, "expStorageText")
    strip_layout(text)
    set_geom(text, x=58, y=16, width=68, height=32, fontSize=17, align="left", valign="middle")
    icon = one(data, "expStorageActionIcon")
    strip_layout(icon)
    set_geom(icon, x=16, y=14, width=36, height=36)

    build = one(data, "expBuild")
    strip_layout(build)
    set_geom(build, x=150, y=0, width=140, height=64)
    skin = one(data, "expBuildSkin")
    strip_layout(skin)
    set_geom(skin, x=0, y=0, width=140, height=64)
    text = one(data, "expBuildText")
    strip_layout(text)
    set_geom(text, x=58, y=16, width=68, height=32, fontSize=17, align="left", valign="middle")
    icon = one(data, "expBuildActionIcon")
    strip_layout(icon)
    set_geom(icon, x=16, y=14, width=36, height=36)

    exit_area = one(data, "mapExitArea")
    strip_layout(exit_area)
    set_geom(exit_area, x=1108, y=0, width=132, height=64)
    abandon = one(data, "expAbandon")
    strip_layout(abandon)
    set_geom(abandon, x=0, y=0, width=132, height=64)
    skin = one(data, "expAbandonSkin")
    strip_layout(skin)
    set_geom(skin, x=0, y=0, width=132, height=64)
    text = one(data, "expAbandonText")
    strip_layout(text)
    set_geom(text, x=42, y=0, width=78, height=64, fontSize=15, align="left", valign="middle")
    icon = one(data, "expAbandonActionIcon")
    strip_layout(icon)
    set_geom(icon, x=14, y=22, width=20, height=20)

    for name in ("mapNoticeSkin", "expNotice"):
        node = one(data, name)
        strip_layout(node)
        set_geom(node, x=360, y=-36, width=520, height=28, fontSize=15)

    # 底栏居中的当前节点卡（名 15 + 状态签 11 + 单一主按钮）
    action = one(data, "nodeActionArea")
    strip_layout(action)
    set_geom(action, x=450, y=640, width=380, height=64)
    bg = one(data, "expContextBackground")
    strip_layout(bg)
    set_geom(bg, x=0, y=0, width=380, height=64)
    set_geom(one(data, "expContextIcon"), x=12, y=12, width=40, height=40)
    set_geom(one(data, "expContextTitle"), x=60, y=12, width=150, height=24,
             fontSize=15, bold=True, align="left", valign="middle")
    set_geom(one(data, "expContextStatus"), x=60, y=36, width=150, height=16,
             fontSize=11, align="left", valign="middle")
    use = one(data, "expUse")
    strip_layout(use)
    set_geom(use, x=218, y=12, width=150, height=40)
    use_skin = one(data, "expUseSkin")
    strip_layout(use_skin)
    set_geom(use_skin, x=0, y=0, width=150, height=40)
    use_text = one(data, "expUseText")
    strip_layout(use_text)
    set_geom(use_text, x=4, y=2, width=142, height=36, fontSize=14, align="center", valign="middle")

    # 分批翻页按钮移到新底栏上方
    for name, x in (("btn_map_prev", 300), ("btn_map_next", 1080)):
        node = one(data, name)
        strip_layout(node)
        set_geom(node, x=x, y=588, width=180, height=42)

    # 地图上的节点卡：208×72，panel.png 底图 88%，图标 56 + 名称 15 + 类型 11
    card_nodes = find_all(data, lambda n: n.get("_$type") == "GWidget"
                          and isinstance(n.get("name"), str)
                          and n["name"].startswith("expNode")
                          and n["name"][7:].isdigit())
    seen = set()
    for card in card_nodes:
        name = card["name"]
        if name in seen:
            continue
        seen.add(name)
        set_geom(card, width=208, height=72)
        skin = one(card, name + "Skin")
        set_geom(skin, x=0, y=0, width=208, height=72, src=PANEL, alpha=0.94)
        text = one(card, name + "Text")
        set_geom(text, x=74, y=10, width=124, height=24, fontSize=16, bold=True,
                 align="left", valign="middle", color="#f0e7d8")
        icon = one(card, name + "Icon")
        set_geom(icon, x=10, y=8, width=56, height=56)
        type_name = name + "Type"
        types = [c for c in card.get("_$child", []) if c.get("name") == type_name]
        if not types:
            node_id = "map_card_type_" + name[7:]
            node = {
                "_$id": node_id,
                "_$type": "GTextField",
                "name": type_name,
                "x": 74, "y": 36, "width": 124, "height": 18,
                "font": "Microsoft YaHei", "fontSize": 12, "color": "#c8ad8f",
                "align": "left", "valign": "middle", "overflow": "shrink",
                "text": "", "mouseEnabled": False, "visible": False,
            }
            card.setdefault("_$child", []).append(node)
            if not any(ref.get("_$ref") == node_id for ref in elements):
                elements.append({"_$ref": node_id})
        else:
            node_id = types[0]["_$id"]
            set_geom(types[0], x=74, y=36, width=124, height=18, fontSize=12, color="#c8ad8f")
            if not any(ref.get("_$ref") == node_id for ref in elements):
                elements.append({"_$ref": node_id})

    # 批次读数：右上 HUD 胶囊，右缘对齐页头 1272，顶部对齐左侧角色条 y=80。
    batch = find_all(data, lambda n: n.get("name") == "mapBatchArea")
    txt = one(data, "txt_map_batch")
    if not batch:
        root = one(data, "expeditionRoot")
        parent = find_parent(data, "txt_map_batch")
        assert parent is not None
        parent["_$child"] = [c for c in parent["_$child"] if c.get("name") != "txt_map_batch"]
        area = {
            "_$id": "map_batch_area", "_$type": "GWidget", "name": "mapBatchArea",
            "x": 1008, "y": 80, "width": 264, "height": 30, "mouseEnabled": False,
            "_$child": [{
                "_$id": "map_batch_skin", "_$type": "GImage", "name": "mapBatchSkin",
                "x": 0, "y": 0, "width": 264, "height": 30, "src": NOTICE, "autoSize": False,
                "alpha": 0.94, "mouseEnabled": False,
            }],
        }
        area["_$child"].append(txt)
        children = root["_$child"]
        at = next((i for i, c in enumerate(children) if c.get("name") == "mapRouteTexture"), len(children))
        children.insert(at, area)
        for ref in ("map_batch_area", "map_batch_skin"):
            if not any(item.get("_$ref") == ref for item in elements):
                elements.append({"_$ref": ref})
    else:
        area = batch[0]
        for ref in ("map_batch_area", "map_batch_skin"):
            if not any(item.get("_$ref") == ref for item in elements):
                elements.append({"_$ref": ref})
    strip_layout(area)
    set_geom(area, x=1008, y=80, width=264, height=30, mouseEnabled=False)
    skin = one(data, "mapBatchSkin")
    strip_layout(skin)
    set_geom(skin, x=0, y=0, width=264, height=30, src=NOTICE, alpha=0.94, autoSize=False, mouseEnabled=False)
    strip_layout(txt)
    set_geom(txt, x=0, y=0, width=264, height=30, fontSize=14, color="#e8dfd1",
             align="center", valign="middle", overflow="shrink", mouseEnabled=False)

    PREFAB.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("reworked", PREFAB.relative_to(ROOT), "cards:", len(seen), "mapper elements:", len(elements))


if __name__ == "__main__":
    main()
