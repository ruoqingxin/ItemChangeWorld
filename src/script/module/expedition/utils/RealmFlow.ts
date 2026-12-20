import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import type { ExpeditionConfig, ExpeditionState } from "../types/ExpeditionRunTypes";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";

export interface RealmBattleBrief {
    outcome: string;
    enemyName: string;
    hpText: string;
    lootText: string;
    nextText: string;
    runEnded: boolean;
}

/** 刚结束的一场秘境战斗。只留在内存里，重开后以存档为准，不写入探索档。 */
export const realmBattleBrief: { current: RealmBattleBrief | null } = { current: null };

const OUTCOME = {
    kill: "击杀",
    repel: "击退",
    retreat: "撤退",
    death: "阵亡",
    mutual: "同归于尽",
    timeout: "超时",
} as const;

export function realmOutcomeName(result: keyof typeof OUTCOME): string {
    return OUTCOME[result];
}

export function realmItemNames(config: ExpeditionConfig, state: ExpeditionState, uids: string[]): string {
    const names: string[] = [];
    for (const uid of uids) {
        const item = state.items.find(row => row.uid === uid);
        if (item) names.push(Inventory.template(config, item).name);
    }
    if (!names.length) return "无";
    const shown = names.slice(0, 12);
    const rest = names.length - shown.length;
    return shown.join("、") + (rest > 0 ? `\n还有 ${rest} 件` : "");
}

export function realmGearText(config: ExpeditionConfig, state: ExpeditionState): string {
    const equipped = Inventory.equipped(state);
    const gear = equipped.length ? equipped.map(item => Inventory.template(config, item).name).join("、") : "尚未装备";
    const talisman = (state.talismanSlots ?? []).filter(id => id != null).length;
    const stored = Inventory.talismanStoreSlots(state).filter(id => id != null).length;
    const insights = Inventory.progress(state).insights;
    const stats = Inventory.stats(config, state);
    return [
        `生命 ${Math.round(state.hp)} / ${stats.hp}`,
        `灵力 ${Math.round(state.mp)} / ${stats.mp}`,
        `愿力 ${state.wish}`,
        `体力 ${state.stamina ?? 0} / ${config.rules.staminaMax}`,
        `装备 ${gear}`,
        `符匣已装配 ${talisman} 张 · 符箓区域 ${stored} 张`,
        `累计参悟 ${insights} 次`,
    ].join("\n");
}

/** 流程弹窗身份条用的批次读数：与地图页同一套 5 列一批的切分规则（SkillBattleMapView 的 MAP_BATCH_SPAN）。 */
export function realmBatchMeta(state: ExpeditionState | null): string {
    const nodes = state?.map?.nodes ?? [];
    if (!nodes.length) return "尚未入境";
    const xs = nodes.map(node => node.x).sort((a, b) => a - b);
    let batches = 0;
    for (let cursor = 0; cursor < xs.length; batches++) {
        const end = xs[cursor] + 4;
        while (cursor < xs.length && xs[cursor] <= end) cursor++;
    }
    return `第 1 / ${batches} 批 · ${nodes.length} 个节点`;
}

export function realmTrial(): { config: ExpeditionConfig; state: ExpeditionState } | { error: string } {
    try {
        const trial = GameplayManager.getMapTrial();
        if (trial.error) return { error: trial.error };
        const state = trial.inventory;
        if (!state) return { error: "还没有可进入的秘境档" };
        return { config: trial.config, state };
    } catch (error) {
        return { error: (error as Error).message };
    }
}
