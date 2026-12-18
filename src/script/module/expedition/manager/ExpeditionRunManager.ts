import { ExpeditionRunData } from "../data/ExpeditionRunData";
import { SkillBattleManager } from "../../skillBattle/manager/SkillBattleManager";
import { BattleRules as Core } from "../../skillBattle/utils/BattleRules";
import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import { ExpeditionRules as Rules } from "../utils/ExpeditionRules";
import type { GameStorage } from "../../common/types/GameStorage";
import type { BuildCommand, BuildSave, BuildToken } from "../../build/types/BuildTypes";
import type { InventoryCommand, InventoryConfig, InventoryLocation } from "../../inventory/types/InventoryTypes";
import type { ExpeditionCommand, ExpeditionConfig, ExpeditionSave } from "../types/ExpeditionRunTypes";
import type { MarketGoods } from "../../market/types/MarketTypes";
import { MarketRules } from "../../market/utils/MarketRules";


export class ExpeditionRunManager {
    static readonly key = "nowchange.expedition.v1";
    private readonly data = new ExpeditionRunData();
    /** 整备页是否停在选图。只影响当前界面，不写入存档。 */
    mapPickOpen = false;
    get error(): string { return this.data.error; }
    constructor(readonly manager: SkillBattleManager, private readonly storage: GameStorage,
        private readonly clock: () => number = () => Date.now(), private readonly currentConfig?: ExpeditionConfig,
        private readonly monotonic: () => number = () => performance.now()) {
        try {
            this.data.savedText = storage.getItem(ExpeditionRunManager.key);
            if (this.data.savedText !== null) {
                const candidate = JSON.parse(this.data.savedText);
                if (candidate?.version !== 5)
                    throw new Error("旧存档无法继续，必须清除后才能游戏");
                if (currentConfig && !Inventory.same(currentConfig,candidate.config))
                    throw new Error("配置已改变，请明确重建探索存档");
                // 旧版 24 槽叠加或旧版 15 槽（10×6）符箓区域按当前 18 槽（12×6 格、每张占 2×2 格、不可叠加）规则重放重建最终状态。
                if (Array.isArray(candidate.state?.talismanStore) &&
                    [24, 15].includes(candidate.state.talismanStore.length)) {
                    if (!Array.isArray(candidate.commands) || !candidate.config || !Number.isSafeInteger(candidate.seed))
                        throw new Error("旧存档无法按新符箓区域规则重建");
                    let state = Rules.start(candidate.config, candidate.seed, candidate.runId), last = candidate.createdAt;
                    for (const entry of candidate.commands) {
                        if (!entry || !Number.isSafeInteger(entry.at) || entry.at < last)
                            throw new Error("旧存档命令无法按新符箓区域规则重建");
                        state = Rules.apply(candidate.config, state, entry.command, entry.at, candidate.seed).state;
                        last = entry.at;
                    }
                    candidate.state = state;
                }
                ExpeditionRunManager.validate(candidate);
                this.data.save = candidate; this.restoreManager();
            }
        } catch (e) { this.data.error = `地图档无法读取，原文保留：${(e as Error).message}`; }
    }
    get archive() { return Core.clone(this.data.save); }
    /** 当前正式入口的配置快照，供界面和服务复用，避免各页面重复读取配置表。 */
    get config(): ExpeditionConfig {
        const config = this.data.save?.config || this.currentConfig;
        if (!config) throw new Error("探索配置尚未初始化");
        return Core.clone(config);
    }
    get inventory() { return this.archive?.state || null; }
    get snapshot(): BuildSave | null {
        const s = this.data.save;
        return !s?.state.flow ? null : Core.clone({version:1,startedAt:s.state.enteredAt!,deadlineAt:s.state.deadlineAt!,
            seed:s.seed,runId:s.runId,config:s.config.build,commands:[],state:s.state.flow});
    }
    get flow() { return this.snapshot?.state || null; }
    get records() { return this.flow?.battles || []; }
    get record() { const a = this.records; return a[a.length-1] || null; }
    get state() { return this.record?.state || null; }
    get token(): BuildToken { return {runId:this.data.save?.runId || "",revision:this.data.save?.state.revision ?? -1}; }
    get remainingMs() { return this.data.save?.state.deadlineAt ? Math.max(0,this.data.save.state.deadlineAt-this.clock()) : 0; }
    get outcome(): "active" | "victory" | "defeat" | "timeout" | "empty" {
        const s = this.data.save?.state;
        return !s ? "empty" : s.result === "timeout" ? "timeout" :
            s.result === "defeat" || s.result === "abandon" ? "defeat" : s.flow?.phase === "battle" ? "active" : "victory";
    }
    get screen(): "start" | "battle" | "settlement" {
        return this.flow?.phase === "battle" ? "battle" : this.inventory?.phase === "ended" ? "settlement" : "start";
    }
    get searching() { return this.data.searchAt !== null; }
    prepare(config: InventoryConfig, seed: number): void {
        this.readable();
        if (this.data.save && this.data.save.state.phase !== "ended") throw new Error("已有进行中的探索");
        this.restartConfirmed(config,seed);
    }
    restartConfirmed(config: InventoryConfig, seed: number): void {
        if (this.currentConfig && !Inventory.same(config,this.currentConfig)) throw new Error("配置不匹配");
        const createdAt = this.clock(), runId = `expedition_${createdAt}_${seed}`, c = config as ExpeditionConfig;
        const state = Rules.start(c,seed,runId);
        // 新档成功写入后才替换内存，重置失败时保留原存档和读取错误。
        this.persist({version:5,runId,createdAt,seed,config:Core.clone(c),commands:[],state});
        this.data.error = "";
        this.pauseSearch(false); this.manager.reset();
    }
    previewMove(command: InventoryCommand, token = this.token) {
        this.readable(); this.checkToken(token); this.expire();
        const s = this.data.save!;
        return Rules.apply(s.config,s.state,command,this.clock(),s.seed);
    }
    inventoryCommand(command: InventoryCommand, token = this.token) {
        if (command.type === "build" || command.type === "timeout") throw new Error("请使用专用入口");
        return this.commit(command,token);
    }
    dispatch(command: Exclude<BuildCommand,{type:"action"}>, token = this.token) {
        if (["extract","abandon"].includes(command.type)) return this.commit({type:command.type as "extract"|"abandon"},token);
        return this.commit({type:"build",command},token);
    }
    mapCommand(command: ExpeditionCommand, token = this.token) {
        if (command.type === "buyMarketGoods" || command.type === "sellMarketItem") throw new Error("交易请使用坊市专用入口");
        if (["travel","realmFight","extract","abandon"].includes(command.type)) {
            this.checkToken(token); this.pauseSearch(); token = this.token;
        }
        return this.commit(command,token);
    }
    previewMarketTrade(command: Extract<ExpeditionCommand, {type:"buyMarketGoods"|"sellMarketItem"}>, token = this.token) {
        this.readable(); this.checkToken(token);
        const save=this.data.save!;
        return Rules.apply(save.config,save.state,command,this.clock(),save.seed);
    }
    buyMarketGoods(goodsId: number, catalog: readonly MarketGoods[], to: InventoryLocation, token = this.token) {
        this.readable(); this.checkToken(token);
        const offer = catalog.find(row => row.id === goodsId);
        MarketRules.validateOffer(this.data.save!.config,offer);
        // 保存成交时的商品配置，后续改价不改变既有扣款和物品重放。
        return this.commit({ type: "buyMarketGoods", offer: Core.clone(offer), to: Core.clone(to) },token);
    }
    sellMarketItem(uid: string, from: InventoryLocation, token = this.token) {
        return this.commit({type:"sellMarketItem",uid,from:Core.clone(from)},token);
    }
    openSource(): void {
        this.readable(); this.expire();
        const s=this.data.save;
        if(!s || s.state.phase!=="active" || s.state.flow?.phase!=="ready" || s.state.flow.pending)
            throw new Error("当前不能打开来源");
        const box=Rules.source(s.state);
        if(box && !box.opened)this.startSearch();
        else if(box && s.state.interactionSource!==s.state.node)this.commit({type:"interactSource"},this.token);
    }
    startSearch(): void {
        this.readable(); this.expire();
        const s = this.data.save;
        if (!s || s.state.phase !== "active" || s.state.flow?.phase !== "ready" || s.state.flow.pending)
            throw new Error("当前不能搜索");
        const box = Rules.source(s.state);
        if (!box || box.revealed === box.entries.length) throw new Error("此处已搜索完毕");
        if (!box.opened)this.commit({type:"openSource"},this.token);
        else if(s.state.interactionSource!==s.state.node)this.commit({type:"interactSource"},this.token);
        if(this.data.save!.state.phase!=="active")return;
        if (this.searching)return;
        this.data.searchAt = this.monotonic(); this.data.searchNode = s.state.node;
    }
    advanceSearch(foreground = true): boolean {
        if (!this.searching) return false;
        if (!foreground) { this.pauseSearch(false); return false; }
        const now = this.monotonic(), elapsed = Math.floor(now-this.data.searchAt!);

        if (elapsed < 0 || elapsed > 1000 || this.data.save?.state.node !== this.data.searchNode) {
            this.pauseSearch(false); return false;
        }
        if (elapsed < Rules.searchCheckpointMs) return false;
        try {
            const deltaMs = Rules.searchCheckpointMs;
            this.commit({type:"search",deltaMs},this.token);
            this.data.searchAt! += deltaMs;
            const box = Rules.source(this.data.save!.state)!;
            if (box.revealed === box.entries.length) this.pauseSearch(false);
            return true;
        } catch (e) { this.pauseSearch(false); throw e; }
    }
    pauseSearch(flush = true): void {
        const at = this.data.searchAt; this.data.searchAt = null; this.data.searchNode = null;
        if (!flush || at === null || this.data.save?.state.phase !== "active") return;
        let elapsed = Math.floor(this.monotonic()-at);
        if (elapsed <= 0 || elapsed > 1000) return;
        while (elapsed > 0) {
            const box = Rules.source(this.data.save!.state);
            if (!box || box.revealed === box.entries.length) break;
            const deltaMs = Math.min(elapsed,Rules.searchCheckpointMs);
            this.commit({type:"search",deltaMs},this.token); elapsed -= deltaMs;
        }
    }
    private readable() { if (this.data.error) throw new Error(this.data.error); }
    private checkToken(token: BuildToken) {
        if (!this.data.save || token.runId !== this.data.save.runId || token.revision !== this.data.save.state.revision)
            throw new Error("页面修订已过期");
    }
    private commit(command: ExpeditionCommand, token: BuildToken) {
        this.readable(); this.checkToken(token); this.expire();
        if (this.data.writing) throw new Error("地图事务正在提交");
        const next = this.archive!, at = this.clock();
        const result = Rules.apply(next.config,next.state,command,at,next.seed);
        next.commands.push({at,command:Core.clone(command)}); next.state = result.state;
        this.persist(next);
        this.restoreManager();
        return result;
    }
    expire(): boolean {
        this.readable();
        if (!this.data.save || this.data.save.state.phase !== "active") return false;
        const at = this.clock();
        if (at >= this.data.save.state.deadlineAt!) {
            this.pauseSearch(false);
            const next = this.archive!, command: ExpeditionCommand = {type:"timeout"};
            next.state = Rules.apply(next.config,next.state,command,at,next.seed).state;
            next.commands.push({at,command}); this.persist(next,false); return true;
        }
        if (Rules.pendingWarnings(this.data.save.config,this.data.save.state,at).length) {
            const next = this.archive!, command: ExpeditionCommand = {type:"warnings"};
            next.state = Rules.apply(next.config,next.state,command,at,next.seed).state;
            next.commands.push({at,command}); this.persist(next);
        }
        return false;
    }
    resetConfirmed(): void {
        if (this.data.writing || this.storage.getItem(ExpeditionRunManager.key) !== this.data.savedText) throw new Error("存档正在写入或已被其他页面改变");
        this.storage.removeItem(ExpeditionRunManager.key);
        this.data.save = null; this.data.savedText = null; this.data.error = ""; this.pauseSearch(false); this.manager.reset();
    }
    private restoreManager() { this.manager.reset(); }
    private persist(next: ExpeditionSave, deadline = true) {
        if (this.data.writing) throw new Error("地图事务正在提交");
        this.data.writing = true;
        try {
            ExpeditionRunManager.validate(next);
            if (this.storage.getItem(ExpeditionRunManager.key) !== this.data.savedText) throw new Error("存档已被其他页面改变，请刷新");
            const text = JSON.stringify(next);
            if (deadline && next.state.deadlineAt !== null && this.clock() >= next.state.deadlineAt)
                throw new Error("提交达到截止，操作未保存");
            this.storage.setItem(ExpeditionRunManager.key,text);
            this.data.savedText = text; this.data.save = Core.clone(next);
        } finally { this.data.writing = false; }
    }
    static validate(save: ExpeditionSave): void {
        if (!save || save.version !== 5 || !Number.isSafeInteger(save.createdAt) || save.createdAt < 0 ||
            save.runId !== `expedition_${save.createdAt}_${save.seed}` || !Array.isArray(save.commands) || save.commands.length > 8192)
            throw new Error(save?.version === 5 ? "地图档版本或标识无效" : "旧存档无法继续，必须清除后才能游戏");
        let state = Rules.start(save.config,save.seed,save.runId), last = save.createdAt;
        for (const entry of save.commands) {
            if (!entry || !Number.isSafeInteger(entry.at) || entry.at < last) throw new Error("操作时间逆序");
            state = Rules.apply(save.config,state,entry.command,entry.at,save.seed).state; last = entry.at;
        }
        if (!Inventory.same(state,save.state)) throw new Error("地图、战斗、物品或搜索与完整重放不一致");
    }
}
