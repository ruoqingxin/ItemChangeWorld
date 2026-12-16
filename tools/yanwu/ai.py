# -*- coding: utf-8 -*-
"""演武参考策略 ref-1。只在演武场使用，不属于正式战斗规则。"""
from tables import ATTACK_FIDS, DIRECT_FIDS, HEAL_FIDS, SHIELD_FIDS, TALISMANS

def _legal(battle, unit):
    out = []
    for i, slot in enumerate(unit.slots):
        if slot and battle.can_cast(unit, i)[0]:
            out.append(i)
    return out

def _foe(battle, unit):
    return battle.other(unit)

def _est_hit(raw, arm, pen=0.0):
    arm = max(0.0, arm * (1 - pen))
    return raw * 50.0 / (50.0 + arm)

def _score_attack(battle, unit, fid):
    foe = _foe(battle, unit)
    spec = TALISMANS[fid]
    mult = 1 + 0.02 * unit.stat("spi", battle)
    arm = foe.stat("arm", battle)
    total = 0.0
    for op in spec["ops"]:
        if op[0] == "dmg":
            total += _est_hit(op[1] * mult, arm, spec.get("pen", 0))
        elif op[0] == "dmg_at":
            total += _est_hit(op[1] * mult, arm, spec.get("pen", 0)) * 0.85
        elif op[0] == "dot":
            total += _est_hit(op[2] * mult, arm) * op[3] * 0.55
        elif op[0] == "ice":
            base = op[2] if unit.stat("spd", battle) > foe.stat("spd", battle) else op[1]
            total += _est_hit(base * mult, arm)
        elif op[0] == "execute":
            base = op[2] if foe.ratio() <= op[3] else op[1]
            total += _est_hit(base * mult, arm)
        elif op[0] == "burst":
            total += min(op[1], foe.shield_sum()) * 0.2 + _est_hit(op[2] * mult, arm)
    if fid == "F023":
        total -= 18
    return total

def cult_decide(battle, unit):
    foe = _foe(battle, unit)
    legal = _legal(battle, unit)
    if not legal:
        return None
    by = {}
    for i in legal:
        by.setdefault(unit.slots[i]["fid"], i)
    def has(fid):
        return by.get(fid)
    if unit.has_flee and not unit.flee_used and unit.ratio() <= 0.20 and foe.ratio() > 0.30:
        heals = [i for i in legal if unit.slots[i]["fid"] in HEAL_FIDS]
        if not heals:
            unit.flee_used = True
            return ("retreat",)
    if unit.ratio() < 0.35 and has("F009"):
        return ("cast", has("F009"))
    if unit.ratio() < 0.55 and has("F027"):
        return ("cast", has("F027"))
    if unit.ratio() < 0.7 and has("F010"):
        return ("cast", has("F010"))
    if battle._has_elem(unit, "poison") and has("F012"):
        return ("cast", has("F012"))
    best, best_i = 0.0, None
    for i in legal:
        fid = unit.slots[i]["fid"]
        if fid not in ATTACK_FIDS:
            continue
        sc = _score_attack(battle, unit, fid)
        if sc > best:
            best, best_i = sc, i
    if unit.rank == "normal" and unit.ratio() - foe.ratio() >= 0.30:
        return None
    if best_i is not None and best >= 12:
        return ("cast", best_i)
    return None

def pure(_b, _u):
    return None

def on_cd(battle, unit):
    legal = _legal(battle, unit)
    if not legal:
        return None
    return ("cast", legal[0])

def all_out(battle, unit):
    legal = _legal(battle, unit)
    best, best_i = 0.0, None
    for i in legal:
        fid = unit.slots[i]["fid"]
        if fid not in ATTACK_FIDS and fid not in ("F033", "F006", "F035", "F034"):
            continue
        sc = _score_attack(battle, unit, fid) if fid in ATTACK_FIDS else 8
        if fid == "F035" and unit.progress >= 0.7 * 40000:
            sc = 30
        if sc > best:
            best, best_i = sc, i
    if best_i is None:
        return None
    return ("cast", best_i)

