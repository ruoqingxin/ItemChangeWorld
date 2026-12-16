# -*- coding: utf-8 -*-
"""第三轮演武。不改 V1.0，不改配置。修复方案只存在于验证器。"""
import json
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from ai import all_out, pure, smart
from battle import Battle
from model import make_enemy, make_gear, make_player
from round2 import (
    BUILDS,
    decode,
    gear_player,
    make_loadout,
    one_spell,
    reset_player,
    run_route,
    threshold,
)
from tables import ENEMIES, PRESETS, TALISMANS
import round2

OUT = Path(r"E:\NowChange\ItemChangeWorld\tools\yanwu")
DRINK = [("W001", "饮血"), ("D001", "护体"), ("A001", "节用")]
YANG = [("W001", "饮血"), ("D005", "养元"), ("A007", "节用")]
KEYS = ("hp", "atk", "arm", "spd", "spi")


def run_battle(p, e, decider=None, scripts=None, ticks=18000, ai=True, huti=True, retreat_rule=None, tree_needs=None):
    b = Battle(
        p, e, scripts or {}, decider=decider, max_ticks=ticks,
        huti_enabled=huti, retreat_rule=retreat_rule, tree_needs=tree_needs,
    )
    b.enable_enemy_ai = ai
    b.run()
    return b


def retreat_after_first(battle, unit):
    if unit.attack_count >= 1 and unit.retreat_end is None:
        return ("retreat",)
    return None


def panel_of(parts, dur=100):
    p = gear_player(parts, [None] * 5)
    if dur != 100:
        for g in p.gear:
            g["dur"] = dur
        p.recompute()
    return [round(p.panel[k], 2) for k in KEYS]


def retreat_series(parts, eid, ratio, times=8, rule=None, huti_mode="always", dur=100, swap=None):
    """huti_mode=once 时，本节点第一次开战之后不再给护体。swap 在第一场结束后换装。"""
    p = gear_player(parts, [None] * 5)
    for g in p.gear:
        g["dur"] = dur
    p.recompute()
    p.hp = p.max_hp * ratio
    p.min_hp = p.hp
    used = False
    rows = []
    for i in range(times):
        huti = not (huti_mode == "once" and used)
        e = make_enemy(eid)
        before = p.hp
        b = run_battle(p, e, retreat_after_first, ticks=900, ai=False, huti=huti, retreat_rule=rule)
        if b.result != "timeout":
            b.finish_dura()
        shield = round(b.open_player_shield, 2)
        hits = [[h[0], h[1], round(h[2], 2), round(h[3], 2)] for h in b.hit_log]
        reset_player(p)
        if huti and "护体" in p.traits:
            used = True
        rows.append({
            "i": i + 1,
            "result": b.result,
            "tick": b.tick,
            "before": round(before, 2),
            "after": round(p.hp, 2),
            "net": round(p.hp - before, 2),
            "open_shield": shield,
            "drink": round(b.drink_gain, 2),
            "dur": [g["dur"] for g in p.gear],
            "hits": hits,
        })
        if swap and i == 0:
            p.gear = [make_gear(gid, trait, g["dur"]) for (gid, trait), g in zip(swap, p.gear)]
            p.traits = {trait for _gid, trait in swap}
            p.recompute()
            if p.hp > p.max_hp:
                p.hp = p.max_hp
        if b.result not in ("flee", "win"):
            break
    nets = [r["net"] for r in rows]
    return {
        "gear": ["%s:%s" % pair for pair in parts],
        "eid": eid,
        "enemy": ENEMIES[eid]["name"],
        "rule": rule or "V1.0",
        "huti_mode": huti_mode,
        "dur": dur,
        "ratio": ratio,
        "panel": panel_of(parts, dur),
        "fights": len(rows),
        "nets": nets,
        "results": dict(Counter(r["result"] for r in rows)),
        "rows": rows,
    }


