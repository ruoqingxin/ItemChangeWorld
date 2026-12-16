# -*- coding: utf-8 -*-
"""凡阶战斗 V1.0 静态表。数值来自《战斗系统设计文档 V1.0》。"""

STAT_KEYS = ("hp", "atk", "arm", "spd", "spi")

def S(hp, atk, arm, spd, spi):
    return {"hp": hp, "atk": atk, "arm": arm, "spd": spd, "spi": spi}

# 直接攻击符：攻伐中除毒草、引火
DIRECT_FIDS = {
    "F001", "F002", "F003", "F004", "F007", "F013", "F014", "F015",
    "F019", "F020", "F022", "F023", "F025", "F026", "F031", "F032",
}
ATTACK_FIDS = DIRECT_FIDS | {"F008", "F021"}
HEAL_FIDS = {"F009", "F010", "F011"}
SHIELD_FIDS = {"F027"}
EMBER_FIDS = {"F019", "F020", "F021", "F022", "F023"}

def applicable_number(fid):
    """是否带有可被百分比放大的伤害、治疗或数值护盾。"""
    spec = TALISMANS[fid]
    return any(op[0] in ("dmg", "dot", "heal", "hot", "shield", "ice", "execute", "burst") for op in spec["ops"])

def is_heal_or_shield(fid):
    return fid in HEAL_FIDS or fid in SHIELD_FIDS

# ops: (kind, *args)
# dmg raw
# dmg_at raw, delay_ticks
# dot elem, per, count
# heal amount   / heal_at amount, delay
# hot per, count
# buff/debuff attr, value, duration_ticks
# shield amount, duration
# yanjia duration
# progress ratio
# cleanse what
# dispel what
# pay amount
# mark name, value, duration
# ice low, high
# execute low, high, ratio
# burst strip, raw
# pen on following dmg stored in spec

