"""补齐符箓经济数据：坊市售价、物品回收价与制符配方。

规则（写入《符箓经济数值设定》文档，改价时同步调整）：
- 每张符箓配方 = 符牌载体（品阶）+ 五行灵材（品阶）+ 愿力手工费（品阶 × 职能档）。
- 制作成本 = 材料回收价值之和 + 愿力手工费。
- 坊市售价 = 制作成本 × 1.45，向上取整到 5 愿力。
- 回收价 = 制作成本 × 0.55，向下取整到 5 愿力。
输出：
- 技能配置表.xlsx 新增 realm_talisman_recipe / realm_talisman_material 两页；
- 物品配置表.xlsx 的符箓行更新 recycle_price；
- 坊市配置表.xlsx 的符箓商品行更新 price；
- __tables__.xlsx 注册两张新表。
"""
from __future__ import annotations

from copy import copy
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.comments import Comment

ROOT = Path(__file__).resolve().parents[2]
DATAS = ROOT / "config" / "Datas"

# 物品回收价即制符材料价值；所有 24 种材料均被配方使用。
MATERIALS = {
    901: 10, 902: 15, 903: 16, 904: 32, 905: 150, 906: 210,
    907: 10, 908: 24, 909: 32, 910: 150, 911: 140, 912: 700,
    913: 10, 914: 24, 915: 32, 916: 90, 917: 210, 918: 400,
    919: 24, 920: 400, 921: 120, 922: 630, 923: 1800, 924: 1200,
}
CARRIER = {1: [(919, 1)], 2: [(919, 2)], 3: [(921, 1)], 4: [(921, 2)], 5: [(922, 1)], 6: [(924, 1)]}
# 五行灵材：键为五行（1 金 2 木 3 水 4 火 5 土 6 无），再按品阶（1 凡 … 6 仙）列材料与数量。
ELEMENT_MATERIALS = {
    1: {1: [(907, 1)], 2: [(908, 1)], 3: [(909, 1), (910, 1)], 4: [(922, 1)], 5: [(912, 2)], 6: [(912, 3)]},
    2: {1: [(901, 1)], 2: [(904, 1)], 3: [(905, 1)], 4: [(906, 2)], 5: [(906, 5)], 6: [(906, 8)]},
    3: {1: [(903, 1)], 2: [(916, 1)], 3: [(911, 1)], 4: [(911, 2)], 5: [(911, 4)], 6: [(911, 6)]},
    4: {1: [(902, 1)], 2: [(915, 1)], 3: [(917, 1)], 4: [(918, 1)], 5: [(918, 2)], 6: [(918, 4)]},
    5: {1: [(913, 1)], 2: [(914, 1)], 3: [(914, 4)], 4: [(920, 1)], 5: [(924, 1)], 6: [(920, 4)]},
    6: {1: [(919, 1)], 2: [(919, 1)], 3: [(921, 1)], 4: [(921, 1)], 5: [(922, 1)], 6: [(923, 1)]},
}
# 愿力手工费按品阶分三档（基础 / 辅助 / 高阶）。
WISH_FEE = {
    1: [6, 9, 13], 2: [20, 30, 44], 3: [60, 90, 130],
    4: [180, 260, 380], 5: [500, 750, 1100], 6: [1800, 2600, 3600],
}
# 职能档：攻伐、护身按基础；治愈、增益、减益按辅助；特殊、控制按高阶。
ROLE_GRADE = {1: 0, 2: 1, 3: 0, 4: 1, 5: 1, 6: 2, 7: 2}
PREFIX_TIER = {"F": 1, "L": 2, "X": 3, "D": 4, "T": 5, "S": 6}
MAKE_COUNT = 1


