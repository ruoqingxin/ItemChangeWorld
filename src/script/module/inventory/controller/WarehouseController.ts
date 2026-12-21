import type { UIBaseView } from "../../../games/ui/UIBaseView";
import type { List } from "../../../games/uilib/List";
import type { BuildToken } from "../../build/types/BuildTypes";
import type { ExpeditionRunManager } from "../../expedition/manager/ExpeditionRunManager";
import type { ExpeditionState } from "../../expedition/types/ExpeditionRunTypes";
import { ExpeditionRules } from "../../expedition/utils/ExpeditionRules";
import { InventoryRules as Rules } from "../utils/InventoryRules";
import { InventoryTransferUtils } from "../utils/InventoryTransferUtils";
import { InventoryDragController } from "../ctrl/InventoryDragController";
import { InventoryGridItemCtrl } from "../ctrl/InventoryGridItemCtrl";
import { InventoryItemCtrl } from "../ctrl/InventoryItemCtrl";
import type { InventoryAction, InventoryCommand, InventoryConfig, InventoryItem, InventoryLocation, InventorySpace, InventoryState, InventoryWarehousePlacement } from "../types/InventoryTypes";
import { openSkillBattleScreen, openTalismanAreaScreen } from "../../gameplay/utils/GameplayNavigation";
import { UIManager } from "../../../games/ui/UIManager";
import { showMessageTip } from "../../tips/view/UIMessageTipView";
import { ItemDetailView } from "../view/ItemDetailView";
import { UIAssets, UIColors, UIGrid, UIInventoryStyle } from "../../common/ui/UIStyleTokens";

/** 未揭示物品轮廓使用中性灰白，避开六档品质色；当前搜索目标用纯白呼吸高亮，暂停时压暗停住。 */
const SEARCH_OUTLINE_TEXTURE = "ui/atlas/module/inventory/search-outline.png";
const SEARCH_OUTLINE_IDLE_COLOR = "#b5b1a8";
const SEARCH_OUTLINE_IDLE_ALPHA = 0.82;
const SEARCH_OUTLINE_ACTIVE_COLOR = "#ffffff";
const SEARCH_OUTLINE_PAUSED_ALPHA = 0.5;

type GridName = "safe" | "battle" | "bag" | "source";
type DropTarget = InventoryLocation & {page?: number; talismanSlot?: number};
interface HeldItem {
    uid: string; node: Laya.GWidget; point: Laya.Point; grabX: number; grabY: number; rotated: boolean;
    item: InventoryItem; external: boolean;
    previous: string; token: BuildToken; target: DropTarget | null; command: InventoryCommand | null;
    valid: boolean; error: string; hint?: string;
}

export interface IWarehouseExternalSource {
    refresh(): void;
    itemForNode(key: string): InventoryItem | undefined;
    closeDetail(): void;
    previewDrop(item: InventoryItem, to: InventoryLocation, token: BuildToken): string;
    drop(item: InventoryItem, to: InventoryLocation, token: BuildToken): string;
}

