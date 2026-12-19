import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openRealmEntry, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { realmTrial } from "../utils/RealmFlow";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";

/** 当前正式秘境只有末法秘境这一张图。确认后才生成路线并开始计时。 */
export class RealmMapSelectView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmMapSelectView.lh"; }
    private title: Laya.GTextField;
    private leftTitle: Laya.GTextField;
    private left: Laya.GTextField;
    private rightTitle: Laya.GTextField;
    private right: Laya.GTextField;
    private extraTitle: Laya.GTextField;
    private extra: Laya.GTextField;
    private error: Laya.GTextField;
    private primaryText: Laya.GTextField;
    private secondaryText: Laya.GTextField;
    private back: Laya.GWidget;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.title = this.getElement("txt_title");
        this.leftTitle = this.getElement("txt_left_title");
        this.left = this.getElement("txt_left");
        this.rightTitle = this.getElement("txt_right_title");
        this.right = this.getElement("txt_right");
        this.extraTitle = this.getElement("txt_extra_title");
        this.extra = this.getElement("txt_extra");
        this.error = this.getElement("txt_error");
        this.primaryText = this.getElement("txt_primary");
        this.secondaryText = this.getElement("txt_secondary");
        this.back = this.getElement("btn_back");
        this.addClickListener(this.getElement("btn_primary"), this.onClickEnter);
        this.addClickListener(this.getElement("btn_secondary"), this.onClickBack);
        this.addClickListener(this.back, this.onClickBack);
    }

    onOpen(): void { this.refreshMap(); }

    private refreshMap(): void {
        this.title.text = "选择地图";
        this.leftTitle.text = "末法秘境";
        this.rightTitle.text = "进入消耗";
        this.extraTitle.text = "说明";
        this.primaryText.text = "进入此地";
        this.secondaryText.text = "返回";
        this.back.visible = false;
        const trial = realmTrial();
        if ("error" in trial) {
            this.left.text = "地图暂时不能进入。";
            this.right.text = "";
            this.extra.text = "";
            this.error.text = trial.error;
            return;
        }
        const rules = trial.config.rules;
        const minutes = Math.round(rules.limitMs / 60000);
        this.error.text = "";
        this.left.text = `时限 ${minutes} 分钟。\n路线在确认后生成，包含搜索、战斗、恢复和撤离。\n首领守在末尾，也可以从其他撤离点离开。`;
        this.right.text = `体力 ${rules.staminaMax}\n移动 ${rules.moveCost}\n普通战 ${rules.normalCost}\n精英战 ${rules.eliteCost}\n首领战 ${rules.bossCost}`;
        this.extra.text = "确认进入后才开始计时。";
    }

    private onClickEnter(): void {
        try {
            const trial = GameplayManager.getMapTrial();
            trial.inventoryCommand({ type: "enter" });
            openSkillBattleScreen("map");
        } catch (error) {
            this.showActionError((error as Error).message);
        }
    }

    private onClickBack(): void { openRealmEntry(); }

    /** 进入失败留在界面上，同时弹出浮动提示。刷新时的存档错误不弹。 */
    private showActionError(text: string): void {
        this.error.text = text;
        showMessageTip(text);
    }

    protected onClose(): void {}
}
