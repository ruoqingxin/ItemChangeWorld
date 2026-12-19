import type { UIBaseView } from "../../../games/ui/UIBaseView";
import type { ExpeditionRunManager } from "../../expedition/manager/ExpeditionRunManager";
import { BattleScreenController } from "../../skillBattle/controller/BattleScreenController";
import type { SkillBattlePage } from "../../gameplay/utils/GameplayLayout";

export type BuildScreenControllerSession = ExpeditionRunManager;
/**
 * 探索与整备界面的中间层。旧回合制技能装配页已移除，
 * 保留继承链与开始探索的默认导航，供背包与地图控制器复用。
 */
export class BuildScreenController extends BattleScreenController {
    constructor(view: UIBaseView, readonly flowSession: BuildScreenControllerSession,
        navigate: (screen: SkillBattlePage) => void, screen: "start" | "battle" | "settlement",
        page: SkillBattlePage = screen, rendererFactory?: import("../../gameplay/utils/CombatRendererFactory").CombatRendererFactory) {
        super(view, flowSession, navigate, screen, page, rendererFactory);
    }
    startRun(): void { this.navigate(this.flowSession.inventory?.phase === "active" ? "map" : "start"); }
}
