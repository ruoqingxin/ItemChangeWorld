import { GameplayScreenControllerFactory } from "../../gameplay/utils/GameplayScreenControllerFactory";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { BattleScreenController } from "../../skillBattle/controller/BattleScreenController";
import { openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";

export class SkillBattleBuildView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/build/SkillBattleBuildView.lh"; }
    private panel: BattleScreenController;
    protected onConstruct(): void {
        this.panel = GameplayScreenControllerFactory.createPanel(this,"start",openSkillBattleScreen,"build");
    }
    onOpen(): void { this.panel.openHubScreen(); this.panel.resizeTo(this.view); }
    protected onClose(): void { this.panel?.suspend(); }
}