def heal_then_retreat(rule):
    p = make_player("均衡", slots=[("F009", 1)])
    p.disable_basic = True
    p.hp = p.max_hp * 0.5
    e = make_enemy("M001")
    e.disable_basic = True
    e.naked["atk"] = 0
    e.recompute()
    b = run_battle(
        p, e,
        scripts={0: [("player", ("cast", 0))], 10: [("player", ("retreat",))]},
        ticks=400, ai=False, retreat_rule=rule,
    )
    return {
        "rule": rule or "V1.0",
        "result": b.result,
        "open": round(b.player_open_hp, 2),
        "end": round(p.hp, 2),
        "net": round(p.hp - b.player_open_hp, 2),
        "heal": round(b.heal_actual.get("F009", 0.0), 2),
    }


def kill_check(rule):
    p = gear_player(YANG, [None] * 5)
    p.hp = p.max_hp * 0.5
    before = p.hp
    e = make_enemy("M002")
    b = run_battle(p, e, None, ticks=8000, ai=False, retreat_rule=rule)
    return {
        "rule": rule or "V1.0",
        "result": b.result,
        "time": round(b.tick / 100.0, 2),
        "net": round(p.hp - before, 2),
        "yang": round(b.heal_actual.get("养元", 0.0), 2),
        "drink": round(b.drink_gain, 2),
    }


def boss_brief(b, e):
    boss = e.boss or {}
    return {
        "result": b.result,
        "time": round(b.tick / 100.0, 2),
        "hp": round(b.player.hp, 2),
        "loss": round((b.player.max_hp - b.player.hp) / b.player.max_hp, 4),
        "casts": len([c for c in b.casts if c[1] == "player"]),
        "enemy_hp": round(e.hp, 2),
        "regen_starts": b.regen_starts,
        "regen_done": boss.get("regen_done", 0),
        "interrupts": boss.get("interrupts", 0),
        "last_interrupt": b.boss_notes.get("last_interrupt"),
        "spring_heal": round(b.heal_actual.get("枯木逢春", 0.0), 2),
        "regen_heal": round(b.heal_actual.get("回生术", 0.0), 2),
        "phase": [[round(t / 100.0, 2), who, ph] for t, who, ph in b.phase_log],
    }


def hold_burst(battle, unit):
    """窗口外不放攻击符，回生或枯木开始后才倾泻。"""
    foe = battle.enemy
    charge = foe.boss.get("charge") if foe.boss else None
    if charge and charge.get("kind") in ("regen", "spring"):
        return all_out(battle, unit)
    from ai import _index, _legal
    by = _index(unit, _legal(battle, unit))
    if unit.ratio() < 0.30 and "F009" in by:
        return ("cast", by["F009"])
    if unit.ratio() < 0.40 and "F027" in by:
        return ("cast", by["F027"])
    return None


def tree_case(build, label, decider, needs):
    p = make_player(build)
    e = make_enemy("B002")
    b = run_battle(p, e, decider, ticks=18000, ai=False, tree_needs=needs)
    row = boss_brief(b, e)
    row.update({"build": build, "style": label, "need": list(needs)})
    return row


def rage_case(label, decider, slots):
    p = gear_player([("W001", "饮血"), ("D001", "护体"), ("A004", "启明")], slots)
    e = make_enemy("B001")
    b = run_battle(p, e, decider, ticks=18000, ai=False)
    return {
        "label": label,
        "result": b.result,
        "time": round(b.tick / 100.0, 2),
        "hp": round(p.hp, 2),
        "first_time": None if b.rage_first_tick is None else round(b.rage_first_tick / 100.0, 2),
        "first_src": {k: round(v, 2) for k, v in (b.rage_first or {}).items()},
        "fulls": [round(t / 100.0, 2) for t in b.rage_fulls],
        "total_src": {k: round(v, 2) for k, v in b.rage_src.items()},
        "slams": (e.boss or {}).get("slams", 0),
    }


