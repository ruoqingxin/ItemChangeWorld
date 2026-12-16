/** 凡阶实时战斗内核。0.01 秒一步，同一步里按十步顺序结算。 */
import { B003_SETS, NAKED, REALM_RULE, applyWear, b003Slots, enemyById, emptySlots, makeGear, residentStats, rollCultivator, talismanById, wearAmount } from "./RealmCatalog";
import type { BattleResult, CombatStat, GearInstance, RealmCommand, RealmEvent, RealmSetup, ScheduledHit, Side, Stats, TalismanDef, TalismanSlot, UnitSetup } from "./RealmTypes";
import { PROG_SCALE, REALM_VERSION, STRATEGY_VERSION, emptyStats, toStep } from "./RealmTypes";

interface StatusInst {
    uid: number;
    name: string;
    group: "buff" | "debuff" | "poison" | "burn" | "hot" | "trait";
    stat?: CombatStat;
    value: number;
    extra?: Array<{ stat: CombatStat; value: number }>;
    untilStep: number;
    nextTick?: number;
    ticksLeft?: number;
    tickRaw?: number;
    dispellable: boolean;
    cleansable: boolean;
    created: number;
    sourceId: string;
}

interface ShieldInst {
    uid: number;
    amount: number;
    untilStep: number | null;
    created: number;
    sourceId: string;
    tag: string;
}

interface ChargeInst {
    id: string;
    untilStep: number;
    armorZero: boolean;
    pauseAttack: boolean;
    pauseRage: boolean;
    damageTaken: number;
    threshold?: number;
    kind: string;
    started: number;
}

interface HitInst {
    step: number;
    sourceId: string;
    from: Side;
    to: Side;
    raw: number;
    kind: "spell" | "attack" | "dot";
    direct: boolean;
    pierce: number;
    segment: number;
    castIndex: number;
    created: number;
    basic: boolean;
    shred: number;
    sunder: boolean;
    life: number;
    shield: number;
    reduced: number;
}

interface PlannedCast {
    side: Side;
    def: TalismanDef;
    spirit: number;
    bonus: number;
    castIndex: number;
    pay: number;
    slot: number;
}

interface BasicOrder { side: Side; nth: number; created: number; }

export interface CombatUnit {
    side: Side;
    name: string;
    templateId: string;
    rank: "player" | "normal" | "elite" | "boss";
    race: string;
    resident: Stats;
    hp: number;
    maxHp: number;
    startHp: number;
    progress: number;
    slots: Array<TalismanSlot | null>;
    sets: TalismanSlot[][] | null;
    setIndex: number;
    publicCd: number;
    skillCd: Record<string, number>;
    statuses: StatusInst[];
    shields: ShieldInst[];
    rock: { untilStep: number; ratio: number; cap: number } | null;
    traits: string[];
    revealedTraits: string[];
    attackPaused: boolean;
    retreatLeft: number;
    retreatUsed: boolean;
    retreatDone: boolean;
    basicCount: number;
    castCount: number;
    diefeng: number;
    edgeUntil: number;
    edgeArmed: boolean;
    emberUntil: number;
    emberArmed: boolean;
    cangfeng: number;
    cangfengReady: boolean;
    jieyongUsed: boolean;
    lastCastStep: number;
    acted: boolean;
    overheal: number;
    minHp: number;
    xiMing: boolean;
    phase: number;
    phaseBase: Partial<Stats> | null;
    rage: number;
    vitality: number;
    charge: ChargeInst | null;
    exhaustStart: number;
    exhaustUntil: number;
    dipaiUntil: number;
    rockBonus: boolean;
    flags: Record<string, number | boolean>;
    regenReady: number;
    thornReady: number;
    nextSkill: Record<string, number>;
    wear: number;
    gear: GearInstance[];
    burnBloodUsed: number;
    offensiveTimes: number[];
}

interface Snap { stats: Stats; hp: number; ratio: number; }

export interface RealmState {
    version: string;
    strategy: string;
    seed: number;
    /** 玩家护体是否按首次挑战结算。敌人自身的开场盾不受这面旗影响。 */
    firstChallenge: boolean;
    stepIndex: number;
    phase: number;
    seq: number;
    uid: number;
    result: BattleResult | "";
    player: CombatUnit;
    enemy: CombatUnit;
    events: RealmEvent[];
    commands: RealmCommand[];
    hits: HitInst[];
    basics: BasicOrder[];
    casts: PlannedCast[];
    autoEnemy: boolean;
    autoPlayer: boolean;
    yangyuanReady: boolean;
    snap: Record<Side, Snap>;
    challenges: Record<string, number | boolean>;
    enemyGear: GearInstance[];
    enemySlots: Array<TalismanSlot | null>;
    pending: HitInst[];
}

export interface RealmReport {
    version: string;
    strategy: string;
    result: BattleResult;
    time: number;
    step: number;
    playerHp: number;
    enemyHp: number;
    minHp: number;
    netLoss: number;
    overheal: number;
    slots: Array<TalismanSlot | null>;
    gear: GearInstance[];
    events: RealmEvent[];
    chargeReturnMove: boolean;
    lootTalismans: number;
    challenges: Record<string, number | boolean>;
    revealedTraits: string[];
    enemyPublicCd: number;
    playerPublicCd: number;
    snapshotGear: GearInstance[];
}

const HEAL_IDS = new Set(["F009", "F010", "F011"]);
const EMBER_IDS = new Set(["F019", "F020", "F021", "F022", "F023"]);
const PAY_SHIELD_IDS = new Set(["F023", "F024"]);

export function combineStats(resident: Stats, options: {
    trait?: Partial<Record<CombatStat, number>>;
    buffs?: Array<{ stat: CombatStat; value: number }>;
    debuffs?: Array<{ stat: CombatStat; value: number }>;
    forceArmorZero?: boolean;
} = {}): Stats {
    const stats = emptyStats(resident);
    for (const key of ["atk", "armor", "speed", "spirit"] as CombatStat[]) stats[key] += options.trait?.[key] ?? 0;
    const buff: Partial<Record<CombatStat, number>> = {};
    const debuff: Partial<Record<CombatStat, number>> = {};
    for (const row of options.buffs ?? []) buff[row.stat] = Math.max(buff[row.stat] ?? 0, row.value);
    for (const row of options.debuffs ?? []) debuff[row.stat] = Math.max(debuff[row.stat] ?? 0, Math.abs(row.value));
    for (const key of ["atk", "armor", "speed", "spirit"] as CombatStat[]) stats[key] += (buff[key] ?? 0) - (debuff[key] ?? 0);
    if (options.forceArmorZero) stats.armor = 0;
    stats.atk = Math.max(1, stats.atk);
    stats.armor = Math.max(0, stats.armor);
    stats.speed = Math.min(30, Math.max(0, stats.speed));
    stats.spirit = Math.max(0, stats.spirit);
    return stats;
}

function has(unit: CombatUnit, trait: string): boolean { return unit.traits.includes(trait); }
function reveal(unit: CombatUnit, trait: string): void {
    if (has(unit, trait) && !unit.revealedTraits.includes(trait)) unit.revealedTraits.push(trait);
}
function other(side: Side): Side { return side === "player" ? "enemy" : "player"; }
function progressAdd(speed: number): number { return Math.round((10 + speed) * 2); }

