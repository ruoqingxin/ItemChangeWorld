/** 把探索存档里的穿戴和节点记录交给凡阶内核。灵性不沿用旧斗法的灵力。 */

import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import type { ExpeditionConfig, ExpeditionState, RealmRunCommand, RealmRunSnapshot } from "../../expedition/types/ExpeditionRunTypes";
import { TRAITS } from "./RealmCatalog";
import type { RealmSetup } from "./RealmTypes";

const traitByName = new Map(TRAITS.map(row => [row.name, row.id]));

/** 已穿装备的特性名对应内核特性。对不上的旧特性不进这场战斗。 */
export function realmTraits(state: ExpeditionState): string[] {
    const ids: string[] = [];
    for (const item of Inventory.equipped(state)) {
        const id = traitByName.get(item.equipment?.trait.name ?? "");
        if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
}

export function captureRealmRun(config: ExpeditionConfig, state: ExpeditionState, nodeId: number, templateId: string, firstChallenge: boolean, seed: number): RealmRunSnapshot {
    const stats = Inventory.stats(config, state);
    const playerSlots = Inventory.battleTalismanSlots(config, state);
    return {
        nodeId, templateId, firstChallenge, seed, hp: state.hp,
        base: { hp: stats.hp, atk: stats.a, armor: stats.armor, speed: stats.speed, spirit: 0, luck: 0 },
        traits: realmTraits(state), commands: [],
        ...(playerSlots ? { playerSlots } : {}),
    };
}

export function realmSetup(snapshot: RealmRunSnapshot): RealmSetup {
    return {
        seed: snapshot.seed,
        firstChallenge: snapshot.firstChallenge,
        player: {
            base: { ...snapshot.base }, hp: snapshot.hp, traits: snapshot.traits.slice(),
            ...(snapshot.playerSlots ? { slots: snapshot.playerSlots.map(row => row ? { ...row } : null) } : {}),
        },
        enemy: { templateId: snapshot.templateId },
        commands: snapshot.commands.map(row => ({ ...row })),
        autoEnemy: true,
    };
}

/** 只接受玩家自己的施符、撤退和取消撤退，避免把敌方操作写进存档。 */
export function acceptRealmCommand(action: RealmRunCommand): RealmRunCommand {
    if (!action || !Number.isFinite(action.at) || action.at < 0 || action.at > 1800) throw new Error("施放时间无效");
    if (action.type !== "cast" && action.type !== "retreat" && action.type !== "cancelRetreat") throw new Error("战斗指令无效");
    if (action.type === "cast") {
        if (!Number.isInteger(action.slot) || action.slot! < 0 || action.slot! > 4) throw new Error("符槽无效");
        return { at: action.at, type: "cast", slot: action.slot };
    }
    return { at: action.at, type: action.type };
}
