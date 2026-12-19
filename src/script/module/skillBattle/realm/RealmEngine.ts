/** 凡阶实时战斗内核。0.01 秒一步，同一步里按十步顺序结算。 */
import { B003_SETS, NAKED, REALM_RULE, TALISMANS, applyWear, b003Slots, enemyById, enemySkillOf, enemySkillsOf, emptySlots, makeGear, residentStats, rollCultivator, talismanById, wearAmount } from "./RealmCatalog";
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
    owner?: Side;
    copiedMax?: number;
    prairie?: boolean;
    /** 嫁祸转嫁过来的毒火，不会被再次转嫁。 */
    transferred?: boolean;
}

interface ShieldInst {
    uid: number;
    amount: number;
    untilStep: number | null;
    created: number;
    sourceId: string;
    tag: string;
    frozenUntil?: number;
    ridgeUsed?: boolean;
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
    ignoreShield?: boolean;
    executed?: boolean;
    sevenStar?: boolean;
    /** 金乌复制出来的那一份。 */
    echo?: boolean;
    /** 复制、虚符、时停等来源，不计入封禅法印。 */
    muteSeal?: boolean;
    /** 兵冢改目标后的敌方本体普攻：目标就是出手者自己。 */
    redirected?: boolean;
}

interface PlannedCast {
    side: Side;
    def: TalismanDef;
    spirit: number;
    bonus: number;
    castIndex: number;
    pay: number;
    slot: number;
    /** 本张攻伐符成功释放时记下的令旗增伤，没有则为 0。 */
    banner: number;
    mergeBonus?: number;
    echo?: boolean;
    virtualId?: string;
    blocked?: boolean;
    muteSeal?: boolean;
}

interface HighState {
    entryMax: number;
    sxUsed: boolean;
    merge?: { until: number; ids: string[] };
    overhealShield?: { until: number; left: number };
    xuanwu?: { until: number; left: number };
    shieldHalfUntil?: number;
    jianmu?: number;
    earthArmor?: number;
    earthOnce?: boolean;
    guMark?: { by: Side; cap: number };
    cangming?: boolean;
    vermilion?: boolean;
    vermilionUsed?: boolean;
    redirect?: { minRaw: number; maxRaw: number };
    buzhu?: { charges: number; cap: number; actionId?: string; used: number };
    sealed?: string;
    noBasic?: number;
    fruit?: number;
    fruitActions?: string[];
    mark?: { until: number; threshold: number };
    lifeLog?: Array<{ step: number; amount: number }>;
    altar?: { until: number; amount: number };
    seals?: number;
    sealProgress?: number;
    sealLast?: number;
    sealT?: number;
    sealAction?: string;
    sealGranted?: string;
    crow?: number;
    avatar?: { until: number; saved: AvatarSaved; virtual: string[]; used: boolean[] };
    /** 镇狱·核心招镇压：下一次施放延后 3 秒（until<0 表示到触发时再计算）并削弱该次 30%。 */
    suppress?: { key: string; until: number; weak: boolean };
    /** 被镇狱普通招整场封禁的固定招式键。 */
    sealedSkills?: string[];
    /** 被禁法截获后取消一次的固定招式键。 */
    stolenOnce?: string[];
}

interface AvatarSaved {
    hp: number;
    statuses: StatusInst[];
    shields: ShieldInst[];
    progress: number;
}

interface HiScript { step: number; kind: string; side: Side; amount?: number; data?: Record<string, number>; }

interface HistSnap { step: number; hp: number; shields: ShieldInst[]; statuses: StatusInst[]; }

function blankHigh(): HighState {
    return { entryMax: 0, sxUsed: false };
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
    /** 术法基准值 B：境界标准生命，与装备/临时生命上限无关。 */
    spellBase: number;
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
    edgeBonus: number;
    chargeEdge: { until: number; base: number; per: number; interval: number; cap: number; started: number } | null;
    weaken: { until: number; ratio: number; charges: number } | null;
    bee: { until: number; amount: number; charges: number; source: string } | null;
    reflect: { until: number; ratio: number; cap: number; used: number; source: string } | null;
    leech: { until: number; amount: number; charges: number; source: string } | null;
    flatGuard: { until: number; amount: number; charges: number } | null;
    overGuard: { until: number; threshold: number; cap: number; used: number } | null;
    drum: { until: number; bonuses: number[]; index: number } | null;
    sunder: { until: number; pierce: number; charges: number } | null;
    decoy: { until: number; cap: number; source: string } | null;
    banner: { until: number; ratio: number; charges: number } | null;
    dynamicArmor: { until: number; base: number; slope: number; cap: number } | null;
    hone: { until: number; bonus: number; pierce: number; charges: number } | null;
    parry: { until: number; ratio: number; cap: number; counter: number; source: string } | null;
    bloom: { until: number; heal: number; bonus: number; source: string; used: boolean } | null;
    beacon: { until: number; amount: number; ticks: number; source: string; used: boolean } | null;
    cocoon: { uid: number; heal: number; source: string; broken: boolean } | null;
    stake: { until: number; amount: number; charges: number; progress: number } | null;
    pauseUntil: number;
    controlFrom: number;
    controlUntil: number;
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
    hi: HighState;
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
    pulses: Array<{ step: number; side: Side; amount: number; duration: number; source: string }>;
    /** 判官符这类要等命中时再决定数值的延迟效果。 */
    scripts: Array<{ step: number; kind: "verdict"; from: Side; to: Side; source: string; normal: number; finish: number; shred: number; ratio: number; castIndex: number }>;
    /** 反戈成功后打回的一击。不走直接攻击，因此不会再触发反戈。 */
    counters: Array<{ from: Side; to: Side; raw: number; source: string }>;
    hiScripts: HiScript[];
    history: Record<Side, HistSnap[]>;
    voidUsed: boolean;
    /** 寒狱的时间冻结：时钟停在当前 stepIndex，逐步选完剩余单方行动。 */
    freeze?: { side: Side; left: number; ids: Array<string | null> };
    /** 大于 0 时一切有效战果都不计入封禅法印。 */
    muteSeal: number;
    /** 当前正在结算的根动作编号。 */
    actionKey?: string;
    /** 封禅印局开始时的敌方阶段，用于检测转阶段结束印局。 */
    sealPhase?: number;
    sealIndex?: number;
    /** 敌方上一次观测到的阶段与套数，用于转阶段时清掉剑痕、劫香和移劫记录。 */
    lastPhase: number;
    lastSet: number;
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
HEAL_IDS.add("L009");
HEAL_IDS.add("L010");
HEAL_IDS.add("L027");
HEAL_IDS.add("X006");
HEAL_IDS.add("X008");
HEAL_IDS.add("X010");
HEAL_IDS.add("X012");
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
    if (unit.hi.jianmu) trait.atk = (trait.atk ?? 0) + unit.hi.jianmu;
    if (unit.hi.earthArmor) trait.armor = (trait.armor ?? 0) + unit.hi.earthArmor;
    const ward = unit.dynamicArmor;
    if (ward && state.stepIndex <= ward.until && unit.maxHp > 0) {
        const missing = Math.max(0, Math.min(1, 1 - unit.hp / unit.maxHp));
        const extra = Math.round(ward.base + ward.slope * missing);
        trait.armor = (trait.armor ?? 0) + Math.max(ward.base, Math.min(ward.cap, extra));
    }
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
        resident: emptyStats(NAKED), hp: NAKED.hp, maxHp: NAKED.hp, startHp: NAKED.hp, spellBase: 0, progress: 0,
        slots: emptySlots(), sets: null, setIndex: 0, publicCd: 0, skillCd: {}, statuses: [], shields: [], rock: null,
        traits: [], revealedTraits: [], attackPaused: false, retreatLeft: -1, retreatUsed: false, retreatDone: false,
        basicCount: 0, castCount: 0, diefeng: 0, edgeUntil: -1, edgeArmed: false, emberUntil: -1, emberArmed: false,
        edgeBonus: 0, chargeEdge: null, weaken: null, bee: null, reflect: null, leech: null, flatGuard: null, overGuard: null,
        drum: null, sunder: null, decoy: null, banner: null, dynamicArmor: null, pauseUntil: -1, controlFrom: 0, controlUntil: 0,
        hone: null, parry: null, bloom: null, beacon: null, cocoon: null, stake: null,
        cangfeng: 0, cangfengReady: false, jieyongUsed: false, lastCastStep: 0, acted: false, overheal: 0, minHp: NAKED.hp,
        xiMing: false, phase: 1, phaseBase: null, rage: 0, vitality: 0, charge: null, exhaustStart: -1, exhaustUntil: -1,
        dipaiUntil: -1, rockBonus: false, flags: {}, regenReady: 0, thornReady: 0, nextSkill: {}, wear: 0, gear: [],
        burnBloodUsed: 0, offensiveTimes: [], hi: blankHigh(),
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
    unit.hi.entryMax = unit.maxHp;
    unit.spellBase = Math.max(1, setup?.spellBase ?? (REALM_RULE.spellBase > 0 ? REALM_RULE.spellBase : unit.maxHp));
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
        result: "", player, enemy, events: [], commands: (setup.commands ?? []).map(row => ({ ...row })), hits: (setup.scheduled ?? []).map(hit => normalizeScheduled(hit)),
        basics: [], casts: [], autoEnemy: setup.autoEnemy !== false, autoPlayer: !!setup.autoPlayer,
        yangyuanReady: setup.yangyuanReady !== false, snap: { player: { stats: player.resident, hp: player.hp, ratio: 1 }, enemy: { stats: enemy.resident, hp: enemy.hp, ratio: 1 } },
        challenges: {}, enemyGear: cloneGear(enemy.gear), enemySlots: cloneSlots(enemy.slots),
        pending: [], pulses: [],
        scripts: [], counters: [], hiScripts: [], history: { player: [], enemy: [] }, voidUsed: false, muteSeal: 0,
        lastPhase: enemy.phase, lastSet: enemy.setIndex,
    };
    if (!enemySetup.phase) opening(state);
    else preset(state, enemySetup.phase);
    state.lastPhase = enemy.phase;
    state.lastSet = enemy.setIndex;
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

function addShield(state: RealmState | null, unit: CombatUnit, amount: number, until: number | null, source: string, tag: string): ShieldInst | null {
    if (amount <= 0) return null;
    const halved = !!state && unit.hi.shieldHalfUntil != null && state.stepIndex <= unit.hi.shieldHalfUntil && tag === "talisman";
    const value = halved ? Math.floor(amount / 2) : amount;
    if (value <= 0) return null;
    const uid = state ? state.uid++ : unit.shields.length + 1;
    const row: ShieldInst = { uid, amount: value, untilStep: until, created: state ? state.stepIndex : 0, sourceId: source, tag };
    unit.shields.push(row);
    return row;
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
    if (state.freeze && state.freeze.left > 0) { frozenTick(state); recordHistory(state); return; }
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
    recordHistory(state);
    // 寒狱时停：本步已推进过正常时间，冻结步留在同一个 stepIndex 上逐步结算，不重复推进。
    if (!state.result && !(state.freeze && state.freeze.left > 0)) state.stepIndex += 1;
}

/** 寒狱的时间冻结：时钟不动，只结算一步单方行动（实物符或带 20%H 的本体普攻）。 */
function frozenTick(state: RealmState): void {
    const freeze = state.freeze;
    if (!freeze) return;
    const unit = unitOf(state, freeze.side);
    state.phase = 3;
    const command = freeze.side === "player"
        ? state.commands.find(row => !row.used && row.type === "cast" && toStep(row.at) <= state.stepIndex)
        : undefined;
    if (command) command.used = true;
    const slot = command?.slot;
    const skip = !!command && slot === -1;
    state.muteSeal += 1;
    let used = false;
    if (unit.hp > 0 && !skip && slot != null && freezeAllowed(state, freeze.side, slot).ok) {
        const bound = unit.slots[slot]!;
        bound.count -= 1;
        bound.revealed = true;
        instantCastByDef(state, unit, bound.talismanId, slot);
        used = true;
    }
    if (unit.hp > 0 && !skip && !used) {
        const raw = currentStats(state, unit).atk + bPct(unit, 20);
        const hit = blankHit(state.stepIndex, "T008", freeze.side, other(freeze.side), raw, "attack", 1);
        hit.basic = true; hit.direct = true; hit.castIndex = state.seq++;
        hit.muteSeal = true;
        queueHit(state, hit);
    }
    state.phase = 6; mitigate(state);
    state.phase = 7; commit(state);
    state.pending = [];
    state.muteSeal = Math.max(0, state.muteSeal - 1);
    state.phase = 10; conclude(state);
    freeze.left -= 1;
    if (freeze.left <= 0) {
        state.freeze = undefined;
        if (!state.result) state.stepIndex += 1;
    }
}

function unitOf(state: RealmState, side: Side): CombatUnit { return side === "player" ? state.player : state.enemy; }

function attackHalted(state: RealmState, unit: CombatUnit): boolean {
    if (unit.hp <= 0 || unit.attackPaused || unit.retreatLeft >= 0) return true;
    if (unit.pauseUntil >= 0 && state.stepIndex <= unit.pauseUntil) return true;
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
            if (unit.rage >= 10000 && !unit.charge && !unit.flags.dipai && !(unit.flags.exhausting && state.stepIndex <= unit.exhaustUntil) &&
                scriptBlockedUntil(state, unit, "heavy") === 0) startHeavy(state, unit);
        }
    }
    timeline(state);
}

function startHeavy(state: RealmState, unit: CombatUnit): void {
    const doubled = unit.phase >= 3;
    const until = state.stepIndex + (doubled ? 450 : 300);
    // 镇狱·核心招镇压：仅该次数值降低 30%，用后清除。
    const factor = takeSuppressWeak(unit, "heavy") ? 0.7 : 1;
    const scaled = (raw: number) => Math.floor(raw * factor + 1e-9);
    unit.charge = { id: "heavy", untilStep: until, armorZero: false, pauseAttack: true, pauseRage: true, damageTaken: 0, kind: "heavy", started: state.stepIndex };
    queueHit(state, { step: state.stepIndex + 300, sourceId: doubled ? "震地一" : "震怒重击", from: "enemy", to: "player", raw: scaled(doubled ? 55 : 100), kind: "spell", direct: true, pierce: 0, segment: 1, castIndex: 0, created: state.seq++, basic: false, shred: 0, sunder: false, life: 0, shield: 0, reduced: 0 });
    if (doubled) queueHit(state, { step: state.stepIndex + 450, sourceId: "震地二", from: "enemy", to: "player", raw: scaled(75), kind: "spell", direct: true, pierce: 0, segment: 2, castIndex: 0, created: state.seq++, basic: false, shred: 0, sunder: false, life: 0, shield: 0, reduced: 0 });
    unit.flags.heavyEnd = until;
    unit.flags.heavyExhaust = doubled ? 300 : 500;
}

