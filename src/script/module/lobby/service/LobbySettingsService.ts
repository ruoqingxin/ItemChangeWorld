export interface LobbyAudioSettings {
    music: boolean;
    sound: boolean;
}

/** 集中管理大厅设置的本地持久化，界面只负责展示和发起修改。 */
export class LobbySettingsService {
    private static readonly audioKey = "nowchange.audio.v1";

    static readAudio(storage: Storage = window.localStorage): LobbyAudioSettings {
        try {
            const value = JSON.parse(storage.getItem(this.audioKey) || "{}");
            return { music: value?.music !== false, sound: value?.sound !== false };
        } catch {
            return { music: true, sound: true };
        }
    }

    static writeAudio(value: LobbyAudioSettings, storage: Storage = window.localStorage): void {
        storage.setItem(this.audioKey, JSON.stringify(value));
    }

    static applyAudio(value: LobbyAudioSettings = this.readAudio()): void {
        Laya.SoundManager.musicMuted = !value.music;
        Laya.SoundManager.soundMuted = !value.sound;
    }
}