export function currentStats(state: RealmState, unit: CombatUnit): Stats {
    const resident = emptyStats(unit.resident);
    if (unit.phaseBase) {
        if (unit.phaseBase.atk != null) resident.atk = unit.phaseBase.atk;
        if (unit.phaseBase.armor != null) resident.armor = unit.phaseBase.armor;
        if (unit.phaseBase.speed != null) resident.speed = unit.phaseBase.speed;
        if (unit.phaseBase.spirit != null) resident.spirit = unit.phaseBase.spirit;
    }
    const trait: Partial<Record<CombatStat, number>> = {};
    if (has(unit, "WT04")) trait.atk = (trait.atk ?? 0) + unit.diefeng;
    if (has(unit, "DT03") && unit.maxHp > 0 && unit.hp / unit.maxHp <= 0.3) { trait.armor = (trait.armor ?? 0) + 12; reveal(unit, "DT03"); }
    if (has(unit, "DT08") && state.stepIndex >= 1000) { trait.armor = (trait.armor ?? 0) + 6; reveal(unit, "DT08"); }
    if (has(unit, "AT07") && unit.maxHp > 0 && unit.hp / unit.maxHp <= 0.4) { trait.spirit = (trait.spirit ?? 0) + 6; reveal(unit, "AT07"); }
    if (has(unit, "AT08") && state.stepIndex <= 800) { trait.spirit = (trait.spirit ?? 0) + 5; reveal(unit, "AT08"); }
    if (unit.rockBonus && unit.shields.some(row => row.tag === "kaijia" && row.amount > 0)) trait.armor = (trait.armor ?? 0) + 15;
    const buffs: Array<{ stat: CombatStat; value: number }> = [];
    const debuffs: Array<{ stat: CombatStat; value: number }> = [];
    for (const status of unit.statuses) {
        const parts = status.extra ?? (status.stat ? [{ stat: status.stat, value: status.value }] : []);
        if (status.group === "trait") for (const part of parts) trait[part.stat] = (trait[part.stat] ?? 0) + part.value;
        else if (status.group === "buff") buffs.push(...parts);
        else if (status.group === "debuff") debuffs.push(...parts);
    }
    const force = (!!unit.flags.exhausting && state.stepIndex > unit.exhaustStart && state.stepIndex <= unit.exhaustUntil)
        || (!!unit.charge?.armorZero && state.stepIndex <= unit.charge.untilStep);
    return combineStats(resident, { trait, buffs, debuffs, forceArmorZero: force });
}

function blankUnit(side: Side, name: string): CombatUnit {
    return {
        side, name, templateId: side, rank: side === "player" ? "player" : "normal", race: "修士",
        resident: emptyStats(NAKED), hp: NAKED.hp, maxHp: NAKED.hp, startHp: NAKED.hp, progress: 0,
        slots: emptySlots(), sets: null, setIndex: 0, publicCd: 0, skillCd: {}, statuses: [], shields: [], rock: null,
        traits: [], revealedTraits: [], attackPaused: false, retreatLeft: -1, retreatUsed: false, retreatDone: false,
        basicCount: 0, castCount: 0, diefeng: 0, edgeUntil: -1, edgeArmed: false, emberUntil: -1, emberArmed: false,
        cangfeng: 0, cangfengReady: false, jieyongUsed: false, lastCastStep: 0, acted: false, overheal: 0, minHp: NAKED.hp,
        xiMing: false, phase: 1, phaseBase: null, rage: 0, vitality: 0, charge: null, exhaustStart: -1, exhaustUntil: -1,
        dipaiUntil: -1, rockBonus: false, flags: {}, regenReady: 0, thornReady: 0, nextSkill: {}, wear: 0, gear: [],
        burnBloodUsed: 0, offensiveTimes: [],
    };
}

function cloneSlots(slots: Array<TalismanSlot | null>): Array<TalismanSlot | null> {
    return slots.map(row => row ? { ...row } : null);
}

function cloneGear(gear: GearInstance[]): GearInstance[] { return gear.map(row => ({ ...row })); }

function buildUnit(side: Side, setup: UnitSetup | undefined, fallbackName: string, seed: number): CombatUnit {
    const unit = blankUnit(side, fallbackName);
    const gear = cloneGear(setup?.gear ?? []);
    const base = emptyStats({ ...NAKED, ...(setup?.base ?? {}) });
    if (side === "enemy") {
        const enemy = enemyById(setup && "templateId" in (setup as object) ? (setup as { templateId: string }).templateId : "");
        unit.templateId = enemy.id;
        unit.name = enemy.name;
        unit.rank = enemy.rank;
        unit.race = enemy.race;
        unit.wear = enemy.wear || wearAmount(enemy.rank);
        Object.assign(base, enemy.base, setup?.base ?? {});
        if (enemy.id === "B003" && gear.length === 0 && !setup?.traits) {
            gear.push(makeGear("W007", "WT08", 100, "b003-w"), makeGear("D008", "DT08", 100, "b003-d"), makeGear("A004", "AT03", 100, "b003-a"));
            unit.sets = b003Slots();
            unit.slots = unit.sets[0].concat([null, null, null, null, null]).slice(0, 5);
            while (unit.slots.length < 5) unit.slots.push(null);
        } else if (enemy.cultivator && gear.length === 0 && !setup?.slots) {
            const rolled = rollCultivator(enemy, seed);
            gear.push(...rolled.gear);
            unit.slots = rolled.slots;
            unit.xiMing = rolled.xiMing;
        }
    }
    unit.gear = gear;
    unit.traits = [...new Set([...gear.map(item => item.traitId), ...(setup?.traits ?? [])])];
    unit.resident = residentStats(base, gear);
    if (side === "player" && setup?.base) {
        // 探针可以指定裸装，装备仍加在这份基础值上。
        unit.resident = residentStats(base, gear);
    }
    unit.maxHp = unit.resident.hp;
    unit.hp = Math.min(unit.maxHp, setup?.hp ?? unit.maxHp);
    unit.startHp = unit.hp;
    unit.minHp = unit.hp;
    unit.progress = Math.round((setup?.progress ?? 0) * PROG_SCALE);
    unit.attackPaused = !!setup?.freezeAttack;
    unit.diefeng = setup?.diefeng ?? 0;
    if (setup?.slots) unit.slots = cloneSlots(setup.slots);
    if (setup?.shield) addShield(null, unit, setup.shield, null, "snapshot", "snapshot");
    if (setup?.rock) unit.rock = { untilStep: 500, ratio: 0.7, cap: 65 };
    return unit;
}

export function createRealmBattle(setup: RealmSetup): RealmState {
    const seed = setup.seed ?? 1;
    const player = buildUnit("player", setup.player, "修士", seed);
    const enemySetup = setup.enemy;
    const enemy = buildUnit("enemy", enemySetup, enemySetup.templateId, seed ^ 0x9e3779b9);
    const state: RealmState = {
        version: REALM_VERSION, strategy: setup.strategy ?? STRATEGY_VERSION, seed, firstChallenge: setup.firstChallenge !== false, stepIndex: 0, phase: 0, seq: 1, uid: 1,
        result: "", player, enemy, events: [], commands: setup.commands ?? [], hits: (setup.scheduled ?? []).map(hit => normalizeScheduled(hit)),
        basics: [], casts: [], autoEnemy: setup.autoEnemy !== false, autoPlayer: !!setup.autoPlayer,
        yangyuanReady: setup.yangyuanReady !== false, snap: { player: { stats: player.resident, hp: player.hp, ratio: 1 }, enemy: { stats: enemy.resident, hp: enemy.hp, ratio: 1 } },
        challenges: {}, enemyGear: cloneGear(enemy.gear), enemySlots: cloneSlots(enemy.slots),
        pending: [],
    };
    if (!enemySetup.phase) opening(state);
    else preset(state, enemySetup.phase);
    return state;
}

function normalizeScheduled(hit: ScheduledHit): HitInst {
    return {
        step: hit.step, sourceId: hit.sourceId, from: hit.from, to: hit.to, raw: hit.raw, kind: hit.kind,
        direct: hit.direct !== false && hit.kind !== "dot", pierce: hit.pierce ?? 0, segment: hit.segment ?? 1,
        castIndex: hit.castIndex ?? 0, created: hit.step * 10 + (hit.segment ?? 1), basic: hit.kind === "attack",
        shred: 0, sunder: false, life: 0, shield: 0, reduced: 0,
    };
}

function log(state: RealmState, partial: Partial<RealmEvent>): void {
    state.events.push({
        step: state.stepIndex, phase: state.phase, seq: state.seq++, from: partial.from ?? "", to: partial.to ?? "",
        sourceId: partial.sourceId ?? "", castIndex: partial.castIndex ?? 0, segment: partial.segment ?? 0,
        raw: partial.raw ?? 0, reduced: partial.reduced ?? 0, shield: partial.shield ?? 0, life: partial.life ?? 0,
        heal: partial.heal ?? 0, hp: partial.hp ?? 0, note: partial.note ?? "",
    });
}

