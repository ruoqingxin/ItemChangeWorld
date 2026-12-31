import type { UIBaseView } from "../../../games/ui/UIBaseView";
import type { List } from "../../../games/uilib/List";
import type { BuildToken } from "../../build/types/BuildTypes";
import type { ExpeditionRunManager } from "../../expedition/manager/ExpeditionRunManager";
import type { ExpeditionCommand } from "../../expedition/types/ExpeditionRunTypes";
import type { MarketGoods } from "../../market/types/MarketTypes";
import type { InventoryCommand, InventoryConfig, InventoryItem, InventoryLocation, InventorySpace, InventoryState } from "../types/InventoryTypes";
import { InventoryRules as Rules } from "../utils/InventoryRules";
import { InventoryDragController } from "../ctrl/InventoryDragController";
import { InventoryGridItemCtrl } from "../ctrl/InventoryGridItemCtrl";
import { InventoryItemCtrl } from "../ctrl/InventoryItemCtrl";
import { ItemDetailView } from "../view/ItemDetailView";
import { MarketCatalogService } from "../../market/service/MarketCatalogService";
import { MarketRules } from "../../market/utils/MarketRules";
import { openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { UITheme, UIColors, UIGrid } from "../../common/ui/UIStyleTokens";

export type TalismanAreaContext = "inventory" | "market";
type TradeCommand = Extract<ExpeditionCommand, { type: "buyMarketGoods" | "sellMarketItem" }>;
type DropTarget = InventoryLocation & { page?: number; talismanSlot?: number; talismanStoreSlot?: number };

interface HeldTalisman {
    uid: string; node: Laya.GWidget; point: Laya.Point; grabX: number; grabY: number;
    item: InventoryItem; external: boolean; offer: MarketGoods | null; storeSlot?: number;
    previous: string; token: BuildToken; target: DropTarget | null;
    command: InventoryCommand | TradeCommand | null; trade: boolean;
    valid: boolean; error: string; hint: string;
}

/** 符箓区域弹窗：左侧五格装配符槽与 12×6 格符箓储物区（每张占 2×2 格、不可叠加，共 18 张），右侧随来源显示仓库/来源仓库符箓页或坊市符箓货架。 */
export class TalismanAreaController {
    readonly nodes: Record<string, Laya.GWidget> = {};
    readonly buttons: Record<string, Laya.GWidget> = {};
    readonly root: Laya.GWidget;
    opened = false;
    context: TalismanAreaContext = "inventory";
    inventoryPage = 0;
    marketPage = 0;
    marketPageCount = 1;
    availablePages = 1;
    visibleItems: InventoryItem[] = [];
    private config: InventoryConfig;
    private state: InventoryState | null = null;
    private seed = 17;
    /** 最近一次 refresh 时存档的 revision，用于发现其它界面提交的改动。 */
    private renderedRevision = Number.NaN;
    private goods: MarketGoods[] = [];
    private selected = "";
    private selectedGoods = 0;
    private notice = "";
    private held: HeldTalisman | null = null;
    private readonly drag: InventoryDragController;
    private readonly itemCtrls = new Map<string, InventoryItemCtrl>();
    private readonly marketItems = new Map<number, InventoryItemCtrl>();
    private floating: InventoryItemCtrl | null = null;
    private detailView: ItemDetailView | null = null;
    private readonly talismanBoxes: Array<{ index: number; root: Laya.GWidget; view: Laya.GWidget; text: Laya.GTextField; ctrl: InventoryItemCtrl }> = [];
    private readonly storeSlots: Array<{ index: number; root: Laya.GWidget; ctrl: InventoryItemCtrl }> = [];
    private readonly captions = new Map<Laya.GWidget, Laya.GTextField>();
    private readonly skins = new Map<Laya.GWidget, Laya.GImage>();
    private readonly pageLocks = new Map<Laya.GWidget, Laya.GImage>();

    constructor(view: UIBaseView, private readonly inventorySession: ExpeditionRunManager,
        private readonly lists: { source: List<InventoryGridItemCtrl> }) {
        this.root = view.getElement("box_inventory_popup");
        for (const n of view.uiElement.elementMapper.elements) if (n) this.nodes[n.name] = n as Laya.GWidget;
        this.lists.source.setClickListener(this, this.onClickGridCell);
        this.drag = new InventoryDragController(this.root, {
            begin: (key, point) => this.beginDrag(key, point), move: point => this.moveDrag(point),
            release: () => this.releaseDrag(), cancel: () => this.cancelDrag(), rotate: () => {},
        });
        for (const name of ["btn_sort", "btn_market_prev", "btn_market_next",
            ...Array.from({ length: 7 }, (_, i) => "expLootPage" + (i + 1))]) {
            const node = this.nodes[name];
            if (!node) continue;
            this.buttons[name] = node;
            node.on(Laya.Event.CLICK, this, () => this.onClick(name));
            if (name.startsWith("expLootPage")) {
                const page = name.replace("expLootPage", "");
                const caption = view.getElement<Laya.GTextField>(`expLootPage${page}Text`, false);
                const skin = view.getElement<Laya.GImage>(`expLootPage${page}Skin`, false);
                const lock = view.getElement<Laya.GImage>(`img_page_lock_${page}`, false);
                if (caption) this.captions.set(node, caption);
                if (skin) this.skins.set(node, skin);
                if (lock) this.pageLocks.set(node, lock);
            }
        }
        this.config = inventorySession.config;
        this.bindTalismanBoxes();
        this.bindStoreSlots();
        this.root.on(Laya.Event.RESIZE, this, this.onResize);
        view.view.on(Laya.Event.RESIZE, this, this.onResize);
    }

    open(context: TalismanAreaContext): void {
        this.context = context;
        this.notice = "";
        this.selected = "";
        this.selectedGoods = 0;
        this.inventoryPage = 0;
        this.marketPage = 0;
        if (context === "market") this.goods = MarketCatalogService.read();
        this.opened = true;
        this.refresh();
        Laya.timer.loop(50, this, this.tick);
    }
    resizeTo(_view: Laya.GWidget): void { this.onResize(); }
    suspend(): void {
        this.closeDetail();
        this.drag.cancel();
        this.opened = false;
        this.held = null;
        if (this.floating) this.floating.rootNode.visible = false;
        this.nodes.box_drag_feedback?.graphics.clear();
        Laya.timer.clearAll(this);
        try { this.inventorySession.pauseSearch(); } catch { /* 写失败由既有存档入口继续提示。 */ }
    }
    private onResize(): void {
        this.drag.cancel();
        if (this.opened) Laya.timer.callLater(this, this.refresh);
    }
    private tick(): void {
        if (!this.opened || this.held) return;
        try {
            if (this.inventorySession.expire()) { openSkillBattleScreen("settlement"); return; }
            if (this.inventorySession.searching) this.inventorySession.advanceSearch();
            if (this.renderedRevision !== this.inventorySession.token.revision || this.inventorySession.searching) this.refresh();
        } catch (e) { this.publishNotice((e as Error).message); }
    }
    private label(name: string, value: string): void {
        const n = this.nodes[name] as Laya.GTextField;
        if (!n) return;
        n.text = value; n.visible = true;
    }
    private enabled(node: Laya.GWidget, value: boolean): void {
        node.mouseEnabled = value; node.alpha = value ? 1 : 0.35;
    }
    private findDescendant(root: Laya.Node, name: string): Laya.GWidget | null {
        if ((root as Laya.GWidget).name === name) return root as Laya.GWidget;
        for (let i = 0; i < root.numChildren; i++) {
            const found = this.findDescendant(root.getChildAt(i), name);
            if (found) return found;
        }
        return null;
    }
    private createItem(): InventoryItemCtrl {
        const prefab = Laya.loader.getRes("ui/prefab/common/inventory/InventoryItem.lh") as Laya.Prefab;
        const ctrl = new InventoryItemCtrl();
        ctrl.setComponents(prefab.create() as Laya.GWidget, 0);
        return ctrl;
    }
    private bindTalismanBoxes(): void {
        const area = this.nodes.battleItemsArea;
        if (!area) return;
        for (let index = 0; index < 5; index++) {
            const root = this.nodes["box_talisman" + (index + 1)] || this.findDescendant(area, "box_talisman" + (index + 1));
            const viewNode = root && this.findDescendant(root, "invTalisman");
            const text = viewNode && this.findDescendant(viewNode, "invTalismanText") as Laya.GTextField | null;
            if (!root || !viewNode || !text) continue;
            const name = `invTalismanSlot${index}`;
            const rename = (from: string, to: string) => {
                const child = this.findDescendant(viewNode, from);
                if (child) child.name = to;
            };
            rename("invTalismanBg", `${name}Bg`);
            rename("invTalismanIcon", `${name}Icon`);
            rename("invTalismanSelection", `${name}Selection`);
            viewNode.name = name;
            const ctrl = new InventoryItemCtrl();
            ctrl.setComponents(viewNode, 0);
            ctrl.clear();
            const hint = this.findDescendant(root, "img_talisman_hint");
            if (hint) hint.mouseEnabled = false;
            text.mouseEnabled = false;
            text.align = "right"; text.valign = "bottom"; text.fontSize = 13; text.color = UIColors.gold;
            text.pos(viewNode.width - 28, viewNode.height - 20);
            text.size(22, 16);
            this.nodes[name] = viewNode;
            this.talismanBoxes.push({ index, root, view: viewNode, text, ctrl });
            this.bindSlotNode(viewNode, () => {
                const item = this.talismanItem(index);
                return item ? { item, extra: `符箓匣已装配 ${this.talismanCount(item.templateId)} 张` } : null;
            });
        }
    }
    private bindStoreSlots(): void {
        for (let i = 0; i < Rules.TALISMAN_STORE_SLOTS; i++) {
            const root = this.nodes[`storeSlot${i + 1}`];
            if (!root) continue;
            const ctrl = new InventoryItemCtrl();
            ctrl.setComponents(root, 0);
            ctrl.clear();
            // 空格由静态普通格 storeCellN（与背包同一 cell.png）显示；放入后由 110×110 品质框与 2×2 符图覆盖。
            this.storeSlots.push({ index: i, root, ctrl });
            this.bindSlotNode(root, () => {
                const item = this.storeItem(i);
                return item ? { item, extra: `存放在符箓区域 · 第 ${i + 1} 格` } : null;
            });
        }
    }
    private bindSlotNode(node: Laya.GWidget, resolve: () => { item: InventoryItem; extra: string } | null): void {
        node.on(Laya.Event.MOUSE_DOWN, this, (event: Laya.Event) => this.drag.arm(node.name, event));
        node.on(Laya.Event.CLICK, this, () => {
            if (this.held || this.drag.suppressClick()) return;
            const found = resolve();
            if (!found) { this.closeDetail(); return; }
            this.openItemDetail(found.item, node, found.extra);
        });
    }
    private bindSourceNode(node: Laya.GWidget): void {
        node.on(Laya.Event.MOUSE_DOWN, this, (event: Laya.Event) => this.drag.arm(node.name, event));
        node.on(Laya.Event.CLICK, this, () => {
            if (this.held || this.drag.suppressClick()) return;
            const matched = /^taSourceItem(\d+)$/.exec(node.name);
            const item = matched ? this.visibleItems[Number(matched[1])] : undefined;
            if (!item) { this.closeDetail(); return; }
            this.openItemDetail(item, node, "仓库符箓");
        });
    }
    private openItemDetail(item: InventoryItem, anchor: Laya.GWidget, extra: string): void {
        if (!this.config || !this.state) return;
        this.closeDetail();
        this.selected = item.uid;
        this.refresh();
        this.detailView = UIManager.ins().openForm(ItemDetailView, {
            template: Rules.template(this.config, item), durability: item.durability, equipment: item.equipment,
            rotated: false, anchor, extra,
            closed: () => { this.detailView = null; this.selected = ""; if (this.opened) this.refresh(); },
        });
    }
    private closeDetail(): void {
        this.detailView?.close();
        this.detailView = null;
        this.selected = "";
        this.selectedGoods = 0;
    }
    onClickGridCell(): void {
        if (!this.held && !this.drag.suppressClick()) { this.closeDetail(); this.refresh(); }
    }
    private setupGrid(cols: number, count: number): void {
        const list = this.lists.source;
        const node = list.rootNode;
        node.layout.type = Laya.LayoutType.FlowX; node.layout.columns = cols;
        node.layout.columnGap = UIGrid.gap; node.layout.rowGap = UIGrid.gap;
        node.size(cols * UIGrid.cell - UIGrid.gap, Math.max(0, Math.ceil(count / cols) * UIGrid.cell - UIGrid.gap));
        const prefix = "invSourceCell";
        for (const key of Object.keys(this.nodes)) if (key.startsWith(prefix)) delete this.nodes[key];
        const changed = list.arrayLen !== count;
        if (changed) list.array = Array.from({ length: count }, (_, i) => ({
            name: prefix + i, skin: "ui/atlas/module/warehouse/graphite/cell.png",
        }));
        node.layout.refresh(true);
        for (let i = 0; i < node.numChildren; i++) {
            const cell = list.getChildNode(i);
            if (!cell.name.startsWith(prefix)) continue;
            this.nodes[cell.name] = cell;
        }
    }
    refresh(): void {
        const save = this.inventorySession.archive;
        this.state = save?.state || null;
        this.config = save?.config || this.config;
        this.seed = save?.seed ?? 17;
        if (!this.state) { this.renderedRevision = this.inventorySession.token.revision; return; }
        this.setupGrid(Rules.WAREHOUSE_COLUMNS, Rules.WAREHOUSE_COLUMNS * Rules.WAREHOUSE_ROWS);
        for (const ctrl of this.itemCtrls.values()) ctrl.rootNode.visible = false;
        for (const ctrl of this.marketItems.values()) ctrl.rootNode.visible = false;
        this.visibleItems = [];
        const market = this.context === "market";
        const sourceTitle = this.nodes.invSourceTitle as Laya.GTextField | undefined;
        if (sourceTitle) sourceTitle.text = market ? "坊市" : this.state.phase === "active" ? "来源仓库" : "仓库";
        const stored = Rules.talismanStoreSlots(this.state).filter(id => id != null).length;
        this.label("txt_page_context", `已存符箓 ${stored} / ${Rules.TALISMAN_STORE_SLOTS} 张`);
        this.label("txt_wish_amount", String(this.state.wish));
        const equipped = (this.state.talismanSlots ?? []).filter(id => id != null).length;
        this.label("txt_talisman_readout", `装配 ${equipped} / 5 · 战中不可补符`);
        this.nodes.sourcePagesArea.visible = !market;
        this.nodes.btn_sort.visible = !market;
        this.nodes.marketPagesArea.visible = market;
        this.nodes.txt_market_empty.visible = false;
        this.lists.source.rootNode.visible = !market;
        this.renderEquipSlots();
        this.renderStoreSlots();
        if (market) this.renderMarketShelf();
        else this.renderWarehouseSource();
        this.updateNotice();
        if (this.held) this.renderHeld();
        this.renderedRevision = this.inventorySession.token.revision;
    }
    private renderEquipSlots(): void {
        if (!this.state) return;
        const loadout = Rules.talismanLoadout(this.config, this.state);
        for (const slot of this.talismanBoxes) {
            const row = loadout[slot.index];
            const item = row ? this.talismanItem(slot.index) : undefined;
            if (!row) {
                slot.ctrl.clear();
                slot.text.visible = false;
                slot.view.mouseEnabled = false;
                slot.view.alpha = 1;
                continue;
            }
            const template = this.config.templates.find(entry => entry.id === row.templateId)!;
            slot.ctrl.update({ template, width: slot.root.width, height: slot.root.height, rotated: false,
                selected: !!item && this.selected === item.uid }, 0);
            slot.view.setChildIndex(slot.text, slot.view.numChildren - 1);
            slot.text.visible = true;
            slot.text.text = String(row.count);
            slot.view.mouseEnabled = row.count > 0;
            slot.view.alpha = row.count > 0 ? 1 : 0.45;
        }
    }
    private renderStoreSlots(): void {
        if (!this.state) return;
        const bound = this.state.talismanStore ?? [];
        for (const slot of this.storeSlots) {
            const templateId = bound[slot.index];
            const template = templateId == null ? undefined : this.config.templates.find(entry => entry.id === templateId);
            const item = templateId == null ? undefined : this.storeItem(slot.index);
            if (!template || !item) {
                slot.ctrl.clear();
                slot.root.mouseEnabled = false;
                continue;
            }
            // 每张符箓占 2×2 格（110×110），不显示叠放张数。
            slot.ctrl.update({ template, width: 110, height: 110, rotated: false, selected: this.selected === item.uid }, 0);
            slot.root.mouseEnabled = true;
        }
    }
    private renderWarehouseSource(): void {
        const state = this.state!;
        const active = state.phase === "active";
        const opened = !active || state.interactionSource === state.node;
        let slots: Array<{ uid: string; page: number; x: number; y: number; rotated: boolean }> = [];
        if (active) {
            if (opened && state.sourceLayouts?.some(s => s.node === state.node))
                slots = Rules.sourcePlacements(this.config, state, state.node)
                    .filter(s => this.isTalisman(s.uid, "source", true));
        } else {
            slots = Rules.warehousePlacements(this.config, state)
                .filter(s => this.isTalisman(s.uid, "warehouse"));
        }
        const pages = active ? this.config.weight.sourcePages : Math.max(1, ...slots.map(s => s.page + 1));
        this.availablePages = pages;
        this.inventoryPage = Math.min(this.inventoryPage, pages - 1);
        this.label("txt_source_tag", `共 ${pages} 批`);
        const parent = this.nodes.sourceItemsArea;
        const byUid = new Map(state.items.map(i => [i.uid, i]));
        const visible = slots.filter(s => s.page === this.inventoryPage).sort((a, b) => a.y - b.y || a.x - b.x);
        visible.forEach((slot, index) => {
            const item = byUid.get(slot.uid);
            if (!item) return;
            this.visibleItems[index] = item;
            this.renderItem(item, `taSourceItem${index}`, parent, slot.x * UIGrid.cell, slot.y * UIGrid.cell, slot.rotated);
        });
        for (let i = 1; i <= 7; i++) {
            const button = this.nodes["expLootPage" + i];
            if (!button) continue;
            const locked = i > pages;
            button.visible = true;
            const caption = this.captions.get(button);
            if (caption) {
                caption.visible = !locked; caption.text = String(i);
                caption.bold = i === this.inventoryPage + 1;
                caption.color = i === this.inventoryPage + 1 ? "#f4ecdf" : UITheme.muted500;
            }
            button.mouseEnabled = !locked && !this.held;
            button.alpha = this.held ? 0.6 : 1;
            const lock = this.pageLocks.get(button);
            if (lock) lock.visible = locked;
            const skin = this.skins.get(button);
            if (skin) {
                skin.alpha = 1;
                skin.src = `ui/atlas/module/warehouse/graphite/page-${locked ? "locked" : i === this.inventoryPage + 1 ? "selected" : "normal"}.png`;
                skin.color = "#ffffff";
            }
        }
    }
    private renderMarketShelf(): void {
        const state = this.state!;
        const shelf = MarketRules.shelf(this.config, state, this.goods, "talisman", this.seed);
        this.marketPageCount = Math.max(1, ...shelf.map(row => row.slot.page + 1));
        this.marketPage = Math.max(0, Math.min(this.marketPage, this.marketPageCount - 1));
        this.label("txt_source_tag", `在售 ${shelf.length} 件`);
        const rows = shelf.filter(row => row.slot.page === this.marketPage);
        const parent = this.nodes.sourceItemsArea;
        for (const row of rows) {
            const { offer, item, slot } = row;
            const key = `taGoods${offer.id}`;
            let ctrl = this.marketItems.get(offer.id);
            if (!ctrl) {
                ctrl = this.createItem();
                ctrl.rootNode.name = key;
                ctrl.rootNode.on(Laya.Event.MOUSE_DOWN, this, (event: Laya.Event) => this.drag.arm(key, event));
                ctrl.rootNode.on(Laya.Event.CLICK, this, () => this.onClickGoods(offer.id));
                parent.addChild(ctrl.rootNode);
                this.marketItems.set(offer.id, ctrl);
                this.nodes[key] = ctrl.rootNode;
            }
            ctrl.rootNode.visible = true;
            const template = Rules.template(this.config, item);
            const remaining = MarketRules.remaining(state, offer);
            ctrl.update({ template, width: template.width * UIGrid.cell - UIGrid.gap,
                height: template.height * UIGrid.cell - UIGrid.gap, rotated: false,
                selected: this.selectedGoods === offer.id }, 0);
            ctrl.rootNode.pos(slot.x * UIGrid.cell, slot.y * UIGrid.cell);
            ctrl.rootNode.alpha = remaining ? 1 : 0.45;
        }
        const empty = this.nodes.txt_market_empty as Laya.GTextField;
        empty.visible = shelf.length === 0;
        empty.text = "暂无在售符箓";
        const pageText = this.nodes.txt_market_page as Laya.GTextField;
        pageText.text = `${this.marketPage + 1} / ${this.marketPageCount}`;
    }
    private isTalisman(uid: string, space: InventorySpace, active = false): boolean {
        const state = this.state;
        if (!state) return false;
        const item = state.items.find(i => i.uid === uid);
        return !!item && item.location.space === space &&
            (!active || item.location.node === state.node) &&
            Rules.template(this.config, item).kind === "talisman";
    }
    private renderItem(item: InventoryItem, name: string, parent: Laya.GWidget, x: number, y: number, rotated: boolean): void {
        let ctrl = this.itemCtrls.get(item.uid);
        if (!ctrl) {
            ctrl = this.createItem();
            ctrl.rootNode.visible = false;
            this.bindSourceNode(ctrl.rootNode);
            this.itemCtrls.set(item.uid, ctrl);
        }
        const node = ctrl.rootNode;
        node.name = name;
        this.nodes[name] = node;
        if (node.parent !== parent) parent.addChild(node);
        const t = Rules.template(this.config, item), [w, h] = Rules.dimensions(t, { space: "bag", rotated });
        ctrl.update({ template: t, width: w * UIGrid.cell - UIGrid.gap, height: h * UIGrid.cell - UIGrid.gap,
            rotated, selected: this.selected === item.uid }, 0);
        node.pos(x, y);
    }
    private onClickGoods(goodsId: number): void {
        if (this.held || this.drag.suppressClick()) return;
        this.closeDetail();
        const offer = this.goods.find(row => row.id === goodsId);
        if (!this.state || !offer) return;
        const item = MarketRules.preview(this.config, this.state, offer, this.seed);
        const remaining = MarketRules.remaining(this.state, offer);
        this.selectedGoods = goodsId;
        this.refresh();
        const anchor = this.marketItems.get(goodsId)?.rootNode;
        if (!anchor) return;
        this.detailView = UIManager.ins().openForm(ItemDetailView, {
            template: Rules.template(this.config, item), durability: item.durability, equipment: item.equipment,
            rotated: false, anchor,
            extra: `售价 ${offer.price} 愿力\n剩余限购 ${remaining}/${offer.limitCount}\n当前愿力 ${this.state.wish}`,
            closed: () => { this.detailView = null; this.selectedGoods = 0; if (this.opened) this.refresh(); },
        });
    }
    private onClick(name: string): void {
        if (this.held || this.drag.suppressClick()) return;
        this.notice = "";
        try {
            this.closeDetail();
            if (name === "btn_market_prev" || name === "btn_market_next") {
                const next = this.marketPage + (name === "btn_market_next" ? 1 : -1);
                if (next >= 0 && next < this.marketPageCount) this.marketPage = next;
            } else if (name === "btn_sort") this.sortStorage();
            else if (name.startsWith("expLootPage")) {
                const page = Number(name.slice(11)) - 1;
                if (page >= 0 && page < this.availablePages) this.inventoryPage = page;
            }
        } catch (e) { this.publishNotice((e as Error).message); }
        this.refresh();
    }
    private sortStorage(): void {
        this.inventorySession.pauseSearch();
        const state = this.inventorySession.inventory;
        if (!state) return;
        const layout = Rules.sortedStorage(this.config, state, this.inventoryPage);
        const current = state.phase === "active" ? Rules.sourcePlacements(this.config, state)
            : Rules.warehousePlacements(this.config, state);
        if (Rules.same(layout, current)) { this.publishNotice("当前页已整理"); return; }
        this.inventorySession.inventoryCommand({ type: "sortStorage", page: this.inventoryPage }, this.inventorySession.token);
        this.selected = "";
    }
    /** 动作结果用浮动提示。拖拽过程中的提示仍写在界面上。 */
    private publishNotice(text: string): void {
        this.notice = text || "";
        if (this.notice) showMessageTip(this.notice);
        this.updateNotice();
    }
    private updateNotice(): void {
        this.label("txt_inventory_feedback", this.inventorySession.error || this.notice);
        const editable = !this.held && this.state?.phase !== "ended" && this.state?.flow?.phase !== "battle";
        const sourceOpened = this.state?.phase !== "active" || this.state?.interactionSource === this.state?.node;
        const sort = this.nodes.btn_sort;
        if (sort) this.enabled(sort, !!editable && this.context === "inventory" && !!sourceOpened && this.visibleItems.length > 0);
        const prev = this.nodes.btn_market_prev, next = this.nodes.btn_market_next;
        if (prev) this.enabled(prev, !!editable && this.context === "market" && this.marketPage > 0);
        if (next) this.enabled(next, !!editable && this.context === "market" && this.marketPage < this.marketPageCount - 1);
    }
    closeItemDetail(): void { this.closeDetail(); }
    get dragging(): boolean { return !!this.held || this.drag.suppressClick(); }
    position(node: Laya.GWidget): Laya.Point {
        return this.root.globalToLocal(node.localToGlobal(new Laya.Point()));
    }
    private gridGeometry() {
        const grid = this.lists.source.rootNode;
        return { ...this.position(grid), cols: Rules.WAREHOUSE_COLUMNS, rows: Rules.WAREHOUSE_ROWS, size: UIGrid.cell };
    }
    private talismanItem(index: number): InventoryItem | undefined {
        const templateId = this.state?.talismanSlots?.[index];
        if (templateId == null || !this.state) return undefined;
        return this.state.items.filter(item => item.location.space === "talisman" && item.templateId === templateId)
            .sort((a, b) => a.uid.localeCompare(b.uid))[0];
    }
    private talismanCount(templateId: number): number {
        return this.state ? this.state.items.filter(item => item.location.space === "talisman" && item.templateId === templateId).length : 0;
    }
    private storeItem(index: number): InventoryItem | undefined {
        const slots = this.state?.talismanStore, templateId = slots?.[index];
        if (templateId == null || !this.state || !slots) return undefined;
        // 不可叠加：同种符箓可占多个槽位，按槽位顺序与同种实体的 UID 排序一一对应。
        const ordinal = slots.slice(0, index).filter(id => id === templateId).length;
        const items = this.state.items
            .filter(item => item.location.space === "talismanStore" && item.templateId === templateId)
            .sort((a, b) => a.uid.localeCompare(b.uid));
        return items[ordinal] ?? items[items.length - 1];
    }
    private dragSource(key: string): { item: InventoryItem; external: boolean; offer: MarketGoods | null; storeSlot?: number } | null {
        if (!this.state) return null;
        if (this.context === "market") {
            const offer = this.goods.find(row => key === `taGoods${row.id}`);
            if (offer) return { item: MarketRules.preview(this.config, this.state, offer, this.seed), external: true, offer };
        }
        const equip = /^invTalismanSlot(\d+)$/.exec(key);
        if (equip) {
            const item = this.talismanItem(Number(equip[1]));
            return item ? { item, external: false, offer: null } : null;
        }
        const store = /^storeSlot(\d+)$/.exec(key);
        if (store) {
            const index = Number(store[1]) - 1;
            const item = this.storeItem(index);
            return item ? { item, external: false, offer: null, storeSlot: index } : null;
        }
        const source = /^taSourceItem(\d+)$/.exec(key);
        if (source) {
            const item = this.visibleItems[Number(source[1])];
            return item ? { item, external: false, offer: null } : null;
        }
        return null;
    }
    private beginDrag(key: string, point: Laya.Point): boolean {
        try { this.inventorySession.pauseSearch(); } catch (e) { this.publishNotice((e as Error).message); return false; }
        if (!this.state || this.state.phase === "ended" || this.state.flow?.phase === "battle") return false;
        const found = this.dragSource(key);
        const node = this.nodes[key];
        if (!found || !node) return false;
        const origin = this.position(node);
        this.closeDetail();
        this.held = { uid: found.item.uid, node, point, grabX: (point.x - origin.x) / node.width, grabY: (point.y - origin.y) / node.height,
            item: found.item, external: found.external, offer: found.offer, storeSlot: found.storeSlot, previous: this.selected,
            token: this.inventorySession.token, target: null, command: null, trade: false, valid: false, error: "", hint: "" };
        this.selected = found.external ? "" : found.item.uid;
        if (!this.floating) {
            this.floating = this.createItem();
            this.floating.rootNode.visible = false;
            this.nodes.box_drag_feedback.addChild(this.floating.rootNode);
        }
        return true;
    }
    /** 指针落在符箓区域 6×3 个 2×2 槽位中的哪一个；不在区域内返回 null。 */
    private storeSlotAt(point: Laya.Point): number | null {
        const area = this.nodes.talismanStoreArea;
        if (!area) return null;
        const p = this.position(area);
        if (point.x < p.x || point.x >= p.x + area.width || point.y < p.y || point.y >= p.y + area.height) return null;
        const cols = Rules.TALISMAN_STORE_COLUMNS / 2, rows = Rules.TALISMAN_STORE_ROWS / 2;
        const pitch = 2 * UIGrid.cell;
        const col = Math.max(0, Math.min(cols - 1, Math.floor((point.x - p.x) / pitch)));
        const row = Math.max(0, Math.min(rows - 1, Math.floor((point.y - p.y) / pitch)));
        return row * cols + col;
    }
    /** 外部符箓拖入区域时的实际落位：指定槽为空就用它，否则按原规则落到第一个空槽；满 18 张返回 -1。 */
    private resolveStoreSlot(preferred: number | undefined, templateId: number): number {
        if (!this.state) return -1;
        const slots = Rules.talismanStoreSlots(this.state);
        if (preferred !== undefined && preferred >= 0 && preferred < slots.length && slots[preferred] == null) return preferred;
        return Rules.talismanStoreTarget(this.state, templateId);
    }
    private hitDrag(point: Laya.Point): DropTarget | null {
        const h = this.held!;
        if (h.external) {
            const battle = this.nodes.battleItemsArea;
            if (battle) {
                const p = this.position(battle);
                if (point.x >= p.x && point.x < p.x + battle.width && point.y >= p.y && point.y < p.y + battle.height)
                    return { space: "talismanStore" };
            }
            const slot = this.storeSlotAt(point);
            return slot !== null ? { space: "talismanStore", talismanStoreSlot: slot } : null;
        }
        for (const slot of this.talismanBoxes) {
            const p = this.position(slot.root);
            if (point.x >= p.x && point.x < p.x + slot.root.width && point.y >= p.y && point.y < p.y + slot.root.height)
                return { space: "talisman", talismanSlot: slot.index };
        }
        const storeSlot = this.storeSlotAt(point);
        if (storeSlot !== null) return { space: "talismanStore", talismanStoreSlot: storeSlot };
        const source = this.nodes.sourceItemsArea;
        const p = this.position(source);
        if (point.x >= p.x && point.x < p.x + source.width && point.y >= p.y && point.y < p.y + source.height) {
            if (this.context === "market") return { space: "warehouse" };
            const state = this.state!;
            if (state.phase === "active" && state.interactionSource !== state.node) return null;
            const g = this.gridGeometry();
            if (point.x < g.x || point.x >= g.x + g.cols * UIGrid.cell || point.y < g.y || point.y >= g.y + g.rows * UIGrid.cell)
                return null;
            const t = Rules.template(this.config, h.item), [w, height] = Rules.dimensions(t, { space: "bag", rotated: false });
            const active = state.phase === "active";
            return { space: active ? "source" : "warehouse", page: this.inventoryPage,
                ...(active ? { node: state.node } : {}),
                x: Math.round((point.x - g.x - h.grabX * w * UIGrid.cell) / UIGrid.cell),
                y: Math.round((point.y - g.y - h.grabY * height * UIGrid.cell) / UIGrid.cell), rotated: false };
        }
        return null;
    }
    private commandFor(h: HeldTalisman, to: DropTarget): InventoryCommand | null {
        const state = this.state!, item = Rules.item(state, h.uid), t = Rules.template(this.config, item);
        if (to.space === "talisman") {
            if (to.talismanSlot === undefined) throw new Error("符槽无效");
            if (item.location.space === "talisman" && (state.talismanSlots ?? []).findIndex(id => id === t.id) === to.talismanSlot)
                return null;
            return { type: "bindTalisman", slot: to.talismanSlot, uid: item.uid, from: item.location };
        }
        if (to.space === "talismanStore") {
            if (item.location.space === "talismanStore") {
                // 区域内自由换位：拖到空槽即移过去，拖到已有符箓的槽位则两张互换。
                const from = h.storeSlot;
                if (from === undefined) return null;
                const target = to.talismanStoreSlot;
                if (target === undefined || target === from) return null;
                return { type: "swapTalismanStore", from, to: target };
            }
            const slot = this.resolveStoreSlot(to.talismanStoreSlot, item.templateId);
            return { type: "move", move: { uid: item.uid, from: item.location,
                to: { space: "talismanStore", ...(slot >= 0 ? { storeSlot: slot } : {}) } } };
        }
        const active = state.phase === "active";
        if (active) {
            return { type: "move", move: { uid: item.uid, from: item.location,
                to: { space: "source", node: state.node, x: to.x!, y: to.y! + (to.page || 0) * Rules.WAREHOUSE_ROWS, rotated: false } } };
        }
        const warehouseTo = { page: to.page!, x: to.x!, y: to.y!, rotated: false };
        if (item.location.space === "warehouse")
            return { type: "arrangeWarehouse", uid: item.uid, from: item.location, to: warehouseTo };
        return { type: "move", move: { uid: item.uid, from: item.location, to: { space: "warehouse" } }, warehouseTo };
    }
    private tradeCommand(h: HeldTalisman, to: DropTarget): TradeCommand {
        if (h.external) {
            if (to.space !== "talismanStore") throw new Error("符箓商品请拖入符箓区域或符槽，购买后存入符箓区域");
            const offer = h.offer!;
            if (offer.itemId !== h.item.templateId) throw new Error("商品信息已改变，请重新拖动");
            const slot = this.resolveStoreSlot(to.talismanStoreSlot, h.item.templateId);
            return { type: "buyMarketGoods", offer: { ...offer },
                to: { space: "talismanStore", ...(slot >= 0 ? { storeSlot: slot } : {}) } };
        }
        if (to.space !== "warehouse") throw new Error("只能出售符箓区域内的符箓");
        if (h.item.location.space !== "talismanStore") throw new Error("请先把符箓放回符箓区域再出售");
        return { type: "sellMarketItem", uid: h.uid, from: { ...h.item.location } };
    }
    private isTrade(h: HeldTalisman, to: DropTarget): boolean {
        return this.context === "market" && (h.external || to.space === "warehouse");
    }
    private moveDrag(point: Laya.Point): void {
        const h = this.held;
        if (!h) return;
        h.point = point; h.valid = false; h.command = null; h.trade = false; h.error = ""; h.hint = "";
        try {
            if (this.inventorySession.expire()) { this.drag.cancel(); openSkillBattleScreen("settlement"); return; }
            h.target = this.hitDrag(point);
            if (!h.target) throw new Error("请拖到符箓区域、符槽或右侧面板");
            this.previewDrop(h, h.target);
            h.valid = true;
        } catch (e) { h.error = (e as Error).message; }
        this.renderHeld();
    }
    private previewDrop(h: HeldTalisman, to: DropTarget): void {
        if (this.isTrade(h, to)) {
            const command = this.tradeCommand(h, to);
            this.inventorySession.previewMarketTrade(command, h.token);
            h.command = command; h.trade = true;
            h.hint = command.type === "buyMarketGoods"
                ? `购买 · ${command.offer.price} 愿力（存入符箓区域）`
                : `出售 · ${Rules.template(this.config, h.item).recyclePrice} 愿力`;
            return;
        }
        h.command = this.commandFor(h, to);
        if (!h.command) { h.hint = "位置不变"; return; }
        this.inventorySession.previewMove(h.command, h.token);
        if (h.command.type === "swapTalismanStore") {
            const occupied = Rules.talismanStoreSlots(this.state!)[h.command.to] != null;
            h.hint = occupied ? `与第 ${h.command.to + 1} 格交换` : `移到第 ${h.command.to + 1} 格`;
        } else if (to.space === "talisman") h.hint = `装配到符槽 ${to.talismanSlot! + 1}`;
        else if (to.space === "talismanStore") h.hint = "存入符箓区域";
        else if (to.space === "source") h.hint = "放入来源仓库";
        else if (to.space === "warehouse") h.hint = h.item.location.space === "warehouse" ? "整理到仓库格" : "放回仓库";
    }
    private renderHeld(): void {
        const h = this.held;
        if (!h) return;
        h.node.alpha = 0.16;
        const t = Rules.template(this.config, h.item), [w, height] = Rules.dimensions(t, { space: "bag", rotated: false });
        this.floating!.update({ template: t, width: w * UIGrid.cell - UIGrid.gap, height: height * UIGrid.cell - UIGrid.gap,
            rotated: false, selected: true, outline: h.valid ? UIColors.valid : UIColors.invalid }, 0);
        this.floating!.rootNode.visible = true;
        this.floating!.rootNode.pos(h.point.x - h.grabX * w * UIGrid.cell, h.point.y - h.grabY * height * UIGrid.cell);
        const feedback = this.nodes.box_drag_feedback.graphics;
        feedback.clear();
        const to = h.target;
        if (to) {
            const origin = this.position(this.nodes.box_drag_feedback);
            const color = h.valid ? UIColors.valid : UIColors.invalid;
            const highlightStoreSlot = (index: number): boolean => {
                const slot = index >= 0 ? this.storeSlots[index] : null;
                if (!slot) return false;
                const p = this.position(slot.root);
                feedback.drawRoundRect(p.x - origin.x - 1, p.y - origin.y - 1, slot.root.width + 2, slot.root.height + 2, 8, 8, 8, 8, null, color, 3);
                return true;
            };
            const highlightStoreArea = (): void => {
                const area = this.nodes.talismanStoreArea;
                if (!area) return;
                const p = this.position(area);
                feedback.drawRoundRect(p.x - origin.x, p.y - origin.y, area.width, area.height, 8, 8, 8, 8, null, color, 3);
            };
            if (h.external) {
                if (!highlightStoreSlot(this.resolveStoreSlot(to.talismanStoreSlot, h.item.templateId))) highlightStoreArea();
            } else if (to.space === "talisman" && to.talismanSlot !== undefined) {
                const slot = this.talismanBoxes.find(row => row.index === to.talismanSlot);
                if (slot) {
                    const p = this.position(slot.root);
                    feedback.drawRoundRect(p.x - origin.x + 1, p.y - origin.y + 1, slot.root.width - 2, slot.root.height - 2, 6, 6, 6, 6, null, color, 3);
                }
            } else if (to.space === "talismanStore") {
                // 区域内部拖动高亮指针下的目标格；外部符箓拖入高亮实际落位的槽位（满则高亮整个区域提示红色）。
                const index = h.storeSlot !== undefined ? (to.talismanStoreSlot ?? h.storeSlot)
                    : this.resolveStoreSlot(to.talismanStoreSlot, h.item.templateId);
                if (!highlightStoreSlot(index)) highlightStoreArea();
            } else if (this.context === "market" && to.space === "warehouse") {
                const area = this.nodes.sourceArea, p = this.position(area);
                feedback.drawRoundRect(p.x - origin.x, p.y - origin.y, area.width, area.height, 10, 10, 10, 10, null, color, 3);
            } else if (to.x !== undefined && to.y !== undefined) {
                const g = this.gridGeometry();
                feedback.drawRoundRect(g.x - origin.x + to.x * UIGrid.cell + 1, g.y - origin.y + to.y * UIGrid.cell + 1,
                    w * UIGrid.cell - UIGrid.gap - 2, height * UIGrid.cell - UIGrid.gap - 2, 6, 6, 6, 6, null, color, 3);
            }
        }
        this.notice = h.error || h.hint || "";
        this.updateNotice();
    }
    private releaseDrag(): void {
        const h = this.held;
        if (!h) return;
        this.held = null;
        this.floating!.rootNode.visible = false;
        this.selected = h.previous;
        this.nodes.box_drag_feedback.graphics.clear();
        try {
            if (!h.valid) throw new Error(h.error);
            if (!h.command) this.notice = "";
            else if (h.trade) {
                const command = h.command as TradeCommand;
                if (command.type === "buyMarketGoods") {
                    const shown = command.offer, catalog = MarketCatalogService.read();
                    const current = catalog.find(row => row.id === shown.id);
                    this.goods = catalog;
                    if (!current || current.itemId !== shown.itemId || current.price !== shown.price ||
                        current.limitCount !== shown.limitCount || current.enabled !== shown.enabled)
                        throw new Error("商品信息已更新，请重新查看后购买");
                    this.inventorySession.buyMarketGoods(shown.id, catalog, command.to, h.token);
                    this.publishNotice("购买成功，符箓已存入符箓区域");
                } else {
                    const price = Rules.template(this.config, h.item).recyclePrice;
                    this.inventorySession.sellMarketItem(command.uid, command.from, h.token);
                    this.publishNotice(`出售成功，获得 ${price} 愿力`);
                }
            } else {
                this.inventorySession.inventoryCommand(h.command as InventoryCommand, h.token);
                this.publishNotice(h.hint);
            }
        } catch (e) { this.publishNotice((e as Error).message); }
        this.refresh();
    }
    private cancelDrag(): void {
        if (!this.held) return;
        this.selected = this.held.previous;
        this.held = null;
        if (this.floating) this.floating.rootNode.visible = false;
        this.nodes.box_drag_feedback.graphics.clear();
        if (this.opened) this.refresh();
    }
}
