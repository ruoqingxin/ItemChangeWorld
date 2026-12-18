import { GameplayScreenControllerFactory } from "../utils/GameplayScreenControllerFactory";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { BattleScreenController } from "../../skillBattle/controller/BattleScreenController";

import { openLobbyHome, openSkillBattleScreen } from "../utils/GameplayNavigation";


export class SkillBattleSettlementView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/gameplay/SkillBattleSettlementView.lh"; }
    private panel: BattleScreenController;

    protected onConstruct(): void {
        this.panel = GameplayScreenControllerFactory.createPanel(this, "settlement", screen => openSkillBattleScreen(screen));
        this.panel.onExitToLobby = openLobbyHome;
    }

    onOpen(): void {
        this.panel.openSettlementScreen();
        this.panel.resizeTo(this.view);
    }

    protected onClose(): void { this.panel?.suspend(); }
}
