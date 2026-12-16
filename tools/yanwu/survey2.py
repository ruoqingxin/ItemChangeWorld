# -*- coding: utf-8 -*-
import random
from battle import Battle
from model import make_enemy, make_gear, make_player, show
from tables import CULT, ENEMIES, GEAR, PRESETS, TALISMANS
from ai import smart

def go(p, eid, scripts=None, decider=None, ticks=12000, ai=True):
    e = make_enemy(eid)
    b = Battle(p, e, scripts or {}, decider=decider, max_ticks=ticks)
    b.enable_enemy_ai = ai
    b.run()
    return b, e

def wipe(u):
    hp = u.hp
    u.statuses.clear(); u.shields.clear(); u.progress = 0
    u.public_ready = 0; u.type_ready.clear(); u.attack_count = 0
    u.frozen = False; u.paused = False; u.retreat_end = None; u.alive = hp > 0
    u.diefeng = u.guiling = u.cang_prog = 0
    u.ruifeng = u.yujin = u.helv_expire = u.qiming_expire = u.yanjia = u.force_arm_until = None
    u.cang_ready = u.jieyong = u.gusou = False
    u.last_cast = None
    u.stage_base.clear(); u.passives.clear(); u.boss = None
    u.hp = min(hp, u.max_hp); u.min_hp = u.hp

print("HP_LADDER")
for v in (240, 285, 350):
    p = make_player(); p.naked["hp"] = v; p.hp = v
    b, e = go(p, "M001", ticks=4000, ai=False)
    print(v, b.tick/100, show(p.hp), show(p.max_hp-p.hp), round((p.max_hp-p.hp)/p.max_hp, 3))

print("EXECUTE")
for ratio, hp in ((1, 1000), (0.2, 200)):
    p = make_player(); p.slots[0] = {"fid":"F032","stock":1}; p.disable_basic = True
    e = make_enemy("M001"); e.naked.update({"hp":1000,"arm":0,"atk":0,"spd":0}); e.hp = hp; e.disable_basic = True
    b = Battle(p, e, {0:[("player",("cast",0))]}, max_ticks=5); b.enable_enemy_ai = False; b.run()
    life = sum(h[3] for h in b.hit_log if "追" in (h[1] or "") or h[1]==TALISMANS["F032"]["name"])
    print(ratio, life, e.hp)

print("ROSTER")
bad = []
for preset in ("均衡", "强攻", "极速", "纯符修", "玄甲", "续航"):
    for eid, spec in ENEMIES.items():
        for mode, dec, ai in (("pure", None, False), ("smart", smart, True)):
            p = make_player(preset)
            b, e = go(p, eid, decider=dec, ticks=9000, ai=ai)
            loss = (p.max_hp-p.hp)/p.max_hp
            if b.result != "win" or spec["rank"] != "normal" or loss > 0.5 or (mode=="smart" and b.result=="win"):
                flag = ""
            line = "%s %s %s %s %.1f %.1f%% c%d" % (preset, spec["name"], mode, b.result, b.tick/100, loss*100, len([c for c in b.casts if c[1]=="player"]))
            if b.result != "win" or (mode=="pure" and spec["rank"]=="normal"):
                print(line)
            if b.result != "win":
                bad.append(line)
print("BAD", len(bad))

print("FOX")
for name, times in (("A", [0]), ("B", [0, 600, 1200]), ("C", [590, 1390, 2190])):
    p = make_player("均衡")
    p.slots[2] = {"fid":"F030","stock":5}
    scripts = {t:[("player",("cast",2))] for t in times}
    b, e = go(p, "E003", scripts=scripts, ticks=2500, ai=False)
    fires = [round(h[3], 2) for h in b.hit_log if h[1]=="妖火术"]
    print(name, b.result, round(b.tick/100,1), show(p.hp), fires, e.boss.get("fires") if e.boss else None)

