# -*- coding: utf-8 -*-
"""第二轮演武。不改 V1.0 规则，不改配置。策略和对照参数只存在于验证器。"""
import json
import random
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from ai import gap_attack, p1_save, p2_capped, p3_balanced, press, pure, smart
from battle import Battle
from model import make_enemy, make_gear, make_player, show
from tables import CULT, ENEMIES, GEAR, PRESETS, TALISMANS

OUT = Path(r"E:\NowChange\ItemChangeWorld\tools\yanwu")
BUILDS = ["均衡", "强攻", "极速", "纯符修", "玄甲", "续航"]
STRATS = {"P0": pure, "P1": p1_save, "P2": p2_capped, "P3": p3_balanced, "P4": smart}
BASIC = [("F019", 20), ("F027", 20), ("F009", 20), ("F030", 20), ("F033", 20)]
ROUTE = ["M001", "M001", "M003", "M004", "M002", "M005", "M006", "M001", "M003", "M004", "E001", "E002", "B001"]
WEAP = [k for k in GEAR if k.startswith("W")]
ARMS = [k for k in GEAR if k.startswith("D")]
ACCS = [k for k in GEAR if k.startswith("A")]


def reset_player(u):
    hp = u.hp
    u.statuses.clear()
    u.shields.clear()
    u.progress = 0
    u.public_ready = 0
    u.type_ready.clear()
    u.attack_count = 0
    u.frozen = False
    u.paused = False
    u.retreat_end = None
    u.disable_basic = False
    u.diefeng = 0
    u.ruifeng = None
    u.yujin = None
    u.cang_prog = 0
    u.cang_ready = False
    u.guiling = 0
    u.jieyong = False
    u.last_cast = None
    u.helv_expire = None
    u.qiming_expire = None
    u.gusou = False
    u.yanjia = None
    u.force_arm_until = None
    u.stage_base.clear()
    u.passives.clear()
    u.boss = None
    u.casts = 0
    u.flee_used = False
    u.revealed.clear()
    u.recompute()
    u.hp = min(max(0.0, hp), u.max_hp)
    u.min_hp = u.hp
    u.alive = u.hp > 0


def stock_total(u):
    return sum(s["stock"] for s in u.slots if s)


def stock_detail(u):
    return [(s["fid"], s["stock"]) for s in u.slots if s]


def audit(casts):
    last = None
    typed = {}
    bad = []
    for tick, _side, fid, _mult in casts:
        if last is not None and tick - last < 150:
            bad.append(["public", tick, fid])
        if fid in typed and tick - typed[fid] < 600:
            bad.append(["type", tick, fid])
        last = tick
        typed[fid] = tick
    return bad


def boss_view(b, e):
    boss = e.boss or {}
    return {
        "id": boss.get("id"),
        "hp": round(e.hp, 2),
        "ratio": round(e.ratio(), 4),
        "phase": boss.get("phase"),
        "final": bool(boss.get("final")),
        "slams": boss.get("slams", 0),
        "slam_times": [[round(t / 100.0, 2), kind, tag] for t, kind, tag in b.slam_times],
        "rage_fulls": [round(t / 100.0, 2) for t in b.rage_fulls],
        "rage_src": {k: round(v, 2) for k, v in b.rage_src.items()},
        "exhaust_life": round(b.exhaust_life, 2),
        "kill_in_exhaust": bool(b.kill_in_exhaust),
        "exhausts": boss.get("exhausts", 0),
        "interrupts": boss.get("interrupts", 0),
        "regen_starts": b.regen_starts,
        "regen_done": boss.get("regen_done", 0),
        "thorns": b.boss_notes.get("thorns", 0),
        "vit": round(float(boss.get("vitality", 0.0)), 2),
        "vit_src": {k: round(v, 2) for k, v in b.vit_src.items()},
        "spring_heal": round(b.heal_actual.get("枯木逢春", 0.0), 2),
        "regen_heal": round(b.heal_actual.get("回生术", 0.0), 2),
        "dimai": b.boss_notes.get("dimai"),
        "last_interrupt": b.boss_notes.get("last_interrupt"),
        "phase_log": [[round(t / 100.0, 2), who, ph] for t, who, ph in b.phase_log],
        "blood_casts": boss.get("blood_casts", 0),
    }


