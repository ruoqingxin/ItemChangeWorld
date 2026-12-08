import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { BattleScreenController } from "../../skillBattle/controller/BattleScreenController";
import { ExpeditionScreenController } from "../../expedition/controller/ExpeditionScreenController";
import { GameplayManager } from "../manager/GameplayManager";
import type { SkillBattlePage } from "./GameplayLayout";
import type { CombatRendererFactory } from "./CombatRendererFactory";


export class GameplayScreenControllerFactory {
    static createPanel(view: UIBaseView, screen: "start" | "battle" | "settlement",
        navigate: (screen: SkillBattlePage) => void, page: SkillBattlePage = screen,
        rendererFactory?: CombatRendererFactory): BattleScreenController {
        return new ExpeditionScreenController(view, GameplayManager.getMapTrial(), navigate, screen, page, rendererFactory);
    }
}
