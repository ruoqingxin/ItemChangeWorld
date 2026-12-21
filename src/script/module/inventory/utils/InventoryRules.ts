import { BattleRules as Core } from "../../skillBattle/utils/BattleRules";
import { BuildRules as Build } from "../../build/utils/BuildRules";
import type { BattleCarry, BattleResult, BattleWeapon } from "../../skillBattle/types/BattleTypes";
import type { InventoryCommand, InventoryConfig, InventoryItem, InventoryLocation, InventorySpace, InventoryState, InventoryTemplate, InventoryWarehousePlacement, InventoryWarehouseTarget, TalismanProgress, TalismanRecipe, TalismanUnlock, TalismanUnlockKind } from "../types/InventoryTypes";
import { activeTraits, BASES, MAIN, rollItem, RULES, STAT_KEYS, statsFromItems, SUB, TRAITS, WINDOWS } from "../../skillBattle/utils/CombatConfig";
import { talismanById } from "../../skillBattle/realm/RealmCatalog";
import type { TalismanSlot } from "../../skillBattle/realm/RealmTypes";


export class InventoryRules {
    static readonly equipmentSpaces = ["weapon","armor","accessory"] as const;
    static isEquipment(space:string):space is "weapon"|"armor"|"accessory" {return (this.equipmentSpaces as readonly string[]).includes(space);}
    static createItem(config:InventoryConfig,templateId:number,uid:string,location:InventoryLocation,seed:number,durability?:number):InventoryItem {
        const t=config.templates.find(k=>k.id===templateId);
        if(!t)throw new Error("物品模板不存在");
        let hash=seed>>>0;for(let i=0;i<uid.length;i++)hash=Math.imul(hash^uid.charCodeAt(i),16777619)>>>0;
        const equipment=t.equipmentBase?rollItem(t.equipmentBase,t.quality,hash):undefined;
        if(equipment){equipment.name=t.name;if(durability!==undefined)equipment.durability=Math.min(durability,equipment.maxDurability);}
        return {uid,templateId,location,durability:equipment?.durability??null,...(equipment?{equipment}:{})};
    }
    static equipped(state:InventoryState) {return state.items.filter(i=>this.isEquipment(i.location.space));}
    static stats(config:InventoryConfig,state:InventoryState) {
        return statsFromItems(this.equipped(state).map(i=>({...i.equipment,durability:i.durability})),Core.base(config.build.setup));
    }
    static clampResources(config:InventoryConfig,state:InventoryState):void {
        const stats=this.stats(config,state);state.hp=Math.min(state.hp,stats.hp);state.mp=Math.min(state.mp,stats.mp);
    }
    static repairCost(state:InventoryState):number {
        return this.equipped(state).reduce((n,i)=>n+(i.equipment.maxDurability-i.durability)*RULES.repairPrice[i.equipment.quality-1],0);
    }
    /** 新档初始愿力。 */
    static readonly INITIAL_WISH = 100000;
    static readonly WAREHOUSE_COLUMNS = 8;
    static readonly WAREHOUSE_ROWS = 7;
    static readonly BAG_COLUMNS = 8;
    /** 符箓区域专用储物区：12 列 × 6 行普通格，每张符箓占 2×2 格（6 列 × 3 行共 18 张），不可叠加。 */
    static readonly TALISMAN_STORE_SLOTS = 18;
    static readonly TALISMAN_STORE_COLUMNS = 12;
    static readonly TALISMAN_STORE_ROWS = 6;
    static bagCapacity(config: InventoryConfig, state: InventoryState): number {
        const container = state.items.find(i => i.location.space === "container");
        const t = container && this.template(config,container);
        return t ? t.bagWidth * t.bagHeight : 0;
    }
    static bagProjection(config: InventoryConfig, snapshot: InventoryState): { state: InventoryState; overflow: string[] } {
        const state = Core.clone(snapshot), overflow: string[] = [];
        if (state.bagColumns === this.BAG_COLUMNS) return {state,overflow};
        state.bagColumns = this.BAG_COLUMNS;
        const cols = this.BAG_COLUMNS;
        const capacity = this.bagCapacity(config,state), occupied = new Set<number>();
        const items = state.items.filter(i => i.location.space === "bag")
            .sort((a,b) => a.location.y! - b.location.y! || a.location.x! - b.location.x! || a.uid.localeCompare(b.uid));
        for (const item of items) {
            const t = this.template(config,item), preferred = !!item.location.rotated;
            let found: InventoryLocation | null = null;
            for (const rotated of t.rotate && t.width !== t.height ? [preferred,!preferred] : [preferred]) {
                const [w,h] = this.dimensions(t,{space:"bag",rotated});
                for (let y=0;y<Math.ceil(capacity/cols)&&!found;y++) for (let x=0;x+w<=cols&&!found;x++) {
                    const cells: number[] = [];
                    for(let dy=0;dy<h;dy++) for(let dx=0;dx<w;dx++) cells.push((y+dy)*cols+x+dx);
                    if(cells.some(v=>v>=capacity||occupied.has(v)))continue;
                    cells.forEach(v=>occupied.add(v));found={space:"bag",x,y,rotated};
                }
                if(found)break;
            }
            // 无法重排的原物仍可取出，浏览界面不能因此丢物或改写原档。
            item.location = found || {space:"bag",x:0,y:Math.ceil(capacity/cols)+overflow.length*3,rotated:preferred};
            if(!found)overflow.push(item.uid);
        }
        return {state,overflow};
    }
    static weight(config: InventoryConfig, state: InventoryState): { current: number; limit: number } {
        const container = state.items.find(i => i.location.space === "container");
        return { current: state.items.filter(i => ["weapon","armor","accessory","container","bag","talisman"].includes(i.location.space))
            .reduce((sum,i) => sum + (this.template(config,i).weight || 0),0),
            limit: config.weight.base + (container ? this.template(config,container).weightLimit : 0) };
    }
    static same(a: unknown, b: unknown): boolean { return JSON.stringify(a) === JSON.stringify(b); }
    static template(config: InventoryConfig, item: InventoryItem): InventoryTemplate {
        const row = config.templates.find(t => t.id === item.templateId);
        if (!row) throw new Error("物品模板不存在");
        return row;
    }
    static emptyProgress(): TalismanProgress {
        return { insights: 0 };
    }
    static progress(state: InventoryState): TalismanProgress {
        return state.progress ?? this.emptyProgress();
    }
    /** 累计解锁进度只用于读取和展示；写入统一经 addProgress，保证重放结果一致。 */
    private static progressCount(state: InventoryState, kind: TalismanUnlockKind): number {
        return kind === "insight" ? this.progress(state).insights : 0;
    }
    /** 借法台/悟道点参悟一次，跨局累计用于解锁制符配方。 */
    static addInsight(state: InventoryState): void {
        const p = state.progress ?? (state.progress = this.emptyProgress());
        p.insights++;
    }
    static unlockRequirementName(kind: TalismanUnlockKind): string {
        return kind === "initial" ? "初始掌握" : "参悟";
    }
    private static unlockReached(unlock: TalismanUnlock, state: InventoryState): boolean {
        return unlock.kind === "initial" || this.progressCount(state, unlock.kind) >= unlock.requiredCount;
    }
    static talismanUnlocked(config: InventoryConfig, state: InventoryState, recipeId: number): boolean {
        const recipe = config.recipes.find(row => row.id === recipeId);
        return !!recipe && this.unlockReached(recipe.unlock, state);
    }
    /** 界面与报错共用的解锁状态文本：已掌握 / 已解锁（条件）/ 未解锁：累计条件（当前/需求）。 */
    static unlockStatusText(config: InventoryConfig, state: InventoryState, recipeId: number): string {
        const recipe = config.recipes.find(row => row.id === recipeId);
        if (!recipe) return "配方不存在";
        if (recipe.unlock.kind === "initial") return "已掌握";
        const name = this.unlockRequirementName(recipe.unlock.kind), need = recipe.unlock.requiredCount;
        const current = Math.min(this.progressCount(state, recipe.unlock.kind), need);
        const rule = `累计${name} ${need} 次`;
        return this.unlockReached(recipe.unlock, state) ? `已解锁（${rule}）` : `未解锁：${rule}（${current}/${need}）`;
    }
    /** 符箓品阶名，按品质 1–6 对应凡/灵/玄/地/天/仙，用于参悟解锁提示与界面文案。 */
    static readonly TALISMAN_TIER_NAMES = ["凡阶", "灵阶", "玄阶", "地阶", "天阶", "仙阶"];
    /** 参悟次数从 before 增至 after 时新跨过的品阶门槛名（按门槛升序去重），没有新解锁返回空数组。 */
    static newlyUnlockedTierNames(config: InventoryConfig, before: number, after: number): string[] {
        if (!(after > before)) return [];
        const tiers = new Map<number, string>();
        for (const recipe of config.recipes) {
            if (recipe.unlock.kind !== "insight") continue;
            const need = recipe.unlock.requiredCount;
            if (need <= before || need > after || tiers.has(need)) continue;
            const template = config.templates.find(row => row.id === recipe.itemId);
            tiers.set(need, this.TALISMAN_TIER_NAMES[(template?.quality ?? 1) - 1] ?? "高阶");
        }
        return [...tiers.entries()].sort((a, b) => a[0] - b[0]).map(([, name]) => name);
    }
    /**
     * 制符阻断原因，顺序与 craftTalisman 的校验一致：配方未解锁 → 符箓区域空位不足 → 材料不足 → 愿力不足。
     * 返回 null 表示可以制符；界面列表状态与规则共用同一口径。
     */
    static craftBlockReason(config: InventoryConfig, state: InventoryState, recipeId: number):
        "locked" | "space" | "material" | "wish" | null {
        const recipe = config.recipes.find(row => row.id === recipeId);
        if (!recipe || !this.unlockReached(recipe.unlock, state)) return "locked";
        if (this.talismanStoreSlots(state).filter(id => id == null).length < recipe.makeCount) return "space";
        if (recipe.materials.some(row => this.craftMaterialCount(state, row.itemId) < row.count)) return "material";
        if (state.wish < recipe.wishCost) return "wish";
        return null;
    }
    static recipe(config: InventoryConfig, recipeId: number): TalismanRecipe {
        const row = config.recipes.find(t => t.id === recipeId);
        if (!row) throw new Error("制符配方不存在");
        return row;
    }
    /** 制符会从仓库、背包、安全箱与战斗空间扣料；界面展示的拥有量按同一口径统计。 */
    static craftMaterialCount(state: InventoryState, itemId: number): number {
        return state.items.filter(item => item.templateId === itemId &&
            ["warehouse", "bag", "safe", "battle"].includes(item.location.space)).length;
    }
    static weapon(config: InventoryConfig, item: InventoryItem): BattleWeapon {
        const t = this.template(config,item);
        if (t.kind !== "weapon") throw new Error("物品不是武器");
        return {id:t.id,name:t.name,attack:0,defense:0,
            durability:item.durability!,maxDurability:t.weaponDurability};
    }
    static dimensions(t: InventoryTemplate, l: InventoryLocation): [number, number] {
        return l.rotated ? [t.height, t.width] : [t.width, t.height];
    }
    static size(config: InventoryConfig, state: InventoryState, space: InventorySpace): [number, number] {
        if (space === "battle") return [config.spaces.battleWidth, config.spaces.battleHeight];
        if (space === "safe") return [config.spaces.safeWidth, config.spaces.safeHeight];
        const container = state.items.find(i => i.location.space === "container");
        const t = container && this.template(config, container);
        return t ? state.bagColumns === this.BAG_COLUMNS ? [this.BAG_COLUMNS,Math.ceil(t.bagWidth*t.bagHeight/this.BAG_COLUMNS)] :
            [t.bagWidth, t.bagHeight] : [0, 0];
    }
    static validateConfig(config: InventoryConfig): void {
        Build.validateConfig(config.build);
        const int = (n: number, min = 0, max = 100000000) => Number.isSafeInteger(n) && n >= min && n <= max;
        if (!config.spaces || !Object.values(config.spaces).every(v => int(v, 1)) ||
            config.spaces.battleWidth * config.spaces.battleHeight !== 5 ||
            ![[2,1],[2,2],[3,2],[3,3]].some(([w,h]) =>
                config.spaces.safeWidth === w && config.spaces.safeHeight === h) ||
            !Array.isArray(config.templates) || !config.templates.length ||
            new Set(config.templates.map(t => t.id)).size !== config.templates.length)
            throw new Error("三空间配置无效");
        for (const t of config.templates) {
            if (!int(t.id, 101) || !t.name || !["hp","mp","mixed","shield","repair","stamina","book","material","weapon","armor","accessory","container","talisman"].includes(t.kind) ||
                !int(t.width, 1, 8) || !int(t.height, 1, 6) || t.stack !== 1 ||
                ![t.rotate,t.battle,t.safe].every(v => typeof v === "boolean") ||
                !int(t.bagWidth, 0, 8) || !int(t.bagHeight, 0, 6) ||
                !/^(?:ui\/atlas\/module\/(?:inventory|equipment)\/[\w-]+|ui\/image\/naxu\/naxu-[a-z]+-q[1-6]|ui\/texture\/skillBattle\/realm\/talisman\/[FLXDTS]\d{3})\.png$/.test(t.icon) ||
                (t.quality !== undefined && !int(t.quality, 1, 6)) ||
                (["weapon","armor","accessory","container"].includes(t.kind) && (t.safe || t.battle)) ||
                (t.battle && !["hp","mp","mixed","shield"].includes(t.kind)) ||
                (t.kind === "container" ? !t.bagWidth || !t.bagHeight : t.bagWidth !== 0 || t.bagHeight !== 0))
                throw new Error("物品形状、类别或资源配置无效");
            if (t.weight !== undefined && !int(t.weight,1) || t.weightLimit !== undefined && !int(t.weightLimit) ||
                t.staminaRestore !== undefined && !int(t.staminaRestore) ||
                t.kind === "stamina" && (!t.staminaRestore || t.battle) ||
                t.kind !== "stamina" && !!t.staminaRestore)
                throw new Error("物品重量、承重或体力药配置无效");
            if (!int(t.recyclePrice) || !int(t.weaponDurability) ||
                (this.isEquipment(t.kind) ? t.weaponDurability <= 0 || !t.equipmentBase : t.weaponDurability !== 0) ||
                (t.kind === "repair" ? t.repairAmount !== -1 && !int(t.repairAmount,1) : t.repairAmount !== 0))
                throw new Error("物品价格、武器属性或修理量无效");
            if (["hp","mp","mixed","shield"].includes(t.kind)) {
                if (!config.build.setup.potions.some(p => p.itemId === t.id && p.resource === t.kind))
                    throw new Error("实际药品与新核配置不匹配");
            }
            if (t.kind === "weapon" && (t.width !== 2 || t.height !== 3) ||
                t.kind === "container" && (t.width !== 2 || t.height !== 2) ||
                t.kind === "talisman" && (t.width !== 2 || t.height !== 2))
                throw new Error("武器实体须为2×3六格，纳虚器本体和符箓须为2×2四格");
        }
        if (!config.weight || !int(config.weight.base,1) || !int(config.weight.sourcePages,1,7) ||
            config.templates.some(t => !int(t.weight,1) || t.kind === "container" && !int(t.weightLimit,1)))
            throw new Error("角色或背包承重配置无效");
        if (!Array.isArray(config.recipes) || new Set(config.recipes.map(r => r.id)).size !== config.recipes.length) {
            throw new Error("制符配方配置无效");
        }
        const recipeItems = new Set<number>();
        for (const r of config.recipes) {
            const output = config.templates.find(t => t.id === r.itemId);
            const unlock = r.unlock;
            if (!output || output.kind !== "talisman" || recipeItems.has(r.itemId) ||
                !int(r.id, 1) || !int(r.wishCost, 0) || !int(r.makeCount, 1, 99) ||
                !Array.isArray(r.materials) || !r.materials.length ||
                r.materials.some(m => !int(m.count, 1) || !config.templates.some(t => t.id === m.itemId && t.kind === "material")) ||
                new Set(r.materials.map(m => m.itemId)).size !== r.materials.length ||
                !unlock || !["initial","insight"].includes(unlock.kind) ||
                !int(unlock.requiredCount, 0) || (unlock.kind === "initial" ? unlock.requiredCount !== 0 : unlock.requiredCount < 1))
                throw new Error("制符配方配置无效");
            recipeItems.add(r.itemId);
        }
        if (config.templates.some(t => t.kind === "talisman" && !recipeItems.has(t.id)))
            throw new Error("已投放符箓缺少制符配方");
        if (!Array.isArray(config.fixtures) || !config.fixtures.length ||
            new Set(config.fixtures.map(f => f.id)).size !== config.fixtures.length)
            throw new Error("隔离物品来源缺失");
        for (const f of config.fixtures) {
            const t = config.templates.find(t => t.id === f.templateId);
            if (!t || !int(f.id,1) || !int(f.count,1,30) || !int(f.node,0,config.build.encounters.length + 1) ||
                !int(f.durability,0,this.isEquipment(t.kind) ? t.weaponDurability : 0))
                throw new Error("演练来源表无效");
        }
    }
    static start(config: InventoryConfig, seed: number, runId: string): InventoryState {
        this.validateConfig(config);
        Build.start(config.build, seed, runId);
        const items: InventoryItem[] = [];
        for (const f of config.fixtures) for (let n = 0; n < f.count; n++) {
            const t = config.templates.find(t => t.id === f.templateId)!;
            items.push(this.createItem(config,t.id,`${runId}:f${f.id}:${n}`,{space:"warehouse"},seed,
                this.isEquipment(t.kind)?f.durability:undefined));
        }
        const state: InventoryState = { runId, revision: 0, phase: "preparation", enteredAt: null, deadlineAt: null,
            flow: null, items, hp: config.build.setup.player.maxHp, mp: config.build.setup.player.maxMp,
            node: 0, revealed: [], result: null, returned: [], lost: [], consumed: [], wish:this.INITIAL_WISH,
            progress: this.emptyProgress() };
        this.validate(config, state);
        return state;
    }
    static item(state: InventoryState, uid: string): InventoryItem {
        const item = state.items.find(i => i.uid === uid);
        if (!item) throw new Error("物品已不存在");
        return item;
    }
    static warehousePlacements(config: InventoryConfig, state: InventoryState, maxPages?: number): InventoryWarehousePlacement[] {
        const items = state.items.filter(i => i.location.space === "warehouse"), byUid = new Map(items.map(i => [i.uid,i]));
        const placed = new Map<string,InventoryWarehousePlacement>(), occupied = new Map<number,Set<number>>();
        const cols = this.WAREHOUSE_COLUMNS, rows = this.WAREHOUSE_ROWS;
        const reserve = (slot: InventoryWarehousePlacement) => {
            const item = byUid.get(slot.uid)!;
            const t = this.template(config,item), [w,h] = this.dimensions(t,{ space: "warehouse", rotated: slot.rotated });
            if (placed.has(slot.uid) || !Number.isSafeInteger(slot.page) || slot.page < 0 || slot.page >= (maxPages ?? state.items.length) ||
                !Number.isInteger(slot.x) || !Number.isInteger(slot.y) || slot.x < 0 || slot.y < 0 ||
                typeof slot.rotated !== "boolean" || slot.rotated && !t.rotate ||
                slot.x + w > cols || slot.y + h > rows ||
                Object.keys(slot).some(k => !["uid","page","x","y","rotated"].includes(k)))
                throw new Error("仓库坐标、页码或旋转无效");
            const grid = occupied.get(slot.page) || new Set<number>();
            for (let y = slot.y; y < slot.y + h; y++) for (let x = slot.x; x < slot.x + w; x++) {
                const cell = y * cols + x;
                if (grid.has(cell)) throw new Error("落点与现有物品相交");
                grid.add(cell);
            }
            occupied.set(slot.page,grid); placed.set(slot.uid,{ ...slot });
        };

        for (const slot of state.warehouseLayout || []) if (byUid.has(slot.uid)) reserve(slot);
        for (const item of items) {
            if (placed.has(item.uid)) continue;
            const t = this.template(config,item);
            if (t.width > cols || t.height > rows) throw new Error("物品超出仓库单页尺寸");
            let found = false;
            for (let page = 0; !found; page++) {
                if (maxPages !== undefined && page >= maxPages) throw new Error("当前交互仓库空间不足，不能完成此操作");
                const grid = occupied.get(page) || new Set<number>();
                for (let y = 0; y <= rows - t.height && !found; y++) for (let x = 0; x <= cols - t.width; x++) {
                    let free = true;
                    for (let dy = 0; dy < t.height; dy++) for (let dx = 0; dx < t.width; dx++)
                        if (grid.has((y + dy) * cols + x + dx)) free = false;
                    if (!free) continue;
                    reserve({ uid: item.uid, page, x, y, rotated: false }); found = true; break;
                }
            }
        }
        return items.map(i => placed.get(i.uid)!);
    }
    static sourcePlacements(config: InventoryConfig, state: InventoryState, node = state.node): InventoryWarehousePlacement[] {

        const sources = (state as InventoryState & {
            map?: { sources: Array<{ node: number; entries: InventoryItem[] }> }
        }).map?.sources || [];
        const known = state.items.filter(i => i.location.space === "source" && i.location.node === node);
        const reserved = sources.find(s => s.node === node)?.entries.filter(i => !state.items.some(v => v.uid === i.uid)) || [];
        return this.warehousePlacements(config,{ ...state,
            items: [...known,...reserved].map(i => ({ ...i,location: {space:"warehouse"} })),
            warehouseLayout: state.sourceLayouts?.find(s => s.node === node)?.slots || [],
        },config.weight.sourcePages);
    }
    static syncSources(config: InventoryConfig, state: InventoryState): void {
        if (!state.sourceLayouts) return;
        state.sourceLayouts = state.sourceLayouts.map(s => ({ node:s.node,slots:this.sourcePlacements(config,state,s.node) }));
    }
    static sortedStorage(config: InventoryConfig, state: InventoryState, page: number): InventoryWarehousePlacement[] {
        this.movable(state);
        const active=state.phase==="active";
        if(active&&(state.interactionSource!==state.node||!state.sourceLayouts?.some(s=>s.node===state.node)))
            throw new Error("请先打开当前交互仓库");
        const layout=active?this.sourcePlacements(config,state):this.warehousePlacements(config,state);
        const pages=active?config.weight.sourcePages:Math.max(1,...layout.map(p=>p.page+1));
        if(!Number.isSafeInteger(page)||page<0||page>=pages)throw new Error("仓库页码无效");
        const items=new Map(state.items.filter(i=>active?
            i.location.space==="source"&&i.location.node===state.node:i.location.space==="warehouse").map(i=>[i.uid,i]));
        const occupied=new Set<number>();
        const reserve=(slot: InventoryWarehousePlacement,w: number,h: number): void=>{
            for(let y=0;y<h;y++)for(let x=0;x<w;x++)occupied.add((slot.y+y)*8+slot.x+x);
        };
        // 未揭示物保留原位置，只对当前页实际可见的物品压紧排列。
        for(const slot of layout.filter(p=>p.page===page&&!items.has(p.uid))){
            const source=(state as InventoryState & {map?:{sources:Array<{node:number;entries:InventoryItem[]}>}})
                .map?.sources.find(s=>s.node===state.node);
            const item=source?.entries.find(i=>i.uid===slot.uid);
            if(!item)throw new Error("来源物品预留记录缺失");
            reserve(slot,...this.dimensions(this.template(config,item),{space:"source",rotated:slot.rotated}));
        }
        const candidates=layout.filter(p=>p.page===page&&items.has(p.uid)).sort((a,b)=>{
            const ta=this.template(config,items.get(a.uid)!),tb=this.template(config,items.get(b.uid)!);
            return tb.width*tb.height-ta.width*ta.height||(tb.quality||1)-(ta.quality||1)||ta.id-tb.id||
                (a.uid<b.uid?-1:a.uid>b.uid?1:0);
        });
        const targets=new Map<string,InventoryWarehousePlacement>();
        for(const slot of candidates){
            const t=this.template(config,items.get(slot.uid)!);
            let found: InventoryWarehousePlacement | null=null;
            for(const rotated of t.rotate&&t.width!==t.height?[slot.rotated,!slot.rotated]:[slot.rotated]){
                const [w,h]=this.dimensions(t,{space:"warehouse",rotated});
                for(let y=0;y+h<=7&&!found;y++)for(let x=0;x+w<=8&&!found;x++){
                    let free=true;
                    for(let dy=0;dy<h;dy++)for(let dx=0;dx<w;dx++)if(occupied.has((y+dy)*8+x+dx))free=false;
                    if(free)found={uid:slot.uid,page,x,y,rotated};
                }
                if(found)break;
            }
            if(!found)throw new Error("当前页无法完整整理，原物品位置已保留");
            reserve(found,...this.dimensions(t,{space:"warehouse",rotated:found.rotated}));
            targets.set(slot.uid,found);
        }
        return layout.map(slot=>targets.get(slot.uid)||slot);
    }
    private static sourceTarget(state: InventoryState, item: InventoryItem, to: InventoryLocation): void {
        const source = state.sourceLayouts?.find(s => s.node === to.node);
        if (!source || to.node !== state.interactionSource) throw new Error("请先打开当前节点的交互仓库");
        const slots = source.slots.filter(p => p.uid !== item.uid);
        if (to.x !== undefined) {
            const page = to.y === undefined ? -1 : Math.floor(to.y / this.WAREHOUSE_ROWS);
            slots.push({uid:item.uid,page,x:to.x,y:to.y! % this.WAREHOUSE_ROWS,rotated:!!to.rotated});
        }
        source.slots = slots;
        item.location = {space:"source",node:to.node};
    }
    private static placeWarehouse(state: InventoryState, uid: string, to: InventoryWarehouseTarget,
        layout: InventoryWarehousePlacement[]): void {
        if (!to || !Number.isSafeInteger(to.page) || to.page < 0 ||
            to.page > Math.max(0,...layout.map(p => p.page)) ||
            Object.keys(to).some(k => !["page","x","y","rotated"].includes(k)))
            throw new Error("仓库目标页无效");
        const present = new Set(state.items.filter(i => i.location.space === "warehouse").map(i => i.uid));
        if (!present.has(uid)) throw new Error("指定落格的物品必须移入仓库");

        state.warehouseLayout = layout.filter(p => p.uid !== uid && present.has(p.uid));
        state.warehouseLayout.push({ uid, ...to });
    }
    static equipmentPlan(config:InventoryConfig,state:InventoryState,uid:string):
        Extract<InventoryCommand,{type:"equipEquipment"}> {
        this.movable(state);
        const next=this.item(state,uid),kind=this.template(config,next).kind;
        this.accessible(state,next.location);
        if(!this.isEquipment(kind))throw new Error("请选择武器、防具或饰品");
        const old=state.items.find(i=>i.location.space===kind);
        if(old?.uid===uid)throw new Error("已装备此物品");
        return {type:"equipEquipment",slot:kind,uid,from:Core.clone(next.location),
            ...(old?{oldTo:Core.clone(next.location)}:{})};
    }
    static containerPlan(config: InventoryConfig, state: InventoryState, uid: string | null):
        Extract<InventoryCommand,{ type: "equipContainer" }> {
        return this.weightedContainerPlan(config,state,uid);
    }
    private static weightedContainerPlan(config: InventoryConfig, state: InventoryState, uid: string | null, validate = true):
        Extract<InventoryCommand,{ type: "equipContainer" }> {
        this.movable(state);
        const old = state.items.find(i => i.location.space === "container"), next = uid ? this.item(state,uid) : null;
        if (old?.uid === uid || !old && !next) throw new Error("没有需要更换的背包");
        if (next) {
            this.accessible(state,next.location);
            if (this.template(config,next).kind !== "container" ||
                !["warehouse","source","bag"].includes(next.location.space)) throw new Error("新背包来源无效");
        }
        const outside: InventoryLocation = state.phase === "preparation" ? {space:"warehouse"} :
            {space:"source",node:state.interactionSource!};
        const rows = state.items.filter(i => i.location.space === "bag" && i.uid !== uid)
            .sort((a,b) => a.location.y! - b.location.y! || a.location.x! - b.location.x! || a.uid.localeCompare(b.uid));
        const t = next && this.template(config,next), capacity = t ? t.bagWidth*t.bagHeight : 0;
        const width = t ? state.bagColumns === this.BAG_COLUMNS ? this.BAG_COLUMNS : t.bagWidth : 0;
        const height = t ? state.bagColumns === this.BAG_COLUMNS ? Math.ceil(capacity/this.BAG_COLUMNS) : t.bagHeight : 0;
        const inside = (x: number,y: number,w: number,h: number) => x+w<=width && y+h<=height &&
            (!state.bagColumns || (y+h-1)*width+x+w<=capacity);
        const limit = config.weight!.base + (t?.weightLimit || 0);
        const equippedWeight = state.items.filter(i => i.location.space === "weapon")
            .reduce((n,i) => n + this.template(config,i).weight!,0) + (t?.weight || 0);
        const pack = (items: InventoryItem[]) => {
            if (items.reduce((n,i) => n + this.template(config,i).weight!,equippedWeight) > limit) return null;
            if (items.every(i => {
                const [w,h] = this.dimensions(this.template(config,i),i.location);
                return inside(i.location.x!,i.location.y!,w,h);
            })) return new Map(items.map(i => [i.uid,Core.clone(i.location)]));
            const occupied = new Set<number>(), targets = new Map<string,InventoryLocation>();
            for (const i of items) {
                const it = this.template(config,i), preferred = !!i.location.rotated;
                let found: InventoryLocation | null = null;
                for (const rotated of it.rotate && it.width !== it.height ? [preferred,!preferred] : [preferred]) {
                    const [w,h] = this.dimensions(it,{space:"bag",rotated});
                    for (let y=0;y+h<=height&&!found;y++) for (let x=0;x+w<=width&&!found;x++) {
                        if(!inside(x,y,w,h))continue;
                        const cells: number[] = [];
                        for(let dy=0;dy<h;dy++) for(let dx=0;dx<w;dx++) cells.push((y+dy)*width+x+dx);
                        if(cells.some(v=>occupied.has(v)))continue;
                        cells.forEach(v=>occupied.add(v)); found={space:"bag",x,y,rotated};
                    }
                    if (found) break;
                }
                if (!found) return null;
                targets.set(i.uid,found);
            }
            return targets;
        };
        let returned = 0, targets = pack(rows);
        while (!targets && returned < rows.length) targets = pack(rows.slice(++returned));
        if (!targets) throw new Error("基础装备重量超过新承重上限，不能换包");
        if (state.phase === "active" && (old || returned) && state.interactionSource == null)
            throw new Error("请先打开当前节点的交互仓库，再更换背包");
        const plan: Extract<InventoryCommand,{type:"equipContainer"}> = {
            type:"equipContainer",uid,...(next?{from:Core.clone(next.location)}:{}),
            ...(old?{oldTo:outside}:{}),contents:rows.map(i => ({uid:i.uid,from:Core.clone(i.location),
                to:Core.clone(targets!.get(i.uid) || outside)})),
        };
        if(validate)this.apply(config,state,plan,state.enteredAt || 0);
        return plan;
    }
    private static accessible(state: InventoryState, location: InventoryLocation): void {
        if (["consumed","lost"].includes(location.space)) throw new Error("该物品已消耗或损失");
        if (location.space === "warehouse" && state.phase !== "preparation") throw new Error("局内不能访问局外仓库");
        if (location.space === "source" && (state.phase !== "active" || location.node !== state.node ||
            location.node !== state.interactionSource)) throw new Error("只能访问当前交互仓库");
    }
    private static source(state: InventoryState, uid: string, from: InventoryLocation): InventoryItem {
        const item = this.item(state, uid);
        if (!this.same(item.location, from)) throw new Error("物品来源已改变，请重新选择");
        this.accessible(state, from);
        return item;
    }
    private static destination(state: InventoryState, to: InventoryLocation): void {
        if (["weapon","armor","accessory","container","consumed","lost","talisman","talismanStore"].includes(to.space)) throw new Error("目标必须是合法储物位置");
        this.accessible(state, to);
    }
    private static movable(state: InventoryState): void {
        if (state.phase === "ended") throw new Error("本次演练已结算");
        if (state.flow?.phase === "battle") throw new Error("战斗中锁定整理、换装与修补");
    }
    private static consume(state: InventoryState, item: InventoryItem): void {
        item.location = { space: "consumed" }; state.consumed.push(item.uid);
    }
    /** 图标文件名即战斗符种，例如 F019、L001。 */
    static talismanCode(template: InventoryTemplate): string {
        const code = /talisman\/([FLXDTS]\d{3})\.png$/.exec(template.icon)?.[1];
        if (template.kind !== "talisman" || !code) throw new Error("符箓没有战斗编号");
        return code;
    }
    static talismanCount(state: InventoryState, templateId: number): number {
        return state.items.filter(item => item.location.space === "talisman" && item.templateId === templateId).length;
    }
    /** 方案 B：符匣单格同种符箓携带上限按品阶递减（凡6/灵5/玄4/地3/天2/仙1）。 */
    private static readonly TALISMAN_CARRY_CAP: Record<string, number> = { F: 6, L: 5, X: 4, D: 3, T: 2, S: 1 };
    static talismanCarryCap(code: string): number {
        return this.TALISMAN_CARRY_CAP[code.charAt(0)] ?? 1;
    }
    static talismanCarryCapFor(template: InventoryTemplate): number {
        return this.talismanCarryCap(this.talismanCode(template));
    }
    /** 给界面和开战用的五格名单。数量只算已经拖入符箓匣的实体。 */
    static talismanLoadout(config: InventoryConfig, state: InventoryState): Array<{ templateId: number; code: string; name: string; count: number } | null> {
        return (state.talismanSlots ?? [null, null, null, null, null]).map(id => {
            if (id == null) return null;
            const template = config.templates.find(row => row.id === id);
            if (!template || template.kind !== "talisman") throw new Error("符匣装配无效");
            return { templateId: id, code: this.talismanCode(template), name: template.name, count: this.talismanCount(state, id) };
        });
    }
    /** 没有任何绑定时返回空，开战快照就不写符匣，旧档重放保持原样。 */
    static battleTalismanSlots(config: InventoryConfig, state: InventoryState): Array<TalismanSlot | null> | undefined {
        const slots = state.talismanSlots;
        if (!slots || slots.every(id => id == null)) return undefined;
        return slots.map(id => {
            if (id == null) return null;
            const template = config.templates.find(row => row.id === id);
            if (!template || template.kind !== "talisman") throw new Error("符匣装配无效");
            const talismanId = this.talismanCode(template);
            talismanById(talismanId);
            return { talismanId, count: this.talismanCount(state, id), core: true, revealed: true };
        });
    }
    /** 按开战张数和战后剩余张数，从符箓匣扣掉用过的符。槽位绑定保留，张数为零也不腾槽。 */
    static consumeTalismans(config: InventoryConfig, state: InventoryState,
        before: ReadonlyArray<{ talismanId: string; count: number } | null>,
        after: ReadonlyArray<{ talismanId: string; count: number } | null>): void {
        if (before.length !== 5 || after.length !== 5) throw new Error("符箓消耗和开战符匣不一致");
        const chosen = new Set<string>();
        for (let index = 0; index < 5; index++) {
            const start = before[index], end = after[index];
            if (!start && !end) continue;
            if (!start || !end || start.talismanId !== end.talismanId ||
                !Number.isInteger(start.count) || !Number.isInteger(end.count) || end.count > start.count || end.count < 0)
                throw new Error("符箓消耗和开战符匣不一致");
            const used = start.count - end.count;
            if (!used) continue;
            const rows = config.templates.filter(row => row.kind === "talisman" && this.talismanCode(row) === start.talismanId);
            if (rows.length !== 1) throw new Error("符箓消耗和开战符匣不一致");
            const items = state.items.filter(item => item.location.space === "talisman" && item.templateId === rows[0].id && !chosen.has(item.uid))
                .sort((a, b) => a.uid.localeCompare(b.uid));
            if (items.length < used) throw new Error("符箓匣不足以支付战斗消耗");
            items.slice(0, used).forEach(item => chosen.add(item.uid));
        }
        if (!chosen.size) return;
        for (const item of state.items) if (chosen.has(item.uid)) this.consume(state, item);
        state.consumed.sort((a, b) => state.items.findIndex(item => item.uid === a) - state.items.findIndex(item => item.uid === b));
    }
    private static talismanSlotIndex(slot: number): void {
        if (!Number.isInteger(slot) || slot < 0 || slot > 4) throw new Error("符槽无效");
    }
    private static copyTalismanSlots(state: InventoryState): Array<number | null> {
        const slots = state.talismanSlots ?? [null, null, null, null, null];
        if (!Array.isArray(slots) || slots.length !== 5) throw new Error("符匣槽位无效");
        return slots.slice();
    }
    /** 某种符箓已经全部离开符箓匣时，才清掉对应符槽。 */
    private static releaseTalisman(state: InventoryState, templateId: number): void {
        if (state.items.some(item => item.location.space === "talisman" && item.templateId === templateId)) return;
        if (!state.talismanSlots) return;
        state.talismanSlots = state.talismanSlots.map(id => id === templateId ? null : id);
    }
    /** 返回可写的符箓区域槽位副本，旧档没有该字段时按空槽处理。 */
    static talismanStoreSlots(state: InventoryState): Array<number | null> {
        const slots = state.talismanStore ?? Array.from({ length: this.TALISMAN_STORE_SLOTS }, () => null);
        if (!Array.isArray(slots) || slots.length !== this.TALISMAN_STORE_SLOTS) throw new Error("符箓区域槽位无效");
        return slots.slice();
    }
    /** 某张符箓应落入的槽位：不可叠加，固定取第一个空槽；区域满（18 张）时返回 -1。界面高亮与规则共用。 */
    static talismanStoreTarget(state: InventoryState, _templateId?: number): number {
        const slots = this.talismanStoreSlots(state);
        return slots.findIndex(id => id == null);
    }
    /** 存入符箓区域：指定空槽时落入该槽，否则取第一个空槽；满 18 张时拒绝。 */
    private static storeTalisman(state: InventoryState, item: InventoryItem, templateId: number, wanted?: number): void {
        const slots = this.talismanStoreSlots(state);
        let index = wanted;
        if (index !== undefined) {
            if (!Number.isInteger(index) || index < 0 || index >= this.TALISMAN_STORE_SLOTS)
                throw new Error("符箓区域槽位无效");
            if (slots[index] != null) throw new Error("该格已有符箓，请拖到空格或与区域内符箓换位");
        } else {
            index = slots.findIndex(id => id == null);
            if (index < 0) throw new Error("符箓区域已满（最多 18 张），请先取出不用的符箓");
        }
        slots[index] = templateId;
        state.talismanStore = slots;
        item.location = { space: "talismanStore" };
    }
    /**
     * 某张符箓离开符箓区域时释放它实际占用的 2×2 格槽位。
     * 槽位与区域内同种实体按 UID 排序一一对应；传入 uid 时释放该实体对应的槽位，缺省退化为最后一个同种槽位。
     */
    static releaseTalismanStore(state: InventoryState, templateId: number, uid?: string): void {
        if (!state.talismanStore) return;
        const slots = state.talismanStore.slice();
        const indexes: number[] = [];
        slots.forEach((id, index) => { if (id === templateId) indexes.push(index); });
        if (!indexes.length) return;
        const remaining = state.items
            .filter(item => item.location.space === "talismanStore" && item.templateId === templateId)
            .map(item => item.uid).sort();
        let ordinal = indexes.length - 1;
        if (uid) {
            const all = remaining.includes(uid) ? remaining.slice() : remaining.concat(uid).sort();
            const rank = all.indexOf(uid);
            if (rank >= 0) ordinal = Math.min(rank, indexes.length - 1);
        }
        slots[indexes[Math.max(0, ordinal)]] = null;
        state.talismanStore = slots;
    }
    static carry(config: InventoryConfig, state: InventoryState): BattleCarry {
        const weapon = state.items.find(i => i.location.space === "weapon");
        const pouch: BattleCarry["pouch"] = [null,null,null,null,null];
        for (const item of state.items.filter(i => i.location.space === "battle")) {
            const t = this.template(config,item);
            if (["hp","mp","mixed","shield"].includes(t.kind))
                pouch[item.location.y! * config.spaces.battleWidth + item.location.x!] = { itemUid: item.uid, itemId: t.id };
        }
        return { hp: state.hp, mp: state.mp, equipment:this.equipped(state).map(i=>({
            itemUid:i.uid,itemId:i.templateId,name:this.template(config,i).name,instance:{...Core.clone(i.equipment),durability:i.durability!},
        })), weapon: weapon ?
            this.weapon(config,weapon) : null, pouch };
    }
    static settle(state: InventoryState, result: NonNullable<InventoryState["result"]>): void {
        state.result = result; state.phase = "ended";
        for (const item of state.items) {
            if(item.equipment)item.equipment.kills=0;
            const space = item.location.space;
            // 符箓区域是专门的长期符箓储物，不随本局撤离或失败移动、损失。
            if (["warehouse","consumed","lost","talismanStore"].includes(space)) continue;
            if (space !== "source" && (result === "extract" || space === "safe")) {
                item.location = { space: "warehouse" }; state.returned.push(item.uid);
            } else { item.location = { space: "lost" }; state.lost.push(item.uid); }
        }
    }
    static apply(config: InventoryConfig, snapshot: InventoryState,
        command: InventoryCommand, at: number): { state: InventoryState; battle?: BattleResult } {
        if(command?.type === "reflowBag") {
            this.movable(snapshot);
            if(!["move","moveBatch","arrangeWarehouse","equipEquipment","equipContainer"].includes(command.action?.type))
                throw new Error("背包重排只能与物品整理一并提交");
            const projection=this.bagProjection(config,snapshot);
            if(projection.overflow.length)throw new Error("八列背包空间不足，请先取出待整理物品");
            return this.apply(config,projection.state,command.action,at);
        }
        if(command?.type === "moveBatch") {
            this.movable(snapshot);
            const moves=command.moves,outside=snapshot.phase==="active"?"source":"warehouse";
            if(!Array.isArray(moves)||!moves.length||moves.length>snapshot.items.length||
                new Set(moves.map(m=>m?.uid)).size!==moves.length)
                throw new Error("整批移动的物品清单无效");
            const target=moves[0]?.to?.space;
            if(!moves.every(m=>m?.to?.space===target&&
                (target==="bag"&&m.from?.space===outside||target===outside&&m.from?.space==="bag")))
                throw new Error("整批移动只能在背包与当前仓库之间同向转移");
            // 逐件复用落格校验，全部成功后才作为一条命令发布。
            let state=snapshot;
            for(const move of moves)state=this.apply(config,state,{type:"move",move},at).state;
            state.revision=snapshot.revision+1;
            return {state};
        }
        const state = Core.clone(snapshot);
        if (!command || state.phase === "ended") throw new Error("本次演练已结算");
        if (!Number.isSafeInteger(at) || at < 0) throw new Error("操作时间无效");
        if (state.deadlineAt !== null && (command.type === "timeout" ? at < state.deadlineAt : at >= state.deadlineAt))
            throw new Error("已到截止，须先结算超时");
        let battle: BattleResult | undefined;
        const warehouseTo = "warehouseTo" in command ? command.warehouseTo : undefined;
        const warehouseLayout = warehouseTo ? this.warehousePlacements(config,state) : undefined;
        let warehouseUid: string | undefined;
        switch (command.type) {
            case "move": {
                this.movable(state);
                const { uid, from, to } = command.move, item = this.source(state,uid,from), t = this.template(config,item);
                if (["weapon","armor","accessory","container"].includes(from.space))
                    throw new Error("装备本体须通过换装事务移动");
                if (to?.space === "talismanStore") {
                    if (t.kind !== "talisman") throw new Error("符箓区域只收符箓");
                    if (from.space === "talismanStore") throw new Error("符箓已在符箓区域中");
                    if (warehouseTo || Object.keys(to).some(key => key !== "space" && key !== "storeSlot"))
                        throw new Error("符箓区域不保留格坐标");
                    this.storeTalisman(state, item, t.id, to.storeSlot);
                    if (from.space === "talisman") this.releaseTalisman(state, t.id);
                    break;
                }
                this.destination(state,to);
                if (to.space === "bag" && t.kind === "talisman") throw new Error("符箓不能放入背包，请存入符箓区域");
                if (warehouseTo && to.space !== "warehouse") throw new Error("仓库落点只能用于入库");
                if (to.space === "source") this.sourceTarget(state,item,to);
                else item.location = Core.clone(to);
                if (from.space === "talisman") this.releaseTalisman(state, item.templateId);
                if (from.space === "talismanStore") this.releaseTalismanStore(state, t.id, uid);
                warehouseUid = uid;
                break;
            }
            case "arrangeWarehouse": {
                this.movable(state);
                const item = this.source(state,command.uid,command.from);
                if (item.location.space !== "warehouse") throw new Error("只能整理仓库中的物品");
                const layout = this.warehousePlacements(config,state);
                this.placeWarehouse(state,item.uid,command.to,layout);
                break;
            }
            case "sortStorage": {
                const layout=this.sortedStorage(config,state,command.page);
                if(state.phase==="active")state.sourceLayouts!.find(s=>s.node===state.node)!.slots=layout;
                else state.warehouseLayout=layout;
                break;
            }
            case "equipEquipment": {
                this.movable(state);
                const slot=command.slot;
                if(!this.isEquipment(slot))throw new Error("装备部位无效");
                const old = state.items.find(i => i.location.space === slot);
                if (old && old.uid === command.uid) throw new Error("已经装备此武器");
                const next = command.uid ? this.source(state,command.uid,command.from!) : null;
                if (next && this.template(config,next).kind !== slot) throw new Error("装备部位不匹配");
                if (!old && !next) throw new Error("没有武器可卸下");
                if (warehouseTo && (next || !old || command.oldTo?.space !== "warehouse"))
                    throw new Error("仓库落点只能用于卸下装备入库");
                warehouseUid = old?.uid;
                if (old) {
                    if (!command.oldTo) throw new Error("请为原武器指定合法去向");
                    this.destination(state,command.oldTo);
                    if(command.oldTo.space === "source") this.sourceTarget(state,old,command.oldTo);
                    else old.location = Core.clone(command.oldTo);
                    if (state.warehouseLayout && next && this.same(command.oldTo,command.from) && command.oldTo.space === "warehouse")
                        state.warehouseLayout = state.warehouseLayout.map(p => p.uid === next.uid ? { ...p, uid: old.uid } : p);
                }
                if (next) next.location = { space: slot };
                break;
            }
            case "repair": {
                this.movable(state);
                const tool=this.source(state,command.uid,command.from),t=this.template(config,tool),target=this.item(state,command.targetUid);
                if(t.kind!=="repair"||!this.isEquipment(target.location.space)||!target.equipment)
                    throw new Error("修理物只能拖到已装备的武器、防具或饰品");
                const max=target.equipment.maxDurability;
                if(target.durability>=max)throw new Error("装备耐久已满，修理物未消耗");
                target.durability=t.repairAmount===-1?max:Math.min(max,target.durability+t.repairAmount);
                target.equipment.durability=target.durability;this.consume(state,tool);break;
            }
            case "repairAll": {
                this.movable(state);
                if(state.phase!=="preparation") {
                    const map=(state as InventoryState & {map?:{nodes:Array<{id:number;icon?:string}>}}).map;
                    if(!map?.nodes.some(n=>n.id===state.node&&n.icon==="forge"))throw new Error("仅整备或炼器室可一键修理");
                }
                const cost=this.repairCost(state);
                if(!cost)throw new Error("当前装备无需修理");
                if(state.wish<cost)throw new Error(`愿力不足，需要${cost}，当前${state.wish}`);
                state.wish-=cost;
                for(const i of this.equipped(state)){i.durability=i.equipment.maxDurability;i.equipment.durability=i.durability;}
                break;
            }
            case "sell": {
                this.movable(state);
                const item=this.source(state,command.uid,command.from);
                if(state.phase!=="preparation"||item.location.space!=="warehouse")throw new Error("只能在整备出售仓库物品");
                state.wish+=this.template(config,item).recyclePrice;this.consume(state,item);break;
            }
            case "equipContainer": {
                this.movable(state);
                {
                    const expected=this.weightedContainerPlan(config,state,command.uid,false);
                    if(!this.same(expected.contents,command.contents) || !this.same(expected.from,command.from) ||
                        !this.same(expected.oldTo,command.oldTo)) throw new Error("换包方案必须按原排列逐件退回当前交互仓库");
                }
                const old = state.items.find(i => i.location.space === "container");
                if (old && old.uid === command.uid) throw new Error("已经装备此纳虚器");
                const next = command.uid ? this.source(state,command.uid,command.from!) : null;
                if (next && (this.template(config,next).kind !== "container" ||
                    !["bag",state.phase === "preparation" ? "warehouse" : "source"].includes(next.location.space)))
                    throw new Error("新纳虚器须来自背包或当前可交互的来源");
                if (!old && !next) throw new Error("没有纳虚器可卸下");
                if (warehouseTo && (next || !old || command.oldTo?.space !== "warehouse"))
                    throw new Error("仓库落点只能用于卸下装备入库");
                warehouseUid = old?.uid;
                const contents = state.items.filter(i => i.location.space === "bag" && i.uid !== next?.uid);
                if (!Array.isArray(command.contents) || new Set(command.contents.map(m => m.uid)).size !== command.contents.length ||
                    command.contents.length !== contents.length || contents.some(i => !command.contents.some(m => m.uid === i.uid)))
                    throw new Error("必须逐件安排原纳虚器的全部内容");
                for (const m of command.contents) {
                    const item = this.source(state,m.uid,m.from);
                    this.destination(state,m.to);
                    if(m.to.space !== "bag" && !(state.phase === "preparation" ?
                        m.to.space === "warehouse" : m.to.space === "source" && m.to.node === state.interactionSource))
                        throw new Error("换包内容只能留包内或退回当前交互仓库");
                    if(m.to.space === "source")this.sourceTarget(state,item,m.to);
                    else item.location = Core.clone(m.to);
                }
                if (old) {
                    const target: InventoryLocation = state.phase === "preparation" ? { space: "warehouse" } :
                        { space: "source", node: state.interactionSource! };
                    if (!this.same(command.oldTo,target)) throw new Error("旧纳虚器必须退回当前交互来源");
                    this.destination(state,target);
                    if(target.space === "source")this.sourceTarget(state,old,target);
                    else old.location = target;
                    if (state.warehouseLayout && next && target.space === "warehouse")
                        state.warehouseLayout = state.warehouseLayout.map(p => p.uid === next.uid ? { ...p, uid: old.uid } : p);
                }
                if (next) next.location = { space: "container" };
                break;
            }
            case "bindTalisman": {
                this.movable(state);
                this.talismanSlotIndex(command.slot);
                const item = this.source(state, command.uid, command.from);
                const template = this.template(config, item);
                if (template.kind !== "talisman") throw new Error("符箓匣只收符箓");
                const origin = item.location.space;
                if (!["bag", "warehouse", "source", "talisman", "talismanStore"].includes(origin)) throw new Error("只能从背包、符箓区域或仓库放入符箓");
                talismanById(this.talismanCode(template));
                const slots = this.copyTalismanSlots(state);
                const existing = slots.findIndex(id => id === template.id);
                if (item.location.space === "talisman") {
                    if (existing < 0) throw new Error("符匣装配无效");
                    if (existing === command.slot) throw new Error("符槽没有变化");
                    const occupant = slots[command.slot];
                    const held = occupant != null && state.items.some(row => row.location.space === "talisman" && row.templateId === occupant);
                    slots[command.slot] = template.id;
                    slots[existing] = held ? occupant : null;
                    state.talismanSlots = slots;
                    break;
                }
                // 同名符箓叠加到已有符槽，但受品阶单格上限约束；没有实体的空绑定可以被另一张符替换。
                let slot = command.slot;
                if (existing >= 0) {
                    if (slots[slot] != null && slots[slot] !== template.id &&
                        state.items.some(row => row.location.space === "talisman" && row.templateId === slots[slot]))
                        throw new Error("这个符槽已有其他符箓");
                    const cap = this.talismanCarryCapFor(template);
                    if (this.talismanCount(state, template.id) >= cap)
                        throw new Error(`符匣每格最多携带 ${cap} 张该品阶符箓`);
                    slot = existing;
                } else if (slots[slot] != null &&
                    state.items.some(row => row.location.space === "talisman" && row.templateId === slots[slot])) {
                    throw new Error("这个符槽已有其他符箓");
                } else slots[slot] = template.id;
                item.location = { space: "talisman" };
                state.talismanSlots = slots;
                if (origin === "talismanStore") this.releaseTalismanStore(state, template.id, command.uid);
                break;
            }
            case "clearTalisman": {
                this.movable(state);
                this.talismanSlotIndex(command.slot);
                const slots = this.copyTalismanSlots(state);
                if (slots[command.slot] == null) throw new Error("这个符槽是空的");
                if (state.items.some(row => row.location.space === "talisman" && row.templateId === slots[command.slot]))
                    throw new Error("请先把符箓拖出符箓匣");
                slots[command.slot] = null;
                state.talismanSlots = slots;
                break;
            }
            case "swapTalisman": {
                this.movable(state);
                this.talismanSlotIndex(command.from);
                this.talismanSlotIndex(command.to);
                if (command.from === command.to) throw new Error("符槽没有变化");
                const slots = this.copyTalismanSlots(state);
                if (slots[command.from] == null && slots[command.to] == null) throw new Error("符槽没有变化");
                const current = slots[command.from];
                slots[command.from] = slots[command.to];
                slots[command.to] = current;
                state.talismanSlots = slots;
                break;
            }
            case "swapTalismanStore": {
                this.movable(state);
                for (const index of [command.from, command.to]) {
                    if (!Number.isInteger(index) || index < 0 || index >= this.TALISMAN_STORE_SLOTS)
                        throw new Error("符箓区域槽位无效");
                }
                if (command.from === command.to) throw new Error("符箓位置没有变化");
                const slots = this.talismanStoreSlots(state);
                if (slots[command.from] == null) throw new Error("该符箓格是空的");
                // 自由换位：目标为空时移过去，已有符箓时两者互换；同种符箓的占用数量不变，实体不受影响。
                const current = slots[command.from];
                slots[command.from] = slots[command.to];
                slots[command.to] = current;
                state.talismanStore = slots;
                break;
            }
            case "craftTalisman": {
                this.movable(state);
                const recipe = config.recipes?.find(row => row.id === command.recipeId);
                if (!recipe) throw new Error("制符配方不存在");
                const output = config.templates.find(row => row.id === recipe.itemId);
                if (!output || output.kind !== "talisman") throw new Error("制符配方成品无效");
                if (!this.unlockReached(recipe.unlock, state))
                    throw new Error(`配方尚未解锁：${output.name}（${this.unlockStatusText(config, state, recipe.id)}）`);
                if (!Number.isSafeInteger(recipe.wishCost) || recipe.wishCost < 0 ||
                    !Number.isSafeInteger(recipe.makeCount) || recipe.makeCount < 1)
                    throw new Error("制符配方无效");
                const emptySlots = this.talismanStoreSlots(state).filter(id => id == null).length;
                if (emptySlots < recipe.makeCount)
                    throw new Error("符箓区域已满（最多 18 张），请先取出不用的符箓");
                const consumeList: InventoryItem[] = [];
                for (const row of recipe.materials) {
                    const material = config.templates.find(t => t.id === row.itemId);
                    if (!material || material.kind !== "material" || !Number.isSafeInteger(row.count) || row.count < 1)
                        throw new Error("制符配方材料无效");
                    const owned = state.items.filter(item => item.templateId === row.itemId &&
                            ["warehouse", "bag", "safe", "battle"].includes(item.location.space))
                        .sort((a, b) => a.uid.localeCompare(b.uid));
                    if (owned.length < row.count)
                        throw new Error(`制符材料不足：${material.name}`);
                    consumeList.push(...owned.slice(0, row.count));
                }
                if (state.wish < recipe.wishCost)
                    throw new Error(`愿力不足，制符需要 ${recipe.wishCost}，当前 ${state.wish}`);
                state.wish -= recipe.wishCost;
                consumeList.forEach(item => this.consume(state, item));
                const ordinal = state.items.filter(item => item.uid.startsWith(`${state.runId}:craft:${recipe.id}:`)).length;
                for (let n = 0; n < recipe.makeCount; n++) {
                    const uid = `${state.runId}:craft:${recipe.id}:${ordinal + n + 1}`;
                    if (state.items.some(item => item.uid === uid)) throw new Error("制符产出编号无效");
                    const item = this.createItem(config, recipe.itemId, uid, { space: "talismanStore" }, state.revision);
                    state.items.push(item);
                    this.storeTalisman(state, item, recipe.itemId, n === 0 ? command.storeSlot : undefined);
                }
                break;
            }
            case "use": {
                this.movable(state);
                if (state.phase !== "active") throw new Error("仅能在入境后使用携带物");
                const item = this.source(state,command.uid,command.from), t = this.template(config,item);
                if (!["battle","bag","safe"].includes(item.location.space)) throw new Error("只能使用三空间中实际携带的物品");
                if (t.kind === "repair") {
                    const weapon = state.items.find(i => i.location.space === "weapon");
                    if (!weapon) throw new Error("未装备武器，工具未消耗");
                    const max = this.template(config,weapon).weaponDurability;
                    if (weapon.durability! >= max) throw new Error("武器耐久已满，工具未消耗");
                    weapon.durability = t.repairAmount === -1 ? max : Math.min(max,weapon.durability! + t.repairAmount);
                    weapon.equipment.durability=weapon.durability;
                } else if (t.kind === "stamina") {
                    if (state.stamina === undefined || !config.staminaMax) throw new Error("当前没有探索体力");
                    if (state.stamina >= config.staminaMax) throw new Error("体力已满，药品未消耗");
                    state.stamina = Math.min(config.staminaMax,state.stamina + t.staminaRestore!);
                } else if (["hp","mp","mixed"].includes(t.kind)) {
                    const effect = config.build.setup.potions.find(p => p.itemId === t.id)!;
                    const stats=this.stats(config,state),bonus=1+(activeTraits(this.equipped(state).map(i=>i.equipment)).medicine?.p??0)/100;
                    const hp = ["hp","mixed"].includes(t.kind) ? Math.min(Math.round(effect.amount*bonus),stats.hp-state.hp) : 0;
                    const mp = t.kind === "mp" ? Math.min(Math.round(effect.amount*bonus),stats.mp-state.mp) :
                        t.kind === "mixed" ? Math.min(Math.round(effect.secondaryAmount*bonus),stats.mp-state.mp) : 0;
                    if (!hp && !mp) throw new Error("生命灵力已满，药品未消耗");
                    state.hp += hp; state.mp += mp;
                } else if (t.kind === "shield") {
                    throw new Error("护元散仅可在战斗中使用");
                } else throw new Error("此物品不能使用；本阶段不开放学习");
                this.consume(state,item);
                break;
            }
            default: throw new Error("不支持的物品操作");
        }
        if (warehouseTo) {
            if (!warehouseUid) throw new Error("此操作不支持仓库落格");
            this.placeWarehouse(state,warehouseUid,warehouseTo,warehouseLayout!);
        }
        if (state.warehouseLayout) state.warehouseLayout = this.warehousePlacements(config,state);
        this.syncSources(config,state);
        this.clampResources(config,state);
        state.revision++;
        this.validate(config,state);
        return { state, battle };
    }
    static validate(config: InventoryConfig, state: InventoryState): void {
        if(state.bagColumns !== undefined && state.bagColumns !== this.BAG_COLUMNS)throw new Error("背包列数无效");
        if (!state.items.length || new Set(state.items.map(i => i.uid)).size !== state.items.length ||
            !Number.isSafeInteger(state.revision) || state.revision < 0) throw new Error("物品 UID 或修订无效");
        if (state.progress && Object.values(state.progress).some(v => !Number.isSafeInteger(v) || v < 0))
            throw new Error("符箓解锁进度无效");
        if (state.warehouseLayout !== undefined) {
            if (!Array.isArray(state.warehouseLayout) ||
                state.warehouseLayout.length !== state.items.filter(i => i.location.space === "warehouse").length ||
                state.warehouseLayout.some(p => !p || !state.items.some(i => i.uid === p.uid && i.location.space === "warehouse")))
                throw new Error("仓库布局与实际物品不一致");
            this.warehousePlacements(config,state);
        }
        const equipped: string[] = [], grids: { [key: string]: Set<string> } = {};
        for (const item of state.items) {
            const t = this.template(config,item), l = item.location;
            if (!l || !["warehouse","battle","safe","bag","talisman","talismanStore","weapon","armor","accessory","container","source","consumed","lost"].includes(l.space))
                throw new Error("物品归属无效");
            if (this.isEquipment(t.kind) ? !Number.isInteger(item.durability) || item.durability! < 0 ||
                item.durability! > t.weaponDurability : item.durability !== null)
                throw new Error("实际耐久无效");
            if(this.isEquipment(t.kind)){
                const e=item.equipment,base=e&&BASES.find(b=>b.code===t.equipmentBase);
                if(!e||!base||e.code!==base.code||e.slot!==base.slot||e.quality!==t.quality||e.main!==base.main||
                    e.durability!==item.durability||e.maxDurability!==t.weaponDurability||!STAT_KEYS.includes(e.sub)||
                    !Number.isSafeInteger(e.kills)||e.kills<0)throw new Error("装备实例与底材不一致");
                const [lo,hi]=WINDOWS[e.quality-1];
                for(const [band,v,ranges] of [[e.mainBand,e.mainValue,MAIN[e.main]],[e.subBand,e.subValue,SUB[e.sub]]] as const)
                    if(!Number.isInteger(band)||band<lo||band>hi||!Number.isInteger(v)||v<ranges[band-1][0]||v>ranges[band-1][1])
                        throw new Error("装备随机属性超出品质区间");
                const trait=TRAITS.find(tr=>tr.code===e.trait.code&&tr.slot===e.slot),pr=trait?.p[e.quality-1],nr=trait?.n?.[e.quality-1];
                if(!trait||!Number.isInteger(e.trait.p)||e.trait.p<pr[0]||e.trait.p>pr[1]||
                    (nr? !Number.isInteger(e.trait.n)||e.trait.n<nr[0]||e.trait.n>nr[1]:e.trait.n!==undefined))
                    throw new Error("装备特性参数无效");
            }else if(item.equipment)throw new Error("非装备不应保存装备实例");
            if (l.space === "talisman") {
                if (t.kind !== "talisman") throw new Error("符箓匣只收符箓");
                if (Object.keys(l).some(k => k !== "space")) throw new Error("符箓匣不保留格坐标");
                if (!(state.talismanSlots ?? []).includes(item.templateId)) throw new Error("符箓没有放入符槽");
            } else if (l.space === "talismanStore") {
                if (t.kind !== "talisman") throw new Error("符箓区域只收符箓");
                if (Object.keys(l).some(k => k !== "space")) throw new Error("符箓区域不保留格坐标");
                if (!(state.talismanStore ?? []).includes(item.templateId)) throw new Error("符箓没有登记在符箓区域");
            } else if (["battle","safe","bag"].includes(l.space)) {
                if (l.space === "battle" && !t.battle) throw new Error("斗法匣只收获准战斗药品");
                if (l.space === "safe" && !t.safe) throw new Error("归真匣禁止装备与纳虚器");
                if (typeof l.rotated !== "boolean" || l.rotated && !t.rotate ||
                    !Number.isInteger(l.x) || !Number.isInteger(l.y) || l.x! < 0 || l.y! < 0)
                    throw new Error("物品坐标或旋转无效");
                const [w,h] = this.dimensions(t,l), [width,height] = this.size(config,state,l.space);
                if (l.x! + w > width || l.y! + h > height) throw new Error("尺寸不足或落点超出边界");
                if(l.space === "bag" && state.bagColumns === this.BAG_COLUMNS &&
                    (l.y!+h-1)*width+l.x!+w>this.bagCapacity(config,state))
                    throw new Error("背包末行未开放格子不可放入");
                const grid = grids[l.space] ||= new Set();
                for (let y = l.y!; y < l.y! + h; y++) for (let x = l.x!; x < l.x! + w; x++) {
                    const key = `${x}:${y}`;
                    if (grid.has(key)) throw new Error("落点与现有物品相交");
                    grid.add(key);
                }
                if (Object.keys(l).some(k => !["space","x","y","rotated"].includes(k))) throw new Error("网格归属字段无效");
            } else {
                if (Object.keys(l).some(k => !["space",...(l.space === "source" ? ["node"] : [])].includes(k)))
                    throw new Error("列表或装备位不能保留格坐标");
                if (l.space === "source" && (!Number.isInteger(l.node) || l.node! < 0 ||
                    l.node! > config.nodeLimit)) throw new Error("物品来源节点无效");
                if (this.isEquipment(l.space) || l.space === "container") {
                    if (t.kind !== l.space || equipped.includes(l.space)) throw new Error("装备类型或数量不合法");
                    equipped.push(l.space);
                }
            }
        }
        if (state.talismanSlots !== undefined) {
            const slots = state.talismanSlots;
            if (!Array.isArray(slots) || slots.length !== 5) throw new Error("符匣槽位无效");
            const seen = new Set<number>();
            for (const id of slots) {
                if (id == null) continue;
                if (!Number.isSafeInteger(id) || seen.has(id)) throw new Error("符匣装配无效");
                seen.add(id);
                const template = config.templates.find(row => row.id === id);
                if (!template || template.kind !== "talisman") throw new Error("符匣装配无效");
                const code = this.talismanCode(template);
                talismanById(code);
                if (this.talismanCount(state, id) > this.talismanCarryCap(code))
                    throw new Error("符匣装配超过携带上限");
            }
        }
        if (state.talismanStore !== undefined) {
            const slots = state.talismanStore;
            if (!Array.isArray(slots) || slots.length !== this.TALISMAN_STORE_SLOTS) throw new Error("符箓区域槽位无效");
            const counts = new Map<number, number>();
            for (const id of slots) {
                if (id == null) continue;
                if (!Number.isSafeInteger(id)) throw new Error("符箓区域槽位无效");
                const template = config.templates.find(row => row.id === id);
                if (!template || template.kind !== "talisman") throw new Error("符箓区域槽位无效");
                talismanById(this.talismanCode(template));
                counts.set(id, (counts.get(id) || 0) + 1);
            }
            // 不可叠加：每个槽位对应一张实体符箓，槽位数量必须与区域内实体数量一致。
            const stored = new Map<number, number>();
            for (const item of state.items) if (item.location.space === "talismanStore")
                stored.set(item.templateId, (stored.get(item.templateId) || 0) + 1);
            for (const [id, count] of counts) if (stored.get(id) !== count) throw new Error("符箓区域槽位无效");
            for (const [id, count] of stored) if (counts.get(id) !== count) throw new Error("符箓区域槽位无效");
        }
        if(!Number.isSafeInteger(state.wish)||state.wish<0)throw new Error("愿力余额无效");
        if (state.marketPurchases !== undefined && (!Array.isArray(state.marketPurchases) ||
            new Set(state.marketPurchases.map(row => row?.goodsId)).size !== state.marketPurchases.length ||
            state.marketPurchases.some(row => !row || !Number.isSafeInteger(row.goodsId) || row.goodsId < 1 ||
                !config.templates.some(t => t.id === row.itemId) || !Number.isSafeInteger(row.count) || row.count < 1)))
            throw new Error("商品限购记录无效");
        {
            const weight=this.weight(config,state);
            if (weight.current > weight.limit) throw new Error(`负重超限：${weight.current} / ${weight.limit}`);
            if(state.sourceLayouts) {
                if(new Set(state.sourceLayouts.map(s=>s.node)).size!==state.sourceLayouts.length)
                    throw new Error("交互仓库重复");
                for(const source of state.sourceLayouts)
                    if(!this.same(this.sourcePlacements(config,state,source.node),source.slots))
                        throw new Error("交互仓库布局不一致");
                if(state.items.some(i=>i.location.space==="source"&&
                    !state.sourceLayouts!.some(s=>s.node===i.location.node&&s.slots.some(p=>p.uid===i.uid))))
                    throw new Error("来源物品缺少仓库位置");
            }
        }
        if(state.stamina!==undefined && (!Number.isSafeInteger(state.stamina) || state.stamina<0 ||
            state.stamina>(config.staminaMax || 0))) throw new Error("体力数据无效");
        for (const [key,space] of [["consumed","consumed"],["lost","lost"]] as const) {
            if (new Set(state[key]).size !== state[key].length ||
                !this.same(state.items.filter(i => i.location.space === space).map(i => i.uid),state[key].slice().sort((a,b) =>
                    state.items.findIndex(i => i.uid === a) - state.items.findIndex(i => i.uid === b))))
                throw new Error("消费或损失账本不一致");
        }
        if (state.phase === "active" && state.flow?.phase === "battle") {
            const record = state.flow.battles[state.flow.battles.length - 1], carry = this.carry(config,state);
            if (!this.same(record.state.pouch,carry.pouch) || !this.same(record.state.equipment,carry.equipment) ||
                record.state.player.hp !== state.hp || record.state.player.mp !== state.mp)
                throw new Error("战斗与实际携带物不一致");
        }
    }
}
