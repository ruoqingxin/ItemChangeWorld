import { BattleRules as Core } from "../../skillBattle/utils/BattleRules";
import type { BuildCommand, BuildConfig, BuildState } from "../types/BuildTypes";
/**
 * 探索流程状态。旧回合制技能三选一与技能装配已移除；
 * 地图借法台/悟道点的参悟改记在 InventoryState.progress，这里只负责探索阶段与结束原因。
 */
export class BuildRules {
    static validateConfig(config: BuildConfig): void {
        const setup = config.setup;
        if (!config.version || !setup?.rulesId || !setup.player ||
            !Number.isFinite(setup.player.maxHp) || setup.player.maxHp <= 0 ||
            !Number.isFinite(setup.player.maxMp) || setup.player.maxMp < 0 ||
            !Array.isArray(setup.potions) || !setup.potions.length ||
            !Array.isArray(config.encounters) || !config.encounters.length ||
            config.encounters.some(e => !e?.id))
            throw new Error("整备配置无效");
    }
    static start(config: BuildConfig, seed: number, runId: string): BuildState {
        this.validateConfig(config);
        if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff || !runId) throw new Error("随机种子或局标识无效");
        return { rng: seed, runId, revision: 0, phase: "ready", endReason: null, battles: [] };
    }
    static apply(_config: BuildConfig, snapshot: BuildState, command: BuildCommand, _at: number): { state: BuildState } {
        const s = Core.clone(snapshot);
        if (s.phase === "ended") throw new Error("本局已结束");
        switch (command.type) {
            case "extract":
                if (s.phase !== "ready") throw new Error("请先完成当前战斗");
                s.phase = "ended"; s.endReason = "complete"; break;
            case "abandon": case "timeout":
                s.phase = "ended"; s.endReason = command.type; break;
            default: throw new Error("不支持的探索操作");
        }
        s.revision++;
        return { state: s };
    }
}
