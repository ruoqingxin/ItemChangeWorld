import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { UIViewportLayout } from "../../../games/ui/UIViewportLayout";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { openLobbyScreen } from "../../gameplay/utils/GameplayNavigation";
import { UIMessageBoxView } from "../../tips/view/UIMessageBoxView";
import { MessageBoxPanel } from "../../common/ui/MessageBoxPanel";

export class LobbySaveView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/lobby/LobbySaveView.lh"; }
    private panel: MessageBoxPanel;
    private resetConfirmation: UIMessageBoxView;
    private submitting = false;

    protected onConstruct(): void {
        this.panel = new MessageBoxPanel(this);
        UIViewportLayout.coverBackground(this.getElement("img_save_background"), this.view);
        this.addClickListener(this.panel.ok, this.onClickConfirm);
        this.addClickListener(this.panel.cancel, this.onClickReset);
    }

    onOpen(): void {
        this.submitting = false;
        this.refreshSave();
        Laya.stage.on(Laya.Event.KEY_DOWN, this, this.onKeyDown);
    }

    private refreshSave(): void {
        const trial = GameplayManager.getActive(), state = trial.inventory;
        const brand = "末 法 寻 仙";
        if (trial.error) {
            this.panel.refresh({
                brand, title: "存档需要清除", content: "无法继续当前进度",
                status: "重置后将从头开始，原进度无法恢复", error: trial.error, cancelText: "重置存档",
            });
        } else if (state) {
            this.panel.refresh({
                brand, title: "发现存档",
                content: state.phase === "preparation" ? "大厅整备" : state.phase === "ended" ? "探索结束，等待结算" : "秘境探索中",
                status: `愿力 ${state.wish}　·　生命 ${Math.max(0, Math.round(state.hp))}　·　体力 ${state.stamina ?? 0}`,
                okText: state.phase === "preparation" ? "进入大厅" : state.phase === "ended" ? "查看结算" : "继续探索",
                cancelText: "重置存档",
            });
        } else {
            this.panel.refresh({
                brand, title: "创建存档", content: "游戏进度将保存在本设备",
                status: "初始仓库开放 1 页，共 56 格", okText: "创建存档并进入",
            });
        }
    }

    /** 回车仅继续有效的已有存档，创建和重置均需主动点击。 */
    private onKeyDown(event: Laya.Event): void {
        const key = event.nativeEvent as KeyboardEvent;
        if (key?.key !== "Enter" || key.repeat || key.isComposing || UIManager.ins().topView !== this) return;
        if (this.panel.ok.visible && GameplayManager.getActive().inventory) this.onClickConfirm();
    }

    private onClickConfirm(): void {
        if (this.submitting || this.resetConfirmation) return;
        this.submitting = true;
        try {
            const trial = GameplayManager.getActive();
            if (trial.error) {
                this.panel.error.text = "必须清除存档后才能进入游戏";
                showMessageTip(this.panel.error.text);
                return;
            }
            // 只有玩家确认后才建立真实整备档，读档不会重复发放初始物品。
            GameplayManager.createInitialSave();
            openLobbyScreen();
        } catch (error) {
            this.panel.error.text = `未能进入游戏：${(error as Error).message}`;
            showMessageTip(this.panel.error.text);
        } finally { this.submitting = false; }
    }

    private onClickReset(): void {
        if (this.submitting || this.resetConfirmation || !this.panel.cancel.visible) return;
        this.resetConfirmation = UIManager.ins().openForm(UIMessageBoxView, {
            title: "重置存档",
            content: "将清除当前进度、物品、愿力及购买记录，\n重新建立初始存档。此操作无法撤销。",
            confirmText: "重置并重新开始",
            confirm: () => {
                GameplayManager.resetSaveConfirmed();
                openLobbyScreen();
            },
            closed: () => { this.resetConfirmation = null; },
        });
    }

    protected onClose(): void {
        Laya.stage.off(Laya.Event.KEY_DOWN, this, this.onKeyDown);
        this.resetConfirmation?.close();
        this.resetConfirmation = null;
        this.submitting = false;
    }
}
