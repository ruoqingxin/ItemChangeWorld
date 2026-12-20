import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openLobbyScreen, openRealmMapSelect, openSkillBattleScreen, openTalismanCraftScreen } from "../../gameplay/utils/GameplayNavigation";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";
import { realmBatchMeta, realmTrial } from "../utils/RealmFlow";
import { RealmFlowUi, type RealmFlowModel, type RealmNote } from "../utils/RealmFlowUi";

const NOTES: RealmNote[] = [
    { title: "整理装备与符箓", desc: "穿戴装备、备好药品，装配要带入的符箓。" },
    { title: "选择地图", desc: "确认进入地图后才开始计时，整备与选图都不计入。" },
    { title: "战败须知", desc: "在秘境中战败，装备与随身物品会损失，归真匣与符箓区域保留。" },
];

/** 进入秘境前的门厅。整备和选图从这里分开进入。 */
export class RealmEntryView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmEntryView.lh"; }
    private flow: RealmFlowUi;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.flow = new RealmFlowUi(this);
        this.addClickListener(this.flow.primary, this.onClickMap);
        this.addClickListener(this.flow.secondary, this.onClickPack);
        this.addClickListener(this.flow.craft, this.onClickCraft);
        this.addClickListener(this.flow.back, this.onClickLobby);
    }

    onOpen(): void { this.refreshEntry(); }

    /** 从整理行囊返回后重新读取装备和行囊。 */
    protected onDisplayChange(active: boolean): void {
        if (active) this.refreshEntry();
    }

    private refreshEntry(): void {
        const trial = realmTrial();
        if ("error" in trial) {
            const model: RealmFlowModel = {
                kicker: "秘境 · 出发前", title: "进入秘境", idName: "散修", idMeta: "尚未入境",
                leftTitle: "— 当前行囊", rightTitle: "— 出发之前",
                tiles: [null, null, null, null], rows: [null, null, null],
                notes: [{ title: "暂时不能进入", desc: "先确认存档可以继续，再回来选择地图。" }],
                error: trial.error,
                buttons: { back: "返回大厅", secondary: "整理行囊", craft: "制符", primary: "选择地图", primaryEnabled: false },
            };
            this.flow.apply(model);
            return;
        }
        const { config, state } = trial;
        const stats = Inventory.stats(config, state);
        const hp = Math.max(0, Math.round(state.hp)), mp = Math.max(0, Math.round(state.mp));
        const stamina = state.stamina ?? 0, staminaMax = config.rules.staminaMax;
        const equipped = Inventory.equipped(state);
        const gear = equipped.length ? equipped.map(item => Inventory.template(config, item).name).join("、") : "尚未装备";
        const talisman = (state.talismanSlots ?? []).filter(id => id != null).length;
        const stored = Inventory.talismanStoreSlots(state).filter(id => id != null).length;
        const insights = Inventory.progress(state).insights;
        const ratio = (value: number, max: number): number => max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
        const model: RealmFlowModel = {
            kicker: "秘境 · 出发前", title: "进入秘境", idName: "散修", idMeta: realmBatchMeta(state),
            leftTitle: "— 当前行囊", rightTitle: "— 出发之前",
            tiles: [
                { label: "生命", value: `${hp}`, sub: `/ ${stats.hp}`, ratio: ratio(hp, stats.hp), jade: true },
                { label: "灵力", value: `${mp}`, sub: `/ ${stats.mp}`, ratio: ratio(mp, stats.mp) },
                { label: "体力", value: `${stamina}`, sub: `/ ${staminaMax}`, ratio: ratio(stamina, staminaMax) },
                { label: "愿力", value: `${state.wish}`, cap: "用于坊市与制符" },
            ],
            rows: [
                { label: "装备", value: gear },
                { label: "符箓", value: `符匣已装配 ${talisman} 张 · 符箓区域 ${stored} 张` },
                { label: "累计参悟", value: `${insights} 次` },
            ],
            notes: NOTES,
            error: "",
            buttons: { back: "返回大厅", secondary: "整理行囊", craft: "制符", primary: "选择地图" },
        };
        this.flow.apply(model);
    }

    private onClickMap(): void {
        if (!this.flow.primary.mouseEnabled) return;
        openRealmMapSelect();
    }

    private onClickPack(): void {
        try { openSkillBattleScreen("inventory"); }
        catch (error) { this.showActionError((error as Error).message); }
    }

    private onClickCraft(): void {
        try { openTalismanCraftScreen(); }
        catch (error) { this.showActionError((error as Error).message); }
    }

    private onClickLobby(): void { openLobbyScreen(); }

    /** 点击失败留在界面上，同时弹出浮动提示。打开时读到的存档错误不弹。 */
    private showActionError(text: string): void {
        this.flow.applyError(text);
        showMessageTip(text);
    }

    protected onClose(): void {}
}
