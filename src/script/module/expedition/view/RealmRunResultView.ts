import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openLobbyScreen, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { InventoryRules } from "../../inventory/utils/InventoryRules";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { realmItemNames, realmTrial } from "../utils/RealmFlow";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";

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
        const state = trial.state, config = trial.config;
        this.error.text = "";
        this.title.text = reason;
        this.title.color = state.result === "extract" ? "#8fa591" : "#d0907f";
        this.leftTitle.text = "带回与成长";
        // 本局参悟次数按已使用的借法台/悟道点节点统计；符箓区域为长期储物，胜败都会保留。
        const gained = state.map.used.filter(id => {
            const kind = config.nodes.find(node => node.id === id)?.kind;
            return kind === "borrow" || kind === "insight";
        }).length;
        const stored = state.items.filter(item => item.location.space === "talismanStore")
            .map(item => InventoryRules.template(config, item).name);
        const storeLine = stored.length
            ? `符箓区域 ${stored.length} 张：${stored.slice(0, 6).join("、")}${stored.length > 6 ? " 等" : ""}`
            : "符箓区域：暂无符箓";
        this.left.text = `${realmItemNames(config, state, state.returned)}\n\n` +
            `参悟 +${gained} 次（累计 ${InventoryRules.progress(state).insights} 次）\n${storeLine}\n当前愿力 ${state.wish}`;
        this.right.text = realmItemNames(config, state, state.lost);
        const kept = state.result === "extract" ? "随身和归真匣物品入仓库，符箓区域保留。" : "归真匣物品入仓库，装备和随身物品损失；符箓区域保留。";
        this.extra.text = `${realmItemNames(config, state, state.consumed)}\n${kept}`;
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
