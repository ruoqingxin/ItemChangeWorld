import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openLobbyScreen, openRealmMapSelect, openSkillBattleScreen, openTalismanCraftScreen } from "../../gameplay/utils/GameplayNavigation";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";
import { realmGearText, realmTrial } from "../utils/RealmFlow";

/** 进入秘境前的门厅。整备和选图从这里分开进入。 */
export class RealmEntryView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmEntryView.lh"; }
    private title: Laya.GTextField;
    private leftTitle: Laya.GTextField;
    private left: Laya.GTextField;
    private rightTitle: Laya.GTextField;
    private right: Laya.GTextField;
    private extraTitle: Laya.GTextField;
    private extra: Laya.GTextField;
    private error: Laya.GTextField;
    private primary: Laya.GWidget;
    private primaryText: Laya.GTextField;
    private secondaryText: Laya.GTextField;
    private craftText: Laya.GTextField;
    private backText: Laya.GTextField;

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
        this.primary = this.getElement("btn_primary");
        this.primaryText = this.getElement("txt_primary");
        this.secondaryText = this.getElement("txt_secondary");
        this.craftText = this.getElement("txt_craft");
        this.backText = this.getElement("txt_back");
        this.addClickListener(this.primary, this.onClickMap);
        this.addClickListener(this.getElement("btn_secondary"), this.onClickPack);
        this.addClickListener(this.getElement("btn_craft"), this.onClickCraft);
        this.addClickListener(this.getElement("btn_back"), this.onClickLobby);
    }

    onOpen(): void { this.refreshEntry(); }

    /** 从整理行囊返回后重新读取装备和行囊。 */
    protected onDisplayChange(active: boolean): void {
        if (active) this.refreshEntry();
    }

    private refreshEntry(): void {
        this.title.text = "进入秘境";
        this.leftTitle.text = "当前行囊";
        this.rightTitle.text = "出发之前";
        this.extraTitle.text = "";
        this.extra.text = "";
        this.primaryText.text = "选择地图";
        this.secondaryText.text = "整理行囊";
        this.craftText.text = "制符";
        this.backText.text = "返回大厅";
        const trial = realmTrial();
        if ("error" in trial) {
            this.left.text = "暂时不能进入秘境。";
            this.right.text = "先确认存档可以继续。";
            this.error.text = trial.error;
            this.primary.mouseEnabled = false;
            this.primary.alpha = 0.4;
            return;
        }
        this.error.text = "";
        this.primary.mouseEnabled = true;
        this.primary.alpha = 1;
        this.left.text = realmGearText(trial.config, trial.state);
        this.right.text = "先整理要带入的装备、药品并装配符箓，再选择地图。\n\n计时从确认进入地图才开始，整备和选图都不计入。";
    }

    private onClickMap(): void {
        if (!this.primary.mouseEnabled) return;
        openRealmMapSelect();
    }

    private onClickPack(): void {
        try { openSkillBattleScreen("inventory"); }
        catch (error) { this.showActionError((error as Error).message); }
    }

    private onClickCraft(): void {
        try { openTalismanCraftScreen(); }
        catch (error) { this.showActionError((error as Error).message); }
    }

    private onClickLobby(): void { openLobbyScreen(); }

    /** 点击失败留在界面上，同时弹出浮动提示。打开时读到的存档错误不弹。 */
    private showActionError(text: string): void {
        this.error.text = text;
        showMessageTip(text);
    }

    protected onClose(): void {}
}
