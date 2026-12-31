import { InventoryRules } from "../../inventory/utils/InventoryRules";
import { UIMessageBoxView } from "../../tips/view/UIMessageBoxView";
import { UIColors } from "../../common/ui/UIStyleTokens";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { openMarketScreen, openRealmGate, openSkillBattleScreen, openTalismanCraftScreen } from "../../gameplay/utils/GameplayNavigation";
import { LobbySettingsView } from "./LobbySettingsView";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";

type Facility = {
    node: Laya.GWidget; artwork: Laya.GImage; plate: Laya.GImage; label: Laya.GTextField;
    designX: number; designY: number; designWidth: number; designHeight: number;
    artX: number; artY: number; artWidth: number; artHeight: number;
    plateCenterX: number; plateCenterY: number; labelColor: string; plateAlpha: number;
};

export class LobbyView extends UIBaseView {
    get layer(): UILayer { return UILayer.Base; }
    get path(): string { return "ui/prefab/module/lobby/LobbyView.lh"; }
    private scene: Laya.GWidget;
    private background: Laya.GImage;
    private wishText: Laya.GTextField;
    private opening = false;
    private repairDialog: UIMessageBoxView | null = null;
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
        const talisman = this.getElement<Laya.GWidget>("btn_talisman");
        const warehouse = this.getElement<Laya.GWidget>("btn_warehouse");
        const market = this.getElement<Laya.GWidget>("btn_market");
        const realm = this.getElement<Laya.GWidget>("btn_realm");
        const compendium = this.getElement<Laya.GWidget>("btn_compendium");
        // 7 个功能入口共用同一份点击与悬停；建筑精灵是独立层，热区与名称牌都能触发。
        const actions = new Map<Laya.GWidget, () => void>([
            [alchemy, () => this.showNotice("炼丹炉尚未开放")],
            [forge, this.onClickForge],
            [talisman, this.onClickTalisman],
            [warehouse, this.onClickWarehouse],
            [market, this.onClickMarket],
            [realm, this.onClickRealm],
            [compendium, () => this.showNotice("图鉴尚未开放")],
        ]);
        actions.forEach((action, button) => this.addClickListener(button, action));
        // 设置钮：齿轮轻微放大，给出可点的悬停反馈。
        const settingsButton = this.getElement<Laya.GWidget>("btn_settings");
        this.addClickListener(settingsButton, this.onClickSettings);
        this.settingsIcon = this.getElement<Laya.GImage>("img_settings");
        this.settingsIconX = this.settingsIcon.x;
        this.settingsIconY = this.settingsIcon.y;
        settingsButton.on(Laya.Event.MOUSE_OVER, this, () => this.setSettingsHover(true));
        settingsButton.on(Laya.Event.MOUSE_OUT, this, () => this.setSettingsHover(false));
        const facilities = [
            { node: alchemy, artwork: this.getElement<Laya.GImage>("img_alchemy_building"),
                plate: this.getElement<Laya.GImage>("img_alchemy_plate"),
                label: this.getElement<Laya.GTextField>("txt_alchemy") },
            { node: forge, artwork: this.getElement<Laya.GImage>("img_forge_building"),
                plate: this.getElement<Laya.GImage>("img_forge_plate"),
                label: this.getElement<Laya.GTextField>("txt_forge") },
            { node: talisman, artwork: this.getElement<Laya.GImage>("img_talisman_building"),
                plate: this.getElement<Laya.GImage>("img_talisman_plate"),
                label: this.getElement<Laya.GTextField>("txt_talisman") },
            { node: warehouse, artwork: this.getElement<Laya.GImage>("img_warehouse_building"),
                plate: this.getElement<Laya.GImage>("img_warehouse_plate"),
                label: this.getElement<Laya.GTextField>("txt_warehouse") },
            { node: market, artwork: this.getElement<Laya.GImage>("img_market_building"),
                plate: this.getElement<Laya.GImage>("img_market_plate"),
                label: this.getElement<Laya.GTextField>("txt_market") },
            { node: realm, artwork: this.getElement<Laya.GImage>("img_realm_building"),
                plate: this.getElement<Laya.GImage>("img_realm_plate"),
                label: this.getElement<Laya.GTextField>("txt_realm") },
            { node: compendium, artwork: this.getElement<Laya.GImage>("img_compendium_building"),
                plate: this.getElement<Laya.GImage>("img_compendium_plate"),
                label: this.getElement<Laya.GTextField>("txt_compendium") },
        ];
        // 预制体保存 1280x720 设计坐标：独立建筑精灵、透明热区与名称牌各按自己的框定位。
        facilities.forEach(item => {
            const { node: button, artwork, plate, label } = item;
            const entry: Facility = {
                ...item, labelColor: label.color, plateAlpha: plate.alpha,
                designX: button.x, designY: button.y,
                designWidth: button.width, designHeight: button.height,
                artX: artwork.x, artY: artwork.y,
                artWidth: artwork.width, artHeight: artwork.height,
                plateCenterX: plate.x + plate.width / 2,
                plateCenterY: plate.y + plate.height / 2,
            };
            this.facilities.push(entry);
            // 名称牌是独立可点控件，必须开启鼠标命中，否则点牌面不会触发入口。
            plate.mouseEnabled = true;
            this.addClickListener(plate, actions.get(button)!);
            [button, plate].forEach(target => {
                target.on(Laya.Event.MOUSE_OVER, this, () => this.setFacilityHover(entry, true));
                target.on(Laya.Event.MOUSE_DOWN, this, () => { plate.alpha = 0.65; });
                target.on(Laya.Event.MOUSE_UP, this, () => { plate.alpha = entry.plateAlpha; });
                target.on(Laya.Event.MOUSE_OUT, this, () => this.setFacilityHover(entry, false));
            });
            // 文字是牌面子节点，点到文字也回落到牌面的点击。
            label.mouseEnabled = false;
        });
        this.view.on(Laya.Event.RESIZE, this, this.updateLayout);
    }

    /** 悬停反馈：提亮名称牌与文字；建筑精灵保持原画色彩，避免切图边缘泛色。 */
    private setFacilityHover(item: Facility, hover: boolean): void {
        item.plate.alpha = item.plateAlpha;
        item.plate.color = hover ? UIColors.text : "#ffffff";
        item.label.color = hover ? UIColors.goldStrong : item.labelColor;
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
        // 背景与热区共用同一套等比覆盖变换，任何视口下命中区都与画面中的建筑对齐。
        const cover = Math.max(width / 1280, height / 720);
        const offsetX = (width - 1280 * cover) / 2;
        const offsetY = (height - 720 * cover) / 2;
        this.background.size(1280 * cover, 720 * cover);
        this.background.pos(offsetX, offsetY);
        this.setSettingsHover(false);
        for (const item of this.facilities) {
            // 独立建筑精灵与热区共用同一套覆盖变换，任何视口下建筑与点击区都严格对齐。
            item.artwork.pos(offsetX + item.artX * cover, offsetY + item.artY * cover);
            item.artwork.size(item.artWidth * cover, item.artHeight * cover);
            item.node.pos(offsetX + item.designX * cover, offsetY + item.designY * cover);
            item.node.size(item.designWidth * cover, item.designHeight * cover);
            // 名称牌保持 152x40 与 21px 字号，不随视口缩放，并保证不越出屏幕。
            const plateX = Math.min(Math.max(offsetX + item.plateCenterX * cover - item.plate.width / 2, 16),
                width - item.plate.width - 16);
            const plateY = Math.min(Math.max(offsetY + item.plateCenterY * cover - item.plate.height / 2, 4),
                height - item.plate.height - 18);
            this.setFacilityHover(item, false);
            item.plate.pos(plateX, plateY);
        }
    }

    private onClickForge(): void {
        if (this.repairDialog) return;
        const session = GameplayManager.getMapTrial();
        const state = session.inventory;
        if (!state || session.error) return this.showNotice(session.error || "当前存档不可用");
        const cost = InventoryRules.repairCost(state);
        if (!cost) return this.showNotice("当前装备无需修理");
        if (state.wish < cost) return this.showNotice(`愿力不足，需要${cost}，当前${state.wish}`);
        // 确认时只允许提交报价对应的存档版本，避免装备变更后按新费用扣款。
        const token = session.token;
        this.repairDialog = UIManager.ins().openForm(UIMessageBoxView, {
            title: "修理装备", content: `消耗 ${cost} 愿力，修复全部已穿戴装备`,
            status: `当前愿力 ${state.wish}　·　修理后 ${state.wish - cost}`,
            confirmText: "确认修理",
            confirm: () => {
                session.inventoryCommand({ type: "repairAll" }, token);
                this.refreshWish();
                this.showNotice(`修理完成，剩余愿力 ${session.inventory.wish}`);
            },
            closed: () => { this.repairDialog = null; },
        });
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
    private onClickTalisman(): void {
        try { openTalismanCraftScreen(); }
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
        this.repairDialog?.close();
        this.repairDialog = null;
        UIManager.ins().closeForm(LobbySettingsView);
    }
}
