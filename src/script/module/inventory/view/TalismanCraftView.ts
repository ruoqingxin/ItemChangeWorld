import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { List } from "../../../games/uilib/List";
import { UITheme, qualityColor } from "../../common/ui/UIStyleTokens";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { realmTrial } from "../../expedition/utils/RealmFlow";
import type { ExpeditionConfig, ExpeditionState } from "../../expedition/types/ExpeditionRunTypes";
import type { InventoryTemplate, TalismanRecipe } from "../types/InventoryTypes";
import { InventoryRules } from "../utils/InventoryRules";
import { WarehouseSkinUtils } from "../utils/WarehouseSkinUtils";
import { TalismanRecipeItemCtrl, type ITalismanRecipeItemData } from "../ctrl/TalismanRecipeItemCtrl";
import { TALISMANS } from "../../skillBattle/realm/RealmCatalog";
import type { TalismanDef } from "../../skillBattle/realm/RealmTypes";
import { describeTalisman } from "../../skillBattle/realm/TalismanText";
import { QUALITY_NAMES } from "../../skillBattle/utils/CombatConfig";

/** 配方列表筛选：全部 / 当前可制符 / 已解锁 / 未解锁。 */
type RecipeFilter = "all" | "craftable" | "unlocked" | "locked";
const FILTER_BUTTONS: Record<RecipeFilter, string> = {
    all: "btn_filter_all", craftable: "btn_filter_craftable",
    unlocked: "btn_filter_unlocked", locked: "btn_filter_locked",
};
const FILTER_TEXTS: Record<RecipeFilter, string> = {
    all: "txt_filter_all", craftable: "txt_filter_craftable",
    unlocked: "txt_filter_unlocked", locked: "txt_filter_locked",
};
/** 与 InventoryRules.craftBlockReason 一一对应的阻断文案。 */
const BLOCK_TEXT: Record<"locked" | "space" | "material" | "wish", string> = {
    locked: "未解锁", space: "符箓区域已满", material: "材料不足", wish: "愿力不足",
};
const COLOR_READY = "#8fa591", COLOR_BLOCKED = "#ecc08a", COLOR_LOCKED = UITheme.muted500, COLOR_HINT = UITheme.muted500;
const GRAPHITE_SKIN = "ui/atlas/module/warehouse/graphite/";