TALISMANS = {
    "F001": {"name": "金光符", "elem": "金", "cat": "攻伐", "ops": [("dmg", 35)]},
    "F002": {"name": "飞针符", "elem": "金", "cat": "攻伐", "ops": [("dmg", 14), ("dmg_at", 14, 40), ("dmg_at", 14, 80)]},
    "F003": {"name": "金刃符", "elem": "金", "cat": "攻伐", "ops": [("dmg", 30)], "pen": 0.5},
    "F004": {"name": "飞剑符", "elem": "金", "cat": "攻伐", "ops": [("dmg_at", 43, 100)]},
    "F005": {"name": "破甲符", "elem": "金", "cat": "减益", "ops": [("debuff", "arm", 15, 800)]},
    "F006": {"name": "锐锋符", "elem": "金", "cat": "增益", "ops": [("mark", "ruifeng", 28, 600)]},
    "F007": {"name": "木刺符", "elem": "木", "cat": "攻伐", "ops": [("dmg", 32)]},
    "F008": {"name": "毒草符", "elem": "木", "cat": "攻伐", "ops": [("dot", "poison", 9, 6)]},
    "F009": {"name": "回春符", "elem": "木", "cat": "治愈", "ops": [("heal", 35)], "reject_full": True},
    "F010": {"name": "生肌符", "elem": "木", "cat": "治愈", "ops": [("hot", 8, 6)]},
    "F011": {"name": "养血符", "elem": "木", "cat": "治愈", "ops": [("heal_at", 45, 200)]},
    "F012": {"name": "解毒符", "elem": "木", "cat": "特殊", "ops": [("cleanse", "poison")]},
    "F013": {"name": "水箭符", "elem": "水", "cat": "攻伐", "ops": [("dmg", 34)]},
    "F014": {"name": "冰锥符", "elem": "水", "cat": "攻伐", "ops": [("ice", 30, 48)]},
    "F015": {"name": "水爆符", "elem": "水", "cat": "攻伐", "ops": [("burst", 35, 28)]},
    "F016": {"name": "寒气符", "elem": "水", "cat": "减益", "ops": [("debuff", "spd", 4, 800)]},
    "F017": {"name": "轻身符", "elem": "水", "cat": "增益", "ops": [("buff", "spd", 4, 800)]},
    "F018": {"name": "清心符", "elem": "水", "cat": "特殊", "ops": [("dispel", "debuff")]},
    "F019": {"name": "火球符", "elem": "火", "cat": "攻伐", "ops": [("dmg", 38)]},
    "F020": {"name": "连火符", "elem": "火", "cat": "攻伐", "ops": [("dmg", 26), ("dmg_at", 16, 60)]},
    "F021": {"name": "引火符", "elem": "火", "cat": "攻伐", "ops": [("dot", "burn", 12, 4)]},
    "F022": {"name": "爆炎符", "elem": "火", "cat": "攻伐", "ops": [("dmg_at", 50, 250)]},
    "F023": {"name": "燃血符", "elem": "火", "cat": "攻伐", "ops": [("pay", 10), ("dmg", 55)]},
    "F024": {"name": "烈气符", "elem": "火", "cat": "增益", "ops": [("pay", 8), ("buff", "atk", 14, 800)]},
    "F025": {"name": "土锥符", "elem": "土", "cat": "攻伐", "ops": [("dmg", 36)]},
    "F026": {"name": "地刺符", "elem": "土", "cat": "攻伐", "ops": [("dmg_at", 46, 150)]},
    "F027": {"name": "护体符", "elem": "土", "cat": "护身", "ops": [("shield", 45, 600)]},
    "F028": {"name": "石肤符", "elem": "土", "cat": "增益", "ops": [("buff", "arm", 15, 1000)]},
    "F029": {"name": "重压符", "elem": "土", "cat": "减益", "ops": [("debuff", "atk", 9, 800)]},
    "F030": {"name": "岩甲符", "elem": "土", "cat": "护身", "ops": [("yanjia", 500)]},
    "F031": {"name": "灵弹符", "elem": "无", "cat": "攻伐", "ops": [("dmg", 30)]},
    "F032": {"name": "追魂符", "elem": "无", "cat": "攻伐", "ops": [("execute", 25, 55, 0.30)]},
    "F033": {"name": "强攻符", "elem": "无", "cat": "增益", "ops": [("buff", "atk", 9, 1000)]},
    "F034": {"name": "聚灵符", "elem": "无", "cat": "增益", "ops": [("buff", "spi", 10, 800)]},
    "F035": {"name": "迅疾符", "elem": "无", "cat": "特殊", "ops": [("progress", 0.60)]},
    "F036": {"name": "破障符", "elem": "无", "cat": "特殊", "ops": [("dispel", "buff")]},
}

