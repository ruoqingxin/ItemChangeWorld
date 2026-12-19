/** 凡阶战斗内核类型。现行规则以《战斗系统设计文档 V1.0.1》为准。 */

export type Side = "player" | "enemy";
export type StatName = "hp" | "atk" | "armor" | "speed" | "spirit" | "luck";
export type CombatStat = "atk" | "armor" | "speed" | "spirit";
export type GearSlot = "weapon" | "armor" | "trinket";
export type EnemyRank = "normal" | "elite" | "boss";
export type TalismanRole = "攻伐" | "治愈" | "护身" | "增益" | "减益" | "特殊" | "控制";
export type BattleResult = "kill" | "repel" | "retreat" | "death" | "mutual" | "timeout";

export interface Stats {
    hp: number;
    atk: number;
    armor: number;
    speed: number;
    spirit: number;
    luck: number;
}

export interface GearDef {
    id: string;
    name: string;
    slot: GearSlot;
    main: [Exclude<StatName, never>, number];
    sub: [StatName, number];
    traits: string[];
}

export interface TraitDef {
    id: string;
    name: string;
    slot: GearSlot;
}

export interface TalismanDef {
    id: string;
    name: string;
    element: string;
    role: TalismanRole;
    /** 攻伐中除毒草、引火外的直接攻击符。 */
    direct: boolean;
    kind: string;
    amount?: number;
    alt?: number;
    delay?: number;
    hits?: Array<{ delay: number; amount: number }>;
    ticks?: number;
    duration?: number;
    stat?: CombatStat;
    pay?: number;
    pierce?: number;
    shred?: number;
    ratio?: number;
    cap?: number;
}

export interface SlotSpec {
    options: string[];
    count: [number, number];
    chance?: number;
    core?: boolean;
}

export interface CultivatorGen {
    weapon: number;
    armor: number;
    trinket: number;
    weapons: string[];
    armors: string[];
    trinkets: string[];
    durability: [number, number];
    slots: SlotSpec[];
    /** 试验配置，正式投放前须单独核实。 */
    trial?: boolean;
}


export interface EnemySkillDef {
    enemyCode: string;
    /** 符箓招为符箓编号；首领固定招为引擎行为键。 */
    skill: string;
    name: string;
    /** 封印等级：0 普通、1 核心、2 规则。 */
    sealTier: number;
    /** 禁法截获后的玩家符箓映射；留空表示无可执行映射。 */
    stealTo: string;
}

export interface EnemyDef {
    id: string;
    name: string;
    rank: EnemyRank;
    race: string;
    base: Stats;
    cultivator?: CultivatorGen;
    /** 战后每件耐久消耗。普通 1、精英 3、区域首领 5、秘境首领 8。 */
    wear: number;
}

export interface GearInstance {
    uid: string;
    gearId: string;
    traitId: string;
    durability: number;
}

export interface TalismanSlot {
    talismanId: string;
    count: number;
    core: boolean;
    revealed: boolean;
}

export interface RealmCommand {
    /** 逻辑秒，按 0.01 秒对齐。 */
    at: number;
    side?: Side;
    type: "cast" | "retreat" | "cancelRetreat";
    slot?: number;
    /** 内核内部标记：这条指令已经结算过。存档回放时总是重新从 false 开始。 */
    used?: boolean;
}

export interface ScheduledHit {
    /** 落地的逻辑步。已发出的延迟术法用它复现。 */
    step: number;
    sourceId: string;
    from: Side;
    to: Side;
    raw: number;
    kind: "spell" | "attack" | "dot";
    direct?: boolean;
    pierce?: number;
    segment?: number;
    castIndex?: number;
    scaled?: boolean;
}

export interface UnitSetup {
    base?: Partial<Stats>;
    hp?: number;
    gear?: GearInstance[];
    slots?: Array<TalismanSlot | null>;
    progress?: number;
    /** 开局攻击进度暂停。撤退、蓄力和首领窗口也走同一暂停。 */
    freezeAttack?: boolean;
    /** 术法基准值 B；缺省取 realm_rule.spell_base。 */
    spellBase?: number;
    phase?: string;
    /** 探针或快照里的额外特性。正式穿戴仍从装备读取。 */
    traits?: string[];
    shield?: number;
    rock?: boolean;
    diefeng?: number;
}

export interface RealmSetup {
    seed?: number;
    /** 缺省视为首次挑战。同一节点的重试、换装和耐久归零重试传 false。 */
    firstChallenge?: boolean;
    player?: UnitSetup;
    enemy: { templateId: string } & UnitSetup;
    commands?: RealmCommand[];
    scheduled?: ScheduledHit[];
    maxSteps?: number;
    autoEnemy?: boolean;
    autoPlayer?: boolean;
    yangyuanReady?: boolean;
    strategy?: string;
}

export interface RealmEvent {
    step: number;
    phase: number;
    seq: number;
    from: Side | "";
    to: Side | "";
    sourceId: string;
    castIndex: number;
    segment: number;
    raw: number;
    reduced: number;
    shield: number;
    life: number;
    heal: number;
    hp: number;
    note: string;
}

export const REALM_VERSION = "V1.0.1";
export const STRATEGY_VERSION = "v1.0-ref-1";
export const PROG_SCALE = 8000;

export function emptyStats(partial: Partial<Stats> = {}): Stats {
    return {
        hp: partial.hp ?? 0,
        atk: partial.atk ?? 0,
        armor: partial.armor ?? 0,
        speed: partial.speed ?? 0,
        spirit: partial.spirit ?? 0,
        luck: partial.luck ?? 0,
    };
}

export function round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toStep(seconds: number): number {
    return Math.round(seconds * 100);
}
