import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";

interface MessageBoxContent {
    title: string;
    content: string;
    brand?: string;
    status?: string;
    error?: string;
    okText?: string;
    cancelText?: string;
}

/** 与公共面板预制体配套。宿主只提供内容和点击行为。 */
export class MessageBoxPanel {
    readonly ok: Laya.GWidget;
    readonly cancel: Laya.GWidget;
    readonly error: Laya.GTextField;
    private readonly panel: Laya.GWidget;
    private readonly brand: Laya.GTextField;
    private readonly title: Laya.GTextField;
    private readonly content: Laya.GTextField;
    private readonly status: Laya.GTextField;
    private readonly okSkin: Laya.GImage;
    private readonly okLabel: Laya.GTextField;
    private readonly cancelLabel: Laya.GTextField;
    private readonly gap: number;
    private readonly titleY: number;
    private readonly contentHeight: number;

    constructor(view: UIBaseView) {
        WarehouseSkinUtils.configure(view.view);
        this.panel = view.getElement("box_message");
        this.brand = view.getElement("txt_brand");
        this.title = view.getElement("txt_title");
        this.content = view.getElement("txt_content");
        this.status = view.getElement("txt_status");
        this.error = view.getElement("txt_error");
        this.ok = view.getElement("btn_ok");
        this.okSkin = view.getElement("img_ok");
        this.okLabel = view.getElement("txt_ok");
        this.cancel = view.getElement("btn_cancel");
        this.cancelLabel = view.getElement("txt_cancel");
        this.gap = this.ok.x - this.cancel.x - this.cancel.width;
        this.titleY = this.title.y;
        this.contentHeight = this.content.height;
    }

    refresh(data: MessageBoxContent): void {
        this.brand.visible = !!data.brand;
        this.brand.text = data.brand ?? "";
        this.title.y = data.brand ? this.brand.y + this.brand.height + 4 : this.titleY;
        this.title.text = data.title;
        this.content.height = data.status ? this.status.y - this.content.y - 6 : this.contentHeight;
        this.content.text = data.content;
        this.status.text = data.status ?? "";
        this.error.text = data.error ?? "";
        this.ok.visible = !!data.okText;
        this.cancel.visible = !!data.cancelText;
        this.okLabel.text = data.okText ?? "";
        this.cancelLabel.text = data.cancelText ?? "";
        const both = this.ok.visible && this.cancel.visible;
        this.ok.width = this.okSkin.width = this.cancel.width + (both ? 0 : 20);
        this.okLabel.width = this.ok.width - 2 * this.okLabel.x;
        this.cancel.x = (this.panel.width - this.cancel.width - (both ? this.gap + this.ok.width : 0)) / 2;
        this.ok.x = both ? this.cancel.x + this.cancel.width + this.gap : (this.panel.width - this.ok.width) / 2;
    }
}
