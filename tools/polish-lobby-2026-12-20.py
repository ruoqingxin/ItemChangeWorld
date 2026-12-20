"""2026-12-20 大厅细调：顶栏对齐/居中、愿力读数补标签、设置按钮图标、悬停热区与死节点清理。

幂等：连续执行结果一致。配合 `LobbyView.ts` 的 hover 缩放与 `ui-assets.cjs --write` 使用。
"""
import json
from pathlib import Path

PREFAB = Path(__file__).resolve().parent.parent / "assets/ui/prefab/module"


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


def mapper(data):
    comp = next(c for c in data["_$comp"] if c.get("elements") is not None)
    return comp, comp["elements"]


def ensure_mapper(data, ids):
    comp, elements = mapper(data)
    present = {ref.get("_$ref") for ref in elements}
    for ref_id in ids:
        if ref_id not in present:
            elements.append({"_$ref": ref_id})


def drop_mapper(data, ids):
    comp, elements = mapper(data)
    comp["elements"] = [ref for ref in elements if ref.get("_$ref") not in ids]


def polish_lobby():
    rel = "lobby/LobbyView.lh"
    data = load(rel)

    # 1. 顶栏三组同轴：玩家条整体下移 2px，使条心 y=48 与愿力胶囊、设置钮一致。
    find(data, "box_player")["y"] = 13
    # 副标题提亮，暗铜底上更易读。
    find(data, "txt_player_realm")["color"] = "#c8b8a3"

    # 2. 愿力胶囊与庭院中轴对齐：设计宽 1280 时 x=(1280-208)/2=536，
    #    关系改 Center_Center + Top_Top（6/10），宽屏/窄屏都随舞台横向居中、纵向钉顶。
    wish = find(data, "box_wish")
    wish["x"] = int((1280 - wish["width"]) / 2)
    wish["relations"] = [{
        "_$type": "Relation",
        "target": {"_$ref": "lobby_adapter"},
        "data": [6, 0, 10, 0],
    }]
    # 胶囊内补「愿力」小标，数值字号 21→22 并与标签成组居中于勋章与云纹之间。
    icon = find(data, "img_wish")
    label = find(data, "txt_wish_label") if any(n.get("name") == "txt_wish_label" for n in nodes(data)) else None
    if label is None:
        label = {
            "_$id": "wish_label",
            "_$type": "GTextField",
            "name": "txt_wish_label",
            "x": 76,
            "y": 16,
            "width": 28,
            "height": 18,
            "_mouseState": 1,
            "text": "愿力",
            "font": "Microsoft YaHei",
            "fontSize": 12,
            "color": "#c2b19b",
            "valign": "middle",
            "overflow": "shrink",
        }
        siblings = children(wish)
        siblings.insert(siblings.index(icon) + 1, label)
    else:
        for key, value in {"x": 76, "y": 16, "width": 28, "height": 18, "fontSize": 12,
                           "color": "#c2b19b", "text": "愿力"}.items():
            label[key] = value
    amount = find(data, "txt_wish_amount")
    amount.update({"x": 104, "y": 6, "width": 58, "height": 36, "fontSize": 22, "color": "#f2ce97"})
    ensure_mapper(data, ["wish_label"])

    # 3. 设置钮：齿轮 26→28 居中放大；右缘收至与左侧玩家框同等的 16px 页边，
    #    悬停再轻微放大（由 LobbyView.ts 驱动）。
    settings = find(data, "btn_settings")
    settings["x"] = 1280 - 16 - settings["width"]
    gear = find(data, "img_settings")
    gear.update({"x": 10, "y": 10, "width": 28, "height": 28})

    # 4. 清理已停用的底部公告条死节点（映射此前已移除）。
    adapter = find(data, "adapter")
    adapter["_$child"] = [c for c in adapter.get("_$child", []) if c.get("name") != "box_notice"]
    drop_mapper(data, ["lobby_notice", "notice_skin", "notice_text"])

    save(rel, data)


if __name__ == "__main__":
    polish_lobby()
    print("polished: lobby")