function addShield(state: RealmState | null, unit: CombatUnit, amount: number, until: number | null, source: string, tag: string): void {
    if (amount <= 0) return;
    const uid = state ? state.uid++ : unit.shields.length + 1;
    unit.shields.push({ uid, amount, untilStep: until, created: state ? state.stepIndex : 0, sourceId: source, tag });
}

function opening(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) {
        // 护体只在本次探索首次挑战该节点时给玩家。重试、换装和耐久归零都不重置。
        if (has(unit, "DT01") && (unit.side !== "player" || state.firstChallenge)) {
            addShield(state, unit, unit.maxHp * REALM_RULE.guardPercent / 100, REALM_RULE.guardSeconds * 100, "DT01", "huti");
            reveal(unit, "DT01");
        }
        if (unit.templateId === "M006") addShield(state, unit, 40, null, "岩壳", "rockshell");
        if (unit.templateId === "E002") addShield(state, unit, 50, null, "玄甲", "xuanjia");
        if (unit.templateId === "B001") {
            addShield(state, unit, 100, null, "地脉岩甲", "kaijia");
            unit.rockBonus = true;
        }
    }
}

function preset(state: RealmState, phase: string): void {
    const enemy = state.enemy;
    if (phase === "dipai") {
        addShield(state, enemy, 100, null, "地脉归元", "guiyuan");
        enemy.flags.dipai = true;
        enemy.dipaiUntil = 600;
        enemy.phase = 2;
        enemy.rockBonus = false;
        if (enemy.hp === enemy.maxHp) enemy.hp = enemy.maxHp * 0.7;
    } else if (phase === "regen") {
        enemy.vitality = 0;
        enemy.charge = { id: "regen", untilStep: 300, armorZero: true, pauseAttack: true, pauseRage: false, damageTaken: 0, threshold: 60, kind: "regen", started: 0 };
        enemy.phase = 1;
    }
}

export function runRealmBattle(setup: RealmSetup): RealmReport {
    const state = createRealmBattle(setup);
    const max = setup.maxSteps ?? 180000;
    while (!state.result && state.stepIndex < max) tick(state);
    if (!state.result) state.result = "timeout";
    return report(state);
}

export function runUntil(setup: RealmSetup, seconds: number): RealmState {
    const state = createRealmBattle(setup);
    const end = toStep(seconds);
    while (!state.result && state.stepIndex <= end) tick(state);
    return state;
}

/** 交互界面按逻辑步推进同一状态，不重建战斗，也不另算一套规则。 */
export function stepRealmBattle(state: RealmState): void {
    if (!state.result) tick(state);
}

function tick(state: RealmState): void {
    state.phase = 1; advance(state);
    state.phase = 2; receive(state);
    state.phase = 3; applyCasts(state);
    state.phase = 4; applyHeals(state);
    state.phase = 5; collect(state);
    state.phase = 6; mitigate(state);
    state.phase = 7; commit(state);
    state.phase = 8; follow(state);
    state.phase = 9; expire(state);
    state.phase = 10; conclude(state);
    if (!state.result) state.stepIndex += 1;
}

function unitOf(state: RealmState, side: Side): CombatUnit { return side === "player" ? state.player : state.enemy; }

function attackHalted(state: RealmState, unit: CombatUnit): boolean {
    if (unit.hp <= 0 || unit.attackPaused || unit.retreatLeft >= 0) return true;
    if (unit.charge?.pauseAttack && state.stepIndex <= unit.charge.untilStep) return true;
    if (unit.flags.dipai && state.stepIndex <= unit.dipaiUntil) return true;
    if (unit.flags.exhausting && state.stepIndex > unit.exhaustStart && state.stepIndex <= unit.exhaustUntil) return true;
    return false;
}

function rageHalted(state: RealmState, unit: CombatUnit): boolean {
    if (unit.charge?.pauseRage && state.stepIndex <= unit.charge.untilStep) return true;
    if (unit.flags.dipai && state.stepIndex <= unit.dipaiUntil) return true;
    if (unit.flags.exhausting && state.stepIndex > unit.exhaustStart && state.stepIndex <= unit.exhaustUntil) return true;
    return false;
}

function advance(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) {
        unit.acted = false;
        if (state.stepIndex === 0) continue;
        unit.publicCd = Math.max(0, unit.publicCd - 1);
        for (const key of Object.keys(unit.skillCd)) unit.skillCd[key] = Math.max(0, unit.skillCd[key] - 1);
        if (unit.retreatLeft > 0) {
            unit.retreatLeft -= 1;
            if (unit.retreatLeft === 0) unit.retreatDone = true;
        }
        if (!attackHalted(state, unit)) {
            const stats = currentStats(state, unit);
            unit.progress += progressAdd(stats.speed);
            if (unit.progress >= PROG_SCALE) {
                unit.progress -= PROG_SCALE;
                state.basics.push({ side: unit.side, nth: unit.basicCount + state.basics.filter(row => row.side === unit.side).length + 1, created: state.seq++ });
            }
        }
        if (unit.templateId === "B001" && !rageHalted(state, unit)) {
            unit.rage = Math.min(10000, unit.rage + (unit.phase >= 3 ? 6 : 3));
            if (unit.rage >= 10000 && !unit.charge && !unit.flags.dipai && !(unit.flags.exhausting && state.stepIndex <= unit.exhaustUntil)) startHeavy(state, unit);
        }
    }
    timeline(state);
}

function startHeavy(state: RealmState, unit: CombatUnit): void {
    const doubled = unit.phase >= 3;
    const until = state.stepIndex + (doubled ? 450 : 300);
    unit.charge = { id: "heavy", untilStep: until, armorZero: false, pauseAttack: true, pauseRage: true, damageTaken: 0, kind: "heavy", started: state.stepIndex };
    queueHit(state, { step: state.stepIndex + 300, sourceId: doubled ? "震地一" : "震怒重击", from: "enemy", to: "player", raw: doubled ? 55 : 100, kind: "spell", direct: true, pierce: 0, segment: 1, castIndex: 0, created: state.seq++, basic: false, shred: 0, sunder: false, life: 0, shield: 0, reduced: 0 });
    if (doubled) queueHit(state, { step: state.stepIndex + 450, sourceId: "震地二", from: "enemy", to: "player", raw: 75, kind: "spell", direct: true, pierce: 0, segment: 2, castIndex: 0, created: state.seq++, basic: false, shred: 0, sunder: false, life: 0, shield: 0, reduced: 0 });
    unit.flags.heavyEnd = until;
    unit.flags.heavyExhaust = doubled ? 300 : 500;
}

function queueHit(state: RealmState, hit: HitInst): void { state.hits.push(hit); }

function timeline(state: RealmState): void {
    const enemy = state.enemy;
    const step = state.stepIndex;
    if (enemy.templateId === "E003") {
        if (step >= 400 && (step - 400) % 800 === 0 && !enemy.charge) {
            enemy.charge = { id: "fox", untilStep: step + 200, armorZero: false, pauseAttack: true, pauseRage: false, damageTaken: 0, kind: "fox", started: step };
            queueHit(state, blankHit(step + 200, "妖火术", "enemy", "player", 32, "spell"));
        }
    }
    if (enemy.templateId === "B001" && enemy.flags.dipaiEntered) {
        const next = Number(enemy.flags.nextRock || 0);
        if (next > 0 && step === next) {
            for (let i = 0; i < 3; i++) queueHit(state, blankHit(step + i * 50, "落岩", "enemy", "player", 18, "spell", i + 1));
            enemy.flags.nextRock = next + 1200;
        }
    }
    if (enemy.templateId === "B002" && !enemy.flags.final) {
        const vineGap = enemy.phase >= 2 ? 1000 : 1200;
        const vineStart = Number(enemy.flags.vineStart || 500);
        if (step >= vineStart && (step - vineStart) % vineGap === 0) enemy.flags.vineDue = true;
        if (!enemy.flags.final && step >= 1000 && (step - 1000) % 1500 === 0 && enemy.phase < 3) enemy.flags.rootDue = true;
    }
    if (enemy.templateId === "B002" && enemy.flags.final) {
        const next = Number(enemy.flags.nextBranch || 0);
        if (next > 0 && step === next) {
            for (let i = 1; i <= 3; i++) queueHit(state, blankHit(step, "枯枝乱舞", "enemy", "player", 18, "spell", i));
            enemy.flags.nextBranch = next + 800;
        }
    }
    if (enemy.charge && step === enemy.charge.untilStep && enemy.charge.kind === "fox") enemy.charge = null;
}