GEAR = {
    "W001": {"name": "青锋剑", "slot": "weapon", "main": ("atk", 6), "sub": ("spd", 1), "traits": ["饮血", "百战", "叠锋", "识隙"]},
    "W002": {"name": "斩岳刀", "slot": "weapon", "main": ("atk", 6), "sub": ("hp", 20), "traits": ["饮血", "嗜血", "猎弱", "叠锋"]},
    "W003": {"name": "玄铁锤", "slot": "weapon", "main": ("atk", 6), "sub": ("arm", 3), "traits": ["识隙", "百战", "猎弱", "叠锋"]},
    "W004": {"name": "赤纹剑", "slot": "weapon", "main": ("atk", 6), "sub": ("spi", 3), "traits": ["余烬", "逐伤", "嗜血", "识隙"]},
    "W005": {"name": "流云剑", "slot": "weapon", "main": ("spd", 4), "sub": ("atk", 2), "traits": ["饮血", "百战", "叠锋", "逐伤"]},
    "W006": {"name": "引灵幡", "slot": "weapon", "main": ("spi", 8), "sub": ("hp", 20), "traits": ["逐伤", "余烬", "猎弱", "饮血"]},
    "W007": {"name": "御符笔", "slot": "weapon", "main": ("spi", 8), "sub": ("spd", 1), "traits": ["余烬", "逐伤", "识隙", "百战"]},
    "W008": {"name": "青木杖", "slot": "weapon", "main": ("spi", 8), "sub": ("arm", 3), "traits": ["饮血", "逐伤", "叠锋", "猎弱"]},
    "D001": {"name": "玄铁甲", "slot": "armor", "main": ("arm", 8), "sub": ("hp", 20), "traits": ["护体", "固守", "守危", "反震"]},
    "D002": {"name": "荆棘甲", "slot": "armor", "main": ("arm", 8), "sub": ("atk", 2), "traits": ["反震", "守势化锋", "固守", "守危"]},
    "D003": {"name": "轻鳞甲", "slot": "armor", "main": ("arm", 8), "sub": ("spd", 1), "traits": ["护体", "养元", "守危", "回甲"]},
    "D004": {"name": "符纹甲", "slot": "armor", "main": ("arm", 8), "sub": ("spi", 3), "traits": ["回甲", "护体", "守势化锋", "固守"]},
    "D005": {"name": "兽皮袍", "slot": "armor", "main": ("hp", 45), "sub": ("arm", 3), "traits": ["养元", "守危", "反震", "护体"]},
    "D006": {"name": "血纹袍", "slot": "armor", "main": ("hp", 45), "sub": ("atk", 2), "traits": ["血饲", "反震", "守危", "养元"]},
    "D007": {"name": "青木衣", "slot": "armor", "main": ("hp", 45), "sub": ("spi", 3), "traits": ["养元", "护体", "回甲", "守危"]},
    "D008": {"name": "聚灵法袍", "slot": "armor", "main": ("spi", 8), "sub": ("hp", 20), "traits": ["回甲", "护体", "血饲", "固守"]},
    "A001": {"name": "虎牙坠", "slot": "acc", "main": ("atk", 6), "sub": ("hp", 20), "traits": ["合律", "藏锋", "节用", "换脉"]},
    "A002": {"name": "疾风环", "slot": "acc", "main": ("spd", 4), "sub": ("atk", 2), "traits": ["合律", "藏锋", "归灵", "节用"]},
    "A003": {"name": "玄龟佩", "slot": "acc", "main": ("arm", 8), "sub": ("hp", 20), "traits": ["调息", "药引", "节用", "换脉"]},
    "A004": {"name": "聚灵玉", "slot": "acc", "main": ("spi", 8), "sub": ("hp", 20), "traits": ["启明", "归灵", "药引", "换脉"]},
    "A005": {"name": "血玉佩", "slot": "acc", "main": ("hp", 45), "sub": ("atk", 2), "traits": ["换脉", "药引", "调息", "藏锋"]},
    "A006": {"name": "流光珠", "slot": "acc", "main": ("spd", 4), "sub": ("spi", 3), "traits": ["合律", "归灵", "藏锋", "启明"]},
    "A007": {"name": "纳福钱", "slot": "acc", "main": ("luck", 4), "sub": ("hp", 20), "traits": ["节用", "药引", "调息", "启明"]},
    "A008": {"name": "寻灵铃", "slot": "acc", "main": ("luck", 4), "sub": ("spi", 3), "traits": ["节用", "归灵", "启明", "药引"]},
}

PRESETS = {
    "均衡": {"gear": [("W001", "饮血"), ("D001", "护体"), ("A004", "启明")], "slots": ["F019", "F022", "F009", "F027", "F033"], "panel": (280, 24, 14, 11, 8), "luck": 0},
    "强攻": {"gear": [("W001", "叠锋"), ("D002", "守势化锋"), ("A001", "藏锋")], "slots": ["F033", "F006", "F035", "F005", "F009"], "panel": (260, 32, 14, 11, 0), "luck": 0},
    "极速": {"gear": [("W005", "饮血"), ("D003", "养元"), ("A002", "合律")], "slots": ["F033", "F017", "F006", "F035", "F027"], "panel": (240, 22, 14, 19, 0), "luck": 0},
    "纯符修": {"gear": [("W007", "余烬"), ("D008", "回甲"), ("A004", "启明")], "slots": ["F034", "F019", "F022", "F027", "F009"], "panel": (280, 18, 6, 11, 24), "luck": 0},
    "玄甲": {"gear": [("W003", "叠锋"), ("D002", "守势化锋"), ("A003", "调息")], "slots": ["F028", "F027", "F030", "F029", "F009"], "panel": (260, 26, 25, 10, 0), "luck": 0},
    "续航": {"gear": [("W001", "饮血"), ("D005", "养元"), ("A007", "节用")], "slots": ["F007", "F033", "F009", "F010", "F027"], "panel": (305, 24, 9, 11, 0), "luck": 4},
}

