import { UIBaseView } from "src/script/games/ui/UIBaseView";
import { UILayer } from "src/script/games/ui/UILayer";

/**
 * 消息提示（浮动）
 */
export class UIMessageTipView extends UIBaseView {
    private txt_content: Laya.GTextField;
    private img_bg: Laya.GImage;

    private _msgList: string[] = [];
    private _isShow: boolean;
    private _bgDefaultY: number = 0;
    private static readonly ENTER_DURATION_1 = 120;
    private static readonly ENTER_DURATION_2 = 90;
    private static readonly ENTER_SCALE_FROM = 0.5;
    private static readonly ENTER_SCALE_OVERSHOOT = 1;
    private static readonly STAY_DURATION = 2000;
    private static readonly EXIT_DURATION = 260;
    private static readonly EXIT_OFFSET = 30;

    public get layer(): UILayer {
        return UILayer.FloatTip;
    }
    public get path(): string {
        return "ui/prefab/module/tips/UIMessageTipView.lh";
    }
    protected onConstruct() {
        this.txt_content = this.elems.getElement("txt_content");
        this.img_bg = this.elems.getElement("img_bg");
        this._bgDefaultY = this.img_bg.y;
    }
    onOpen(msg: string) {
        // 过滤重复消息
        if (this._msgList.find((check) => {
            return check == msg;
        })) {
            return;
        }
        this._msgList.push(msg);
        if (!this._isShow) {
            this.showTips();
        }
    }
    public onClose() {
        Laya.Tween.killAll(this);
        Laya.Tween.killAll(this.view);
        Laya.Tween.clearAll(this.img_bg);
    }
    public updateView() {
    }

    private showTips(): void {
        const msg = this._msgList[0];
        if (!msg) {
            this.close();
            return;
        }
        this.txt_content.text = msg;
        this.img_bg.width = this.txt_content.textWidth + 60;

        this._isShow = true;
        this.view.alpha = 1;
        this.img_bg.y = this._bgDefaultY;
        this.img_bg.alpha = 0;
        this.img_bg.scaleX = UIMessageTipView.ENTER_SCALE_FROM;
        this.img_bg.scaleY = UIMessageTipView.ENTER_SCALE_FROM;

        Laya.Tween.clearAll(this.img_bg);
        Laya.Tween.to(this.img_bg, { scaleX: UIMessageTipView.ENTER_SCALE_OVERSHOOT, scaleY: UIMessageTipView.ENTER_SCALE_OVERSHOOT, alpha: 1 }, UIMessageTipView.ENTER_DURATION_1, Laya.Ease.backOut, Laya.Handler.create(this, () => {
            Laya.Tween.to(this.img_bg, { scaleX: 1, scaleY: 1 }, UIMessageTipView.ENTER_DURATION_2, Laya.Ease.sineOut, Laya.Handler.create(this, () => {
                this.addOnceTimer(UIMessageTipView.STAY_DURATION, () => {
                    this.playExitAnim();
                });
            }));
        }));
    }
    private playExitAnim(): void {
        Laya.Tween.clearAll(this.img_bg);
        Laya.Tween.to(this.img_bg, { y: this._bgDefaultY - UIMessageTipView.EXIT_OFFSET, alpha: 0 }, UIMessageTipView.EXIT_DURATION, null, Laya.Handler.create(this, this._onShowEnd));
    }
    private _onShowEnd() {
        Laya.Tween.clearAll(this.img_bg);
        this.img_bg.y = this._bgDefaultY;
        this.img_bg.alpha = 1;
        this.img_bg.scaleX = 1;
        this.img_bg.scaleY = 1;
        this._isShow = false;
        this._msgList.splice(0, 1);
        this.showTips();
    }
}