function blankHit(step: number, source: string, from: Side, to: Side, raw: number, kind: HitInst["kind"], segment = 1): HitInst {
    return { step, sourceId: source, from, to, raw, kind, direct: kind !== "dot", pierce: 0, segment, castIndex: 0, created: step * 10 + segment, basic: false, shred: 0, sunder: false, life: 0, shield: 0, reduced: 0 };
}

function receive(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) considerFlee(state, unit);
    const due = state.commands.filter(command => toStep(command.at) === state.stepIndex);
    for (const command of due) {
        const side = command.side ?? "player";
        const unit = unitOf(state, side);
        if (unit.hp <= 0) continue;
        if (command.type === "retreat") beginRetreat(state, unit);
        else if (command.type === "cancelRetreat") cancelRetreat(state, unit);
        else tryCast(state, unit, command.slot ?? 0);
    }
    if (state.autoEnemy && state.enemy.race === "修士" && state.enemy.hp > 0) autoAct(state, state.enemy);
    if (state.autoPlayer && state.player.hp > 0) autoAct(state, state.player);
}

function beginRetreat(state: RealmState, unit: CombatUnit): void {
    unit.retreatLeft = 300;
    unit.retreatDone = false;
    unit.retreatUsed = true;
    log(state, { from: unit.side, sourceId: "撤退", note: "开始撤退" });
}

function cancelRetreat(state: RealmState, unit: CombatUnit): void {
    if (unit.retreatLeft < 0) return;
    unit.retreatLeft = -1;
    unit.retreatDone = false;
    log(state, { from: unit.side, sourceId: "撤退", note: "取消撤退" });
}

function considerFlee(state: RealmState, unit: CombatUnit): void {
    if (!unit.xiMing || unit.retreatUsed || unit.hp <= 0) return;
    const foe = unitOf(state, other(unit.side));
    const healLeft = unit.slots.some(slot => slot && HEAL_IDS.has(slot.talismanId) && slot.count > 0);
    if (unit.hp / unit.maxHp <= 0.2 && foe.hp / foe.maxHp > 0.3 && !healLeft) beginRetreat(state, unit);
}

export function castAllowed(state: RealmState, side: Side, slot: number): { ok: boolean; reason: string } {
    const unit = unitOf(state, side);
    const bound = unit.slots[slot];
    if (unit.hp <= 0) return { ok: false, reason: "已经无法行动" };
    if (!bound) return { ok: false, reason: "此槽未绑定符箓" };
    if (bound.count <= 0) return { ok: false, reason: "库存不足" };
    if (unit.acted) return { ok: false, reason: "本步已施符" };
    if (unit.publicCd > 0 || (unit.skillCd[bound.talismanId] ?? 0) > 0) return { ok: false, reason: "冷却未结束" };
    const def = talismanById(bound.talismanId);
    if (unit.retreatLeft >= 0 && (def.role === "攻伐" || def.id === "F035")) return { ok: false, reason: "撤退中不能使用该符" };
    if ((def.pay ?? 0) > 0 && unit.hp <= (def.pay ?? 0)) return { ok: false, reason: "生命不足以支付" };
    if (def.kind === "heal" && !def.delay && unit.hp >= unit.maxHp) return { ok: false, reason: "满血不能使用即时治疗" };
    if (def.kind === "cleansePoison" && !unit.statuses.some(row => row.group === "poison" && row.cleansable)) return { ok: false, reason: "没有可解毒的状态" };
    if (def.kind === "dispelDebuff" && !bestStatus(unit, "debuff")) return { ok: false, reason: "没有可净化的减益" };
    if (def.kind === "dispelBuff") {
        const foe = unitOf(state, other(side));
        if (!bestStatus(foe, "buff")) return { ok: false, reason: "没有可驱散的增益" };
    }
    return { ok: true, reason: "" };
}

function tryCast(state: RealmState, unit: CombatUnit, slot: number): boolean {
    const check = castAllowed(state, unit.side, slot);
    const bound = unit.slots[slot];
    if (!check.ok || !bound) {
        log(state, { from: unit.side, sourceId: bound?.talismanId ?? "空槽", note: check.reason || "施放失败" });
        return false;
    }
    const def = talismanById(bound.talismanId);
    const stats = currentStats(state, unit);
    unit.castCount += 1;
    const cast: PlannedCast = { side: unit.side, def, spirit: stats.spirit, bonus: 0, castIndex: unit.castCount, pay: def.pay ?? 0, slot };
    cast.bonus = bonusFor(state, unit, cast);
    if (cast.pay > 0) unit.hp -= cast.pay;
    bound.count -= 1;
    bound.revealed = true;
    unit.publicCd = 150;
    unit.skillCd[def.id] = 600;
    unit.acted = true;
    if (def.role === "攻伐") {
        unit.offensiveTimes.push(state.stepIndex);
        const foe = unitOf(state, other(unit.side));
        if (foe.templateId === "B001" && !rageHalted(state, foe)) foe.rage = Math.min(10000, foe.rage + 1000);
    }
    if (def.id === "F023") unit.burnBloodUsed += 1;
    state.casts.push(cast);
    const previous = unit.lastCastStep;
    unit.lastCastStep = state.stepIndex;
    unit.flags.lastCastGap = state.stepIndex - previous;
    log(state, { from: unit.side, sourceId: def.id, castIndex: cast.castIndex, note: "施放", raw: cast.bonus, hp: unit.hp });
    return true;
}

function scalable(def: TalismanDef): boolean {
    return ["hit", "multi", "poison", "burn", "heal", "hot", "shred", "payHit", "speedHit", "execute"].includes(def.kind) || def.kind === "shield";
}
function isHeal(def: TalismanDef): boolean { return def.kind === "heal" || def.kind === "hot"; }

function bonusFor(state: RealmState, unit: CombatUnit, cast: PlannedCast): number {
    let bonus = 0;
    const def = cast.def;
    if (isHeal(def) && has(unit, "AT01")) { bonus += 0.15; reveal(unit, "AT01"); }
    if (has(unit, "AT03") && cast.castIndex % 3 === 0) {
        reveal(unit, "AT03");
        if (scalable(def)) bonus += 0.2;
    }
    if (has(unit, "AT04") && state.stepIndex - unit.lastCastStep >= 600 && (isHeal(def) || def.kind === "shield")) {
        bonus += 0.2; reveal(unit, "AT04");
    }
    if (has(unit, "AT05") && !unit.jieyongUsed && scalable(def)) {
        bonus += 0.2; unit.jieyongUsed = true; reveal(unit, "AT05");
    }
    if (has(unit, "AT06") && unit.cangfengReady && def.direct) {
        bonus += 0.2; unit.cangfengReady = false; unit.cangfeng = 0; reveal(unit, "AT06");
    }
    return bonus;
}

function scale(cast: PlannedCast, amount: number): number { return amount * (1 + 0.02 * cast.spirit + cast.bonus); }

