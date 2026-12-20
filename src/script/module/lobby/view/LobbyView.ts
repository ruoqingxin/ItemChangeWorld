import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { openMarketScreen, openRealmGate, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { LobbySettingsView } from "./LobbySettingsView";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";

type Facility = {
    node: Laya.GWidget; artwork: Laya.GWidget; plate: Laya.GImage; label: Laya.GTextField;
    scale: number; centerOffset: number; bottomRatio: number;
};

export class LobbyView extends UIBaseView {
    get layer(): UILayer { return UILayer.Base; }
    get path(): string { return "ui/prefab/module/lobby/LobbyView.lh"; }
    private scene: Laya.GWidget;
    private background: Laya.GImage;
    private wishText: Laya.GTextField;
    private opening = false;
    private layoutScale = 1;
    private settingsIcon: Laya.GImage;
    private settingsIconX = 0;
    private settingsIconY = 0;
    private readonly facilities: Facility[] = [];

    protected onConstruct(): void {
        this.scene = this.getElement("box_courtyard");
        this.background = this.getElement("img_courtyard");
        this.wishText = this.getElement("txt_wish_amount");
        const alchemy = this.getElement<Laya.GWidget>("btn_alchemy");
        const forge = this.getElement<Laya.GWidget>("btn_forge");
        const warehouse = this.getElement<Laya.GWidget>("btn_warehouse");
        const library = this.getElement<Laya.GWidget>("btn_library");
        const realm = this.getElement<Laya.GWidget>("btn_realm");
        const market = this.getElement<Laya.GWidget>("btn_market");
        this.addClickListener(alchemy, () => this.showNotice("炼丹炉尚未开放"));
        this.addClickListener(forge, () => {
            try{
                const session=GameplayManager.getMapTrial();
                session.inventoryCommand({type:"repairAll"});
                this.refreshWish();
                this.showNotice(`修理完成，剩余愿力 ${session.inventory.wish}`);
            }catch(e){this.showNotice((e as Error).message);}
        });
        this.addClickListener(warehouse, this.onClickWarehouse);
        this.addClickListener(library, () => this.showNotice("功法查阅与升级尚未开放"));
        this.addClickListener(realm, this.onClickRealm);
        this.addClickListener(market, this.onClickMarket);
        // 设置钮：齿轮轻微放大，给出可点的悬停反馈。
        const settingsButton = this.getElement<Laya.GWidget>("btn_settings");
        this.addClickListener(settingsButton, this.onClickSettings);
        this.settingsIcon = this.getElement<Laya.GImage>("img_settings");
        this.settingsIconX = this.settingsIcon.x;
        this.settingsIconY = this.settingsIcon.y;
        settingsButton.on(Laya.Event.MOUSE_OVER, this, () => this.setSettingsHover(true));
        settingsButton.on(Laya.Event.MOUSE_OUT, this, () => this.setSettingsHover(false));
        const facilities = [
            { node: alchemy, artwork: this.getElement<Laya.GWidget>("box_alchemy_art"),
                plate: this.getElement<Laya.GImage>("img_alchemy_plate"), label: this.getElement<Laya.GTextField>("txt_alchemy") },
            { node: forge, artwork: this.getElement<Laya.GWidget>("box_forge_art"),
                plate: this.getElement<Laya.GImage>("img_forge_plate"), label: this.getElement<Laya.GTextField>("txt_forge") },
            { node: warehouse, artwork: this.getElement<Laya.GWidget>("box_warehouse_art"),
                plate: this.getElement<Laya.GImage>("img_warehouse_plate"), label: this.getElement<Laya.GTextField>("txt_warehouse") },
            { node: library, artwork: this.getElement<Laya.GWidget>("box_library_art"),
                plate: this.getElement<Laya.GImage>("img_library_plate"), label: this.getElement<Laya.GTextField>("txt_library") },
            { node: realm, artwork: this.getElement<Laya.GWidget>("box_realm_art"),
                plate: this.getElement<Laya.GImage>("img_realm_plate"), label: this.getElement<Laya.GTextField>("txt_realm") },
            { node: market, artwork: this.getElement<Laya.GWidget>("box_market_art"),
                plate: this.getElement<Laya.GImage>("img_market_plate"), label: this.getElement<Laya.GTextField>("txt_market") },
        ];
        // 预制体保存建筑比例和落脚位置，名称牌与文字独立于建筑缩放。
        facilities.forEach(item => {
            const { node: button } = item;
            const entry: Facility = {
                ...item, scale: item.artwork.scaleX,
                centerOffset: button.x + button.width / 2 - 640,
                bottomRatio: (button.y + button.height) / 720,
            };
            this.facilities.push(entry);
            button.on(Laya.Event.MOUSE_OVER, this, () => this.setFacilityHover(entry, true));
            button.on(Laya.Event.MOUSE_OUT, this, () => this.setFacilityHover(entry, false));
        });
        this.view.on(Laya.Event.RESIZE, this, this.updateLayout);
    }

    /** 悬停反馈：建筑绕中心放大 3.5%，名称牌转暖金、文字提亮，热区不变。 */
    private setFacilityHover(item: Facility, hover: boolean): void {
        const base = item.scale * this.layoutScale;
        const scale = hover ? base * 1.035 : base;
        item.artwork.scale(scale, scale);
        item.artwork.pos(item.artwork.width * (base - scale) / 2, item.artwork.height * (base - scale) / 2);
        item.plate.color = hover ? "#ffe2b5" : "#ffffff";
        item.label.color = hover ? "#fff8ea" : "#f4ecdf";
    }

    /** 设置钮悬停：齿轮绕中心放大 8%，返回界面或重排时由 updateLayout 复位。 */
    private setSettingsHover(hover: boolean): void {
        const scale = hover ? 1.08 : 1, offset = this.settingsIcon.width * (scale - 1) / 2;
        this.settingsIcon.scale(scale, scale);
        this.settingsIcon.pos(this.settingsIconX - offset, this.settingsIconY - offset);
    }

    onOpen(): void {
        this.opening = false;
        LobbySettingsView.applySavedAudio();
        this.updateLayout();
        this.refreshWish();
    }

    /** 从坊市、仓库或设置等界面返回大厅时刷新顶栏愿力，与存档余额保持一致。 */
    protected onDisplayChange(active: boolean): void {
        if (active) this.refreshWish();
    }

    /** 大厅顶栏愿力数值：读取当前探索档余额，无存档时显示 0。 */
    private refreshWish(): void {
        const trial = GameplayManager.getMapTrial();
        this.wishText.text = String(trial.error ? 0 : trial.inventory?.wish ?? 0);
    }

    private updateLayout(): void {
        const width = this.view.width, height = this.view.height;
        this.scene.size(width, height);
        // 背景独立覆盖，裁切不会带动建筑、名称牌和命中区域。
        const cover = Math.max(width / 1280, height / 720);
        this.background.size(1280 * cover, 720 * cover);
        this.background.pos((width - this.background.width) / 2, (height - this.background.height) / 2);
        // 宽屏适度拉开庭院间距，保留近大远小的比例和建筑之间的通路。
        const scale = Math.min(1.08, (width - 96) / 1184, (height - 112) / 608);
        const spread = Math.min((width - 96) / 1184, height / 720 * 1.15);
        this.layoutScale = scale;
        this.setSettingsHover(false);
        for (const item of this.facilities) {
            const center = width / 2 + item.centerOffset * spread;
            const bottom = height * item.bottomRatio;
            const buildingScale = item.scale * scale;
            // 回到未悬停基准（缩放、位移与高亮），再按当前视口重排。
            item.artwork.pos(0, 0);
            item.artwork.scale(buildingScale, buildingScale);
            item.plate.color = "#ffffff";
            item.label.color = "#f4ecdf";
            item.node.size(item.artwork.width * buildingScale, item.artwork.height * buildingScale + item.plate.height + 2);
            item.node.pos(center - item.node.width / 2, bottom - item.node.height);
            item.plate.pos((item.node.width - item.plate.width) / 2, item.node.height - item.plate.height);
            item.label.pos((item.node.width - item.label.width) / 2,
                item.plate.y + (item.plate.height - item.label.height) / 2);
        }
    }

    private onClickRealm(): void { this.openRealm(); }
    private onClickMarket(): void {
        try { openMarketScreen(); }
        catch (error) { this.showNotice((error as Error).message); }
    }
    private onClickWarehouse(): void {
        try { openSkillBattleScreen("inventory"); }
        catch (error) { this.showNotice((error as Error).message); }
    }

    private openRealm(): void {
        if (this.opening) return;
        this.opening = true;
        try { openRealmGate(); }
        catch (error) {
            this.opening = false;
            this.showNotice((error as Error).message);
        }
    }

    private onClickSettings(): void { UIManager.ins().openForm(LobbySettingsView); }

    private showNotice(text: string): void { showMessageTip(text); }

    protected onClose(): void {
        this.opening = false;
        UIManager.ins().closeForm(LobbySettingsView);
    }
}