ENEMIES = {
    "M001": {"name": "山野狼", "rank": "normal", "race": "beast", "stats": S(144, 10, 0, 10, 0), "ai": None},
    "M002": {"name": "山鼠", "rank": "normal", "race": "beast", "stats": S(68, 8, 0, 5, 0), "ai": None},
    "M003": {"name": "铁背猪", "rank": "normal", "race": "beast", "stats": S(128, 16, 30, 4, 0), "ai": None},
    "M004": {"name": "疾风狼", "rank": "normal", "race": "beast", "stats": S(126, 7, 3, 20, 0), "ai": None},
    "M005": {"name": "毒瘴蛇", "rank": "normal", "race": "beast", "stats": S(130, 8, 3, 10, 0), "ai": "snake"},
    "M006": {"name": "石甲蜥", "rank": "normal", "race": "beast", "stats": S(132, 12, 8, 8, 0), "ai": "lizard"},
    "M007": {"name": "落魄散修", "rank": "normal", "race": "cult", "stats": S(125, 9, 2, 8, 0), "ai": "cult"},
    "M008": {"name": "山野劫修", "rank": "normal", "race": "cult", "stats": S(145, 11, 3, 10, 0), "ai": "cult"},
    "M009": {"name": "采药散修", "rank": "normal", "race": "cult", "stats": S(135, 8, 3, 8, 3), "ai": "cult"},
    "E001": {"name": "狂暴狼王", "rank": "elite", "race": "beast", "stats": S(360, 13, 8, 15, 0), "ai": "wolfking"},
    "E002": {"name": "玄甲龟", "rank": "elite", "race": "beast", "stats": S(300, 18, 35, 5, 0), "ai": "turtle"},
    "E003": {"name": "赤焰妖狐", "rank": "elite", "race": "beast", "stats": S(335, 10, 6, 12, 0), "ai": "fox"},
    "E004": {"name": "邪道散修", "rank": "elite", "race": "cult", "stats": S(240, 13, 5, 10, 5), "ai": "cult", "trial": True},
    "E005": {"name": "邪道毒修", "rank": "elite", "race": "cult", "stats": S(230, 10, 4, 10, 6), "ai": "cult"},
    "E006": {"name": "丹阳符修", "rank": "elite", "race": "cult", "stats": S(220, 8, 3, 9, 8), "ai": "cult"},
    "B001": {"name": "撼山妖猿", "rank": "boss", "race": "beast", "stats": S(800, 20, 15, 8, 0), "ai": "ape"},
    "B002": {"name": "千年树妖", "rank": "boss", "race": "plant", "stats": S(700, 14, 18, 6, 0), "ai": "tree"},
    "B003": {"name": "玄符真人", "rank": "boss", "race": "cult", "stats": S(700, 8, 3, 9, 8), "ai": "cult", "trial": True},
}

