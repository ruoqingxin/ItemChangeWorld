import { GameplayScreenControllerFactory } from "../utils/GameplayScreenControllerFactory";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { BattleScreenController } from "../../skillBattle/controller/BattleScreenController";

import { openLobbyScreen, openSkillBattleScreen } from "../utils/GameplayNavigation";


export class SkillBattleStartView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/gameplay/SkillBattleStartView.lh"; }
    private panel: BattleScreenController;

    protected onConstruct(): void {
        this.panel = GameplayScreenControllerFactory.createPanel(this, "start", screen => openSkillBattleScreen(screen));
        this.addClickListener(this.getElement("btn_lobby_back"), openLobbyScreen);
    }

    onOpen(): void {
        this.panel.openHubScreen();
        this.panel.resizeTo(this.view);
    }
    startRun(): void { this.panel.startRun(); }

    protected onClose(): void { this.panel?.suspend(); }
}