function applyCasts(state: RealmState): void {
    const ordered = [...state.casts].sort((a, b) => (a.side === b.side ? a.slot - b.slot : a.side === "player" ? -1 : 1));
    for (const cast of ordered) {
        const unit = unitOf(state, cast.side);
        const foe = unitOf(state, other(cast.side));
        const def = cast.def;
        if (def.kind === "cleansePoison") unit.statuses = unit.statuses.filter(row => !(row.group === "poison" && row.cleansable));
        if (def.kind === "dispelDebuff") removeBest(unit, "debuff");
        if (def.kind === "dispelBuff") removeBest(foe, "buff");
    }
    for (const cast of ordered) {
        const unit = unitOf(state, cast.side);
        const def = cast.def;
        if (def.kind === "edge") armEdge(unit, state.stepIndex + Math.round((def.duration ?? 6) * 100), def.amount ?? 28);
        if (EMBER_IDS.has(def.id) && has(unit, "WT08")) { unit.emberArmed = true; unit.emberUntil = state.stepIndex + 600; reveal(unit, "WT08"); }
        if (has(unit, "AT02")) { refreshTrait(state, unit, "合律", "speed", 2, state.stepIndex + 300); reveal(unit, "AT02"); }
        if (def.kind === "stat" || def.kind === "payStat") putStat(state, unitOf(state, def.amount != null && def.amount < 0 ? other(cast.side) : cast.side), def);
    }
    for (const cast of ordered) {
        const unit = unitOf(state, cast.side);
        const def = cast.def;
        if (def.kind === "shield") {
            const amount = scale(cast, def.amount ?? 0);
            const until = state.stepIndex + Math.round((def.duration ?? 6) * 100);
            addShield(state, unit, amount, until, def.id, "talisman");
            if (has(unit, "DT02") && def.id === "F027") { addShield(state, unit, 8, until, "DT02", "huijia"); reveal(unit, "DT02"); }
        }
        if (PAY_SHIELD_IDS.has(def.id) && has(unit, "DT07")) {
            addShield(state, unit, cast.pay, state.stepIndex + 600, "DT07", "xuesi");
            reveal(unit, "DT07");
        }
        if (def.kind === "rock") unit.rock = { untilStep: state.stepIndex + Math.round((def.duration ?? 5) * 100), ratio: def.ratio ?? 0.7, cap: def.cap ?? 65 };
    }
    for (const cast of ordered) {
        const unit = unitOf(state, cast.side);
        const def = cast.def;
        if (def.kind === "progress") {
            unit.progress += Math.round((def.amount ?? 0) * PROG_SCALE);
            if (unit.progress >= PROG_SCALE) {
                unit.progress -= PROG_SCALE;
                state.basics.push({ side: unit.side, nth: unit.basicCount + 1, created: state.seq++ });
            }
        }
        scheduleOffense(state, cast);
    }
    for (const unit of [state.player, state.enemy]) if (unit.templateId === "B002" && unit.phase === 2) maybeThorn(state, unit);
    if (state.enemy.flags.vineDue) { applyDot(state, state.player, "寄生毒藤", "poison", 8, 6, true); state.enemy.flags.vineDue = false; }
    if (state.enemy.flags.rootDue) { putDebuff(state, state.player, "盘根错节", "speed", -5, 800, true); state.enemy.flags.rootDue = false; }
    if (state.enemy.templateId === "E002" && state.stepIndex >= 1200 && (state.stepIndex - 1200) % 1200 === 0) {
        addShield(state, state.enemy, 40, state.stepIndex + 800, "凝岩", "ningyan");
    }
    state.casts = [];
}

function scheduleOffense(state: RealmState, cast: PlannedCast): void {
    const def = cast.def;
    const from = cast.side;
    const to = other(from);
    const make = (raw: number, delay: number, segment: number, extra: Partial<HitInst> = {}) => {
        queueHit(state, { ...blankHit(state.stepIndex + Math.round(delay * 100), def.id, from, to, raw, "spell", segment), castIndex: cast.castIndex, direct: def.direct, ...extra });
    };
    if (def.kind === "hit" || def.kind === "payHit") make(scale(cast, def.amount ?? 0), def.delay ?? 0, 1, { pierce: def.pierce ?? 0 });
    if (def.kind === "multi") (def.hits ?? []).forEach((hit, index) => make(scale(cast, hit.amount), hit.delay, index + 1));
    if (def.kind === "speedHit") {
        const faster = currentStats(state, unitOf(state, from)).speed > currentStats(state, unitOf(state, to)).speed;
        make(scale(cast, faster ? (def.alt ?? def.amount ?? 0) : (def.amount ?? 0)), 0, 1);
    }
    if (def.kind === "execute") {
        const foe = unitOf(state, to);
        const amount = foe.maxHp > 0 && foe.hp / foe.maxHp <= 0.3 ? (def.alt ?? 55) : (def.amount ?? 25);
        make(scale(cast, amount), 0, 1);
    }
    if (def.kind === "shred") make(scale(cast, def.amount ?? 0), 0, 1, { shred: def.shred ?? 0 });
    if (def.kind === "poison" || def.kind === "burn") applyDot(state, unitOf(state, to), def.name, def.kind, scale(cast, def.amount ?? 0), def.ticks ?? 1, true, def.id);
    if (def.kind === "heal" && def.delay) state.hits.push(blankHit(state.stepIndex + Math.round(def.delay * 100), def.id, from, from, scale(cast, def.amount ?? 0), "dot")); 
    if (def.kind === "heal" && !def.delay) heal(state, unitOf(state, from), scale(cast, def.amount ?? 0), def.id);
    if (def.kind === "hot") applyDot(state, unitOf(state, from), def.name, "hot", scale(cast, def.amount ?? 0), def.ticks ?? 1, false, def.id);
}

function armEdge(unit: CombatUnit, until: number, _amount: number): void { unit.edgeArmed = true; unit.edgeUntil = until; }

function refreshTrait(state: RealmState, unit: CombatUnit, name: string, stat: CombatStat, value: number, until: number): void {
    const found = unit.statuses.find(row => row.group === "trait" && row.name === name);
    if (found) { found.untilStep = until; found.value = value; return; }
    unit.statuses.push({ uid: state.uid++, name, group: "trait", stat, value, untilStep: until, dispellable: false, cleansable: false, created: state.stepIndex, sourceId: name });
}

function putStat(state: RealmState, target: CombatUnit, def: TalismanDef): void {
    if (!def.stat || def.amount == null) return;
    const group = def.amount < 0 ? "debuff" : "buff";
    const name = def.name;
    const until = state.stepIndex + Math.round((def.duration ?? 0) * 100);
    const found = target.statuses.find(row => row.name === name && row.group === group);
    if (found) { found.untilStep = until; found.value = def.amount; return; }
    target.statuses.push({ uid: state.uid++, name, group, stat: def.stat, value: def.amount, untilStep: until, dispellable: true, cleansable: group === "debuff", created: state.stepIndex, sourceId: def.id });
}

function putDebuff(state: RealmState, target: CombatUnit, name: string, stat: CombatStat, value: number, duration: number, cleansable: boolean): void {
    const found = target.statuses.find(row => row.name === name);
    const until = state.stepIndex + duration;
    if (found) { found.untilStep = until; return; }
    target.statuses.push({ uid: state.uid++, name, group: "debuff", stat, value, untilStep: until, dispellable: true, cleansable, created: state.stepIndex, sourceId: name });
}

function applyDot(state: RealmState, target: CombatUnit, name: string, group: "poison" | "burn" | "hot", raw: number, ticks: number, cleansable: boolean, source = name): void {
    target.statuses.push({
        uid: state.uid++, name, group, value: raw, untilStep: state.stepIndex + ticks * 100, nextTick: state.stepIndex + 100,
        ticksLeft: ticks, tickRaw: raw, dispellable: false, cleansable, created: state.seq++, sourceId: source,
    });
}

function bestStatus(unit: CombatUnit, group: "buff" | "debuff"): StatusInst | undefined {
    const rows = unit.statuses.filter(row => row.group === group && (group === "debuff" ? row.cleansable : row.dispellable));
    rows.sort((a, b) => (b.untilStep - b.created) - (a.untilStep - a.created) || a.created - b.created);
    return rows[0];
}