/** 制符界面：左侧筛选与配方列表（含解锁/可制状态），右侧成品说明、所需材料、愿力与制符按钮。 */
export class TalismanCraftView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/inventory/TalismanCraftView.lh"; }
    private wishText: Laya.GTextField;
    private recipePreview: Laya.GImage;
    private detailName: Laya.GTextField;
    private detailMeta: Laya.GTextField;
    private detailDesc: Laya.GTextField;
    private detailMaterials: Laya.GTextField;
    private detailCost: Laya.GTextField;
    private detailUnlock: Laya.GTextField;
    private feedback: Laya.GTextField;
    private craftButton: Laya.GWidget;
    private craftSkin: Laya.GImage;
    private craftText: Laya.GTextField;
    private recipeList: List<TalismanRecipeItemCtrl>;
    private readonly filterButtons: Partial<Record<RecipeFilter, Laya.GWidget>> = {};
    private readonly filterSkins: Partial<Record<RecipeFilter, Laya.GImage>> = {};
    private readonly filterTexts: Partial<Record<RecipeFilter, Laya.GTextField>> = {};
    private config: ExpeditionConfig | null = null;
    private state: ExpeditionState | null = null;
    private selectedId = 0;
    private filter: RecipeFilter = "all";
    /** 当前筛选后列表中的配方，点击行下标按此表取配方。 */
    private rows: TalismanRecipe[] = [];
    private craftEnabled = false;
    /** 最近一次制符操作的结果提示；为空时底部改为显示引导提示。 */
    private notice = "";
    private noticeError = false;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.wishText = this.getElement("txt_wish");
        this.recipePreview = this.getElement("img_recipe_preview");
        this.detailName = this.getElement("txt_detail_name");
        this.detailMeta = this.getElement("txt_detail_meta");
        this.detailDesc = this.getElement("txt_detail_desc");
        this.detailMaterials = this.getElement("txt_detail_materials");
        this.detailCost = this.getElement("txt_detail_cost");
        this.detailUnlock = this.getElement("txt_detail_unlock");
        this.feedback = this.getElement("txt_feedback");
        this.craftButton = this.getElement("btn_craft");
        this.craftSkin = this.getElement("btn_craft_skin");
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
        for (const filter of Object.keys(FILTER_BUTTONS) as RecipeFilter[]) {
            const button = this.getElement<Laya.GWidget>(FILTER_BUTTONS[filter]);
            this.filterButtons[filter] = button;
            this.filterSkins[filter] = this.getElement<Laya.GImage>(`${FILTER_BUTTONS[filter]}_skin`);
            this.filterTexts[filter] = this.getElement<Laya.GTextField>(FILTER_TEXTS[filter]);
            this.addClickListener(button, () => this.onClickFilter(filter));
        }
        this.addClickListener(this.getElement("btn_back"), this.close);
        this.addClickListener(this.craftButton, this.onClickCraft);
    }

    onOpen(): void {
        this.notice = "";
        this.noticeError = false;
        this.filter = "all";
        this.refresh();
        this.revealSelection();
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
            this.rows = [];
            this.recipeList.array = [];
            this.wishText.text = "";
            this.notice = trial.error;
            this.noticeError = true;
            this.showEmptyDetail(trial.error);
            this.renderTabs(0, 0, 0);
            this.updateFeedback();
            return;
        }
        const config = trial.config as ExpeditionConfig, state = trial.state as ExpeditionState;
        this.config = config;
        this.state = state;
        if (!config.recipes.some(row => row.id === this.selectedId)) this.selectedId = this.defaultRecipeId(config, state);
        const storeSlots = InventoryRules.talismanStoreSlots(state);
        const free = storeSlots.filter(id => id == null).length;
        const insights = InventoryRules.progress(state).insights;
        // 先按解锁与可制情况分桶，再用同一份判定结果驱动筛选列表、页签计数与底部提示。
        const all = config.recipes;
        const unlocked = all.filter(row => InventoryRules.craftBlockReason(config, state, row.id) !== "locked");
        const craftable = all.filter(row => InventoryRules.craftBlockReason(config, state, row.id) === null);
        this.rows = this.filterRows(all, unlocked, craftable);
        // 切换筛选后若当前选中行已不在可见列表里，改为选中筛选结果首行，避免右侧详情与页签不符。
        if (this.rows.length && !this.rows.some(row => row.id === this.selectedId)) this.selectedId = this.rows[0].id;
        this.wishText.text = `愿力 ${state.wish} · 参悟 ${insights} 次 · 可制 ${craftable.length} 项 · 符箓区域空位 ${free}/${storeSlots.length}`;
        this.recipeList.array = this.rows.map(recipe => this.rowData(config, state, recipe));
        this.renderDetail(config, state);
        this.renderTabs(all.length, craftable.length, unlocked.length);
        this.updateFeedback();
    }

    /** 按当前页签筛出要显示的配方；顺序始终沿用配置表原顺序。 */
    private filterRows(all: TalismanRecipe[], unlocked: TalismanRecipe[], craftable: TalismanRecipe[]): TalismanRecipe[] {
        if (this.filter === "craftable") return craftable;
        if (this.filter === "unlocked") return unlocked;
        if (this.filter === "locked") return all.filter(row => InventoryRules.craftBlockReason(this.config!, this.state!, row.id) === "locked");
        return all;
    }

    /** 首次打开时的默认选中：优先当前可制符的配方，其次任一已解锁，最后取第一条。 */
    private defaultRecipeId(config: ExpeditionConfig, state: ExpeditionState): number {
        const firstCraftable = config.recipes.find(row => InventoryRules.craftBlockReason(config, state, row.id) === null);
        if (firstCraftable) return firstCraftable.id;
        const firstUnlocked = config.recipes.find(row => InventoryRules.craftBlockReason(config, state, row.id) !== "locked");
        return (firstUnlocked ?? config.recipes[0])?.id ?? 0;
    }

    private rowData(config: ExpeditionConfig, state: ExpeditionState, recipe: TalismanRecipe): ITalismanRecipeItemData {
        const template = this.template(config, recipe.itemId);
        const block = InventoryRules.craftBlockReason(config, state, recipe.id);
        return {
            name: template?.name ?? "未知符箓",
            icon: template?.icon ?? "",
            quality: template?.quality ?? 1,
            state: block ? BLOCK_TEXT[block] : "可制符",
            stateColor: !block ? COLOR_READY : block === "locked" ? COLOR_LOCKED : COLOR_BLOCKED,
            selected: recipe.id === this.selectedId,
        };
    }

    private renderTabs(total: number, craftable: number, unlocked: number): void {
        const labels: Record<RecipeFilter, string> = {
            all: `全部 ${total}`, craftable: `可制符 ${craftable}`,
            unlocked: `已解锁 ${unlocked}`, locked: `未解锁 ${total - unlocked}`,
        };
        for (const filter of Object.keys(FILTER_BUTTONS) as RecipeFilter[]) {
            const active = filter === this.filter;
            const button = this.filterButtons[filter], text = this.filterTexts[filter];
            const skin = this.filterSkins[filter];
            if (text) { text.text = labels[filter]; text.color = active ? "#f4ecdf" : UITheme.muted500; text.bold = active; }
            if (skin) skin.src = `${GRAPHITE_SKIN}page-${active ? "selected" : "normal"}.png`;
            if (button) button.alpha = 1;
        }
    }

    /** 底部提示：显示制符成功/失败结果；没有结果时在无可制配方的情况下给出下一步引导。 */
    private updateFeedback(): void {
        if (this.notice) {
            this.feedback.text = this.notice;
            this.feedback.color = this.noticeError ? "#d0907f" : COLOR_READY;
            return;
        }
        const config = this.config, state = this.state;
        const ready = !!config && !!state && config.recipes.some(row => InventoryRules.craftBlockReason(config, state, row.id) === null);
        this.feedback.text = ready ? "" : "暂无可制符箓：探索秘境搜寻材料，出售多余物品换取愿力。";
        this.feedback.color = COLOR_HINT;
    }

    private renderDetail(config: ExpeditionConfig, state: ExpeditionState): void {
        const recipe = this.rows.find(row => row.id === this.selectedId);
        if (!recipe) {
            this.showEmptyDetail("此筛选下暂无配方，切换到「全部」查看其他符箓。");
            return;
        }
        const template = this.template(config, recipe.itemId);
        const def = template ? this.talismanDef(template) : null;
        const quality = template?.quality ?? 1;
        this.recipePreview.visible = !!template?.icon;
        this.recipePreview.src = template?.icon ?? "";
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
        const block = InventoryRules.craftBlockReason(config, state, recipe.id);
        const poor = state.wish < recipe.wishCost;
        this.detailCost.text = `愿力手工费：${recipe.wishCost}（持有 ${state.wish}）${poor ? "，愿力不足" : ""}`;
        this.detailCost.color = poor ? "#d0907f" : "#ecc08a";
        const unlocked = block !== "locked";
        this.detailUnlock.text = `配方状态：${InventoryRules.unlockStatusText(config, state, recipe.id)}`;
        this.detailUnlock.color = unlocked ? COLOR_READY : COLOR_BLOCKED;
        this.setCraftEnabled(block === null);
        this.craftText.text = block ? BLOCK_TEXT[block] : "制符";
    }

    /** 可制符时用余烬亮面主按钮；不可制时换 disabled 底与哑字，仍保留原因可读。 */
    private setCraftEnabled(ready: boolean): void {
        this.craftEnabled = ready;
        this.craftButton.mouseEnabled = ready;
        this.craftButton.alpha = 1;
        this.craftSkin.src = `${GRAPHITE_SKIN}${ready ? "page-selected" : "button-disabled"}.png`;
        this.craftText.color = ready ? "#f4ecdf" : UITheme.muted500;
    }

    private showEmptyDetail(message: string): void {
        this.recipePreview.visible = false;
        this.recipePreview.src = "";
        this.detailName.color = UITheme.paper100;
        this.detailName.text = "制符";
        this.detailMeta.text = "";
        this.detailDesc.text = message;
        this.detailMaterials.text = "";
        this.detailCost.text = "";
        this.detailUnlock.text = "";
        this.setCraftEnabled(false);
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
        const recipe = this.rows[index];
        if (!recipe || recipe.id === this.selectedId) return;
        this.selectedId = recipe.id;
        this.notice = "";
        this.refresh();
    }

    private onClickFilter(filter: RecipeFilter): void {
        if (!this.config || this.filter === filter) return;
        this.filter = filter;
        this.notice = "";
        this.refresh();
        this.revealSelection();
    }

    /** 切换筛选后定位到当前配方，避免右侧详情对应的行被滚出视野。 */
    private revealSelection(): void {
        const index = this.rows.findIndex(row => row.id === this.selectedId);
        if (index < 0) this.recipeList.scrollTop();
        else this.recipeList.scrollTo(index, false);
    }

    private onClickCraft(): void {
        if (!this.craftEnabled || !this.config || !this.state) return;
        const recipe = this.config.recipes.find(row => row.id === this.selectedId);
        const name = recipe ? this.template(this.config, recipe.itemId)?.name ?? "符箓" : "符箓";
        try {
            GameplayManager.getMapTrial().inventoryCommand({ type: "craftTalisman", recipeId: this.selectedId });
            this.notice = `已制得 ${name} ×${recipe?.makeCount ?? 1}，存入符箓区域；可在整备的符箓匣中装配`;
            this.noticeError = false;
            this.refresh();
            this.revealSelection();
            showMessageTip(`已制得 ${name} ×${recipe?.makeCount ?? 1}`);
        } catch (error) {
            this.notice = (error as Error).message;
            this.noticeError = true;
            this.refresh();
            showMessageTip(this.notice);
        }
    }

    protected onClose(): void {}
}
