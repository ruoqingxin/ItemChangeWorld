import type { BattleSetup } from "../types/BattleTypes";
import type { CombatStats } from "../types/CombatTypes";

/** 深拷贝和面板读取。回合制结算已移除，探索和物品仍用这里复制存档、读取基础面板。 */
export class BattleRules {
    static clone<T>(v: T): T { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
    static base(setup: Pick<BattleSetup, "player">): CombatStats {
        const player = setup.player;
        return { hp: player.maxHp, mp: player.maxMp, a: player.baseAttack, s: player.baseSpirit, armor: player.baseDefense, speed: player.baseSpeed };
    }
}