function removeBest(unit: CombatUnit, group: "buff" | "debuff"): void {
    const row = bestStatus(unit, group);
    if (!row) return;
    unit.statuses = unit.statuses.filter(item => item !== row);
}

function heal(state: RealmState, unit: CombatUnit, amount: number, source: string): number {
    const missing = Math.max(0, unit.maxHp - unit.hp);
    const actual = Math.min(missing, Math.max(0, amount));
    unit.hp += actual;
    unit.overheal += Math.max(0, amount - actual);
    unit.minHp = Math.min(unit.minHp, unit.hp);
    if (actual > 0 && state.enemy.templateId === "B002" && unit.side === "player" && !state.enemy.flags.final) {
        state.enemy.vitality = Math.min(100, state.enemy.vitality + actual * 0.3);
    }
    log(state, { from: unit.side, to: unit.side, sourceId: source, heal: actual, raw: amount, hp: unit.hp, note: "治疗" });
    return actual;
}

function applyHeals(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) {
        for (const status of [...unit.statuses]) {
            if (status.group === "hot" && status.nextTick === state.stepIndex && (status.ticksLeft ?? 0) > 0) {
                heal(state, unit, status.tickRaw ?? 0, status.sourceId);
                status.ticksLeft = (status.ticksLeft ?? 1) - 1;
                status.nextTick = (status.nextTick ?? 0) + 100;
            }
        }
    }
    const due = state.hits.filter(hit => hit.step === state.stepIndex && hit.sourceId && hit.from === hit.to && hit.kind === "dot");
    for (const hit of due) heal(state, unitOf(state, hit.to), hit.raw, hit.sourceId);
    state.hits = state.hits.filter(hit => !(hit.step === state.stepIndex && hit.from === hit.to && hit.kind === "dot"));
}

function collect(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) {
        const stats = currentStats(state, unit);
        state.snap[unit.side] = { stats, hp: unit.hp, ratio: unit.maxHp > 0 ? unit.hp / unit.maxHp : 0 };
    }
    const ready = state.basics.splice(0, state.basics.length);
    for (const basic of ready) {
        const attacker = unitOf(state, basic.side);
        const defender = unitOf(state, other(basic.side));
        if (attacker.hp <= 0) continue;
        state.hits.push(buildBasic(state, attacker, defender, basic));
    }
    for (const unit of [state.player, state.enemy]) {
        for (const status of unit.statuses) {
            if ((status.group === "poison" || status.group === "burn") && status.nextTick === state.stepIndex && (status.ticksLeft ?? 0) > 0) {
                state.hits.push(blankHit(state.stepIndex, status.sourceId, other(unit.side), unit.side, status.tickRaw ?? 0, "dot"));
                status.ticksLeft = (status.ticksLeft ?? 1) - 1;
                status.nextTick = (status.nextTick ?? 0) + 100;
            }
        }
    }
}

function buildBasic(state: RealmState, attacker: CombatUnit, defender: CombatUnit, order: BasicOrder): HitInst {
    const stats = state.snap[attacker.side].stats;
    const target = state.snap[defender.side];
    let raw = stats.atk;
    let pierce = 0;
    let pct = 0;
    let sunder = false;
    if (attacker.templateId === "B001" && order.nth % 4 === 0) {
        raw = stats.atk * 1.6;
        sunder = true;
    } else {
        if (attacker.edgeArmed && state.stepIndex <= attacker.edgeUntil) { raw += 28; attacker.edgeArmed = false; reveal(attacker, "F006"); }
        if (attacker.emberArmed && state.stepIndex <= attacker.emberUntil) { raw += 10; attacker.emberArmed = false; reveal(attacker, "WT08"); }
        if (has(attacker, "DT06")) { raw += stats.armor * 0.15; reveal(attacker, "DT06"); }
        if (has(attacker, "WT02") && state.snap[attacker.side].ratio <= 0.4) { pct += 0.25; reveal(attacker, "WT02"); }
        if (has(attacker, "WT03") && order.nth % 4 === 0) { pct += 0.4; reveal(attacker, "WT03"); }
        if (has(attacker, "WT05") && target.ratio <= 0.3) { pct += 0.3; reveal(attacker, "WT05"); }
        if (has(attacker, "WT06") && defender.statuses.some(row => row.group === "poison" || row.group === "burn")) { pct += 0.18; reveal(attacker, "WT06"); }
        if (attacker.templateId === "E001" && order.nth % 4 === 0) raw += 12;
        if (has(attacker, "WT07")) { pierce = 0.2; reveal(attacker, "WT07"); }
        raw *= 1 + pct;
    }
    return { step: state.stepIndex, sourceId: sunder ? "碎岩拳" : "普攻", from: attacker.side, to: defender.side, raw, kind: "attack", direct: true, pierce, segment: 1, castIndex: 0, created: order.created, basic: true, shred: 0, sunder, life: 0, shield: 0, reduced: 0 };
}

function mitigate(state: RealmState): void {
    const due = state.hits.filter(hit => hit.step === state.stepIndex && hit.from !== hit.to);
    state.hits = state.hits.filter(hit => hit.step !== state.stepIndex || hit.from === hit.to);
    due.sort((a, b) => (a.kind === b.kind ? a.created - b.created || a.segment - b.segment : (a.kind === "spell" ? 0 : a.kind === "attack" ? 1 : 2) - (b.kind === "spell" ? 0 : b.kind === "attack" ? 1 : 2)));
    const budget: Record<Side, number> = { player: Math.max(0, state.player.hp), enemy: Math.max(0, state.enemy.hp) };
    for (const hit of due) {
        const defender = unitOf(state, hit.to);
        const armor = state.snap[hit.to].stats.armor * (1 - hit.pierce);
        let damage = hit.kind === "dot" ? hit.raw : hit.raw * 50 / (50 + Math.max(0, armor));
        if (hit.shred > 0) {
            const shredded = absorb(defender, Math.min(hit.shred, shieldTotal(defender)));
            hit.shield += shredded;
        }
        if (hit.direct && hit.kind !== "dot" && defender.rock && state.stepIndex <= defender.rock.untilStep) {
            const cut = Math.min(damage * defender.rock.ratio, defender.rock.cap);
            damage -= cut;
            hit.reduced += cut;
            defender.rock = null;
        }
        const afterArmor = hit.kind === "dot" ? hit.raw * 50 / (50 + Math.max(0, armor)) : damage;
        const reducedByArmor = Math.max(0, hit.raw - (hit.kind === "dot" ? afterArmor : hit.raw * 50 / (50 + Math.max(0, armor))));
        hit.reduced += reducedByArmor;
        const rest = Math.max(0, (hit.kind === "dot" ? afterArmor : damage));
        const taken = absorb(defender, rest);
        hit.shield += taken;
        const life = Math.min(budget[hit.to], Math.max(0, rest - taken));
        budget[hit.to] -= life;
        hit.life = life;
        log(state, { from: hit.from, to: hit.to, sourceId: hit.sourceId, castIndex: hit.castIndex, segment: hit.segment, raw: hit.raw, reduced: hit.reduced, shield: hit.shield, life: hit.life, hp: budget[hit.to], note: hit.kind });
        state.hits.push({ ...hit, step: -1 });
    }
    state.pending = due;
}

function shieldTotal(unit: CombatUnit): number { return unit.shields.reduce((sum, row) => sum + Math.max(0, row.amount), 0); }

function absorb(unit: CombatUnit, amount: number): number {
    let left = Math.max(0, amount);
    const layers = unit.shields.filter(row => row.amount > 0).sort((a, b) => {
        const ap = a.untilStep == null ? Number.POSITIVE_INFINITY : a.untilStep;
        const bp = b.untilStep == null ? Number.POSITIVE_INFINITY : b.untilStep;
        return ap === bp ? a.created - b.created : ap - bp;
    });
    let taken = 0;
    for (const layer of layers) {
        if (left <= 0) break;
        const use = Math.min(layer.amount, left);
        layer.amount -= use;
        left -= use;
        taken += use;
    }
    return taken;
}

