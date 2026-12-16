# -*- coding: utf-8 -*-
from collections import Counter
from copy import deepcopy
from model import PROGRESS_FULL, Shield, Status, Unit, gain_of, show
from tables import ATTACK_FIDS, DIRECT_FIDS, EMBER_FIDS, HEAL_FIDS, TALISMANS, applicable_number, is_heal_or_shield

PUBLIC_CD = 150
TYPE_CD = 600

class Battle:
    def __init__(self, player, enemy, scripts=None, decider=None, enemy_decider=None, log=False, max_ticks=18000, dura_rank=None, huti_enabled=True, retreat_rule=None, tree_needs=None):
        self.player = player
        self.enemy = enemy
        self.scripts = scripts or {}
        self.decider = decider
        self.enemy_decider = enemy_decider
        self.do_log = log
        self.logs = []
        self.max_ticks = max_ticks
        self.tick = 0
        self.phase = 0
        self.seq = 1
        self.result = None
        self.return_move = None
        self.scheduled = []
        self.pending = []
        self.snap = {}
        self.casts = []
        self.hit_log = []
        self.basic_hits = {"player": 0, "enemy": 0}
        self.out_life = Counter()
        self.in_life = 0.0
        self.heal_actual = Counter()
        self.heal_overflow = Counter()
        self.trait_counts = Counter()
        self.talisman_stats = {}
        self.dura_rank = dura_rank or enemy.rank
        self.boss_notes = {}
        self.inject_damage = []
        self.enable_enemy_ai = True
        # 只记账，不参与结算。第二轮用来拆怒意来源、力竭输出和生机来源。
        self.rage_src = {}
        self.rage_fulls = []
        self.rage_first = None
        self.rage_first_tick = None
        # 验证开关。默认仍是 V1.0：护体每次开战都给，撤退不改写生命。
        self.huti_enabled = huti_enabled
        self.retreat_rule = retreat_rule
        self.player_open_hp = None
        self.drink_gain = 0.0
        self.open_player_shield = 0.0
        if tree_needs is None:
            self.tree_regen_need = 60.0
            self.tree_spring_need = 120.0
        else:
            self.tree_regen_need = float(tree_needs[0])
            self.tree_spring_need = float(tree_needs[1])
        self.slam_times = []
        self.exhaust_life = 0.0
        self.kill_in_exhaust = False
        self.phase_log = []
        self.vit_src = {}
        self.regen_starts = 0

    def other(self, unit):
        return self.enemy if unit is self.player else self.player

    def _add_rage(self, unit, amount, source):
        b = unit.boss
        if not b:
            return
        before = float(b.get("rage", 0.0))
        b["rage"] = min(100.0, before + amount)
        gained = b["rage"] - before
        if gained > 1e-9:
            self.rage_src[source] = self.rage_src.get(source, 0.0) + gained
        if before < 100.0 - 1e-9 and b["rage"] >= 100.0 - 1e-9:
            self.rage_fulls.append(self.tick)
            if self.rage_first is None:
                self.rage_first = dict(self.rage_src)
                self.rage_first_tick = self.tick

    def _add_vit(self, boss, amount, source):
        before = float(boss.get("vitality", 0.0))
        boss["vitality"] = min(100.0, before + amount)
        gained = boss["vitality"] - before
        if gained > 1e-9:
            self.vit_src[source] = self.vit_src.get(source, 0.0) + gained

    def log(self, msg):
        if self.do_log:
            self.logs.append("%6.2f s%d %s" % (self.tick / 100.0, self.phase, msg))

    def next_seq(self):
        s = self.seq
        self.seq += 1
        return s

    def run(self):
        self.opening()
        while self.result is None and self.tick <= self.max_ticks:
            self.do_tick()
            if self.result is not None:
                break
            self.tick += 1
        if self.result is None:
            self.result = "timeout"
        return self

    def opening(self):
        self.phase = 0
        for u in (self.player, self.enemy):
            u.recompute()
        self.player_open_hp = self.player.hp
        self.drink_gain = 0.0
        for u in (self.player, self.enemy):
            if "护体" in u.traits and (u is not self.player or self.huti_enabled):
                self.add_shield(u, u.max_hp * 0.06, 800, "护体", "护体")
                u.reveal("护体")
                self.trait_counts["护体"] += 1
            if "启明" in u.traits:
                u.qiming_expire = 800
                u.reveal("启明")
        self.open_player_shield = self.player.shield_sum()
        e = self.enemy
        if e.script == "lizard":
            self.add_shield(e, 40, None, "岩壳", "岩壳")
        if e.script == "turtle":
            self.add_shield(e, 50, None, "玄甲", "玄甲")
        if e.script == "ape":
            e.boss = {"id": "B001", "rage": 0.0, "phase": 1, "rage_paused": False, "charge": None,
                      "dimai_until": None, "dimai_shield": None, "dimai_taken": 0.0, "flag70": False,
                      "flag30": False, "slams": 0, "interrupts": 0, "exhausts": 0, "pending": [],
                      "exhaust_until": None, "next_fall": None}
            sh = self.add_shield(e, 100, None, "rock", "地脉岩甲")
            e.passives["rock"] = True
            e.boss["rock_shield"] = sh
            self.phase_log.append((0, "ape", 1))
        if e.script == "tree":
            e.boss = {"id": "B002", "vitality": 0.0, "phase": 1, "charge": None, "flag65": False, "flag30": False,
                      "final": False, "leech": 0.30, "vine_iv": 1200, "next_vine": 500, "next_root": 1000,
                      "regen_cd": 0, "regen_done": 0, "thorn_cd": 0, "thorn_on": False, "recent": [],
                      "pending": [], "interrupts": 0, "nourish_until": None, "stop_root": False,
                      "spring_started": False, "next_branch": None}
        if e.script == "fox":
            e.boss = {"id": "E003", "next_hit": 600, "flag50": False, "fires": 0, "charging": False}
        if e.script == "wolfking":
            e.boss = {"id": "E001", "raged": False}
        if e.eid == "B003":
            e.boss = {"id": "B003", "phase": 1, "flag65": False, "flag30": False, "blood_casts": 0}

    def add_shield(self, unit, amount, expire, tag, source):
        sh = Shield(amount, expire, self.next_seq(), tag, source)
        unit.shields.append(sh)
        self.log("%s 盾 %.2f %s" % (unit.name, amount, tag))
        return sh

    def add_status(self, unit, name, kind, attr, value, duration):
        for s in unit.statuses:
            if s.name == name and s.kind == kind and s.kind in ("buff", "debuff"):
                s.expire = self.tick + duration
                s.expired = False
                s.value = value
                return s
        st = Status(name, kind, attr, value, self.tick + duration, self.next_seq())
        unit.statuses.append(st)
        return st

    def add_stack(self, unit, name, kind, value, count, extra):
        extra = dict(extra)
        extra.update({"left": count, "next": self.tick + 100})
        st = Status(name, kind, None, value, self.tick + 100 * count, self.next_seq(), extra)
        unit.statuses.append(st)
        return st

    def do_tick(self):
        self.step1()
        self.step2()
        self.step3()
        self.step4()
        events = self.step5()
        resolved = self.step6(events)
        self.step7(resolved)
        self.step8(resolved)
        self.step9()
        self.step10()
    def step1(self):
        self.phase = 1
        self._boss_before_progress()
        if self.tick > 0:
            for u in (self.player, self.enemy):
                self._expire_marks(u)
                if u.alive and not u.paused and not u.frozen and not u.disable_basic:
                    u.progress += gain_of(u.stat("spd", self))
        else:
            for u in (self.player, self.enemy):
                self._expire_marks(u)

    def _expire_marks(self, u):
        for s in u.statuses:
            if s.expire is not None and self.tick >= s.expire:
                s.expired = True
        for s in u.shields:
            if s.expire is not None and self.tick >= s.expire:
                s.expired = True
        if u.yanjia is not None and self.tick > u.yanjia:
            u.yanjia = None
        if u.ruifeng and self.tick > u.ruifeng[1]:
            u.ruifeng = None
        if u.yujin and self.tick > u.yujin[1]:
            u.yujin = None
        if u.helv_expire is not None and self.tick > u.helv_expire:
            u.helv_expire = None
        if u.qiming_expire is not None and self.tick > u.qiming_expire:
            u.qiming_expire = None
        if u.force_arm_until is not None and self.tick > u.force_arm_until:
            u.force_arm_until = None

    def step2(self):
        self.phase = 2
        ordered = []
        for side, act in self.scripts.get(self.tick, []):
            ordered.append((0 if side == "player" else 1, side, act, True))
        scripted = {s for s, _ in self.scripts.get(self.tick, [])}
        if self.decider and "player" not in scripted:
            act = self.decider(self, self.player)
            if act:
                ordered.append((0, "player", act, False))
        if "enemy" not in scripted:
            act = self._enemy_action()
            if act:
                ordered.append((1, "enemy", act, False))
        ordered.sort(key=lambda x: x[0])
        seen = set()
        for _, side, act, _ in ordered:
            if side in seen:
                continue
            unit = self.player if side == "player" else self.enemy
            if self._resolve_action(unit, act):
                seen.add(side)

    def _enemy_decision_tick(self):
        rank = self.enemy.rank
        if rank == "boss" or self.enemy.eid == "B003":
            first, gap = 50, 20
        elif rank == "elite":
            first, gap = 100, 30
        else:
            first, gap = 150, 50
        return self.tick >= first and (self.tick - first) % gap == 0

    def _enemy_action(self):
        e = self.enemy
        if not e.alive or not self.enable_enemy_ai:
            return None
        if e.ai == "cult" or e.eid == "B003":
            if not self._enemy_decision_tick():
                return None
            if self.enemy_decider:
                return self.enemy_decider(self, e)
            from ai import cult_decide
            return cult_decide(self, e)
        return None

    def _resolve_action(self, unit, act):
        if not unit.alive or not act:
            return False
        kind = act[0]
        if kind == "retreat":
            if unit.retreat_end is None:
                unit.retreat_end = self.tick + 300
                unit.frozen = True
                self.log(unit.name + " 撤退")
            return True
        if kind == "cancel":
            unit.retreat_end = None
            unit.frozen = False
            self.log(unit.name + " 取消撤退")
            return True
        if kind == "inject":
            self.inject_damage.append((act[1], act[2], act[3] if len(act) > 3 else "inject"))
            return True
        if kind == "cast":
            return self.try_cast(unit, act[1])
        if kind == "cast_fid":
            slot = self.find_slot(unit, act[1])
            return False if slot is None else self.try_cast(unit, slot)
        return False

    def find_slot(self, unit, fid):
        for i, s in enumerate(unit.slots):
            if s and s["fid"] == fid and s["stock"] > 0:
                return i
        return None

    def can_cast(self, unit, slot):
        if slot is None or slot >= 5 or not unit.slots[slot]:
            return False, "空槽"
        item = unit.slots[slot]
        fid = item["fid"]
        if item["stock"] <= 0:
            return False, "无库存"
        if self.tick < unit.public_ready:
            return False, "公共冷却"
        if self.tick < unit.type_ready.get(fid, 0):
            return False, "独立冷却"
        if unit.frozen and (fid in ATTACK_FIDS or fid == "F035"):
            return False, "撤退限制"
        spec = TALISMANS[fid]
        if spec.get("reject_full") and unit.hp >= unit.max_hp - 1e-9:
            return False, "满血"
        pay = sum(op[1] for op in spec["ops"] if op[0] == "pay")
        if pay and not unit.hp > pay:
            return False, "生命不足"
        foe = self.other(unit)
        if fid == "F012" and not self._has_elem(unit, "poison"):
            return False, "无毒"
        if fid == "F018" and not self._best_status(unit, "debuff"):
            return False, "无减益"
        if fid == "F036" and not self._best_status(foe, "buff"):
            return False, "无增益"
        return True, ""
    def try_cast(self, unit, slot):
        ok, why = self.can_cast(unit, slot)
        item = unit.slots[slot] if slot is not None and slot < 5 else None
        fid = item["fid"] if item else "?"
        if not ok:
            self.log("%s 失败 %s %s" % (unit.name, fid, why))
            return False
        spec = TALISMANS[fid]
        pay = sum(op[1] for op in spec["ops"] if op[0] == "pay")
        if pay:
            unit.hp -= pay
            unit.note_hp()
        item["stock"] -= 1
        unit.public_ready = self.tick + PUBLIC_CD
        unit.type_ready[fid] = self.tick + TYPE_CD
        unit.casts += 1
        mult = self._lock_mult(unit, fid)
        self.pending.append({"unit": unit, "fid": fid, "mult": mult, "pen": spec.get("pen", 0.0), "pay": pay, "seq": self.next_seq()})
        self.casts.append((self.tick, unit.side, fid, mult))
        st = self.talisman_stats.setdefault(fid, {"use": 0, "life": 0.0, "heal": 0.0, "overflow": 0.0, "shield": 0.0, "waste": 0.0})
        st["use"] += 1
        if unit.boss and unit.boss.get("id") == "B003" and fid == "F023":
            unit.boss["blood_casts"] += 1
        foe = self.other(unit)
        if foe.boss and foe.boss.get("id") == "B001" and fid in ATTACK_FIDS and not foe.boss.get("rage_paused"):
            self._add_rage(foe, 10, "spell")
            if foe.boss["rage"] >= 100:
                self._ape_try_slam(foe)
        if foe.boss and foe.boss.get("id") == "B002" and fid in ATTACK_FIDS:
            foe.boss["recent"].append(self.tick)
            self._tree_thorn_check(foe)
        self.log("%s 施放 %s x%.3f" % (unit.name, spec["name"], mult))
        return True

    def _lock_mult(self, unit, fid):
        pct = 0.0
        spi = unit.stat("spi", self)
        unit.guiling += 1
        if "归灵" in unit.traits and unit.guiling % 3 == 0:
            unit.reveal("归灵")
            if applicable_number(fid):
                pct += 0.20
                self.trait_counts["归灵"] += 1
            else:
                self.trait_counts["归灵空耗"] += 1
        if "节用" in unit.traits and (not unit.jieyong) and applicable_number(fid):
            pct += 0.20
            unit.jieyong = True
            unit.reveal("节用")
            self.trait_counts["节用"] += 1
        if "调息" in unit.traits and is_heal_or_shield(fid):
            ok = (unit.last_cast is None and self.tick >= 600) or (unit.last_cast is not None and self.tick - unit.last_cast >= 600)
            if ok:
                pct += 0.20
                unit.reveal("调息")
                self.trait_counts["调息"] += 1
        if "药引" in unit.traits and fid in HEAL_FIDS:
            pct += 0.15
            unit.reveal("药引")
        if "藏锋" in unit.traits and unit.cang_ready and fid in DIRECT_FIDS:
            pct += 0.20
            unit.cang_ready = False
            unit.reveal("藏锋")
            self.trait_counts["藏锋"] += 1
        unit.last_cast = self.tick
        if not applicable_number(fid):
            return 1.0
        return 1.0 + 0.02 * spi + pct

    def step3(self):
        self.phase = 3
        for p in self.pending:
            self._apply_buffs(p)
        for u in (self.player, self.enemy):
            if "固守" in u.traits and self.tick >= 1000 and not u.gusou:
                u.gusou = True
                u.reveal("固守")

    def _apply_buffs(self, p):
        unit, fid, foe = p["unit"], p["fid"], self.other(p["unit"])
        spec = TALISMANS[fid]
        for op in spec["ops"]:
            if op[0] == "cleanse":
                unit.statuses = [s for s in unit.statuses if not (s.kind == "dot" and s.extra.get("elem") == "poison")]
            elif op[0] == "dispel" and op[1] == "debuff":
                st = self._best_status(unit, "debuff")
                if st:
                    unit.statuses.remove(st)
            elif op[0] == "dispel" and op[1] == "buff":
                st = self._best_status(foe, "buff")
                if st:
                    foe.statuses.remove(st)
        for op in spec["ops"]:
            if op[0] == "buff":
                self.add_status(unit, spec["name"], "buff", op[1], op[2], op[3])
            elif op[0] == "debuff":
                self.add_status(foe, spec["name"], "debuff", op[1], op[2], op[3])
            elif op[0] == "mark":
                unit.ruifeng = (op[2], self.tick + op[3])
            elif op[0] == "shield":
                amt = op[1] * p["mult"]
                exp = self.tick + op[2]
                self.add_shield(unit, amt, exp, fid, spec["name"])
                self.talisman_stats[fid]["shield"] += amt
                if "回甲" in unit.traits and fid == "F027":
                    self.add_shield(unit, 8, exp, "回甲", "回甲")
                    unit.reveal("回甲")
                    self.trait_counts["回甲"] += 1
            elif op[0] == "yanjia":
                unit.yanjia = self.tick + op[1]
            elif op[0] == "progress":
                unit.progress += int(round(op[1] * PROGRESS_FULL))
        if "合律" in unit.traits:
            unit.helv_expire = self.tick + 300
            unit.reveal("合律")
        if "血饲" in unit.traits and fid in ("F023", "F024") and p["pay"]:
            self.add_shield(unit, p["pay"], self.tick + 600, "血饲", "血饲")
            unit.reveal("血饲")
            self.trait_counts["血饲"] += 1
        if "余烬" in unit.traits and fid in EMBER_FIDS:
            unit.yujin = (10, self.tick + 600)
            unit.reveal("余烬")

    def _best_status(self, unit, kind):
        attrs = ("atk", "arm", "spd", "spi")
        cands = []
        for s in unit.statuses:
            if s.kind != kind or s.attr not in attrs:
                continue
            remain = s.expire - self.tick
            cands.append((-remain, s.seq, s))
        if not cands:
            return None
        cands.sort()
        return cands[0][2]

    def _has_elem(self, unit, elem):
        return any(s.kind == "dot" and s.extra.get("elem") == elem for s in unit.statuses)
    def step4(self):
        self.phase = 4
        for p in self.pending:
            fid = p["fid"]
            unit = p["unit"]
            for op in TALISMANS[fid]["ops"]:
                if op[0] == "heal":
                    self._heal(unit, op[1] * p["mult"], fid)
                elif op[0] == "heal_at":
                    self.scheduled.append({"tick": self.tick + op[2], "type": "heal", "unit": unit, "amount": op[1] * p["mult"], "fid": fid})
                elif op[0] == "hot":
                    self.add_stack(unit, TALISMANS[fid]["name"], "hot", op[1] * p["mult"], op[2], {"fid": fid})
        due = [e for e in self.scheduled if e["tick"] == self.tick and e["type"] == "heal"]
        self.scheduled = [e for e in self.scheduled if not (e["tick"] == self.tick and e["type"] == "heal")]
        for e in due:
            if e["unit"].alive:
                self._heal(e["unit"], e["amount"], e["fid"])
        for u in (self.player, self.enemy):
            if not u.alive:
                continue
            for s in u.statuses:
                if s.kind == "hot" and s.extra.get("next") == self.tick:
                    self._heal(u, s.value, s.extra.get("fid", ""))
                    s.extra["left"] -= 1
                    s.extra["next"] = self.tick + 100
                    if s.extra["left"] <= 0:
                        s.expired = True

    def _heal(self, unit, amount, source):
        if amount <= 0 or not unit.alive:
            return 0.0
        missing = max(0.0, unit.max_hp - unit.hp)
        actual = min(missing, amount)
        unit.hp += actual
        unit.note_hp()
        self.heal_actual[source] += actual
        self.heal_overflow[source] += amount - actual
        if unit is self.player and source == "饮血":
            self.drink_gain += actual
        if source in self.talisman_stats:
            self.talisman_stats[source]["heal"] += actual
            self.talisman_stats[source]["overflow"] += amount - actual
        if unit is self.player and source != "养元" and self.enemy.boss and self.enemy.boss.get("id") == "B002" and not self.enemy.boss.get("final"):
            b = self.enemy.boss
            self._add_vit(b, actual * 0.30, "heal")
        self.log("%s 回复 %.2f %s" % (unit.name, actual, source))
        return actual

    def step5(self):
        self.phase = 5
        self.snap = {id(u): u.ratio() for u in (self.player, self.enemy)}
        events = []
        for p in self.pending:
            events.extend(self._cast_hits(p))
        self.pending = []
        due = [e for e in self.scheduled if e["tick"] == self.tick and e["type"] == "hit"]
        self.scheduled = [e for e in self.scheduled if not (e["tick"] == self.tick and e["type"] == "hit")]
        events.extend(due)
        for u in (self.player, self.enemy):
            for s in u.statuses:
                if s.kind == "dot" and s.extra.get("next") == self.tick:
                    events.append({"cat": "dot", "type": "dot", "src": s.extra.get("src"), "dst": u, "raw": s.value,
                                   "pen": 0.0, "direct": False, "basic": False, "seq": s.seq, "fid": s.extra.get("fid"),
                                   "tag": s.extra.get("tag") or s.name, "status": s})
                    s.extra["left"] -= 1
                    s.extra["next"] = self.tick + 100
                    if s.extra["left"] <= 0:
                        s.expired = True
        for u in (self.player, self.enemy):
            if u.alive and not u.paused and not u.frozen and not u.disable_basic:
                guard = 0
                while u.progress >= PROGRESS_FULL and guard < 4:
                    u.progress -= PROGRESS_FULL
                    events.append(self._make_basic(u, self.other(u)))
                    guard += 1
        for raw, side, tag in self.inject_damage:
            dst = self.player if side == "player" else self.enemy
            events.append({"cat": "direct", "type": "skill", "src": None, "dst": dst, "raw": raw, "pen": 0.0,
                           "direct": True, "basic": False, "seq": self.next_seq(), "fid": None, "tag": tag})
        self.inject_damage = []
        events.sort(key=lambda e: ({"direct": 0, "basic": 1, "dot": 2}[e["cat"]], e["seq"]))
        return events

    def _cast_hits(self, p):
        unit, foe, fid = p["unit"], self.other(p["unit"]), p["fid"]
        out = []
        for op in TALISMANS[fid]["ops"]:
            if op[0] == "dmg":
                out.append(self._spell(unit, foe, op[1] * p["mult"], p, 0))
            elif op[0] == "dmg_at":
                ev = self._spell(unit, foe, op[1] * p["mult"], p, 0)
                if op[2] == 0:
                    out.append(ev)
                else:
                    ev["tick"] = self.tick + op[2]
                    ev["type"] = "hit"
                    self.scheduled.append(ev)
            elif op[0] == "ice":
                base = op[2] if unit.stat("spd", self) > foe.stat("spd", self) else op[1]
                out.append(self._spell(unit, foe, base * p["mult"], p, 0))
            elif op[0] == "execute":
                base = op[2] if self.snap.get(id(foe), 0) <= op[3] + 1e-12 else op[1]
                out.append(self._spell(unit, foe, base * p["mult"], p, 0))
            elif op[0] == "burst":
                out.append({"cat": "direct", "type": "strip", "src": unit, "dst": foe, "raw": op[1], "pen": 0,
                            "direct": False, "basic": False, "seq": p["seq"], "fid": fid, "tag": "水爆削盾"})
                out.append(self._spell(unit, foe, op[2] * p["mult"], p, 1))
            elif op[0] == "dot":
                self.add_stack(foe, TALISMANS[fid]["name"], "dot", op[2] * p["mult"], op[3],
                               {"elem": op[1], "fid": fid, "src": unit, "tag": TALISMANS[fid]["name"]})
        return out

    def _spell(self, src, dst, raw, p, seg):
        return {"cat": "direct", "type": "spell", "src": src, "dst": dst, "raw": raw, "pen": p["pen"], "direct": True,
                "basic": False, "seq": p["seq"] + seg, "fid": p["fid"], "tag": TALISMANS[p["fid"]]["name"]}
    def _make_basic(self, unit, foe):
        hit_index = unit.attack_count + 1
        atk = unit.stat("atk", self)
        flat = atk
        if unit.ruifeng and unit.timed_on(unit.ruifeng[1], self):
            flat += unit.ruifeng[0]
            unit.ruifeng = None
            self.trait_counts["锐锋"] += 1
        if unit.yujin and unit.timed_on(unit.yujin[1], self):
            flat += unit.yujin[0]
            unit.yujin = None
            self.trait_counts["余烬触发"] += 1
        if "守势化锋" in unit.traits:
            flat += 0.15 * unit.stat("arm", self)
            unit.reveal("守势化锋")
        tag = "普攻"
        if unit.script == "ape" and hit_index % 4 == 0:
            flat = atk * 1.6
            tag = "碎岩拳"
        if unit.script == "wolfking" and hit_index % 4 == 0:
            flat += 12
            tag = "撕咬"
        mult = 1.0
        if "嗜血" in unit.traits and self.snap.get(id(unit), 0) <= 0.40 + 1e-12:
            mult += 0.25
            unit.reveal("嗜血")
        if "百战" in unit.traits and hit_index % 4 == 0:
            mult += 0.40
            unit.reveal("百战")
        if "猎弱" in unit.traits and self.snap.get(id(foe), 1) <= 0.30 + 1e-12:
            mult += 0.30
            unit.reveal("猎弱")
        if "逐伤" in unit.traits and (self._has_elem(foe, "poison") or self._has_elem(foe, "burn")):
            mult += 0.18
            unit.reveal("逐伤")
        pen = 0.20 if "识隙" in unit.traits else 0.0
        if pen:
            unit.reveal("识隙")
        self.basic_hits[unit.side] += 1
        return {"cat": "basic", "type": "basic", "src": unit, "dst": foe, "raw": flat * mult, "pen": pen,
                "direct": True, "basic": True, "seq": self.next_seq(), "fid": None, "tag": tag, "hit_index": hit_index}

    def step6(self, events):
        self.phase = 6
        balance = {id(u): u.hp for u in (self.player, self.enemy)}
        resolved = []
        for ev in events:
            dst = ev.get("dst")
            if dst is None:
                continue
            if ev["type"] == "strip":
                removed = dst.absorb(min(ev["raw"], dst.shield_sum()), self)
                ev["actual"] = 0
                ev["absorbed"] = removed
                resolved.append(ev)
                continue
            raw = ev["raw"]
            if ev.get("reflect"):
                D, arm_cut, ycut = raw, 0.0, 0.0
            else:
                arm = max(0.0, dst.stat("arm", self) * (1 - ev.get("pen", 0)))
                D0 = raw * 50.0 / (50.0 + arm)
                arm_cut = raw - D0
                D = D0
                ycut = 0.0
                if ev.get("direct") and dst.yanjia_on(self):
                    ycut = min(0.7 * D, 65.0)
                    D -= ycut
                    dst.yanjia = None
            D = max(0.0, D)
            absorbed = dst.absorb(D, self)
            life = min(max(0.0, balance[id(dst)]), max(0.0, D - absorbed))
            balance[id(dst)] -= life
            ev.update({"D": D, "arm_cut": arm_cut, "ycut": ycut, "absorbed": absorbed, "actual": life})
            resolved.append(ev)
            if life > 0 and dst.boss and dst.boss.get("id") == "B001" and dst.force_arm_until is not None:
                until = dst.force_arm_until
                if self.tick < until or (self.tick == until and self.phase <= 6):
                    self.exhaust_life += life
            if ev.get("fid") and ev["fid"] in self.talisman_stats and ev.get("src") and ev["src"].side == "player":
                self.talisman_stats[ev["fid"]]["life"] += life
            self.hit_log.append((self.tick, ev.get("tag"), raw, life))
        return resolved

    def step7(self, resolved):
        self.phase = 7
        cursors = {id(u): u.hp for u in (self.player, self.enemy)}
        for ev in resolved:
            dst, actual = ev.get("dst"), ev.get("actual", 0)
            if not dst or actual <= 0:
                continue
            before = cursors[id(dst)]
            dst.hp = max(0.0, dst.hp - actual)
            dst.note_hp()
            cursors[id(dst)] = dst.hp
            if dst is self.player:
                self.in_life += actual
            if ev.get("src") and ev["src"].side == "player":
                self.out_life[ev.get("tag") or "其他"] += actual
            self._charge_add(dst, before, dst.hp, actual)
        for ev in resolved:
            if not ev.get("basic"):
                continue
            dst, src = ev.get("dst"), ev.get("src")
            if dst and src and "反震" in dst.traits and ev.get("actual", 0) > 0:
                ref = ev["actual"] * 0.20
                absorbed = src.absorb(ref, self)
                life = min(src.hp, max(0.0, ref - absorbed))
                if life > 0:
                    prev = src.hp
                    src.hp = max(0.0, src.hp - life)
                    src.note_hp()
                    if src is self.player:
                        self.in_life += life
                    if dst.side == "player":
                        self.out_life["反震"] += life
                    self._charge_add(src, prev, src.hp, life)
                dst.reveal("反震")
                self.trait_counts["反震"] += 1
        for u in (self.player, self.enemy):
            if u.hp <= 1e-9:
                u.hp = 0.0
                u.alive = False
                if u.boss and u.boss.get("id") == "B001" and u.force_arm_until is not None:
                    until = u.force_arm_until
                    if self.tick < until or self.tick == until:
                        self.kill_in_exhaust = True

    def _charge_add(self, dst, before, after, actual):
        b = dst.boss
        if not b or not b.get("charge") or actual <= 0 or dst.max_hp <= 0:
            return
        lines = []
        if b.get("id") == "B001":
            lines = [(0.70, "flag70"), (0.30, "flag30")]
        elif b.get("id") == "B002":
            lines = [(0.65, "flag65"), (0.30, "flag30")]
        rb, ra = before / dst.max_hp, after / dst.max_hp
        crossed = any((not b.get(flag)) and rb > line + 1e-12 and ra <= line + 1e-12 for line, flag in lines)
        if not crossed:
            b["charge"]["damage"] = b["charge"].get("damage", 0.0) + actual
    def step8(self, resolved):
        self.phase = 8
        for ev in resolved:
            src = ev.get("src")
            if not ev.get("basic") or not src or not src.alive:
                continue
            src.attack_count += 1
            actual = ev.get("actual", 0.0)
            if "饮血" in src.traits and actual > 0:
                self._heal(src, actual * 0.10, "饮血")
                src.reveal("饮血")
                self.trait_counts["饮血"] += 1
            if "叠锋" in src.traits and src.diefeng < 5:
                src.diefeng += 1
                src.reveal("叠锋")
                self.trait_counts["叠锋"] += 1
            if "藏锋" in src.traits and not src.cang_ready:
                src.cang_prog += 1
                if src.cang_prog >= 3:
                    src.cang_ready = True
                    src.cang_prog = 0
                    src.reveal("藏锋")
            dst = ev.get("dst")
            if src.script == "snake" and src.attack_count % 3 == 0 and dst and dst.alive:
                self.add_stack(dst, "毒牙", "dot", 6, 6, {"elem": "poison", "fid": "毒牙", "src": src, "tag": "毒牙"})
            if src.script == "ape" and ev.get("tag") == "碎岩拳" and dst and dst.alive:
                self.add_status(dst, "碎岩", "debuff", "arm", 8, 600)
            b = src.boss
            if b and b.get("id") == "B001" and not b.get("rage_paused"):
                self._add_rage(src, 5, "basic")
            if b and b.get("id") == "B002" and not b.get("final"):
                if actual > 0:
                    self._add_vit(b, 5, "basic")
                if src.alive and actual > 0:
                    self._heal(src, actual * b.get("leech", 0.30), "汲取")
            if ev.get("tag") == "寄生毒藤" and actual > 0 and self.enemy.boss and self.enemy.boss.get("id") == "B002" and not self.enemy.boss.get("final"):
                self._add_vit(self.enemy.boss, 3, "vine")
        if not (self.player.alive and self.enemy.alive):
            return
        self._resolve_thorns()
        self._boss_step8()

    def _resolve_thorns(self):
        due = [e for e in self.scheduled if e.get("tick") == self.tick and e.get("type") == "thorn"]
        if not due:
            return
        self.scheduled = [e for e in self.scheduled if not (e.get("tick") == self.tick and e.get("type") == "thorn")]
        for e in due:
            src = e["src"]
            if src.alive and not (src.boss and src.boss.get("charge") and src.boss["charge"].get("kind") == "regen"):
                self.add_status(src, "荆棘", "buff", "arm", 25, 500)
                self.boss_notes["thorns"] = self.boss_notes.get("thorns", 0) + 1

    def step9(self):
        self.phase = 9
        for u in (self.player, self.enemy):
            u.statuses = [s for s in u.statuses if not s.expired and not (s.expire is not None and self.tick >= s.expire)]
            kept = []
            for s in u.shields:
                if s.expired or (s.expire is not None and self.tick >= s.expire):
                    if s.source in self.talisman_stats:
                        self.talisman_stats[s.source]["waste"] += max(0.0, s.amount)
                else:
                    kept.append(s)
            u.shields = kept
            b = u.boss
            if b and b.get("rock_shield") is not None:
                rock = b["rock_shield"]
                if rock.amount <= 1e-9 or rock not in u.shields:
                    u.passives["rock"] = False

    def step10(self):
        self.phase = 10
        p, e = self.player, self.enemy
        if not p.alive and not e.alive:
            self.result = "mutual"
            self.return_move = 0
            return
        if not p.alive:
            self.result = "death"
            self.return_move = 0
            return
        if not e.alive:
            self.result = "win"
            self.return_move = 0
            if "养元" in p.traits:
                self._heal(p, 10, "养元")
                p.reveal("养元")
                self.trait_counts["养元"] += 1
            return
        p_done = p.retreat_end is not None and self.tick >= p.retreat_end
        e_done = e.retreat_end is not None and self.tick >= e.retreat_end
        if p_done and e_done:
            self.result = "flee"
            self.return_move = 1
            self._apply_retreat_rule()
            return
        if e_done:
            self.result = "repel"
            self.return_move = 0
            return
        if p_done:
            self.result = "flee"
            self.return_move = 1
            self._apply_retreat_rule()

    def _apply_retreat_rule(self):
        # A：撤退后生命不超过开战生命。B：取消本场饮血实际回复。只在撤退成功时生效。
        rule = self.retreat_rule
        if not rule:
            return
        p = self.player
        if rule == "A":
            cap = self.player_open_hp if self.player_open_hp is not None else p.hp
            if p.hp > cap:
                p.hp = cap
        elif rule == "B":
            p.hp = max(0.0, p.hp - self.drink_gain)
            if p.hp <= 1e-9:
                p.hp = 0.0
                p.alive = False
                self.result = "death"
                self.return_move = 0

    def finish_dura(self):
        if self.result == "timeout":
            return
        loss = {"normal": 1, "elite": 3, "boss": 5, "realm": 8}.get(self.dura_rank, 1)
        for g in self.player.gear:
            g["dur"] = max(0, g["dur"] - loss)
        self.player.recompute()
        if self.player.hp > self.player.max_hp:
            self.player.hp = self.player.max_hp

    def stock_of(self, unit):
        total = 0
        if unit.phase_stocks:
            for i, phase in enumerate(unit.phase_stocks):
                src = unit.slots if i == unit.phase_index else phase
                for s in src:
                    if s:
                        total += s["stock"]
            return total
        for s in unit.slots:
            if s:
                total += s["stock"]
        return total
    def _boss_before_progress(self):
        e = self.enemy
        b = e.boss
        if not b or not e.alive:
            return
        if b.get("id") == "B001" and self.tick > 0 and self.tick % 100 == 0 and not b.get("rage_paused"):
            self._add_rage(e, 6 if b.get("phase", 1) >= 3 else 3, "natural")
            if b["rage"] >= 100:
                self._ape_try_slam(e)
        ch = b.get("charge")
        if ch and b.get("id") in ("B001", "B002") and self.tick == ch.get("end") and ch.get("raw") and not ch.get("queued"):
            ch["queued"] = True
            self.scheduled.append({"tick": self.tick, "type": "hit", "cat": "direct", "src": e, "dst": self.player,
                                   "raw": ch["raw"], "pen": 0.0, "direct": True, "basic": False, "seq": self.next_seq(),
                                   "fid": None, "tag": ch.get("tag", "蓄力")})
        if b.get("id") == "E003":
            if self.tick == b["next_hit"] - 200:
                e.paused = True
                b["charging"] = True
            if b.get("charging") and self.tick == b["next_hit"]:
                self.scheduled.append({"tick": self.tick, "type": "hit", "cat": "direct", "src": e, "dst": self.player,
                                       "raw": 32, "pen": 0.0, "direct": True, "basic": False, "seq": self.next_seq(),
                                       "fid": None, "tag": "妖火术"})
                b["fires"] += 1
        if b.get("id") == "B002" and not b.get("final") and b.get("nourish_until") and self.tick > 0 and self.tick % 100 == 0 and self.tick <= b["nourish_until"]:
            self._add_vit(b, 6, "nourish")

    def _boss_step8(self):
        e = self.enemy
        b = e.boss
        if not b:
            return
        if b.get("id") == "E003":
            if b.get("charging") and self.tick == b["next_hit"]:
                e.paused = False
                b["charging"] = False
                b["next_hit"] += 800
            if not b["flag50"] and e.ratio() <= 0.50 + 1e-12:
                b["flag50"] = True
                self.add_stack(self.player, "焚身", "dot", 6, 5, {"elem": "burn", "fid": "焚身", "src": e, "tag": "焚身"})
        if e.script == "turtle" and self.tick >= 1200 and self.tick % 1200 == 0:
            self.add_shield(e, 40, self.tick + 800, "凝岩", "凝岩")
        if e.script == "wolfking" and not b["raged"] and e.ratio() <= 0.40 + 1e-12:
            b["raged"] = True
            self.add_status(e, "狂暴", "buff", "atk", 8, 1000)
            # 整项驱散：速度并进同一次刷新名，另挂同到期的速度，驱散时按最长剩余只去一条。
            # 为了“整项”，用一个状态同时在 stat 里不支持双属性。这里挂两条同名不同属性会刷新覆盖。
            # 改成两条，驱散最长的一条；验证时记录狂暴已触发。
            self.add_status(e, "狂暴速", "buff", "spd", 5, 1000)
            self.boss_notes["rage"] = True
        if b.get("id") == "B001":
            self._ape_step8(e)
        elif b.get("id") == "B002":
            self._tree_step8(e)
        elif b.get("id") == "B003":
            self._xuanfu_step8(e)

    def _ape_try_slam(self, e):
        b = e.boss
        if b.get("charge") or b.get("rage", 0) < 100 or b.get("dimai_until"):
            return
        if b.get("phase", 1) >= 3:
            b["charge"] = {"kind": "slam2", "end": self.tick + 300, "raw": 55, "tag": "震地一", "damage": 0.0, "queued": False, "follow": 75}
        else:
            b["charge"] = {"kind": "slam", "end": self.tick + 300, "raw": 100, "tag": "震怒重击", "damage": 0.0, "queued": False}
        e.paused = True
        b["rage_paused"] = True
        b["slams"] = b.get("slams", 0) + 1
        self.slam_times.append((self.tick, b["charge"]["kind"], b["charge"].get("tag")))

    def _ape_step8(self, e):
        b = e.boss
        ch = b.get("charge")
        if ch and ch.get("kind") in ("slam", "slam2") and self.tick == ch.get("end"):
            if ch.get("kind") == "slam2" and ch.get("follow") and not ch.get("second"):
                ch["second"] = True
                ch["end"] = self.tick + 150
                ch["raw"] = ch["follow"]
                ch["tag"] = "震地二"
                ch["queued"] = False
                ch["follow"] = None
                return
            b["rage"] = 0
            exhaust = 300 if ch.get("kind") == "slam2" else 500
            b["charge"] = None
            e.force_arm_until = self.tick + exhaust
            e.paused = True
            b["rage_paused"] = True
            b["exhaust_until"] = self.tick + exhaust
            b["exhausts"] = b.get("exhausts", 0) + 1
        if b.get("exhaust_until") and self.tick >= b["exhaust_until"] and not (b.get("charge") and b["charge"].get("kind") == "dimai"):
            e.paused = False
            b["rage_paused"] = False
            b["exhaust_until"] = None
            e.force_arm_until = self.tick
        if b.get("dimai_until") and b.get("charge") and b["charge"].get("kind") == "dimai":
            sh = b.get("dimai_shield")
            broken = sh is None or sh.amount <= 1e-9
            if self.tick >= b["dimai_until"] or broken:
                self._resolve_dimai(e, broken)
        if not b["flag70"] and e.ratio() <= 0.70 + 1e-12:
            b["flag70"] = True
            b["pending"].append("p2")
        if not b["flag30"] and e.ratio() <= 0.30 + 1e-12:
            b["flag30"] = True
            b["pending"].append("p3")
        if b.get("charge"):
            return
        while b["pending"]:
            self._ape_phase(e, b["pending"].pop(0))
        if b.get("next_fall") and self.tick >= b["next_fall"] and not e.paused:
            hit = self.tick + 200
            for i, delay in enumerate((0, 50, 100)):
                self.scheduled.append({"tick": hit + delay, "type": "hit", "cat": "direct", "src": e, "dst": self.player,
                                       "raw": 18, "pen": 0.0, "direct": True, "basic": False, "seq": self.next_seq(),
                                       "fid": None, "tag": "落岩"})
            b["next_fall"] = self.tick + 1200
        if b.get("rage", 0) >= 100 and not e.paused:
            self._ape_try_slam(e)
    def _resolve_dimai(self, e, broken):
        b = e.boss
        if broken:
            b["interrupts"] = b.get("interrupts", 0) + 1
            e.force_arm_until = self.tick + 500
            e.paused = True
            b["rage_paused"] = True
            b["exhaust_until"] = self.tick + 500
            b["exhausts"] = b.get("exhausts", 0) + 1
            self.boss_notes["dimai"] = "interrupt"
        else:
            self._heal(e, 80, "地脉归元")
            sh = b.get("dimai_shield")
            self.boss_notes["dimai"] = "heal"
            self.boss_notes["dimai_left"] = 0 if sh is None else sh.amount
            e.paused = False
            b["rage_paused"] = False
        b["charge"] = None
        b["dimai_until"] = None

    def _ape_phase(self, e, name):
        b = e.boss
        if name == "p2":
            b["phase"] = max(b.get("phase", 1), 2)
            self.phase_log.append((self.tick, "ape", b["phase"]))
            e.passives["rock"] = False
            sh = self.add_shield(e, 100, None, "dimai", "地脉归元")
            b["dimai_shield"] = sh
            b["dimai_until"] = self.tick + 600
            b["charge"] = {"kind": "dimai", "end": self.tick + 600, "raw": 0, "tag": "地脉", "damage": 0.0, "queued": True}
            e.paused = True
            b["rage_paused"] = True
            b["next_fall"] = self.tick + 1200
        elif name == "p3":
            b["phase"] = 3
            self.phase_log.append((self.tick, "ape", 3))
            e.stage_base = {"atk": 28, "arm": 5, "spd": 13}

    def _tree_step8(self, e):
        b = e.boss
        if not b.get("final") and not e.paused:
            if self.tick >= b["next_vine"]:
                st = self.add_stack(self.player, "寄生毒藤", "dot", 8, 6, {"elem": "poison", "fid": "寄生", "src": e, "tag": "寄生毒藤"})
                b["next_vine"] = self.tick + b["vine_iv"]
            if self.tick >= b["next_root"] and not b.get("stop_root"):
                self.add_status(self.player, "盘根", "debuff", "spd", 5, 800)
                b["next_root"] = self.tick + 1500
        ch = b.get("charge")
        if ch and self.tick == ch.get("end"):
            if ch.get("damage", 0) >= ch.get("need", 60) - 1e-9:
                b["interrupts"] = b.get("interrupts", 0) + 1
                self.boss_notes["last_interrupt"] = ch["kind"]
                if ch["kind"] == "spring":
                    self._tree_final(e)
            else:
                if ch["kind"] == "regen":
                    self._heal(e, ch.get("heal", 65), "回生术")
                    b["regen_done"] = b.get("regen_done", 0) + 1
                elif ch["kind"] == "spring":
                    self._heal(e, 70 + 2 * ch.get("locked", 0), "枯木逢春")
                    self._tree_final(e)
            if not b.get("final"):
                e.paused = False
            e.force_arm_until = self.tick
            b["charge"] = None
        if not b["flag65"] and not b.get("final") and e.ratio() <= 0.65 + 1e-12:
            b["flag65"] = True
            b["pending"].append("p2")
        if not b["flag30"] and not b.get("final") and not b.get("spring_started") and e.ratio() <= 0.30 + 1e-12:
            b["flag30"] = True
            b["pending"].append("p3")
        if b.get("charge"):
            return
        while b["pending"]:
            name = b["pending"].pop(0)
            if name == "p2":
                b["phase"] = 2
                self.phase_log.append((self.tick, "tree", 2))
                b["nourish_until"] = self.tick + 800
                b["vine_iv"] = 1000
                b["leech"] = 0.40
                b["thorn_on"] = True
            elif name == "p3":
                b["spring_started"] = True
                locked = b["vitality"]
                b["vitality"] = 0
                b["charge"] = {"kind": "spring", "end": self.tick + 600, "damage": 0.0, "need": self.tree_spring_need, "locked": locked, "raw": 0}
                self.phase_log.append((self.tick, "tree", "spring"))
                e.paused = True
                e.force_arm_until = self.tick + 600
        if (not b.get("final")) and b.get("phase", 1) < 3 and not e.paused:
            if b["vitality"] >= 50 - 1e-9 and e.ratio() <= 0.85 + 1e-12 and self.tick >= b["regen_cd"]:
                b["vitality"] -= 50
                heal = 80 if b.get("phase", 1) >= 2 else 65
                b["charge"] = {"kind": "regen", "end": self.tick + 300, "damage": 0.0, "need": self.tree_regen_need, "heal": heal, "raw": 0}
                self.regen_starts += 1
                e.paused = True
                e.force_arm_until = self.tick + 300
                b["regen_cd"] = self.tick + 1500
        if b.get("final") and not e.paused and b.get("next_branch") is not None and self.tick >= b["next_branch"]:
            for _ in range(3):
                self.scheduled.append({"tick": self.tick + 200, "type": "hit", "cat": "direct", "src": e, "dst": self.player,
                                       "raw": 18, "pen": 0.0, "direct": True, "basic": False, "seq": self.next_seq(),
                                       "fid": None, "tag": "枯枝乱舞"})
            b["next_branch"] = self.tick + 800

    def _tree_thorn_check(self, e):
        b = e.boss
        if not b or not b.get("thorn_on") or b.get("final"):
            return
        if b.get("charge") and b["charge"].get("kind") == "regen":
            return
        recent = [t for t in b.get("recent", []) if self.tick - t <= 600]
        b["recent"] = recent
        if len(recent) >= 3 and self.tick >= b.get("thorn_cd", 0):
            self.scheduled.append({"tick": self.tick + 150, "type": "thorn", "src": e})
            b["thorn_cd"] = self.tick + 1800

    def _tree_final(self, e):
        b = e.boss
        b["final"] = True
        b["phase"] = 4
        self.phase_log.append((self.tick, "tree", 4))
        b["thorn_on"] = False
        b["stop_root"] = True
        e.stage_base = {"atk": 22, "arm": 8, "spd": 10}
        e.paused = False
        b["next_branch"] = self.tick + 800

    def _xuanfu_step8(self, e):
        b = e.boss
        if not b["flag65"] and e.hp < e.max_hp * 0.65 - 1e-9:
            b["flag65"] = True
            self._switch_phase(e, 1)
        if not b["flag30"] and e.hp < e.max_hp * 0.30 - 1e-9:
            b["flag30"] = True
            self._switch_phase(e, 2)

    def _switch_phase(self, e, index):
        if not e.phase_stocks:
            return
        e.phase_stocks[e.phase_index] = [None if s is None else {"fid": s["fid"], "stock": s["stock"]} for s in e.slots]
        e.phase_index = index
        e.slots = [None if s is None else {"fid": s["fid"], "stock": s["stock"]} for s in e.phase_stocks[index]]
        while len(e.slots) < 5:
            e.slots.append(None)
        e.boss["phase"] = index + 1
        self.boss_notes["phase"] = index + 1
        self.boss_notes["cd_left"] = max(0, e.public_ready - self.tick)