def run_battle(p, e, decider=None, scripts=None, ticks=18000, ai=True):
    b = Battle(p, e, scripts or {}, decider=decider, max_ticks=ticks)
    b.enable_enemy_ai = ai
    b.run()
    return b


def pack(b, p, e, stock0):
    casts = [c for c in b.casts if c[1] == "player"]
    loss = 0.0 if p.max_hp <= 0 else (p.max_hp - p.hp) / p.max_hp
    row = {
        "result": b.result,
        "tick": b.tick,
        "time": round(b.tick / 100.0, 2),
        "hp": round(p.hp, 2),
        "max_hp": round(p.max_hp, 2),
        "loss": round(loss, 4),
        "casts": len(casts),
        "fids": [c[2] for c in casts],
        "mults": [round(c[3], 4) for c in casts[:8]],
        "stock0": stock0,
        "stock1": stock_total(p),
        "illegal": audit(casts),
        "dur": [g["dur"] for g in p.gear],
        "trial": bool(e.trial),
        "out": {k: round(v, 2) for k, v in b.out_life.items()},
        "taken": round(b.in_life, 2),
        "heal": {k: round(v, 2) for k, v in b.heal_actual.items() if v > 1e-9},
    }
    if e.boss:
        row["boss"] = boss_view(b, e)
    return row


def fight_preset(build, eid, strat, slots=None, stocks=None, ticks=18000, ai=True):
    if slots is None:
        p = make_player(build)
    else:
        p = make_player(build, slots=slots)
    if stocks is not None:
        for slot, num in zip(p.slots, stocks):
            if slot:
                slot["stock"] = num
    e = make_enemy(eid)
    stock0 = stock_total(p)
    b = run_battle(p, e, STRATS[strat], ticks=ticks, ai=ai)
    row = pack(b, p, e, stock0)
    row.update({"build": build, "eid": eid, "enemy": e.name, "rank": e.rank, "strat": strat, "ai": ai})
    return row


def deal(fids, total):
    base, rem = divmod(total, len(fids))
    return [base + (1 if i < rem else 0) for i in range(len(fids))]


def route_plan(key):
    if key == "A":
        return ROUTE[:10]
    if key == "B":
        return ROUTE[:5] + ["E001"]
    if key == "C":
        return ROUTE[:10] + ["E001", "E002"]
    return ROUTE[:10] + ["E001", "E002", "B001"]


def run_route(build, total, key, strat):
    spec = PRESETS[build]
    stocks = deal(spec["slots"], total)
    p = make_player(build, stocks=stocks)
    start_hp = p.hp
    start_stock = stock_total(p)
    fights = []
    death_at = None
    for n, eid in enumerate(route_plan(key), 1):
        e = make_enemy(eid)
        before = p.hp
        b = run_battle(p, e, STRATS[strat], ticks=18000, ai=True)
        if b.result != "timeout":
            b.finish_dura()
        reset_player(p)
        item = {
            "n": n,
            "eid": eid,
            "name": e.name,
            "result": b.result,
            "time": round(b.tick / 100.0, 2),
            "casts": len([c for c in b.casts if c[1] == "player"]),
            "hp": round(p.hp, 2),
            "net": round(p.hp - before, 2),
            "stock": stock_total(p),
        }
        fights.append(item)
        if b.result != "win":
            death_at = n
            break
    return {
        "build": build,
        "stock": total,
        "route": key,
        "strat": strat,
        "slots": list(zip(spec["slots"], stocks)),
        "start_hp": round(start_hp, 2),
        "end_hp": round(p.hp, 2),
        "end_stock": stock_total(p),
        "used": start_stock - stock_total(p),
        "dur": [g["dur"] for g in p.gear],
        "clear": death_at is None,
        "death_at": death_at,
        "fights": len(fights),
        "casts": sum(x["casts"] for x in fights),
        "detail": fights,
    }


def gear_player(parts, slots):
    p = make_player(slots=slots)
    p.gear = [make_gear(gid, trait) for gid, trait in parts]
    p.traits = {trait for _gid, trait in parts}
    p.recompute()
    p.hp = p.max_hp
    p.min_hp = p.hp
    return p


