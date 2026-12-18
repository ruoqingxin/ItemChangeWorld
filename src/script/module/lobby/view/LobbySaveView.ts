import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { UIViewportLayout } from "../../../games/ui/UIViewportLayout";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { openLobbyScreen, openRealmCombatTestScreen } from "../../gameplay/utils/GameplayNavigation";
import { SkillBattleConfirmView } from "../../gameplay/view/SkillBattleConfirmView";
import { LobbySkinPreviewView } from "./LobbySkinPreviewView";

export class LobbySaveView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/lobby/LobbySaveView.lh"; }
    private title: Laya.GTextField;
    private detail: Laya.GTextField;
    private status: Laya.GTextField;
    private errorText: Laya.GTextField;
    private confirmText: Laya.GTextField;
    private confirmButton: Laya.GWidget;
    private resetButton: Laya.GWidget;
    private resetConfirmation: SkillBattleConfirmView;
    private submitting = false;

    protected onConstruct(): void {
        this.title = this.getElement("txt_save_title");
        this.detail = this.getElement("txt_save_detail");
        this.status = this.getElement("txt_save_status");
        this.errorText = this.getElement("txt_save_error");
        this.confirmText = this.getElement("txt_save_confirm");
        this.confirmButton = this.getElement("btn_save_confirm");
        this.resetButton = this.getElement("btn_save_reset");
        UIViewportLayout.coverBackground(this.getElement("img_save_background"), this.view);
        this.addClickListener(this.confirmButton, this.onClickConfirm);
        this.addClickListener(this.resetButton, this.onClickReset);
        this.addClickListener(this.getElement("btn_realm_combat"), this.onClickRealmCombat);
        this.addClickListener(this.getElement("btn_skin_preview"), () => {
            UIManager.ins().openForm(LobbySkinPreviewView);
        });
    }

    onOpen(): void {
        this.submitting = false;
        this.errorText.text = "";
        this.refreshSave();
    }

    private refreshSave(): void {
        const trial = GameplayManager.getActive(), state = trial.inventory;
        this.resetButton.visible = !!state || !!trial.error;
        this.confirmButton.x = this.resetButton.visible ? 268 : 150;
        this.confirmButton.visible = true;
        if (trial.error) {
            this.title.text = "存档需要清除";
            this.detail.text = "旧存档不能继续。\n清除后才能重新开始游戏。";
            this.status.text = "";
            this.errorText.text = trial.error;
            this.confirmButton.visible = false;
            this.resetButton.x = 150;
        } else if (state) {
            this.title.text = "发现存档";
            this.detail.text = "已读取本地存档。\n确认后继续上次的进度。";
            this.status.text = state.phase === "preparation" ? "仓库与随身物品已恢复" :
                state.phase === "ended" ? "上次探索已结束，待查看结算" : "上次探索尚未结束";
            this.confirmText.text = state.phase === "preparation" ? "进入大厅" :
                state.phase === "ended" ? "查看结算" : "继续探索";
        } else {
            this.title.text = "创建存档";
            this.detail.text = "尚未发现本地存档。\n创建后即可进入大厅。";
            this.status.text = "进度保存在当前设备\n初始仓库开放 1 页，共 56 格";
            this.confirmText.text = "创建存档并进入";
        }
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

    /** 独立演武只打开内存测试页，不创建或读取探索档。 */
    private onClickRealmCombat(): void {
        if (this.submitting || this.resetConfirmation) return;
        openRealmCombatTestScreen();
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
        this.resetConfirmation?.close();
        this.resetConfirmation = null;
        this.submitting = false;
    }
}
