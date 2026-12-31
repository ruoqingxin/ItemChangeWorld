import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { UIViewportLayout } from "../../../games/ui/UIViewportLayout";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { openLobbyScreen } from "../../gameplay/utils/GameplayNavigation";
import { SkillBattleConfirmView } from "../../gameplay/view/SkillBattleConfirmView";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";

export class LobbySaveView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/lobby/LobbySaveView.lh"; }
    private title: Laya.GTextField;
    private detail: Laya.GTextField;
    private status: Laya.GTextField;
    private errorText: Laya.GTextField;
    private confirmText: Laya.GTextField;
    private confirmSkin: Laya.GImage;
    private confirmButton: Laya.GWidget;
    private resetButton: Laya.GWidget;
    private resetConfirmation: SkillBattleConfirmView;
    private submitting = false;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.title = this.getElement("txt_save_title");
        this.detail = this.getElement("txt_save_detail");
        this.status = this.getElement("txt_save_status");
        this.errorText = this.getElement("txt_save_error");
        this.confirmText = this.getElement("txt_save_confirm");
        this.confirmSkin = this.getElement("img_save_confirm");
        this.confirmButton = this.getElement("btn_save_confirm");
        this.resetButton = this.getElement("btn_save_reset");
        UIViewportLayout.coverBackground(this.getElement("img_save_background"), this.view);
        this.addClickListener(this.confirmButton, this.onClickConfirm);
        this.addClickListener(this.resetButton, this.onClickReset);
    }

    onOpen(): void {
        this.submitting = false;
        this.errorText.text = "";
        this.refreshSave();
        Laya.stage.on(Laya.Event.KEY_DOWN, this, this.onKeyDown);
    }

    private refreshSave(): void {
        const trial = GameplayManager.getActive(), state = trial.inventory;
        this.resetButton.visible = !!state || !!trial.error;
        this.confirmButton.visible = !trial.error;
        // 双按钮等宽，只有创建入口时加宽并居中。
        this.confirmButton.width = this.confirmSkin.width = state ? this.resetButton.width : 220;
        this.confirmText.width = this.confirmButton.width - 16;
        this.confirmButton.x = state ? 292 : 170;
        this.resetButton.x = trial.error ? 180 : 68;
        if (trial.error) {
            this.title.text = "存档需要清除";
            this.detail.text = "无法继续当前进度";
            this.status.text = "重置后将从头开始，原进度无法恢复";
            this.errorText.text = trial.error;
        } else if (state) {
            this.title.text = "发现存档";
            this.detail.text = state.phase === "preparation" ? "大厅整备" :
                state.phase === "ended" ? "探索结束，等待结算" : "秘境探索中";
            this.status.text = `愿力 ${state.wish}　·　生命 ${Math.max(0, Math.round(state.hp))}　·　体力 ${state.stamina ?? 0}`;
            this.confirmText.text = state.phase === "preparation" ? "进入大厅" :
                state.phase === "ended" ? "查看结算" : "继续探索";
        } else {
            this.title.text = "创建存档";
            this.detail.text = "游戏进度将保存在本设备";
            this.status.text = "初始仓库开放 1 页，共 56 格";
            this.confirmText.text = "创建存档并进入";
        }
    }

    /** 回车仅继续有效的已有存档，创建和重置均需主动点击。 */
    private onKeyDown(event: Laya.Event): void {
        const key = event.nativeEvent as KeyboardEvent;
        if (key?.key !== "Enter" || key.repeat || key.isComposing || UIManager.ins().topView !== this) return;
        if (this.confirmButton.visible && GameplayManager.getActive().inventory) this.onClickConfirm();
    }

    private onClickConfirm(): void {
        if (this.submitting || this.resetConfirmation) return;
        this.submitting = true;
        try {
            const trial = GameplayManager.getActive();
            if (trial.error) {
                this.errorText.text = "必须清除存档后才能进入游戏";
                showMessageTip(this.errorText.text);
                return;
            }
            // 只有玩家确认后才建立真实整备档，读档不会重复发放初始物品。
            GameplayManager.createInitialSave();
            openLobbyScreen();
        } catch (error) {
            this.errorText.text = `未能进入游戏：${(error as Error).message}`;
            showMessageTip(this.errorText.text);
        } finally { this.submitting = false; }
    }

    private onClickReset(): void {
        if (this.submitting || this.resetConfirmation || !this.resetButton.visible) return;
        this.resetConfirmation = UIManager.ins().openForm(SkillBattleConfirmView, {
            title: "重置存档",
            detail: "将清除当前进度、物品、愿力及购买记录，\n重新建立初始存档。此操作无法撤销。",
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
