"""把地阶、天阶、仙阶符箓接入物品表与坊市表，并同步客户端配置。

编号沿用既有规则：
- 物品 1901–1990 已为凡、灵、玄 90 张符箓，本批 D001–D018 / T001–T018 / S001–S012 记为 1991–2038。
- 坊市商品 193–282 已对应上述 90 张符箓，本批顺延为 283–330。
- 品质按凡阶普通（1）、灵阶优秀（2）、玄阶精良（3），地阶稀有（4）、天阶史诗（5）、仙阶传说（6）。
实时战斗表为 48 张新符登记编号、五行、职能与行为码占位，数值列留 0，等待战斗结算实现。
"""
from __future__ import annotations

from copy import copy
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
DATAS = ROOT / "config" / "Datas"

D_NAMES = ["铸锋符", "合璧符", "解甲符", "拔毒符", "催荣符", "盘根符", "玄武符", "易潮符", "封霜符",
           "劫火符", "焚契符", "借阳符", "叠嶂符", "移山符", "陷地符", "嫁祸符", "窃法符", "颠倒符"]
T_NAMES = ["万剑符", "白虎符", "兵冢符", "长生符", "蛊王符", "建木符", "沧溟符", "寒狱符", "天河符",
           "焚天符", "朱雀符", "燎原符", "不周符", "地脉符", "镇狱符", "天机符", "禁法符", "七星符"]
S_NAMES = ["斩仙符", "开天符", "还魂符", "道果符", "溯光符", "移劫符", "劫尽符", "金乌符",
           "社稷符", "封禅符", "化身符", "归墟符"]

# 实时战斗表的行为码占位：仅登记编码与分类，数值列留 0，战斗结算尚未实现。
D_COMBAT = [
    (1, 1, 1, "forgeBlade"), (1, 4, 0, "twinMerge"), (1, 5, 0, "unplate"),
    (2, 2, 0, "toxinHeal"), (2, 2, 0, "springHeal"), (2, 3, 0, "rootBarrier"),
    (3, 3, 0, "xuanwuWard"), (3, 7, 0, "tideShift"), (3, 6, 0, "frostSeal"),
    (4, 1, 1, "kindleBurn"), (4, 1, 1, "burnContract"), (4, 4, 0, "sunStrike"),
    (5, 3, 0, "ridgeGuard"), (5, 4, 0, "moveMountain"), (5, 6, 0, "sinkEarth"),
    (6, 6, 0, "misfortune"), (6, 6, 0, "stealArt"), (6, 4, 0, "invert"),
]
T_COMBAT = [
    (1, 1, 1, "myriadSwords"), (1, 1, 1, "whiteTiger"), (1, 1, 1, "armory"),
    (2, 2, 0, "longevity"), (2, 1, 1, "guKing"), (2, 4, 0, "jianmu"),
    (3, 3, 0, "cangming"), (3, 7, 0, "coldPrison"), (3, 6, 0, "heavenRiver"),
    (4, 1, 1, "burnHeaven"), (4, 2, 0, "vermilion"), (4, 1, 1, "prairieFire"),
    (5, 3, 0, "buzhou"), (5, 1, 1, "earthVein"), (5, 7, 0, "prisonSeal"),
    (6, 6, 0, "heavenSecret"), (6, 6, 0, "forbidArt"), (6, 6, 0, "sevenStars"),
]
S_COMBAT = [
    (1, 1, 1, "immortalSlash"), (1, 1, 1, "openHeaven"),
    (2, 6, 0, "returnSoul"), (2, 2, 0, "daoFruit"),
    (3, 6, 0, "traceLight"), (3, 1, 1, "shiftCalamity"),
    (4, 1, 1, "calamityEnd"), (4, 4, 0, "goldenCrow"),
    (5, 3, 0, "stateAltar"), (5, 6, 0, "fengshan"),
    (6, 6, 0, "avatar"), (6, 6, 0, "returnVoid"),
]

ROWS = (
    [("D", index + 1, name, 4, D_COMBAT[index]) for index, name in enumerate(D_NAMES)]
    + [("T", index + 1, name, 5, T_COMBAT[index]) for index, name in enumerate(T_NAMES)]
    + [("S", index + 1, name, 6, S_COMBAT[index]) for index, name in enumerate(S_NAMES)]
)
ITEM_FIRST = 1991
GOODS_FIRST = 283
TALISMAN_FIRST = 91


def paint(ws, row: int, template: int) -> None:
    for col in range(1, ws.max_column + 1):
        src = ws.cell(template, col)
        dst = ws.cell(row, col)
        if src.has_style:
            dst.font = copy(src.font)
            dst.border = copy(src.border)
            dst.fill = copy(src.fill)
            dst.number_format = src.number_format
            dst.alignment = copy(src.alignment)
            dst.protection = copy(src.protection)


def main() -> None:
    item_book = load_workbook(DATAS / "物品配置表.xlsx")
    item = item_book["item"]
    if item.cell(item.max_row, 2).value == 1990:
        template = item.max_row
        for offset, (prefix, number, name, quality, _combat) in enumerate(ROWS):
            code = f"{prefix}{number:03d}"
            item_id = ITEM_FIRST + offset
            icon = f"ui/texture/skillBattle/realm/talisman/{code}.png"
            item.append([None, item_id, name, 13, 2, 2, 0, 0, 0, 1, icon, quality, 1, 10, 1])
            paint(item, item.max_row, template)
        item_book.save(DATAS / "物品配置表.xlsx")
    elif item.cell(item.max_row, 2).value != ITEM_FIRST + len(ROWS) - 1:
        raise SystemExit(f"物品末行异常：{item.cell(item.max_row, 2).value}")

    market_book = load_workbook(DATAS / "坊市配置表.xlsx")
    market = market_book["market_goods"]
    if market.cell(market.max_row, 2).value == 282:
        template = market.max_row
        for offset, (_prefix, _number, name, _quality, _combat) in enumerate(ROWS):
            market.append([None, GOODS_FIRST + offset, ITEM_FIRST + offset, name, 0, 10, 1])
            paint(market, market.max_row, template)
        market_book.save(DATAS / "坊市配置表.xlsx")
    elif market.cell(market.max_row, 2).value != GOODS_FIRST + len(ROWS) - 1:
        raise SystemExit(f"商品末行异常：{market.cell(market.max_row, 2).value}")

    skill_book = load_workbook(DATAS / "技能配置表.xlsx")
    talisman = skill_book["realm_talisman"]
    if talisman.cell(talisman.max_row, 2).value == 90:
        template = talisman.max_row
        for offset, (prefix, number, name, _quality, combat) in enumerate(ROWS):
            element, role, direct, kind = combat
            code = f"{prefix}{number:03d}"
            talisman.append([None, TALISMAN_FIRST + offset, name, code, name, element, role, direct, kind] + [0] * 11)
            paint(talisman, talisman.max_row, template)
        skill_book.save(DATAS / "技能配置表.xlsx")
    elif talisman.cell(talisman.max_row, 2).value != TALISMAN_FIRST + len(ROWS) - 1:
        raise SystemExit(f"战斗符末行异常：{talisman.cell(talisman.max_row, 2).value}")
    print(f"物品 {ITEM_FIRST}–{ITEM_FIRST + len(ROWS) - 1}，商品 {GOODS_FIRST}–{GOODS_FIRST + len(ROWS) - 1}，战斗符 {TALISMAN_FIRST}–{TALISMAN_FIRST + len(ROWS) - 1}，共 {len(ROWS)} 张")


if __name__ == "__main__":
    main()