function commit(state: RealmState): void {
    const due = state.pending;
    for (const hit of due) {
        const defender = unitOf(state, hit.to);
        defender.hp = Math.max(0, defender.hp - hit.life);
        defender.minHp = Math.min(defender.minHp, defender.hp);
        if (defender.charge && hit.life > 0) defender.charge.damageTaken += hit.life;
        const attacker = unitOf(state, hit.from);
        if (hit.basic && attacker.templateId === "B002" && hit.life > 0 && !attacker.flags.final) {
            attacker.vitality = Math.min(100, attacker.vitality + 5);
        }
        if (hit.sourceId === "寄生毒藤" && defender.side === "player" && hit.life > 0 && state.enemy.templateId === "B002" && !state.enemy.flags.final) {
            state.enemy.vitality = Math.min(100, state.enemy.vitality + 3);
        }
    }
    for (const hit of due) {
        if (!hit.basic || hit.life <= 0) continue;
        const defender = unitOf(state, hit.to);
        const attacker = unitOf(state, hit.from);
        if (!has(defender, "DT05")) continue;
        reveal(defender, "DT05");
        const counter = hit.life * 0.2;
        const absorbed = absorb(attacker, counter);
        const life = Math.min(attacker.hp, Math.max(0, counter - absorbed));
        attacker.hp = Math.max(0, attacker.hp - life);
        attacker.minHp = Math.min(attacker.minHp, attacker.hp);
        if (attacker.charge && life > 0) attacker.charge.damageTaken += life;
        log(state, { from: defender.side, to: attacker.side, sourceId: "反震", raw: counter, shield: absorbed, life, hp: attacker.hp, note: "counter" });
    }
}

function follow(state: RealmState): void {
    const due = state.pending;
    const alive = [state.player, state.enemy].filter(unit => unit.hp > 0);
    for (const unit of [state.player, state.enemy]) {
        const basics = due.filter(hit => hit.basic && hit.from === unit.side);
        if (unit.hp > 0 && has(unit, "WT01")) {
            const gain = basics.reduce((sum, hit) => sum + hit.life, 0) * REALM_RULE.drinkPercent / 100;
            if (gain > 0) { heal(state, unit, gain, "WT01"); reveal(unit, "WT01"); }
        }
        if (unit.hp > 0 && unit.templateId === "B002" && !unit.flags.final) {
            const drained = basics.reduce((sum, hit) => sum + hit.life, 0) * (unit.phase >= 2 ? 0.4 : 0.3);
            if (drained > 0) heal(state, unit, drained, "根须汲取");
        }
        if (basics.length > 0) {
            unit.basicCount += basics.length;
            if (has(unit, "WT04") && unit.diefeng < 5) { unit.diefeng = Math.min(5, unit.diefeng + basics.length); reveal(unit, "WT04"); }
            if (has(unit, "AT06") && !unit.cangfengReady) unit.cangfeng += basics.length;
            if (unit.cangfeng >= 3) { unit.cangfengReady = true; unit.cangfeng = 3; }
            if (unit.templateId === "M005" && unit.basicCount > 0 && unit.basicCount % 3 === 0) applyDot(state, unitOf(state, other(unit.side)), "毒牙", "poison", 6, 6, true);
            if (unit.templateId === "B001" && !rageHalted(state, unit)) unit.rage = Math.min(10000, unit.rage + 500 * basics.length);
        }
        for (const hit of basics) if (hit.sunder && unitOf(state, hit.to).hp > 0) putDebuff(state, unitOf(state, hit.to), "碎甲", "armor", -8, 600, true);
    }
    for (const unit of [state.player, state.enemy]) {
        if (unit.charge && state.stepIndex === unit.charge.untilStep) finishCharge(state, unit);
        if (unit.flags.heavyEnd === state.stepIndex) {
            unit.rage = 0;
            startExhaust(unit, state.stepIndex, Number(unit.flags.heavyExhaust || 500));
            unit.charge = null;
        }
    }
    if (alive.length === 2) {
        bossThresholds(state, state.enemy);
        eliteThresholds(state, state.enemy);
    }
    state.pending = [];
}

function startExhaust(unit: CombatUnit, step: number, duration: number): void {
    unit.flags.exhausting = true;
    unit.exhaustStart = step;
    unit.exhaustUntil = step + duration;
}

function finishCharge(state: RealmState, unit: CombatUnit): void {
    const charge = unit.charge;
    if (!charge || charge.kind === "heavy" || charge.kind === "fox") { if (charge?.kind !== "heavy") unit.charge = null; return; }
    const broken = charge.threshold != null && charge.damageTaken >= charge.threshold - 1e-9;
    if (charge.kind === "regen") {
        if (broken || unit.hp <= 0) state.challenges.regenInterrupted = true;
        else if (unit.hp > 0) { heal(state, unit, unit.phase >= 2 ? 80 : 65, "回生术"); unit.flags.regenDone = Number(unit.flags.regenDone || 0) + 1; }
        unit.regenReady = state.stepIndex + 1500;
    } else if (charge.kind === "spring") {
        if (broken || unit.hp <= 0) state.challenges.springInterrupted = true;
        else if (unit.hp > 0) heal(state, unit, 70 + 2 * Number(unit.flags.lockedVitality || 0), "枯木逢春");
        enterFinal(state, unit);
    }
    unit.charge = null;
}

function eliteThresholds(state: RealmState, unit: CombatUnit): void {
    if (unit.hp <= 0) return;
    const ratio = unit.hp / unit.maxHp;
    if (unit.templateId === "E001" && !unit.flags.enraged && ratio <= 0.4) {
        unit.flags.enraged = true;
        unit.statuses.push({ uid: state.uid++, name: "狂暴", group: "buff", value: 8, extra: [{ stat: "atk", value: 8 }, { stat: "speed", value: 5 }], untilStep: state.stepIndex + 1000, dispellable: true, cleansable: false, created: state.stepIndex, sourceId: "狂暴" });
    }
    if (unit.templateId === "E003" && !unit.flags.burned && ratio <= 0.5) {
        unit.flags.burned = true;
        applyDot(state, unitOf(state, other(unit.side)), "焚身", "burn", 6, 5, true);
    }
}

function bossThresholds(state: RealmState, unit: CombatUnit): void {
    if (unit.hp <= 0) return;
    const ratio = unit.hp / unit.maxHp;
    if (unit.templateId === "B001") {
        if (!unit.flags.dipaiEntered && ratio <= 0.7) enterDipai(state, unit);
        if (unit.flags.dipai && state.stepIndex === unit.dipaiUntil) resolveDipai(state, unit);
        if (!unit.flags.blood && ratio <= 0.3) {
            unit.flags.blood = true;
            unit.phase = 3;
            unit.phaseBase = { atk: 28, armor: 5, speed: 13 };
            unit.rockBonus = false;
        }
    } else if (unit.templateId === "B002") {
        if (!unit.flags.parasite && ratio <= 0.65) {
            unit.flags.parasite = true;
            unit.phase = 2;
            unit.flags.nourishUntil = state.stepIndex + 800;
        }
        if (unit.flags.nourishUntil && state.stepIndex <= Number(unit.flags.nourishUntil) && state.stepIndex > 0 && state.stepIndex % 100 === 0) {
            unit.vitality = Math.min(100, unit.vitality + 6);
        }
        if (!unit.flags.springUsed && ratio <= 0.3 && !unit.flags.final) {
            unit.flags.springUsed = true;
            unit.flags.lockedVitality = unit.vitality;
            unit.vitality = 0;
            unit.charge = { id: "spring", untilStep: state.stepIndex + 600, armorZero: true, pauseAttack: true, pauseRage: false, damageTaken: 0, threshold: 120, kind: "spring", started: state.stepIndex };
        }
        if (unit.phase < 3 && !unit.charge && state.stepIndex >= unit.regenReady && unit.vitality >= 50 && ratio <= 0.85) {
            unit.vitality -= 50;
            unit.charge = { id: "regen", untilStep: state.stepIndex + 300, armorZero: true, pauseAttack: true, pauseRage: false, damageTaken: 0, threshold: 60, kind: "regen", started: state.stepIndex };
            unit.flags.regenStarted = state.stepIndex;
        }
    } else if (unit.templateId === "B003") {
        if (unit.setIndex < 1 && ratio < 0.65) switchSet(state, unit, 1);
        if (unit.setIndex < 2 && ratio < 0.3) switchSet(state, unit, 2);
    }
}

