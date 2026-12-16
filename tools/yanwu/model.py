# -*- coding: utf-8 -*-
from copy import deepcopy
from tables import B003_PHASES, ENEMIES, GEAR, PRESETS

PROGRESS_FULL = 40000

def gain_of(speed):
    return int(round((10 + speed) * 10))

def show(x):
    return round(x + 1e-9, 2)

class Shield:
    def __init__(self, amount, expire, seq, tag, source):
        self.amount = float(amount)
        self.expire = expire
        self.seq = seq
        self.tag = tag
        self.source = source
        self.expired = False

class Status:
    def __init__(self, name, kind, attr, value, expire, seq, extra=None):
        self.name = name
        self.kind = kind
        self.attr = attr
        self.value = float(value)
        self.expire = expire
        self.seq = seq
        self.extra = extra or {}
        self.expired = False

class Unit:
    def __init__(self, side, name, naked, luck=0):
        self.side = side
        self.name = name
        self.eid = ""
        self.naked = dict(naked)
        self.base_luck = luck
        self.luck = luck
        self.panel = dict(naked)
        self.max_hp = float(naked["hp"])
        self.hp = float(naked["hp"])
        self.min_hp = self.hp
        self.gear = []
        self.traits = set()
        self.revealed = set()
        self.slots = [None] * 5
        self.public_ready = 0
        self.type_ready = {}
        self.progress = 0
        self.statuses = []
        self.shields = []
        self.attack_count = 0
        self.frozen = False
        self.paused = False
        self.retreat_end = None
        self.disable_basic = False
        self.alive = True
        self.diefeng = 0
        self.ruifeng = None
        self.yujin = None
        self.cang_prog = 0
        self.cang_ready = False
        self.guiling = 0
        self.jieyong = False
        self.last_cast = None
        self.helv_expire = None
        self.qiming_expire = None
        self.gusou = False
        self.yanjia = None
        self.force_arm_until = None
        self.stage_base = {}
        self.passives = {}
        self.boss = None
        self.ai = None
        self.rank = "normal"
        self.trial = False
        self.flee_p = 0.0
        self.has_flee = False
        self.flee_used = False
        self.phase_stocks = None
        self.phase_index = 0
        self.casts = 0
        self.script = None

    def recompute(self):
        stats = dict(self.naked)
        luck = self.base_luck
        for g in self.gear:
            factor = 0.5 if g["dur"] <= 0 else 1.0
            for key, val in (g["main"], g["sub"]):
                if key == "luck":
                    luck += val * factor
                else:
                    stats[key] += val * factor
        self.panel = stats
        self.luck = luck
        self.max_hp = float(stats["hp"])
        if self.hp > self.max_hp:
            self.hp = self.max_hp

    def ratio(self):
        return 0.0 if self.max_hp <= 0 else self.hp / self.max_hp

    def note_hp(self):
        if self.hp < self.min_hp:
            self.min_hp = self.hp

    def reveal(self, name):
        if name:
            self.revealed.add(name)

    def timed_on(self, expire, battle):
        if expire is None:
            return False
        if battle.tick < expire:
            return True
        return battle.tick == expire and battle.phase < 9

    def yanjia_on(self, battle):
        return self.yanjia is not None and self.timed_on(self.yanjia, battle)

    def shield_sum(self):
        return sum(s.amount for s in self.shields if s.amount > 1e-9)

    def stat(self, key, battle):
        if key in self.stage_base:
            val = self.stage_base[key] + (self.panel[key] - self.naked[key])
        else:
            val = self.panel[key]
        if key == "atk" and self.diefeng:
            val += self.diefeng
            self.reveal("叠锋")
        if key == "arm" and "守危" in self.traits and self.ratio() <= 0.30 + 1e-12:
            val += 12
            self.reveal("守危")
        if key == "spi" and "换脉" in self.traits and self.ratio() <= 0.40 + 1e-12:
            val += 6
            self.reveal("换脉")
        if key == "arm" and self.gusou:
            val += 6
            self.reveal("固守")
        if key == "spd" and self.timed_on(self.helv_expire, battle):
            val += 2
            self.reveal("合律")
        if key == "spi" and self.timed_on(self.qiming_expire, battle):
            val += 5
            self.reveal("启明")
        if key == "arm" and self.passives.get("rock"):
            val += 15
        buffs = [s.value for s in self.statuses if s.kind == "buff" and s.attr == key]
        debuffs = [s.value for s in self.statuses if s.kind == "debuff" and s.attr == key]
        if buffs:
            val += max(buffs)
        if debuffs:
            val -= max(debuffs)
        if key == "arm" and self.force_arm_until is not None:
            until = self.force_arm_until
            if battle.tick < until or (battle.tick == until and battle.phase <= 6):
                val = 0
        if key == "atk":
            val = max(1.0, val)
        elif key == "arm":
            val = max(0.0, val)
        elif key == "spd":
            val = min(30.0, max(0.0, val))
        elif key == "spi":
            val = max(0.0, val)
        return val

    def absorb(self, amount, battle):
        if amount <= 0:
            return 0.0
        def key(s):
            perm = 1 if s.expire is None else 0
            remain = 10**9 if s.expire is None else max(0, s.expire - battle.tick)
            return (perm, remain, s.seq)
        taken = 0.0
        for s in sorted(self.shields, key=key):
            if amount <= 1e-12 or s.amount <= 1e-12:
                continue
            use = min(s.amount, amount)
            s.amount -= use
            amount -= use
            taken += use
            if s.tag == "dimai" and self.boss is not None:
                self.boss["dimai_taken"] = self.boss.get("dimai_taken", 0.0) + use
        self.shields = [s for s in self.shields if s.amount > 1e-9]
        return taken

