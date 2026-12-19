import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { List } from "../../../games/uilib/List";
import { qualityColor } from "../../common/ui/UIStyleTokens";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { realmTrial } from "../../expedition/utils/RealmFlow";
import type { ExpeditionConfig, ExpeditionState } from "../../expedition/types/ExpeditionRunTypes";
import type { InventoryTemplate, TalismanRecipe } from "../types/InventoryTypes";
import { InventoryRules } from "../utils/InventoryRules";
import { TalismanRecipeItemCtrl, type ITalismanRecipeItemData } from "../ctrl/TalismanRecipeItemCtrl";
import { TALISMANS } from "../../skillBattle/realm/RealmCatalog";
import type { TalismanDef } from "../../skillBattle/realm/RealmTypes";
import { describeTalisman } from "../../skillBattle/realm/TalismanText";
import { QUALITY_NAMES } from "../../skillBattle/utils/CombatConfig";

/** 制符界面：左侧配方列表与解锁状态，右侧成品说明、所需材料、愿力与制符按钮。 */
export class TalismanCraftView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/inventory/TalismanCraftView.lh"; }
    private wishText: Laya.GTextField;
    private detailName: Laya.GTextField;
    private detailMeta: Laya.GTextField;
    private detailDesc: Laya.GTextField;
    private detailMaterials: Laya.GTextField;
    private detailCost: Laya.GTextField;
    private detailUnlock: Laya.GTextField;
    private feedback: Laya.GTextField;
    private craftButton: Laya.GWidget;
    private craftText: Laya.GTextField;
    private recipeList: List<TalismanRecipeItemCtrl>;
    private config: ExpeditionConfig | null = null;
    private state: ExpeditionState | null = null;
    private selectedId = 0;
    private craftEnabled = false;

    protected onConstruct(): void {
        this.wishText = this.getElement("txt_wish");
        this.detailName = this.getElement("txt_detail_name");
        this.detailMeta = this.getElement("txt_detail_meta");
        this.detailDesc = this.getElement("txt_detail_desc");
        this.detailMaterials = this.getElement("txt_detail_materials");
        this.detailCost = this.getElement("txt_detail_cost");
        this.detailUnlock = this.getElement("txt_detail_unlock");
        this.feedback = this.getElement("txt_feedback");
        this.craftButton = this.getElement("btn_craft");
        this.craftText = this.getElement("txt_craft");
        this.recipeList = this.elems.getList<TalismanRecipeItemCtrl>("list_recipes");
        this.recipeList.itemCtrl = TalismanRecipeItemCtrl;
        this.recipeList.isVirtual = true;
        this.recipeList.autoSelectOnChange = false;
        const scroller = new Laya.Scroller();
        scroller.direction = Laya.ScrollDirection.Vertical;
        scroller.barDisplay = Laya.ScrollBarDisplay.Hidden;
        scroller.touchEffect = Laya.ScrollTouchEffect.On;
        scroller.bouncebackEffect = Laya.ScrollBounceBackEffect.Off;
        scroller.mouseWheelDisabled = false;
        scroller.step = 52;
        this.recipeList.rootNode.scroller = scroller;
        this.recipeList.rootNode.itemTemplate = Laya.loader.getRes("ui/prefab/module/inventory/TalismanRecipeItem.lh") as Laya.Prefab;
        this.recipeList.setClickListener(this, this.onClickRecipe);
        this.addClickListener(this.getElement("btn_back"), this.close);
        this.addClickListener(this.craftButton, this.onClickCraft);
    }

    onOpen(): void {
        this.feedback.text = "";
        this.selectedId = 0;
        this.refresh();
    }

    /** 从其他界面返回时刷新愿力、材料与解锁进度。 */
    protected onDisplayChange(active: boolean): void {
        if (active) this.refresh();
    }

    private refresh(): void {
        const trial = realmTrial();
        if ("error" in trial) {
            this.config = null;
            this.state = null;
            this.recipeList.array = [];
            this.wishText.text = "";
            this.showEmptyDetail(trial.error);
            return;
        }
        const config = trial.config as ExpeditionConfig, state = trial.state as ExpeditionState;
        this.config = config;
        this.state = state;
        if (!config.recipes.some(row => row.id === this.selectedId)) this.selectedId = config.recipes[0]?.id ?? 0;
        const storeSlots = InventoryRules.talismanStoreSlots(state);
        const free = storeSlots.filter(id => id == null).length;
        const insights = InventoryRules.progress(state).insights;
        this.wishText.text = `愿力 ${state.wish} · 参悟 ${insights} 次 · 符箓区域空位 ${free}/${storeSlots.length}`;
        this.recipeList.array = config.recipes.map(recipe => this.rowData(config, state, recipe, free));
        this.renderDetail(config, state, free);
    }

    private rowData(config: ExpeditionConfig, state: ExpeditionState, recipe: TalismanRecipe,
        freeSlots: number): ITalismanRecipeItemData {
        const template = this.template(config, recipe.itemId);
        const unlocked = InventoryRules.talismanUnlocked(config, state, recipe.id);
        const ready = unlocked && this.canCraft(state, recipe, freeSlots);
        return {
            name: template?.name ?? "未知符箓",
            icon: template?.icon ?? "",
            quality: template?.quality ?? 1,
            state: !unlocked ? "未解锁" : ready ? "可制符" : "材料不足",
            stateColor: !unlocked ? "#8f887c" : ready ? "#a1d7ba" : "#f1b586",
            selected: recipe.id === this.selectedId,
        };
    }

    /** 与 craftTalisman 规则同一口径：符箓区域空位、愿力与四类储物空间材料数量。 */
    private canCraft(state: ExpeditionState, recipe: TalismanRecipe, freeSlots: number): boolean {
        return freeSlots >= recipe.makeCount && state.wish >= recipe.wishCost &&
            recipe.materials.every(row => InventoryRules.craftMaterialCount(state, row.itemId) >= row.count);
    }

    private renderDetail(config: ExpeditionConfig, state: ExpeditionState, freeSlots: number): void {
        const recipe = config.recipes.find(row => row.id === this.selectedId);
        if (!recipe) {
            this.showEmptyDetail("没有可用的制符配方");
            return;
        }
        const template = this.template(config, recipe.itemId);
        const def = template ? this.talismanDef(template) : null;
        const quality = template?.quality ?? 1;
        this.detailName.text = template?.name ?? "未知符箓";
        this.detailName.color = qualityColor(quality);
        this.detailName.bold = true;
        const meta = [`品质 ${QUALITY_NAMES[quality - 1] ?? "普通"}`];
        if (def) meta.push(`${def.element}行`, def.role);
        meta.push(`每次产出 ${recipe.makeCount} 张`);
        this.detailMeta.text = meta.join(" · ");
        this.detailDesc.text = def ? describeTalisman(def) : "暂无符箓效果说明。";
        const lines = recipe.materials.map(row => {
            const material = this.template(config, row.itemId);
            const have = InventoryRules.craftMaterialCount(state, row.itemId);
            return `${material?.name ?? "未知材料"}：需要 ${row.count}，拥有 ${have}${have < row.count ? "（不足）" : ""}`;
        });
        this.detailMaterials.text = `所需材料\n${lines.join("\n")}`;
        const poor = state.wish < recipe.wishCost;
        this.detailCost.text = `愿力手工费：${recipe.wishCost}（持有 ${state.wish}）${poor ? "，愿力不足" : ""}`;
        this.detailCost.color = poor ? "#efa797" : "#dfc58d";
        const unlocked = InventoryRules.talismanUnlocked(config, state, recipe.id);
        this.detailUnlock.text = `配方状态：${InventoryRules.unlockStatusText(config, state, recipe.id)}`;
        this.detailUnlock.color = unlocked ? "#a1d7ba" : "#f1b586";
        const ready = unlocked && this.canCraft(state, recipe, freeSlots);
        this.craftEnabled = ready;
        this.craftButton.mouseEnabled = ready;
        this.craftButton.alpha = ready ? 1 : 0.45;
        this.craftText.text = unlocked ? "制符" : "尚未解锁";
    }

    private showEmptyDetail(message: string): void {
        this.detailName.text = "制符";
        this.detailMeta.text = "";
        this.detailDesc.text = message;
        this.detailMaterials.text = "";
        this.detailCost.text = "";
        this.detailUnlock.text = "";
        this.craftEnabled = false;
        this.craftButton.mouseEnabled = false;
        this.craftButton.alpha = 0.45;
        this.craftText.text = "制符";
    }

    private template(config: ExpeditionConfig, templateId: number): InventoryTemplate | undefined {
        return config.templates.find(row => row.id === templateId);
    }

    private talismanDef(template: InventoryTemplate): TalismanDef | null {
        try {
            const code = InventoryRules.talismanCode(template);
            return TALISMANS.find(row => row.id === code) ?? null;
        } catch { return null; }
    }

    private onClickRecipe(index: number): void {
        if (!this.config) return;
        const recipe = this.config.recipes[index];
        if (!recipe || recipe.id === this.selectedId) return;
        this.selectedId = recipe.id;
        this.feedback.text = "";
        this.refresh();
    }

    private onClickCraft(): void {
        if (!this.craftEnabled || !this.config || !this.state) return;
        const recipe = this.config.recipes.find(row => row.id === this.selectedId);
        const name = recipe ? this.template(this.config, recipe.itemId)?.name ?? "符箓" : "符箓";
        try {
            GameplayManager.getMapTrial().inventoryCommand({ type: "craftTalisman", recipeId: this.selectedId });
            this.refresh();
            this.feedback.text = `已制得 ${name} ×${recipe?.makeCount ?? 1}`;
            showMessageTip(this.feedback.text);
        } catch (error) {
            this.feedback.text = (error as Error).message;
            showMessageTip(this.feedback.text);
        }
    }

    protected onClose(): void {}
}