def price_round_up(cost: int) -> int:
    return ((int(cost * 1.45) + 4) // 5) * 5


def recycle_round_down(cost: int) -> int:
    return (int(cost * 0.55) // 5) * 5


def paint(ws, row: int, template: int) -> None:
    for col in range(1, ws.max_column + 1):
        src, dst = ws.cell(template, col), ws.cell(row, col)
        if src.has_style:
            dst.font = copy(src.font)
            dst.border = copy(src.border)
            dst.fill = copy(src.fill)
            dst.number_format = src.number_format
            dst.alignment = copy(src.alignment)
            dst.protection = copy(src.protection)


def replace_sheet(book, title: str, header: list[list[object]], rows: list[list[object]]) -> None:
    if title in book.sheetnames:
        book.remove(book[title])
    ws = book.create_sheet(title)
    for row in header:
        ws.append(row)
    for row in rows:
        ws.append(row)
    ws.freeze_panes = "A5"


def main() -> None:
    skill_book = load_workbook(DATAS / "技能配置表.xlsx")
    talisman_sheet = skill_book["realm_talisman"]
    raw = [[talisman_sheet.cell(r, c).value for c in range(1, talisman_sheet.max_column + 1)]
           for r in range(5, talisman_sheet.max_row + 1)]
    talismans = [row for row in raw if row[1] is not None]

    item_book = load_workbook(DATAS / "物品配置表.xlsx")
    item_sheet = item_book["item"]
    item_header = [item_sheet.cell(1, c).value for c in range(1, item_sheet.max_column + 1)]
    col = {name: item_header.index(name) + 1 for name in ("id", "name", "kind", "icon", "recycle_price")}
    item_by_code: dict[str, int] = {}
    for r in range(5, item_sheet.max_row + 1):
        if item_sheet.cell(r, col["kind"]).value != 13:
            continue
        icon = str(item_sheet.cell(r, col["icon"]).value or "")
        code = icon.rsplit("/", 1)[-1].split(".")[0]
        item_by_code[code] = int(item_sheet.cell(r, col["id"]).value)

    market_book = load_workbook(DATAS / "坊市配置表.xlsx")
    market_sheet = market_book["market_goods"]
    market_header = [market_sheet.cell(1, c).value for c in range(1, market_sheet.max_column + 1)]
    mcol = {name: market_header.index(name) + 1 for name in ("id", "item_id", "price")}
    market_row_by_item = {int(market_sheet.cell(r, mcol["item_id"]).value): r
                          for r in range(5, market_sheet.max_row + 1)}

    recipes: list[list[object]] = []
    materials: list[list[object]] = []
    material_id = 1
    on_prices: dict[int, tuple[int, int]] = {}
    for row in sorted(talismans, key=lambda x: x[1]):
        talisman_id, code, name, element, role = int(row[1]), str(row[3]), str(row[4]), int(row[5]), int(row[6])
        tier = PREFIX_TIER[code[0]]
        item_id = item_by_code[code]
        merged: dict[int, int] = {}
        order: list[int] = []
        for material, count in CARRIER[tier] + ELEMENT_MATERIALS[element][tier]:
            if material not in merged:
                order.append(material)
                merged[material] = 0
            merged[material] += count
        material_cost = sum(MATERIALS[m] * merged[m] for m in order)
        fee = WISH_FEE[tier][ROLE_GRADE[role]]
        cost = material_cost + fee
        price, recycle = price_round_up(cost), recycle_round_down(cost)
        assert recycle < price and recycle >= 10 and price % 5 == 0 and recycle % 5 == 0
        on_prices[item_id] = (price, recycle)
        recipes.append([None, talisman_id, item_id, name, fee, MAKE_COUNT])
        for material in order:
            materials.append([None, material_id, talisman_id, None, material, merged[material]])
            material_id += 1

    # 物品回收价
    for r in range(5, item_sheet.max_row + 1):
        item_id = int(item_sheet.cell(r, col["id"]).value)
        if item_id in on_prices:
            item_sheet.cell(r, col["recycle_price"]).value = on_prices[item_id][1]
    # 坊市售价
    for item_id, (price, _recycle) in on_prices.items():
        r = market_row_by_item.get(item_id)
        if r is None:
            raise SystemExit(f"坊市缺少符箓商品：{item_id}")
        market_sheet.cell(r, mcol["price"]).value = price
    # 更新售价批注说明
    price_cell = market_sheet.cell(1, mcol["price"])
    if price_cell.comment:
        old = price_cell.comment
        price_cell.comment = Comment("售价单位为愿力，使用整数。\n0 = 暂未定价；符箓按品阶与职能定价。",
                                     old.author or "配置说明")

    # 配方主表与材料子表
    recipe_header = [
        ["##var", "id", "talisman_id", "##符箓", "wish_cost", "make_count"],
        ["##type", "int", "int", None, "int", "int"],
        ["##group", "c", "c", None, "c", "c"],
        ["##", "固定配方编号", "成品符箓物品编号", "符箓名称（只读）", "制符愿力手工费", "每次产出张数"],
    ]
    material_header = [
        ["##var", "id", "recipe_id", "##材料", "item_id", "count"],
        ["##type", "int", "int", None, "int", "int"],
        ["##group", "c", "c", None, "c", "c"],
        ["##", "固定条目编号", "所属配方编号", "材料名称（只读）", "材料物品编号", "消耗数量"],
    ]
    # 只读材料名称由物品主表补充
    item_names = {}
    for r in range(5, item_sheet.max_row + 1):
        item_names[int(item_sheet.cell(r, col["id"]).value)] = item_sheet.cell(r, col["name"]).value
    for row in materials:
        row[3] = item_names[row[4]]
    replace_sheet(skill_book, "realm_talisman_recipe", recipe_header, recipes)
    replace_sheet(skill_book, "realm_talisman_material", material_header, materials)

    # 注册新表
    tables_book = load_workbook(DATAS / "__tables__.xlsx")
    ts = tables_book.active
    first_col = {str(ts.cell(r, 1).value): r for r in range(1, ts.max_row + 1)}
    last = ts.max_row
    comments = {"realm_talisman_recipe": "符箓制符配方（手工费与产出）",
                "realm_talisman_material": "符箓配方材料明细"}
    for name, type_name in (("realm_talisman_recipe", "Irealm_talisman_recipeConfig"),
                            ("realm_talisman_material", "Irealm_talisman_materialConfig")):
        if name not in first_col:
            last += 1
            row = last
            for c in range(1, ts.max_column + 1):
                src = ts.cell(last - 1, c)
                dst = ts.cell(row, c)
                if src.has_style:
                    dst.font = copy(src.font)
                    dst.border = copy(src.border)
                    dst.fill = copy(src.fill)
                    dst.number_format = src.number_format
                    dst.alignment = copy(src.alignment)
                    dst.protection = copy(src.protection)
        else:
            row = first_col[name]
        values = [name, name, type_name, 1, f"{name}@技能配置表.xlsx", "id", None, "c", comments[name]]
        for c, value in enumerate(values, start=1):
            ts.cell(row, c).value = value

    item_book.save(DATAS / "物品配置表.xlsx")
    market_book.save(DATAS / "坊市配置表.xlsx")
    skill_book.save(DATAS / "技能配置表.xlsx")
    tables_book.save(DATAS / "__tables__.xlsx")

    code_by_item = {iid: code for code, iid in item_by_code.items()}
    tiers: dict[int, list[int]] = {}
    for item_id, (price, recycle) in on_prices.items():
        tier = PREFIX_TIER[code_by_item[item_id][0]]
        row = tiers.setdefault(tier, [price, price, recycle, recycle])
        row[0], row[1] = min(row[0], price), max(row[1], price)
        row[2], row[3] = min(row[2], recycle), max(row[3], recycle)
    print(f"配方 {len(recipes)} 条，材料条目 {len(materials)} 条，符箓 {len(on_prices)} 张")
    for tier, (low_p, high_p, low_r, high_r) in sorted(tiers.items()):
        print(f"品阶 {tier}: 售价 {low_p}–{high_p}，回收 {low_r}–{high_r}")


if __name__ == "__main__":
    main()