def stage_parts(code, rng):
    if code == "A":
        return []
    if code == "B":
        return [("W001", "饮血")]
    if code == "C":
        return [("W001", "饮血"), ("D001", "护体")]
    if code == "D":
        out = []
        for ids in (WEAP, ARMS, ACCS):
            gid = rng.choice(ids)
            out.append((gid, rng.choice(GEAR[gid]["traits"])))
        return out
    return None


def fight_parts(parts, eid, strat, slots=BASIC):
    p = gear_player(parts, slots)
    e = make_enemy(eid)
    b = run_battle(p, e, STRATS[strat], ticks=18000, ai=True)
    row = pack(b, p, e, stock_total(p))
    row.update({
        "eid": eid,
        "enemy": e.name,
        "strat": strat,
        "panel": [round(p.panel[k], 2) for k in ("hp", "atk", "arm", "spd", "spi")],
        "traits": sorted(p.traits),
        "gear": [g["id"] + ":" + g["trait"] for g in p.gear],
    })
    return row


def decode(index):
    ai = index % 32
    di = (index // 32) % 32
    wi = index // 1024

    def piece(ids, code):
        gid = ids[code // 4]
        return gid, GEAR[gid]["traits"][code % 4]

    return piece(WEAP, wi), piece(ARMS, di), piece(ACCS, ai)


def make_loadout(index):
    return gear_player(decode(index), [None] * 5)


def _v12_chunk(payload):
    eid, wounded, indices = payload
    out = []
    cap = 12000 if eid.startswith("M") else 18000
    for index in indices:
        p = make_loadout(index)
        start = p.max_hp * (0.5 if wounded else 1.0)
        p.hp = start
        p.min_hp = start
        e = make_enemy(eid)
        b = run_battle(p, e, None, ticks=cap, ai=True)
        out.append((index, b.result, b.tick, round(p.hp - start, 2), round(p.hp, 2), round(p.max_hp, 2)))
    return out


def pool_map(payloads, workers=10):
    rows = []
    with ProcessPoolExecutor(max_workers=workers) as pool:
        futs = [pool.submit(_v12_chunk, item) for item in payloads]
        done = 0
        for fut in as_completed(futs):
            rows.extend(fut.result())
            done += 1
            print("v12 chunk", done, "/", len(futs), flush=True)
    return rows


def chunked(indices, size, eid, wounded):
    return [(eid, wounded, indices[i:i + size]) for i in range(0, len(indices), size)]


def summarize_enum(rows, wounded):
    wins = [r for r in rows if r[1] == "win"]
    deaths = sum(1 for r in rows if r[1] == "death")
    other = sum(1 for r in rows if r[1] not in ("win", "death"))
    ticks = sorted(r[2] for r in wins)
    nets = sorted(r[3] for r in wins)

    def pct(xs, q):
        if not xs:
            return None
        i = min(len(xs) - 1, int(round((len(xs) - 1) * q)))
        return xs[i]

    def show_row(r):
        parts = decode(r[0])
        return {
            "index": r[0],
            "result": r[1],
            "time": round(r[2] / 100.0, 2),
            "net": r[3],
            "hp": r[4],
            "max_hp": r[5],
            "gear": ["%s:%s" % (gid, trait) for gid, trait in parts],
        }

    fastest = sorted(wins, key=lambda r: (r[2], -r[3]))[:8]
    healers = sorted(wins, key=lambda r: -r[3])[:8]
    slow = sorted(wins, key=lambda r: -r[2])[:5]
    return {
        "n": len(rows),
        "wins": len(wins),
        "deaths": deaths,
        "other": other,
        "positive_net": sum(1 for r in wins if r[3] > 0.05),
        "zero_loss": sum(1 for r in wins if r[3] >= -0.05),
        "time_p": [None if pct(ticks, q) is None else round(pct(ticks, q) / 100.0, 2) for q in (0.1, 0.5, 0.9)],
        "net_p": [pct(nets, q) for q in (0.1, 0.5, 0.9)],
        "fastest": [show_row(r) for r in fastest],
        "healers": [show_row(r) for r in healers],
        "slowest": [show_row(r) for r in slow],
        "wounded": wounded,
    }


def make_cult(eid, rng):
    spec = CULT[eid]
    gear = []
    for prob, pool in zip(spec["gear_p"], ("weapon", "armor", "acc")):
        if rng.random() < prob and spec["pools"][pool]:
            gid = rng.choice(spec["pools"][pool])
            gear.append(make_gear(gid, rng.choice(GEAR[gid]["traits"]), rng.randint(*spec["dur"])))
    slots_map = {}
    for cands, lo, hi, prob, _core in spec["slots"]:
        if rng.random() <= prob:
            fid = rng.choice(cands)
            slots_map[fid] = slots_map.get(fid, 0) + rng.randint(lo, hi)
    e = make_enemy(eid, gear=gear)
    e.slots = [None] * 5
    for i, (fid, num) in enumerate(list(slots_map.items())[:5]):
        e.slots[i] = {"fid": fid, "stock": num}
    e.has_flee = rng.random() < spec.get("flee", 0)
    return e


def one_spell(fid, arm, raw=None, pen=None):
    spec = TALISMANS[fid]
    saved = {k: spec[k] for k in spec}
    try:
        if raw is not None:
            spec["ops"] = [("dmg", raw)]
        if pen is not None:
            spec["pen"] = pen
        elif "pen" in spec and pen is None and raw is not None:
            pass
        p = make_player(slots=[(fid, 1)])
        p.disable_basic = True
        e = make_enemy("M001")
        e.disable_basic = True
        e.naked.update({"hp": 100000, "arm": arm, "atk": 0, "spd": 0})
        e.hp = 100000
        e.max_hp = 100000
        b = run_battle(p, e, scripts={0: [("player", ("cast", 0))]}, ticks=20, ai=False)
        return round(sum(h[3] for h in b.hit_log), 4)
    finally:
        spec.clear()
        spec.update(saved)


def threshold(raw, pen):
    left = raw - 38.0 * (1.0 - pen)
    right = 1900.0 - 50.0 * raw
    return None if abs(left) < 1e-9 else round(right / left, 2)


def burn_case(hp):
    p = make_player(slots=[("F021", 1)])
    p.disable_basic = True
    e = make_enemy("M001")
    e.disable_basic = True
    e.naked.update({"hp": hp, "arm": 0, "atk": 0, "spd": 0})
    e.hp = float(hp)
    e.max_hp = float(hp)
    b = run_battle(p, e, scripts={0: [("player", ("cast", 0))], 100: [("player", ("retreat",))]}, ticks=500, ai=False)
    burns = [[h[0], round(h[3], 2)] for h in b.hit_log if h[1] == "引火符"]
    return {"hp": hp, "result": b.result, "tick": b.tick, "move": b.return_move, "burns": burns, "player": p.alive, "enemy": e.alive}


def retreat_after_first(battle, unit):
    if unit.attack_count >= 1 and unit.retreat_end is None:
        return ("retreat",)
    return None


def retreat_loop(parts, eid, start_ratio, times=30):
    p = gear_player(parts, [None] * 5)
    p.hp = p.max_hp * start_ratio
    rows = []
    for i in range(times):
        if p.hp <= 0:
            break
        e = make_enemy(eid)
        before = p.hp
        shield_note = None
        b = run_battle(p, e, decider=retreat_after_first, ticks=800, ai=False)
        if b.result != "timeout":
            b.finish_dura()
        # 开战盾在战后已过期，这里留的是终局盾，用来对一下推演。
        shield_note = round(p.shield_sum(), 2)
        reset_player(p)
        rows.append({
            "i": i + 1,
            "result": b.result,
            "tick": b.tick,
            "before": round(before, 2),
            "after": round(p.hp, 2),
            "net": round(p.hp - before, 2),
            "shield_end": shield_note,
            "dur": [g["dur"] for g in p.gear],
            "casts": p.casts,
        })
        if b.result not in ("flee", "win"):
            break
    nets = [r["net"] for r in rows]
    return {
        "gear": ["%s:%s" % pair for pair in parts],
        "eid": eid,
        "enemy": ENEMIES[eid]["name"],
        "start_ratio": start_ratio,
        "panel": [round(gear_player(parts, [None] * 5).panel[k], 2) for k in ("hp", "atk", "arm", "spd", "spi")],
        "fights": len(rows),
        "nets": nets,
        "end_hp": rows[-1]["after"] if rows else None,
        "end_dur": rows[-1]["dur"] if rows else None,
        "results": dict(Counter(r["result"] for r in rows)),
        "sample": rows[:3] + rows[-2:],
    }


def scripted_rotation(label, slots, times, gap):
    p = make_player("均衡", slots=slots)
    p.naked.update({"hp": 5000, "arm": 40, "atk": 8})
    p.recompute()
    p.hp = p.max_hp
    p.disable_basic = False
    e = make_enemy("B001")
    scripts = {}
    for n, t in enumerate(times):
        scripts.setdefault(t, []).append(("player", ("cast", n % len(slots))))
    b = run_battle(p, e, scripts=scripts, ticks=4500, ai=False)
    casts = [c for c in b.casts if c[1] == "player"]
    return {
        "label": label,
        "gap": gap,
        "attempts": len(times),
        "casts": len(casts),
        "ticks": [c[0] for c in casts],
        "fids": [c[2] for c in casts],
        "illegal": audit(casts),
        "boss": boss_view(b, e),
        "result": b.result,
        "player_hp": round(p.hp, 2),
        "note": "夹具：玩家生命 5000、护甲 40，只观察 45 秒内怒意，不作为难度结论",
    }


def live_rotation(label, slots, decider, ticks=18000):
    p = gear_player([("W001", "饮血"), ("D001", "护体"), ("A004", "启明")], slots)
    e = make_enemy("B001")
    stock0 = stock_total(p)
    b = run_battle(p, e, decider, ticks=ticks, ai=False)
    row = pack(b, p, e, stock0)
    row.update({"label": label, "note": "均衡三件，兽类脚本开启，修士施符关闭。库存每格 8。"})
    return row


def panel_check():
    bad = []
    for name, spec in PRESETS.items():
        p = make_player(name)
        got = tuple(round(p.panel[k], 2) for k in ("hp", "atk", "arm", "spd", "spi"))
        if got != tuple(spec["panel"]):
            bad.append([name, got, spec["panel"]])
    return bad


def xuanfu_case(hp, spi, strat, ai):
    e = make_enemy("B003")
    e.naked["hp"] += hp - e.panel["hp"]
    e.naked["spi"] += spi - e.panel["spi"]
    e.recompute()
    e.hp = e.max_hp
    e.min_hp = e.hp
    p = make_player("均衡")
    stock0 = stock_total(p)
    b = run_battle(p, e, STRATS[strat], ticks=18000, ai=ai)
    row = pack(b, p, e, stock0)
    row.update({
        "target_hp": hp,
        "target_spi": spi,
        "actual": [round(e.panel[k], 2) for k in ("hp", "atk", "arm", "spd", "spi")],
        "strat": strat,
        "ai": ai,
        "enemy_casts": len([c for c in b.casts if c[1] == "enemy"]),
    })
    return row


def rat_chain(parts, start_ratio, n=8):
    p = gear_player(parts, [None] * 5)
    p.hp = p.max_hp * start_ratio
    rows = []
    for i in range(n):
        before = p.hp
        e = make_enemy("M002")
        b = run_battle(p, e, None, ticks=8000, ai=False)
        if b.result != "timeout":
            b.finish_dura()
        reset_player(p)
        rows.append({"i": i + 1, "result": b.result, "time": round(b.tick / 100.0, 2), "net": round(p.hp - before, 2), "hp": round(p.hp, 2)})
        if b.result != "win":
            break
    return {"gear": ["%s:%s" % x for x in parts], "rows": rows, "end": round(p.hp, 2), "max": round(p.max_hp, 2)}


def trait_pair(parts, eid, off_trait, on_trait, slot_index):
    rows = {}
    for trait in (off_trait, on_trait):
        use = list(parts)
        gid, _old = use[slot_index]
        use[slot_index] = (gid, trait)
        rows[trait] = fight_parts(use, eid, "P0", slots=[None] * 5)
    return rows


def main():
    t0 = time.perf_counter()
    data = {"meta": {
        "engine": "yanwu",
        "ai_on": "修士和玄符会施符。兽类脚本不论这个开关都运行。",
        "matrix_stock": "单场矩阵每格 20，合计 100，用来看战斗形状，不代表背包耗尽。",
        "route_loot": "路线中途没有战利品和补给。体力消耗不在本验证器里。",
        "route_seq": ROUTE,
        "jin_note": "金刃 A/B/C 只在验证器里临时改伤害和穿透，没有写回文档或配置。",
    }}
    print("panels", panel_check(), flush=True)
    data["panels"] = panel_check()

    plain = ["F031", "F007", "F013", "F001", "F025", "F019"]
    data["plain"] = [{"fid": fid, "name": TALISMANS[fid]["name"], "arm0": one_spell(fid, 0), "arm30": one_spell(fid, 30)} for fid in plain]
    schemes = [("当前", 30, 0.5), ("A", 32, 0.5), ("B", 33, 0.5), ("C", 30, 0.6)]
    jin = []
    for name, raw, pen in schemes:
        jin.append({
            "name": name,
            "raw": raw,
            "pen": pen,
            "threshold": threshold(raw, pen),
            "arm": {str(arm): {"jin": one_spell("F003", arm, raw, pen), "fire": one_spell("F019", arm)} for arm in (0, 23, 30, 35, 40)},
        })
    data["jin"] = jin
    print("jin", [(x["name"], x["threshold"]) for x in jin], flush=True)

    data["v05"] = {"lethal": burn_case(42), "live": burn_case(80), "early": burn_case(30)}
    print("v05", data["v05"], flush=True)

    slots4 = [("F019", 20), ("F025", 20), ("F001", 20), ("F013", 20)]
    data["v04"] = [
        scripted_rotation("非法同种每1.5秒", [("F019", 40)], list(range(0, 4500, 150)), 1.5),
        scripted_rotation("合法低频每8秒", [("F019", 20)], list(range(0, 4500, 800)), 8),
        scripted_rotation("合法中频每3秒交替", [("F019", 20), ("F025", 20)], list(range(0, 4500, 300)), 3),
        scripted_rotation("合法高频四符每1.5秒", slots4, list(range(0, 4500, 150)), 1.5),
    ]
    live_slots = [("F019", 8), ("F025", 8), ("F001", 8), ("F013", 8), ("F030", 8)]
    data["rage_live"] = [
        live_rotation("纯普攻", [None] * 5, pure),
        live_rotation("低频", live_slots, gap_attack(800)),
        live_rotation("中频", live_slots, gap_attack(300)),
        live_rotation("高频", live_slots, gap_attack(150)),
        live_rotation("催怒岩甲", live_slots, press),
    ]
    print("v04 casts", [(x["label"], x["attempts"], x["casts"], x["boss"]["slams"]) for x in data["v04"]], flush=True)
    print("rage live", [(x["label"], x["result"], x["time"], x["casts"], x.get("boss", {}).get("slams"), x.get("boss", {}).get("exhaust_life")) for x in data["rage_live"]], flush=True)

    matrix = []
    for build in BUILDS:
        for eid in ENEMIES:
            for strat in STRATS:
                matrix.append(fight_preset(build, eid, strat))
        print("matrix", build, flush=True)
    data["matrix"] = matrix
    data["matrix_ai_off_xuanfu"] = fight_preset("均衡", "B003", "P0", ai=False)
    data["matrix_ai_off_xuanfu"]["note"] = "夹具：关闭玄符施符。不能当作难度。"

    stages = []
    rng = random.Random(20261216)
    enemies_s = ["M002", "M001", "M003", "E001", "E002", "B001", "B002"]
    for code in ("A", "B", "C"):
        parts = stage_parts(code, rng)
        for eid in enemies_s:
            for strat in ("P0", "P4"):
                row = fight_parts(parts, eid, strat)
                row["stage"] = code
                stages.append(row)
    for n in range(12):
        parts = stage_parts("D", rng)
        for eid in ("M001", "M003", "E001"):
            row = fight_parts(parts, eid, "P0")
            row["stage"] = "D"
            row["seed"] = n
            stages.append(row)
    data["stages"] = stages
    print("stages", len(stages), flush=True)

    routes = []
    for build in BUILDS:
        for total in (15, 30, 50):
            for key in ("A", "B", "C", "D"):
                for strat in ("P0", "P1", "P2", "P4"):
                    routes.append(run_route(build, total, key, strat))
        print("route", build, flush=True)
    data["routes"] = routes

    drink = [("W001", "饮血"), ("D001", "护体"), ("A001", "节用")]
    sustain = [("W001", "饮血"), ("D005", "养元"), ("A007", "节用")]
    data["v06"] = [
        retreat_loop(drink, eid, ratio, 24)
        for eid in ("M001", "M002", "M003")
        for ratio in (1.0, 0.4)
    ]
    data["v07"] = [
        rat_chain(sustain, 1.0, 8),
        rat_chain(sustain, 0.5, 8),
        rat_chain(drink, 0.4, 8),
    ]
    speed = [("W005", "饮血"), ("D003", "养元"), ("A002", "合律")]
    data["v08"] = {
        "wolf": rat_chain(speed, 1.0, 8) if False else None,
        "chains": [rat_chain(speed, ratio, 8) for ratio in (1.0, 0.5)],
        "wolf_chain": [],
    }
    # 复用 rat_chain 的结构打狼，单独写几场。
    wolf_rows = []
    p = gear_player(speed, [None] * 5)
    for ratio, label in ((1.0, "full"), (0.5, "half")):
        p.hp = p.max_hp * ratio
        rows = []
        for i in range(8):
            before = p.hp
            b = run_battle(p, make_enemy("M001"), None, ticks=8000, ai=False)
            if b.result != "timeout":
                b.finish_dura()
            reset_player(p)
            rows.append({"i": i + 1, "result": b.result, "time": round(b.tick / 100.0, 2), "net": round(p.hp - before, 2), "hp": round(p.hp, 2)})
            if b.result != "win":
                break
        wolf_rows.append({"start": label, "rows": rows, "end": round(p.hp, 2), "max": round(p.max_hp, 2)})
        p.hp = p.max_hp
        reset_player(p)
    data["v08"] = {"gear": ["%s:%s" % x for x in speed], "panel": [round(gear_player(speed, [None]*5).panel[k], 2) for k in ("hp","atk","arm","spd","spi")], "rats": data["v08"]["chains"], "wolves": wolf_rows}

    base_armor = [("W003", "叠锋"), ("D002", "守势化锋"), ("A003", "调息")]
    data["v09"] = {
        "vs": {eid: trait_pair(base_armor, eid, "固守", "守势化锋", 1) for eid in ("M001", "M003", "E002")}
    }
    reflect = [("W002", "饮血"), ("D006", "反震"), ("A005", "换脉")]
    data["v10"] = {
        "vs": {eid: trait_pair(reflect, eid, "养元", "反震", 1) for eid in ("M001", "M004", "E001")}
    }
    opener = []
    for qiming, cast_ju in ((True, True), (True, False), (False, True), (False, False)):
        trait = "启明" if qiming else "药引"
        p = gear_player([("W007", "余烬"), ("D008", "回甲"), ("A004", trait)], [("F034", 1), ("F019", 1), None, None, None])
        scripts = {0: [("player", ("cast", 0))]} if cast_ju else {}
        if cast_ju:
            scripts[150] = [("player", ("cast", 1))]
        else:
            scripts[0] = [("player", ("cast", 1))]
        e = make_enemy("M001")
        e.disable_basic = True
        e.naked.update({"hp": 100000, "arm": 0, "atk": 0})
        e.hp = 100000
        p.disable_basic = True
        b = run_battle(p, e, scripts=scripts, ticks=200, ai=False)
        opener.append({
            "qiming": qiming,
            "juling_first": cast_ju,
            "panel_spi": round(p.panel["spi"], 2),
            "casts": [[c[0], c[2], round(c[3], 4)] for c in b.casts if c[1] == "player"],
            "hits": [[h[0], h[1], round(h[3], 2)] for h in b.hit_log],
        })
    data["v11"] = opener
    print("exploits done", flush=True)

    cult_rows = []
    rng = random.Random(20261216)
    for eid in [k for k in CULT if k != "B003"]:
        bucket = []
        for _n in range(60):
            for strat in ("P0", "P4"):
                e = make_cult(eid, rng)
                p = make_player("均衡")
                b = run_battle(p, e, STRATS[strat], ticks=12000, ai=True)
                loss = 0 if p.max_hp <= 0 else (p.max_hp - p.hp) / p.max_hp
                bucket.append({
                    "strat": strat,
                    "result": b.result,
                    "time": round(b.tick / 100.0, 2),
                    "loss": round(loss, 4),
                    "casts": len([c for c in b.casts if c[1] == "player"]),
                    "enemy_casts": len([c for c in b.casts if c[1] == "enemy"]),
                    "fled": b.result in ("repel", "flee"),
                })
        cult_rows.append({"eid": eid, "name": ENEMIES[eid]["name"], "trial": bool(ENEMIES[eid].get("trial")), "rows": bucket})
        print("cult", eid, flush=True)
    data["cult"] = cult_rows

    data["xuanfu"] = []
    for hp in (540, 740, 940):
        for spi in (16, 24, 32, 40):
            for strat in ("P0", "P4"):
                data["xuanfu"].append(xuanfu_case(hp, spi, strat, True))
    data["xuanfu_ai_off"] = xuanfu_case(740, 32, "P0", False)
    data["xuanfu_ai_off"]["note"] = "夹具：关闭施符。"
    print("xuanfu", [(r["target_hp"], r["target_spi"], r["strat"], r["result"], r["time"]) for r in data["xuanfu"] if r["target_spi"] in (16, 32)], flush=True)

    # 树妖机制：六套的 P0 与 P4 已在矩阵里。这里再留一份只看机制的摘要由报告读取矩阵。
    fox = []
    for name, times in (("开场", [0]), ("冷却好就放", [0, 600, 1200]), ("对准命中", [590, 1390, 2190])):
        p = make_player("均衡")
        p.slots[2] = {"fid": "F030", "stock": 5}
        scripts = {t: [("player", ("cast", 2))] for t in times}
        e = make_enemy("E003")
        b = run_battle(p, e, scripts=scripts, ticks=2500, ai=False)
        fox.append({"name": name, "result": b.result, "time": round(b.tick / 100.0, 2), "hp": round(p.hp, 2), "fires": [round(h[3], 2) for h in b.hit_log if h[1] == "妖火术"]})
    data["fox"] = fox

    print("enum start", flush=True)
    all_idx = list(range(32768))
    wolf = pool_map(chunked(all_idx, 512, "M001", False))
    rats = pool_map(chunked(all_idx, 512, "M002", True))
    data["v12"] = {"wolf_full": summarize_enum(wolf, False), "rat_half": summarize_enum(rats, True)}
    rng = random.Random(20261216)
    sample = rng.sample(all_idx, 400)
    sampled = {}
    for eid in ("M003", "E001", "E002", "B001", "B002"):
        rows = pool_map(chunked(sample, 100, eid, False))
        sampled[eid] = summarize_enum(rows, False)
        print("sample", eid, sampled[eid]["wins"], sampled[eid]["deaths"], flush=True)
    data["v12"]["sample400"] = sampled

    # 阶段 F：狼战最快的三套，再用基础符组打代表敌人。
    stage_f = []
    for item in data["v12"]["wolf_full"]["fastest"][:3]:
        parts = decode(item["index"])
        for eid in ("M001", "M003", "E001", "B001"):
            for strat in ("P0", "P4"):
                row = fight_parts(parts, eid, strat)
                row["stage"] = "F"
                row["from"] = "wolf_fastest"
                stage_f.append(row)
    data["stage_f"] = stage_f

    data["seconds"] = round(time.perf_counter() - t0, 1)
    path = OUT / "round2_result.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print("wrote", path, "seconds", data["seconds"], flush=True)


if __name__ == "__main__":
    main()
