"""补齐符箓成长与秘境掉落：制符配方解锁表与符箓秘境掉落表。

规则（写入《符箓经济数值设定》文档，调整时同步修改）：
- 配方解锁按品阶分档：凡阶初始掌握；灵阶累计参悟 1 次；玄阶累计参悟 4 次；
  地阶累计参悟 8 次；天阶累计参悟 12 次；仙阶累计参悟 16 次。
  参悟由秘境地图上的借法台/悟道点提供。
- 符箓秘境掉落按 map_pool 掉落池挂接，每条独立按概率判定；同一池所有条目最多张数之和不超过 4，
  保证来源仓库两页（112 格）可以容纳全部条目。
输出：
- 技能配置表.xlsx 新增 realm_talisman_unlock / realm_talisman_drop 两页；
- __enums__.xlsx 新增 ETalismanUnlockKind 枚举；
- __tables__.xlsx 注册两张新表。
"""
from __future__ import annotations

from copy import copy
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.comments import Comment

ROOT = Path(__file__).resolve().parents[2]
DATAS = ROOT / "config" / "Datas"

# 品阶首字母 → 解锁类别（1 初始掌握 2 参悟）与达标数量。
UNLOCK_BY_TIER = {
    "F": (1, 0),
    "L": (2, 1),
    "X": (2, 4),
    "D": (2, 8),
    "T": (2, 12),
    "S": (2, 16),
}

# 符箓秘境掉落：掉落池编号 → [(符箓物品编号, 概率百分比, 最少张数, 最多张数)]。
DROPS: dict[int, list[tuple[int, int, int, int]]] = {
    1: [(1901, 3, 1, 1), (1909, 3, 1, 1), (1919, 3, 1, 1)],
    2: [(1937, 5, 1, 1), (1945, 5, 1, 1), (1952, 5, 1, 1)],
    3: [(1967, 6, 1, 1), (1991, 4, 1, 1), (2009, 2, 1, 1), (2027, 1, 1, 1)],
    4: [(1909, 3, 1, 1)],
    5: [(1905, 2, 1, 1)],
    6: [(1907, 4, 1, 1), (1913, 4, 1, 1)],
    7: [(1937, 4, 1, 1), (1957, 4, 1, 1)],
    8: [(1967, 5, 1, 1), (1991, 3, 1, 1), (2009, 1, 1, 1)],
    9: [(1975, 4, 1, 1), (1997, 3, 1, 1), (2019, 1, 1, 1)],
    10: [(1909, 5, 1, 1), (1945, 3, 1, 1)],
    11: [(1906, 4, 1, 1), (1939, 3, 1, 1)],
    12: [(1908, 4, 1, 1), (1914, 4, 1, 1)],
}

ENUM_ROWS = [
    ("initial", 1, "初始掌握"),
    ("insight", 2, "参悟"),
]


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


def comment(cell, text: str) -> None:
    old = cell.comment
    cell.comment = Comment(text, old.author if old and old.author else "配置说明")


def add_enum(book) -> None:
    ws = book.active
    existing = {str(ws.cell(r, 2).value): r for r in range(4, ws.max_row + 1) if ws.cell(r, 2).value}
    if "ETalismanUnlockKind" in existing:
        start = existing["ETalismanUnlockKind"]
        count = 1
        while start + count <= ws.max_row and ws.cell(start + count, 2).value is None and ws.cell(start + count, 9).value is not None:
            count += 1
        extra = count - len(ENUM_ROWS)
        if extra > 0:
            ws.delete_rows(start + len(ENUM_ROWS), extra)
    else:
        start = ws.max_row + 1
    for offset, (name, value, label) in enumerate(ENUM_ROWS):
        row = start + offset
        paint(ws, row, 88 if row % 2 == 0 else 89)
        if offset == 0:
            ws.cell(row, 2).value = "ETalismanUnlockKind"
            ws.cell(row, 3).value = 0
            ws.cell(row, 4).value = 1
            ws.cell(row, 8).value = "符箓解锁类别"
        ws.cell(row, 9).value = name
        ws.cell(row, 11).value = value
        ws.cell(row, 12).value = label