def spell_fight(fid, raw, eid):
    spec = TALISMANS["F003"]
    saved = {k: spec[k] for k in spec}
    saved["ops"] = list(spec["ops"])
    try:
        if fid == "F003":
            spec["ops"] = [("dmg", raw)]
            spec["pen"] = 0.5
        p = make_player("均衡", slots=[(fid, 20)])
        e = make_enemy(eid)
        b = run_battle(p, e, all_out, ticks=18000, ai=False)
        named = [h for h in b.hit_log if h[1] == TALISMANS[fid]["name"]]
        first = None if not named else round(named[0][3], 2)
        return {
            "fid": fid,
            "name": TALISMANS[fid]["name"],
            "raw": raw,
            "eid": eid,
            "enemy": e.name,
            "arm": e.naked["arm"],
            "result": b.result,
            "time": round(b.tick / 100.0, 2),
            "casts": len([c for c in b.casts if c[1] == "player"]),
            "first_life": first,
            "enemy_hp": round(e.hp, 2),
            "loss": round((p.max_hp - p.hp) / p.max_hp, 4),
        }
    finally:
        spec.clear()
        spec.update(saved)


def xuanfu_case(label, parts, decider_name, decider):
    e = make_enemy("B003")
    e.gear = [make_gear(gid, trait) for gid, trait in parts]
    e.traits = {trait for _gid, trait in parts}
    e.recompute()
    e.hp = e.max_hp
    e.min_hp = e.hp
    p = make_player("均衡")
    b = run_battle(p, e, decider, ticks=18000, ai=True)
    return {
        "label": label,
        "gear": ["%s:%s" % pair for pair in parts],
        "panel": [round(e.panel[k], 2) for k in KEYS],
        "strat": decider_name,
        "result": b.result,
        "time": round(b.tick / 100.0, 2),
        "loss": round((p.max_hp - p.hp) / p.max_hp, 4),
        "enemy_hp": round(e.hp, 2),
        "phase": (e.boss or {}).get("phase"),
        "casts": len([c for c in b.casts if c[1] == "player"]),
        "enemy_casts": len([c for c in b.casts if c[1] == "enemy"]),
        "note": "试验配置。没有写回文档或配置。",
    }


def before_boss(row):
    prev_hp, prev_stock = row["start_hp"], row["stock"]
    # 库存字段是总库存，不是开战库存。开战库存要沿 detail 往前追。
    prev_stock = None
    for f in row["detail"]:
        if f["eid"] == "B001":
            return {
                "reached": True,
                "enter_hp": prev_hp,
                "enter_stock": prev_stock,
                "boss_result": f["result"],
                "boss_time": f["time"],
                "end_hp": f["hp"],
                "end_stock": f["stock"],
            }
        prev_hp = f["hp"]
        prev_stock = f["stock"]
    last = row["detail"][-1] if row["detail"] else None
    return {
        "reached": False,
        "enter_hp": None,
        "enter_stock": None,
        "boss_result": None,
        "last": None if not last else last["eid"],
        "death_at": row["death_at"],
    }


def route_audit(routes, label):
    out = {"label": label, "n": len(routes)}
    by_route = {}
    for key in ("A", "B", "C", "D"):
        rows = [r for r in routes if r["route"] == key]
        reached = []
        last = Counter()
        for r in rows:
            info = before_boss(r) if key == "D" else None
            if key == "D":
                if info["reached"]:
                    reached.append(info)
                else:
                    last[info["last"]] += 1
            else:
                if not r["clear"] and r["detail"]:
                    last[r["detail"][-1]["eid"]] += 1
        item = {
            "n": len(rows),
            "clear": sum(1 for r in rows if r["clear"]),
            "fail": sum(1 for r in rows if not r["clear"]),
        }
        if key == "D":
            item["reached_boss"] = len(reached)
            item["died_on_boss"] = sum(1 for x in reached if x["boss_result"] != "win")
            item["died_before"] = dict(last)
            item["enter"] = reached
        else:
            item["fail_at"] = dict(last)
        by_route[key] = item
    out["routes"] = by_route
    return out


