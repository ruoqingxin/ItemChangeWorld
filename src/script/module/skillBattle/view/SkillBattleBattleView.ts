import { GameplayScreenControllerFactory } from "../../gameplay/utils/GameplayScreenControllerFactory";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { BattleScreenController } from "../controller/BattleScreenController";
import { openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";


export class SkillBattleBattleView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/skillBattle/SkillBattleBattleView.lh"; }
    protected panel: BattleScreenController;

    protected onConstruct(): void {
        this.panel = GameplayScreenControllerFactory.createPanel(this, "battle", screen => openSkillBattleScreen(screen));
        this.view.on(Laya.Event.RESIZE, this, this.resize);
    }

    onOpen(): void {
        this.panel.openEncounter();
        this.resize();
    }

    protected onClose(): void { this.panel?.suspend(); }

    protected resize(): void {
        this.panel.resizeTo(this.view);
    }
}