def main() -> None:
    skill_book = load_workbook(DATAS / "技能配置表.xlsx")
    recipe_sheet = skill_book["realm_talisman_recipe"]
    recipes = []
    for r in range(5, recipe_sheet.max_row + 1):
        if recipe_sheet.cell(r, 2).value is None:
            continue
        recipes.append((int(recipe_sheet.cell(r, 2).value), int(recipe_sheet.cell(r, 3).value),
                        str(recipe_sheet.cell(r, 4).value)))
    assert len(recipes) == 138, len(recipes)

    item_book = load_workbook(DATAS / "物品配置表.xlsx", data_only=True)
    item_sheet = item_book.active
    items: dict[int, tuple[str, int, int]] = {}
    for r in range(5, item_sheet.max_row + 1):
        iid = item_sheet.cell(r, 2).value
        if iid is None:
            continue
        items[int(iid)] = (str(item_sheet.cell(r, 3).value), int(item_sheet.cell(r, 4).value),
                           int(item_sheet.cell(r, 12).value))

    pool_book = load_workbook(DATAS / "地图配置表.xlsx", data_only=True)
    pool_sheet = pool_book["map_pool"]
    pools = {int(pool_sheet.cell(r, 2).value): str(pool_sheet.cell(r, 3).value)
             for r in range(5, pool_sheet.max_row + 1) if pool_sheet.cell(r, 2).value}

    # 解锁表：每张符箓配方一条，id 与配方编号一致。
    unlock_rows: list[list[object]] = []
    talisman_by_item = {}
    talisman_sheet = skill_book["realm_talisman"]
    for r in range(5, talisman_sheet.max_row + 1):
        if talisman_sheet.cell(r, 2).value is None:
            continue
        talisman_by_item[str(talisman_sheet.cell(r, 3).value)] = str(talisman_sheet.cell(r, 4).value)
    for recipe_id, item_id, name in recipes:
        code = talisman_by_item[name]
        kind, count = UNLOCK_BY_TIER[code[0]]
        unlock_rows.append([None, recipe_id, recipe_id, name, kind, count])

    unlock_header = [
        ["##var", "id", "recipe_id", "##符箓", "unlock_kind", "required_count"],
        ["##type", "int", "int", None, "ETalismanUnlockKind", "int"],
        ["##group", "c", "c", None, "c", "c"],
        ["##", "固定解锁编号", "所属配方编号", "符箓名称（只读）", "解锁类别", "达标数量；初始掌握填 0"],
    ]

    drop_rows: list[list[object]] = []
    drop_id = 1
    for pool_id in sorted(DROPS):
        entries = DROPS[pool_id]
        assert sum(max_count for _, _, _, max_count in entries) <= 4, pool_id
        for item_id, chance, low, high in entries:
            name, kind, _tier = items[item_id]
            assert kind == 13, item_id
            drop_rows.append([None, drop_id, pool_id, pools[pool_id], item_id, name, chance, low, high])
            drop_id += 1
    drop_header = [
        ["##var", "id", "pool_id", "##掉落池", "item_id", "##符箓", "chance", "min_count", "max_count"],
        ["##type", "int", "int", None, "int", None, "int", "int", "int"],
        ["##group", "c", "c", None, "c", None, "c", "c", "c"],
        ["##", "固定掉落编号", "所属掉落池编号", "掉落池名称（只读）", "掉落符箓物品编号", "符箓名称（只读）",
         "掉落概率百分比；每次生成该池来源独立判定", "最少张数", "最多张数"],
    ]
    replace_sheet(skill_book, "realm_talisman_unlock", unlock_header, unlock_rows)
    replace_sheet(skill_book, "realm_talisman_drop", drop_header, drop_rows)
    skill_book["realm_talisman_unlock"].cell(1, 5).comment = Comment(
        "1 = 初始掌握\n2 = 累计参悟（借法台/悟道点）",
        "配置说明")
    skill_book["realm_talisman_drop"].cell(1, 7).comment = Comment(
        "百分比整数 1–100；同一掉落池的所有条目最多张数之和不得超过 4。", "配置说明")
    enum_book = load_workbook(DATAS / "__enums__.xlsx")
    add_enum(enum_book)
    enum_book.save(DATAS / "__enums__.xlsx")

    tables_book = load_workbook(DATAS / "__tables__.xlsx")
    ts = tables_book.active
    first_col = {str(ts.cell(r, 1).value): r for r in range(1, ts.max_row + 1)}
    last = ts.max_row
    comments = {"realm_talisman_unlock": "符箓制符配方解锁条件",
                "realm_talisman_drop": "符箓秘境掉落"}
    for name, type_name in (("realm_talisman_unlock", "Irealm_talisman_unlockConfig"),
                            ("realm_talisman_drop", "Irealm_talisman_dropConfig")):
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

    skill_book.save(DATAS / "技能配置表.xlsx")
    tables_book.save(DATAS / "__tables__.xlsx")
    print(f"解锁条目 {len(unlock_rows)} 条，掉落条目 {len(drop_rows)} 条，覆盖掉落池 {len(DROPS)} 个")


if __name__ == "__main__":
    main()
