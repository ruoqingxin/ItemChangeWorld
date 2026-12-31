import { UITheme } from "../../common/ui/UIStyleTokens";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openRealmEntry, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";
import { realmBatchMeta, realmTrial } from "../utils/RealmFlow";
import { REALM_REGIONS, readRealmRegion, realmRegion, writeRealmRegion, type RealmRegionId } from "../utils/RealmRegions";

const PAPER = "#f4ecdf";
const MUTED = UITheme.muted500;
const EMBER = "#ecc08a";
const SUB_MUTED = "#8f867c";
const PRIMARY_SKIN = "ui/atlas/module/warehouse/graphite/page-selected.png";
const DISABLED_SKIN = "ui/atlas/module/warehouse/graphite/button-disabled.png";
const NOTES = "计时从确认进入开始 · 确认后不可撤回 · 首领守在末尾，也可以从其他撤离点离开";

interface RegionCardRefs {
    box: Laya.GWidget;
    art: Laya.GImage;
    name: Laya.GTextField;
    diff: Laya.GTextField;
    sel: Laya.GImage;
}

/** 选择古宗遗迹三档区域（外围 / 内部 / 核心）并确认进入。
 * 选择只切换选图页与地图页背景，不改变探索规则、体力消耗或存档结构。 */
export class RealmMapSelectView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmMapSelectView.lh"; }
    private background: Laya.GImage;
    private idMeta: Laya.GTextField;
    private detailTitle: Laya.GTextField;
    private detailMeta: Laya.GTextField;
    private detailDesc: Laya.GTextField;
    private detailInfo: Laya.GTextField;
    private detailCost: Laya.GTextField;
    private detailNotes: Laya.GTextField;
    private error: Laya.GTextField;
    private primary: Laya.GWidget;
    private primaryText: Laya.GTextField;
    private primarySkin: Laya.GImage;
    private secondary: Laya.GWidget;
    private cards: RegionCardRefs[] = [];
    private selected: RealmRegionId = "outer";

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.background = this.getElement<Laya.GImage>("screenBackground");
        this.idMeta = this.getElement<Laya.GTextField>("txt_id_meta");
        this.detailTitle = this.getElement<Laya.GTextField>("txt_detail_title");
        this.detailMeta = this.getElement<Laya.GTextField>("txt_detail_meta");
        this.detailDesc = this.getElement<Laya.GTextField>("txt_detail_desc");
        this.detailInfo = this.getElement<Laya.GTextField>("txt_detail_info");
        this.detailCost = this.getElement<Laya.GTextField>("txt_detail_cost");
        this.detailNotes = this.getElement<Laya.GTextField>("txt_detail_notes");
        this.error = this.getElement<Laya.GTextField>("txt_error");
        this.secondary = this.getElement<Laya.GWidget>("btn_secondary");
        this.primary = this.getElement<Laya.GWidget>("btn_primary");
        this.primaryText = this.getElement<Laya.GTextField>("txt_primary");
        this.primarySkin = this.getElement<Laya.GImage>("btn_primary_skin");
        for (let i = 1; i <= REALM_REGIONS.length; i++) {
            const card: RegionCardRefs = {
                box: this.getElement<Laya.GWidget>(`box_region${i}`),
                art: this.getElement<Laya.GImage>(`img_region${i}_art`),
                name: this.getElement<Laya.GTextField>(`txt_region${i}_name`),
                diff: this.getElement<Laya.GTextField>(`txt_region${i}_diff`),
                sel: this.getElement<Laya.GImage>(`img_region${i}_sel`),
            };
            const index = i - 1;
            this.addClickListener(card.box, () => this.onSelectRegion(index));
            this.cards.push(card);
        }
        this.addClickListener(this.primary, this.onClickEnter);
        this.addClickListener(this.secondary, this.onClickBack);
    }

    onOpen(): void {
        this.selected = readRealmRegion();
        this.refreshMap();
    }

    /** 刷新三张区域卡片、背景与本次入场读数。 */
    private refreshMap(): void {
        this.renderRegions();
        const trial = realmTrial();
        if ("error" in trial) {
            this.idMeta.text = "尚未入境";
            this.detailInfo.text = "";
            this.detailCost.text = "";
            this.detailNotes.text = "";
            this.error.text = trial.error;
            this.setPrimaryEnabled(false);
            return;
        }
        const { config, state } = trial;
        const rules = config.rules;
        const minutes = Math.round(rules.limitMs / 60000);
        const stamina = state.stamina ?? 0, staminaMax = rules.staminaMax;
        const talisman = (state.talismanSlots ?? []).filter(id => id != null).length;
        const stored = Inventory.talismanStoreSlots(state).filter(id => id != null).length;
        this.idMeta.text = realmBatchMeta(state);
        this.detailInfo.text = `时限 ${minutes} 分钟 · 当前体力 ${stamina} / ${staminaMax} · 已带符箓 ${talisman} / 5 · 符箓区域 ${stored} 张`;
        this.detailCost.text = `入场消耗 移动 ${rules.moveCost} · 普通战 ${rules.normalCost} · 精英战 ${rules.eliteCost} · 首领战 ${rules.bossCost} 体力`;
        this.detailNotes.text = NOTES;
        this.error.text = "";
        this.setPrimaryEnabled(true);
    }

    /** 按当前选择刷新全屏背景、卡片选中态与区域详情。 */
    private renderRegions(): void {
        const region = realmRegion(this.selected);
        this.background.src = region.bg;
        this.detailTitle.text = region.title;
        this.detailMeta.text = region.difficulty;
        this.detailDesc.text = region.desc;
        this.cards.forEach((card, index) => {
            const item = REALM_REGIONS[index];
            const active = item.id === this.selected;
            card.name.text = item.name;
            card.diff.text = item.subtitle;
            card.name.color = active ? PAPER : MUTED;
            card.diff.color = active ? EMBER : SUB_MUTED;
            // 未选中的预览压暗一档，选中卡保持原画亮度；用着色避免反复增删滤镜产生运行时告警。
            card.art.color = active ? "#ffffff" : "#8a837c";
            card.sel.visible = active;
        });
    }

    private setPrimaryEnabled(enabled: boolean): void {
        this.primary.mouseEnabled = enabled;
        this.primary.alpha = enabled ? 1 : 0.5;
        this.primarySkin.src = enabled ? PRIMARY_SKIN : DISABLED_SKIN;
        this.primaryText.color = enabled ? PAPER : MUTED;
    }

    private onSelectRegion(index: number): void {
        const region = REALM_REGIONS[index];
        if (!region || region.id === this.selected) return;
        this.selected = region.id;
        writeRealmRegion(this.selected);
        this.renderRegions();
    }

    private onClickEnter(): void {
        if (!this.primary.mouseEnabled) return;
        try {
            const trial = GameplayManager.getMapTrial();
            trial.inventoryCommand({ type: "enter" });
            openSkillBattleScreen("map");
        } catch (error) {
            this.showActionError((error as Error).message);
        }
    }

    private onClickBack(): void { openRealmEntry(); }

    /** 进入失败留在界面上，同时弹出浮动提示。刷新时的存档错误不弹。 */
    private showActionError(text: string): void {
        this.error.text = text;
        showMessageTip(text);
    }

    protected onClose(): void {}
}