/* ---------- 敌人招式封印分级（镇狱）与夺术映射（禁法） ---------- */
const SCRIPT_HIT_SOURCES: Record<string, string[]> = {
    heavy: ["震怒重击", "震地一", "震地二"], rock: ["落岩"], branch: ["枯枝乱舞"], foxfire: ["妖火术"],
};
function activeEnemyScript(unit: CombatUnit, key: string): boolean {
    switch (key) {
        case "heavy": return unit.templateId === "B001";
        case "rock": return unit.templateId === "B001" && !!unit.flags.dipaiEntered && !unit.flags.blood;
        case "vine": case "root": return unit.templateId === "B002" && !unit.flags.final;
        case "regen": return unit.templateId === "B002" && !unit.flags.final && unit.phase < 3;
        case "spring": return unit.templateId === "B002" && !unit.flags.final;
        case "branch": return unit.templateId === "B002" && !!unit.flags.final;
        case "foxfire": return unit.templateId === "E003";
        default: return false;
    }
}
function isScriptSealed(unit: CombatUnit, key: string): boolean {
    return !!unit.hi.sealedSkills && unit.hi.sealedSkills.includes(key);
}
function isChargingScript(unit: CombatUnit, key: string): boolean {
    if (key === "heavy") return unit.charge?.kind === "heavy";
    if (key === "regen" || key === "spring") return unit.charge?.kind === key;
    if (key === "foxfire") return unit.charge?.kind === "fox";
    return false;
}
function removeScriptHits(state: RealmState, foe: CombatUnit, key: string): void {
    const names = SCRIPT_HIT_SOURCES[key];
    if (!names) return;
    state.hits = state.hits.filter(hit => !(hit.from === foe.side && names.includes(hit.sourceId)));
}
function interruptScript(state: RealmState, foe: CombatUnit, key: string): void {
    if (isChargingScript(foe, key)) foe.charge = null;
    if (key === "spring") foe.flags.springUsed = false;
    if (key === "regen") foe.regenReady = state.stepIndex + 300;
    removeScriptHits(state, foe, key);
}
/** 镇压未触发前先挂起；首次触发时再顺延 3 秒，并保留一次 30% 削弱。 */
function scriptBlockedUntil(state: RealmState, unit: CombatUnit, key: string): number {
    const row = unit.hi.suppress;
    if (!row || row.key !== key || !row.weak) return 0;
    if (row.until < 0) row.until = state.stepIndex + 300;
    return row.until > state.stepIndex ? row.until : 0;
}
function takeSuppressWeak(unit: CombatUnit, key: string): boolean {
    const row = unit.hi.suppress;
    if (row && row.key === key && row.weak) {
        unit.hi.suppress = undefined;
        return true;
    }
    return false;
}
function suppressScript(state: RealmState, foe: CombatUnit, key: string): void {
    const charging = isChargingScript(foe, key);
    if (charging) interruptScript(state, foe, key);
    foe.hi.suppress = { key, until: charging ? state.stepIndex + 300 : -1, weak: true };
}
function sealScript(state: RealmState, foe: CombatUnit, key: string): void {
    interruptScript(state, foe, key);
    if (!isScriptSealed(foe, key)) foe.hi.sealedSkills = [...(foe.hi.sealedSkills ?? []), key];
    if (foe.hi.suppress?.key === key) foe.hi.suppress = undefined;
}
function stealBlockedOnce(unit: CombatUnit, key: string): boolean {
    const rows = unit.hi.stolenOnce;
    if (!rows || !rows.includes(key)) return false;
    unit.hi.stolenOnce = rows.filter(row => row !== key);
    return true;
}
interface SealCandidate {
    key: string; label: string; tier: number; kind: "talisman" | "script";
    charging: boolean; count: number; order: number;
}
function sealCandidates(foe: CombatUnit): SealCandidate[] {
    const rows: SealCandidate[] = [];
    foe.slots.forEach((slot, index) => {
        if (!slot || slot.count <= 0) return;
        const id = slot.talismanId;
        if (!/^[FLXD]\d{3}$/.test(id) || foe.hi.sealed === id) return;
        const meta = enemySkillOf(foe.templateId, id);
        const tier = meta ? meta.sealTier : 0;
        if (tier >= 2) return;
        rows.push({ key: id, label: id, tier, kind: "talisman", charging: false, count: slot.count, order: index });
    });
    enemySkillsOf(foe.templateId).forEach((meta, index) => {
        if (meta.sealTier >= 2 || !activeEnemyScript(foe, meta.skill) || isScriptSealed(foe, meta.skill)) return;
        rows.push({
            key: meta.skill, label: meta.name, tier: meta.sealTier, kind: "script",
            charging: isChargingScript(foe, meta.skill), count: 0, order: 100 + index,
        });
    });
    return rows;
}
function pickSeal(rows: SealCandidate[]): SealCandidate | undefined {
    return rows.slice().sort((a, b) => Number(b.charging) - Number(a.charging) || b.count - a.count || a.order - b.order)[0];
}

function queueHit(state: RealmState, hit: HitInst): void { state.hits.push(hit); }

function timeline(state: RealmState): void {
    const enemy = state.enemy;
    const step = state.stepIndex;
    if (enemy.templateId === "E003" && !isScriptSealed(enemy, "foxfire")) {
        const due = step >= 400 && (step - 400) % 800 === 0;
        if (due) {
            const block = scriptBlockedUntil(state, enemy, "foxfire");
            if (block > 0) enemy.flags.foxAt = block;
        }
        const foxAt = Number(enemy.flags.foxAt || 0);
        const deferred = foxAt > 0 && foxAt === step;
        if ((due && foxAt === 0) || deferred) {
            if (deferred) enemy.flags.foxAt = 0;
            const block = scriptBlockedUntil(state, enemy, "foxfire");
            if (block > 0) enemy.flags.foxAt = block;
            else if (!enemy.charge && !stealBlockedOnce(enemy, "foxfire")) {
                enemy.charge = { id: "fox", untilStep: step + 200, armorZero: false, pauseAttack: true, pauseRage: false, damageTaken: 0, kind: "fox", started: step };
                const raw = takeSuppressWeak(enemy, "foxfire") ? Math.floor(32 * 0.7 + 1e-9) : 32;
                queueHit(state, blankHit(step + 200, "妖火术", "enemy", "player", raw, "spell"));
            }
        }
    }
    if (enemy.templateId === "B001" && enemy.flags.dipaiEntered) {
        const next = Number(enemy.flags.nextRock || 0);
        if (next > 0 && step === next) {
            if (isScriptSealed(enemy, "rock")) enemy.flags.nextRock = 0;
            else {
                const block = scriptBlockedUntil(state, enemy, "rock");
                if (block > 0) enemy.flags.nextRock = block;
                else {
                    const raw = takeSuppressWeak(enemy, "rock") ? Math.floor(18 * 0.7 + 1e-9) : 18;
                    for (let i = 0; i < 3; i++) queueHit(state, blankHit(step + i * 50, "落岩", "enemy", "player", raw, "spell", i + 1));
                    enemy.flags.nextRock = next + 1200;
                }
            }
        }
    }
    if (enemy.templateId === "B002" && !enemy.flags.final) {
        const vineGap = enemy.phase >= 2 ? 1000 : 1200;
        const vineStart = Number(enemy.flags.vineStart || 500);
        if (step >= vineStart && (step - vineStart) % vineGap === 0 && !isScriptSealed(enemy, "vine")) {
            const block = scriptBlockedUntil(state, enemy, "vine");
            if (block > 0) enemy.flags.vineAt = block;
            else enemy.flags.vineDue = true;
        }
        if (!isScriptSealed(enemy, "vine") && Number(enemy.flags.vineAt || 0) > 0 && step === Number(enemy.flags.vineAt)) {
            enemy.flags.vineAt = 0;
            enemy.flags.vineDue = true;
        }
        if (step >= 1000 && (step - 1000) % 1500 === 0 && enemy.phase < 3 && !isScriptSealed(enemy, "root")) {
            const block = scriptBlockedUntil(state, enemy, "root");
            if (block > 0) enemy.flags.rootAt = block;
            else enemy.flags.rootDue = true;
        }
        if (!isScriptSealed(enemy, "root") && Number(enemy.flags.rootAt || 0) > 0 && step === Number(enemy.flags.rootAt)) {
            enemy.flags.rootAt = 0;
            enemy.flags.rootDue = true;
        }
    }
    if (enemy.templateId === "B002" && enemy.flags.final) {
        const next = Number(enemy.flags.nextBranch || 0);
        if (next > 0 && step === next) {
            if (isScriptSealed(enemy, "branch")) enemy.flags.nextBranch = 0;
            else {
                const block = scriptBlockedUntil(state, enemy, "branch");
                if (block > 0) enemy.flags.nextBranch = block;
                else {
                    const raw = takeSuppressWeak(enemy, "branch") ? Math.floor(18 * 0.7 + 1e-9) : 18;
                    for (let i = 1; i <= 3; i++) queueHit(state, blankHit(step, "枯枝乱舞", "enemy", "player", raw, "spell", i));
                    enemy.flags.nextBranch = next + 800;
                }
            }
        }
    }
    if (enemy.charge && step === enemy.charge.untilStep && enemy.charge.kind === "fox") enemy.charge = null;
}

function blankHit(step: number, source: string, from: Side, to: Side, raw: number, kind: HitInst["kind"], segment = 1): HitInst {
    return { step, sourceId: source, from, to, raw, kind, direct: kind !== "dot", pierce: 0, segment, castIndex: 0, created: step * 10 + segment, basic: false, shred: 0, sunder: false, life: 0, shield: 0, reduced: 0 };
}

