# -*- coding: utf-8 -*-
import traceback
from battle import Battle
from model import PROGRESS_FULL, make_enemy, make_gear, make_player, show

fails = []

def check(name, cond, detail):
    print(("PASS " if cond else "FAIL ") + name, "" if cond else detail)
    if not cond:
        fails.append(name)

def prep(p, e, scripts=None, ticks=1000):
    b = Battle(p, e, scripts or {}, max_ticks=ticks)
    b.enable_enemy_ai = False
    return b

def T11():
    p = make_player()
    p.naked["atk"] = 30
    p.traits.add("饮血")
    p.hp = 2
    p.progress = PROGRESS_FULL
    e = make_enemy("M001")
    e.naked["arm"] = 0
    e.hp = 10
    e.traits.add("反震")
    e.disable_basic = True
    b = prep(p, e, ticks=0)
    b.add_shield(e, 10, None, "s", "s")
    b.run()
    check("T11", b.result == "mutual" and p.hp == 0 and e.hp == 0 and b.heal_actual.get("饮血", 0) == 0, (b.result, p.hp, e.hp, dict(b.heal_actual)))

def T12():
    p = make_player(slots=[("F023", 1)])
    e = make_enemy("M001")
    e.disable_basic = True
    p.disable_basic = True
    b = prep(p, e, {0: [("player", ("cast", 0))]}, 0)
    b.opening()
    p.hp = 10
    b.add_shield(p, 100, None, "s", "s")
    shield = p.shield_sum()
    b.do_tick()
    ok1 = p.slots[0]["stock"] == 1 and p.public_ready == 0 and abs(p.shield_sum() - shield) < 1e-9 and p.hp == 10
    p2 = make_player(slots=[("F023", 1)])
    p2.traits.add("血饲")
    p2.hp = 11
    p2.disable_basic = True
    e2 = make_enemy("M001")
    e2.disable_basic = True
    b2 = prep(p2, e2, {0: [("player", ("cast", 0))]}, 0)
    b2.run()
    got = [s.amount for s in p2.shields if s.tag == "血饲"]
    check("T12", ok1 and p2.hp == 1 and got == [10], (ok1, p.hp, p2.hp, got, p.slots[0]["stock"]))

def T13():
    p = make_player(slots=[("F009", 1)])
    p.naked["spi"] = 20
    p.traits.add("药引")
    p.hp = 180
    e = make_enemy("M001")
    e.disable_basic = True
    p.disable_basic = True
    b = prep(p, e, {0: [("player", ("cast", 0))]}, 0)
    b.run()
    check("T13", abs(p.hp - 234.25) < 1e-6, p.hp)

def T14():
    gear = [make_gear("W005", "饮血", 40), make_gear("D003", "养元", 40)]
    e = make_enemy("M008", gear=gear)
    vals = (e.panel["hp"], e.panel["atk"], e.panel["arm"], e.panel["spd"], e.panel["spi"])
    traits = set(e.traits)
    p = make_player()
    b = prep(p, e, {0: [("player", ("retreat",))]}, 300)
    b.run()
    e2 = make_enemy("M008", gear=gear)
    vals2 = (e2.panel["hp"], e2.panel["atk"], e2.panel["arm"], e2.panel["spd"], e2.panel["spi"])
    check("T14", vals == (145, 13, 11, 15, 0) and vals2 == vals and e2.traits == traits and b.result == "flee", (vals, vals2, e.revealed, b.result))

def T15():
    p = make_player()
    p.hp = 10
    p.disable_basic = True
    e = make_enemy("M001")
    e.disable_basic = True
    b = prep(p, e, {0: [("player", ("retreat",))], 300: [("player", ("inject", 100, "player", "致死"))]}, 400)
    b.run()
    ok1 = b.result == "death" and b.return_move == 0
    p2 = make_player(slots=[("F022", 1)])
    e2 = make_enemy("M001")
    e2.naked["hp"] = 40
    e2.naked["arm"] = 0
    e2.disable_basic = True
    b2 = prep(p2, e2, {0: [("player", ("cast", 0))]}, 300)
    b2.opening()
    b2.do_tick()
    p2.frozen = True
    p2.retreat_end = 250
    while b2.tick < 250 and b2.result is None:
        b2.tick += 1
        b2.do_tick()
    ok2 = b2.result == "win" and b2.return_move == 0 and p2.alive
    check("T15", ok1 and ok2, (b.result, b.return_move, b2.result, b2.return_move, b2.tick))


def T15b():
    # 自然操作：0 秒引火，1 秒撤退。最后一跳在 4 秒，与撤退完成同刻。普攻关掉，只为让灼烧成为击杀来源。
    p = make_player(slots=[("F021", 1)])
    p.disable_basic = True
    e = make_enemy("M001")
    e.disable_basic = True
    e.naked.update({"hp": 42, "arm": 0, "atk": 0, "spd": 0})
    e.hp = 42
    e.max_hp = 42
    b = prep(p, e, {0: [("player", ("cast", 0))], 100: [("player", ("retreat",))]}, 500)
    b.run()
    burns = [h[0] for h in b.hit_log if h[1] == "引火符"]
    ok = b.result == "win" and b.tick == 400 and b.return_move == 0 and burns == [100, 200, 300, 400]
    p2 = make_player(slots=[("F021", 1)])
    p2.disable_basic = True
    e2 = make_enemy("M001")
    e2.disable_basic = True
    e2.naked.update({"hp": 80, "arm": 0, "atk": 0, "spd": 0})
    e2.hp = 80
    e2.max_hp = 80
    b2 = prep(p2, e2, {0: [("player", ("cast", 0))], 100: [("player", ("retreat",))]}, 500)
    b2.run()
    ok2 = b2.result == "flee" and b2.tick == 400 and b2.return_move == 1 and e2.alive
    check("T15b", ok and ok2, (b.result, b.tick, burns, b2.result, b2.tick, b2.return_move))

