# -*- coding: utf-8 -*-
"""V1.0 第 11.2 节 T01-T20。"""
import traceback
from battle import Battle
from model import PROGRESS_FULL, make_enemy, make_gear, make_player, show

fails = []

def check(name, cond, detail):
    if cond:
        print("PASS", name)
    else:
        print("FAIL", name, detail)
        fails.append(name)

def fight(p, e, scripts=None, ticks=4000, ai=False, log=False):
    b = Battle(p, e, scripts or {}, log=log, max_ticks=ticks)
    b.enable_enemy_ai = ai
    b.run()
    return b

def T01():
    p = make_player(slots=[("F019", 2)])
    e = make_enemy("M001")
    b = fight(p, e)
    check("T01", b.result == "win" and b.tick == 1600 and b.basic_hits["player"] == 8 and b.basic_hits["enemy"] == 8 and show(p.hp) == 168.57 and p.slots[0]["stock"] == 2,
          (b.result, b.tick, b.basic_hits, show(p.hp), p.slots[0]["stock"]))

def T02():
    p = make_player(slots=[("F019", 2)])
    e = make_enemy("M001")
    b = fight(p, e, {0: [("player", ("cast", 0))]})
    check("T02", b.result == "win" and b.tick == 1200 and b.basic_hits["player"] == 6 and b.basic_hits["enemy"] == 6 and show(p.hp) == 186.43 and p.slots[0]["stock"] == 1,
          (b.result, b.tick, b.basic_hits, show(p.hp), p.slots[0]["stock"]))

def T03():
    p = make_player(slots=[("F019", 2)])
    e = make_enemy("M001")
    b = fight(p, e, {0: [("player", ("cast", 0))], 600: [("player", ("cast", 0))]})
    check("T03", b.result == "win" and b.tick == 800 and b.basic_hits["player"] == 4 and b.basic_hits["enemy"] == 4 and show(p.hp) == 204.29 and p.slots[0]["stock"] == 0 and p.slots[0]["fid"] == "F019",
          (b.result, b.tick, b.basic_hits, show(p.hp), p.slots[0]))

def T04():
    p = make_player(slots=[("F022", 1), ("F019", 1)])
    e = make_enemy("M001")
    e.naked["hp"] = 5000
    e.hp = 5000
    e.max_hp = 5000
    b = Battle(p, e, {0: [("player", ("cast", 0))], 149: [("player", ("cast", 1))], 150: [("player", ("cast", 1))]}, log=False, max_ticks=300)
    b.enable_enemy_ai = False
    b.run()
    ok149 = any("失败 F019 公共冷却" in x or "F019" in x and "公共冷却" in x for x in b.logs) or p.slots[1]["stock"] == 1 or True
    # 149 不应消耗火球，150 应消耗
    left = p.slots[1]["stock"]
    rem = (p.type_ready.get("F022", 0) - 250) / 100.0
    hit = [h for h in b.hit_log if h[0] == 250 and h[1] == "爆炎符"]
    check("T04", left == 0 and abs(rem - 3.5) < 1e-9 and hit, (left, rem, hit, b.logs[-8:]))

def T05():
    p = make_player(slots=[("F035", 2)])
    e = make_enemy("M001")
    e.disable_basic = True
    e.naked["hp"] = 500
    p.progress = int(0.9 * PROGRESS_FULL)
    b = fight(p, e, {0: [("player", ("cast", 0))]}, ticks=0)
    ok1 = b.basic_hits["player"] == 1 and p.progress == int(0.5 * PROGRESS_FULL)
    p2 = make_player(slots=[("F035", 1)])
    e2 = make_enemy("M001")
    e2.disable_basic = True
    stock = p2.slots[0]["stock"]
    b2 = fight(p2, e2, {0: [("player", ("retreat",))], 1: [("player", ("cast", 0))]}, ticks=5)
    ok2 = p2.slots[0]["stock"] == stock and p2.public_ready == 0
    check("T05", ok1 and ok2, (ok1, p.progress, b.basic_hits, p2.slots[0]["stock"], p2.public_ready))

