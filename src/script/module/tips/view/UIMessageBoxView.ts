import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { MessageBoxPanel } from "../../common/ui/MessageBoxPanel";
import { showMessageTip } from "./UIMessageTipView";

export interface IMessageBoxOpenParams {
    title?: string;
    content: string;
    status?: string;
    confirmText?: string;
    /** 传空值隐藏取消按钮，默认显示。 */
    cancelText?: string | null;
    confirm?(): void;
    cancel?(): void;
    closed?(): void;
}

export class UIMessageBoxView extends UIBaseView {
    get layer(): UILayer { return UILayer.MessageBox; }
    get path(): string { return "ui/prefab/module/tips/UIMessageBoxView.lh"; }
    private panel: MessageBoxPanel;
    private request: IMessageBoxOpenParams | null = null;
    private submitting = false;

    protected onConstruct(): void {
        this.panel = new MessageBoxPanel(this);
        this.addClickListener(this.panel.cancel, this.onClickCancel);
        this.addClickListener(this.panel.ok, this.onClickConfirm);
    }

    onOpen(request: IMessageBoxOpenParams): void {
        this.request = request;
        this.submitting = false;
        this.panel.refresh({
            title: request.title || "提示", content: request.content, status: request.status,
            okText: request.confirmText || "确认",
            cancelText: request.cancelText === undefined ? "取消" : request.cancelText,
        });
    }

    private onClickCancel(): void {
        if (this.submitting || !this.request || !this.panel.cancel.visible) return;
        const request = this.request;
        this.close();
        request.cancel?.();
    }

    private onClickConfirm(): void {
        if (this.submitting || !this.request) return;
        const request = this.request;
        this.submitting = true;
        try {
            // 写入成功再关闭；回调可能已切换界面，避免误关下一条消息。
            request.confirm?.();
            if (this.request === request) this.close();
        } catch (error) {
            if (this.request !== request) throw error;
            this.panel.error.text = error instanceof Error ? error.message : String(error);
            showMessageTip(this.panel.error.text);
        } finally { this.submitting = false; }
    }

    protected onClose(): void {
        const request = this.request;
        this.request = null;
        request?.closed?.();
    }
}
