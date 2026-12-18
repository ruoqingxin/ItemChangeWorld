import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { ExpeditionRules as Rules } from "../utils/ExpeditionRules";
import { ExpeditionRunManager } from "../manager/ExpeditionRunManager";
import { isBattleNode } from "../types/ExpeditionRunTypes";
import type { ExpeditionConfig, ExpeditionState } from "../types/ExpeditionRunTypes";
import { InventoryScreenController } from "../../inventory/controller/InventoryScreenController";
import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import { placeInDesign, visitRegion } from "../../gameplay/utils/GameplayLayout";
import type { SkillBattlePage } from "../../gameplay/utils/GameplayLayout";
import { UIColors } from "../../common/ui/UIStyleTokens";
import { realmLaunch } from "../../skillBattle/realm/RealmLaunch";

type MapPoint = { x: number; y: number };
type MapBatch = { index: number; startX: number; endX: number; nodeIds: number[] };
const PLAYER_MARKER_SIZE = 36;
const PLAYER_MARKER_OFFSET = 72;
const MAP_ART = "ui/atlas/module/expedition/handpainted/";
const MAP_BATCH_SPAN = 5;
const MAP_CARD_WIDTH = 208;
const MAP_CARD_HEIGHT = 96;
const MAP_CARD_IMAGE_SIZE = 72;
const MAP_CARD_PITCH = 242;

export class ExpeditionScreenController extends InventoryScreenController {
    private mapOpen = true;
    private selectedNode: number | null = null;
    private scroller: Laya.Scroller;
    private expeditionNodes: { [key: string]: Laya.GWidget } = {};
    private readonly mapAreas: { [key: string]: Laya.GWidget } = {};
    private presentedMapRunId = "";
    private renderedRevision = -1;
    private openingGround = false;
    private pendingPath: number[] | null = null;
    private mapBatchIndex = 0;
    private mapBatchTransition = false;
    private mapRoutes = new Map<string, MapPoint[]>();
    private movement: {
        points: MapPoint[]; lengths: number[]; total: number; startedAt: number;
        duration: number
    } | null = null;

