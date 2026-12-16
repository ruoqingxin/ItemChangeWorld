# -*- coding: utf-8 -*-
import json, random, time
from collections import defaultdict
from battle import Battle
from model import PROGRESS_FULL, make_enemy, make_gear, make_player, show
from tables import CULT, DIRECT_FIDS, ENEMIES, GEAR, PRESETS, TALISMANS, theoretical_dps

def wipe(u):
    hp = u.hp
    u.statuses.clear(); u.shields.clear(); u.progress = 0
    u.public_ready = 0; u.type_ready.clear(); u.attack_count = 0
    u.frozen = False; u.paused = False; u.retreat_end = None; u.alive = True
    u.diefeng = 0; u.ruifeng = None; u.yujin = None
    u.cang_prog = 0; u.cang_ready = False; u.guiling = 0; u.jieyong = False
    u.last_cast = None; u.helv_expire = None; u.qiming_expire = None
    u.gusou = False; u.yanjia = None; u.force_arm_until = None
    u.stage_base.clear(); u.passives.clear(); u.boss = None
    u.hp = min(hp, u.max_hp); u.min_hp = u.hp; u.revealed.clear()

def go(p, eid, scripts=None, decider=None, ticks=12000, ai=True, gear=None, slots=None):
    e = make_enemy(eid, gear=gear, slots=slots)
    b = Battle(p, e, scripts or {}, decider=decider, max_ticks=ticks)
    b.enable_enemy_ai = ai
    b.run()
    return b, e

def fresh(preset, hp=None):
    p = make_player(preset)
    if hp is not None:
        p.hp = hp
    return p

out = {}

# 额外规则
p = fresh("naked"); p.progress = 0
e = make_enemy("M001"); e.disable_basic = True; e.naked["hp"] = 5000
b = Battle(p, e, max_ticks=150); b.enable_enemy_ai = False
b.opening(); t0 = 0
while b.tick < 100 and b.result is None:
    b.do_tick(); b.tick += 1
prog = p.progress
p.naked["spd"] = 30; p.recompute()
while b.tick < 160 and b.result is None and b.basic_hits["player"] == 0:
    b.do_tick(); b.tick += 1
out["speed_keep"] = {"prog_at_1s": prog, "first_hit": None if not b.hit_log else b.hit_log[0][0]}

p = fresh("naked", hp=10); p.slots[0] = {"fid":"F009","stock":1}; p.naked["arm"] = 0
e = make_enemy("M001"); e.naked.update({"atk":20,"arm":0,"hp":500}); e.progress = PROGRESS_FULL
b = Battle(p, e, {0:[("player",("cast",0))]}, max_ticks=0); b.enable_enemy_ai = False; b.run()
out["heal_before_lethal"] = {"hp": p.hp, "alive": p.alive}

p = fresh("naked"); p.slots[0] = {"fid":"F002","stock":1}; p.disable_basic = True
e = make_enemy("M001"); e.naked["arm"] = 0; e.naked["hp"] = 500; e.disable_basic = True
b = Battle(p, e, {0:[("player",("cast",0))]}, max_ticks=100); b.enable_enemy_ai = False
b.opening(); e.yanjia = 500; b.run()
segs = [h[3] for h in b.hit_log if h[1]=="飞针符"]
out["needle_yanjia"] = [round(x, 4) for x in segs]

# 属性阶梯，纯普攻对山野狼
ladder = {}
for key, values in {"atk":[18,20,24,28,32], "spd":[10,12,14,16,19], "arm":[6,10,14,18,25], "hp":[240,260,285,320,350]}.items():
    rows = []
    for v in values:
        p = fresh("naked")
        p.naked[key] = v
        b, e = go(p, "M001", ticks=8000, ai=False)
        rows.append({"v": v, "time": round(b.tick/100, 2), "hp": show(p.hp), "loss": show(p.max_hp-p.hp), "result": b.result})
    ladder[key] = rows
out["ladder"] = ladder

# 符箓名义伤害
spell_rows = []
for fid in sorted(DIRECT_FIDS):
    row = {"fid": fid, "name": TALISMANS[fid]["name"]}
    for arm in (0, 30):
        p = fresh("naked"); p.slots[0] = {"fid": fid, "stock": 1}; p.disable_basic = True
        e = make_enemy("M001"); e.naked.update({"hp":100000,"atk":0,"arm":arm,"spd":0}); e.disable_basic = True
        b = Battle(p, e, {0:[("player",("cast",0))]}, max_ticks=800); b.enable_enemy_ai = False; b.run()
        life = sum(h[3] for h in b.hit_log if h[1]==TALISMANS[fid]["name"])
        row["arm%d"%arm] = round(life, 2)
    spell_rows.append(row)
out["spells"] = spell_rows

# 六流派
roster = []
for preset in PRESETS:
    for eid, spec in ENEMIES.items():
        for mode in ("pure", "smart"):
            p = fresh(preset)
            dec = None if mode=="pure" else __import__("ai").smart
            b, e = go(p, eid, decider=dec, ticks=9000, ai=True)
            loss = (p.max_hp - p.hp) / p.max_hp
            roster.append({"build": preset, "enemy": spec["name"], "eid": eid, "rank": spec["rank"], "mode": mode,
                           "result": b.result, "time": round(b.tick/100, 2), "loss": round(loss, 3),
                           "casts": len(b.casts), "hp": show(p.hp)})
out["roster"] = roster

print("ladder+roster", len(roster))
Path = __import__("pathlib").Path
Path(r"E:\NowChange\ItemChangeWorld\tools\yanwu\_partial.json").write_text(json.dumps({"ladder": ladder, "spells": spell_rows, "needle": out["needle_yanjia"], "heal": out["heal_before_lethal"], "speed": out["speed_keep"]}, ensure_ascii=False), encoding="utf-8")
print("partial written", len(roster))