function enterDipai(state: RealmState, unit: CombatUnit): void {
    unit.flags.dipaiEntered = true;
    unit.flags.dipai = true;
    unit.phase = 2;
    unit.rockBonus = false;
    unit.dipaiUntil = state.stepIndex + 600;
    addShield(state, unit, 100, null, "地脉归元", "guiyuan");
    unit.flags.nextRock = state.stepIndex + 1200;
}

function resolveDipai(state: RealmState, unit: CombatUnit): void {
    const shield = unit.shields.find(row => row.tag === "guiyuan");
    const broken = !shield || shield.amount <= 1e-9;
    unit.flags.dipai = false;
    if (unit.hp <= 0) return;
    if (broken) {
        startExhaust(unit, state.stepIndex, 500);
        state.challenges.dipaiBroken = true;
        log(state, { to: unit.side, sourceId: "地脉归元", note: "打断力竭", hp: unit.hp });
    } else {
        heal(state, unit, 80, "地脉归元");
        state.challenges.dipaiBroken = false;
    }
}

function enterFinal(state: RealmState, unit: CombatUnit): void {
    unit.flags.final = true;
    unit.phase = 3;
    unit.phaseBase = { atk: 22, armor: 8, speed: 10 };
    unit.flags.nextBranch = state.stepIndex + 800;
}

function switchSet(state: RealmState, unit: CombatUnit, index: number): void {
    if (!unit.sets || !unit.sets[index]) return;
    unit.setIndex = index;
    unit.slots = unit.sets[index].concat([null, null, null, null, null]).slice(0, 5);
    log(state, { from: unit.side, sourceId: "符匣切换", note: `第${index + 1}套`, raw: unit.publicCd / 100, hp: unit.hp });
}

function maybeThorn(state: RealmState, unit: CombatUnit): void {
    const recent = state.player.offensiveTimes.filter(step => step > state.stepIndex - 600).length;
    if (recent < 3 || state.stepIndex < unit.thornReady) return;
    if (unit.flags.regenStarted === state.stepIndex) return;
    unit.thornReady = state.stepIndex + 1800;
    putStat(state, unit, { id: "荆棘", name: "荆棘护体", element: "木", role: "增益", direct: false, kind: "stat", stat: "armor", amount: 25, duration: 5 });
}

function expire(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) {
        unit.statuses = unit.statuses.filter(row => row.untilStep > state.stepIndex && (row.ticksLeft == null || row.ticksLeft > 0 || row.group === "buff" || row.group === "debuff" || row.group === "trait"));
        unit.shields = unit.shields.filter(row => row.amount > 1e-9 && (row.untilStep == null || row.untilStep > state.stepIndex));
        if (unit.rock && unit.rock.untilStep <= state.stepIndex) unit.rock = null;
        if (unit.flags.exhausting && state.stepIndex >= unit.exhaustUntil) unit.flags.exhausting = false;
        if (unit.edgeArmed && state.stepIndex > unit.edgeUntil) unit.edgeArmed = false;
        if (unit.emberArmed && state.stepIndex > unit.emberUntil) unit.emberArmed = false;
    }
}

function conclude(state: RealmState): void {
    const playerDead = state.player.hp <= 0;
    const enemyDead = state.enemy.hp <= 0;
    if (playerDead && enemyDead) state.result = "mutual";
    else if (playerDead) state.result = "death";
    else if (enemyDead) {
        state.result = "kill";
        if (state.yangyuanReady && has(state.player, "DT04") && !state.player.flags.yangyuan) {
            heal(state, state.player, REALM_RULE.nurture, "DT04");
            state.player.flags.yangyuan = true;
            reveal(state.player, "DT04");
        }
    } else if (state.player.retreatDone && state.enemy.retreatDone) state.result = "retreat";
    else if (state.player.retreatDone) state.result = "retreat";
    else if (state.enemy.retreatDone) state.result = "repel";
}

function report(state: RealmState): RealmReport {
    const survived = state.result === "kill" || state.result === "repel" || state.result === "retreat";
    const gear = survived ? applyWear(state.player.gear, state.enemy.wear) : cloneGear(state.player.gear);
    const loot = countTalismans(state.enemy);
    const endHp = state.player.hp;
    return {
        version: state.version, strategy: state.strategy, result: state.result || "timeout", time: state.stepIndex / 100, step: state.stepIndex,
        playerHp: endHp, enemyHp: state.enemy.hp, minHp: state.player.minHp,
        netLoss: state.player.maxHp > 0 ? (state.player.startHp - endHp) / state.player.maxHp : 0,
        overheal: state.player.overheal, slots: cloneSlots(state.player.slots), gear, events: state.events,
        chargeReturnMove: state.result === "retreat", lootTalismans: state.result === "kill" ? loot : 0,
        challenges: { ...state.challenges, burnBloodUsed: state.enemy.burnBloodUsed, regenDone: Number(state.enemy.flags.regenDone || 0) },
        revealedTraits: [...state.enemy.revealedTraits], enemyPublicCd: state.enemy.publicCd / 100, playerPublicCd: state.player.publicCd / 100,
        snapshotGear: cloneGear(state.enemyGear),
    };
}

function countTalismans(unit: CombatUnit): number {
    const rows = unit.sets ? unit.sets.flat() : unit.slots.filter((row): row is TalismanSlot => !!row);
    return rows.reduce((sum, row) => sum + row.count, 0);
}

function decisionDue(unit: CombatUnit, step: number): boolean {
    const first = unit.rank === "boss" ? 50 : unit.rank === "elite" ? 100 : 150;
    const gap = unit.rank === "boss" ? 20 : unit.rank === "elite" ? 30 : 50;
    return step >= first && (step - first) % gap === 0;
}

function autoAct(state: RealmState, unit: CombatUnit): void {
    if (unit.acted || unit.retreatLeft >= 0 || !decisionDue(unit, state.stepIndex)) return;
    const foe = unitOf(state, other(unit.side));
    const choices = unit.slots.map((slot, index) => ({ slot, index })).filter(row => row.slot && castAllowed(state, unit.side, row.index).ok);
    if (choices.length === 0) return;
    const pick = (ids: string[]) => choices.find(row => ids.includes(row.slot!.talismanId));
    const dps = basicDps(state, foe, unit);
    const soon = dps > 0 && (unit.hp + shieldTotal(unit)) / dps < (unit.rank === "boss" ? 0.2 : unit.rank === "elite" ? 0.3 : 0.5);
    const ordered = soon ? ["F009", "F027", "F030", "F010", "F011"] : ["F012", "F018", "F009", "F010", "F011", "F030", "F027", "F028", "F036", "F015", "F005"];
    let chosen = ordered.map(id => pick([id])).find(Boolean);
    const lead = unit.maxHp > 0 && foe.maxHp > 0 && unit.hp / unit.maxHp >= foe.hp / foe.maxHp + 0.3;
    if (!chosen && !(unit.rank === "normal" && lead)) {
        const attacks = choices.filter(row => talismanById(row.slot!.talismanId).role === "攻伐");
        chosen = attacks[0];
    }
    if (chosen) tryCast(state, unit, chosen.index);
}

function basicDps(state: RealmState, attacker: CombatUnit, defender: CombatUnit): number {
    const a = currentStats(state, attacker);
    const d = currentStats(state, defender);
    return a.atk * (10 + a.speed) / 40 * 50 / (50 + d.armor);
}

export function publicCdLeft(unit: CombatUnit): number { return unit.publicCd / 100; }
export function skillCdLeft(unit: CombatUnit, id: string): number { return (unit.skillCd[id] ?? 0) / 100; }
export { NAKED, residentStats, applyWear, makeGear, B003_SETS };