# 修士生成。概率为武器/防具/饰品。槽位 (候选, 最少, 最多, 概率, 是否核心)
CULT = {
    "M007": {
        "gear_p": (0.50, 0.20, 0.05),
        "pools": {"weapon": ["W001", "W003"], "armor": ["D005", "D001"], "acc": ["A007"]},
        "dur": (10, 50),
        "flee": 0.03,
        "slots": [
            (["F031"], 1, 2, 1, True),
            (["F007", "F013", "F025"], 1, 1, 0.80, False),
            (["F009", "F010"], 1, 1, 0.50, False),
            (["F033", "F027"], 1, 1, 0.20, False),
        ],
    },
    "M008": {
        "gear_p": (1, 0.50, 0.20),
        "pools": {"weapon": ["W001", "W002", "W005"], "armor": ["D006", "D003"], "acc": ["A001", "A002"]},
        "dur": (30, 90),
        "flee": 0.03,
        "slots": [
            (["F033"], 1, 1, 1, True),
            (["F006"], 1, 1, 1, True),
            (["F019", "F001", "F025"], 1, 2, 1, False),
            (["F002", "F020", "F004"], 1, 1, 0.80, False),
            (["F027", "F009"], 1, 1, 0.30, False),
        ],
    },
    "M009": {
        "gear_p": (0.50, 0.40, 0.40),
        "pools": {"weapon": ["W008", "W006"], "armor": ["D007", "D005"], "acc": ["A004", "A008"]},
        "dur": (30, 80),
        "flee": 0.03,
        "slots": [
            (["F009"], 1, 2, 1, True),
            (["F007"], 1, 2, 1, True),
            (["F010", "F011"], 1, 1, 0.80, False),
            (["F008"], 1, 1, 0.60, False),
            (["F012", "F018"], 1, 1, 0.50, False),
        ],
    },
    "E004": {
        "gear_p": (1, 1, 0.70),
        "pools": {"weapon": ["W004", "W006"], "armor": ["D006", "D004"], "acc": ["A001", "A004"]},
        "dur": (50, 100),
        "flee": 0.01,
        "trial": True,
        "slots": [
            (["F019"], 3, 3, 1, True),
            (["F027"], 2, 2, 1, True),
            (["F009"], 2, 2, 1, True),
            (["F033"], 1, 1, 1, True),
            (["F023"], 1, 1, 1, True),
        ],
    },
    "E005": {
        "gear_p": (1, 1, 0.70),
        "pools": {"weapon": ["W006", "W004"], "armor": ["D007", "D004"], "acc": ["A004", "A006"]},
        "dur": (50, 100),
        "flee": 0.01,
        "slots": [
            (["F008"], 2, 3, 1, True),
            (["F016", "F029"], 1, 2, 1, False),
            (["F010", "F009"], 1, 2, 1, False),
            (["F027", "F028"], 1, 2, 1, False),
            (["F005", "F021", "F018"], 1, 2, 0.80, False),
        ],
    },
    "E006": {
        "gear_p": (1, 1, 0.70),
        "pools": {"weapon": ["W007", "W006"], "armor": ["D008", "D004"], "acc": ["A004", "A006"]},
        "dur": (50, 100),
        "flee": 0.01,
        "slots": [
            (["F034"], 1, 2, 1, True),
            (["F019"], 2, 3, 1, True),
            (["F022", "F004"], 2, 3, 1, False),
            (["F027", "F030"], 1, 2, 1, False),
            (["F009", "F023", "F032"], 1, 2, 1, False),
        ],
    },
    "B003": {
        "gear_p": (1, 1, 1),
        "pools": {"weapon": ["W007"], "armor": ["D008"], "acc": ["A004"]},
        "dur": (80, 100),
        "flee": 0.0,
        "trial": True,
        "fixed_slots": None,
    },
}

B003_PHASES = [
    [("F033", 2), ("F004", 3), ("F019", 3), ("F027", 2), ("F009", 1)],
    [("F034", 2), ("F022", 3), ("F005", 2), ("F008", 2), ("F028", 1)],
    [("F024", 1), ("F023", 3), ("F032", 2), ("F030", 2), ("F010", 1)],
]

RANK_DURA = {"normal": 1, "elite": 3, "boss": 5, "realm": 8}

def theoretical_dps(atk, spd, arm):
    return atk * (10 + spd) / 40 * 50 / (50 + arm)