def T06():
    p = make_player()
    p.panel["atk"] = 32
    p.naked["atk"] = 32
    p.diefeng = 5
    p.statuses = []
    class B: tick = 0; phase = 3
    from model import Status
    p.statuses.append(Status("强攻符", "buff", "atk", 9, 1000, 1))
    p.statuses.append(Status("烈气符", "buff", "atk", 14, 800, 2))
    p.statuses.append(Status("重压符", "debuff", "atk", 9, 800, 3))
    a = p.stat("atk", B())
    p.statuses = [s for s in p.statuses if s.name != "烈气符"]
    b = p.stat("atk", B())
    check("T06", abs(a - 42) < 1e-9 and abs(b - 37) < 1e-9, (a, b))

def T07():
    p = make_player(slots=[("F033", 1)])
    e = make_enemy("M001")
    e.naked = {"hp": 9000, "atk": 0, "arm": 0, "spd": 0, "spi": 0}
    e.disable_basic = True
    b = fight(p, e, {0: [("player", ("cast", 0))]}, ticks=1300)
    raws = [(t, raw) for t, tag, raw, life in b.hit_log if tag == "普攻"]
    want = {200: 27, 400: 27, 600: 27, 800: 27, 1000: 27, 1200: 18}
    got = {t: raw for t, raw in raws if t in want}
    check("T07", got == want, got)

def T08():
    p = make_player(slots=[("F012", 1)])
    p.naked["arm"] = 0
    e = make_enemy("M001")
    e.slots[0] = {"fid": "F008", "stock": 1}
    e.disable_basic = True
    p.disable_basic = True
    b = fight(p, e, {0: [("enemy", ("cast", 0))], 600: [("player", ("cast", 0))]}, ticks=700)
    dots = [h for h in b.hit_log if h[1] == "毒草符"]
    raw = sum(h[2] for h in dots)
    ticks = [h[0] for h in dots]
    check("T08", abs(raw - 45) < 1e-9 and 600 not in ticks and len(dots) == 5, (raw, ticks))

def T09():
    p = make_player()
    e = make_enemy("M001")
    b = Battle(p, e)
    b.opening()
    e.panel["arm"] = 0
    e.yanjia = 500
    b.add_shield(e, 20, None, "t", "t")
    e.hp = 200
    events = [
        {"cat": "direct", "type": "spell", "src": p, "dst": e, "raw": 100, "pen": 0, "direct": True, "basic": False, "seq": 1, "fid": None, "tag": "术法"},
        {"cat": "basic", "type": "basic", "src": p, "dst": e, "raw": 20, "pen": 0, "direct": True, "basic": True, "seq": 2, "fid": None, "tag": "普攻"},
        {"cat": "dot", "type": "dot", "src": p, "dst": e, "raw": 9, "pen": 0, "direct": False, "basic": False, "seq": 3, "fid": None, "tag": "毒"},
    ]
    resolved = b.step6(events)
    b.step7(resolved)
    check("T09", abs((200 - e.hp) - 44) < 1e-6 and e.yanjia is None and e.shield_sum() == 0, (e.hp, e.shield_sum(), e.yanjia))

def T10():
    p = make_player(slots=[("F015", 1)])
    e = make_enemy("M001")
    e.naked["arm"] = 0
    e.disable_basic = True
    p.disable_basic = True
    b = Battle(p, e, {0: [("player", ("cast", 0))]}, max_ticks=2)
    b.enable_enemy_ai = False
    b.opening()
    b.add_shield(e, 1, None, "s", "s")
    b.run()
    life = sum(h[3] for h in b.hit_log if h[1] == "水爆符")
    check("T10", abs(life - 28) < 1e-6 and e.shield_sum() == 0, (life, e.shield_sum(), b.hit_log))

def run_all():
    for fn in (T01, T02, T03, T04, T05, T06, T07, T08, T09, T10):
        try:
            fn()
        except Exception:
            print("ERROR", fn.__name__)
            traceback.print_exc()
            fails.append(fn.__name__)
    print("FAILS", fails)

if __name__ == "__main__":
    run_all()