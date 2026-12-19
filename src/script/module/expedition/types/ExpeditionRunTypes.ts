import type { InventoryCommand, InventoryConfig, InventoryItem, InventoryLocation, InventoryState } from "../../inventory/types/InventoryTypes";
import type { MarketGoods } from "../../market/types/MarketTypes";
import type { TalismanSlot } from "../../skillBattle/realm/RealmTypes";

export function isBattleNode(node: { kind: string }): boolean {
    return node.kind === "normal" || node.kind === "elite" || node.kind === "boss";
}

export const EXPEDITION_LOOT_FAMILIES = [
    "hp","mp","mixed","shield","repair","stamina","herb","ore","beast","relic","book","container","weapon","armor","accessory",
] as const;

export interface ExpeditionNode {
    id: number; key: string; kind: string; name: string; poolId: number;
    mainOrder: number; x: number; y: number;
    encounterKey?: string;
    enemyId?: number;
    /** 实时战斗使用的敌人模板。确认开战时写入，重试不重抽。 */
    realmTemplateId?: string;
    /** 本局已经确认开战的次数。查看、换装和放弃不增加。 */
    battleCount?: number;
    icon?: string;
    searchMin?: number; searchMax?: number; searchWeight?: number;
}
export interface ExpeditionPool {
    id: number; code: string; min: number; max: number; minWeight: number; durability: [number,number];
    categories: number[]; qualities: number[];
}
/** 符箓秘境掉落：每次生成对应掉落池来源时独立按概率判定一次。 */
export interface ExpeditionTalismanDrop {
    id: number; poolId: number; itemId: number; chance: number; min: number; max: number;
}
export interface ExpeditionConfig extends InventoryConfig {
    mapVersion: string; nodes: ExpeditionNode[];
    pools: ExpeditionPool[]; variants: Array<{ family: string; templateId: number; weight: number }>;
    talismanDrops: ExpeditionTalismanDrop[];
    rules: { limitMs: number; searchMs: number; recoveryPercent: number;
        staminaMax: number; moveCost: number; normalCost: number; eliteCost: number; bossCost: number; searchCost: number;
        moveHpPercent: number; searchHpPercent: number; transitMin: number; transitMax: number; searchMin: number; searchMax: number;
        normalMin: number; normalMax: number; eliteMin: number; eliteMax: number;
        insightMin: number; insightMax: number; borrowMin: number; borrowMax: number };
}
export interface RealmRunCommand {
    at: number;
    type: "cast" | "retreat" | "cancelRetreat";
    slot?: number;
}
export interface RealmRunSnapshot {
    nodeId: number;
    templateId: string;
    firstChallenge: boolean;
    seed: number;
    hp: number;
    base: { hp: number; atk: number; armor: number; speed: number; spirit: number; luck: number };
    traits: string[];
    commands: RealmRunCommand[];
    /** 开战时的符匣。没有装配任何符种时不写，避免旧档重放多出字段。 */
    playerSlots?: Array<TalismanSlot | null>;
}
export interface ExpeditionSource {
    node: number; entries: InventoryItem[]; opened: boolean; revealed: number; progressMs: number;
}
export interface ExpeditionState extends InventoryState {
    map: { version: string; generatorVersion: 4; nodes: ExpeditionNode[]; edges: Array<[number,number]>; present: number[]; visible: number[];
        cleared: number[]; used: number[]; sources: ExpeditionSource[]; warnings: number[]; warning: number | null;
        debugEnemyBlocking?: boolean };
    /** 已确认、尚未结算的实时战斗。结算或放弃后清空。 */
    realm?: RealmRunSnapshot | null;
}
export type ExpeditionCommand = InventoryCommand |
    { type: "buyMarketGoods"; offer: MarketGoods; to: InventoryLocation } |
    { type: "sellMarketItem"; uid: string; from: InventoryLocation } |
    { type: "debugEnemyBlocking"; enabled: boolean } |
    { type: "travel"; node: number } | { type: "borrow" | "insight" | "recover" } |
    { type: "search"; deltaMs: number } | { type: "warnings" | "openSource" | "interactSource" } |
    { type: "realmFight" } | { type: "realmAct"; action: RealmRunCommand } | { type: "realmSettle" } |
    { type: "reprepare" };
export interface ExpeditionSave {
    version: 5; runId: string; createdAt: number; seed: number; config: ExpeditionConfig;
    commands: Array<{ at: number; command: ExpeditionCommand }>; state: ExpeditionState;
}