def slim_route(row, strat):
    info = before_boss(row)
    last = row["detail"][-1] if row["detail"] else None
    return {
        "build": row["build"],
        "stock": row["stock"],
        "route": row["route"],
        "strat": strat,
        "clear": row["clear"],
        "death_at": row["death_at"],
        "last": None if not last else last["eid"],
        "end_hp": row["end_hp"],
        "end_stock": row["end_stock"],
        "boss": info if row["route"] == "D" else None,
        "start_hp": row["start_hp"],
        "detail_tail": row["detail"][-3:],
    }


def _retreat_chunk(payload):
    eid, indices, ratio = payload
    out = []
    for index in indices:
        p = make_loadout(index)
        start = p.max_hp * ratio
        p.hp = start
        p.min_hp = start
        e = make_enemy(eid)
        b = Battle(p, e, {}, decider=retreat_after_first, max_ticks=900)
        b.enable_enemy_ai = False
        b.run()
        out.append((index, b.result, b.tick, round(p.hp - start, 2), round(b.open_player_shield, 2)))
    return out


def pool_chunks(payloads):
    rows = []
    with ProcessPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(_retreat_chunk, item) for item in payloads]
        done = 0
        for fut in as_completed(futs):
            rows.extend(fut.result())
            done += 1
            if done % 16 == 0 or done == len(futs):
                print("retreat chunk", done, "/", len(futs), flush=True)
    return rows


def chunked(eid, indices, ratio, size=512):
    return [(eid, indices[i:i + size], ratio) for i in range(0, len(indices), size)]


def summarize_retreat(rows, eid):
    pos = []
    no_huti = []
    traits = Counter()
    wins = deaths = flees = 0
    for index, result, tick, net, shield in rows:
        if result == "win":
            wins += 1
        elif result == "death":
            deaths += 1
        elif result == "flee":
            flees += 1
        if result == "flee" and net > 0.05:
            parts = decode(index)
            got = [trait for _gid, trait in parts]
            item = {
                "index": index,
                "net": net,
                "tick": tick,
                "shield": shield,
                "gear": ["%s:%s" % pair for pair in parts],
                "traits": got,
            }
            pos.append(item)
            traits[tuple(sorted(got))] += 1
            if "护体" not in got:
                no_huti.append(item)
    pos.sort(key=lambda r: -r["net"])
    no_huti.sort(key=lambda r: -r["net"])
    return {
        "eid": eid,
        "enemy": ENEMIES[eid]["name"],
        "n": len(rows),
        "wins": wins,
        "deaths": deaths,
        "flees": flees,
        "positive_flee": len(pos),
        "positive_without_huti": len(no_huti),
        "top": pos[:12],
        "no_huti_top": no_huti[:12],
        "trait_top": [{"traits": list(k), "n": v} for k, v in traits.most_common(12)],
    }


def regress():
    for name in ("reg.py", "reg_b.py"):
        cp = subprocess.run([sys.executable, name], cwd=OUT, capture_output=True, text=True, encoding="utf-8")
        text = (cp.stdout or "") + (cp.stderr or "")
        if cp.returncode != 0 or "FAILS []" not in text:
            print(text)
            raise SystemExit("regression failed: " + name)
    print("regression ok", flush=True)