def smart(battle, unit):
    foe = _foe(battle, unit)
    legal = _legal(battle, unit)
    if not legal:
        return None
    by = {unit.slots[i]["fid"]: i for i in legal}
    def has(fid):
        return by.get(fid)
    if unit.ratio() < 0.28 and has("F009"):
        return ("cast", has("F009"))
    if unit.ratio() < 0.45 and has("F030"):
        return ("cast", has("F030"))
    if unit.ratio() < 0.4 and has("F027"):
        return ("cast", has("F027"))
    if battle._has_elem(unit, "poison") and has("F012"):
        return ("cast", has("F012"))
    if foe.shield_sum() >= 20 and has("F015"):
        return ("cast", has("F015"))
    if foe.stat("arm", battle) >= 10 and has("F005"):
        return ("cast", has("F005"))
    if unit.progress >= 0.7 * 40000 and has("F006"):
        return ("cast", has("F006"))
    if unit.progress >= 0.75 * 40000 and has("F035"):
        return ("cast", has("F035"))
    best, best_i = 0.0, None
    for i in legal:
        fid = unit.slots[i]["fid"]
        if fid not in ATTACK_FIDS:
            continue
        sc = _score_attack(battle, unit, fid)
        if sc > best:
            best, best_i = sc, i
    if best_i is not None and best >= 15:
        return ("cast", best_i)
    if has("F033") and unit.stat("atk", battle) < unit.panel["atk"] + 8:
        return ("cast", has("F033"))
    return None

from model import PROGRESS_FULL

# 以下都是演武场策略，不改正式规则，也不限制玩家手操。

def _due_basic(unit):
    if not unit.alive or unit.paused or unit.frozen or unit.disable_basic:
        return False
    return unit.progress >= PROGRESS_FULL

def _scheduled_hits(battle, unit):
    out = []
    for ev in battle.scheduled:
        if ev.get("type") == "hit" and ev.get("tick") == battle.tick and ev.get("dst") is unit and ev.get("direct"):
            out.append(ev)
    return out

def _est_on(battle, unit, raw, pen=0.0):
    return _est_hit(raw, unit.stat("arm", battle), pen)

def _index(unit, legal):
    by = {}
    for i in legal:
        by.setdefault(unit.slots[i]["fid"], i)
    return by

def _best_attack(battle, unit, legal):
    best, best_i = 0.0, None
    for i in legal:
        fid = unit.slots[i]["fid"]
        if fid not in ATTACK_FIDS:
            continue
        sc = _score_attack(battle, unit, fid)
        if sc > best:
            best, best_i = sc, i
    return best, best_i

def _panic(by, unit, battle):
    """致命威胁下的保命顺序：岩甲只留给本刻大额直击，其余先盾后治疗。"""
    hits = _scheduled_hits(battle, unit)
    big = 0.0
    for ev in hits:
        big = max(big, _est_on(battle, unit, ev.get("raw", 0.0), ev.get("pen", 0.0)))
    foe = _foe(battle, unit)
    incoming = big
    if _due_basic(foe):
        incoming += _est_on(battle, unit, foe.stat("atk", battle), 0.0)
    pool = unit.hp + unit.shield_sum()
    lethal = incoming > 0 and pool <= incoming + 0.5
    if big >= 18 and "F030" in by and not unit.yanjia_on(battle):
        return ("cast", by["F030"])
    if not lethal and unit.ratio() > 0.22:
        return None
    for fid in ("F027", "F028", "F009", "F010", "F029", "F030"):
        if fid in by and not (fid == "F030" and unit.yanjia_on(battle)):
            return ("cast", by[fid])
    return None

def p1_save(battle, unit):
    """P1 极限节约：非致命不花符。只在本刻会击穿生命时保命。"""
    legal = _legal(battle, unit)
    if not legal:
        return None
    return _panic(_index(unit, legal), unit, battle)

