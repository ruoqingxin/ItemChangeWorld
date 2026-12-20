import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openRealmEntry, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";
import { realmBatchMeta, realmTrial } from "../utils/RealmFlow";
import { RealmFlowUi, type RealmFlowModel, type RealmNote } from "../utils/RealmFlowUi";

const NOTES: RealmNote[] = [
    { title: "确认后开始计时", desc: "计时从确认进入开始；时间耗尽即按当前进度结算。" },
    { title: "确认后不可撤回", desc: "路线在确认时生成，包含搜索、战斗、恢复与撤离。" },
    { title: "撤离点", desc: "首领守在末尾，也可以从其他撤离点离开。" },
];

/** 当前正式秘境只有末法秘境这一张图。确认后才生成路线并开始计时。 */
export class RealmMapSelectView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmMapSelectView.lh"; }
    private flow: RealmFlowUi;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.flow = new RealmFlowUi(this);
        this.addClickListener(this.flow.primary, this.onClickEnter);
        this.addClickListener(this.flow.secondary, this.onClickBack);
        this.addClickListener(this.flow.back, this.onClickBack);
    }

    onOpen(): void { this.refreshMap(); }

    private refreshMap(): void {
        const trial = realmTrial();
        if ("error" in trial) {
            const model: RealmFlowModel = {
                kicker: "秘境 · 出发前", title: "选择地图", idName: "散修", idMeta: "尚未入境",
                leftTitle: "— 入场明细", rightTitle: "— 须知",
                tiles: [null, null, null, null], rows: [null, null, null, null],
                notes: [{ title: "暂时不能进入", desc: "先确认存档可以继续，再回来选择地图。" }],
                error: trial.error,
                buttons: { secondary: "返回", primary: "进入此地", primaryEnabled: false },
            };
            this.flow.apply(model);
            return;
        }
        const { config, state } = trial;
        const rules = config.rules;
        const minutes = Math.round(rules.limitMs / 60000);
        const stamina = state.stamina ?? 0, staminaMax = rules.staminaMax;
        const talisman = (state.talismanSlots ?? []).filter(id => id != null).length;
        const stored = Inventory.talismanStoreSlots(state).filter(id => id != null).length;
        const ratio = (value: number, max: number): number => max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
        const model: RealmFlowModel = {
            kicker: "秘境 · 出发前", title: "选择地图", idName: "散修", idMeta: realmBatchMeta(state),
            leftTitle: "— 入场明细", rightTitle: "— 须知",
            tiles: [
                { label: "时限", value: `${minutes}`, sub: "分钟", cap: "自确认进入起计时" },
                { label: "当前体力", value: `${stamina}`, sub: `/ ${staminaMax}`, ratio: ratio(stamina, staminaMax) },
                { label: "已带符箓", value: `${talisman}`, sub: "/ 5 张", ratio: ratio(talisman, 5) },
                { label: "符箓区域", value: `${stored}`, sub: "张", cap: "胜败都会保留" },
            ],
            rows: [
                { label: "移动", value: `${rules.moveCost} 体力` },
                { label: "普通战", value: `${rules.normalCost} 体力` },
                { label: "精英战", value: `${rules.eliteCost} 体力` },
                { label: "首领战", value: `${rules.bossCost} 体力` },
            ],
            notes: NOTES,
            error: "",
            buttons: { secondary: "返回", primary: "进入此地" },
        };
        this.flow.apply(model);
    }

    private onClickEnter(): void {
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
        this.flow.applyError(text);
        showMessageTip(text);
    }

    protected onClose(): void {}
}