print("ROUTE")
p = make_player("续航")
nets = []
for i in range(10):
    start = p.hp
    b, e = go(p, "M001", ticks=8000, ai=False)
    b.finish_dura()
    nets.append(round(p.hp-start, 2))
    wipe(p)
print("sustain", nets, "end", show(p.hp), "max", p.max_hp, "dur", [g["dur"] for g in p.gear])

print("FLEE")
p = make_player("续航"); p.hp = 80
for i in range(5):
    start = p.hp
    e = make_enemy("M001")
    b = Battle(p, e, {0:[("player",("retreat",))]}, max_ticks=300)
    b.enable_enemy_ai = False
    b.run()
    b.finish_dura()
    print(i, b.result, round(start,1), "->", show(p.hp))
    wipe(p)

print("RAGE")
for gap in (150, 800):
    p = make_player(); p.naked.update({"hp":8000,"arm":40,"atk":1}); p.hp = 8000
    p.slots[0] = {"fid":"F019","stock":40}; p.disable_basic = True
    scripts = {t:[("player",("cast",0))] for t in range(0, 4500, gap)}
    e = make_enemy("B001")
    b = Battle(p, e, scripts, max_ticks=4500); b.enable_enemy_ai = False; b.run()
    print("gap", gap/100, "slams", e.boss.get("slams"), "result", b.result, "player", show(p.hp), "boss", show(e.hp), "casts", p.casts)

print("VITAL")
for heal in (False, True):
    p = make_player(); p.naked["hp"] = 2000; p.hp = 1200
    p.slots[0] = {"fid":"F009","stock":20}
    scripts = {}
    if heal:
        scripts = {t:[("player",("cast",0))] for t in range(200, 2000, 200)}
    e = make_enemy("B002")
    b = Battle(p, e, scripts, max_ticks=2000); b.enable_enemy_ai = False; b.run()
    print("heal" if heal else "no", "vit", round(e.boss.get("vitality",0),1), "regen", e.boss.get("regen_done"), "hp", show(p.hp), "boss", show(e.hp))

print("CULT")
rng = random.Random(20261214)
from tables import CULT
wins = {k: [] for k in CULT if k != "B003"}
for eid in wins:
    spec = CULT[eid]
    for n in range(40):
        gear = []
        slots_map = {}
        for prob, pool in zip(spec["gear_p"], ("weapon","armor","acc")):
            if rng.random() < prob and spec["pools"][pool]:
                gid = rng.choice(spec["pools"][pool])
                trait = rng.choice(GEAR[gid]["traits"])
                gear.append(make_gear(gid, trait, rng.randint(*spec["dur"])))
        for cands, lo, hi, prob, core in spec["slots"]:
            if rng.random() <= prob:
                fid = rng.choice(cands)
                slots_map[fid] = slots_map.get(fid, 0) + rng.randint(lo, hi)
        e = make_enemy(eid, gear=gear)
        e.slots = [None]*5
        for i, (fid, num) in enumerate(list(slots_map.items())[:5]):
            e.slots[i] = {"fid": fid, "stock": num}
        e.has_flee = rng.random() < spec.get("flee", 0)
        p = make_player("均衡")
        b = Battle(p, e, decider=smart, max_ticks=9000)
        b.enable_enemy_ai = True
        b.run()
        loss = (p.max_hp-p.hp)/p.max_hp if p.max_hp else 0
        wins[eid].append((b.result, round(b.tick/100,1), round(loss,3)))
for eid, rows in wins.items():
    from collections import Counter
    c = Counter(r[0] for r in rows)
    losses = [r[2] for r in rows if r[0]=="win"]
    times = [r[1] for r in rows if r[0]=="win"]
    worst = max(rows, key=lambda r: r[2])
    print(eid, ENEMIES[eid]["name"], dict(c), "win_loss_avg", round(sum(losses)/len(losses),3) if losses else None, "t", round(sum(times)/len(times),1) if times else None, "worst", worst)