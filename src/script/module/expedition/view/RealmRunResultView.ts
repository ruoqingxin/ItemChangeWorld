import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openLobbyScreen, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { realmItemNames, realmTrial } from "../utils/RealmFlow";

const REASON = { extract: "撤离成功", defeat: "探索失败", abandon: "主动放弃", timeout: "时间耗尽" };

/** 一次探索结束后的结算。确认后才把结果收进仓库并回到整备。 */
export class RealmRunResultView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmRunResultView.lh"; }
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
        this.addClickListener(this.getElement("btn_primary"), this.onClickKeep);
        this.addClickListener(this.getElement("btn_secondary"), this.onClickLobby);
    }

    onOpen(): void { this.refreshRun(); }

    private refreshRun(): void {
        this.back.visible = false;
        this.primaryText.text = "带回并整备";
        this.secondaryText.text = "返回大厅";
        this.leftTitle.text = "带回";
        this.rightTitle.text = "损失";
        this.extraTitle.text = "已消耗";
        const trial = realmTrial();
        if ("error" in trial || trial.state.phase !== "ended") {
            this.title.text = "探索结算";
            this.left.text = "没有待确认的探索结算。";
            this.right.text = "";
            this.extra.text = "";
            this.error.text = "error" in trial ? trial.error : "当前探索还没有结束";
            return;
        }
        const reason = REASON[trial.state.result!] || "本局结束";
        this.error.text = "";
        this.title.text = reason;
        this.title.color = trial.state.result === "extract" ? "#a3d0ae" : "#e3907a";
        this.left.text = realmItemNames(trial.config, trial.state, trial.state.returned);
        this.right.text = realmItemNames(trial.config, trial.state, trial.state.lost);
        const kept = trial.state.result === "extract" ? "随身和归真匣里的物品会进入仓库。" : "归真匣里的物品会进入仓库，装备和随身物品已经损失。";
        this.extra.text = `${realmItemNames(trial.config, trial.state, trial.state.consumed)}\n${kept}`;
    }

    private finish(destination: "entry" | "lobby"): void {
        try {
            const trial = GameplayManager.getMapTrial();
            if (trial.inventory?.phase === "ended") trial.mapCommand({ type: "reprepare" });
            if (destination === "lobby") openLobbyScreen();
            else openSkillBattleScreen("start");
        } catch (error) {
            const text = (error as Error).message;
            this.error.text = text;
            showMessageTip(text);
        }
    }

    private onClickKeep(): void { this.finish("entry"); }
    private onClickLobby(): void { this.finish("lobby"); }

    protected onClose(): void {}
}