function receive(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) considerFlee(state, unit);
    const due = state.commands.filter(command => !command.used && toStep(command.at) === state.stepIndex);
    for (const command of due) {
        const side = command.side ?? "player";
        const unit = unitOf(state, side);
        if (unit.hp <= 0) { command.used = true; continue; }
        // 寒狱施放当刻同排的后续施符指令，留给接下来的两个冻结步选择。
        if (command.type === "cast" && unit.acted && state.casts.some(cast => cast.side === side && cast.def.kind === "coldPrison")) continue;
        command.used = true;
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

function slotBind(unit: CombatUnit, slot: number): TalismanSlot | null {
    if (slot >= 5 && slot <= 7 && unit.hi.avatar) {
        const code = unit.hi.avatar.virtual[slot - 5];
        if (code && !unit.hi.avatar.used[slot - 5]) return { talismanId: code, count: 1, core: true, revealed: true };
        return null;
    }
    return unit.slots[slot];
}

export function castAllowed(state: RealmState, side: Side, slot: number): { ok: boolean; reason: string } {
    const unit = unitOf(state, side);
    if (unit.hp <= 0) return { ok: false, reason: "已经无法行动" };
    if (state.freeze && state.freeze.left > 0) return { ok: false, reason: "时停中" };
    const bound = slotBind(unit, slot);
    if (!bound) return { ok: false, reason: "此槽未绑定符箓" };
    if (bound.count <= 0) return { ok: false, reason: "库存不足" };
    if (unit.acted) return { ok: false, reason: "本步已施符" };
    if (unit.publicCd > 0 || (unit.skillCd[bound.talismanId] ?? 0) > 0) return { ok: false, reason: "冷却未结束" };
    if (unit.hi.sealed === bound.talismanId) return { ok: false, reason: "招式已被镇狱封禁" };
    const def = talismanById(bound.talismanId);
    if (def.id === "S003") return { ok: false, reason: "阵亡后才能发动" };
    if (unit.hi.avatar && slot < 5) return { ok: false, reason: "化身在场，本体符匣封存" };
    if (def.id === "T004" && unit.maxHp > unit.hi.entryMax) return { ok: false, reason: "同名改写已生效" };
    if (def.id[0] === "S" && unit.hi.sxUsed) return { ok: false, reason: "本场已发动过仙阶" };
    if (def.id === "S012" && state.voidUsed) return { ok: false, reason: "本次探索已归墟" };
    if (def.id === "S012" && unitOf(state, other(side)).rank === "boss") return { ok: false, reason: "封锁区域无法归墟" };
    if (def.id === "S011" && unit.hi.avatar) return { ok: false, reason: "化身仍在场" };
    if (def.id === "T011" && unit.hi.vermilionUsed) return { ok: false, reason: "本场已立过命契" };
    if ((def.id === "D004" || def.id === "D005") && unit.hp >= unit.maxHp) return { ok: false, reason: "满血不能使用即时治疗" };
    if (unit.retreatLeft >= 0 && (def.role === "攻伐" || def.id === "F035")) return { ok: false, reason: "撤退中不能使用该符" };
    if ((def.pay ?? 0) > 0 && unit.hp <= (def.pay ?? 0)) return { ok: false, reason: "生命不足以支付" };
    if (def.kind === "heal" && !def.delay && unit.hp >= unit.maxHp) return { ok: false, reason: "满血不能使用即时治疗" };
    if (def.kind === "cleansePoison" && !unit.statuses.some(row => row.group === "poison" && row.cleansable)) return { ok: false, reason: "没有可解毒的状态" };
    if (def.kind === "dispelDebuff" && !bestStatus(unit, "debuff")) return { ok: false, reason: "没有可净化的减益" };
    if (def.kind === "dispelBuff") {
        const foe = unitOf(state, other(side));
        if (!bestStatus(foe, "buff")) return { ok: false, reason: "没有可驱散的增益" };
    }
    const foe = unitOf(state, other(side));
    if ((def.kind === "pause" || def.kind === "rewind") && controlLocked(foe, state.stepIndex)) return { ok: false, reason: "控制保护中" };
    if (def.kind === "rewind" && foe.progress <= 0) return { ok: false, reason: "普攻进度为零" };
    if (def.kind === "purify" && !hasPurify(unit)) return { ok: false, reason: "没有可净化的状态" };
    if (def.kind === "seal" && !hasSeal(foe)) return { ok: false, reason: "没有可封灵的目标" };
    if (def.kind === "convertShield" && unit.hp >= unit.maxHp) return { ok: false, reason: "满血不能使用即时治疗" };
    if (def.kind === "convertShield" && shieldTotal(unit) <= 0) return { ok: false, reason: "没有可转化的护盾" };
    if (def.kind === "lowHeal" && unit.hp >= unit.maxHp) return { ok: false, reason: "满血不能使用即时治疗" };
    if (def.kind === "wash" && unit.hp >= unit.maxHp && !bestStatus(unit, "debuff")) return { ok: false, reason: "满血不能使用即时治疗" };
    if (def.kind === "clepsydra" && controlLocked(unitOf(state, other(side)), state.stepIndex) && attackHalted(state, unit)) return { ok: false, reason: "控制保护中" };
    return { ok: true, reason: "" };
}

function tryCast(state: RealmState, unit: CombatUnit, slot: number): boolean {
    const check = castAllowed(state, unit.side, slot);
    const bound = slotBind(unit, slot);
    if (!check.ok || !bound) {
        log(state, { from: unit.side, sourceId: bound?.talismanId ?? "空槽", note: check.reason || "施放失败" });
        return false;
    }
    const def = talismanById(bound.talismanId);
    const stats = currentStats(state, unit);
    const gm = unit.hi.guMark;
    if (gm && isPrimaryHeal(def)) {
        unit.hi.guMark = undefined;
        const rawHeal = estimateHealBase(unit, def, stats);
        const amount = Math.min(rawHeal, gm.cap);
        if (slot >= 5 && slot <= 7 && unit.hi.avatar) unit.hi.avatar.used[slot - 5] = true;
        else bound.count -= 1;
        bound.revealed = true;
        unit.publicCd = 150;
        if (!isHighTier(def.id)) unit.skillCd[def.id] = 600;
        unit.acted = true;
        log(state, { from: unit.side, sourceId: def.id, note: "被蛊王夺药", hp: unit.hp });
        if (amount > 0) {
            const thief = unitOf(state, gm.by);
            immortalDamage(state, unit, amount, "T005", thief);
            heal(state, thief, amount, "T005", true);
        }
        return true;
    }
    unit.castCount += 1;
    const cast: PlannedCast = { side: unit.side, def, spirit: stats.spirit, bonus: 0, castIndex: unit.castCount, pay: def.pay ?? 0, slot, banner: 0 };
    cast.bonus = bonusFor(state, unit, cast);
    if (cast.pay > 0) unit.hp -= cast.pay;
    if (slot >= 5 && slot <= 7 && unit.hi.avatar) unit.hi.avatar.used[slot - 5] = true;
    else bound.count -= 1;
    bound.revealed = true;
    if (def.id[0] === "S") unit.hi.sxUsed = true;
    unit.publicCd = 150;
    // 地、天、仙三阶只受 1 秒公共间隔约束，不设同符冷却。
    if (!isHighTier(def.id)) unit.skillCd[def.id] = 600;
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
    return ["hit", "multi", "poison", "burn", "heal", "hot", "shred", "payHit", "speedHit", "execute",
        "wheel", "shieldHit", "progressHit", "burnHit", "bloodHit", "armorHit", "buffHit", "rampPoison", "bee", "lowHeal", "leech",
        "thunder", "poisonStrike", "frost", "brand", "melt", "emberDash", "quake", "mirror", "verdict", "parry", "beacon",
        "bloom", "wither", "wash", "tide",
    ].includes(def.kind) || shieldKind(def);
}
function shieldKind(def: TalismanDef): boolean {
    return ["shield", "batchShield", "cocoon", "tide", "rampart", "stake", "ward"].includes(def.kind);
}
function isHeal(def: TalismanDef): boolean {
    return ["heal", "hot", "lowHeal", "leech", "bloom", "wither", "wash", "tide"].includes(def.kind);
}

function bonusFor(state: RealmState, unit: CombatUnit, cast: PlannedCast): number {
    let bonus = 0;
    const def = cast.def;
    if (isHeal(def) && has(unit, "AT01")) { bonus += 0.15; reveal(unit, "AT01"); }
    if (has(unit, "AT03") && cast.castIndex % 3 === 0) {
        reveal(unit, "AT03");
        if (scalable(def)) bonus += 0.2;
    }
    if (has(unit, "AT04") && state.stepIndex - unit.lastCastStep >= 600 && (isHeal(def) || shieldKind(def))) {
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

function controlLocked(unit: CombatUnit, step: number): boolean {
    return step >= unit.controlFrom && step < unit.controlUntil;
}

function armControl(unit: CombatUnit, step: number, from: number, until: number): void {
    if (step >= unit.controlUntil) {
        unit.controlFrom = from;
        unit.controlUntil = until;
        return;
    }
    unit.controlFrom = Math.min(unit.controlFrom, from);
    unit.controlUntil = Math.max(unit.controlUntil, until);
}

function hasPurify(unit: CombatUnit): boolean {
    return unit.statuses.some(row => (row.group === "poison" || row.group === "burn") && row.cleansable) || !!bestStatus(unit, "debuff");
}

function hasSeal(unit: CombatUnit): boolean {
    return shieldTotal(unit) > 0 || unit.statuses.some(row => row.group === "buff" && row.dispellable);
}

function takeBanner(state: RealmState, cast: PlannedCast): number {
    if (cast.def.role !== "攻伐") return 0;
    const banner = unitOf(state, cast.side).banner;
    if (!banner || state.stepIndex > banner.until || banner.charges <= 0) return 0;
    banner.charges -= 1;
    const ratio = banner.ratio;
    if (banner.charges <= 0) unitOf(state, cast.side).banner = null;
    return ratio;
}

function grantDueShields(state: RealmState): void {
    const due = state.pulses.filter(row => row.step <= state.stepIndex);
    state.pulses = state.pulses.filter(row => row.step > state.stepIndex);
    for (const pulse of due) {
        addShield(state, unitOf(state, pulse.side), pulse.amount, state.stepIndex + Math.round(pulse.duration * 100), pulse.source, "talisman");
    }
}

/** 灵阶里不能用凡阶结算码表达的效果。毒和护盾按原规则叠加，其余同名状态重施时重置。 */
function applySpiritCast(state: RealmState, cast: PlannedCast): void {
    const unit = unitOf(state, cast.side);
    const foe = unitOf(state, other(cast.side));
    const def = cast.def;
    const until = state.stepIndex + Math.round((def.duration ?? 0) * 100);
    const powered = (amount: number) => scale(cast, amount) * (1 + (cast.banner || 0));
    if (def.kind === "chargeEdge") {
        unit.chargeEdge = {
            until, base: def.amount ?? 15, per: def.alt ?? 10,
            interval: Math.max(1, Math.round((def.delay || 0.5) * 100)), cap: def.cap ?? 55, started: state.stepIndex,
        };
    }
    if (def.kind === "weakenStrike") foe.weaken = { until, ratio: def.amount ?? 0.6, charges: def.ticks ?? 2 };
    if (def.kind === "bee") unit.bee = { until, amount: powered(def.amount ?? 0), charges: def.ticks ?? 4, source: def.id };
    if (def.kind === "reflect") unit.reflect = { until, ratio: def.ratio ?? 0.5, cap: def.cap ?? 70, used: 0, source: def.id };
    if (def.kind === "leech") unit.leech = { until, amount: scale(cast, def.amount ?? 0), charges: def.ticks ?? 4, source: def.id };
    if (def.kind === "flatGuard") unit.flatGuard = { until, amount: def.amount ?? 20, charges: def.ticks ?? 3 };
    if (def.kind === "overGuard") unit.overGuard = { until, threshold: def.amount ?? 35, cap: def.cap ?? 75, used: 0 };
    if (def.kind === "drum") unit.drum = { until, bonuses: (def.hits ?? []).map(hit => hit.amount), index: 0 };
    if (def.kind === "sunder") foe.sunder = { until, pierce: def.pierce ?? 0.7, charges: def.ticks ?? 3 };
    if (def.kind === "decoy") unit.decoy = { until, cap: def.cap ?? 75, source: def.id };
    if (def.kind === "banner") unit.banner = { until, ratio: def.ratio ?? 0.35, charges: def.ticks ?? 2 };
    if (def.kind === "dynamicArmor") unit.dynamicArmor = { until, base: def.amount ?? 10, slope: def.alt ?? 25, cap: def.cap ?? 35 };
    if (def.kind === "pause") {
        const pauseUntil = state.stepIndex + Math.round((def.duration ?? 1.5) * 100);
        foe.pauseUntil = pauseUntil;
        armControl(foe, state.stepIndex, pauseUntil, pauseUntil + 300);
    }
    if (def.kind === "rewind") {
        foe.progress = Math.max(0, foe.progress - Math.round((def.amount ?? 0.6) * PROG_SCALE));
        armControl(foe, state.stepIndex, state.stepIndex, state.stepIndex + 300);
    }
    if (def.kind === "purify") {
        cleansePoisonBurn(state, unit);
        removeBestDebuff(state, unit);
    }
    if (def.kind === "seal") {
        for (let count = def.ticks ?? 2; count > 0; count -= 1) removeBest(foe, "buff");
        absorb(foe, def.shred ?? 40, false, true);
    }
    if (def.kind === "convertShield") {
        const use = Math.min(def.amount ?? 70, shieldTotal(unit));
        absorb(unit, use, false);
        heal(state, unit, Math.min(def.cap ?? 84, use * (def.ratio ?? 1.2)), def.id);
    }
    if (def.kind === "lowHeal") {
        const low = unit.maxHp > 0 && unit.hp / unit.maxHp <= (def.ratio ?? 0.3);
        heal(state, unit, scale(cast, low ? (def.alt ?? def.amount ?? 0) : (def.amount ?? 0)), def.id, true);
    }
    if (def.kind === "batchShield") {
        for (const hit of def.hits ?? []) {
            state.pulses.push({
                step: state.stepIndex + Math.round(hit.delay * 100), side: cast.side,
                amount: scale(cast, hit.amount), duration: def.duration ?? 4, source: def.id,
            });
        }
    }
}

function consumeEdge(state: RealmState, attacker: CombatUnit): number {
    let bonus = 0;
    const flat = attacker.edgeArmed && state.stepIndex <= attacker.edgeUntil;
    if (flat) bonus = Math.max(bonus, attacker.edgeBonus || 0);
    const charge = attacker.chargeEdge;
    const charging = !!charge && state.stepIndex <= charge.until;
    if (charge && charging) {
        const grown = charge.base + Math.floor((state.stepIndex - charge.started) / Math.max(1, charge.interval)) * charge.per;
        bonus = Math.max(bonus, Math.min(charge.cap, grown));
    }
    if (flat || charging) {
        attacker.edgeArmed = false;
        attacker.chargeEdge = null;
        if (flat) reveal(attacker, "F006");
    }
    return bonus;
}

function consumeDrum(state: RealmState, attacker: CombatUnit): number {
    const drum = attacker.drum;
    if (!drum || state.stepIndex > drum.until || drum.index >= drum.bonuses.length) return 0;
    const bonus = drum.bonuses[drum.index] ?? 0;
    drum.index += 1;
    if (drum.index >= drum.bonuses.length) attacker.drum = null;
    return bonus;
}

/** 纸人、赤鳞、水幕按这个顺序吃直接伤害。前面已经把伤害打成 0 时，后面的次数不扣。 */
function guardDamage(state: RealmState, defender: CombatUnit, hit: HitInst, damage: number): number {
    if (!hit.direct || hit.kind === "dot" || damage <= 0) return damage;
    if (hit.basic && defender.decoy && state.stepIndex <= defender.decoy.until) {
        const taken = Math.min(damage, defender.decoy.cap);
        damage -= taken;
        log(state, { from: defender.side, to: defender.side, sourceId: defender.decoy.source, raw: taken, note: "替身" });
        defender.decoy = null;
        if (damage <= 0) return 0;
    }
    const over = defender.overGuard;
    if (over && state.stepIndex <= over.until && damage > over.threshold && over.used < over.cap) {
        const cut = Math.min(damage - over.threshold, over.cap - over.used);
        if (cut > 0) {
            damage -= cut;
            over.used += cut;
            hit.reduced += cut;
            if (over.used >= over.cap) defender.overGuard = null;
        }
    }
    if (damage <= 0) return 0;
    const flat = defender.flatGuard;
    if (flat && state.stepIndex <= flat.until && flat.charges > 0) {
        const cut = Math.min(damage, flat.amount);
        damage -= cut;
        flat.charges -= 1;
        hit.reduced += cut;
        if (flat.charges <= 0) defender.flatGuard = null;
    }
    damage = applyParry(state, defender, hit, damage);
    damage = applyStake(state, defender, hit, damage);
    const xw = defender.hi.xuanwu;
    if (xw && state.stepIndex <= xw.until && xw.left > 0 && damage > 0) {
        const use = Math.min(damage, xw.left);
        damage -= use;
        xw.left -= use;
        hit.reduced += use;
        if (damage > 0) {
            const cut = Math.min(damage * 0.5, 30);
            damage -= cut;
            hit.reduced += cut;
            defender.hi.xuanwu = undefined;
        } else if (xw.left <= 1e-9) defender.hi.xuanwu = undefined;
    }
    return Math.max(0, damage);
}

function applyCasts(state: RealmState): void {
    grantDueShields(state);
    settleScripts(state);
    const ordered = [...state.casts].sort((a, b) => (a.side === b.side ? a.slot - b.slot : a.side === "player" ? -1 : 1));
    for (const cast of ordered) {
        if (cast.echo || cast.virtualId) continue;
        const foe = unitOf(state, other(cast.side));
        if (foe.hi.cangming && cast.def.role === "攻伐" && cast.def.direct) {
            cast.blocked = true;
            foe.hi.cangming = undefined;
            const raw = estimateCastRaw(state, cast);
            const tide = Math.max(bPct(foe, 35), Math.min(bPct(foe, 100), floorStable(raw)));
            const hit = blankHit(state.stepIndex, "T007", foe.side, cast.side, tide, "spell", 1);
            hit.direct = true;
            hit.castIndex = state.seq++;
            queueHit(state, hit);
            log(state, { from: foe.side, sourceId: "T007", note: "收招", raw: tide, hp: foe.hp });
        }
    }
    const live = ordered.filter(cast => !cast.blocked);
    for (const cast of live) {
        const unit = unitOf(state, cast.side);
        const foe = unitOf(state, other(cast.side));
        const def = cast.def;
        if (def.kind === "cleansePoison") unit.statuses = unit.statuses.filter(row => { if (row.group === "poison" && row.cleansable) { prairieBacklash(state, unit, row); return false; } return true; });
        if (def.kind === "dispelDebuff") removeBestDebuff(state, unit);
        if (def.kind === "dispelBuff") removeBest(foe, "buff");
    }
    for (const cast of live) {
        const unit = unitOf(state, cast.side);
        const def = cast.def;
        if (def.kind === "edge") armEdge(unit, state.stepIndex + Math.round((def.duration ?? 6) * 100), def.amount ?? 28);
        if (EMBER_IDS.has(def.id) && has(unit, "WT08")) { unit.emberArmed = true; unit.emberUntil = state.stepIndex + 600; reveal(unit, "WT08"); }
        if (has(unit, "AT02")) { refreshTrait(state, unit, "合律", "speed", 2, state.stepIndex + 300); reveal(unit, "AT02"); }
        if (def.kind === "stat" || def.kind === "payStat") putStat(state, unitOf(state, def.amount != null && def.amount < 0 ? other(cast.side) : cast.side), def);
    }
    for (const cast of live) {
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
    for (const cast of live) {
        const unit = unitOf(state, cast.side);
        const def = cast.def;
        if (def.kind === "progress") {
            unit.progress += Math.round((def.amount ?? 0) * PROG_SCALE);
            if (unit.progress >= PROG_SCALE) {
                unit.progress -= PROG_SCALE;
                state.basics.push({ side: unit.side, nth: unit.basicCount + 1, created: state.seq++ });
            }
        }
        cast.banner = takeBanner(state, cast);
        const high = isHighTier(def.id);
        if (unit.hi.merge && state.stepIndex <= unit.hi.merge.until && unit.hi.merge.ids.includes(def.id)) {
            cast.mergeBonus = 30;
            unit.hi.merge = undefined;
        }
        state.actionKey = `c${cast.castIndex}:${cast.side}`;
        if (high) {
            resolveHighCast(state, cast);
            echoCrow(state, cast);
        } else {
            applySpiritCast(state, cast);
            scheduleOffense(state, cast);
            applyMystic(state, cast);
            echoCrow(state, cast);
        }
        state.actionKey = undefined;
    }
    grantDueShields(state);
    for (const unit of [state.player, state.enemy]) if (unit.templateId === "B002" && unit.phase === 2) maybeThorn(state, unit);
    if (state.enemy.flags.vineDue) {
        state.enemy.flags.vineDue = false;
        if (!isScriptSealed(state.enemy, "vine")) {
            const raw = takeSuppressWeak(state.enemy, "vine") ? Math.floor(8 * 0.7 + 1e-9) : 8;
            applyDot(state, state.player, "寄生毒藤", "poison", raw, 6, true);
        }
    }
    if (state.enemy.flags.rootDue) {
        state.enemy.flags.rootDue = false;
        if (!isScriptSealed(state.enemy, "root")) {
            const weak = takeSuppressWeak(state.enemy, "root");
            putDebuff(state, state.player, "盘根错节", "speed", weak ? -Math.floor(5 * 0.7 + 1e-9) : -5, 800, true);
        }
    }
    if (state.enemy.templateId === "E002" && state.stepIndex >= 1200 && (state.stepIndex - 1200) % 1200 === 0) {
        addShield(state, state.enemy, 40, state.stepIndex + 800, "凝岩", "ningyan");
    }
    state.casts = [];
}

function scheduleOffense(state: RealmState, cast: PlannedCast): void {
    const def = cast.def;
    const from = cast.side;
    const to = other(from);
    const power = (amount: number) => scale(cast, amount) * (1 + (cast.banner || 0));
    const make = (raw: number, delay: number, segment: number, extra: Partial<HitInst> = {}) => {
        const merged = raw + (segment === 1 ? (cast.mergeBonus || 0) : 0);
        const hit: HitInst = { ...blankHit(state.stepIndex + Math.round(delay * 100), def.id, from, to, merged, "spell", segment), castIndex: cast.castIndex, direct: def.direct, ...extra };
        if (cast.muteSeal || cast.echo) hit.muteSeal = true;
        if (cast.echo) hit.echo = true;
        queueHit(state, hit);
    };
    if (def.kind === "hit" || def.kind === "payHit") make(power(def.amount ?? 0), def.delay ?? 0, 1, { pierce: def.pierce ?? 0 });
    if (def.kind === "multi") (def.hits ?? []).forEach((hit, index) => make(power(hit.amount), hit.delay, index + 1));
    if (def.kind === "wheel") {
        make(power(def.amount ?? 0), 0, 1);
        make(power(def.amount ?? 0), def.delay ?? 1.5, 2, { pierce: def.pierce ?? 0 });
    }
    if (def.kind === "shieldHit") {
        const shielded = shieldTotal(unitOf(state, from)) > 0;
        make(power(shielded ? (def.alt ?? def.amount ?? 0) : (def.amount ?? 0)), 0, 1);
    }
    if (def.kind === "progressHit") {
        const steps = Math.floor(unitOf(state, to).progress / PROG_SCALE * 10 + 1e-9);
        const extra = Math.min(def.cap ?? 36, (def.alt ?? 0) * steps);
        make(power((def.amount ?? 0) + extra), 0, 1);
    }
    if (def.kind === "burnHit") {
        const burning = unitOf(state, to).statuses.some(row => row.group === "burn");
        make(power(burning ? (def.alt ?? def.amount ?? 0) : (def.amount ?? 0)), 0, 1);
    }
    if (def.kind === "bloodHit") {
        const self = unitOf(state, from);
        const missing = self.maxHp > 0 ? Math.max(0, 1 - self.hp / self.maxHp) : 0;
        make(power((def.amount ?? 0) + (def.alt ?? 0) * Math.floor(missing * 10 + 1e-9)), 0, 1);
    }
    if (def.kind === "armorHit") {
        const armor = Math.max(0, currentStats(state, unitOf(state, from)).armor);
        const extra = Math.min(def.cap ?? 35, Math.round(armor * (def.ratio ?? 0.8)));
        make(power((def.amount ?? 0) + extra), 0, 1);
    }
    if (def.kind === "buffHit") {
        const buffed = unitOf(state, to).statuses.some(row => row.group === "buff" && row.dispellable);
        make(power(buffed ? (def.alt ?? def.amount ?? 0) : (def.amount ?? 0)), 0, 1);
    }
    if (def.kind === "rampPoison") {
        for (const hit of def.hits ?? []) applyDot(state, unitOf(state, to), def.name, "poison", power(hit.amount), 1, true, def.id, Math.round(hit.delay * 100));
    }
    if (def.kind === "speedHit") {
        const faster = currentStats(state, unitOf(state, from)).speed > currentStats(state, unitOf(state, to)).speed;
        make(power(faster ? (def.alt ?? def.amount ?? 0) : (def.amount ?? 0)), 0, 1);
    }
    if (def.kind === "execute") {
        const foe = unitOf(state, to);
        const amount = foe.maxHp > 0 && foe.hp / foe.maxHp <= 0.3 ? (def.alt ?? 55) : (def.amount ?? 25);
        make(power(amount), 0, 1);
    }
    if (def.kind === "shred") make(power(def.amount ?? 0), 0, 1, { shred: def.shred ?? 0 });
    if (def.kind === "poison" || def.kind === "burn") applyDot(state, unitOf(state, to), def.name, def.kind, power(def.amount ?? 0), def.ticks ?? 1, true, def.id);
    if (def.kind === "heal" && def.delay) state.hits.push(blankHit(state.stepIndex + Math.round(def.delay * 100), def.id, from, from, scale(cast, def.amount ?? 0), "dot")); 
    if (def.kind === "heal" && !def.delay) heal(state, unitOf(state, from), scale(cast, def.amount ?? 0), def.id, true);
    if (def.kind === "hot") applyDot(state, unitOf(state, from), def.name, "hot", scale(cast, def.amount ?? 0), def.ticks ?? 1, false, def.id);
}

function floorStable(value: number): number {
    const nearest = Math.round(value);
    if (Math.abs(value - nearest) < 1e-4) return nearest;
    return Math.floor(value + 1e-9);
}

/** 玄阶的伤害、治疗和护盾在施放时锁定灵性与令旗，再向下取整。 */
function mysticPower(cast: PlannedCast, amount: number): number {
    return floorStable(scale(cast, amount) * (1 + (cast.banner || 0)));
}

function refreshCombatStat(state: RealmState, target: CombatUnit, name: string, group: "buff" | "debuff", stat: CombatStat, value: number, until: number, source: string): void {
    const found = target.statuses.find(row => row.name === name && row.group === group && row.stat === stat);
    if (found) {
        found.untilStep = until;
        found.value = value;
        return;
    }
    target.statuses.push({
        uid: state.uid++, name, group, stat, value, untilStep: until, dispellable: true,
        cleansable: group === "debuff", created: state.stepIndex, sourceId: source,
    });
}

/** 停攻时不加进度。溢出按凡阶迅疾，每满一条结算一次普攻。 */
function pushProgress(state: RealmState, unit: CombatUnit, ratio: number): void {
    if (ratio <= 0 || attackHalted(state, unit)) return;
    unit.progress += Math.round(ratio * PROG_SCALE);
    while (unit.progress >= PROG_SCALE) {
        unit.progress -= PROG_SCALE;
        state.basics.push({
            side: unit.side,
            nth: unit.basicCount + state.basics.filter(row => row.side === unit.side).length + 1,
            created: state.seq++,
        });
    }
}

function spellHit(state: RealmState, cast: PlannedCast, raw: number, delay: number, segment: number, extra: Partial<HitInst> = {}): void {
    const hit = blankHit(state.stepIndex + Math.round(delay * 100), cast.def.id, cast.side, other(cast.side), raw, "spell", segment);
    hit.castIndex = cast.castIndex;
    hit.direct = cast.def.direct;
    if (cast.muteSeal || cast.echo) hit.muteSeal = true;
    if (cast.echo) hit.echo = true;
    queueHit(state, Object.assign(hit, extra));
}

function settleScripts(state: RealmState): void {
    const due = state.scripts.filter(row => row.step <= state.stepIndex);
    state.scripts = state.scripts.filter(row => row.step > state.stepIndex);
    for (const row of due) {
        const foe = unitOf(state, row.to);
        if (foe.hp <= 0) continue;
        const low = foe.maxHp > 0 && foe.hp / foe.maxHp <= row.ratio + 1e-9;
        const hit = blankHit(state.stepIndex, row.source, row.from, row.to, low ? row.finish : row.normal, "spell", 2);
        hit.castIndex = row.castIndex;
        hit.direct = true;
        hit.shred = low ? row.shred : 0;
        queueHit(state, hit);
    }
}

/** 反戈只挡下一次直接攻击。伤害已经被打成 0 时不消耗，成功后的反击留到后续阶段。 */
function applyParry(state: RealmState, defender: CombatUnit, hit: HitInst, damage: number): number {
    const parry = defender.parry;
    if (!parry || state.stepIndex > parry.until || damage <= 0 || !hit.direct || hit.kind === "dot") return damage;
    const cut = Math.min(damage, damage * parry.ratio, parry.cap);
    if (cut <= 0) return damage;
    damage -= cut;
    hit.reduced += cut;
    defender.parry = null;
    state.counters.push({ from: defender.side, to: hit.from, raw: parry.counter, source: parry.source });
    return damage;
}

/** 伏桩按次抵消直接攻击。没挡住就不扣次数；停攻时仍抵伤，但不推进自己。 */
function applyStake(state: RealmState, defender: CombatUnit, hit: HitInst, damage: number): number {
    const stake = defender.stake;
    if (!stake || state.stepIndex > stake.until || stake.charges <= 0 || damage <= 0 || !hit.direct || hit.kind === "dot") return damage;
    const cut = Math.min(damage, stake.amount);
    if (cut <= 0) return damage;
    damage -= cut;
    hit.reduced += cut;
    stake.charges -= 1;
    pushProgress(state, defender, stake.progress);
    if (stake.charges <= 0) defender.stake = null;
    return damage;
}

/** 玄阶复合效果。伤害、治疗和护盾向下取整；属性加减和额外普攻不再放大。 */
function applyMystic(state: RealmState, cast: PlannedCast): void {
    const unit = unitOf(state, cast.side);
    const foe = unitOf(state, other(cast.side));
    const def = cast.def;
    const until = (seconds: number) => state.stepIndex + Math.round(seconds * 100);
    const debuff = (name: string, stat: CombatStat, value: number, seconds: number) => {
        refreshCombatStat(state, foe, name, "debuff", stat, -Math.abs(value), until(seconds), def.id);
    };
    if (def.kind === "thunder") {
        const cut = def.shred ?? 15;
        const seconds = def.duration ?? 8;
        debuff(`${def.name}·削甲`, def.stat ?? "armor", cut, seconds);
        const armor = Math.max(0, currentStats(state, foe).armor);
        const head = def.amount ?? 40;
        const tail = def.alt ?? 12;
        const tails = def.ticks ?? 4;
        const weights = [head, ...Array.from({ length: tails }, () => tail)];
        const base = weights.reduce((sum, weight) => sum + weight, 0);
        const total = floorStable(mysticPower(cast, base) * 50 / (50 + armor));
        let used = 0;
        const gap = def.delay ?? 0.5;
        weights.forEach((weight, index) => {
            const last = index === weights.length - 1;
            const part = last ? total - used : Math.floor(total * weight / base + 1e-9);
            used += part;
            spellHit(state, cast, part, gap * index, index + 1, { pierce: 1, direct: true });
        });
    }
    if (def.kind === "parry") {
        unit.parry = {
            until: until(def.duration ?? 6), ratio: def.ratio ?? 0.75, cap: def.cap ?? 80,
            counter: mysticPower(cast, def.amount ?? 40), source: def.id,
        };
    }
    if (def.kind === "hone") {
        unit.hone = { until: until(def.duration ?? 8), bonus: def.amount ?? 18, pierce: def.pierce ?? 0.5, charges: def.ticks ?? 3 };
    }
    if (def.kind === "poisonStrike") {
        spellHit(state, cast, mysticPower(cast, def.amount ?? 30), 0, 1, { direct: true });
        applyDot(state, foe, def.name, "poison", mysticPower(cast, def.alt ?? 12), def.ticks ?? 5, true, def.id);
        debuff(`${def.name}·降攻`, def.stat ?? "atk", def.cap ?? 10, def.duration ?? 8);
    }
    if (def.kind === "bloom") {
        heal(state, unit, mysticPower(cast, def.amount ?? 60), def.id);
        unit.bloom = {
            until: until(def.duration ?? 8), heal: mysticPower(cast, def.alt ?? 35), bonus: def.cap ?? 20,
            source: def.id, used: false,
        };
    }
    if (def.kind === "cocoon") {
        const uid = state.uid;
        addShield(state, unit, mysticPower(cast, def.amount ?? 75), until(def.duration ?? 8), def.id, "talisman");
        unit.cocoon = { uid, heal: mysticPower(cast, def.alt ?? 35), source: def.id, broken: false };
    }
    if (def.kind === "wither") {
        debuff(`${def.name}·降速`, def.stat ?? "speed", def.cap ?? 4, def.duration ?? 8);
        heal(state, unit, mysticPower(cast, def.amount ?? 30), def.id);
        applyDot(state, unit, def.name, "hot", mysticPower(cast, def.alt ?? 10), def.ticks ?? 6, false, def.id);
    }
    if (def.kind === "frost") {
        spellHit(state, cast, mysticPower(cast, def.amount ?? 72), 0, 1, { direct: true });
        debuff(`${def.name}·降速`, def.stat ?? "speed", def.cap ?? 4, def.duration ?? 8);
    }
    if (def.kind === "tide") {
        heal(state, unit, mysticPower(cast, def.amount ?? 55), def.id, true);
        addShield(state, unit, mysticPower(cast, def.alt ?? 60), until(def.duration ?? 6), def.id, "talisman");
    }
    if (def.kind === "clepsydra") {
        pushProgress(state, unit, def.amount ?? 0.7);
        if (!controlLocked(foe, state.stepIndex)) {
            const pauseUntil = until(def.duration ?? 1.5);
            foe.pauseUntil = pauseUntil;
            armControl(foe, state.stepIndex, pauseUntil, pauseUntil + 300);
        }
    }
    if (def.kind === "wash") {
        const before = unit.statuses.length;
        for (let count = def.ticks ?? 2; count > 0; count -= 1) removeBestDebuff(state, unit);
        const removed = Math.max(0, before - unit.statuses.length);
        heal(state, unit, mysticPower(cast, def.amount ?? 60) + removed * (def.alt ?? 25), def.id, true);
    }
    if (def.kind === "brand") {
        const burning = foe.statuses.some(row => row.group === "burn");
        spellHit(state, cast, mysticPower(cast, burning ? (def.cap ?? 70) : (def.amount ?? 46)), 0, 1, { direct: true });
        applyDot(state, foe, def.name, "burn", mysticPower(cast, def.alt ?? 10), def.ticks ?? 4, true, def.id);
    }
    if (def.kind === "melt") {
        spellHit(state, cast, mysticPower(cast, def.amount ?? 72), 0, 1, { direct: true });
        foe.weaken = { until: until(def.duration ?? 8), ratio: def.shred ?? 0.6, charges: def.ticks ?? 2 };
    }
    if (def.kind === "beacon") {
        putStat(state, unit, def);
        unit.beacon = { until: until(def.duration ?? 8), amount: mysticPower(cast, def.alt ?? 14), ticks: def.ticks ?? 4, source: def.id, used: false };
    }
    if (def.kind === "emberDash") {
        spellHit(state, cast, mysticPower(cast, def.amount ?? 44), 0, 1, { direct: true });
        spellHit(state, cast, mysticPower(cast, def.alt ?? 34), def.delay ?? 1.5, 2, { direct: true });
        pushProgress(state, unit, def.shred ?? 0.6);
    }
    if (def.kind === "quake") {
        spellHit(state, cast, mysticPower(cast, def.amount ?? 72), 0, 1, { direct: true });
        if (!controlLocked(foe, state.stepIndex) && foe.progress > 0) {
            const before = foe.progress;
            foe.progress = Math.max(0, foe.progress - Math.round((def.shred ?? 0.6) * PROG_SCALE));
            if (foe.progress < before) armControl(foe, state.stepIndex, state.stepIndex, state.stepIndex + 300);
        }
    }
    if (def.kind === "rampart") {
        addShield(state, unit, mysticPower(cast, def.amount ?? 70), until(def.duration ?? 8), def.id, "talisman");
        refreshCombatStat(state, unit, `${def.name}·护甲`, "buff", def.stat ?? "armor", def.alt ?? 18, until(def.delay ?? 10), def.id);
    }
    if (def.kind === "plummet") {
        const seconds = def.duration ?? 8;
        const boosted = foe.statuses.some(row => row.group === "debuff" && (row.stat === "atk" || row.stat === "speed"));
        debuff(`${def.name}·降攻`, "atk", (def.amount ?? 12) + (boosted ? 6 : 0), seconds);
        debuff(`${def.name}·降速`, "speed", (def.alt ?? 4) + (boosted ? 2 : 0), seconds);
    }
    if (def.kind === "stake") {
        addShield(state, unit, mysticPower(cast, def.amount ?? 45), until(def.duration ?? 6), def.id, "talisman");
        unit.stake = { until: until(def.delay ?? 8), amount: def.alt ?? 25, charges: def.ticks ?? 3, progress: def.shred ?? 0.2 };
    }
    if (def.kind === "mirror") {
        let dispelled = 0;
        for (let count = def.ticks ?? 2; count > 0; count -= 1) {
            if (!bestStatus(foe, "buff")) break;
            removeBest(foe, "buff");
            dispelled += 1;
        }
        const bonus = dispelled * (def.alt ?? 12);
        spellHit(state, cast, mysticPower(cast, def.amount ?? 62) + bonus, 0, 1, { direct: true });
        if (bonus > 0) addShield(state, unit, bonus, until(def.duration ?? 8), def.id, "talisman");
    }
    if (def.kind === "verdict") {
        spellHit(state, cast, mysticPower(cast, def.amount ?? 52), 0, 1, { direct: true });
        state.scripts.push({
            step: until(def.delay ?? 2), kind: "verdict", from: cast.side, to: foe.side, source: def.id,
            normal: mysticPower(cast, def.alt ?? 32), finish: mysticPower(cast, def.ratio ?? 56),
            shred: def.pierce ?? 35, ratio: def.shred ?? 0.4, castIndex: cast.castIndex,
        });
    }
    if (def.kind === "stepStar") {
        putStat(state, unit, def);
        pushProgress(state, unit, def.shred ?? 0.75);
    }
    if (def.kind === "ward") {
        cleansePoisonBurn(state, unit);
        addShield(state, unit, mysticPower(cast, def.amount ?? 80), until(def.duration ?? 8), def.id, "talisman");
    }
}

function armEdge(unit: CombatUnit, until: number, amount: number): void {
    unit.edgeArmed = true;
    unit.edgeUntil = until;
    unit.edgeBonus = amount;
}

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

function applyDot(state: RealmState, target: CombatUnit, name: string, group: "poison" | "burn" | "hot", raw: number, ticks: number, cleansable: boolean, source = name, delaySteps = 100): void {
    target.statuses.push({
        uid: state.uid++, name, group, value: raw, untilStep: state.stepIndex + delaySteps + Math.max(0, ticks - 1) * 100, nextTick: state.stepIndex + delaySteps,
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

function heal(state: RealmState, unit: CombatUnit, amount: number, source: string, sealGain = false): number {
    const missing = Math.max(0, unit.maxHp - unit.hp);
    const actual = Math.min(missing, Math.max(0, amount));
    unit.hp += actual;
    const overflow = Math.max(0, amount - actual);
    unit.overheal += overflow;
    unit.minHp = Math.min(unit.minHp, unit.hp);
    if (actual > 0 && state.enemy.templateId === "B002" && unit.side === "player" && !state.enemy.flags.final) {
        state.enemy.vitality = Math.min(100, state.enemy.vitality + actual * 0.3);
    }
    const guard = unit.hi.overhealShield;
    if (overflow > 0 && guard && state.stepIndex <= guard.until && guard.left > 0 && !source.includes("归元")) {
        const grant = Math.min(overflow, guard.left);
        guard.left -= grant;
        addShield(state, unit, grant, state.stepIndex + 600, "盘根", "talisman");
        log(state, { from: unit.side, to: unit.side, sourceId: "盘根", raw: grant, note: "溢疗转盾" });
    }
    log(state, { from: unit.side, to: unit.side, sourceId: source, heal: actual, raw: amount, hp: unit.hp, note: "治疗" });
    if (sealGain && actual > 0) addSealGain(state, unit, actual, state.actionKey ?? `heal:${source}:${state.stepIndex}`);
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
        let defender = unitOf(state, other(basic.side));
        if (attacker.hp <= 0) continue;
        if (attacker.hi.noBasic && attacker.hi.noBasic > 0) { attacker.hi.noBasic -= 1; continue; }
        let hit = buildBasic(state, attacker, defender, basic);
        // 冲突优先级：兵冢改目标先于沧溟收招。
        const redirect = attacker.hi.redirect;
        if (redirect) {
            attacker.hi.redirect = undefined;
            hit.raw = Math.max(redirect.minRaw, Math.min(redirect.maxRaw, hit.raw));
            hit.to = attacker.side;
            hit.redirected = true;
            defender = attacker;
        } else if (defender.hi.cangming && attacker.side !== defender.side) {
            defender.hi.cangming = undefined;
            const tide = Math.max(bPct(defender, 35), Math.min(bPct(defender, 100), floorStable(hit.raw)));
            const counter = blankHit(state.stepIndex, "T007", defender.side, attacker.side, tide, "spell", 1);
            counter.direct = true; counter.castIndex = state.seq++;
            queueHit(state, counter);
            log(state, { from: defender.side, sourceId: "T007", note: "收招·普攻", raw: tide, hp: defender.hp });
            continue;
        }
        state.hits.push(hit);
        const crow = attacker.hi.crow;
        if (crow && crow > 0 && !redirect) {
            attacker.hi.crow = crow - 1;
            if (attacker.hi.crow <= 0) attacker.hi.crow = undefined;
            // 复制与自然普攻共用同一根动作编号，但不计入法印。
            const copy = buildBasic(state, attacker, defender, { side: basic.side, nth: basic.nth, created: basic.created });
            copy.sourceId = "金乌复制";
            copy.echo = true;
            copy.muteSeal = true;
            state.hits.push(copy);
        }
        const bee = attacker.bee;
        if (bee && state.stepIndex <= bee.until && bee.charges > 0) {
            bee.charges -= 1;
            const extra = blankHit(state.stepIndex, bee.source, attacker.side, defender.side, bee.amount, "spell");
            extra.direct = false;
            extra.basic = false;
            state.hits.push(extra);
            if (bee.charges <= 0) attacker.bee = null;
        }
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
    let atk = stats.atk;
    const weaken = attacker.weaken;
    if (weaken && state.stepIndex <= weaken.until && weaken.charges > 0) {
        atk *= 1 - weaken.ratio;
        weaken.charges -= 1;
        if (weaken.charges <= 0) attacker.weaken = null;
    }
    let raw = atk;
    let pierce = 0;
    let pct = 0;
    let sunder = false;
    if (attacker.templateId === "B001" && order.nth % 4 === 0) {
        raw = atk * 1.6;
        sunder = true;
    } else {
        raw += consumeEdge(state, attacker);
        raw += consumeDrum(state, attacker);
        const hone = attacker.hone;
        if (hone && state.stepIndex <= hone.until && hone.charges > 0) {
            // 加在百分比之前，数值在施放时已经写死，这里不再吃灵性。
            raw += hone.bonus;
            pierce = Math.max(pierce, hone.pierce);
            hone.charges -= 1;
            if (hone.charges <= 0) attacker.hone = null;
        }
        const bloom = attacker.bloom;
        if (bloom && !bloom.used && state.stepIndex <= bloom.until) {
            raw += bloom.bonus;
            bloom.used = true;
        }
        if (attacker.emberArmed && state.stepIndex <= attacker.emberUntil) { raw += 10; attacker.emberArmed = false; reveal(attacker, "WT08"); }
        if (has(attacker, "DT06")) { raw += stats.armor * 0.15; reveal(attacker, "DT06"); }
        if (has(attacker, "WT02") && state.snap[attacker.side].ratio <= 0.4) { pct += 0.25; reveal(attacker, "WT02"); }
        if (has(attacker, "WT03") && order.nth % 4 === 0) { pct += 0.4; reveal(attacker, "WT03"); }
        if (has(attacker, "WT05") && target.ratio <= 0.3) { pct += 0.3; reveal(attacker, "WT05"); }
        if (has(attacker, "WT06") && defender.statuses.some(row => row.group === "poison" || row.group === "burn")) { pct += 0.18; reveal(attacker, "WT06"); }
        if (attacker.templateId === "E001" && order.nth % 4 === 0) raw += 12;
        if (has(attacker, "WT07")) { pierce = Math.max(pierce, 0.2); reveal(attacker, "WT07"); }
        raw *= 1 + pct;
    }
    return { step: state.stepIndex, sourceId: sunder ? "碎岩拳" : "普攻", from: attacker.side, to: defender.side, raw, kind: "attack", direct: true, pierce, segment: 1, castIndex: 0, created: order.created, basic: true, shred: 0, sunder, life: 0, shield: 0, reduced: 0 };
}

function mitigate(state: RealmState): void {
    const due = state.hits.filter(hit => hit.step === state.stepIndex && (hit.from !== hit.to || hit.redirected));
    state.hits = state.hits.filter(hit => hit.step !== state.stepIndex || (hit.from === hit.to && !hit.redirected));
    due.sort((a, b) => (a.kind === b.kind ? a.created - b.created || a.segment - b.segment : (a.kind === "spell" ? 0 : a.kind === "attack" ? 1 : 2) - (b.kind === "spell" ? 0 : b.kind === "attack" ? 1 : 2)));
    const budget: Record<Side, number> = { player: Math.max(0, state.player.hp), enemy: Math.max(0, state.enemy.hp) };
    for (const hit of due) {
        const defender = unitOf(state, hit.to);
        let pierce = hit.pierce;
        if (hit.direct && hit.kind !== "dot" && hit.raw > 0) {
            const opening = defender.sunder;
            if (opening && state.stepIndex <= opening.until && opening.charges > 0) {
                pierce = Math.max(pierce, opening.pierce);
                opening.charges -= 1;
                if (opening.charges <= 0) defender.sunder = null;
            }
        }
        const armor = state.snap[hit.to].stats.armor * (1 - pierce);
        let damage = hit.kind === "dot" ? hit.raw : hit.raw * 50 / (50 + Math.max(0, armor));
        if (hit.shred > 0) {
            const shredded = shredShields(state, defender, Math.min(hit.shred, shieldTotal(defender)));
            hit.shield += shredded;
        }
        if (hit.direct && hit.kind !== "dot" && defender.rock && state.stepIndex <= defender.rock.untilStep) {
            const cut = Math.min(damage * defender.rock.ratio, defender.rock.cap);
            damage -= cut;
            hit.reduced += cut;
            defender.rock = null;
        }
        damage = guardDamage(state, defender, hit, damage);
        const afterArmor = hit.kind === "dot" ? hit.raw * 50 / (50 + Math.max(0, armor)) : damage;
        const reducedByArmor = Math.max(0, hit.raw - (hit.kind === "dot" ? afterArmor : hit.raw * 50 / (50 + Math.max(0, armor))));
        hit.reduced += reducedByArmor;
        const rest = Math.max(0, (hit.kind === "dot" ? afterArmor : damage));
        const altar = defender.hi.altar;
        if (altar && state.stepIndex <= altar.until && hit.from === other(defender.side)) {
            altar.amount += rest;
            hit.reduced += rest;
            hit.shield = 0;
            hit.life = 0;
            log(state, { from: hit.from, to: hit.to, sourceId: hit.sourceId, castIndex: hit.castIndex, segment: hit.segment, raw: hit.raw, reduced: hit.reduced, shield: 0, life: 0, hp: defender.hp, note: "山河代受" });
            state.hits.push({ ...hit, step: -1 });
            continue;
        }
        const taken = hit.ignoreShield ? 0 : absorb(defender, rest);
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

function absorb(unit: CombatUnit, amount: number, breakShield = true, skipFrozen = false): number {
    let left = Math.max(0, amount);
    const layers = unit.shields.filter(row => row.amount > 0 && !(skipFrozen && row.frozenUntil != null)).sort((a, b) => {
        const ap = a.untilStep == null ? Number.POSITIVE_INFINITY : a.untilStep;
        const bp = b.untilStep == null ? Number.POSITIVE_INFINITY : b.untilStep;
        return ap === bp ? a.created - b.created : ap - bp;
    });
    let taken = 0;
    for (const layer of layers) {
        if (left <= 0) break;
        const use = Math.min(layer.amount, left);
        const before = layer.amount;
        layer.amount -= use;
        left -= use;
        taken += use;
        if (before > 1e-9 && layer.amount <= 1e-9 && unit.cocoon?.uid === layer.uid) {
            // 伤害和削盾打破才回血。归元、封灵这类主动消耗直接拆掉回血资格。
            if (breakShield) unit.cocoon.broken = true;
            else unit.cocoon = null;
        }
    }
    return taken;
}

function commit(state: RealmState): void {
    const due = state.pending;
    for (const hit of due) {
        const defender = unitOf(state, hit.to);
        const attacker = unitOf(state, hit.from);
        const applied = applyHitLife(state, hit, defender, attacker);
        hit.life = applied;
        defender.minHp = Math.min(defender.minHp, defender.hp);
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
    for (const hit of due) {
        if (!hit.basic || hit.life <= 0) continue;
        const defender = unitOf(state, hit.to);
        const thorn = defender.reflect;
        if (!thorn || state.stepIndex > thorn.until) continue;
        const raw = Math.min(hit.life * thorn.ratio, Math.max(0, thorn.cap - thorn.used));
        if (raw <= 0) continue;
        thorn.used += raw;
        const attacker = unitOf(state, hit.from);
        const absorbed = absorb(attacker, raw);
        const life = Math.min(attacker.hp, Math.max(0, raw - absorbed));
        attacker.hp = Math.max(0, attacker.hp - life);
        attacker.minHp = Math.min(attacker.minHp, attacker.hp);
        if (attacker.charge && life > 0) attacker.charge.damageTaken += life;
        log(state, { from: defender.side, to: attacker.side, sourceId: thorn.source, raw, shield: absorbed, life, hp: attacker.hp, note: "反伤" });
        if (thorn.used >= thorn.cap - 1e-9) defender.reflect = null;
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
            if (unit.hp > 0 && unit.leech && state.stepIndex <= unit.leech.until && unit.leech.charges > 0) {
                const times = Math.min(basics.length, unit.leech.charges);
                for (let index = 0; index < times; index += 1) heal(state, unit, unit.leech.amount, unit.leech.source);
                unit.leech.charges -= times;
                if (unit.leech.charges <= 0) unit.leech = null;
            }
            const bloom = unit.bloom;
            if (unit.hp > 0 && bloom && bloom.used) {
                unit.bloom = null;
                heal(state, unit, bloom.heal, bloom.source);
            }
            const beacon = unit.beacon;
            if (unit.hp > 0 && beacon && !beacon.used && state.stepIndex <= beacon.until) {
                beacon.used = true;
                applyDot(state, unitOf(state, other(unit.side)), "烽燧灼烧", "burn", beacon.amount, beacon.ticks, true, beacon.source);
            }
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
    for (const counter of state.counters) {
        const attacker = unitOf(state, counter.from);
        const defender = unitOf(state, counter.to);
        if (attacker.hp <= 0 || defender.hp <= 0) continue;
        const armor = Math.max(0, currentStats(state, defender).armor);
        const damage = floorStable(counter.raw * 50 / (50 + armor));
        const absorbed = absorb(defender, damage);
        const life = Math.min(defender.hp, Math.max(0, damage - absorbed));
        defender.hp = Math.max(0, defender.hp - life);
        defender.minHp = Math.min(defender.minHp, defender.hp);
        if (defender.charge && life > 0) defender.charge.damageTaken += life;
        log(state, {
            from: counter.from, to: counter.to, sourceId: counter.source, raw: counter.raw,
            reduced: Math.max(0, counter.raw - damage), shield: absorbed, life, hp: defender.hp, note: "反击",
        });
    }
    state.counters = [];
    for (const unit of [state.player, state.enemy]) {
        if (unit.cocoon?.broken && unit.hp > 0) {
            const cocoon = unit.cocoon;
            unit.cocoon = null;
            heal(state, unit, cocoon.heal, cocoon.source);
        }
    }
    if (alive.length === 2) {
        bossThresholds(state, state.enemy);
        eliteThresholds(state, state.enemy);
    }
    // 转阶段（含首领换套）清掉阶段限定的剑痕、劫香与移劫记录。
    if (state.enemy.phase !== state.lastPhase || state.enemy.setIndex !== state.lastSet) {
        state.lastPhase = state.enemy.phase;
        state.lastSet = state.enemy.setIndex;
        state.enemy.hi.mark = undefined;
        state.enemy.hi.lifeLog = [];
        state.hiScripts = state.hiScripts.filter(row => !(row.kind === "calamity" && row.side !== state.enemy.side));
    }
    checkSeals(state);
    settleHiScripts(state);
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
    // 镇狱·核心招镇压：仅该次效果数值降低 30%，用后清除。
    const weakFactor = takeSuppressWeak(unit, charge.kind) ? 0.7 : 1;
    if (charge.kind === "regen") {
        if (broken || unit.hp <= 0) state.challenges.regenInterrupted = true;
        else if (unit.hp > 0) { heal(state, unit, Math.floor((unit.phase >= 2 ? 80 : 65) * weakFactor + 1e-9), "回生术"); unit.flags.regenDone = Number(unit.flags.regenDone || 0) + 1; }
        unit.regenReady = state.stepIndex + 1500;
    } else if (charge.kind === "spring") {
        if (broken || unit.hp <= 0) state.challenges.springInterrupted = true;
        else if (unit.hp > 0) heal(state, unit, Math.floor((70 + 2 * Number(unit.flags.lockedVitality || 0)) * weakFactor + 1e-9), "枯木逢春");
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
        if (!unit.flags.springUsed && ratio <= 0.3 && !unit.flags.final && scriptBlockedUntil(state, unit, "spring") === 0) {
            unit.flags.springUsed = true;
            unit.flags.lockedVitality = unit.vitality;
            unit.vitality = 0;
            unit.charge = { id: "spring", untilStep: state.stepIndex + 600, armorZero: true, pauseAttack: true, pauseRage: false, damageTaken: 0, threshold: 120, kind: "spring", started: state.stepIndex };
        }
        if (unit.phase < 3 && !unit.charge && state.stepIndex >= unit.regenReady && unit.vitality >= 50 && ratio <= 0.85 &&
            scriptBlockedUntil(state, unit, "regen") === 0) {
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
        if (unit.chargeEdge && state.stepIndex > unit.chargeEdge.until) unit.chargeEdge = null;
        if (unit.weaken && state.stepIndex > unit.weaken.until) unit.weaken = null;
        if (unit.bee && state.stepIndex > unit.bee.until) unit.bee = null;
        if (unit.reflect && state.stepIndex > unit.reflect.until) unit.reflect = null;
        if (unit.leech && state.stepIndex > unit.leech.until) unit.leech = null;
        if (unit.flatGuard && state.stepIndex > unit.flatGuard.until) unit.flatGuard = null;
        if (unit.overGuard && state.stepIndex > unit.overGuard.until) unit.overGuard = null;
        if (unit.drum && state.stepIndex > unit.drum.until) unit.drum = null;
        if (unit.sunder && state.stepIndex > unit.sunder.until) unit.sunder = null;
        if (unit.decoy && state.stepIndex > unit.decoy.until) unit.decoy = null;
        if (unit.banner && state.stepIndex > unit.banner.until) unit.banner = null;
        if (unit.dynamicArmor && state.stepIndex > unit.dynamicArmor.until) unit.dynamicArmor = null;
        if (unit.hone && state.stepIndex > unit.hone.until) unit.hone = null;
        if (unit.parry && state.stepIndex > unit.parry.until) unit.parry = null;
        if (unit.bloom && state.stepIndex > unit.bloom.until) unit.bloom = null;
        if (unit.beacon && state.stepIndex > unit.beacon.until) unit.beacon = null;
        if (unit.stake && state.stepIndex > unit.stake.until) unit.stake = null;
        const cocoon = unit.cocoon;
        if (cocoon && !unit.shields.some(row => row.uid === cocoon.uid)) unit.cocoon = null;
        if (unit.pauseUntil >= 0 && state.stepIndex > unit.pauseUntil) unit.pauseUntil = -1;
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
    // 长生的临时上限只在本场有效，战后恢复原上限并截断超额生命。
    for (const unit of [state.player, state.enemy]) {
        if (unit.maxHp > unit.hi.entryMax) {
            unit.maxHp = unit.hi.entryMax;
            unit.hp = Math.min(unit.hp, unit.maxHp);
        }
    }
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


/* ================= 地 / 天 / 仙 三阶战斗机制 ================= */

const MERGE_IDS = ["L001", "F020", "L016", "L022"];

function isHighTier(id: string): boolean {
    return id.length === 4 && (id[0] === "D" || id[0] === "T" || id[0] === "S");
}
function hPct(unit: CombatUnit, pct: number): number {
    return Math.floor((unit.hi.entryMax || unit.maxHp) * pct / 100 + 1e-9);
}
/** 术法基准值 B 的百分比：不随装备生命或长生等临时上限成长。 */
function bPct(unit: CombatUnit, pct: number): number {
    return Math.floor((unit.spellBase || unit.hi.entryMax || unit.maxHp) * pct / 100 + 1e-9);
}
function dpow(cast: PlannedCast, base: number): number {
    return floorStable(scale(cast, base) * (1 + (cast.banner || 0)));
}
function highHit(state: RealmState, cast: PlannedCast, raw: number, opts: Partial<HitInst> = {}, delay = 0, segment = 1): void {
    const hit = blankHit(state.stepIndex + Math.round(delay * 100), cast.def.id, cast.side, other(cast.side), Math.max(0, raw), "spell", segment);
    hit.castIndex = cast.castIndex;
    hit.direct = true;
    if (cast.echo) hit.echo = true;
    if (cast.muteSeal || cast.echo) hit.muteSeal = true;
    Object.assign(hit, opts);
    queueHit(state, hit);
}
function applyHiDot(state: RealmState, target: CombatUnit, name: string, group: "poison" | "burn" | "hot", raw: number, ticks: number, delaySteps: number, source: string, owner: Side, prairie = false): StatusInst {
    applyDot(state, target, name, group, raw, ticks, group !== "hot", source, delaySteps);
    const row = target.statuses[target.statuses.length - 1];
    row.owner = owner;
    if (prairie) row.prairie = true;
    return row;
}
function isPrimaryHeal(def: TalismanDef): boolean {
    return ["heal", "hot", "lowHeal", "leech", "bloom", "wither", "wash", "tide", "toxinHeal", "springHeal",
        "longevity", "jianmu", "heavenRiver", "vermilion", "daoFruit", "traceLight", "shiftCalamity", "calamityEnd"].includes(def.kind);
}

function recordHistory(state: RealmState): void {
    const now = state.stepIndex;
    for (const unit of [state.player, state.enemy]) {
        const list = state.history[unit.side];
        list.push({
            step: now, hp: unit.hp,
            shields: unit.shields.map(row => ({ ...row })),
            statuses: unit.statuses.map(row => ({ ...row })),
        });
        while (list.length > 0 && list[0].step < now - 650) list.shift();
    }
}

function bossNextThreshold(target: CombatUnit): number | null {
    if (target.rank !== "boss") return null;
    const list = target.templateId === "B001" ? [0.7, 0.3] : [0.65, 0.3];
    const ratio = target.maxHp > 0 ? target.hp / target.maxHp : 0;
    for (const th of list) if (ratio > th + 1e-9) return th;
    return null;
}
function executeTarget(state: RealmState, target: CombatUnit, source: string): void {
    const th = bossNextThreshold(target);
    target.hi.mark = undefined;
    target.hi.lifeLog = [];
    state.hiScripts = state.hiScripts.filter(row => !(row.kind === "calamity" && row.side !== target.side));
    if (th != null) {
        target.hp = Math.min(target.hp, Math.max(1, Math.floor(target.maxHp * th)));
        log(state, { from: target.side, to: target.side, sourceId: source, life: 0, hp: target.hp, note: "斩决·转阶段" });
    } else {
        target.minHp = Math.min(target.minHp, 0);
        target.hp = 0;
        log(state, { from: target.side, to: target.side, sourceId: source, life: 0, hp: 0, note: "斩决" });
    }
}

function addSealGain(state: RealmState, unit: CombatUnit, amount: number, actionKey: string): void {
    if (amount <= 0 || unit.hi.seals == null || unit.hi.seals >= 3) return;
    if (state.muteSeal > 0 || (state.freeze && state.freeze.left > 0)) return;
    if (unit.hi.sealGranted === actionKey) return;
    const T = unit.hi.sealT || 0;
    if (T <= 0) return;
    if (unit.hi.sealProgress == null) unit.hi.sealProgress = 0;
    unit.hi.sealProgress = Math.min(T, unit.hi.sealProgress + amount);
    if (unit.hi.sealProgress + 1e-9 >= T && state.stepIndex - (unit.hi.sealLast ?? -9999) >= 200) {
        unit.hi.seals += 1;
        unit.hi.sealProgress = 0;
        unit.hi.sealLast = state.stepIndex;
        unit.hi.sealGranted = actionKey;
        log(state, { from: unit.side, to: unit.side, sourceId: "S010", note: "得印", raw: unit.hi.seals, hp: unit.hp });
    }
}

function endSealGame(state: RealmState): void {
    for (const unit of [state.player, state.enemy]) {
        unit.hi.seals = undefined;
        unit.hi.sealProgress = undefined;
        unit.hi.sealLast = undefined;
        unit.hi.sealT = undefined;
        unit.hi.sealGranted = undefined;
    }
    state.sealPhase = undefined;
    state.sealIndex = undefined;
}

function trySoul(state: RealmState, target: CombatUnit): boolean {
    if (target.hi.sxUsed) return false;
    const slot = target.slots.find(row => row && row.talismanId === "S003" && row.count > 0);
    if (!slot) return false;
    slot.count -= 1;
    slot.revealed = true;
    target.hi.sxUsed = true;
    target.hp = target.maxHp;
    target.statuses = target.statuses.filter(row => row.group === "trait");
    target.shields = [];
    state.basics = state.basics.filter(row => row.side !== target.side);
    state.casts = state.casts.filter(row => row.side !== target.side);
    addShield(state, target, bPct(target, 50), state.stepIndex + 800, "S003", "talisman");
    target.progress = 0;
    target.minHp = Math.max(target.minHp, target.hp);
    state.basics.push({ side: target.side, nth: target.basicCount + 1, created: state.seq++ });
    log(state, { from: target.side, to: target.side, sourceId: "S003", note: "还魂", hp: target.hp });
    return true;
}

function restoreAvatarBody(state: RealmState, unit: CombatUnit, died: boolean): void {
    const avatar = unit.hi.avatar;
    if (!avatar) return;
    unit.hi.avatar = undefined;
    unit.hp = avatar.saved.hp;
    unit.statuses = avatar.saved.statuses.filter(row => row.untilStep > state.stepIndex);
    unit.shields = avatar.saved.shields.filter(row => row.amount > 0 && (row.untilStep == null || row.untilStep > state.stepIndex));
    unit.progress = avatar.saved.progress;
    unit.minHp = Math.min(unit.minHp, unit.hp);
    log(state, { from: unit.side, to: unit.side, sourceId: "S011", note: died ? "化身归体·碎" : "化身归体", hp: unit.hp });
}

interface LoseOpts {
    immortal?: boolean;
    direct?: boolean;
    source: string;
    attacker?: CombatUnit;
    executed?: boolean;
    actionKey?: string;
    noAltar?: boolean;
}

/** 生命扣除统一入口：山河代受、不周限损、斩决、道果、朱雀、还魂都在这里结算。返回实际扣血。 */
function loseLife(state: RealmState, target: CombatUnit, amount: number, opts: LoseOpts): number {
    if (amount <= 0 || target.hp <= 0) return 0;
    const now = state.stepIndex;
    const attacker = opts.attacker && opts.attacker.hp > 0 ? opts.attacker : undefined;
    if (target.hi.altar && now <= target.hi.altar.until && !opts.noAltar && attacker && attacker.side !== target.side) {
        target.hi.altar.amount += amount;
        log(state, { from: target.side, to: target.side, sourceId: opts.source, raw: amount, note: "山河代受" });
        return 0;
    }
    let loss = amount;
    const bz = target.hi.buzhu;
    if (bz && opts.direct && !opts.immortal) {
        const action = opts.actionKey || opts.source;
        if (bz.actionId === action) {
            const room = Math.max(0, bz.cap - bz.used);
            loss = Math.min(loss, room);
            bz.used += loss;
        } else if (bz.charges > 0) {
            bz.charges -= 1;
            bz.actionId = action;
            bz.used = 0;
            loss = Math.min(loss, bz.cap);
            bz.used += loss;
        }
    }
    const action = opts.actionKey || opts.source;
    if (!opts.executed && loss > 0 && target.hp - loss <= 0) {
        const fruits = target.hi.fruit || 0;
        if (fruits > 0 && !(target.hi.fruitActions || []).includes(action)) {
            target.hi.fruit = fruits - 1;
            if (!target.hi.fruitActions) target.hi.fruitActions = [];
            target.hi.fruitActions.push(action);
            target.hp = Math.floor(target.maxHp * 0.5);
            target.minHp = Math.min(target.minHp, target.hp);
            log(state, { from: target.side, to: target.side, sourceId: "S004", raw: 0, note: "道果碎", hp: target.hp });
            if (attacker) immortalDamage(state, attacker, bPct(target, 25), "S004", target, "fruit:" + action);
            return 0;
        }
        if (target.hi.vermilion) {
            target.hi.vermilion = false;
            target.hp = Math.floor(target.maxHp * 0.6);
            target.minHp = Math.min(target.minHp, target.hp);
            target.statuses = target.statuses.filter(row => row.group !== "poison" && row.group !== "burn");
            log(state, { from: target.side, to: target.side, sourceId: "T011", raw: 0, note: "朱雀涅槃", hp: target.hp });
            if (attacker) immortalDamage(state, attacker, bPct(target, 40), "T011", target, "vermilion:" + action);
            return 0;
        }
    }
    if (loss > 0) {
        target.hp = Math.max(0, target.hp - loss);
        target.minHp = Math.min(target.minHp, target.hp);
        if (attacker && attacker.side !== target.side && loss > 0) {
            if (!target.hi.lifeLog) target.hi.lifeLog = [];
            target.hi.lifeLog.push({ step: now, amount: loss });
        }
        if (target.hp <= 0) {
            if (opts.executed) executeTarget(state, target, opts.source);
            else if (target.hi.avatar) { target.hp = 1; restoreAvatarBody(state, target, true); }
            else trySoul(state, target);
        }
    }
    if (target.hp > 0 && opts.direct && target.hi.mark && now <= target.hi.mark.until && target.hp <= target.hi.mark.threshold + 1e-9) {
        target.hi.mark = undefined;
        executeTarget(state, target, "S001");
    }
    return loss;
}

function immortalDamage(state: RealmState, target: CombatUnit, amount: number, source: string, attacker?: CombatUnit, actionKey?: string): number {
    if (target.hp <= 0 || amount <= 0) return 0;
    const used = loseLife(state, target, Math.floor(amount + 1e-9), {
        immortal: true, direct: false, source, attacker, actionKey,
    });
    log(state, { from: attacker?.side ?? "", to: target.side, sourceId: source, raw: amount, life: used, hp: target.hp, note: "仙法扣血" });
    return used;
}

function applyHitLife(state: RealmState, hit: HitInst, defender: CombatUnit, attacker: CombatUnit): number {
    if (hit.life <= 0) return 0;
    const actionKey = hit.castIndex ? `c${hit.castIndex}:${hit.from}` : `b${hit.created}:${hit.from}`;
    const loss = loseLife(state, defender, hit.life, {
        direct: hit.direct && hit.kind !== "dot", source: hit.sourceId, attacker, actionKey, executed: !!hit.executed,
    });
    if (defender.charge && loss > 0) defender.charge.damageTaken += loss;
    if (hit.sevenStar && attacker && attacker.hp > 0) {
        const gain = Math.min(bPct(attacker, 75), Math.max(0, Math.floor(hit.raw - loss)));
        if (gain > 0) addShield(state, attacker, gain, state.stepIndex + 800, "T018", "talisman");
    }
    if (attacker && attacker.side !== defender.side && hit.kind !== "dot" && (hit.shield > 0 || loss > 0) && !hit.sourceId.startsWith("反") && !hit.muteSeal) {
        addSealGain(state, attacker, hit.shield + loss, actionKey);
    }
    return loss;
}

function checkSeals(state: RealmState): void {
    if (state.sealPhase == null) return;
    // 自然死亡或转阶段先发生，印局立即结束。
    if (state.player.hp <= 0 || state.enemy.hp <= 0) { endSealGame(state); return; }
    if (state.enemy.phase !== state.sealPhase || state.enemy.setIndex !== state.sealIndex) {
        log(state, { from: "player", to: "enemy", sourceId: "S010", note: "印局结束" });
        endSealGame(state);
        return;
    }
    for (const unit of [state.player, state.enemy]) {
        if (unit.hi.seals == null) continue;
        const T = unit.hi.sealT || 0;
        if (unit.hi.seals < 3 && T > 0 && (unit.hi.sealProgress ?? 0) + 1e-9 >= T && state.stepIndex - (unit.hi.sealLast ?? -9999) >= 200) {
            unit.hi.seals += 1;
            unit.hi.sealProgress = 0;
            unit.hi.sealLast = state.stepIndex;
            unit.hi.sealGranted = `tick:${state.stepIndex}`;
            log(state, { from: unit.side, to: unit.side, sourceId: "S010", note: "得印", raw: unit.hi.seals, hp: unit.hp });
        }
        if (unit.hi.seals >= 3) {
            const foe = unitOf(state, other(unit.side));
            endSealGame(state);
            log(state, { from: unit.side, to: foe.side, sourceId: "S010", note: "三印归零" });
            if (foe.hp > 0) loseLife(state, foe, foe.hp, { source: "S010", attacker: unit, actionKey: `seal:${state.stepIndex}` });
            return;
        }
    }
}

function shredShields(state: RealmState, unit: CombatUnit, amount: number): number {
    let left = Math.max(0, amount);
    const layers = unit.shields.filter(row => row.amount > 0 && !(row.frozenUntil != null && state.stepIndex <= row.frozenUntil))
        .sort((a, b) => {
            const ap = a.untilStep == null ? Number.POSITIVE_INFINITY : a.untilStep;
            const bp = b.untilStep == null ? Number.POSITIVE_INFINITY : b.untilStep;
            return ap === bp ? a.created - b.created : ap - bp;
        });
    let removed = 0;
    for (const layer of layers) {
        if (left <= 0) break;
        const use = Math.min(layer.amount, left);
        layer.amount -= use;
        left -= use;
        removed += use;
    }
    return removed;
}

function prairieBacklash(state: RealmState, cleanser: CombatUnit, row: StatusInst): void {
    if (!row.prairie) return;
    const remaining = Math.floor((row.tickRaw ?? 0) * (row.ticksLeft ?? 0));
    row.ticksLeft = 0;
    if (remaining > 0 && cleanser.hp > 0) {
        const caster = unitOf(state, other(cleanser.side));
        immortalDamage(state, cleanser, remaining, "T012", caster);
    }
}
function cleansePoisonBurn(state: RealmState, unit: CombatUnit): void {
    unit.statuses = unit.statuses.filter(row => {
        const bad = (row.group === "poison" || row.group === "burn") && row.cleansable;
        if (bad) prairieBacklash(state, unit, row);
        return !bad;
    });
}
function removeBestDebuff(state: RealmState, unit: CombatUnit): void {
    const row = bestStatus(unit, "debuff");
    if (!row) return;
    prairieBacklash(state, unit, row);
    unit.statuses = unit.statuses.filter(item => item !== row);
}
function cleanseNegatives(state: RealmState, unit: CombatUnit): void {
    unit.statuses = unit.statuses.filter(row => {
        const bad = (row.group === "debuff" || ((row.group === "poison" || row.group === "burn") && row.cleansable)) && row.cleansable !== false;
        if (bad) prairieBacklash(state, unit, row);
        return !bad;
    });
}
function clearEnemyBuffs(foe: CombatUnit): void {
    // 天河只驱散攻击向普通正面（属性增益、限次强化、待发反击），防御向护甲增益保留。
    foe.statuses = foe.statuses.filter(row => !(row.group === "buff" && row.dispellable && row.stat !== "armor"));
    foe.hone = null;
    foe.parry = null;
}

function settleHiScripts(state: RealmState): void {
    const due = state.hiScripts.filter(row => row.step <= state.stepIndex);
    state.hiScripts = state.hiScripts.filter(row => row.step > state.stepIndex);
    for (const row of due) {
        const unit = unitOf(state, row.side);
        const foe = unitOf(state, other(row.side));
        if (row.kind === "calamity") {
            if (unit.hp > 0 && foe.hp > 0) {
                const missing = Math.max(0, foe.maxHp - foe.hp);
                const dmg = Math.min(missing, bPct(unit, 150));
                immortalDamage(state, foe, dmg, "S007", unit);
            }
        } else if (row.kind === "altarEnd") {
            const altar = unit.hi.altar;
            if (altar) {
                unit.hi.altar = undefined;
                if (unit.hp > 0 && foe.hp > 0) {
                    const dmg = bPct(unit, 55) + Math.min(Math.floor(altar.amount), bPct(unit, 100));
                    immortalDamage(state, foe, dmg, "S009", unit);
                }
            }
        } else if (row.kind === "avatarEnd") {
            restoreAvatarBody(state, unit, false);
        }
    }
}

function estimateCastRaw(state: RealmState, cast: PlannedCast): number {
    const def = cast.def;
    const caster = unitOf(state, cast.side);
    const H = caster.spellBase || caster.hi.entryMax;
    const S = (amount: number) => Math.max(0, scale(cast, amount) * (1 + (cast.banner || 0)));
    const P = (pct: number) => Math.floor(H * pct / 100);
    if (def.kind === "multi") return (def.hits ?? []).reduce((sum, hit) => sum + S(hit.amount), 0);
    if (def.kind === "wheel") return S(def.amount ?? 0) * 2;
    if (def.kind === "poison" || def.kind === "burn") return 0;
    if (def.kind === "hit" || def.kind === "payHit" || def.kind === "shred" || def.kind === "shieldHit" || def.kind === "progressHit"
        || def.kind === "burnHit" || def.kind === "bloodHit" || def.kind === "armorHit" || def.kind === "buffHit" || def.kind === "speedHit" || def.kind === "execute") {
        return S(def.amount ?? 0);
    }
    if (def.kind === "forgeBlade") return S(92);
    if (def.kind === "twinMerge") return S(90);
    if (def.kind === "unplate") return S(80);
    if (def.kind === "kindleBurn") return S(90);
    if (def.kind === "burnContract") return S(92);
    if (def.kind === "sinkEarth") return S(85);
    if (def.kind === "misfortune") return S(80);
    if (def.kind === "stealArt") return S(85);
    if (def.kind === "sunStrike") return currentStats(state, unitOf(state, cast.side)).atk + 65;
    if (def.kind === "myriadSwords") return P(45) + currentStats(state, unitOf(state, cast.side)).atk * 3;
    if (def.kind === "whiteTiger") return P(65) + Math.min(P(40), shieldTotal(unitOf(state, other(cast.side))));
    if (def.kind === "armory") return P(45);
    if (def.kind === "guKing") return P(45);
    if (def.kind === "jianmu") return currentStats(state, unitOf(state, cast.side)).atk;
    if (def.kind === "heavenRiver") return P(35);
    if (def.kind === "burnHeaven") return P(70);
    if (def.kind === "prairieFire") return P(55);
    if (def.kind === "earthVein") return P(60);
    if (def.kind === "prisonSeal") return P(55);
    if (def.kind === "forbidArt") return P(50);
    if (def.kind === "sevenStars") return P(75);
    if (def.kind === "immortalSlash") return P(50);
    if (def.kind === "shiftCalamity") return P(55);
    if (def.kind === "calamityEnd") return P(65);
    if (def.kind === "goldenCrow") return P(70);
    return def.amount ? S(def.amount) : 0;
}

function replayCast(state: RealmState, cast: PlannedCast): void {
    const unit = unitOf(state, cast.side);
    const foe = unitOf(state, other(cast.side));
    const def = cast.def;
    if (def.kind === "cleansePoison") cleansePoisonBurn(state, unit);
    if (def.kind === "dispelDebuff") removeBestDebuff(state, unit);
    if (def.kind === "dispelBuff") removeBest(foe, "buff");
    if (def.kind === "edge") armEdge(unit, state.stepIndex + Math.round((def.duration ?? 6) * 100), def.amount ?? 28);
    if (def.kind === "stat" || def.kind === "payStat") putStat(state, unitOf(state, def.amount != null && def.amount < 0 ? other(cast.side) : cast.side), def);
    if (def.kind === "shield") {
        addShield(state, unit, scale(cast, def.amount ?? 0), state.stepIndex + Math.round((def.duration ?? 6) * 100), def.id, "talisman");
    }
    if (def.kind === "rock") unit.rock = { untilStep: state.stepIndex + Math.round((def.duration ?? 5) * 100), ratio: def.ratio ?? 0.7, cap: def.cap ?? 65 };
    if (def.kind === "progress") {
        unit.progress += Math.round((def.amount ?? 0) * PROG_SCALE);
        if (unit.progress >= PROG_SCALE) {
            unit.progress -= PROG_SCALE;
            state.basics.push({ side: unit.side, nth: unit.basicCount + 1, created: state.seq++ });
        }
    }
    applySpiritCast(state, cast);
    scheduleOffense(state, cast);
    applyMystic(state, cast);
}

/** 天机、化身、寒狱即时施放的来源：不耗公共间隔，不产生封禅法印，不能嵌套金乌复制。 */
function instantCastByDef(state: RealmState, unit: CombatUnit, id: string, slot = -1): boolean {
    const def = talismanById(id);
    const stats = currentStats(state, unit);
    unit.castCount += 1;
    const cast: PlannedCast = { side: unit.side, def, spirit: stats.spirit, bonus: 0, castIndex: unit.castCount, pay: def.pay ?? 0, slot, banner: 0, muteSeal: true };
    cast.bonus = bonusFor(state, unit, cast);
    if (cast.pay > 0) unit.hp -= cast.pay;
    cast.banner = takeBanner(state, cast);
    const previous = state.actionKey;
    state.actionKey = `c${cast.castIndex}:${cast.side}`;
    state.muteSeal += 1;
    if (isHighTier(id)) resolveHighCast(state, cast);
    else replayCast(state, cast);
    state.muteSeal = Math.max(0, state.muteSeal - 1);
    state.actionKey = previous;
    return true;
}

function echoCrow(state: RealmState, cast: PlannedCast): void {
    if (cast.echo) return;
    const unit = unitOf(state, cast.side);
    const foe = unitOf(state, other(cast.side));
    const id = cast.def.id;
    if (!/^[FLXD]\d{3}$/.test(id)) return;
    const charges = unit.hi.crow;
    if (!charges || charges <= 0) return;
    // 原目标失效时本次复制取消并保留额度。
    if (foe.hp <= 0) return;
    unit.hi.crow = charges - 1;
    if (unit.hi.crow <= 0) unit.hi.crow = undefined;
    const copy: PlannedCast = { ...cast, echo: true, mergeBonus: undefined, slot: -1, muteSeal: true };
    log(state, { from: unit.side, sourceId: "S008", note: "金乌复制", raw: unit.hi.crow ?? 0, hp: unit.hp });
    const previous = state.actionKey;
    state.actionKey = `c${cast.castIndex}:${cast.side}`;
    state.muteSeal += 1;
    if ((id === "D004" || id === "D005") && unit.hp >= unit.maxHp) {
        // 目标仍有效但没有合法施放条件：改打 30%H 直伤。
        highHit(state, copy, bPct(unit, 30));
    } else if (isHighTier(id)) {
        resolveHighCast(state, copy);
    } else {
        replayCast(state, copy);
    }
    state.muteSeal = Math.max(0, state.muteSeal - 1);
    state.actionKey = previous;
}

/** 蛊王夺药按对手符文的原始治疗量结算（含天阶及以上的比例治疗）。 */
function estimateHealBase(unit: CombatUnit, def: TalismanDef, stats: Stats): number {
    const S = (amount: number) => Math.max(0, Math.floor(amount * (1 + 0.02 * stats.spirit) + 1e-9));
    if (def.kind === "heavenRiver") return bPct(unit, 55);
    if (def.kind === "jianmu") return bPct(unit, 55);
    if (def.kind === "longevity") return bPct(unit, 30);
    if (def.kind === "vermilion") return bPct(unit, 40);
    if (def.kind === "daoFruit") return Math.max(0, unit.maxHp - unit.hp);
    if (def.kind === "springHeal") return S(90) + 45;
    if (def.kind === "toxinHeal") return S(95) + 35;
    if (def.kind === "traceLight") return bPct(unit, 60);
    if (def.kind === "shiftCalamity") return bPct(unit, 40);
    if (def.kind === "calamityEnd") return 0;
    if (def.kind === "sevenStars") return bPct(unit, 75);
    if (def.kind === "tide") return S(def.amount ?? 55);
    if (def.kind === "wash") return S(def.amount ?? 60) + S(def.alt ?? 25) * (def.ticks ?? 2);
    if (def.kind === "lowHeal") return S(def.alt ?? def.amount ?? 0);
    if (def.kind === "hot" || def.kind === "bloom" || def.kind === "wither" || def.kind === "leech") return S((def.amount ?? 0) + (def.alt ?? 0) * Math.max(0, (def.ticks ?? 1) - 1));
    return S(def.amount ?? 0);
}

/** 寒狱冻结期间每步可用的动作：施放时已在符匣的凡至地阶实物符，或放弃本步（slot = -1）走默认普攻。 */
export function freezeAllowed(state: RealmState, side: Side, slot: number): { ok: boolean; reason: string } {
    const freeze = state.freeze;
    if (!freeze || freeze.left <= 0) return { ok: false, reason: "未处于时停" };
    const unit = unitOf(state, side);
    if (freeze.side !== side) return { ok: false, reason: "时停中" };
    if (unit.hp <= 0) return { ok: false, reason: "已经无法行动" };
    if (slot === -1) return { ok: true, reason: "" };
    const bound = slot >= 0 && slot < 5 ? unit.slots[slot] : null;
    if (!bound) return { ok: false, reason: "时停中只能使用符匣里的实物符" };
    if (bound.talismanId !== freeze.ids[slot]) return { ok: false, reason: "只能使用施放时已在符匣的符" };
    if (bound.count <= 0) return { ok: false, reason: "库存不足" };
    if (!/^[FLXD]\d{3}$/.test(bound.talismanId)) return { ok: false, reason: "时停中只能使用凡至地阶实物符" };
    if ((bound.talismanId === "D004" || bound.talismanId === "D005") && unit.hp >= unit.maxHp) return { ok: false, reason: "满血不能使用即时治疗" };
    return { ok: true, reason: "" };
}

function resolveHighCast(state: RealmState, cast: PlannedCast): void {
    const unit = unitOf(state, cast.side);
    const foe = unitOf(state, other(cast.side));
    const def = cast.def;
    const now = state.stepIndex;
    const B = bPct(unit, 100);
    /* ---------- 地阶 ---------- */
    if (def.kind === "forgeBlade") {
        const shield = shieldTotal(unit);
        const cap = 40 + 2 * Math.floor(currentStats(state, unit).atk);
        const extra = Math.min(cap, Math.floor(Math.min(shield, 80) * 0.5 + Math.max(0, shield - 80) * 0.25 + 1e-9));
        highHit(state, cast, dpow(cast, 92) + extra);
    }
    if (def.kind === "twinMerge") {
        highHit(state, cast, dpow(cast, 45), {}, 0, 1);
        highHit(state, cast, dpow(cast, 45), {}, 0, 2);
        unit.hi.merge = { until: now + 600, ids: MERGE_IDS };
    }
    if (def.kind === "unplate") {
        const buffs = foe.statuses.filter(row => row.group === "buff" && row.dispellable && row.stat === "armor");
        foe.statuses = foe.statuses.filter(row => !buffs.includes(row));
        refreshCombatStat(state, foe, `${def.name}·削甲`, "debuff", "armor", -22, now + 1000, def.id);
        highHit(state, cast, dpow(cast, 80) + (buffs.length > 0 ? 25 : 0));
    }
    if (def.kind === "toxinHeal") {
        heal(state, unit, dpow(cast, 95), def.id, true);
        let remain = 0;
        for (const row of foe.statuses) {
            if (row.group === "poison" && (row.owner == null || row.owner === cast.side)) remain += (row.tickRaw ?? 0) * (row.ticksLeft ?? 0);
        }
        const bonus = Math.min(35, Math.floor(remain * 0.5 + 1e-9));
        if (bonus > 0) heal(state, unit, bonus, def.id, true);
    }
    if (def.kind === "springHeal") {
        heal(state, unit, dpow(cast, 90), def.id, true);
        const horizon = now + 300;
        let copy = 0;
        for (const row of unit.statuses) {
            if (row.group !== "hot" || (row.ticksLeft ?? 0) <= 0) continue;
            const total = row.ticksLeft ?? 0;
            const next = row.nextTick ?? now + 100;
            const floorStep = row.copiedMax != null ? row.copiedMax + 100 : next;
            let found = false;
            for (let k = 0; k < total; k += 1) {
                const step = next + k * 100;
                if (step >= floorStep && step <= horizon) { copy += row.tickRaw ?? 0; found = true; }
            }
            if (found) row.copiedMax = Math.max(row.copiedMax ?? 0, horizon);
        }
        const bonus = Math.min(45, Math.floor(copy + 1e-9));
        if (bonus > 0) heal(state, unit, bonus, def.id, true);
    }
    if (def.kind === "rootBarrier") {
        addShield(state, unit, dpow(cast, 90), now + 800, def.id, "talisman");
        unit.hi.overhealShield = { until: now + 600, left: 60 };
    }
    if (def.kind === "xuanwuWard") {
        unit.hi.xuanwu = { until: now + 800, left: dpow(cast, 120) };
    }
    if (def.kind === "tideShift") {
        const back = Math.min(foe.progress, Math.round(0.8 * PROG_SCALE));
        foe.progress -= back;
        if (back > 0 && !controlLocked(foe, now)) armControl(foe, now, now, now + 300);
        const actual = back / PROG_SCALE * 100;
        pushProgress(state, unit, (100 + actual / 2) / 100);
    }
    if (def.kind === "frostSeal") {
        const old = unit.shields.filter(row => row.amount > 0 && !(row.frozenUntil != null && row.frozenUntil > now)).sort((a, b) =>
            (a.untilStep == null ? Number.POSITIVE_INFINITY : a.untilStep) - (b.untilStep == null ? Number.POSITIVE_INFINITY : b.untilStep) || a.created - b.created)[0];
        if (old) old.frozenUntil = now + 600;
        addShield(state, unit, dpow(cast, 95), now + 800, def.id, "talisman");
    }
    if (def.kind === "kindleBurn") {
        highHit(state, cast, dpow(cast, 90));
        let budget = 30;
        let extracted = 0;
        const burns = foe.statuses.filter(row => row.group === "burn" && (row.owner == null || row.owner === cast.side))
            .sort((a, b) => (a.nextTick ?? 0) - (b.nextTick ?? 0));
        for (const row of burns) {
            const raw = row.tickRaw ?? 0;
            while (raw > 0 && budget + 1e-9 >= raw && (row.ticksLeft ?? 0) > 0) {
                budget -= raw;
                extracted += raw;
                row.ticksLeft = (row.ticksLeft ?? 1) - 1;
                row.nextTick = (row.nextTick ?? 0) + 100;
            }
            if ((row.ticksLeft ?? 0) <= 0) row.untilStep = now;
        }
        if (extracted > 0) highHit(state, cast, Math.floor(extracted * 2 + 1e-9), {}, 0, 2);
    }
    if (def.kind === "burnContract") {
        let remain = 0;
        for (const row of unit.statuses) if (row.group === "buff" && row.dispellable && row.stat) remain = Math.max(remain, row.untilStep - now);
        const bonus = Math.min(30, Math.max(0, Math.floor(remain / 100 + 1e-9)) * 5);
        highHit(state, cast, dpow(cast, 92) + bonus);
    }
    if (def.kind === "sunStrike") {
        const raw = currentStats(state, unit).atk + 65;
        const hit = blankHit(now, def.id, cast.side, other(cast.side), raw, "attack", 1);
        hit.basic = true; hit.direct = true; hit.pierce = 1; hit.castIndex = cast.castIndex;
        queueHit(state, hit);
    }
    if (def.kind === "ridgeGuard") {
        const until = now + 800;
        const old = unit.shields.filter(row => row.amount > 0);
        for (const row of old) row.untilStep = Math.max(row.untilStep == null ? until : row.untilStep, until);
        const total = old.filter(row => !row.ridgeUsed).reduce((sum, row) => sum + row.amount, 0);
        for (const row of old) row.ridgeUsed = true;
        const extra = Math.min(40, Math.floor(total * 0.4 + 1e-9));
        addShield(state, unit, dpow(cast, 100), until, def.id, "talisman");
        if (extra > 0) addShield(state, unit, extra, until, def.id, "talisman");
    }
    if (def.kind === "moveMountain") {
        const armor = Math.max(0, currentStats(state, unit).armor);
        const bonus = 20 + Math.min(10, Math.floor(armor / 2 + 1e-9));
        refreshCombatStat(state, unit, def.name, "buff", "atk", bonus, now + 1000, def.id);
        pushProgress(state, unit, 1.0);
    }
    if (def.kind === "sinkEarth") {
        shredShields(state, foe, 100);
        highHit(state, cast, dpow(cast, 85));
        foe.hi.shieldHalfUntil = now + 400;
    }
    if (def.kind === "misfortune") {
        highHit(state, cast, dpow(cast, 80));
        const rows = unit.statuses.filter(row => (row.group === "poison" || row.group === "burn") && row.cleansable && !row.transferred);
        let budget = 60;
        for (const row of rows) {
            const raw = row.tickRaw ?? 0;
            const left = row.ticksLeft ?? 0;
            const ticks = raw > 0 ? Math.min(left, Math.floor((budget + 1e-9) / raw)) : 0;
            if (ticks > 0) {
                const delay = Math.max(100, (row.nextTick ?? now + 100) - now);
                const moved = applyHiDot(state, foe, row.name, row.group === "poison" ? "poison" : "burn", raw, ticks, delay, def.id, cast.side);
                moved.transferred = true;
                budget -= ticks * raw;
            }
        }
        unit.statuses = unit.statuses.filter(row => !rows.includes(row));
    }
    if (def.kind === "stealArt") {
        highHit(state, cast, dpow(cast, 85));
        const buffs = foe.statuses.filter(row => row.group === "buff" && row.dispellable && row.stat)
            .sort((a, b) => (b.untilStep - now) - (a.untilStep - now) || a.created - b.created);
        const pick = buffs[0];
        if (pick) {
            foe.statuses = foe.statuses.filter(row => row !== pick);
            const remain = Math.max(600, Math.min(1000, pick.untilStep - now));
            unit.statuses.push({ ...pick, owner: cast.side, untilStep: now + remain, created: state.seq++, sourceId: def.id, dispellable: true, cleansable: false });
        } else {
            refreshCombatStat(state, unit, "窃法·灵性", "buff", "spirit", 15, now + 800, def.id);
        }
    }
    if (def.kind === "invert") {
        const debuffs = unit.statuses.filter(row => row.group === "debuff" && row.cleansable);
        let pick: StatusInst | undefined;
        for (const row of debuffs) if (!pick || Math.abs(row.value) > Math.abs(pick.value)) pick = row;
        unit.statuses = unit.statuses.filter(row => !debuffs.includes(row));
        heal(state, unit, dpow(cast, 85), def.id, true);
        if (pick) refreshCombatStat(state, unit, "颠倒", "buff", pick.stat ?? "atk", Math.abs(pick.value), now + 800, def.id);
        else addShield(state, unit, dpow(cast, 60), now + 600, def.id, "talisman");
    }
    /* ---------- 天阶 ---------- */
    if (def.kind === "myriadSwords") {
        highHit(state, cast, bPct(unit, 45), {}, 0, 1);
        const rawBasic = currentStats(state, unit).atk;
        const basicHit = blankHit(now, def.id, cast.side, other(cast.side), rawBasic, "attack", 2);
        basicHit.basic = true; basicHit.direct = true; basicHit.castIndex = cast.castIndex;
        queueHit(state, basicHit);
        const copyRaw = Math.max(bPct(unit, 20), Math.min(bPct(unit, 40), rawBasic));
        highHit(state, cast, copyRaw, {}, 0, 3);
        highHit(state, cast, copyRaw, {}, 0, 4);
    }
    if (def.kind === "whiteTiger") {
        highHit(state, cast, bPct(unit, 65), { pierce: 1, ignoreShield: true }, 0, 1);
        const extra = Math.min(bPct(unit, 40), Math.floor(shieldTotal(foe)));
        if (extra > 0) highHit(state, cast, extra, { pierce: 1, ignoreShield: true }, 0, 2);
    }
    if (def.kind === "armory") {
        highHit(state, cast, bPct(unit, 45));
        foe.hi.redirect = { minRaw: bPct(unit, 35), maxRaw: bPct(unit, 90) };
    }
    if (def.kind === "longevity") {
        const gain = hPct(unit, 60);
        unit.maxHp += gain;
        unit.hp = Math.min(unit.maxHp, unit.hp + gain);
        heal(state, unit, bPct(unit, 30), def.id, true);
    }
    if (def.kind === "guKing") {
        highHit(state, cast, bPct(unit, 45));
        applyHiDot(state, foe, def.name, "poison", Math.floor(bPct(unit, 40) / 4 + 1e-9), 4, 100, def.id, cast.side);
        foe.hi.guMark = { by: cast.side, cap: bPct(unit, 45) };
    }
    if (def.kind === "jianmu") {
        heal(state, unit, bPct(unit, 55), def.id, true);
        const atkBefore = currentStats(state, unit).atk;
        const bonus = Math.floor(Math.min(unit.hp * 0.10, atkBefore, B * 0.25) + 1e-9);
        unit.hi.jianmu = bonus;
        const raw = currentStats(state, unit).atk;
        const hit = blankHit(now, def.id, cast.side, other(cast.side), raw, "attack", 1);
        hit.basic = true; hit.direct = true; hit.castIndex = cast.castIndex;
        queueHit(state, hit);
    }
    if (def.kind === "cangming") {
        addShield(state, unit, bPct(unit, 55), now + 800, def.id, "talisman");
        unit.hi.cangming = true;
    }
    if (def.kind === "coldPrison") {
        highHit(state, cast, bPct(unit, 45));
        // 立刻进入两次单方行动：战斗时钟停在当前步，逐个冻结步结算。
        state.freeze = { side: cast.side, left: 2, ids: unit.slots.map(row => row ? row.talismanId : null) };
        log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: "时停", hp: unit.hp });
    }
    if (def.kind === "heavenRiver") {
        heal(state, unit, bPct(unit, 55), def.id, true);
        highHit(state, cast, bPct(unit, 35));
        cleanseNegatives(state, unit);
        clearEnemyBuffs(foe);
    }
    if (def.kind === "burnHeaven") {
        let cats = 0;
        if (foe.shields.some(row => row.amount > 0)) { cats += 1; foe.shields = []; }
        if (foe.hi.xuanwu || foe.hi.buzhu || foe.flatGuard || foe.overGuard) { cats += 1; foe.hi.xuanwu = undefined; foe.hi.buzhu = undefined; foe.flatGuard = null; foe.overGuard = null; }
        if (foe.rock || foe.parry || foe.stake) { cats += 1; foe.rock = null; foe.parry = null; foe.stake = null; }
        if (foe.hi.vermilion) { cats += 1; foe.hi.vermilion = false; }
        highHit(state, cast, bPct(unit, 70) + Math.min(4, cats) * bPct(unit, 10));
    }
    if (def.kind === "vermilion") {
        heal(state, unit, bPct(unit, 40), def.id, true);
        unit.hi.vermilionUsed = true;
        unit.hi.vermilion = true;
    }
    if (def.kind === "prairieFire") {
        highHit(state, cast, bPct(unit, 55));
        const kinds = new Set<string>();
        for (const row of foe.statuses) {
            if (row.group === "poison" || row.group === "burn") kinds.add(row.group);
            else if (row.group === "debuff" && row.cleansable) kinds.add("d:" + (row.stat ?? row.name));
        }
        const count = Math.min(6, kinds.size + 3);
        for (let i = 0; i < count; i += 1) applyHiDot(state, foe, def.name, "burn", bPct(unit, 12), 2, 100, def.id, cast.side, true);
    }
    if (def.kind === "buzhou") {
        addShield(state, unit, bPct(unit, 40), now + 800, def.id, "talisman");
        unit.hi.buzhu = { charges: 3, cap: bPct(unit, 10), used: 0 };
    }
    if (def.kind === "earthVein") {
        if (foe.hi.earthOnce) {
            highHit(state, cast, bPct(unit, 60));
        } else {
            const armor = Math.max(0, currentStats(state, foe).armor);
            const steal = Math.min(30, Math.floor(armor + 1e-9));
            if (steal > 0) foe.resident.armor = Math.max(0, foe.resident.armor - steal);
            unit.hi.earthArmor = Math.max(15, steal);
            foe.hi.earthOnce = true;
            highHit(state, cast, bPct(unit, 60) + steal * 3, { pierce: 1 });
        }
    }
    if (def.kind === "prisonSeal") {
        highHit(state, cast, bPct(unit, 55));
        addShield(state, unit, bPct(unit, 30), now + 800, def.id, "talisman");
        const cands = sealCandidates(foe);
        const normals = cands.filter(row => row.tier === 0);
        const cores = cands.filter(row => row.tier === 1);
        const pick = pickSeal(normals.length ? normals : cores);
        if (pick) {
            if (pick.tier === 0) {
                if (pick.kind === "talisman") foe.hi.sealed = pick.key;
                else sealScript(state, foe, pick.key);
                log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: `封禁${pick.label}`, hp: foe.hp });
            } else {
                suppressScript(state, foe, pick.key);
                log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: `镇压${pick.label}`, hp: foe.hp });
            }
        } else {
            foe.hi.noBasic = 2;
            log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: "剥夺普攻", hp: foe.hp });
        }
    }
    if (def.kind === "heavenSecret") {
        addShield(state, unit, bPct(unit, 50), now + 800, def.id, "talisman");
        const selfRatio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 1;
        const foeRatio = foe.maxHp > 0 ? foe.hp / foe.maxHp : 1;
        const ids = selfRatio <= 0.5 ? ["X010", "D007"] : foeRatio <= 0.6 ? ["X001", "D001"] : ["D014", "D012"];
        for (const id of ids) instantCastByDef(state, unit, id);
        log(state, { from: unit.side, sourceId: def.id, note: ids[0] === "X010" ? "救命" : ids[0] === "X001" ? "破阵" : "抢攻", hp: unit.hp });
    }
    if (def.kind === "forbidArt") {
        highHit(state, cast, bPct(unit, 50));
        const empty = unit.slots.findIndex(row => !row);
        let pick: { kind: "talisman" | "script"; key: string; target: string; index?: number; label: string } | undefined;
        for (let index = 0; index < foe.slots.length && !pick; index += 1) {
            const slot = foe.slots[index];
            if (!slot || slot.count <= 0 || !/^[FLXD]\d{3}$/.test(slot.talismanId)) continue;
            const meta = enemySkillOf(foe.templateId, slot.talismanId);
            if ((meta ? meta.sealTier : 0) !== 0) continue; // 只夺普通主动术；核心、规则不列为可夺
            const target = meta && meta.stealTo ? meta.stealTo : slot.talismanId;
            if (!/^[FLXD]\d{3}$/.test(target) || !TALISMANS.some(row => row.id === target)) continue; // 无可执行映射不列为可夺
            pick = { kind: "talisman", key: slot.talismanId, target, index, label: slot.talismanId };
        }
        if (!pick) {
            for (const meta of enemySkillsOf(foe.templateId)) {
                if (meta.sealTier !== 0 || !meta.stealTo || !activeEnemyScript(foe, meta.skill) || isScriptSealed(foe, meta.skill)) continue;
                if (!/^[FLXD]\d{3}$/.test(meta.stealTo) || !TALISMANS.some(row => row.id === meta.stealTo)) continue;
                pick = { kind: "script", key: meta.skill, target: meta.stealTo, label: meta.name };
                break;
            }
        }
        if (pick && empty >= 0) {
            if (pick.kind === "talisman") foe.slots[pick.index!]!.count -= 1;
            else if (isChargingScript(foe, pick.key)) interruptScript(state, foe, pick.key);
            else foe.hi.stolenOnce = [...(foe.hi.stolenOnce ?? []), pick.key];
            unit.slots[empty] = { talismanId: pick.target, count: 1, core: true, revealed: true };
            log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: `截获${pick.label}`, hp: foe.hp });
        } else {
            highHit(state, cast, bPct(unit, 35), {}, 0, 2);
            clearEnemyBuffs(foe);
        }
    }
    if (def.kind === "sevenStars") {
        const missing = unit.maxHp - unit.hp;
        if (missing >= unit.maxHp * 0.3) {
            const amount = bPct(unit, 75);
            const actual = heal(state, unit, amount, def.id, true);
            const overflow = Math.max(0, amount - actual);
            if (overflow > 0) highHit(state, cast, Math.min(overflow, amount), { pierce: 1 });
            log(state, { from: unit.side, sourceId: def.id, note: "天权", hp: unit.hp });
        } else {
            highHit(state, cast, bPct(unit, 75), { sevenStar: true });
            log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: "天枢", hp: foe.hp });
        }
    }
    /* ---------- 仙阶 ---------- */
    if (def.kind === "immortalSlash") {
        const line = Math.floor(Math.min(0.35 * foe.maxHp, B) + 1e-9);
        if (foe.hp <= line) {
            executeTarget(state, foe, def.id);
        } else {
            immortalDamage(state, foe, bPct(unit, 50), def.id, unit);
            if (foe.hp > 0) foe.hi.mark = { until: now + 400, threshold: line };
        }
    }
    if (def.kind === "openHeaven") {
        const cut = Math.min(Math.floor(foe.maxHp * 0.4 + 1e-9), bPct(unit, 120));
        const actual = Math.min(Math.max(0, foe.maxHp - 1), cut);
        if (actual > 0) {
            foe.maxHp -= actual;
            immortalDamage(state, foe, actual, def.id, unit);
            if (foe.hp > foe.maxHp) foe.hp = foe.maxHp;
        }
    }
    if (def.kind === "daoFruit") {
        unit.hp = unit.maxHp;
        unit.minHp = Math.max(unit.minHp, unit.hp);
        unit.hi.fruit = 3;
        unit.hi.fruitActions = [];
        log(state, { from: unit.side, to: unit.side, sourceId: def.id, note: "道果", heal: unit.maxHp, hp: unit.hp });
    }
    if (def.kind === "traceLight") {
        const snaps = state.history[cast.side].filter(row => row.step >= now - 500 && row.step <= now);
        const current: HistSnap = { step: now, hp: unit.hp, shields: unit.shields.map(row => ({ ...row })), statuses: unit.statuses.map(row => ({ ...row })) };
        let best: HistSnap | null = null;
        let bestScore = -1;
        for (const snap of [...snaps, current]) {
            const score = snap.hp + snap.shields.reduce((sum, row) => sum + Math.max(0, row.amount), 0);
            if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && snap.step >= (best?.step ?? -1))) { best = snap; bestScore = score; }
        }
        if (best) {
            unit.hp = Math.min(best.hp, unit.maxHp);
            unit.shields = best.shields
                .filter(row => row.amount > 1e-9 && (row.untilStep == null || row.untilStep > best!.step))
                .map(row => ({ ...row, untilStep: row.untilStep == null ? null : now + Math.max(100, row.untilStep - best!.step) }));
            unit.statuses = best.statuses
                .filter(row => row.group !== "debuff" && !((row.group === "poison" || row.group === "burn") && row.cleansable))
                .map(row => {
                    const copy: StatusInst = { ...row };
                    copy.untilStep = now + Math.max(0, row.untilStep - best!.step);
                    if (row.nextTick != null) copy.nextTick = now + Math.max(100, row.nextTick - best!.step);
                    return copy;
                });
            addShield(state, unit, bPct(unit, 60), now + 800, def.id, "talisman");
            state.basics.push({ side: unit.side, nth: unit.basicCount + 1, created: state.seq++ });
            log(state, { from: unit.side, to: unit.side, sourceId: def.id, note: "溯光", hp: unit.hp });
        }
    }
    if (def.kind === "shiftCalamity") {
        const logRows = (unit.hi.lifeLog || []).filter(row => row.step >= now - 400);
        unit.hi.lifeLog = logRows;
        const L = Math.min(Math.floor(logRows.reduce((sum, row) => sum + row.amount, 0) + 1e-9), B);
        heal(state, unit, L + bPct(unit, 40), def.id, true);
        immortalDamage(state, foe, L + bPct(unit, 55), def.id, unit);
    }
    if (def.kind === "calamityEnd") {
        immortalDamage(state, foe, bPct(unit, 65), def.id, unit);
        state.hiScripts.push({ step: now + 400, kind: "calamity", side: cast.side });
    }
    if (def.kind === "goldenCrow") {
        highHit(state, cast, bPct(unit, 35), {}, 0, 1);
        highHit(state, cast, bPct(unit, 35), {}, 0, 2);
        unit.hi.crow = 5;
    }
    if (def.kind === "stateAltar") {
        unit.hi.altar = { until: now + 600, amount: 0 };
        state.hiScripts.push({ step: now + 600, kind: "altarEnd", side: cast.side });
    }
    if (def.kind === "fengshan") {
        addShield(state, unit, bPct(unit, 60), now + 800, def.id, "talisman");
        unit.hi.seals = 1;
        unit.hi.sealProgress = 0;
        unit.hi.sealLast = now;
        unit.hi.sealGranted = undefined;
        unit.hi.sealT = Math.max(hPct(unit, 30), Math.floor(foe.maxHp * 0.15 + 1e-9));
        foe.hi.seals = 0;
        foe.hi.sealProgress = 0;
        foe.hi.sealLast = now;
        foe.hi.sealGranted = undefined;
        foe.hi.sealT = Math.max(hPct(foe, 30), Math.floor(unit.maxHp * 0.15 + 1e-9));
        state.sealPhase = foe.phase;
        state.sealIndex = foe.setIndex;
        log(state, { from: unit.side, to: foe.side, sourceId: def.id, note: "封禅·印局", raw: unit.hi.sealT, hp: unit.hp });
    }
    if (def.kind === "avatar") {
        unit.hi.avatar = {
            until: now + 800,
            saved: { hp: unit.hp, statuses: unit.statuses.map(row => ({ ...row })), shields: unit.shields.map(row => ({ ...row })), progress: unit.progress },
            virtual: ["D012", "D007", "D010"], used: [false, false, false],
        };
        unit.hp = Math.max(1, unit.hi.entryMax);
        unit.statuses = [];
        unit.shields = [];
        unit.progress = 0;
        state.hiScripts.push({ step: now + 800, kind: "avatarEnd", side: cast.side });
        const raw = currentStats(state, unit).atk;
        const hit = blankHit(now, def.id, cast.side, other(cast.side), raw, "attack", 1);
        hit.basic = true; hit.direct = true; hit.castIndex = cast.castIndex;
        queueHit(state, hit);
        log(state, { from: unit.side, to: unit.side, sourceId: def.id, note: "化身", hp: unit.hp });
    }
    if (def.kind === "returnVoid") {
        state.voidUsed = true;
        state.challenges.returnVoid = true;
        unit.retreatDone = true;
        unit.retreatLeft = -1;
        log(state, { from: unit.side, to: unit.side, sourceId: def.id, note: "归墟", hp: unit.hp });
    }
}

export function publicCdLeft(unit: CombatUnit): number { return unit.publicCd / 100; }
export function skillCdLeft(unit: CombatUnit, id: string): number { return (unit.skillCd[id] ?? 0) / 100; }
export { NAKED, residentStats, applyWear, makeGear, B003_SETS };
