import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openRealmRunResult, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { realmBattleBrief } from "../utils/RealmFlow";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";

/** 一场秘境战斗结束后的结算，不复用战斗操作条。 */
export class RealmBattleResultView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmBattleResultView.lh"; }
    private title: Laya.GTextField;
    private leftTitle: Laya.GTextField;
    private left: Laya.GTextField;
    private rightTitle: Laya.GTextField;
    private right: Laya.GTextField;
    private extraTitle: Laya.GTextField;
    private extra: Laya.GTextField;
    private error: Laya.GTextField;
    private primaryText: Laya.GTextField;
    private secondary: Laya.GWidget;
    private back: Laya.GWidget;
    private runEnded = false;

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
        this.secondary = this.getElement("btn_secondary");
        this.back = this.getElement("btn_back");
        this.addClickListener(this.getElement("btn_primary"), this.onClickNext);
    }

    onOpen(): void { this.refreshResult(); }

    private refreshResult(): void {
        const brief = realmBattleBrief.current;
        this.secondary.visible = false;
        this.back.visible = false;
        this.error.text = "";
        this.leftTitle.text = "本场";
        this.rightTitle.text = "掉落";
        this.extraTitle.text = "接下来";
        if (!brief) {
            this.title.text = "本场结算";
            this.left.text = "没有可查看的战斗结果。";
            this.right.text = "无";
            this.extra.text = "返回地图继续探索。";
            this.primaryText.text = "返回地图";
            this.runEnded = false;
            return;
        }
        this.runEnded = brief.runEnded;
        this.title.text = brief.outcome;
        this.title.color = brief.runEnded ? "#d0907f" : "#f4ecdf";
        this.left.text = `对手 ${brief.enemyName}\n剩余生命 ${brief.hpText}`;
        this.right.text = brief.lootText;
        this.extra.text = brief.nextText;
        this.primaryText.text = brief.runEnded ? "查看探索结算" : "返回地图";
    }

    private onClickNext(): void {
        if (this.runEnded) openRealmRunResult();
        else openSkillBattleScreen("map");
    }

    protected onClose(): void {}
}
