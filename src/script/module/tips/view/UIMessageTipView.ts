import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { UIManager } from "../../../games/ui/UIManager";

/** 触发式提示都走这个浮动文案，不再各自写一条会消失的提示。 */
export function showMessageTip(text: string): void {
    const message = text?.trim();
    if (!message) return;
    UIManager.ins().openForm(UIMessageTipView, message);
}

/** 浮动消息提示。按队列逐条显示，不拦住底下界面的点击。 */
export class UIMessageTipView extends UIBaseView {
    private txt_content: Laya.GTextField;
    private img_bg: Laya.GImage;
    private messages: string[] = [];
    private showing = false;
    private bgDefaultY = 0;
    private static readonly ENTER_DURATION_1 = 120;
    private static readonly ENTER_DURATION_2 = 90;
    private static readonly ENTER_SCALE_FROM = 0.5;
    private static readonly ENTER_SCALE_OVERSHOOT = 1;
    private static readonly STAY_DURATION = 2000;
    private static readonly EXIT_DURATION = 260;
    private static readonly EXIT_OFFSET = 30;

    get layer(): UILayer { return UILayer.FloatTip; }
    get path(): string { return "ui/prefab/module/tips/UIMessageTipView.lh"; }

    protected onConstruct(): void {
        this.txt_content = this.getElement("txt_content");
        this.img_bg = this.getElement("img_bg");
        this.bgDefaultY = this.img_bg.y;
        this.view.mouseThrough = true;
        this.img_bg.mouseEnabled = false;
        this.txt_content.mouseEnabled = false;
    }

    onOpen(message: string): void {
        if (!message || this.messages.includes(message)) return;
        this.messages.push(message);
        if (!this.showing) this.showNext();
    }

    protected onClose(): void {
        Laya.Tween.clearAll(this.img_bg);
        this.removeTimer(this.playExit);
        this.showing = false;
        this.messages.length = 0;
    }

    private showNext(): void {
        const message = this.messages[0];
        if (!message) {
            this.close();
            return;
        }
        this.txt_content.text = message;
        this.txt_content.textIns?.typeset(true);
        const textWidth = this.txt_content.textWidth || this.txt_content.textIns?.textWidth || 0;
        const width = Math.max(280, Math.min(640, textWidth + 80));
        this.img_bg.width = width;
        this.txt_content.width = Math.max(160, width - 48);
        this.txt_content.x = width / 2;
        this.showing = true;
        this.view.alpha = 1;
        this.img_bg.y = this.bgDefaultY;
        this.img_bg.alpha = 0;
        this.img_bg.scaleX = UIMessageTipView.ENTER_SCALE_FROM;
        this.img_bg.scaleY = UIMessageTipView.ENTER_SCALE_FROM;
        Laya.Tween.clearAll(this.img_bg);
        Laya.Tween.to(this.img_bg, {
            scaleX: UIMessageTipView.ENTER_SCALE_OVERSHOOT,
            scaleY: UIMessageTipView.ENTER_SCALE_OVERSHOOT,
            alpha: 1,
        }, UIMessageTipView.ENTER_DURATION_1, Laya.Ease.backOut, Laya.Handler.create(this, () => {
            Laya.Tween.to(this.img_bg, { scaleX: 1, scaleY: 1 }, UIMessageTipView.ENTER_DURATION_2, Laya.Ease.sineOut, Laya.Handler.create(this, () => {
                this.addOnceTimer(UIMessageTipView.STAY_DURATION, this.playExit, "messageTipStay");
            }));
        }));
    }

    private playExit = (): void => {
        Laya.Tween.clearAll(this.img_bg);
        Laya.Tween.to(this.img_bg, {
            y: this.bgDefaultY - UIMessageTipView.EXIT_OFFSET,
            alpha: 0,
        }, UIMessageTipView.EXIT_DURATION, null, Laya.Handler.create(this, this.finishOne));
    };

    private finishOne(): void {
        Laya.Tween.clearAll(this.img_bg);
        this.img_bg.y = this.bgDefaultY;
        this.img_bg.alpha = 1;
        this.img_bg.scaleX = 1;
        this.img_bg.scaleY = 1;
        this.showing = false;
        this.messages.shift();
        this.showNext();
    }
}