def main():
    t0 = time.perf_counter()
    regress()
    data = {
        "meta": {
            "changed_design": False,
            "changed_config": False,
            "rules": "默认结算仍是 V1.0。方案 A、B、C 和金刃 32、树妖阈值只在本脚本的对照里打开。",
            "scheme_A": "撤退成功后，生命不得高于开战生命。",
            "scheme_B": "撤退成功后，扣掉本场饮血实际回复。",
            "scheme_C": "同一节点只有首次开战获得护体。换装不重置。",
        }
    }
    # 已知循环必须还能复现，否则后面的对照没有基线。
    base = retreat_series(DRINK, "M001", 0.4, 4)
    if not base["nets"] or any(abs(n - 3) > 0.05 for n in base["nets"]):
        print("baseline broken", base["nets"])
        raise SystemExit(2)
    print("baseline", base["nets"], "shield", base["rows"][0]["open_shield"], flush=True)

    data["loop"] = {
        "wolf_half": {(rule or "V1.0"): retreat_series(DRINK, "M001", 0.4, 6, rule=rule) for rule in (None, "A", "B")},
        "wolf_huti_once": retreat_series(DRINK, "M001", 0.4, 6, huti_mode="once"),
        "rat_half": retreat_series(DRINK, "M002", 0.4, 4),
        "pig_half": retreat_series(DRINK, "M003", 0.4, 3),
        "pig_hits": retreat_series(DRINK, "M003", 0.4, 1)["rows"][0],
        "full_hp": retreat_series(DRINK, "M001", 1.0, 2),
        "dur0": {
            (rule or "V1.0"): retreat_series(DRINK, "M001", 0.4, 4, rule=rule, dur=0)
            for rule in (None, "A", "B")
        },
        "dur0_once": retreat_series(DRINK, "M001", 0.4, 4, huti_mode="once", dur=0),
        "reequip": retreat_series(
            DRINK, "M001", 0.4, 3, huti_mode="once",
            swap=[("W001", "饮血"), ("D003", "护体"), ("A001", "节用")],
        ),
        "heal_retreat": [heal_then_retreat(rule) for rule in (None, "A", "B")],
        "kill_rat": [kill_check(rule) for rule in (None, "A", "B")],
    }
    print("loop rules", {k: v["nets"] for k, v in data["loop"]["wolf_half"].items()}, flush=True)
    print("huti once", data["loop"]["wolf_huti_once"]["nets"], "shields", [r["open_shield"] for r in data["loop"]["wolf_huti_once"]["rows"]], flush=True)
    print("heal", data["loop"]["heal_retreat"], flush=True)
    print("kill", data["loop"]["kill_rat"], flush=True)

    arms = (0, 10, 20, 25, 30, 35, 40, 50)
    jin = []
    for raw in (30, 32):
        jin.append({
            "raw": raw,
            "pen": 0.5,
            "threshold": threshold(raw, 0.5),
            "arm": {str(arm): {"jin": one_spell("F003", arm, raw, 0.5), "fire": one_spell("F019", arm)} for arm in arms},
        })
    data["jin_formula"] = jin
    live = []
    for eid in ("M001", "M003", "E002", "E001"):
        live.append(spell_fight("F019", 38, eid))
        live.append(spell_fight("F003", 30, eid))
        live.append(spell_fight("F003", 32, eid))
    data["jin_live"] = live
    print("jin", [(x["raw"], x["threshold"]) for x in jin], flush=True)
    if TALISMANS["F003"]["ops"] != [("dmg", 30)]:
        raise SystemExit("金刃被写坏")

    slots = [("F019", 8), ("F025", 8), ("F001", 8), ("F013", 8), ("F030", 8)]
    data["rage"] = [
        rage_case("纯普攻", pure, [None] * 5),
        rage_case("智能", smart, slots),
        rage_case("见符就放", all_out, slots),
    ]
    print("rage", [(r["label"], r["first_time"], r["first_src"], r["total_src"]) for r in data["rage"]], flush=True)

    trees = []
    for build in ("均衡", "纯符修", "玄甲"):
        needs_list = ((60, 120), (90, 180)) if build == "玄甲" else ((60, 120), (70, 140), (80, 160), (90, 180))
        for label, fn in (("见符就放", all_out), ("留到窗口", hold_burst)):
            for needs in needs_list:
                trees.append(tree_case(build, label, fn, needs))
        print("tree", build, flush=True)
    data["tree"] = trees

    loads = [
        ("现行三件灵性", [("W007", "余烬"), ("D008", "回甲"), ("A004", "启明")]),
        ("换掉饰品", [("W007", "余烬"), ("D008", "回甲"), ("A001", "节用")]),
        ("换掉防具", [("W007", "余烬"), ("D001", "护体"), ("A004", "启明")]),
        ("只留武器灵性", [("W007", "余烬"), ("D001", "护体"), ("A001", "节用")]),
    ]
    data["xuanfu"] = []
    for label, parts in loads:
        for name, fn in (("纯普攻", pure), ("见符就放", all_out)):
            data["xuanfu"].append(xuanfu_case(label, parts, name, fn))
    print("xuanfu", [(r["label"], r["strat"], r["panel"], r["result"], r["time"], r["enemy_hp"]) for r in data["xuanfu"]], flush=True)

    old = json.loads((OUT / "round2_result.json").read_text(encoding="utf-8"))
    data["round2_audit"] = route_audit(old["routes"], "round2 P0/P1/P2/P4smart")
    data["round2_stocks"] = sorted({r["stock"] for r in old["routes"]})
    data["round2_strats"] = sorted({r["strat"] for r in old["routes"]})
    qiang = [r for r in old["routes"] if r["build"] == "强攻" and r["route"] == "C"]
    data["qiang_c"] = {
        "n": len(qiang),
        "clear": sum(1 for r in qiang if r["clear"]),
        "stocks": sorted({r["stock"] for r in qiang}),
        "strats": sorted({r["strat"] for r in qiang}),
    }
    print("audit D", data["round2_audit"]["routes"]["D"]["reached_boss"], data["round2_audit"]["routes"]["D"]["died_before"], flush=True)

    extra = []
    round2.STRATS["AO"] = all_out
    for build in BUILDS:
        for total in (15, 30, 50):
            for key in ("A", "B", "C", "D"):
                extra.append(slim_route(run_route(build, total, key, "P3"), "P3"))
            for key in ("C", "D"):
                extra.append(slim_route(run_route(build, total, key, "AO"), "AO"))
        print("extra route", build, flush=True)
    data["extra_routes"] = extra
    data["extra_audit"] = {}
    for strat in ("P3", "AO"):
        rows = [r for r in extra if r["strat"] == strat]
        audit = {}
        for key in ("A", "B", "C", "D"):
            got = [r for r in rows if r["route"] == key]
            item = {
                "n": len(got),
                "clear": sum(1 for r in got if r["clear"]),
                "fail_at": dict(Counter(r["last"] for r in got if not r["clear"])),
            }
            if key == "D":
                reached = [r["boss"] for r in got if r["boss"] and r["boss"].get("reached")]
                item["reached_boss"] = len(reached)
                item["died_on_boss"] = sum(1 for x in reached if x.get("boss_result") != "win")
                item["enter"] = reached
            audit[key] = item
        data["extra_audit"][strat] = audit

    print("enum start", flush=True)
    indices = list(range(32768))
    sweeps = {}
    for eid in ("M001", "M002", "M003"):
        rows = pool_chunks(chunked(eid, indices, 0.5))
        sweeps[eid] = summarize_retreat(rows, eid)
        print("sweep", eid, sweeps[eid]["positive_flee"], "no huti", sweeps[eid]["positive_without_huti"], flush=True)
    data["sweep"] = sweeps

    # 没有护体却能撤退回血的组合，各打三场，确认是不是循环。
    follow = []
    seen = set()
    for eid, summary in sweeps.items():
        picks = summary["no_huti_top"][:5] or summary["top"][:3]
        for item in picks:
            key = (eid, item["index"])
            if key in seen:
                continue
            seen.add(key)
            parts = decode(item["index"])
            follow.append({
                "eid": eid,
                "gear": item["gear"],
                "current": retreat_series(parts, eid, 0.5, 3)["nets"],
                "A": retreat_series(parts, eid, 0.5, 3, rule="A")["nets"],
                "C": retreat_series(parts, eid, 0.5, 3, huti_mode="once")["nets"],
            })
    data["sweep_follow"] = follow
    data["seconds"] = round(time.perf_counter() - t0, 1)
    path = OUT / "round3_result.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print("wrote", path, "seconds", data["seconds"], flush=True)


if __name__ == "__main__":
    main()
