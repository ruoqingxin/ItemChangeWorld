import { ConfigUtil } from "../../../config/ConfigUtil";
import { SkillBattleManager } from "../../skillBattle/manager/SkillBattleManager";
import { ExpeditionRunManager } from "../../expedition/manager/ExpeditionRunManager";
import { ExpeditionRunConfigUtils } from "../../expedition/utils/ExpeditionRunConfigUtils";
import { GameplayLifecycleHelper } from "../utils/GameplayLifecycleHelper";
import type { ExpeditionConfig } from "../../expedition/types/ExpeditionRunTypes";

/** 正式入口只组装当前探索流程。 */
export class GameplayManager {
    private static expedition: ExpeditionRunManager;
    private static config: ExpeditionConfig;
    static onTrialExpired: () => void;
    static getActive(): ExpeditionRunManager { return this.getMapTrial(); }
    static createInitialSave(): void {
        const trial = this.getActive();
        if (trial.error) throw new Error(trial.error);
        if (trial.inventory) return;
        const seed = new Uint32Array(1);
        crypto.getRandomValues(seed);
        trial.prepare(this.getConfig(), seed[0] || 1);
    }
    static resetSaveConfirmed(): void {
        const seed = new Uint32Array(1);
        crypto.getRandomValues(seed);
        this.getActive().restartConfirmed(this.getConfig(), seed[0] || 1);
    }
    /** 返回当前正式入口使用的同一份配置，界面控制器不得自行读取配置表。 */
    static getConfig(): ExpeditionConfig {
        if (!this.config) this.config = ExpeditionRunConfigUtils.read(ConfigUtil.Tables);
        return this.config;
    }
    static getMapTrial(): ExpeditionRunManager {
        if (!this.expedition) {
            this.expedition = new ExpeditionRunManager(SkillBattleManager.ins(), window.localStorage,
                () => Date.now(), this.getConfig());
            GameplayLifecycleHelper.watch(this, this.expedition, () => this.onTrialExpired?.());
        }
        return this.expedition;
    }
}
