import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { LobbySettingsService } from "../service/LobbySettingsService";
import type { LobbyAudioSettings } from "../service/LobbySettingsService";

export class LobbySettingsView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/lobby/LobbySettingsView.lh"; }
    private musicCheck: Laya.GImage;
    private soundCheck: Laya.GImage;
    private message: Laya.GTextField;
    private audio: LobbyAudioSettings;

    static applySavedAudio(): void {
        LobbySettingsService.applyAudio();
    }

    protected onConstruct(): void {
        this.musicCheck = this.getElement("img_music_check");
        this.soundCheck = this.getElement("img_sound_check");
        this.message = this.getElement("txt_settings_message");
        this.addClickListener(this.getElement("btn_close"), this.close);
        this.addClickListener(this.getElement("btn_music"), () => this.toggleAudio("music"));
        this.addClickListener(this.getElement("btn_sound"), () => this.toggleAudio("sound"));
    }

    onOpen(): void {
        this.audio = LobbySettingsService.readAudio();
        this.message.text = "";
        this.updateView();
    }

    private toggleAudio(kind: keyof LobbyAudioSettings): void {
        const next = { ...this.audio, [kind]: !this.audio[kind] };
        try {
            LobbySettingsService.writeAudio(next);
            this.audio = next;
            LobbySettingsService.applyAudio(next);
            this.message.text = "";
            this.updateView();
        } catch {
            this.message.text = "设置保存失败，请重试";
            showMessageTip(this.message.text);
        }
    }

    public updateView(): void {
        this.musicCheck.visible = this.audio.music;
        this.soundCheck.visible = this.audio.sound;
    }


    protected onClose(): void {}
}
