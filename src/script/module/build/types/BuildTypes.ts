import type { BattleRecord } from "../../skillBattle/types/BattleTrialTypes";
/** 整备与探索公共配置：角色基础面板、药效与地图战斗节点标识。 */
export interface BuildPotionEffect {
    itemId: number; name: string; resource: "hp" | "mp" | "mixed" | "shield"; amount: number; secondaryAmount: number;
}
export interface BuildSetup {
    rulesId: string;
    player: { maxHp: number; maxMp: number; baseAttack: number; baseSpirit: number; baseDefense: number; baseSpeed: number };
    potions: BuildPotionEffect[];
}
export interface BuildConfig {
    version: string;
    setup: BuildSetup;
    /** 地图上的战斗节点标识，用于节点配置与固定掉落的合法性校验。 */
    encounters: Array<{ id: string }>;
}
export interface BuildState {
    rng: number; runId: string; revision: number; phase: "ready" | "battle" | "ended";
    endReason: "complete" | "defeat" | "timeout" | "abandon" | null;
    battles: BattleRecord[];
}
export type BuildCommand = { type: "extract" | "abandon" | "timeout" };
export interface BuildSave {version:1;startedAt:number;deadlineAt:number;seed:number;runId:string;config:BuildConfig;state:BuildState;}
export interface BuildToken {runId:string;revision:number;}
