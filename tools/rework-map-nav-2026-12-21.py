"""地图界面这一轮 UI 优化（2026-12-21）：幂等重写 SkillBattleMapView.lh 的批次导航。

- 翻页按钮 btn_map_prev / btn_map_next 收成 108×38 的小钮，默认与批次胶囊 mapBatchArea 排成
  右上角一组：上一批 | 批次胶囊 | 下一批，整体右对齐页头右缘 1272（运行时由控制器按可见项定位）。
- 批次胶囊默认放到 x=894 y=84（两侧按钮都在时的位置），保持 264×30、九宫格底图不变。
- 按钮文案改为「‹ 上一批」「下一批 ›」，去掉旧的「· 查看」尾巴（由控制器同步写入）。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFAB = ROOT / "assets/ui/prefab/module/expedition/SkillBattleMapView.lh"

BUTTON_W = 108
BUTTON_H = 38
BUTTON_Y = 80
PILL_X = 894
PILL_Y = 84
PILL_W = 264
PILL_H = 30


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


def strip_layout(node):
    node.pop("gears", None)
    node.pop("relations", None)


def main():
    data = json.loads(PREFAB.read_text(encoding="utf-8"))

    for name, label in (("btn_map_prev", "‹ 上一批"), ("btn_map_next", "下一批 ›")):
        button = one(data, name)
        strip_layout(button)
        button.update({"x": 780 if name == "btn_map_prev" else 1164, "y": BUTTON_Y,
                       "width": BUTTON_W, "height": BUTTON_H})
        image = one(button, "img_map_" + name.split("_")[-1])
        strip_layout(image)
        image.update({"x": 0, "y": 0, "width": BUTTON_W, "height": BUTTON_H})
        text = one(button, "txt_map_" + name.split("_")[-1])
        strip_layout(text)
        text.update({"x": 0, "y": 0, "width": BUTTON_W, "height": BUTTON_H, "text": label})

    area = one(data, "mapBatchArea")
    strip_layout(area)
    area.update({"x": PILL_X, "y": PILL_Y, "width": PILL_W, "height": PILL_H})
    skin = one(area, "mapBatchSkin")
    strip_layout(skin)
    skin.update({"x": 0, "y": 0, "width": PILL_W, "height": PILL_H})
    label = one(area, "txt_map_batch")
    strip_layout(label)
    label.update({"x": 0, "y": 0, "width": PILL_W, "height": PILL_H})

    PREFAB.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("map nav reworked:", PREFAB.relative_to(ROOT))


if __name__ == "__main__":
    main()