def make_gear(gid, trait, dur=100):
    spec = GEAR[gid]
    return {"id": gid, "name": spec["name"], "slot": spec["slot"], "main": spec["main"], "sub": spec["sub"], "trait": trait, "dur": dur}

def make_player(preset="naked", slots=None, stocks=None, hp=None, dur=100):
    u = Unit("player", "玩家", {"hp": 240, "atk": 18, "arm": 6, "spd": 10, "spi": 0}, 0)
    if preset in PRESETS:
        spec = PRESETS[preset]
        u.gear = [make_gear(gid, trait, dur) for gid, trait in spec["gear"]]
        u.traits = {trait for _, trait in spec["gear"]}
        for i, fid in enumerate(spec["slots"]):
            stock = 20 if not stocks else stocks[i]
            u.slots[i] = {"fid": fid, "stock": stock}
    if slots is not None:
        u.slots = [None] * 5
        for i, item in enumerate(slots):
            if item is None:
                continue
            if isinstance(item, tuple):
                u.slots[i] = {"fid": item[0], "stock": item[1]}
            else:
                u.slots[i] = {"fid": item, "stock": 20}
    u.recompute()
    u.hp = u.max_hp if hp is None else float(hp)
    u.min_hp = u.hp
    return u

def make_enemy(eid, gear=None, slots=None):
    spec = ENEMIES[eid]
    u = Unit("enemy", spec["name"], spec["stats"], 0)
    u.eid = eid
    u.rank = spec["rank"]
    u.trial = spec.get("trial", False)
    u.ai = spec["ai"]
    u.script = spec["ai"]
    if gear:
        u.gear = list(gear)
        u.traits = {g["trait"] for g in gear}
    if slots:
        for i, item in enumerate(slots):
            if item:
                u.slots[i] = {"fid": item[0], "stock": item[1]}
    if eid == "B003":
        u.phase_stocks = [[{"fid": fid, "stock": n} for fid, n in phase] for phase in B003_PHASES]
        u.slots = deepcopy(u.phase_stocks[0])
        if not gear:
            u.gear = [make_gear("W007", "余烬", 100), make_gear("D008", "回甲", 100), make_gear("A004", "启明", 100)]
            u.traits = {"余烬", "回甲", "启明"}
    u.recompute()
    u.hp = u.max_hp
    u.min_hp = u.hp
    return u