def _run_to(b, target):
    while b.tick < target and b.result is None:
        b.tick += 1
        b.do_tick()

def T16():
    def setup():
        p = make_player(); e = make_enemy("B001")
        p.disable_basic = e.disable_basic = True
        b = prep(p, e, ticks=700)
        b.opening()
        e.hp = e.max_hp * 0.70
        b.do_tick()
        e.shields = [s for s in e.shields if s.tag != "rock"]
        e.boss["rock_shield"].amount = 0
        return b, e
    b, e = setup()
    b.scripts[600] = [("player", ("inject", 130, "enemy", "破盾"))]
    _run_to(b, 600)
    ok100 = b.boss_notes.get("dimai") == "interrupt" and e.boss.get("exhaust_until")
    b2, e2 = setup()
    b2.scripts[600] = [("player", ("inject", 128.7, "enemy", "破盾"))]
    _run_to(b2, 599)
    e2.hp = e2.max_hp - 30
    b2.tick += 1
    b2.do_tick()
    ok99 = b2.boss_notes.get("dimai") == "heal" and abs(b2.boss_notes.get("dimai_left", -1) - 1) < 1e-6 and abs(e2.hp - e2.max_hp) < 1e-6
    check("T16", ok100 and ok99, (b.boss_notes, e.boss.get("exhaust_until"), b2.boss_notes, e2.hp, e2.max_hp))

def T17():
    p = make_player(); e = make_enemy("B002")
    p.disable_basic = e.disable_basic = True
    b = prep(p, e, ticks=400)
    b.opening()
    e.hp = 560
    e.boss["vitality"] = 80
    b.scripts[100] = [("player", ("inject", 60, "enemy", "打断"))]
    b.do_tick()
    _run_to(b, 300)
    ok = b.boss_notes.get("last_interrupt") == "regen" and e.boss.get("regen_done", 0) == 0 and abs(e.boss["vitality"] - 30) < 1e-6
    p2 = make_player(); e2 = make_enemy("B002")
    p2.disable_basic = e2.disable_basic = True
    b2 = prep(p2, e2, ticks=700)
    b2.opening()
    e2.hp = 220
    e2.boss["vitality"] = 40
    b2.scripts[0] = [("player", ("inject", 20, "enemy", "越线"))]
    b2.scripts[100] = [("player", ("inject", 120, "enemy", "打断"))]
    b2.do_tick()
    _run_to(b2, 600)
    ok2 = e2.boss.get("final") and b2.boss_notes.get("last_interrupt") == "spring" and b2.heal_actual.get("枯木逢春", 0) == 0
    check("T17", ok and ok2, (ok, e.boss["vitality"], b.boss_notes, e2.boss.get("final"), b2.boss_notes, dict(b2.heal_actual), e2.hp))

def T18():
    p = make_player(); e = make_enemy("B003")
    p.disable_basic = e.disable_basic = True
    b = prep(p, e, {0: [("enemy", ("cast", 0))], 50: [("player", ("inject", 300, "enemy", "压血"))]}, 80)
    b.run()
    left = b.boss_notes.get("cd_left")
    ok1 = left == 100 and e.boss["phase"] == 2
    p2 = make_player(); e2 = make_enemy("B003")
    p2.disable_basic = e2.disable_basic = True
    scripts = {}
    order = (0, 1, 2, 3, 0, 1, 2)
    for i, t in enumerate((0, 150, 300, 450, 600, 750, 900)):
        scripts[t] = [("enemy", ("cast", order[i]))]
    scripts[1000] = [("player", ("inject", 5000, "enemy", "斩杀"))]
    b2 = prep(p2, e2, scripts, 1100)
    b2.run()
    ok2 = b2.result == "win" and b2.stock_of(e2) == 23
    check("T18", ok1 and ok2, (left, e.boss["phase"], b2.result, b2.stock_of(e2), e2.casts))

def T19():
    p = make_player()
    p.gear = [make_gear("W001", "饮血", 1)]
    p.traits = {"饮血"}
    e = make_enemy("M002")
    e.naked["hp"] = 18
    e.naked["arm"] = 0
    b = prep(p, e, ticks=400)
    b.run()
    b.finish_dura()
    check("T19", p.gear[0]["dur"] == 0 and abs(p.panel["atk"] - 21) < 1e-9 and abs(p.panel["spd"] - 10.5) < 1e-9 and "饮血" in p.traits, (p.gear[0]["dur"], p.panel["atk"], p.panel["spd"], p.traits))

def T20():
    p = make_player(slots=[("F007", 1), ("F013", 1), ("F033", 1), ("F019", 1)])
    p.traits.add("归灵")
    e = make_enemy("M001")
    e.naked = {"hp": 5000, "atk": 0, "arm": 0, "spd": 0, "spi": 0}
    e.disable_basic = True
    scripts = {0: [("player", ("cast", 0))], 150: [("player", ("cast", 1))], 300: [("player", ("cast", 2))], 450: [("player", ("cast", 3))]}
    b = prep(p, e, scripts, 500)
    b.run()
    balls = [h for h in b.hit_log if h[1] == "火球符"]
    check("T20", len(balls) == 1 and abs(balls[0][2] - 38) < 1e-6, balls)

if __name__ == "__main__":
    for fn in (T11, T12, T13, T14, T15, T15b, T16, T17, T18, T19, T20):
        try:
            fn()
        except Exception:
            print("ERROR", fn.__name__)
            traceback.print_exc()
            fails.append(fn.__name__)
    print("FAILS", fails)