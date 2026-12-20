import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openLobbyScreen, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { InventoryRules } from "../../inventory/utils/InventoryRules";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";
import { realmBatchMeta, realmItemNames, realmTrial } from "../utils/RealmFlow";
import { RealmFlowUi, type RealmFlowModel } from "../utils/RealmFlowUi";

const REASON = { extract: "撤离成功", defeat: "探索失败", abandon: "主动放弃", timeout: "时间耗尽" };

/** 一次探索结束后的结算。确认后才把结果收进仓库并回到整备。 */
export class RealmRunResultView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmRunResultView.lh"; }
    private flow: RealmFlowUi;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.flow = new RealmFlowUi(this);
        this.addClickListener(this.flow.primary, this.onClickKeep);
        this.addClickListener(this.flow.secondary, this.onClickLobby);
    }

    onOpen(): void { this.refreshRun(); }

    private refreshRun(): void {
        const trial = realmTrial();
        if ("error" in trial || trial.state.phase !== "ended") {
            const model: RealmFlowModel = {
                kicker: "秘境 · 结算", title: "探索结算", idName: "散修", idMeta: "",
                leftTitle: "— 本局结算", rightTitle: "— 结算说明",
                tiles: [null, null, null, null], rows: [null, null, null, null],
                notes: [{ title: "没有待确认的结算", desc: "当前探索还没有结束，或没有可确认的结果。" }],
                error: "error" in trial ? trial.error : "当前探索还没有结束",
                buttons: { secondary: "返回大厅", primary: "带回并整备" },
            };
            this.flow.apply(model);
            return;
        }
        const state = trial.state, config = trial.config;
        const reason = REASON[state.result!] || "本局结束";
        // 本局参悟次数按已使用的借法台/悟道点节点统计；符箓区域为长期储物，胜败都会保留。
        const gained = state.map.used.filter(id => {
            const kind = config.nodes.find(node => node.id === id)?.kind;
            return kind === "borrow" || kind === "insight";
        }).length;
        const insights = InventoryRules.progress(state).insights;
        const stored = state.items.filter(item => item.location.space === "talismanStore")
            .map(item => InventoryRules.template(config, item).name);
        const storeLine = stored.length
            ? `符箓区域 ${stored.length} 张：${stored.slice(0, 6).join("、")}${stored.length > 6 ? " 等" : ""}`
            : "符箓区域：暂无符箓";
        const kept = state.result === "extract" ? "随身和归真匣物品入仓库，符箓区域保留。" : "归真匣物品入仓库，装备和随身物品损失；符箓区域保留。";
        const names = (uids: string[]): string => realmItemNames(config, state, uids).replace(/\n/g, " ");
        const model: RealmFlowModel = {
            kicker: "秘境 · 结算", title: reason, titleColor: state.result === "extract" ? "#8fa591" : "#d0907f",
            idName: "散修", idMeta: realmBatchMeta(state),
            leftTitle: "— 本局结算", rightTitle: "— 结算说明",
            tiles: [
                { label: "本局参悟", value: `+${gained}`, sub: `累计 ${insights} 次`, cap: "借法台与悟道点计入" },
                { label: "当前愿力", value: `${state.wish}`, cap: "用于坊市与制符" },
                { label: "带回", value: `${state.returned.length}`, sub: "件", cap: "存入仓库" },
                { label: "损失", value: `${state.lost.length}`, sub: "件", cap: `已消耗 ${state.consumed.length} 件` },
            ],
            rows: [
                { label: "带回", value: names(state.returned) },
                { label: "损失", value: names(state.lost) },
                { label: "已消耗", value: names(state.consumed) },
                null,
            ],
            notes: [
                { title: "物品去向", desc: kept },
                { title: "符箓区域", desc: storeLine },
                null,
            ],
            error: "",
            buttons: { secondary: "返回大厅", primary: "带回并整备" },
        };
        this.flow.apply(model);
    }

    private finish(destination: "entry" | "lobby"): void {
        try {
            const trial = GameplayManager.getMapTrial();
            if (trial.inventory?.phase === "ended") trial.mapCommand({ type: "reprepare" });
            if (destination === "lobby") openLobbyScreen();
            else openSkillBattleScreen("start");
        } catch (error) {
            const text = (error as Error).message;
            this.flow.applyError(text);
            showMessageTip(text);
        }
    }

    private onClickKeep(): void { this.finish("entry"); }
    private onClickLobby(): void { this.finish("lobby"); }

    protected onClose(): void {}
}