export class WarehouseController {
    readonly pageRole = "inventory";
    readonly nodes: Record<string,Laya.GWidget> = {};
    readonly buttons: Record<string,Laya.GWidget> = {};
    readonly root: Laya.GWidget;
    readonly bagScroller = new Laya.Scroller();
    opened = false;
    inventoryPage = 0;
    visibleItems: InventoryItem[] = [];
    gridItems: InventoryItem[] = [];
    private config: InventoryConfig;
    private state: InventoryState | null;
    private displayState: InventoryState | null;
    private overflow: string[] = [];
    private selected = "";
    private notice = "";
    private held: HeldItem | null = null;
    private readonly drag: InventoryDragController;
    private readonly itemCtrls = new Map<string,InventoryItemCtrl>();
    private readonly itemRotations = new Map<string,boolean>();
    private readonly equipment = new Map<string,InventoryItemCtrl>();
    private readonly captions = new Map<Laya.GWidget,Laya.GTextField>();
    private readonly skins = new Map<Laya.GWidget,Laya.GImage>();
    private readonly pageLocks = new Map<Laya.GWidget,Laya.GImage>();
    private readonly equipmentHints = new Map<string,Laya.GWidget>();
    private readonly controlSkins = new Map<Laya.GWidget,{image:Laya.GImage;family:string}>();
    private pressedControl: Laya.GWidget | null = null;
    private availablePages = 1;
    private floating: InventoryItemCtrl;
    private readonly talismanBoxes: Array<{index: number; root: Laya.GWidget; view: Laya.GWidget; text: Laya.GTextField; ctrl: InventoryItemCtrl}> = [];
    private autoRotateKey = "";
    private presentedRunId = "";
    /** 最近一次 refresh 时存档的 revision，用于发现符箓区域等外部界面提交的改动。 */
    private renderedRevision = Number.NaN;
    private readonly bagScrollBar: Laya.GScrollBar;
    private detailView: ItemDetailView | null = null;
    private readonly safeSpecs = [
        {name:"普通归真匣",cols:2,rows:1},
        {name:"优秀归真匣",cols:2,rows:2},
        {name:"精良归真匣",cols:3,rows:2},
        {name:"稀有归真匣",cols:3,rows:3},
    ];
    private safeIndex = 0;
    private safeDrawerOpen = false;
    /** 逐件搜索表现：未揭示物品的尺寸轮廓层、旋转搜索圈、揭示薄闪；仅行囊预制体注册，其他仓储入口为空时跳过。 */
    private searchOutlineLayer: Laya.GWidget | null = null;
    private searchSpinner: Laya.GWidget | null = null;
    private searchSpinnerArt: Laya.GImage | null = null;
    private searchRevealFx: Laya.GWidget | null = null;
    /** 轮廓节点按物品 UID 复用；searchOutlineFilled 记录已淡入过的 UID，避免普通刷新重播。 */
    private readonly searchOutlines = new Map<string, Laya.GImage>();
    private readonly searchOutlineFilled = new Set<string>();
    private searchOutlineSerial = 0;
    /** 当前正在搜索的物品 UID 与激活时间：先高亮尺寸轮廓，约 140ms 后搜索圈才淡入开始转。 */
    private searchActiveUid = "";
    private searchActiveAt = 0;
    private searchSpinnerOnPage = false;
    private searchSpinAngle = 0;
    private searchFrameAt = 0;
    private searchMotionStarted = false;
    /** 当前来源节点的已见物品集合：只对本次新揭示的物品播放动画，首次展示和旧物品不重播。 */
    private sourceTrackerKey = "";
    private sourceSeenUids = new Set<string>();
    private readonly revealNodes = new Set<Laya.GWidget>();
    /** 揭示动画把轴心临时移到中心，记录最终落点用于动画结束/中断时还原。 */
    private readonly revealOrigins = new Map<Laya.GWidget, { x: number; y: number }>();
    /** 最近一次渲染时来源已揭示件数，用于区分搜索进度检查点与新物品揭示。 */
    private renderedRevealed = -1;
    constructor(view: UIBaseView, readonly inventorySession: ExpeditionRunManager,
        private readonly lists: {safe: List<InventoryGridItemCtrl>; bag: List<InventoryGridItemCtrl>; source: List<InventoryGridItemCtrl>; battle?: List<InventoryGridItemCtrl>},
        private readonly externalSource?: IWarehouseExternalSource) {
        this.root = view.getElement("box_inventory_popup");
        for(const n of view.uiElement.elementMapper.elements)if(n)this.nodes[n.name]=n as Laya.GWidget;
        this.nodes.box_drag_feedback.mouseEnabled=false;
        this.searchOutlineLayer=this.nodes.expUnknownLayer||null;
        this.searchSpinner=this.nodes.expSearchSpinner||null;
        this.searchSpinnerArt=(this.nodes.expSearchSpinnerArt as Laya.GImage)||null;
        this.searchRevealFx=this.nodes.expRevealFx||null;
        for(const list of Object.values(this.lists))if(list)list.setClickListener(this,this.onClickGridCell);
        this.drag = new InventoryDragController(this.root,{
            begin:(key,point)=>this.beginDrag(key,point),move:point=>this.moveDrag(point),
            release:()=>this.releaseDrag(),cancel:()=>this.cancelDrag(),rotate:()=>this.rotateDrag(),
        });
        for(const name of ["btn_take_all","btn_store_all","btn_sell","btn_sort","btn_safe_left","btn_safe_right",
            "btn_safe_open","btn_safe_close","btn_repair_all",
            ...Array.from({length:7},(_,i)=>"expLootPage"+(i+1))]) {
            const node=this.nodes[name];
            if(!node)continue;
            this.buttons[name]=node;
            node.on(Laya.Event.CLICK,this,()=>this.onClick(name));
            if(name.startsWith("expLootPage")){
                const page = name.replace("expLootPage", "");
                const caption = view.getElement<Laya.GTextField>(`expLootPage${page}Text`, false);
                const skin = view.getElement<Laya.GImage>(`expLootPage${page}Skin`, false);
                const lock = view.getElement<Laya.GImage>(`img_page_lock_${page}`, false);
                if (caption) this.captions.set(node, caption);
                if (skin) this.skins.set(node, skin);
                if (lock) this.pageLocks.set(node, lock);
            }
        }
        for(const name of ["invWeapon","invArmor","invAccessory","invContainer"]){
            const node=this.nodes[name],ctrl=new InventoryItemCtrl();
            ctrl.setComponents(node,0);this.equipment.set(name,ctrl);this.bindItem(node);
            const hint = view.getElement<Laya.GWidget>(
                name==="invWeapon"?"img_weapon_hint":name==="invArmor"?"img_armor_hint":name==="invAccessory"?"img_accessory_hint":"img_container_hint", false);
            if (hint) this.equipmentHints.set(name, hint);
        }
        this.bagScroller.direction=Laya.ScrollDirection.Vertical;
        this.bagScroller.barDisplay=Laya.ScrollBarDisplay.Hidden;
        this.bagScroller.touchEffect=Laya.ScrollTouchEffect.Off;
        this.bagScroller.bouncebackEffect=Laya.ScrollBounceBackEffect.Off;
        const bag=this.nodes.bagItemsArea as Laya.GPanel;
        bag.scroller=this.bagScroller;bag.layout.foldInvisibles=true;
        this.bagScrollBar=this.nodes.box_bag_scrollbar as Laya.GScrollBar;
        this.bagScrollBar.setOwner(this.bagScroller,true);
        for(const name of ["btn_close","btn_sell","btn_sort","btn_repair_all","btn_safe_left","btn_safe_right","btn_safe_open","btn_safe_close","btn_take_all","btn_store_all"]){
            const node=this.nodes[name];
            if(!node)continue;
            const family: "button" | "square" | "primary" = name==="btn_safe_left"||name==="btn_safe_right"?"square":
                name==="btn_take_all"||name==="btn_sell"?"primary":"button";
            this.bindControlSkin(node,view.getElement<Laya.GImage>(`img_${name}_skin`, false),family);
        }
        this.bindControlSkin(this.bagScrollBar._gripButton,this.bagScrollBar._gripButton as Laya.GImage,"scroll");
        this.bagScroller.step=UIGrid.cell;
        bag.on(Laya.UIEvent.Scroll,this,this.onBagScroll);
        this.root.on(Laya.Event.RESIZE,this,this.onResize);
        view.view.on(Laya.Event.RESIZE,this,this.onResize);
        this.bindTalismanBoxes();
        const talismanArea = this.nodes.card_talisman || this.nodes.battleItemsArea;
        if (talismanArea) talismanArea.on(Laya.Event.CLICK, this, this.onTalismanBoxClick);
        this.config=inventorySession.config;
    }
    /** 点击符箓匣（含五个装配符槽与匣体）打开符箓区域；坊市入口右侧显示符箓货架。 */
    private onTalismanBoxClick(): void {
        if (this.held || this.drag.suppressClick()) return;
        this.closeDetail();
        openTalismanAreaScreen(this.externalSource ? "market" : "inventory");
    }
    getNode(name: string): Laya.GWidget { return this.nodes[name]; }
    openHubScreen(): void {
        this.notice="";
        const runId=this.inventorySession.inventory?.runId || "";
        if(runId!==this.presentedRunId){
            this.presentedRunId=runId;this.inventoryPage=0;this.selected="";this.safeIndex=0;this.safeDrawerOpen=false;
            this.sourceTrackerKey="";this.sourceSeenUids.clear();
            for(const ctrl of this.itemCtrls.values())ctrl.rootNode.destroy();
            this.itemCtrls.clear();
        }
        this.opened=true;this.resumeSourceSearch();this.refresh();Laya.timer.loop(50,this,this.tick);
        if(!this.searchMotionStarted){
            this.searchMotionStarted=true;
            // 搜索圈逐帧推进，避免 50ms 轮询导致的跳格旋转。
            Laya.timer.frameLoop(1,this,this.updateSearchMotion);
        }
    }
    /** 局内重新打开来源仓库（含读档恢复、看完地图/符箓区域回来）时续上未完成的来源搜索，避免剩余物品无法再搜出。 */
    private resumeSourceSearch(): void {
        const state=this.inventorySession.inventory as ExpeditionState|null;
        if(!state||state.phase!=="active"||state.flow?.phase!=="ready")return;
        const box=ExpeditionRules.source(state);
        if(!box||!box.opened||box.revealed>=box.entries.length||state.interactionSource!==state.node)return;
        try{this.inventorySession.startSearch();}
        catch(error){this.notice=(error as Error).message;}
    }
    resizeTo(_view: Laya.GWidget): void { this.onResize(); }
    suspend(): void {
        this.closeDetail();
        this.releaseControl();this.drag.cancel();this.opened=false;Laya.timer.clearAll(this);
        this.searchMotionStarted=false;
        this.clearSearchMotion();
        try { this.inventorySession.pauseSearch(); } catch { /* 写失败由现有存档入口继续提示。 */ }
    }
    private onResize(): void {
        this.drag.cancel();
        if(this.opened)Laya.timer.callLater(this,this.refresh);
    }
    private tick(): void {
        if(!this.opened||this.held)return;
        try {
            if(this.inventorySession.expire()){openSkillBattleScreen("settlement");return;}
            const wasSearching=this.inventorySession.searching;
            if(wasSearching)this.inventorySession.advanceSearch();
            const searching=this.inventorySession.searching;
            const state=this.inventorySession.inventory;
            const box=state?.phase==="active"?ExpeditionRules.source(state as ExpeditionState):undefined;
            const revealed=box?.revealed??0;
            const revision=this.inventorySession.token.revision;
            const revisionChanged=this.renderedRevision!==revision;
            const searchChanged=wasSearching!==searching||this.renderedRevealed!==revealed;
            if(!revisionChanged&&!searchChanged)return;
            if(revisionChanged&&wasSearching&&!searchChanged){
                // 搜索检查点只推进当前件进度、尚未揭示新物品时，不整页刷新，保持转圈与揭示动效连续。
                this.renderedRevision=revision;
                return;
            }
            this.refresh();
        } catch(e){this.publishNotice((e as Error).message);}
    }
    /** 切换当前搜索目标：先让新目标轮廓亮起，过一小段时间再淡入搜索圈，避免轮廓与转圈同时跳出。 */
    private setSearchTarget(uid: string): void {
        if(uid===this.searchActiveUid)return;
        this.searchActiveUid=uid;
        this.searchActiveAt=performance.now();
        this.searchSpinAngle=0;
        this.searchFrameAt=this.searchActiveAt;
        this.searchSpinnerOnPage=false;
        // 切到已存在的下一件时先暗一下再亮起，避免轮廓瞬间闪白。
        const outline=this.searchOutlines.get(uid);
        if(uid&&outline)outline.alpha=0.35;
        const spinner=this.searchSpinner;
        if(spinner){
            Laya.Tween.clearAll(spinner);
            spinner.alpha=0;spinner.visible=false;
        }
    }
    private hideSearchSpinner(): void {
        this.searchSpinnerOnPage=false;
        const spinner=this.searchSpinner;
        if(!spinner)return;
        Laya.Tween.clearAll(spinner);
        spinner.alpha=0;spinner.visible=false;
    }
    /** 逐帧驱动搜索动效：当前轮廓纯白呼吸、搜索圈按活跃时间连续旋转（暂停即停住），约 140ms 后再淡入搜索圈，先露出尺寸轮廓。 */
    private updateSearchMotion(): void {
        if(!this.opened){this.searchFrameAt=0;return;}
        const now=performance.now();
        const delta=this.searchFrameAt>0?Math.min(100,Math.max(0,now-this.searchFrameAt)):0;
        this.searchFrameAt=now;
        const searching=this.inventorySession.searching;
        const outline=this.searchActiveUid?this.searchOutlines.get(this.searchActiveUid):null;
        if(outline&&outline.visible){
            // 搜索时纯白呼吸；暂停时压暗停住。alpha 从当前值向目标缓动，新出现的轮廓自然淡入。
            const wave=0.5+0.5*Math.cos((now-this.searchActiveAt)*(Math.PI*2/1150));
            const target=searching?0.72+0.28*wave:SEARCH_OUTLINE_PAUSED_ALPHA;
            outline.alpha+=(target-outline.alpha)*Math.min(1,delta/80);
        }
        const spinner=this.searchSpinner;
        if(!spinner)return;
        if(!this.searchActiveUid||!this.searchSpinnerOnPage||!outline||!outline.visible){
            spinner.alpha=0;spinner.visible=false;return;
        }
        if(searching)this.searchSpinAngle=(this.searchSpinAngle+delta*0.22)%360;
        if(this.searchSpinnerArt)this.searchSpinnerArt.rotation=this.searchSpinAngle;
        const fade=Math.max(0,Math.min(1,(now-this.searchActiveAt-140)/150));
        const target=fade<=0?0:fade*fade*(3-2*fade)*(searching?1:0.42);
        if(target<=0&&spinner.alpha<=0.015){
            spinner.alpha=0;spinner.visible=false;return;
        }
        spinner.visible=true;
        spinner.alpha+=(target-spinner.alpha)*Math.min(1,delta/70);
    }
    /** 离开界面或切换来源时收起轮廓、转圈、揭示薄闪和未完成的物品缩放，避免残留补间落到新界面。 */
    private clearSearchMotion(): void {
        this.setSearchTarget("");
        this.hideSearchSpinner();
        this.searchSpinAngle=0;this.searchFrameAt=0;
        for(const node of this.searchOutlines.values()){
            Laya.Tween.clearAll(node);node.removeSelf();
        }
        this.searchOutlines.clear();this.searchOutlineFilled.clear();
        for(const node of this.revealNodes){
            Laya.Tween.clearAll(node);
            const origin=this.revealOrigins.get(node);
            if(origin)node.pos(origin.x,origin.y);
            node.alpha=1;node.scale(1,1);node.pivotX=0;node.pivotY=0;
        }
        this.revealNodes.clear();this.revealOrigins.clear();
        const fx=this.searchRevealFx;
        if(fx){
            Laya.Tween.clearAll(fx);
            fx.visible=false;fx.alpha=1;fx.graphics.clear();
        }
    }
    private label(name: string,value: string): void {
        const n=this.nodes[name] as Laya.GTextField;
        if(!n)return;
        n.text=value;n.visible=true;
    }
    private caption(node: Laya.GWidget,value: string): void {
        const text=this.captions.get(node);
        if (!text) return;
        text.text=value;text.visible=true;
    }
    private enabled(node: Laya.GWidget,value: boolean): void {
        node.mouseEnabled=value;node.alpha=value?1:0.35;
        this.refreshControlSkin(node);
    }
    private bindControlSkin(node: Laya.GWidget,image: Laya.GImage,family: string): void {
        if (!node || !image) return;
        this.controlSkins.set(node,{image,family});
        node.on(Laya.Event.MOUSE_DOWN,this,()=>{
            if(!node.mouseEnabled)return;
            this.releaseControl();this.pressedControl=node;this.refreshControlSkin(node);
            Laya.stage.once(Laya.Event.MOUSE_UP,this,this.releaseControl);
        });
    }
    private releaseControl(): void {
        const node=this.pressedControl;this.pressedControl=null;
        Laya.stage.off(Laya.Event.MOUSE_UP,this,this.releaseControl);
        if(node)this.refreshControlSkin(node);
    }
    private refreshControlSkin(node: Laya.GWidget): void {
        const control=this.controlSkins.get(node);
        if(!control)return;
        const state=control.family!=="scroll"&&!node.mouseEnabled?"disabled":
            this.pressedControl===node?"pressed":"normal";
        control.image.src=control.family==="primary"
            ? state==="normal" ? `${UIAssets.warehouseRoot}page-selected.png`
                : state==="pressed" ? `${UIAssets.warehouseRoot}page-normal.png`
                    : `${UIAssets.warehouseRoot}button-disabled.png`
            : `${UIAssets.warehouseRoot}${control.family}-${state}.png`;
    }
    private onClick(name: string): void {
        if(this.held||this.drag.suppressClick())return;
        this.notice="";
        try {
            const selected=this.selected;
            this.closeDetail();
            if(name==="btn_take_all"||name==="btn_store_all")this.transferAll(name==="btn_take_all");
            else if(name==="btn_sort")this.sortStorage();
            else if(name==="btn_safe_open"){this.safeDrawerOpen=true;}
            else if(name==="btn_safe_close"){this.safeDrawerOpen=false;}
            else if(name==="btn_safe_left"||name==="btn_safe_right"){
                this.safeIndex=Math.max(0,Math.min(this.safeSpecs.length-1,this.safeIndex+(name==="btn_safe_right"?1:-1)));
                this.selected="";
            }
            else if(name==="btn_sell"){
                if(!selected)throw new Error(this.externalSource?"请先选中背包物品":"请先选中仓库物品");
                const item=Rules.item(this.state!,selected);
                if(this.externalSource)
                    this.publishNotice(this.externalSource.drop(Rules.item(this.workingState(),selected),{space:"warehouse"},this.inventorySession.token));
                else this.inventorySession.inventoryCommand({type:"sell",uid:item.uid,from:item.location},this.inventorySession.token);
            }
            else if(name==="btn_repair_all")this.inventorySession.inventoryCommand({type:"repairAll"},this.inventorySession.token);
            else if(name.startsWith("expLootPage")){
                const page=Number(name.slice(11))-1;
                if(page<0||page>=this.availablePages)return;
                this.inventoryPage=page;
            }
        } catch(e){this.publishNotice((e as Error).message);}
        this.refresh();
    }
    private sortStorage(): void {
        this.inventorySession.pauseSearch();
        const state=this.inventorySession.inventory;
        if(!state)return;
        const layout=Rules.sortedStorage(this.config,state,this.inventoryPage);
        const current=state.phase==="active"?Rules.sourcePlacements(this.config,state):Rules.warehousePlacements(this.config,state);
        if(Rules.same(layout,current)){this.publishNotice("当前页已整理");return;}
        this.inventorySession.inventoryCommand({type:"sortStorage",page:this.inventoryPage},this.inventorySession.token);
        this.selected="";
    }
    private transferAll(intoBag: boolean): void {
        this.inventorySession.pauseSearch();
        const snapshot=this.inventorySession.inventory;
        if(!snapshot)return;
        const plan=InventoryTransferUtils.plan(this.config,snapshot,intoBag,this.inventoryPage);
        if(plan.command){
            this.inventorySession.inventoryCommand(plan.command,this.inventorySession.token);
            this.selected="";
        }
        const destination=intoBag?"背包":snapshot.phase==="active"?"来源仓库":"仓库";
        this.notice=plan.moved?`已移入${destination} ${plan.moved} 件`:"没有可转移的物品";
        if(plan.remaining)this.notice+=`，剩余 ${plan.remaining} 件（${plan.reason}）`;
        showMessageTip(this.notice);
    }
    private onClickGridCell(_index: number,_ctrl: InventoryGridItemCtrl): void {
        if(!this.held&&!this.drag.suppressClick()){this.closeDetail();this.refresh();}
    }
    private setupGrid(name: GridName,cols: number,count: number): void {
        const list=this.lists[name];
        if(!list)return;
        const node=list.rootNode;
        node.layout.type=Laya.LayoutType.FlowX;node.layout.columns=cols;
        node.layout.columnGap=UIGrid.gap;node.layout.rowGap=UIGrid.gap;
        node.size(cols*UIGrid.cell-UIGrid.gap,Math.max(0,Math.ceil(count/cols)*UIGrid.cell-UIGrid.gap));
        const prefix=name==="source"?"invSourceCell":`invCell_${name}_`;
        for(const key of Object.keys(this.nodes))if(key.startsWith(prefix))delete this.nodes[key];
        const changed=list.arrayLen!==count;
        if(changed)list.array=Array.from({length:count},(_,i)=>({
            name:prefix+i,skin:"ui/atlas/module/warehouse/graphite/cell.png",
        }));
        node.layout.refresh(true);
        for(let i=0;i<node.numChildren;i++){
            const cell=list.getChildNode(i);
            if(!cell.name.startsWith(prefix))continue;
            this.nodes[cell.name]=cell;
        }
    }
    refresh(): void {
        const save=this.inventorySession.archive;
        this.state=save?.state||null;this.config=save?.config||this.config;
        const currentBox=this.state?.phase==="active"?ExpeditionRules.source(this.state as ExpeditionState):undefined;
        this.renderedRevealed=currentBox?.revealed??0;
        const projection=this.state&&Rules.bagProjection(this.config,this.state);
        this.displayState=projection?.state||null;this.overflow=projection?.overflow||[];
        const safeSpec=this.safeSpecs[this.safeIndex],capacity=this.state?Rules.bagCapacity(this.config,this.state):0;
        this.setupGrid("safe",safeSpec.cols,safeSpec.cols*safeSpec.rows);
        if(this.lists.battle)this.setupGrid("battle",5,5);
        this.setupGrid("bag",Rules.BAG_COLUMNS,capacity);this.setupGrid("source",8,56);
        const safe=this.nodes.box_safe_content,safeList=this.lists.safe.rootNode;
        safeList.pos((safe.width-safeList.width)/2,(safe.height-safeList.height)/2);
        safeList.alpha=this.safeIndex===0?1:0.4;
        const safeLock=this.nodes.img_safe_lock;
        safeLock.visible=this.safeIndex!==0;
        safeLock.pos((safe.width-safeLock.width)/2,(safe.height-safeLock.height)/2);
        this.label("invSafeTitle",safeSpec.name);
        this.label("txt_safe_size",`${safeSpec.cols} × ${safeSpec.rows}`);
        this.label("txt_safe_page",`${this.safeIndex+1} / ${this.safeSpecs.length}`);
        this.label("txt_btn_safe_open",`${safeSpec.name.replace("归真匣","")} ${safeSpec.cols}×${safeSpec.rows}`);
        if(this.nodes.box_safe_drawer)this.nodes.box_safe_drawer.visible=this.safeDrawerOpen;
        this.enabled(this.nodes.btn_safe_open,this.safeDrawerOpen||!this.held);
        this.enabled(this.nodes.btn_safe_left,this.safeIndex>0&&!this.held);
        this.enabled(this.nodes.btn_safe_right,this.safeIndex<this.safeSpecs.length-1&&!this.held);
        this.refreshHeader();
        this.refreshRole();
        if(this.lists.battle&&this.nodes.box_battle_content){
            const battle=this.nodes.box_battle_content,battleList=this.lists.battle.rootNode;
            battleList.pos((battle.width-battleList.width)/2,(battle.height-battleList.height)/2);
            this.label("invBattleTitle","斗法匣");
        }
        this.refreshWeight();
        this.nodes.img_bag_empty.visible=capacity===0;
        this.nodes.bagItemsArea.visible=capacity>0;
        this.label("invSourceTitle",this.state?.phase==="active"?"来源仓库":"仓库");
        const equippedCount=this.state?.items.filter(i=>["weapon","armor","accessory"].includes(i.location.space)).length??0;
        this.label("txt_equip_readout",`${equippedCount} / 3`);
        const loadout=this.state?Rules.talismanLoadout(this.config,this.state):[null,null,null,null,null];
        const talismanCount=loadout.filter(row=>!!row).length;
        this.label("txt_talisman_readout",`装配 ${talismanCount} / 5 · 战中不可补符`);
        const bagUsed=this.state?.items.filter(i=>i.location.space==="bag").length??0;
        const selectedItem=this.selected&&this.state?this.state.items.find(i=>i.uid===this.selected):undefined;
        this.label("txt_bag_readout",selectedItem?`已选 ${Rules.template(this.config,selectedItem).name}`:`容量 ${bagUsed} / ${capacity}`);
        for(const key of Object.keys(this.nodes))if(/^inv(?:Item|List)\d+$/.test(key)){
            delete this.nodes[key];delete this.buttons[key];
        }
        for(const ctrl of this.itemCtrls.values())ctrl.rootNode.visible=false;
        this.itemRotations.clear();
        this.renderEquipment();
        this.renderCarried();
        this.renderTalismans();
        if(this.externalSource){
            this.visibleItems=[];
            this.setSearchTarget("");
            this.hideSearchSpinner();
            for(const node of this.searchOutlines.values()){Laya.Tween.clearAll(node);node.visible=false;}
            this.externalSource.refresh();
        }else this.renderSource();
        this.updateNotice();
        (this.nodes.bagItemsArea as Laya.GPanel).layout.refresh(true);
        this.refreshScroll();
        if(this.held)this.renderHeld();
        this.renderedRevision=this.inventorySession.token.revision;
    }
    private refreshHeader(): void {
        const state=this.state,wish=state?.wish??0;
        this.label("txt_wish_amount",String(wish));
        this.label("txt_page_context",this.externalSource?`持有愿力 ${wish}`:this.batchContext(state));
    }
    /** 页头上下文：与地图 5 列一批同规则，显示当前节点所在批次。 */
    private batchContext(state: InventoryState | null): string {
        const map=(state as ExpeditionState|null)?.map;
        const nodes=map?.nodes??[];
        if(!state||!nodes.length)return state?.phase==="active"?"秘境中":"整备中";
        const xs=[...new Set(nodes.map(n=>n.x))].sort((a,b)=>a-b);
        const batches: number[][]=[];
        for(let cursor=0;cursor<xs.length;){
            const end=xs[cursor]+4,group:number[]=[];
            while(cursor<xs.length&&xs[cursor]<=end)group.push(xs[cursor++]);
            batches.push(group);
        }
        const node=nodes.find(n=>n.id===state.node)??nodes[0];
        const index=Math.max(0,batches.findIndex(group=>group.includes(node.x)));
        return `${state.phase==="active"?"秘境中":"整备中"} · 第 ${index+1} / ${batches.length} 批`;
    }
    private refreshRole(): void {
        if(!this.state)return;
        const stats=Rules.stats(this.config,this.state),state=this.state;
        this.label("txt_role_atk",`攻 ${stats.a}`);
        this.label("txt_role_armor",`甲 ${stats.armor}`);
        this.label("txt_role_speed",`速 ${stats.speed}`);
        this.label("txt_role_hp",`${state.hp}/${stats.hp}`);
        this.label("txt_role_mp",`${state.mp}/${stats.mp}`);
        const hpFill=this.nodes.img_role_hp_fill,mpFill=this.nodes.img_role_mp_fill;
        if(hpFill)hpFill.width=Math.round(76*Math.max(0,Math.min(1,stats.hp>0?state.hp/stats.hp:0)));
        if(mpFill)mpFill.width=Math.round(76*Math.max(0,Math.min(1,stats.mp>0?state.mp/stats.mp:0)));
    }
    private refreshWeight(): void {
        const weight=this.state?Rules.weight(this.config,this.state):null;
        this.label("txt_weight_value",weight?String(weight.current):"0");
        this.label("txt_weight_limit",weight?`/ ${weight.limit}`:"/ 0");
        const fill=this.nodes.img_weight_fill;
        if(fill){
            const ratio=weight&&weight.limit>0?Math.max(0,Math.min(1,weight.current/weight.limit)):0;
            fill.width=Math.round(102*ratio);fill.visible=ratio>0;
        }
        const container=this.state?.items.find(i=>i.location.space==="container");
        if(!container){this.label("txt_weight_cap","未装备纳虚器");return;}
        const t=Rules.template(this.config,container),capacity=this.state?Rules.bagCapacity(this.config,this.state):0;
        this.label("txt_weight_cap",`${t.name} · 容量 ${capacity}`);
    }
    private renderEquipment(): void {
        for(const [space,name] of [["weapon","invWeapon"],["armor","invArmor"],["accessory","invAccessory"],["container","invContainer"]] as const){
            const item=this.state?.items.find(i=>i.location.space===space),ctrl=this.equipment.get(name)!;
            const hint = this.equipmentHints.get(name);
            if (hint) hint.visible=!item;
            const empty=this.nodes[`txt_${name[3].toLowerCase()}${name.slice(4)}_empty`];
            if (empty) empty.visible=!item;
            if(!item){ctrl.clear();continue;}
            const t=Rules.template(this.config,item);
            ctrl.update({template:t,width:110,height:space==="weapon"||space==="armor"?166:110,rotated:false,selected:this.selected===item.uid},0);
            this.itemRotations.set(item.uid,false);
        }
    }
    private createItem(): InventoryItemCtrl {
        const prefab=Laya.loader.getRes("ui/prefab/common/inventory/InventoryItem.lh") as Laya.Prefab;
        const ctrl=new InventoryItemCtrl();ctrl.setComponents(prefab.create() as Laya.GWidget,0);
        return ctrl;
    }
    private renderItem(item: InventoryItem,name: string,parent: Laya.GWidget,x: number,y: number,rotated: boolean): void {
        let ctrl=this.itemCtrls.get(item.uid);
        if(!ctrl){ctrl=this.createItem();this.itemCtrls.set(item.uid,ctrl);this.bindItem(ctrl.rootNode);}
        const node=ctrl.rootNode;
        // 收干净上一位动画状态，揭示动效只由本次 renderSource 按需重新播放。
        Laya.Tween.clearAll(node);this.revealNodes.delete(node);this.revealOrigins.delete(node);
        node.alpha=1;node.scale(1,1);node.pivotX=0;node.pivotY=0;
        node.name=name;this.nodes[name]=node;this.buttons[name]=node;
        if(node.parent!==parent)parent.addChild(node);
        const t=Rules.template(this.config,item),[w,h]=Rules.dimensions(t,{space:"bag",rotated});
        ctrl.update({template:t,width:w*UIGrid.cell-UIGrid.gap,height:h*UIGrid.cell-UIGrid.gap,rotated,selected:this.selected===item.uid},0);
        node.pos(x,y);this.itemRotations.set(item.uid,rotated);
    }
    private renderCarried(): void {
        const state=this.displayState;
        const spaces=this.lists.battle?["battle","safe","bag"]:["safe","bag"];
        this.gridItems=state?.items.filter(i=>spaces.includes(i.location.space)&&
            (i.location.space!=="safe"||this.safeIndex===0))||[];
        for(const [i,item] of this.gridItems.entries()){
            const space=item.location.space as "safe"|"battle"|"bag",list=this.lists[space];
            const parent=space==="bag"?this.nodes.bagItemsArea:space==="safe"?this.nodes.box_safe_content:this.nodes.box_battle_content;
            if(!list||!parent)continue;
            const grid=list.rootNode;
            this.renderItem(item,"invItem"+i,parent,grid.x+item.location.x!*UIGrid.cell,grid.y+item.location.y!*UIGrid.cell,!!item.location.rotated);
        }
    }
    private renderSource(): void {
        const state=this.state,active=state?.phase==="active",space=active?"source":"warehouse";
        const items=state?.items.filter(i=>i.location.space===space&&(!active||i.location.node===state.node))||[];
        const slots=state?(active?Rules.sourcePlacements(this.config,state):Rules.warehousePlacements(this.config,state)):[];
        const pages=active?this.config.weight.sourcePages:Math.max(1,...slots.map(s=>s.page+1));
        this.availablePages=pages;
        this.inventoryPage=Math.min(this.inventoryPage,pages-1);
        const byUid=new Map(items.map(i=>[i.uid,i]));
        const visible=slots.filter(s=>s.page===this.inventoryPage&&byUid.has(s.uid)&&(!active||state.interactionSource===state.node));
        this.visibleItems=visible.map(s=>byUid.get(s.uid)!);
        this.label("txt_source_tag",`共 ${pages} 批`);
        const box=active?ExpeditionRules.source(state as ExpeditionState):undefined;
        const interacting=!!active&&!!box&&box.opened&&state!.interactionSource===state!.node&&state!.flow?.phase==="ready";
        const searchingPending=interacting&&box!.revealed<box!.entries.length;
        const pageSlots=slots.filter(s=>s.page===this.inventoryPage);
        const entriesByUid=new Map<string,InventoryItem>();
        if(active&&box)for(const entry of box.entries)entriesByUid.set(entry.uid,entry);
        const activeEntry=searchingPending?entriesByUid.get(box!.entries[box!.revealed].uid):undefined;
        const activeSlot=activeEntry?pageSlots.find(s=>s.uid===activeEntry.uid):undefined;
        this.setSearchTarget(activeEntry?activeEntry.uid:"");
        // 先铺未揭示物品的尺寸轮廓，再叠已揭示物品与搜索圈；物品格子始终盖在轮廓层之上。
        const unknownEntries=searchingPending?pageSlots.filter(s=>!byUid.has(s.uid))
            .map(slot=>({item:entriesByUid.get(slot.uid),slot})).filter((entry):entry is {item:InventoryItem;slot:InventoryWarehousePlacement}=>!!entry.item):[];
        this.renderSearchOutlines(unknownEntries,activeEntry?.uid||"");
        const newlyRevealed=this.collectNewReveals(active?state as ExpeditionState:null,items);
        visible.forEach((slot,index)=>{
            const item=byUid.get(slot.uid)!;
            this.renderItem(item,"invList"+index,this.nodes.sourceItemsArea,
                slot.x*UIGrid.cell,slot.y*UIGrid.cell,slot.rotated);
            if(newlyRevealed.has(item.uid))this.playReveal(this.nodes["invList"+index],slot);
        });
        this.layoutSearchSpinner(activeEntry&&activeSlot?{item:activeEntry,slot:activeSlot}:null);
        for(let i=1;i<=7;i++){
            const button=this.nodes["expLootPage"+i],locked=i>pages;button.visible=true;
            this.caption(button,String(i));
            const caption=this.captions.get(button);
            if (caption) {
                caption.visible=!locked;caption.bold=i===this.inventoryPage+1;
                caption.color=i===this.inventoryPage+1?UIInventoryStyle.selectedText:UIInventoryStyle.mutedText;
            }
            button.mouseEnabled=!locked&&!this.held;button.alpha=this.held?0.6:1;
            const lock=this.pageLocks.get(button);
            if(lock)lock.visible=locked;
            const skin=this.skins.get(button);
            if (skin) {
                skin.alpha=1;
                skin.src=`ui/atlas/module/warehouse/graphite/page-${locked?"locked":i===this.inventoryPage+1?"selected":"normal"}.png`;
                skin.color="#ffffff";
            }
        }
    }
    /**
     * 把当前页所有未揭示物品按其实际占格画成尺寸轮廓：只露格数与横竖，不露名称、品质、图标。
     * 轮廓节点复用；首次出现按扫描顺序轻微错峰淡入，当前目标或空间不足时只做高亮切换。
     */
    /** 尺寸轮廓使用专用中性线框贴图：九宫格缩放保持圆角与描边，只由节点颜色着色，不露品质信息。 */
    private createSearchOutline(): Laya.GImage {
        const src=SEARCH_OUTLINE_TEXTURE,node=new Laya.GImage();
        node.autoSize=false;node.mouseEnabled=false;
        node.on(Laya.Event.LOADED,this,()=>{
            if(node.destroyed)return;
            this.applyOutlineGrid(node,src);
        });
        node.src=src;
        this.applyOutlineGrid(node,src);
        return node;
    }
    private applyOutlineGrid(node: Laya.GImage,src: string): void {
        const texture=Laya.loader.getRes(src) as Laya.Texture;
        if(!texture)return;
        if(texture._sizeGrid?.join(",")!=="8,8,8,8,0")texture._sizeGrid=[8,8,8,8,0];
        if(node.graphics.cmds.some(cmd=>cmd.cmdID===Laya.Draw9GridTextureCmd.ID))return;
        const current=node.src;node.src="";node.src=current;
    }
    private renderSearchOutlines(entries: Array<{item:InventoryItem;slot:InventoryWarehousePlacement}>, activeUid: string): void {
        const layer=this.searchOutlineLayer,keep=new Set<string>();
        if(layer){
            for(const [order,{item,slot}] of entries.entries()){
                keep.add(item.uid);
                let node=this.searchOutlines.get(item.uid);
                if(!node){
                    node=this.createSearchOutline();
                    node.name=`img_searchOutline${this.searchOutlineSerial++}`;
                    node.visible=true;node.mouseEnabled=false;
                    layer.addChild(node);
                    this.searchOutlines.set(item.uid,node);
                }
                const [w,h]=Rules.dimensions(Rules.template(this.config,item),{space:"source",rotated:slot.rotated});
                const active=item.uid===activeUid;
                Laya.Tween.clearAll(node);
                node.pos(slot.x*UIGrid.cell,slot.y*UIGrid.cell);
                node.size(w*UIGrid.cell-UIGrid.gap,h*UIGrid.cell-UIGrid.gap);
                node.visible=true;
                node.color=active?SEARCH_OUTLINE_ACTIVE_COLOR:SEARCH_OUTLINE_IDLE_COLOR;
                if(!this.searchOutlineFilled.has(item.uid)){
                    this.searchOutlineFilled.add(item.uid);
                    node.alpha=0;
                    if(!active)Laya.Tween.to(node,{alpha:SEARCH_OUTLINE_IDLE_ALPHA},160,Laya.Ease.quadOut,null,Math.min(order,10)*18);
                }else if(!active)node.alpha=SEARCH_OUTLINE_IDLE_ALPHA;
            }
        }
        for(const [uid,node] of this.searchOutlines){
            if(keep.has(uid))continue;
            Laya.Tween.clearAll(node);node.visible=false;
        }
    }
    /** 搜索圈居中在当前搜索目标的尺寸轮廓内；目标不在当前页时收起，并把圈与揭示薄闪提到物品节点之上。 */
    private layoutSearchSpinner(entry: {item:InventoryItem;slot:InventoryWarehousePlacement}|null): void {
        const spinner=this.searchSpinner;
        if(!spinner)return;
        if(!entry){this.hideSearchSpinner();return;}
        const [w,h]=Rules.dimensions(Rules.template(this.config,entry.item),{space:"source",rotated:entry.slot.rotated});
        const width=w*UIGrid.cell-UIGrid.gap,height=h*UIGrid.cell-UIGrid.gap;
        spinner.pos(entry.slot.x*UIGrid.cell+(width-spinner.width)/2,
            entry.slot.y*UIGrid.cell+(height-spinner.height)/2);
        const parent=spinner.parent;
        if(parent){
            parent.setChildIndex(spinner,parent.numChildren-1);
            const fx=this.searchRevealFx;
            if(fx&&fx.parent===parent)parent.setChildIndex(fx,parent.numChildren-1);
        }
        this.searchSpinnerOnPage=true;
        if(performance.now()-this.searchActiveAt<140){spinner.alpha=0;spinner.visible=false;}
    }
    /** 记录当前来源节点已展示过的物品 UID，只返回本次新揭示的集合；首次进入该节点不重播旧物动画。 */
    private collectNewReveals(state: ExpeditionState|null, items: InventoryItem[]): Set<string> {
        const result=new Set<string>();
        if(!state||state.phase!=="active")return result;
        const key=`${state.runId}:${state.node}`;
        if(this.sourceTrackerKey!==key){
            this.sourceTrackerKey=key;
            this.sourceSeenUids=new Set(items.map(item=>item.uid));
            return result;
        }
        for(const item of items){
            if(this.sourceSeenUids.has(item.uid))continue;
            this.sourceSeenUids.add(item.uid);
            result.add(item.uid);
        }
        return result;
    }
    /** 新揭示物品的入场动效：轻放大淡入，同时叠一圈中性白薄闪并淡出，不遮住网格与后续转圈，也不借用品质色。 */
    private playReveal(node: Laya.GWidget, slot: InventoryWarehousePlacement): void {
        if(!node)return;
        const x=slot.x*UIGrid.cell,y=slot.y*UIGrid.cell,width=node.width,height=node.height;
        Laya.Tween.clearAll(node);
        node.alpha=0;node.pivotX=width/2;node.pivotY=height/2;
        // 轴心移到中心后，落点要同步移到中心保持视觉原位，结束时再还原到格子左上角。
        node.pos(x+width/2,y+height/2);
        node.scale(0.88,0.88);
        this.revealNodes.add(node);this.revealOrigins.set(node,{x,y});
        Laya.Tween.to(node,{alpha:1,scaleX:1,scaleY:1},260,Laya.Ease.quadOut,Laya.Handler.create(this,()=>{
            this.revealNodes.delete(node);this.revealOrigins.delete(node);
            if(node.destroyed)return;
            node.alpha=1;node.pivotX=0;node.pivotY=0;node.scale(1,1);node.pos(x,y);
        }));
        const fx=this.searchRevealFx;
        if(!fx)return;
        Laya.Tween.clearAll(fx);
        if(fx.parent)fx.parent.setChildIndex(fx,fx.parent.numChildren-1);
        fx.pivotX=0;fx.pivotY=0;fx.scale(1,1);
        fx.pos(x,y);fx.size(width,height);fx.alpha=1;fx.visible=true;
        fx.graphics.clear();
        fx.graphics.drawRoundRect(1,1,width-2,height-2,6,6,6,6,"rgba(244,243,238,0.10)","#f2f0e8",1.5);
        Laya.Tween.to(fx,{alpha:0},360,Laya.Ease.quadOut,Laya.Handler.create(this,()=>{
            fx.visible=false;fx.alpha=1;fx.graphics.clear();
        }));
    }
    private closeDetail(): void {
        this.detailView?.close();
        this.detailView=null;
        this.selected="";
    }
    private updateNotice(): void {
        this.label("txt_inventory_feedback",this.inventorySession.error||this.notice||this.searchStatusText()||
            (this.overflow.length?`${this.overflow.length} 件物品需要先取出，再完成八列整理`:""));
        const button=this.nodes.btn_repair_all,price=this.state?Rules.repairCost(this.state):0;
        const repairText=this.nodes.txt_repair_all as Laya.GTextField;
        if(repairText)repairText.text=`修理 · ${price} 愿力`;
        const state=this.state,forge=(state as InventoryState & {map?:{nodes:Array<{id:number;icon?:string}>}})?.map?.nodes.some(n=>n.id===state.node&&n.icon==="forge");
        if(button)this.enabled(button,!!state&&state.flow?.phase!=="battle"&&(state.phase==="preparation"||!!forge)&&price>0&&!this.held);
    }
    /** 来源搜索进行中的底部状态文字；未在搜索或已搜完返回空串，由调用方回退到默认提示。 */
    private searchStatusText(): string {
        const state=this.state;
        if(!state||state.phase!=="active"||!this.inventorySession.searching)return "";
        const box=state.phase==="active"?ExpeditionRules.source(state as ExpeditionState):undefined;
        if(!box||box.revealed>=box.entries.length)return "";
        return `正在搜索… 已找到 ${box.revealed} / ${box.entries.length} 件`;
    }
    showNotice(text: string): void { this.publishNotice(text); }
    /** 动作完成或失败后的一次性提示。拖拽跟随提示仍留在界面上。 */
    private publishNotice(text: string): void {
        this.notice = text || "";
        if (this.notice) showMessageTip(this.notice);
        this.updateNotice();
    }
    closeItemDetail(): void { this.closeDetail(); }
    get dragging(): boolean { return !!this.held||this.drag.suppressClick(); }
    bindSourceItem(node: Laya.GWidget): void {
        node.on(Laya.Event.MOUSE_DOWN,this,(event:Laya.Event)=>this.drag.arm(node.name,event));
    }
    private refreshScroll(): void {
        const content=this.bagScroller.contentHeight,view=this.bagScroller.viewHeight;
        const overflow=content>view+1;
        this.bagScrollBar.setDisplayPerc(content>0?Math.min(1,view/content):1);
        this.bagScrollBar.setScrollPerc(overflow?this.bagScroller.posY/(content-view):0);
        this.bagScrollBar.visible=this.nodes.bagItemsArea.visible;
        this.bagScrollBar.mouseEnabled=overflow&&!this.held;
        this.bagScrollBar.alpha=overflow?1:0.3;
        const editable=!this.held&&this.state?.phase!=="ended"&&this.state?.flow?.phase!=="battle";
        if(this.nodes.btn_take_all)this.enabled(this.nodes.btn_take_all,!!editable&&this.visibleItems.length>0&&
            !!this.state&&Rules.bagCapacity(this.config,this.state)>0);
        if(this.nodes.btn_store_all)this.enabled(this.nodes.btn_store_all,!!editable&&!!this.state?.items.some(i=>i.location.space==="bag"));
        if(this.nodes.btn_sort)this.enabled(this.nodes.btn_sort,!!editable&&this.visibleItems.length>0);
        if(this.nodes.btn_sell)this.enabled(this.nodes.btn_sell,!!editable&&!!this.selected);
    }
    private onBagScroll(): void {
        this.closeDetail();
        this.refreshScroll();
    }
    private bindItem(node: Laya.GWidget): void {
        this.bindSourceItem(node);
        node.on(Laya.Event.CLICK,this,()=>{
            if(this.held||this.drag.suppressClick())return;
            const item=this.itemForNode(node.name);
            if(item){
                this.closeDetail();this.selected=item.uid;this.notice="";this.refresh();
                this.detailView=UIManager.ins().openForm(ItemDetailView,{
                    template:Rules.template(this.config,item),durability:item.durability,
                    equipment:item.equipment,
                    rotated:!!this.itemRotations.get(item.uid),anchor:node,
                    action:this.itemAction(item),
                    perform:()=>this.performItemAction(item),
                    closed:()=>{this.detailView=null;if(this.opened)this.refresh();},
                });
            }
        });
    }
    private itemForNode(name: string): InventoryItem | undefined {
        const space={invWeapon:"weapon",invArmor:"armor",invAccessory:"accessory",invContainer:"container"}[name];
        if(space)return this.state?.items.find(i=>i.location.space===space);
        const talisman=/^invTalismanSlot(\d+)$/.exec(name);
        if(talisman)return this.talismanItem(Number(talisman[1]));
        return /^invList\d+$/.test(name)?this.visibleItems[Number(name.slice(7))]:
            /^invItem\d+$/.test(name)?this.gridItems[Number(name.slice(7))]:undefined;
    }
    private itemAction(item:InventoryItem):string {
        if(!this.state||this.state.phase==="ended"||this.state.flow?.phase==="battle")return "";
        const kind=Rules.template(this.config,item).kind;
        if(Rules.isEquipment(kind)&&!Rules.isEquipment(item.location.space))return "装备";
        if(kind==="container"&&item.location.space!=="container")return "装备";
        if(["hp","mp","mixed","stamina"].includes(kind)&&this.state.phase==="active"&&["battle","bag","safe"].includes(item.location.space))return "使用";
        return "";
    }
    private performItemAction(item:InventoryItem):void {
        try{
            const t=Rules.template(this.config,item);
            const action:InventoryAction=Rules.isEquipment(t.kind)?Rules.equipmentPlan(this.config,this.workingState(),item.uid):
                t.kind==="container"?Rules.containerPlan(this.config,this.workingState(),item.uid):{type:"use",uid:item.uid,from:item.location};
            const touchesBag=action.type==="equipContainer"||action.type==="equipEquipment"&&
                (action.from?.space==="bag"||action.oldTo?.space==="bag");
            this.inventorySession.inventoryCommand(!this.state.bagColumns&&!this.overflow.length&&touchesBag?
                {type:"reflowBag",action}:action,this.inventorySession.token);
            this.notice="";
        }catch(e){this.publishNotice((e as Error).message);}
        this.refresh();
    }
    private workingState(): InventoryState { return this.overflow.length?this.state!:this.displayState!; }
    private beginDrag(key: string,point: Laya.Point): boolean {
        try { this.inventorySession.pauseSearch(); }
        catch(e){this.publishNotice((e as Error).message);return false;}
        if(!this.state||this.state.phase==="ended"||this.state.flow?.phase==="battle")return false;
        const external=this.externalSource?.itemForNode(key);
        const item=external||this.itemForNode(key),node=this.nodes[key];if(!item)return false;
        const origin=this.position(node);
        this.closeDetail();this.externalSource?.closeDetail();
        this.held={uid:item.uid,node,point,grabX:(point.x-origin.x)/node.width,grabY:(point.y-origin.y)/node.height,
            item,external:!!external,
            rotated:!!this.itemRotations.get(item.uid),previous:this.selected,token:this.inventorySession.token,
            target:null,command:null,valid:false,error:""};
        this.selected=item.uid;
        if(!this.floating){this.floating=this.createItem();this.nodes.box_drag_feedback.addChild(this.floating.rootNode);}
        return true;
    }
    position(node: Laya.GWidget): Laya.Point { return this.root.globalToLocal(node.localToGlobal(new Laya.Point())); }
    gridGeometry(space: InventorySpace) {
        const name=space==="warehouse"||space==="source"?"source":space as GridName;
        const list=this.lists[name];
        if(!list)throw new Error("储物格子不存在");
        const grid=list.rootNode;
        const [cols,rows]=name==="source"?[Rules.WAREHOUSE_COLUMNS,Rules.WAREHOUSE_ROWS]:name==="bag"?[Rules.BAG_COLUMNS,Math.ceil(Rules.bagCapacity(this.config,this.displayState!)/Rules.BAG_COLUMNS)]:
            name==="safe"?[this.safeSpecs[this.safeIndex].cols,this.safeSpecs[this.safeIndex].rows]:[5,1];
        return {...this.position(grid),cols,rows,size:UIGrid.cell};
    }
    hitDrag(point: Laya.Point,h: Pick<HeldItem,"uid"|"rotated"|"grabX"|"grabY"> & {item?:InventoryItem}=this.held!): DropTarget | null {
        const item=h.item||Rules.item(this.state!,h.uid),t=Rules.template(this.config,item);
        const [w,height]=Rules.dimensions(t,{space:"bag",rotated:h.rotated});
        // 坊市符箓商品拖到整个符箓匣区域内即可购买并存入符箓区域，不必精确落在符槽上。
        if(this.externalSource&&t.kind==="talisman"){
            const area=this.nodes.battleItemsArea;
            if(area){const p=this.position(area);
                if(point.x>=p.x&&point.x<p.x+area.width&&point.y>=p.y&&point.y<p.y+area.height)return {space:"talisman"};}
        }
        for(const slot of this.talismanBoxes){
            const p=this.position(slot.root);
            if(point.x>=p.x&&point.x<p.x+slot.root.width&&point.y>=p.y&&point.y<p.y+slot.root.height)
                return {space:"talisman",talismanSlot:slot.index};
        }
        for(const space of ["safe","battle","bag","source"] as const){
            if(space==="battle"&&!this.lists.battle)continue;
            if(space==="safe"&&(!this.safeDrawerOpen||this.safeIndex!==0))continue;
            if(space==="bag"){
                const p=this.position(this.nodes.bagItemsArea),v=this.nodes.bagItemsArea;
                if(point.x<p.x||point.x>=p.x+v.width||point.y<p.y||point.y>=p.y+v.height)continue;
            }
            const g=this.gridGeometry(space);
            if(point.x<g.x||point.x>=g.x+g.cols*UIGrid.cell||point.y<g.y||point.y>=g.y+g.rows*UIGrid.cell)continue;
            return {space:space==="source"?(this.state!.phase==="active"?"source":"warehouse"):space,
                ...(space==="source"?{page:this.inventoryPage,...(this.state!.phase==="active"?{node:this.state!.node}:{})}:{}),
                x:Math.round((point.x-g.x-h.grabX*w*UIGrid.cell)/UIGrid.cell),
                y:Math.round((point.y-g.y-h.grabY*height*UIGrid.cell)/UIGrid.cell),rotated:h.rotated};
        }
        // 归真匣抽屉展开时，抽屉区域只接受落进匣格的拖放，不再穿透到被遮住的装备槽。
        if(this.safeDrawerOpen&&this.nodes.box_safe_drawer){
            const drawer=this.nodes.box_safe_drawer,p=this.position(drawer);
            if(point.x>=p.x&&point.x<p.x+drawer.width&&point.y>=p.y&&point.y<p.y+drawer.height)return null;
        }
        for(const [space,name] of [["weapon","invWeapon"],["armor","invArmor"],["accessory","invAccessory"],["container","invContainer"]] as const){
            const node=this.nodes[name],p=this.position(node);
            if(point.x>=p.x&&point.x<p.x+node.width&&point.y>=p.y&&point.y<p.y+node.height)return {space};
        }
        return null;
    }
    private commandFor(h: HeldItem,to: DropTarget): InventoryCommand | null {
        const state=this.workingState(),item=Rules.item(state,h.uid),t=Rules.template(this.config,item);
        if(to.space==="talisman"){
            if(t.kind!=="talisman")throw new Error("符箓匣只收符箓");
            if(to.talismanSlot===undefined)throw new Error("符槽无效");
            if(item.location.space==="talisman"&&(state.talismanSlots??[]).findIndex(id=>id===t.id)===to.talismanSlot)return null;
            return {type:"bindTalisman",slot:to.talismanSlot,uid:item.uid,from:item.location};
        }
        const {space,x,y,rotated,page,node}=to;
        let action: InventoryAction;
        if(Rules.isEquipment(space)){
            if(t.kind==="repair"){
                const target=state.items.find(i=>i.location.space===space);
                if(!target)throw new Error("该部位没有可修理装备");
                action={type:"repair",uid:item.uid,from:item.location,targetUid:target.uid};
            }else{
                if(t.kind!==space)throw new Error("装备部位不匹配");
                if(item.location.space===space)return null;
                action=Rules.equipmentPlan(this.config,state,item.uid);
            }
        } else if(space==="container"){
            if(t.kind!=="container")throw new Error("背包位只能放纳虚器");
            if(item.location.space==="container")return null;
            action=Rules.containerPlan(this.config,state,item.uid);
        } else {
            if(this.overflow.length&&space==="bag")throw new Error("请先取出待整理物品");
            const to:InventoryLocation=space==="warehouse"?{space}:space==="source"?
                {space,node,x,y:y!+page!*7,rotated}:{space,x,y,rotated};
            const warehouseTo=space==="warehouse"?{page:page!,x:x!,y:y!,rotated:!!rotated}:undefined;
            if(item.location.space==="warehouse"&&space==="warehouse")
                action={type:"arrangeWarehouse",uid:item.uid,from:item.location,to:warehouseTo!};
            else if(Rules.isEquipment(item.location.space))action={type:"equipEquipment",slot:item.location.space,uid:null,oldTo:to,...(warehouseTo?{warehouseTo}:{})};
            else if(item.location.space==="container"){
                if(space!==(state.phase==="active"?"source":"warehouse"))throw new Error("背包本体只能卸回当前交互仓库");
                action={...Rules.containerPlan(this.config,state,null),...(warehouseTo?{warehouseTo}:{})};
            } else action={type:"move",move:{uid:item.uid,from:item.location,to},...(warehouseTo?{warehouseTo}:{})};
        }
        const touchesBag=action.type==="equipContainer"||action.type==="move"&&
            (action.move.from.space==="bag"||action.move.to.space==="bag")||action.type==="equipEquipment"&&
            (action.from?.space==="bag"||action.oldTo?.space==="bag");
        return !this.state!.bagColumns&&!this.overflow.length&&touchesBag?{type:"reflowBag",action}:action;
    }
    private moveDrag(point: Laya.Point): void {
        const h=this.held;if(!h)return;
        h.point=point;h.valid=false;h.command=null;h.error="";h.hint="";
        try {
            if(this.inventorySession.expire()){this.drag.cancel();openSkillBattleScreen("settlement");return;}
            h.target=this.hitDrag(point);
            if(!h.target)throw new Error("落点不在储物区域");
            this.previewDrop(h,h.target);
            h.valid=true;
        } catch(e){h.error=(e as Error).message;}
        this.renderHeld();
        const key=h.target?`${h.target.space}:${h.target.x}:${h.target.y}`:"";
        if(key!==this.autoRotateKey){
            Laya.timer.clear(this,this.autoRotate);this.autoRotateKey=key;
            if(!h.valid&&Rules.template(this.config,h.item).rotate)
                Laya.timer.once(400,this,this.autoRotate);
        }
    }
    private autoRotate(): void {
        const h=this.held;if(!h||h.valid)return;
        const next={...h,rotated:!h.rotated,grabX:h.rotated?h.grabY:1-h.grabY,grabY:h.rotated?1-h.grabX:h.grabX};
        try {
            const target=this.hitDrag(h.point,next);if(!target||target.space!==h.target?.space)return;
            this.previewDrop(next,target);
            this.rotateDrag();
        } catch { /* 悬停旋转只在另一方向可放时触发。 */ }
    }
    private rotateDrag(): void {
        const h=this.held;if(!h||!Rules.template(this.config,h.item).rotate)return;
        const oldX=h.grabX;h.grabX=h.rotated?h.grabY:1-h.grabY;h.grabY=h.rotated?1-oldX:oldX;
        h.rotated=!h.rotated;Laya.timer.clear(this,this.autoRotate);this.moveDrag(h.point);
    }
    private renderHeld(): void {
        const h=this.held;if(!h)return;
        h.node.alpha=0.16;
        const t=Rules.template(this.config,h.item),[w,height]=Rules.dimensions(t,{space:"bag",rotated:h.rotated});
        this.floating.update({template:t,width:w*UIGrid.cell-UIGrid.gap,height:height*UIGrid.cell-UIGrid.gap,rotated:h.rotated,
            selected:true,outline:h.valid?UIColors.valid:UIColors.invalid},0);
        this.floating.rootNode.pos(h.point.x-h.grabX*w*UIGrid.cell,h.point.y-h.grabY*height*UIGrid.cell);
        const feedback=this.nodes.box_drag_feedback.graphics;
        feedback.clear();
        const to=h.target;
        if(to?.x!==undefined&&to.y!==undefined&&["bag","safe","battle","warehouse","source"].includes(to.space)){
            const grid=this.gridGeometry(to.space),origin=this.position(this.nodes.box_drag_feedback);
            feedback.drawRoundRect(grid.x-origin.x+to.x*UIGrid.cell+1,grid.y-origin.y+to.y*UIGrid.cell+1,
                w*UIGrid.cell-UIGrid.gap-2,height*UIGrid.cell-UIGrid.gap-2,6,6,6,6,null,h.valid?UIColors.valid:UIColors.invalid,3);
        }
        if(to?.space==="talisman"&&to.talismanSlot!==undefined){
            const slot=this.talismanBoxes.find(row=>row.index===to.talismanSlot),origin=this.position(this.nodes.box_drag_feedback);
            if(slot){
                const p=this.position(slot.root);
                feedback.drawRoundRect(p.x-origin.x+1,p.y-origin.y+1,slot.root.width-2,slot.root.height-2,
                    6,6,6,6,null,h.valid?UIColors.valid:UIColors.invalid,3);
            }
        }else if(to?.space==="talisman"){
            // 坊市符箓商品落在符箓匣任意位置都可直接购入并存入符箓区域，高亮整个符箓匣区域。
            const area=this.nodes.battleItemsArea;
            if(area){
                const p=this.position(area),origin=this.position(this.nodes.box_drag_feedback);
                feedback.drawRoundRect(p.x-origin.x+1,p.y-origin.y+1,area.width-2,area.height-2,
                    8,8,8,8,null,h.valid?UIColors.valid:UIColors.invalid,3);
            }
        }else if(to&&["weapon","armor","accessory","container"].includes(to.space)){
            // 装备栏与容器栏落点同样给出绿/红描边反馈，坊市商品可直接拖入空格购买。
            const name=(to.space==="container"?"invContainer":"inv"+to.space[0].toUpperCase()+to.space.slice(1));
            const node=this.nodes[name];
            if(node){
                const p=this.position(node),origin=this.position(this.nodes.box_drag_feedback);
                feedback.drawRoundRect(p.x-origin.x+1,p.y-origin.y+1,node.width-2,node.height-2,
                    8,8,8,8,null,h.valid?UIColors.valid:UIColors.invalid,3);
            }
        }
        this.notice=h.error||h.hint||"";this.updateNotice();this.refreshScroll();
    }
    private releaseDrag(): void {
        const h=this.held;if(!h)return;
        this.held=null;Laya.timer.clear(this,this.autoRotate);this.autoRotateKey="";
        this.floating.rootNode.visible=false;this.selected=h.previous;
        this.nodes.box_drag_feedback.graphics.clear();
        try {
            if(!h.valid)throw new Error(h.error);
            if(this.isTrade(h,h.target!)){
                this.publishNotice(this.externalSource.drop(h.item,h.target!,h.token));
                this.selected="";
            }else{
                if(h.command){this.inventorySession.inventoryCommand(h.command,h.token);this.selected="";}
                this.notice="";
            }
        } catch(e){this.publishNotice((e as Error).message);}
        this.refresh();
    }
    private isTrade(h: HeldItem,to: DropTarget): boolean {
        return !!this.externalSource&&(h.external||to.space==="warehouse");
    }
    private previewDrop(h: HeldItem,to: DropTarget): void {
        if(this.isTrade(h,to))h.hint=this.externalSource.previewDrop(h.item,to,h.token);
        else{
            h.command=this.commandFor(h,to);
            if(h.command)this.inventorySession.previewMove(h.command,h.token);
        }
    }
    private cancelDrag(): void {
        if(!this.held)return;
        this.selected=this.held.previous;this.held=null;this.autoRotateKey="";
        Laya.timer.clear(this,this.autoRotate);if(this.floating)this.floating.rootNode.visible=false;
        this.nodes.box_drag_feedback.graphics.clear();
        if(this.opened)this.refresh();
    }
    private findDescendant(root: Laya.Node, name: string): Laya.GWidget | null {
        if((root as Laya.GWidget).name===name)return root as Laya.GWidget;
        for(let i=0;i<root.numChildren;i++){
            const found=this.findDescendant(root.getChildAt(i),name);
            if(found)return found;
        }
        return null;
    }
    /** 行囊页用五个符槽替换原来的斗法匣格子。坊市仍走原斗法匣列表。 */
    private bindTalismanBoxes(): void {
        const area=this.nodes.battleItemsArea||this.findDescendant(this.root,"battleItemsArea");
        if(!area)return;
        for(let index=0;index<5;index++){
            const root=this.nodes["box_talisman"+(index+1)]||this.findDescendant(area,"box_talisman"+(index+1));
            const view=root&&this.findDescendant(root,"invTalisman");
            const text=view&&this.findDescendant(view,"invTalismanText") as Laya.GTextField;
            if(!root||!view||!text)continue;
            const name=`invTalismanSlot${index}`;
            const rename=(from: string,to: string)=>{
                const child=this.findDescendant(view,from);
                if(child)child.name=to;
            };
            rename("invTalismanBg",`${name}Bg`);
            rename("invTalismanIcon",`${name}Icon`);
            rename("invTalismanSelection",`${name}Selection`);
            view.name=name;
            const ctrl=new InventoryItemCtrl();
            ctrl.setComponents(view,0);
            ctrl.clear();
            // 符纸提示一直留在格子下面，放入后由整卡挡住，不随槽位隐藏。
            const hint=this.findDescendant(root,"img_talisman_hint");
            if(hint)hint.mouseEnabled=false;
            text.mouseEnabled=false;
            text.align="right";
            text.valign="bottom";
            text.fontSize=13;
            text.color=UIColors.gold;
            text.pos(view.width-28,view.height-20);
            text.size(22,16);
            this.nodes[name]=view;
            // 符槽仍可拖出装配/卸下，但点击不再只弹详情，而是由符箓匣区域统一进入符箓区域。
            this.bindSourceItem(view);
            this.talismanBoxes.push({index,root,view,text,ctrl});
        }
    }
    private talismanItem(index: number): InventoryItem | undefined {
        const templateId=this.state?.talismanSlots?.[index];
        if(templateId==null||!this.state)return undefined;
        return this.state.items.filter(item=>item.location.space==="talisman"&&item.templateId===templateId)
            .sort((a,b)=>a.uid.localeCompare(b.uid))[0];
    }
    private renderTalismans(): void {
        if(!this.talismanBoxes.length)return;
        const loadout=this.state?Rules.talismanLoadout(this.config,this.state):[null,null,null,null,null];
        for(const slot of this.talismanBoxes){
            const row=loadout[slot.index];
            const item=row?this.talismanItem(slot.index):undefined;
            if(!row){
                slot.ctrl.clear();
                slot.text.visible=false;
                slot.view.mouseEnabled=false;
                continue;
            }
            const template=this.config.templates.find(entry=>entry.id===row.templateId)!;
            slot.ctrl.update({template,width:slot.root.width,height:slot.root.height,rotated:false,selected:!!item&&this.selected===item.uid},0);
            slot.view.setChildIndex(slot.text,slot.view.numChildren-1);
            slot.text.visible=true;
            slot.text.text=String(row.count);
            slot.view.mouseEnabled=row.count>0;
            slot.view.alpha=row.count>0?1:0.45;
        }
    }
}