    protected part(name: string, suffix: string): Laya.GWidget {
        if (/^btn_map_(prev|next)$/.test(name)) {
            const direction = name.slice(8);
            return this.expeditionNodes[`${suffix === "Skin" ? "img" : "txt"}_map_${direction}`];
        }
        return this.expeditionNodes[`${name}${suffix}`] || super.part(name, suffix);
    }
    constructor(view: UIBaseView, readonly expedition: ExpeditionRunManager,
        navigate: (s: SkillBattlePage) => void, screen: "start" | "battle" | "settlement",
        page: SkillBattlePage = screen, rendererFactory?: import("../../gameplay/utils/CombatRendererFactory").CombatRendererFactory) {
        super(view, expedition, s => navigate(s === "settlement" && expedition.inventory?.phase === "active" ?
            expedition.flow?.pending?"build":"map" : s), screen, page, rendererFactory);
        for (let i = 1; i <= 7; i++) {
            const n = this.nodes[`expLootPage${i}`];
            if (!n) continue;
            this.buttons[n.name] = n;
            n.on(Laya.Event.CLICK, this, () => this.command(n.name));
        }
        const root = view.getElement<Laya.GWidget>("expeditionRoot", false);
        if (!root) return;
        this.expeditionNodes.expeditionRoot = root;
        const collectNodes = (parent: Laya.GWidget): void => {
            for (let i = 0; i < parent.numChildren; i++) {
                const child = parent.getChildAt(i) as Laya.GWidget;
                // 不收集文字和面板内部的引擎渲染节点，避免刷新时误隐藏底层文字。
                if (!(child instanceof Laya.GWidget) || !child.name) continue;
                this.expeditionNodes[child.name] = child;
                if (child.numChildren > 0) collectNodes(child);
            }
        };
        collectNodes(root);
        this.expeditionNodes.expViewport = root.getChildByName("expViewport") as Laya.GWidget;
        this.expeditionNodes.expMapContent = this.expeditionNodes.expViewport?.getChildByName("expMapContent") as Laya.GWidget;
        for (const name of ["mapHeaderArea", "mapClockArea", "mapKillsArea", "mapStaminaArea", "mapWeightArea",
            "mapPlayerArea", "mapActionsArea", "mapExitArea", "nodeActionArea"])
            this.mapAreas[name] = view.getElement<Laya.GWidget>(name);
        if (this.mapAreas.mapActionsArea) {
            this.mapAreas.mapActionsArea.mouseThrough = true;
            this.mapAreas.mapActionsArea.zOrder = 100;
        }
        visitRegion(view, root, n => {
            this.expeditionNodes[n.name] = n;
            if (n instanceof Laya.GTextField) {
                if (!n.font) n.font = "Microsoft YaHei";
                this.labels[n.name] = n; return false;
            }
            else if (/^(?:exp(?:Node\d+|Storage|Build|Use|Abandon)|btn_map_(?:prev|next))$/.test(n.name)) {
                this.buttons[n.name] = n;
                n.on(Laya.Event.CLICK, this, () => this.command(n.name));
                if (!/^expNode/.test(n.name)) {
                    this.prepareMapImage(this.part(n.name, "Skin") as Laya.GImage);
                    n.on(Laya.Event.MOUSE_OVER, this, () => this.mapButtonState(n, "hover"));
                    n.on(Laya.Event.MOUSE_DOWN, this, () => this.mapButtonState(n, "pressed"));
                    n.on(Laya.Event.MOUSE_UP, this, () => this.mapButtonState(n,
                        !Laya.Browser.onMobile && n.mouseX >= 0 && n.mouseX < n.width &&
                            n.mouseY >= 0 && n.mouseY < n.height ? "hover" : "normal"));
                    n.on(Laya.Event.MOUSE_OUT, this, () => this.mapButtonState(n, "normal"));
                }
                return /^expNode/.test(n.name);
            }
            if (n instanceof Laya.GImage && n.src?.startsWith(MAP_ART))
                this.prepareMapImage(n);
        });
        for (let i = 1; i <= 65; i++) {
            const name = `img_expDone${i}`;
            this.expeditionNodes[name] = view.getElement<Laya.GWidget>(name);
        }
        this.labels.txt_expEnemyBlocking = view.getElement("txt_expEnemyBlocking");
        const viewport = this.expeditionNodes.expViewport as Laya.GPanel;
        this.scroller = new Laya.Scroller();
        this.scroller.direction = Laya.ScrollDirection.Horizontal;
        this.scroller.barDisplay = Laya.ScrollBarDisplay.Hidden;
        // 地图改为固定视口翻页，容器不响应用户拖动和滚轮浏览。
        this.scroller.touchEffect = Laya.ScrollTouchEffect.Off;
        this.scroller.bouncebackEffect = Laya.ScrollBounceBackEffect.Off;
        this.scroller.mouseWheelDisabled = true;
        viewport.scroller = this.scroller;
        viewport.on(Laya.UIEvent.Scroll, this, this.updateMapBackground);
        this.elements.mapGroundTexture.on(Laya.Event.LOADED, this, this.updateMapBackground);
        this.expeditionNodes.mapRouteTexture.on(Laya.Event.LOADED, this, this.mapArtLoaded);
        this.elements.screenBackground.filters = null;
        const blocking = view.getElement<Laya.GButton>("expEnemyBlocking");
        this.buttons[blocking.name] = blocking; this.expeditionNodes[blocking.name] = blocking;
        blocking.on(Laya.Event.CLICK, this, () => this.command(blocking.name));
    }
    openHubScreen(): void {
        super.openHubScreen(); Laya.timer.loop(50, this, this.searchTick);
        Laya.stage.off(Laya.Event.CLICK, this, this.dismissContext);
        Laya.stage.on(Laya.Event.CLICK, this, this.dismissContext);
    }
    openSettlementScreen(): void { super.openSettlementScreen(); Laya.timer.loop(50, this, this.searchTick); }
    openEncounter(): void { super.openEncounter(); Laya.timer.loop(50, this, this.searchTick); }
    suspend(): void {
        Laya.stage.off(Laya.Event.CLICK, this, this.dismissContext);
        if (!this.openingGround) this.run(() => this.expedition.pauseSearch(), false);
        this.openingGround = false;
        if (this.expeditionNodes.expMapContent) {
            Laya.Tween.clearAll(this.expeditionNodes.expMapContent);
            this.expeditionNodes.expMapContent.alpha = 1;
        }
        this.mapBatchTransition = false;
        this.movement = null; this.pendingPath = null;
        super.suspend();
    }
    private dismissContext(event: Laya.Event): void {
        if (!this.opened || this.pageRole !== "map" || this.selectedNode === null || this.modalOpen || this.movement) return;
        let target = event.target as Laya.Node;
        while (target) {
            if (/^expNode\d+$/.test(target.name) || ["expUse", "expContextBackground", "expContextTitle", "expContextIcon"].includes(target.name)) return;
            target = target.parent;
        }
        const panel = this.expeditionNodes.expContextBackground;
        const p = panel.globalToLocal(new Laya.Point(Laya.stage.mouseX, Laya.stage.mouseY), true);
        if (panel.visible && p.x >= 0 && p.y >= 0 && p.x <= panel.width && p.y <= panel.height) return;
        this.selectedNode = null; this.refresh();
    }
    private searchTick(): void {
        this.run(() => {
            this.expedition.advanceSearch(!document.hidden && document.hasFocus());
            if (this.renderedRevision !== this.expedition.token.revision && !this.busy) {
                this.renderedRevision = this.expedition.token.revision; this.refresh();
            }
            if (this.mapOpen && this.labels.expClock?.visible) {
                this.labels.expClock.text = this.timeText();
                this.labels.expClock.color = this.expedition.inventory?.map.warning ? UIColors.warning : UIColors.textStrong;
            }
            this.renderSearchSpinner();
        }, false);
    }
    refresh(): void {
        if (this.modalOpen || this.resetConfirm || this.overlay) { super.refresh(); return; }
        if (this.mapBatchTransition) return;
        for (const n of Object.values(this.expeditionNodes || {})) n.visible = false;
        super.refresh();
        const s = this.expedition.inventory, warning = s?.phase === "active" ?
            s.map.warning === 300000 ? "剩余时间不足五分钟" : s.map.warning === 600000 ? "剩余时间不足十分钟" : "" : "";
        if (warning && !this.notice && !this.resetConfirm && !this.overlay) {
            if (this.nodes?.invNotice?.visible && !(this.nodes.invNotice as Laya.GTextField).text)
                this.label("invNotice", warning, 18, UIColors.danger);
            else if (this.labels.overlayMessage?.visible && !this.labels.overlayMessage.text)
                this.labels.overlayMessage.text = warning;
            else if (this.screen === "battle" && this.labels.event?.visible && !this.busy)
                this.labels.event.text = warning;
        }
    }
    startRun(): void {
        this.run(() => {
            const s = this.expedition.inventory;
            if (!s || s.phase === "ended") {
                const c = this.expedition.config, seed = new Uint32Array(1);
                crypto.getRandomValues(seed);
                this.expedition.prepare(c, seed[0] || 1);
                this.mapOpen = false; this.inventoryPage = 0;
                this.selectedNode = null;
                this.mapBatchIndex = 0;
                if (this.screen === "settlement") this.navigate("start");
            } else if (s.phase === "preparation") {
                this.expedition.inventoryCommand({ type: "enter" }); this.mapOpen = false;
                this.navigate(this.expedition.flow?.pending?"build":"map");
            } else if (s.flow?.phase === "battle") this.notice = "回合制战斗已移除";
            else this.navigate(s.flow?.pending ? "build" : "map");
        });
    }
    protected command(key: string): void {
        if (this.modalOpen || this.mapBatchTransition) return;
        if (this.pageRole === "map" && (key === "btn_map_prev" || key === "btn_map_next")) {
            if (!this.movement) this.switchMapBatch(key === "btn_map_next" ? 1 : -1);
            return;
        }
        if (this.movement && /^(?:exp(?:Node|Use|Storage|Build|EnemyBlocking)|invToggle|invPrimary)/.test(key)) return;
        if (this.held && /^expLootPage/.test(key)) return;
        if (/^inv(?:List\d+|Item\d+|Use|Drop|Extract|Abandon)$/.test(key))
            this.run(() => this.expedition.pauseSearch(), false);
        if (this.screen === "battle" && ["loot", "hub", "extract", "continue"].includes(key)) return;
        if (key === "actions" && this.expedition.inventory?.phase === "active") return;
        if (key === "invReveal") {
            this.run(() => {
                if (this.expedition.searching) this.expedition.pauseSearch(); else this.expedition.startSearch();
            }); return;
        }
        if (["invNodePrev", "invNodeNext"].includes(key)) return;
        if (key === "invPrimary" && this.expedition.inventory?.phase === "preparation") {
            this.run(() => this.confirmMapOrEnter());
            return;
        }
        if (key === "invPrimary" && this.screen === "settlement" && this.expedition.inventory?.phase === "ended") {
            this.run(() => {
                this.expedition.mapCommand({ type: "reprepare" });
                this.navigate("start");
            });
            return;
        }
        if (key === "invToggle" && this.expedition.mapPickOpen &&
            this.expedition.inventory?.phase === "preparation" && this.pageRole === "start") {
            this.run(() => { this.expedition.mapPickOpen = false; });
            return;
        }
        if (key === "invToggle" && this.screen === "settlement" && this.expedition.inventory?.phase === "ended") {
            this.run(() => {
                this.expedition.mapCommand({ type: "reprepare" });
                this.onExitToLobby?.();
            });
            return;
        }
        if (key === "invToggle") {
            this.run(() => { this.expedition.pauseSearch(); this.navigate(this.expedition.inventory?.phase==="preparation"?"inventory":"map"); }); return;
        }
        if (key === "invPrimary" && this.expedition.inventory?.phase === "active" && !this.expedition.flow?.pending) {
            this.run(() => { this.expedition.pauseSearch(); this.navigate("map"); }); return;
        }
        if (key.startsWith("exp")) {
            this.run(() => {
                const s = this.expedition.inventory;
                if (!s) return;
                if (key === "expEnemyBlocking") {
                    this.expedition.mapCommand({ type: "debugEnemyBlocking", enabled: s.map.debugEnemyBlocking === false });
                    return;
                }
                const page = /^expLootPage([1-7])$/.exec(key);
                if (page) {
                    this.expedition.pauseSearch(); this.inventoryPage = +page[1] - 1; return;
                }
                if (key === "expStorage") { this.openGround(); return; }
                if (key === "expBuild") { this.navigate("build"); return; }
                if (key === "expAbandon") {
                    this.requestConfirmation("放弃本局？", "仅保留归真匣合规物品，装备及其他携带物损失。",
                        () => { this.expedition.mapCommand({ type: "abandon" }); this.navigate("settlement"); });
                    return;
                }
                if (key === "expUse") {
                    const c = this.expedition.archive!.config, id = s.node, n = Rules.node(c, id, s);
                    if (isBattleNode(n) && !s.map.cleared.includes(id)) {
                        // 地图确认开战进入实时内核。查看节点和换装不走到这里。
                        this.expedition.mapCommand({ type: "realmFight" });
                        if (!realmLaunch.open) throw new Error("实时战斗界面尚未就绪");
                        realmLaunch.open("run");
                        return;
                    }
                    if (s.map.used.includes(id)) return;
                    if (n.kind === "extract") {
                        this.requestConfirmation("确认安全撤离？", "携带物带回，来源仓库内未携带物不带出，本局临时构筑结束。",
                            () => { this.expedition.mapCommand({ type: "extract" }); this.navigate("settlement"); });
                        return;
                    }
                    if (n.kind === "borrow" || n.kind === "insight") {
                        this.expedition.mapCommand({ type: n.kind }); this.mapOpen = false;
                        this.navigate("build");
                    } else if (n.kind === "recovery") {
                        this.expedition.mapCommand({ type: "recover" });
                        const after = this.expedition.inventory!;
                        this.notice = `生命 +${this.format(after.hp - s.hp)} · 灵力 +${this.format(after.mp - s.mp)}`;
                    }
                    else if (Rules.source(this.expedition.inventory!)) this.openGround(true);
                    return;
                }
                const target = /^expNode(\d+)$/.exec(key);
                if (target) {
                    const id = +target[1];
                    const batches = this.mapBatches(s);
                    if (!batches[this.mapBatchIndex]?.nodeIds.includes(id) ||
                        this.mapBatchIndex < this.mapBatchForNode(s, s.node)) return;
                    const path = Rules.travelPaths(this.expedition.archive!.config, s).get(id);
                    if (!path) return;
                    if (id !== s.node) this.expedition.mapCommand({ type: "travel", node: id });
                    if (this.expedition.inventory!.phase === "ended") { this.navigate("settlement"); return; }
                    this.notice = "";
                    this.selectedNode = id;
                    this.pendingPath = path; this.inventoryPage = 0;
                }
            }); return;
        }
        const pending = this.expedition.flow?.pending;
        super.command(key);
        if (this.opened && pending && !this.expedition.flow?.pending) this.navigate("map");
    }
    private openGround(search = false): void {
        if (search) this.expedition.openSource();
        else if (Rules.source(this.expedition.inventory!)?.opened) this.expedition.mapCommand({ type: "interactSource" });
        if (this.expedition.inventory!.phase === "ended") { this.navigate("settlement"); return; }
        this.mapOpen = false;
        this.openingGround = true;
        this.navigate("inventory");
    }
    protected beginDrag(key: string, point: Laya.Point): boolean {
        if (this.pageRole === "map") return false;
        try { this.expedition.pauseSearch(); }
        catch (error) { this.notice = (error as Error).message; return false; }
        return super.beginDrag(key, point);
    }
    protected renderStart(): void {
        const s = this.expedition.inventory;
        if (s?.phase !== "preparation") this.expedition.mapPickOpen = false;
        this.mapOpen = this.pageRole === "map";
        if (s?.phase === "active" && this.pageRole === "map") {
            this.renderMap(); return;
        }
        if (s?.phase === "active") this.filter = "all";
        super.renderStart();
        if (s?.phase === "active" && this.labels.resultTitle?.text === "剑土双道试炼")
            this.labels.resultTitle.text = "秘境构筑";
        if (s?.flow?.pending && this.buttons.invToggle) this.buttons.invToggle.visible = false;
        if (this.nodes?.inventoryRoot?.visible) {
            this.label("invTitle", this.pageRole === "start" ? "末法寻仙 · 行前整备" :
                s?.phase === "active" ? "末法寻仙 · 秘境行囊" : "末法寻仙 · 仓库", 26, UIColors.gold);
            this.label("invSourceTitle", s?.phase === "active" ? "来源仓库" : "仓库", 20, UIColors.gold);
            if (!s) this.label("invClock", "行前整备", 22);
            this.control("invPrimary", !s || s.phase === "ended" ? "开始整备" : s.phase === "preparation" ? "选择地图" :
                s.flow?.pending ? "领取借法" : "地图", !this.expedition.error);
            if(s?.phase==="preparation")this.button("invToggle","装备与行囊",630,16,174,46);
            if (s?.phase === "preparation" && this.pageRole === "start") this.renderMapPick();
            for (const key of ["invNodePrev", "invNodeNext"]) this.nodes[key].visible = false;
            if (s?.phase === "active") {
                this.button("invToggle", "地图", 630, 16, 128, 46);
                const c = this.expedition.archive!.config, n = Rules.node(c, s.node, s), box = Rules.source(s);
                this.label("invSourceTitle", n.name + (box && box.revealed < box.entries.length ?
                    ` · 搜索 ${Math.floor(box.progressMs / Rules.searchDuration(c, s) * 100)}%` : " · 交互仓库"), 20, UIColors.gold);
                this.nodes.invReveal.visible = false;
                if (box && box.revealed < box.entries.length)
                    this.control("invReveal", this.expedition.searching ? "暂停搜索" : box.opened ? "继续搜索" : "搜索", !s.flow?.pending && !this.held);
                if (box && box.revealed < box.entries.length && this.inventoryPage === 0) {
                    const items = Object.entries(this.buttons).filter(([key, n]) => /^invList\d+$/.test(key) && n.visible).map(([, n]) => n);
                    const cell = Array.from({ length: 56 }, (_, i) => this.nodes[`invSourceCell${i}`]).find(cell => {
                        const a = this.position(cell);
                        return items.every(n => {
                            const b = this.position(n);
                            return a.x >= b.x + n.width || a.x + cell.width <= b.x || a.y >= b.y + n.height || a.y + cell.height <= b.y;
                        });
                    });
                    if (cell) {
                        const point = this.position(cell);
                        this.nodes.expUnknown.visible = true;
                        this.place(this.nodes.expUnknown, point.x + (cell.width - 28) / 2, point.y + (cell.height - 28) / 2);
                        this.place(this.nodes.expSearchSpinner, point.x + (cell.width - 44) / 2, point.y + (cell.height - 44) / 2);
                    }
                    this.nodes.invSourceTitle.width = 380;
                    this.renderSearchSpinner();
                }
                this.nodes.invExtract.visible = n.kind === "extract" && !s.flow?.pending;
                for (const key of ["invAll", "invMedicine", "invMaterials", "invEquipment", "invPrev", "invNext", "invPage"])
                    this.nodes[key].visible = false;
                placeInDesign(this.nodes.invReveal, this.root, 804, 112); this.nodes.invReveal.size(180, 30);
                for (let i = 1; i <= 7; i++) this.button(`expLootPage${i}`, String(i),
                    800 + (i - 1) * 64, 550, 58, 38, !this.held, this.inventoryPage === i - 1);
            }
        } else if (s?.phase === "active" && !s.flow?.pending) {
            this.buttons.actions.visible = false;
            const b = this.buttons.invToggle;
            if (b) { b.visible = true; }

            if (this.buttons.newRun?.visible) {
                const l = this.part("newRun", "Text") as Laya.GTextField;
                if (l.text === "进入下一战" || l.text === "结束演练") l.text = "返回地图";
            }
        }
        if (this.pageRole === "build") {
            const reset = this.labels.txt_reset;
            if (reset) reset.text = "放弃本局";
        }
    }
    protected renderSettlement(): void {
        super.renderSettlement();
        const s = this.expedition.inventory;
        if (s?.phase === "ended" && this.nodes.inventoryRoot?.visible) {
            const reason = { extract: "撤离成功", defeat: "探索失败", abandon: "主动放弃", timeout: "时间耗尽" }[s.result!] || "本局结束";
            this.label("invTitle", `末法寻仙 · ${reason}`, 26, UIColors.gold);
            this.label("invClock", "探索结算", 22);
            const kept = s.result === "extract" ? "随身和归真匣里的物品已进仓库，没搜走的来源留下了。" :
                "装备和随身物品已经损失，归真匣里的物品已进仓库。";
            this.label("invDetail", `${reason}\n带回 ${s.returned.length} 件，损失 ${s.lost.length} 件，已消耗 ${s.consumed.length} 件。\n${kept}`, 18);
            this.control("invPrimary", "带回并整备", !this.expedition.error);
            this.button("invToggle", "返回大厅", 630, 16, 174, 46);
        }
    }
    /** 整备先选当前这张正式地图，确认后才入境并开始计时。 */
    private confirmMapOrEnter(): void {
        if (!this.expedition.mapPickOpen || this.pageRole !== "start") {
            this.expedition.mapPickOpen = true;
            if (this.pageRole !== "start") this.navigate("start");
            return;
        }
        this.expedition.inventoryCommand({ type: "enter" });
        this.expedition.mapPickOpen = false;
        this.mapOpen = false;
        this.navigate(this.expedition.flow?.pending ? "build" : "map");
    }
    private renderMapPick(): void {
        const rules = this.expedition.config.rules;
        const minutes = Math.round(rules.limitMs / 60000);
        this.label("invTitle", this.expedition.mapPickOpen ? "末法寻仙 · 选择地图" : "末法寻仙 · 进入秘境", 26, UIColors.gold);
        this.label("invClock", "尚未计时", 22);
        if (!this.expedition.mapPickOpen) {
            this.control("invPrimary", "选择地图", !this.expedition.error);
            return;
        }
        this.label("invSourceTitle", "末法秘境", 20, UIColors.gold);
        this.label("invDetail", `末法秘境\n时限 ${minutes} 分钟，体力 ${rules.staminaMax}。\n移动消耗 ${rules.moveCost}，普通战 ${rules.normalCost}，精英战 ${rules.eliteCost}，首领战 ${rules.bossCost}。\n确认后生成路线并进入节点地图，此时才开始计时。`, 18);
        this.control("invPrimary", "进入此地", !this.expedition.error);
        this.button("invToggle", "返回整备", 630, 16, 174, 46);
    }
    protected sourcePageCount(count: number): number {
        return this.expedition.inventory?.phase === "active" ? Math.max(7, count) : count;
    }
    protected renderBattle(): void {
        super.renderBattle();
        // 新战斗界面没有旧战利品按钮，属于定版去除项。
        if (this.buttons.loot) this.buttons.loot.visible = false;
    }
    protected renderReset(): void {
        this.requestConfirmation("重建当前探索档？", "仅重建阶段 4 当前档，不删除其他应用数据。",
            () => { this.expedition.resetConfirmed(); this.resetConfirm = false; this.navigate("start"); },
            "确认重建");
    }
    protected button(key: string, value: string, x: number, y: number, w: number, h = 54, enabled = true, selected = false): void {
        if (!key.startsWith("exp")) { super.button(key, value, x, y, w, h, enabled, selected); return; }
        const n = this.buttons[key], label = this.part(key, "Text") as Laya.GTextField;
        if (!n) return;
        const mapNode = /^expNode\d+$/.test(key);
        n.visible = true;
        if (mapNode) n.pos(x, y); else placeInDesign(n, this.root, x, y);
        n.size(w, h); n.mouseEnabled = enabled; n.alpha = this.pageRole === "map" || enabled || selected ? 1 : 0.55;
        const skin = this.part(key, "Skin") as Laya.GImage;
        if (!mapNode && skin) skin.size(w, h);
        if (!label) return;
        label.text = value; label.pos(4, 2); label.size(w - 8, h - 4); label.fontSize = 18;
        label.color = selected ? "#ffd879" : "#e8edf0"; label.textIns.color = label.color;
        label.align = "center"; label.valign = "middle"; label.textIns.wordWrap = true;
    }
    private get compactMap(): boolean {
        return Math.min(Laya.Browser.clientWidth, Laya.Browser.clientHeight) < 540;
    }
    private mapAction(key: string, value: string, enabled = true): void {
        const button = this.buttons[key];
        button.visible = true; button.mouseEnabled = enabled; button.mouseThrough = false; button.hitTestPrior = true; button.zOrder = 20;
        (this.part(key, "Text") as Laya.GTextField).text = value;
        const skin = this.part(key, "Skin");
        if (skin) skin.visible = true;
        const text = this.part(key, "Text");
        if (text) text.visible = true;
        const icon = this.expeditionNodes[`${key}ActionIcon`];
        if (icon) icon.visible = true;
        this.mapButtonState(button, "normal");
    }
    private prepareMapImage(image: Laya.GImage): void {
        image.on(Laya.Event.LOADED, this, this.mapImageLoaded, [image]);
        this.mapImageLoaded(image);
    }
    private mapImageLoaded(image: Laya.GImage): void {
        const inset = image.src.endsWith("/map-bar-frame.png") ? 12 : image.src.includes("/map-bar-") ? 10 :
            /\/map-(?:(?:header-|player-)?panel|(?:toolbar|button)-[^/]+)\.png$/.test(image.src) ? 18 :
                image.src.endsWith("/map-slot.png") ? 6 : image.src.endsWith("/map-notice-panel.png") ? 10 : 0;
        const texture = image.texture, grid = [inset, inset, inset, inset, 0];
        if (!inset || !texture || texture._sizeGrid?.join(",") === grid.join(",") &&
            image.graphics.cmds.some(cmd => cmd.cmdID === Laya.Draw9GridTextureCmd.ID)) return;

        texture._sizeGrid = grid;
        const src = image.src;
        image.texture = texture; image.src = src;
    }
    private mapButtonState(button: Laya.GWidget, state: "normal" | "hover" | "pressed"): void {
        const image = this.part(button.name, "Skin") as Laya.GImage;

        const movementLock = !!this.movement && (button.name === "expStorage" || button.name === "expBuild");
        const disabled = !button.mouseEnabled && !movementLock;
        if (!button.mouseEnabled) state = "normal";
        const stem = button.name === "expStorage" || button.name === "expBuild" ? "map-toolbar" : "map-button";
        const src = MAP_ART + `${stem}-${disabled ? "disabled" : state}.png`;
        if (image.src !== src) image.src = src;
        this.mapImageLoaded(image);
        button.graphics.clear();
        if (button.name === "expUse" && !disabled)
            button.graphics.drawRect(8, 8, button.width - 16, button.height - 16, "rgba(237,202,115,0.07)");
    }
    private mapLabel(key: string, value: string): void {
        const label = this.labels[key]; label.visible = true; label.text = value;
    }
    private renderMapHud(): void {
        const c = this.expedition.archive!.config, s = this.expedition.inventory!;
        const stats = Inventory.stats(c, s);
        for (const [name, area] of Object.entries(this.mapAreas)) area.visible = name !== "nodeActionArea";
        this.expeditionNodes.expeditionRoot.setPage("mapLayout", this.compactMap ? "compact" : "desktop");
        for (const name of ["mapHeaderPanel", "mapClockGlyph",
            "mapPlayerPanel", "mapAvatarFrame", "mapAvatarPlaceholder", "mapHpIcon", "mapMpIcon",
            "mapHpSlot", "mapHpTrack", "mapMpSlot", "mapMpTrack"])
            this.expeditionNodes[name].visible = true;
        this.mapLabel("expClock", this.timeText());
        this.labels.expClock.color = s.map.warning ? "#f1b586" : "#fff2d2";
        for (const [key, title] of [["Stamina", "体力"], ["Weight", "负重"]]) {
            this.mapLabel(`exp${key}Label`, title);
            const weight = Inventory.weight(c, s);
            const value = key === "Stamina" ? s.stamina! : weight.current, max = key === "Stamina" ? c.rules.staminaMax : weight.limit;
            this.mapLabel(`exp${key}`, `${value} / ${max}`);
            this.labels[`exp${key}`].color = key === "Weight" && value > max ? "#ffd1b3" :
                key === "Stamina" && value <= c.rules.normalCost ? "#ffe1b1" : "#fff9e7";
            this.expeditionNodes[`map${key}Slot`].visible = true;
            this.expeditionNodes[`map${key}Track`].visible = true;
            this.mapMeter(key, value, max);
        }
        this.mapLabel("expPlayerName", "散修");
        for (const [i, kind] of ["normal", "elite", "boss"].entries()) {
            this.expeditionNodes[`mapKillIcon${i}`].visible = true;
            this.mapLabel(`expKillCount${i}`, `${["普通", "精英", "首领"][i]} ${s.map.cleared.filter(id => Rules.node(c, id, s).kind === kind).length}`);
        }
        for (const [key, value, max] of [
            ["Hp", s.hp, stats.hp],
            ["Mp", s.mp, stats.mp],
        ] as const) {
            this.mapMeter(key, value, max);
            this.mapLabel(`exp${key}Value`, `${key === "Hp" ? "生命" : "灵力"}  ${this.format(value)} / ${this.format(max)}`);
            this.labels[`exp${key}Value`].color = key === "Hp" && value <= max * 0.3 ? "#ffe0c3" : "#fff9e7";
        }
        const blocking = this.buttons.expEnemyBlocking as Laya.GButton, build = this.buttons.expBuild;
        blocking.visible = true;
        blocking.selected = s.map.debugEnemyBlocking !== false;
        blocking.size(this.compactMap ? 264 : 234, 44);
        blocking.pos(build.x + build.width + 20, build.y + build.height - blocking.height);
        const label = this.labels.txt_expEnemyBlocking;
        label.visible = true;
        label.pos(38, 0); label.size(blocking.width - 38, blocking.height);
        label.fontSize = this.compactMap ? 22 : 20;
        label.color = blocking.selected ? "#fff2d2" : "#ffe1b1";
        blocking.graphics.clear();
        blocking.graphics.drawRect(4, 10, 24, 24, "#202a23", "#e3c98c", 2);
        if (blocking.selected) {
            blocking.graphics.drawLine(9, 22, 15, 28, "#ffe1a0", 3);
            blocking.graphics.drawLine(15, 28, 24, 16, "#ffe1a0", 3);
        }
    }
    private mapMeter(key: string, value: number, max: number): void {
        const fill = this.expeditionNodes[`map${key}Fill`];
        const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
        fill.visible = ratio > 0;

        fill.scrollRect = new Laya.Rectangle(0, 0, fill.width * ratio, fill.height);
    }
    private renderSearchSpinner(): void {
        const spinner = this.nodes.expSearchSpinner;
        if (!spinner) return;
        spinner.visible = !!this.nodes.inventoryRoot?.visible && !!this.nodes.expUnknown?.visible && this.expedition.searching;
        if (!spinner.visible) return;
        (this.expeditionNodes.expSearchSpinnerArt as Laya.GWidget).rotation = performance.now() * 0.24 % 360;
    }
    private updateMapBackground(): void {
        if (this.opened && this.expeditionNodes.expeditionRoot.visible) this.backdrop();
    }
    private mapArtLoaded(): void {
        if (this.opened && this.mapOpen) this.refresh();
    }
    private styleNodeIcon(image: Laya.GImage, defeated: boolean, searched: boolean): void {
        image.grayed = false;
        image.filters = defeated && !searched ?
            [new Laya.ColorFilter().adjustSaturation(-65).adjustBrightness(-12)] : null;
        image.grayed = searched; image.alpha = 1; image.color = "#ffffff";
    }
    private renderPlayerMarker(): void {
        const marker = this.expeditionNodes.expPlayer;
        marker.visible = true; marker.mouseEnabled = false; marker.zOrder = 2;
        marker.graphics.clear();
        const avatar = this.namedChild(marker, "expPlayerAvatar") as Laya.GImage;
        const frame = this.namedChild(marker, "expPlayerFrame") as Laya.GImage;
        marker.size(PLAYER_MARKER_SIZE, PLAYER_MARKER_SIZE);
        avatar.pos(3, 3); avatar.size(30, 30); frame.size(PLAYER_MARKER_SIZE, PLAYER_MARKER_SIZE);
        avatar.visible = true; frame.visible = true;
    }
    private get mapBandTop(): number {
        return 112 + (this.expeditionNodes.expViewport.height - 720) / 2;
    }
    private mapPositions(s: ExpeditionState, startX = 0): Map<number, MapPoint> {
        const height = this.expeditionNodes.expViewport?.height || 720;
        const allRows = s.map.nodes.map(n => {
            let hash = 2166136261;
            for (const char of `${s.runId}:${n.key}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
            hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
            hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
            hash = (hash ^ (hash >>> 16)) >>> 0;
            const above = MAP_CARD_HEIGHT / 2;
            const below = MAP_CARD_HEIGHT / 2;
            const hud = this.mapAreas.mapPlayerArea;
            const width = this.expeditionNodes.expViewport.width;
            const pitch = Math.min(MAP_CARD_PITCH, (width - MAP_CARD_WIDTH - 32) / (MAP_BATCH_SPAN - 1));
            const x = 16 + MAP_CARD_WIDTH / 2 + (n.x - startX) * pitch;
            const underHud = x - MAP_CARD_WIDTH / 2 < hud.x + hud.width;
            return {
                id: n.id, x, lane: n.y, above, below,
                desired: height / 2 - 6 + n.y * 132 + (hash % 17) - 8,
                min: Math.max(this.mapBandTop + above, underHud ? hud.y + hud.height + above + 8 : 0),
                max: this.mapAreas.mapActionsArea.y - below - 22, y: 0
            };
        });
        const visibleIds = new Set(s.map.nodes.filter(n => n.x >= startX && n.x <= startX + MAP_BATCH_SPAN - 1).map(n => n.id));
        const rows = allRows.filter(row => visibleIds.has(row.id)).sort((a, b) => a.lane - b.lane || a.id - b.id);

        const before = rows.map((row, i) => rows.slice(0, i).filter(other => Math.abs(row.x - other.x) < MAP_CARD_WIDTH + 12));
        for (let i = 0; i < rows.length; i++)
            for (const other of before[i]) rows[i].min = Math.max(rows[i].min, other.min + other.below + rows[i].above + 12);
        for (let i = rows.length - 1; i >= 0; i--)
            for (const other of before[i]) other.max = Math.min(other.max, rows[i].max - other.below - rows[i].above - 12);
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const min = Math.max(row.min, ...before[i].map(other => other.y + other.below + row.above + 12));
            row.y = Math.max(min, Math.min(row.max, row.desired));
        }
        return new Map(allRows.map(row => [row.id, { x: row.x, y: visibleIds.has(row.id) ? row.y : row.desired }]));
    }
    /** 根据地图横向坐标把真实节点切成固定视口内的批次。 */
    private mapBatches(s: ExpeditionState): MapBatch[] {
        const nodes = s.map.nodes.slice().sort((a, b) => a.x - b.x || a.id - b.id);
        if (!nodes.length) return [];
        const batches: MapBatch[] = [];
        let cursor = 0;
        while (cursor < nodes.length) {
            const startX = nodes[cursor].x;
            const endX = startX + MAP_BATCH_SPAN - 1;
            const nodeIds = nodes.filter(n => n.x >= startX && n.x <= endX).map(n => n.id);
            batches.push({ index: batches.length, startX, endX, nodeIds });
            while (cursor < nodes.length && nodes[cursor].x <= endX) cursor++;
        }
        return batches;
    }
    private mapBatchForNode(s: ExpeditionState, nodeId: number): number {
        const batches = this.mapBatches(s), node = s.map.nodes.find(n => n.id === nodeId);
        if (!node || !batches.length) return 0;
        const found = batches.find(batch => batch.nodeIds.includes(node.id));
        return found?.index ?? 0;
    }
    private nodeHandled(c: ExpeditionConfig, s: ExpeditionState, nodeId: number): boolean {
        const n = Rules.node(c, nodeId, s);
        if (n.kind === "start" || n.kind === "transit" || n.kind === "extract") return true;
        if (isBattleNode(n)) return s.map.cleared.includes(nodeId);
        if (n.kind === "search") {
            const source = s.map.sources.find(box => box.node === nodeId);
            return !!source && source.revealed >= source.entries.length;
        }
        if (n.kind === "recovery") {
            const recovery = Rules.recovery(c, s);
            return s.map.used.includes(nodeId) || !recovery.hp && !recovery.mp;
        }
        return s.map.used.includes(nodeId);
    }
    /** 按当前路线的真实跨批连线解锁翻页，不以页面最右列作为路线终点。 */
    private canViewNextBatch(c: ExpeditionConfig, s: ExpeditionState, batch: MapBatch, batches: MapBatch[]): boolean {
        if (this.movement || batch.index >= batches.length - 1) return false;
        const playerBatch = this.mapBatchForNode(s, s.node);
        if (batch.index < playerBatch) return true;
        const current = Rules.node(c, s.node, s), ownBatch = batches[playerBatch];
        const neighbours = s.map.edges.flatMap(([a, b]) => a === s.node ? [b] : b === s.node ? [a] : [])
            .map(id => Rules.node(c, id, s));
        return this.nodeHandled(c, s, s.node) && !s.flow?.pending &&
            !neighbours.some(n => n.x > current.x && ownBatch.nodeIds.includes(n.id)) &&
            neighbours.some(n => n.x > current.x && this.mapBatchForNode(s, n.id) > batch.index);
    }
    private switchMapBatch(direction: -1 | 1): void {
        const s = this.expedition.inventory, c = this.expedition.archive?.config;
        if (!s || !c || this.mapBatchTransition) return;
        const batches = this.mapBatches(s);
        if (!batches.length) return;
        const next = Math.max(0, Math.min(batches.length - 1, this.mapBatchIndex + direction));
        if (next === this.mapBatchIndex) return;
        if (this.movement || direction > 0 && !this.canViewNextBatch(c, s, batches[this.mapBatchIndex], batches)) return;
        this.startMapBatchTransition(next);
    }
    private startMapBatchTransition(next: number): void {
        const content = this.expeditionNodes.expMapContent;
        if (!content) return;
        this.mapBatchTransition = true;
        Laya.Tween.clearAll(content);
        Laya.Tween.to(content, { alpha: 0 }, 220, Laya.Ease.quadIn, Laya.Handler.create(this, () => {
            this.mapBatchIndex = next;
            this.selectedNode = null;
            this.mapBatchTransition = false;
            this.refresh();
            this.mapBatchTransition = true;
            content.alpha = 0;
            Laya.Tween.to(content, { alpha: 1 }, 260, Laya.Ease.quadOut, Laya.Handler.create(this, () => {
                this.mapBatchTransition = false;
                this.refresh();
            }));
        }));
    }
    protected backdrop(): void {
        if (this.pageRole !== "map") { super.backdrop(); return; }
        const page = this.root.parent as Laya.GWidget, ground = this.elements.screenBackground;
        const shade = this.elements.result, texture = (this.elements.mapGroundTexture as Laya.GImage).texture;
        const origin = page.localToGlobal(new Laya.Point());
        const start = ground.globalToLocal(origin, true);
        ground.visible = true; ground.graphics.clear();
        ground.graphics.drawRect(start.x, start.y, page.width, page.height, "#3d4640");
        if (texture) {

            const anchor = page.globalToLocal(this.root.localToGlobal(new Laya.Point()));
            const x = anchor.x - (this.scroller?.scrollingPosX || 0);
            const offset = (value: number, size: number) => -((-value % size + size) % size);
            ground.graphics.fillTexture(texture, start.x, start.y, page.width, page.height, "repeat",
                new Laya.Point(offset(x, texture.width), offset(anchor.y, texture.height)));
        }
        const at = shade.globalToLocal(origin, true);
        shade.visible = true; shade.graphics.clear();
        shade.graphics.drawRect(at.x, at.y, page.width, page.height, "rgba(12,14,14,0.28)");
    }
    private renderMap(): void {
        const c = this.expedition.archive!.config, s = this.expedition.inventory!, current = Rules.node(c, s.node, s);
        const batches = this.mapBatches(s);
        if (this.presentedMapRunId !== s.runId) {
            this.presentedMapRunId = s.runId;
            this.mapBatchIndex = this.mapBatchForNode(s, s.node);
            this.selectedNode = null;
        }
        if (batches.length) this.mapBatchIndex = Math.max(0, Math.min(batches.length - 1, this.mapBatchIndex));
        const batch = batches[this.mapBatchIndex] || { index: 0, startX: 0, endX: MAP_BATCH_SPAN, nodeIds: [] };
        this.expeditionNodes.expeditionRoot.visible = true;
        this.renderMapHud();
        const reach = Rules.reachable(c, s), positions = this.mapPositions(s, batch.startX), points = new Map<number, MapPoint>();
        const viewport = this.expeditionNodes.expViewport as Laya.GPanel;
        this.expeditionNodes.expViewport.visible = true;
        this.expeditionNodes.expMapContent.visible = true;
        this.expeditionNodes.expLines.size(viewport.width, viewport.height);
        for (const id of batch.nodeIds) {
            const n = Rules.node(c, id, s), point = positions.get(id);
            if (!point) continue;
            points.set(id, point);
            this.renderMapCard(n, s, reach, point);
        }
        this.expeditionNodes.expMapContent.size(viewport.width, viewport.height);
        this.scroller.posX = 0;
        this.backdrop();
        this.renderMapConnections(points, s.map.edges, reach, batch, positions);
        const marker = this.expeditionNodes.expPlayer;
        this.renderPlayerMarker();
        const currentPoint = points.get(s.node);
        if (currentPoint) {
            marker.alpha = 1;
            marker.pos(currentPoint.x - PLAYER_MARKER_SIZE / 2, currentPoint.y - PLAYER_MARKER_OFFSET);
        } else {
            const currentNode = s.map.nodes.find(n => n.id === s.node);
            const boundaryX = currentNode && currentNode.x < batch.startX ? 18 : viewport.width - PLAYER_MARKER_SIZE - 18;
            marker.alpha = 0.72;
            marker.pos(boundaryX, Math.max(this.mapBandTop, Math.min(viewport.height - PLAYER_MARKER_SIZE, viewport.height / 2 - PLAYER_MARKER_SIZE / 2)));
        }
        if (this.pendingPath) {
            const path = this.pendingPath; this.pendingPath = null;
            const routePoints = new Map(points);
            for (const id of path) if (!routePoints.has(id)) {
                const previous = positions.get(id), target = points.get(path[path.length - 1]);
                if (previous && target) routePoints.set(id, { x: previous.x < 0 ? 0 : viewport.width, y: target.y });
            }
            if (path.every(id => routePoints.has(id))) this.beginMovement(path, routePoints);
        }
        if (this.movement) this.positionMovement(performance.now());
        this.scroller.touchEffect = Laya.ScrollTouchEffect.Off;
        this.scroller.mouseWheelDisabled = true;
        const recovered = Rules.recovery(c, s);
        this.mapLabel("expNotice", this.notice || (this.movement ? "移动中" :
            s.map.warning === 300000 ? "剩余时间不足五分钟" : s.map.warning === 600000 ? "剩余时间不足十分钟" : ""));
        this.expeditionNodes.mapNoticeSkin.visible = !!this.labels.expNotice.text;
        this.mapAction("expStorage", "行囊", !this.movement);
        this.mapAction("expBuild", "构筑", !this.movement);
        this.buttons.expEnemyBlocking.mouseEnabled = !this.movement;
        this.renderMapBatchControls(c, s, batch, batches);
        if (!this.movement && this.selectedNode === s.node && current.kind !== "transit" && points.has(s.node)) {
            const n = current, used = s.map.used.includes(n.id);
            const source = s.map.sources.find(box => box.node === n.id);
            const enemy = isBattleNode(n) && !s.map.cleared.includes(n.id);
            const fightCost = n.kind === "boss" ? c.rules.bossCost : n.kind === "elite" ? c.rules.eliteCost : c.rules.normalCost;
            const tired = enemy && s.stamina! < fightCost;
            const searched = !!source && source.revealed === source.entries.length;
            const uncollected = s.items.some(item => item.location.space === "source" && item.location.node === n.id);
            const action = used ? "已使用" : enemy ? "开战" :
                source?.opened ? searched ? "查看物品" : "查看来源" : source || n.kind === "search" ? "搜索" :
                    n.kind === "extract" ? "安全撤离" : n.kind === "recovery" ? "休息" :
                        n.kind === "borrow" ? "借法" : n.kind === "insight" ? "悟道" : "已在此处";
            const title = enemy ? ({ normal: "普通敌人", elite: "精英敌人", boss: "首领" })[n.kind] :
                source && isBattleNode(n) ? "战后掉落" : n.kind === "recovery" ? "恢复点" : n.kind === "extract" ? "撤离点" : n.name;
            const context = this.expeditionNodes.expContextBackground;
            this.mapAreas.nodeActionArea.visible = true;
            context.visible = true;
            const contextIcon = this.expeditionNodes.expContextIcon as Laya.GImage;
            contextIcon.src = (this.part(`expNode${n.id}`, "Icon") as Laya.GImage).src
                .replace("/expeditionNodes/", "/expeditionNodes/clean/");
            contextIcon.visible = true;
            this.styleNodeIcon(contextIcon, isBattleNode(n) && s.map.cleared.includes(n.id),
                !!source && source.revealed === source.entries.length);
            this.mapLabel("expContextTitle", title);
            this.mapLabel("expContextStatus", enemy ? tired ? `体力不足 · 需${fightCost}` : `阻路 · 开战需${fightCost}体力` :
                source ? searched ? uncollected ? "已搜完 · 有物品" : "已搜索完毕" : source.opened ? "搜索已暂停" : "尚未搜索" :
                    used ? "已使用" : n.kind === "recovery" ? recovered.hp || recovered.mp ?
                        `生命+${this.format(recovered.hp)}  灵力+${this.format(recovered.mp)}` : "生命灵力已满" :
                        n.kind === "extract" ? "携带物品可带出" : n.kind === "start" ? "入境处" : "尚未使用");
            this.labels.expContextStatus.color = tired ? "#efb7a5" : used || searched ? "#b8dbc6" :
                n.kind === "extract" ? "#b7ded9" : "#e3e5d7";
            this.mapAction("expUse", action, reach.has(n.id) && !used && !tired && (
                (n.kind !== "recovery" || !!recovered.hp || !!recovered.mp) &&
                (!!source || !["start", "transit"].includes(n.kind))));
        }
        this.mapAction("expAbandon", "放弃本局");
    }
    private renderMapCard(n: ExpeditionState["map"]["nodes"][number], s: ExpeditionState,
        reach: Set<number>, point: MapPoint): void {
        const key = `expNode${n.id}`, root = this.expeditionNodes[key], image = this.part(key, "Icon") as Laya.GImage;
        const label = this.part(key, "Text") as Laya.GTextField, skin = this.part(key, "Skin") as Laya.GImage;
        const cleared = isBattleNode(n) && s.map.cleared.includes(n.id);
        const source = s.map.sources.find(box => box.node === n.id);
        const explored = !!source && source.revealed === source.entries.length;
        const selected = n.id === s.node || n.id === this.selectedNode;
        const disabled = !reach.has(n.id) && n.id !== s.node;
        const border = selected ? "#ffe19a" : n.kind === "boss" ? "#d99aee" : n.kind === "elite" ? "#b98ae3" : "#d2ac67";
        const fill = selected ? "#3d3022" : disabled ? "#1b2220" : "#17211e";
        const viewingPast = this.mapBatchIndex < this.mapBatchForNode(s, s.node);
        this.button(key, n.name, point.x - MAP_CARD_WIDTH / 2, point.y - MAP_CARD_HEIGHT / 2,
            MAP_CARD_WIDTH, MAP_CARD_HEIGHT, !disabled && !viewingPast && !this.movement, selected);
        root.graphics.clear();
        root.graphics.drawRect(0, 0, MAP_CARD_WIDTH, MAP_CARD_HEIGHT, fill, border, selected ? 4 : 2);
        root.graphics.drawRect(6, 6, MAP_CARD_IMAGE_SIZE + 8, MAP_CARD_HEIGHT - 12, "rgba(8,12,12,0.78)");
        if (skin) skin.visible = false;
        if (image) {
            const art = n.kind === "search" ? n.icon! : ({
                normal: "enemy-normal", elite: "enemy-elite", boss: "enemy-boss", borrow: "borrow", insight: "insight",
                extract: "extract", recovery: "recovery", start: "start", transit: "transit"
            } as Record<string, string>)[n.kind];
            image.src = `ui/image/expeditionNodes/node-${art}.png`;
            image.visible = true; image.pos(10, 12); image.size(MAP_CARD_IMAGE_SIZE, MAP_CARD_IMAGE_SIZE);
            this.styleNodeIcon(image, cleared, explored);
            image.alpha = disabled ? 0.55 : 1;
        }
        if (label) {
            label.visible = true; label.pos(90, 10);
            label.size(MAP_CARD_WIDTH - 100, MAP_CARD_HEIGHT - 20);
            label.fontSize = 18; label.color = selected ? "#ffe6a6" : disabled ? "#9aa59e" : "#f2e9d5";
            label.align = "center"; label.valign = "middle"; label.wordWrap = true; label.overflow = "shrink";
            label.text = `${n.name}\n\n${this.mapCardStatus(n, s)}`;
        }
        const done = this.expeditionNodes[`img_expDone${n.id}`];
        if (done) { done.visible = cleared || explored || s.map.used.includes(n.id); done.pos(62, 4); }
    }
    private mapCardStatus(n: ExpeditionState["map"]["nodes"][number], s: ExpeditionState): string {
        const source = s.map.sources.find(box => box.node === n.id);
        if (n.id === s.node) return "当前位置";
        if (isBattleNode(n)) return s.map.cleared.includes(n.id) ? "已击败" : "战斗节点";
        if (source && source.revealed < source.entries.length) return "可搜索";
        if (s.map.used.includes(n.id) || source && source.revealed === source.entries.length) return "已处理";
        if (n.kind === "extract") return "撤离点";
        if (n.kind === "start") return "已通过";
        return n.kind === "transit" ? "通路" : n.kind === "search" ? "尚未搜索" : "待处理";
    }
    private renderMapBatchControls(c: ExpeditionConfig, s: ExpeditionState, batch: MapBatch, batches: MapBatch[]): void {
        this.mapAction("btn_map_prev", "上一批 · 查看", !this.movement);
        this.mapAction("btn_map_next", "下一批", !this.movement);
        this.buttons.btn_map_prev.visible = batch.index > 0;
        this.buttons.btn_map_next.visible = this.canViewNextBatch(c, s, batch, batches);
        this.mapLabel("txt_map_batch", `第 ${batch.index + 1} / ${batches.length} 批 · ${batch.nodeIds.length} 个节点`);
    }
    private beginMovement(path: number[], points: Map<number, MapPoint>): void {
        const route: MapPoint[] = [points.get(path[0])!];
        for (let i = 1; i < path.length; i++) {
            const edge = this.mapRoutes.get(`${path[i - 1]}:${path[i]}`) ||
                [points.get(path[i - 1])!, points.get(path[i])!];
            route.push(...edge.slice(1));
        }
        const lengths = route.map((p, i) => i ? Math.hypot(p.x - route[i - 1].x, p.y - route[i - 1].y) : 0);
        const total = lengths.reduce((sum, n) => sum + n, 0);
        if (total < 1) return;
        this.scroller.cancelDragging();
        this.movement = {
            points: route, lengths, total, startedAt: performance.now(),
            duration: Math.min(1000, Math.max(360, total / 1.4))
        };
        Laya.timer.frameLoop(1, this, this.movementTick);
    }
    private positionMovement(now: number): boolean {
        const m = this.movement!;
        const t = Math.min(1, Math.max(0, (now - m.startedAt) / m.duration)), ease = t * t * (3 - 2 * t);
        let distance = m.total * ease, p = m.points[0];
        for (let i = 1; i < m.points.length; i++) {
            const length = m.lengths[i];
            if (distance <= length && length > 0) {
                const from = m.points[i - 1], to = m.points[i], ratio = distance / length;
                p = { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
                break;
            }
            distance -= length; p = m.points[i];
        }
        this.expeditionNodes.expPlayer.pos(p.x - PLAYER_MARKER_SIZE / 2, p.y - PLAYER_MARKER_OFFSET);
        return t === 1;
    }
    private movementTick(): void {
        if (!this.movement) return;
        if (!this.mapOpen || !this.expeditionNodes.expeditionRoot.visible || this.expedition.inventory?.phase !== "active") {
            this.movement = null; Laya.timer.clear(this, this.movementTick); return;
        }
        if (this.positionMovement(performance.now())) {
            this.movement = null; Laya.timer.clear(this, this.movementTick); this.refresh();
        }
    }
    private renderMapConnections(points: Map<number, MapPoint>, edges: number[][], reach: Set<number>,
        batch: MapBatch, allPositions: Map<number, MapPoint>): void {
        this.mapRoutes.clear();
        const lines = this.expeditionNodes.expLines;
        if (!lines) return;
        lines.visible = true; lines.graphics.clear();
        const rectangles = [...points.values()].map(p => [
            p.x - MAP_CARD_WIDTH / 2 - 2, p.y - MAP_CARD_HEIGHT / 2 - 2,
            p.x + MAP_CARD_WIDTH / 2 + 2, p.y + MAP_CARD_HEIGHT / 2 + 2
        ]);
        const interval = (p: MapPoint, q: MapPoint, box: number[]) => {
            let low = 0, high = 1;
            for (const [start, delta, min, max] of [[p.x, q.x - p.x, box[0], box[2]], [p.y, q.y - p.y, box[1], box[3]]]) {
                if (delta === 0) { if (start <= min || start >= max) return null; }
                else {
                    const a = (min - start) / delta, b = (max - start) / delta;
                    low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b));
                }
            }
            return low < high ? [low, high] : null;
        };
        const trimAndDraw = (p: MapPoint, q: MapPoint, active: boolean) => {
            const hidden = rectangles.map(box => interval(p, q, box)).filter((v): v is number[] => !!v)
                .sort((a, b) => a[0] - b[0]);
            const at = (t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
            let cursor = 0;
            for (const [low, high] of hidden) {
                if (low > cursor) this.dashedRoute(lines.graphics, [at(cursor), at(low)], active);
                cursor = Math.max(cursor, high);
            }
            if (cursor < 1) this.dashedRoute(lines.graphics, [at(cursor), q], active);
        };
        const current = this.expedition.inventory!.node;
        for (const [a, b] of edges) {
            const visibleA = points.get(a), visibleB = points.get(b);
            if (!visibleA && !visibleB) continue;
            const nodeA = allPositions.get(a), nodeB = allPositions.get(b);
            if (!nodeA || !nodeB) continue;
            const active = !this.movement && !this.pendingPath && ((a === current && reach.has(b)) || (b === current && reach.has(a)));
            if (visibleA && visibleB) {
                this.mapRoutes.set(`${a}:${b}`, [visibleA, visibleB]);
                this.mapRoutes.set(`${b}:${a}`, [visibleB, visibleA]);
                trimAndDraw(visibleA, visibleB, active);
                continue;
            }
            const visibleId = visibleA ? a : b, visible = visibleA || visibleB!;
            const hiddenId = visibleA ? b : a;
            const hiddenNode = this.expedition.inventory!.map.nodes.find(n => n.id === hiddenId)!;
            const boundaryX = hiddenNode.x < batch.startX ? 0 : lines.width;
            trimAndDraw(visible, { x: boundaryX, y: visible.y }, active);
            const anchorY = Math.max(18, Math.min(lines.height - 18, visible.y));
            lines.graphics.drawCircle(boundaryX < lines.width / 2 ? 10 : lines.width - 10, anchorY, 5, "#d2ac67");
            if (visibleId === current) lines.graphics.drawCircle(boundaryX < lines.width / 2 ? 10 : lines.width - 10, anchorY, 10, "#ffe19a", null, 2);
        }
    }
    private dashedRoute(graphics: Laya.Graphics, route: MapPoint[], active: boolean): void {
        const texture = (this.expeditionNodes.mapRouteTexture as Laya.GImage).texture;
        if (!texture) return;
        const dash = 22, gap = 14, period = dash + gap;

        for (let i = 1; i < route.length; i++) {
            const a = route[i - 1], b = route[i], dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
            if (length < 0.0001) continue;
            const reverse = dx < 0 || dx === 0 && dy < 0, start = reverse ? b : a;
            const ux = (reverse ? -dx : dx) / length, uy = (reverse ? -dy : dy) / length;
            const anchor = start.x * ux + start.y * uy;
            for (let offset = 0; offset < length;) {
                const phase = ((anchor + offset) % period + period) % period;
                const step = Math.min(length - offset, phase < dash ? dash - phase : period - phase);
                if (step < 0.0001) { offset += 0.0001; continue; }
                if (phase < dash) {
                    const x = start.x + ux * offset, y = start.y + uy * offset;
                    const endX = start.x + ux * (offset + step), endY = start.y + uy * (offset + step);
                    const span = Math.hypot(endX - x, endY - y);
                    const matrix = new Laya.Matrix(ux, uy, -uy, ux, x, y);

                    const draw = (height: number, alpha: number, color: string) =>
                        graphics.drawTexture(texture, -span * 0.14, -height / 2, span * 1.28, height, matrix, alpha, color);

                    draw(active ? 28 : 28, active ? 1 : 1, active ? "#dbdbdbff" : "#9caaa1");
                    draw(active ? 18 : 18, active ? 1 : 1, active ? "#f5ba84ff" : "#d3d3d3ff");
                }
                offset += step;
            }
        }
    }
}