def p2_capped(battle, unit):
    """P2 限量。普通 2、精英 6、首领 12，用完即停。上限只属于演武策略。"""
    cap = {"normal": 2, "elite": 6, "boss": 12}.get(_foe(battle, unit).rank, 2)
    if unit.casts >= cap:
        return None
    return smart(battle, unit)

def p3_balanced(battle, unit):
    """P3 智能均衡。岩甲对准预警，普通战少花钱，力竭窗口再输出。"""
    legal = _legal(battle, unit)
    if not legal:
        return None
    by = _index(unit, legal)
    foe = _foe(battle, unit)
    panic = _panic(by, unit, battle)
    if panic:
        return panic
    if unit.ratio() < 0.30 and "F009" in by:
        return ("cast", by["F009"])
    if unit.ratio() < 0.42 and "F027" in by:
        return ("cast", by["F027"])
    if battle._has_elem(unit, "poison") and "F012" in by and unit.ratio() < 0.8:
        return ("cast", by["F012"])
    exhaust = False
    if foe.force_arm_until is not None:
        until = foe.force_arm_until
        exhaust = battle.tick < until or (battle.tick == until and battle.phase <= 6)
    best, best_i = _best_attack(battle, unit, legal)
    ape = foe.boss and foe.boss.get("id") == "B001"
    if ape and not exhaust:
        rage = foe.boss.get("rage", 0.0)
        if rage >= 80 and "F030" not in by and foe.boss.get("charge"):
            return panic
    if exhaust and best_i is not None:
        return ("cast", best_i)
    if foe.rank == "normal":
        if unit.casts >= 1:
            return None
        if unit.ratio() > 0.90:
            return None
        if best_i is not None and best >= 18:
            return ("cast", best_i)
        return None
    if foe.rank == "elite":
        if unit.casts >= 4 and unit.ratio() > 0.55:
            return None
        if best_i is not None and best >= 18:
            return ("cast", best_i)
        return panic
    if unit.ratio() > 0.72 and foe.ratio() < 0.35:
        return None
    if best_i is not None and best >= 16:
        return ("cast", best_i)
    return panic

def press(battle, unit):
    """催怒对照。重击落地前 1.5 秒内不再占公共冷却，命中当刻改放岩甲。"""
    foe = _foe(battle, unit)
    legal = _legal(battle, unit)
    by = _index(unit, legal)
    ch = foe.boss.get("charge") if foe.boss else None
    hits = _scheduled_hits(battle, unit)
    named = [ev for ev in hits if ev.get("tag") in ("震怒重击", "震地一", "震地二", "妖火术")]
    slam_now = named or (ch and ch.get("kind") in ("slam", "slam2") and ch.get("end") == battle.tick)
    if slam_now and "F030" in by and not unit.yanjia_on(battle):
        return ("cast", by["F030"])
    if ch and ch.get("kind") in ("slam", "slam2"):
        remain = ch.get("end") - battle.tick
        if 0 < remain <= 150 and any(s and s["fid"] == "F030" and s["stock"] > 0 for s in unit.slots):
            return None
    if unit.ratio() < 0.22 and "F009" in by:
        return ("cast", by["F009"])
    if unit.ratio() < 0.35 and "F027" in by:
        return ("cast", by["F027"])
    best, best_i = _best_attack(battle, unit, legal)
    if best_i is not None:
        return ("cast", best_i)
    return None


def gap_attack(gap):
    """按固定间隔轮换当前能放的攻击符。间隔本身要满足公共冷却。"""
    def decide(battle, unit):
        if battle.tick < getattr(unit, "_gap_next", 0):
            return None
        legal = [i for i in _legal(battle, unit) if unit.slots[i]["fid"] in ATTACK_FIDS]
        if not legal:
            return None
        slot = legal[unit.casts % len(legal)]
        unit._gap_next = battle.tick + gap
        return ("cast", slot)
    return decide
