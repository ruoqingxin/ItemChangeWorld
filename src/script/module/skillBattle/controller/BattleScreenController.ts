import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { BattleRules } from "../utils/BattleRules";
import type { ExpeditionRunManager } from "../../expedition/manager/ExpeditionRunManager";
import type { BattleAction, BattleEvent, BattleResult } from "../types/BattleTypes";

import { UIManager } from "../../../games/ui/UIManager";
import { SkillBattleConfirmView } from "../../gameplay/view/SkillBattleConfirmView";
import { SkillBattleReportView } from "../view/SkillBattleReportView";
import { SkillBattleBuildInfoView } from "../../build/view/SkillBattleBuildInfoView";
import { placeInDesign, visitRegion } from "../../gameplay/utils/GameplayLayout";
import type { SkillBattlePage } from "../../gameplay/utils/GameplayLayout";
import { BY_SKILL, traitDescription } from "../utils/CombatConfig";
import { attributes, bloodCost, intent, skillCost } from "../utils/CombatEngine";
import type { CombatState, StatusType } from "../types/CombatTypes";
import { BattleCardRenderer } from "../render/BattleCardRenderer";
import type { IBattleCardEnemy, IBattleCardModel, IBattleCardOption,
    IBattleCardPotion, IBattleCardSkill } from "../render/BattleCardRenderer";
import type { CombatRenderer, CombatRendererFactory } from "../../gameplay/utils/CombatRendererFactory";

type Screen = "start" | "battle" | "settlement";
export type BattleScreenControllerSession = ExpeditionRunManager;
/** 战斗与结算统一沿用「末法残景 · 温铜克制」的暖炭灰铜色。 */
const colors = { text: "#ece4d5", muted: "#a99d8c", gold: "#c99d6c", jade: "#a3d0ae",
    red: "#e3907a", blue: "#96b8d2", fill: "rgba(44,39,36,0.92)", line: "#95806b" };


export class BattleScreenController {
    readonly buttons: { [key: string]: Laya.GWidget } = {};
    readonly labels: { [key: string]: Laya.GTextField } = {};
    protected selected: BattleAction | null = null;
    protected notice = "";
    protected opened = false;
    protected busy = false;
    protected resetConfirm = false;
    protected overlay: "log" | "build" | null = null;
    private queue: BattleEvent[] = [];
    protected root: Laya.GWidget;
    private viewport: Laya.GWidget;
    protected elements: { [key: string]: Laya.GWidget } = {};
    protected modalOpen = false;
    private popup: UIBaseView;
    /** 结算中的招式 code，用于区分物理/法术命中色。 */
    private pendingSkillCode = "";
    /** 静态立绘卡片渲染器，战斗屏专用；其他屏隐藏。 */
    private cards: CombatRenderer | null = null;
    /** 当前瞄准的敌人下标，对应 CombatState.enemies 与 BattleAction.target。 */
    private targetIndex = 0;
    /** 结算中的命中目标，供卡片受击动画定位。 */
    private pendingTargetIndex = 0;
    private readonly qKeys = ["skill1","skill2","skill3","skill4","upgrade0","qFall","qEnd"];
    protected readonly view: UIBaseView;

    /**
     * 当前招式的实时预览。目标或状态变化后不缓存旧结果，避免确认令牌过期。
     * 药品与招式共用同一入口，选择后即可看到预计伤害与资源变化。
     */
    private get previewResult(): BattleResult | null {
        if (!this.selected || this.busy || !this.session.state) return null;
        try { return this.session.preview(this.selected); }
        catch { return null; }
    }
    /** 通过预制体中已绑定的语义名称访问控件子节点。 */
    protected part(name: string, suffix: string): Laya.GWidget {
        const direct = this.elements[`${name}${suffix}`] || this.view.getElement(`${name}${suffix}`, false);
        if (direct) return direct;
        const parent = this.elements[name] || this.view.getElement(name, false);
        const child = parent?.getChildByName(`${name}${suffix}`) as Laya.GWidget;
        if (child) return child;
        const find = (node: Laya.Node): Laya.GWidget | null => {
            for (let i = 0; i < node.numChildren; i++) {
                const candidate = node.getChildAt(i) as Laya.GWidget;
                if (candidate.name === `${name}${suffix}`) return candidate;
                const nested = candidate.numChildren ? find(candidate) : null;
                if (nested) return nested;
            }
            return null;
        };
        return find(this.view.view) ||
            this.view.getElement(`txt_${name}`, false) ||
            this.view.getElement(`img_${name}`, false);
    }
    protected namedChild(_node: Laya.Node, name: string): Laya.GWidget {
        return this.elements[name] || this.view.getElement(name, false);
    }
    /** 渲染器工厂：旧界面沿用旧实现，新战斗界面传入新渲染器工厂。 */
    private readonly rendererFactory: CombatRendererFactory;

    constructor(view: UIBaseView, readonly session: BattleScreenControllerSession,
        protected readonly navigate: (screen: SkillBattlePage) => void, readonly screen: Screen,
        readonly pageRole: SkillBattlePage = screen, rendererFactory?: CombatRendererFactory) {
        this.rendererFactory = rendererFactory || ((v, root, buttons, callbacks) =>
            new BattleCardRenderer(v, root, buttons, callbacks));
        this.view = view;
        this.viewport = view.view;
        this.root = view.getElement<Laya.GWidget>("adapter", false) || view.view;
        visitRegion(view, view.view, child => {
            if (child.name === "box_inventory_popup") return false;
            // 大厅返回按钮由所属界面管理，不参与战斗和储物区域的显隐。
            if (child.name === "btn_lobby_back") return false;
            this.elements[child.name] = child;
            if (child.name === "inventoryRoot" || child.name === "expeditionRoot") return false;
            if (child instanceof Laya.GTextField) {
                this.labels[child.name] = child;
                // 定版文本的字号、颜色与字体由预制体指定，代码不再统一覆盖。
                child.textIns.bgColor = null as any;
                child.textIns.borderColor = null as any;
            } else if (view.getElement(`txt_${child.name}`, false) instanceof Laya.GTextField ||
                view.getElement(`${child.name}Text`, false) instanceof Laya.GTextField) {
                this.buttons[child.name] = child;
                this.labels[`txt_${child.name}`] = view.getElement<Laya.GTextField>(`txt_${child.name}`);
                return false;
            }
        });
        for (let i = 1; i <= 4; i++) {
            const name = `img_skill${i}`;
            const icon = view.getElement<Laya.GWidget>(name, false);
            if (icon) this.elements[name] = icon;
        }
        // 通过预制体映射统一绑定按钮。
        for (const key of Object.keys(this.buttons)) {
            const button = view.getElement<Laya.GWidget>(key, false);
            if (!button) throw new Error(`预制按钮未绑定：${key}`);
            button.on(Laya.Event.CLICK, this, () => this.command(key));
        }
        const resizeBackdrop = () => {
            if (this.elements.result?.visible) this.backdrop();
        };
        this.viewport.on(Laya.Event.RESIZE, this, resizeBackdrop);
        this.root.on(Laya.Event.MOVED, this, resizeBackdrop);
        this.elements.result?.parent?.on(Laya.Event.MOVED, this, resizeBackdrop);
        this.root.on(Laya.Event.RESIZE, this, () => Laya.timer.callLater(this, this.resizeLayout));
        // 卡片渲染器由界面注入：旧界面复用按钮热区，新界面直接绑定版节点。
        this.cards = this.rendererFactory(this.view, this.root, this.buttons, {
            onSkill: key => this.run(() => this.command(key)),
            onCast: () => this.run(() => this.command("confirm")),
            onTarget: index => this.run(() => this.castAt(index)),
            onPotion: slot => this.run(() => this.command(`pouch${slot}`)),
            onReport: () => this.run(() => this.command("battleReport")),
            onBuild: () => this.run(() => this.command("build")),
        });
        BattleCardRenderer.preload().then(() => {
            if (this.opened && this.screen === "battle") this.refresh();
        });
        Object.assign(this.root as any, { skillBattleController: this, session, buttons: this.buttons });
    }
    openHubScreen(): void { this.open(); }
    openEncounter(): void { this.open(); }
    openSettlementScreen(): void { this.open(); }
    resizeTo(_view: Laya.GWidget): void { this.root.scale(1, 1); }
    protected resizeLayout(): void {
        if (this.opened) this.refresh();
    }
    suspend(): void {
        this.opened = false; this.busy = false; this.queue = [];
        if (this.cards) this.cards.visible = false;
        this.popup?.close();
        this.popup = null; this.modalOpen = false;
        Laya.timer.clearAll(this);
        const numbers = this.labels.numbers;
        if (numbers) Laya.Tween.clearAll(numbers);
    }
    startRun(): void { this.navigate("map"); }
    private open(): void {
        this.opened = true; this.busy = false;
        this.overlay = null; this.resetConfirm = false; this.notice = "";
        this.targetIndex = 0;
        this.resetSelection();
        this.refresh();
        Laya.timer.loop(250, this, this.tick);
    }
    private tick(): void {
        if (!this.opened) return;
        this.run(() => {
            if (this.session.expire() || (this.screen === "battle" && this.session.outcome !== "active")) {
                if (!this.busy) this.navigate("settlement");
            } else {
                const time = this.timeText();
                if (this.screen === "battle") this.cards?.setTime(time);
                if (this.labels.upgrades?.visible) this.labels.upgrades.text = time;
                if (this.labels.currency?.visible) this.labels.currency.text = time;
            }
        }, false);
    }
    protected run(fn: () => void, refresh = true): void {
        try { fn(); }
        catch (error) {
            this.notice = (error as Error).message;
            if (this.opened && !refresh) this.refresh();
        }
        if (this.opened && refresh) this.refresh();
    }
    protected format(n: number): string { return String(n); }
    protected command(key: string): void {
        if (this.modalOpen) return;
        this.run(() => {
            if (this.busy) return;
            if (this.resetConfirm) {
                if (key === "resetNo") this.resetConfirm = false;
                if (key === "resetYes") { this.session.resetConfirmed(); this.resetConfirm = false; this.navigate("start"); }
                return;
            }
            if (key === "reset") { this.resetConfirm = true; return; }
            if (key === "newRun") { this.startRun(); return; }
            if (key === "hub" || key === "loot") { this.navigate("start"); return; }
            if (key === "battleReport" || (key === "report" && this.screen !== "start")) {
                this.openReport(); return;
            }
            if (key === "build" && this.screen !== "start") { this.openReport(true); return; }
            if (this.screen === "start") return;
            if (this.screen !== "battle") return;
            if (key === "cancel") { this.resetSelection(); return; }
            if (key === "confirm") { this.confirm(); return; }
            {
                if(key==="qIntent1" && this.selected?.type==="skill" && this.selected.code==="pierce") {
                    this.select({...this.selected,consumeMark:this.selected.consumeMark===false});return;
                }
                const cleanseIndex=["qIntent1","qIntent2","qIntent3","qIntent4"].indexOf(key);
                if(cleanseIndex>=0 && this.selected?.type==="skill" && ["cleanse","frostheal"].includes(this.selected.code)) {
                    const types=[...new Set(this.session.state.combat.p.statuses.map(s=>s.type))];
                    const type=types[cleanseIndex];if(!type)return;
                    let chosen=(this.selected.cleanseTypes||[]).slice();
                    if(chosen.includes(type))chosen=chosen.filter(t=>t!==type);
                    else {
                        if(chosen.length>=BY_SKILL[this.selected.code].effect.cleanseTypes)chosen.pop();
                        chosen.push(type);
                    }
                    this.select({...this.selected,cleanseTypes:chosen});return;
                }
                const i=this.qKeys.indexOf(key);
                if(i>=0) {
                    const code=i===0?"basic":i===1?"guard":this.session.state?.combat.build.skills[i-2];
                    if(code){
                        const skill=BY_SKILL[code],types=[...new Set(this.session.state.combat.p.statuses.map(s=>s.type))];
                        this.select(i<2?{type:code as "basic"|"guard"}:{type:"skill",code,target:0,
                            ...(skill.effect.cleanseTypes?{cleanseTypes:types.slice(0,skill.effect.cleanseTypes)}:{})});
                    }
                    return;
                }
            }
            if (/^pouch[0-4]$/.test(key)) {
                const item = this.session.state?.pouch[Number(key.slice(5))];
                if (!item) return;
                this.select({ type: "potion", itemUid: item.itemUid });
                // 丹药不消耗行动，点格即服，定版交互中没有确认按钮。
                if (this.previewResult?.ok) this.confirm();
                return;
            }
        });
    }
    /** 目标阵亡或下标越界时自动改瞄第一个存活敌人，避免主钮对着尸体静默失效。 */
    private syncTarget(): void {
        const enemies = this.session.state?.combat.enemies;
        if (!enemies?.length) return;
        const current = enemies[this.targetIndex];
        if (current && current.hp > 0) return;
        const next = enemies.findIndex(e => e.hp > 0);
        this.targetIndex = next >= 0 ? next : 0;
        // 已选招式里的 target 也要跟着换，否则预览仍指向阵亡目标。
        if (this.selected?.type === "skill") {
            this.selected = { ...this.selected, target: this.targetIndex };
        }
    }
    private select(action: BattleAction): void {
        // 招式始终带上当前瞄准的敌人，保证预览与出招使用同一个目标。
        this.selected = action.type === "skill" ? { ...action, target: this.targetIndex } : action;
        const result = this.previewResult;
        this.notice = result && result.ok === false ? result.reason : "";
    }
    /** 点任意存活敌人卡：改瞄该敌人并以当前主钮招式立即出招，无确认按钮。 */
    private castAt(index: number): void {
        const enemy = this.session.state?.combat.enemies[index];
        if (!enemy || enemy.hp <= 0) return;
        this.targetIndex = index;
        const action = this.selected;
        if (action) this.select(action.type === "skill" ? { ...action, target: index } : action);
        this.confirm();
    }
    /** 招式不可用时给出可读原因，判断顺序与 CombatEngine.legal 一致。 */
    private skillBlockReason(c: CombatState, code: string): string {
        const p = c.p, skill = BY_SKILL[code];
        if (!skill) return "招式不存在";
        const cost = skillCost(c, code);
        if (p.mp < cost) return `灵力不足 · 需 ${cost}`;
        const cd = Math.max(0, (p.cds[code] ?? 0) - p.turns);
        if (cd > 0) return `冷却中 · ${cd} 回合`;
        if (skill.uses && (p.uses[code] ?? 0) >= skill.uses) return "本场次数已尽";
        if (["bloodrage", "bloodcast", "convert"].includes(code) && p.hp <= bloodCost(c)) return "气血不足以血偿";
        if (code === "execute") return "目标未达处决条件";
        return "当前不可用";
    }
    /** 小钮标签只有 52px，不可用原因压缩成两三个字。 */
    private shortBlockReason(reason: string, cd: number): string {
        if (reason.startsWith("灵力")) return "灵力";
        if (reason.startsWith("冷却")) return `冷 ${cd}`;
        if (reason.includes("次数")) return "用尽";
        if (reason.includes("血偿")) return "血偿";
        if (reason.includes("处决")) return "处决";
        return "不可用";
    }
    /** 默认主钮：优先挑第一个当前合法的主动招式，其次普攻。 */
    private defaultAction(): BattleAction | null {
        const state = this.session.state, setup = this.session.record?.setup;
        if (!state || !setup) return null;
        const skills = state.combat.build.skills;
        const codeFor = (i: number) => i === 0 ? "basic" : i === 1 ? "guard" : skills[i - 2];
        for (const i of [2, 3, 4, 5, 6, 0, 1]) {
            const code = codeFor(i);
            if (!code || !BY_SKILL[code]) continue;
            const action: BattleAction = i < 2 ? { type: code as "basic" | "guard" }
                : { type: "skill", code, target: this.targetIndex };
            try {
                if (BattleRules.resolve(setup, state, action).ok) return action;
            } catch { /* 当前不可用的招式跳过 */ }
        }
        return { type: "basic" };
    }
    /** 主钮始终保留一个招式，取消与结算后不留空。 */
    private resetSelection(): void {
        this.selected = this.defaultAction();
        this.notice = "";
    }
    private confirm(): void {
        this.syncTarget();
        const action = this.selected, preview = this.previewResult;
        // 不可用仍允许点主钮，但要立刻给出原因，绝不静默无反馈。
        if (!action || !preview?.ok) {
            const reason = preview && preview.ok === false ? preview.reason : "";
            this.notice = action ? (reason || "当前招式不可用") : "请先选择招式";
            this.refresh();
            Laya.timer.once(1800, this, this.clearNotice);
            return;
        }
        const result = this.session.confirm(action, preview.preview.token);
        if (result.ok === false) {
            this.notice = result.reason; this.resetSelection(); return;
        }
        this.pendingSkillCode = action.type === "skill" ? action.code : "";
        this.pendingTargetIndex = this.targetIndex;
        this.resetSelection();
        this.queue = result.events.slice(); this.busy = true;
        this.refresh(); this.playNext();
    }
    /** 失败提示只停留一瞬，避免「灵力不足」常驻挡住说明浮层。 */
    private clearNotice(): void {
        if (!this.notice) return;
        this.notice = "";
        if (this.opened) this.refresh();
    }
    private playNext(): void {
        if (!this.opened) return;
        const event = this.queue.shift();
        if (!event) {
            if (this.session.outcome !== "active") {
                this.busy = false; this.refresh();
                this.navigate("settlement");
            } else {
                this.playTurnTransition(() => {
                    this.busy = false; this.refresh();
                });
            }
            return;
        }
        if (event.type === "damage") {
            this.playDamageEvent(event);
            return;
        }
        Laya.timer.once(160, this, this.playNext);
    }

    /** 出招时序沿用 380ms（打敌人）/ 420ms（打我方），动作改由卡片位移表达。 */
    private playDamageEvent(event: Extract<BattleEvent, { type: "damage" }>): void {
        const isEnemyTarget = event.target === "enemy";
        if (isEnemyTarget) this.cards?.playCast(this.pendingTargetIndex);
        Laya.timer.once(isEnemyTarget ? 380 : 420, this,
            () => this.showDamageResult(event, isEnemyTarget));
    }

    private showDamageResult(event: Extract<BattleEvent, { type: "damage" }>, enemyTarget: boolean): void {
        // 命中：后仰 + 骨白/余烬橙薄闪 + 伤害飘字 + 血条残影，不换立绘。
        const magic = enemyTarget && BY_SKILL[this.pendingSkillCode]?.kind === 2;
        // 先刷新血条（触发旧血量残影），再播卡片位移，避免重绘把位移复位。
        this.refresh();
        this.cards?.playImpact(enemyTarget ? "enemy" : "player", this.pendingTargetIndex,
            event.hpLoss, event.absorbed, !!magic);
        Laya.timer.once(900, this, this.playNext);
    }

    /** 回合切换只做一次极轻暗角呼吸，定版不显示大字回合提示。 */
    private playTurnTransition(onComplete: () => void): void {
        this.cards?.playRoundBreath();
        Laya.timer.once(660, this, () => {
            this.refresh();
            Laya.timer.once(200, this, onComplete);
        });
    }
    refresh(): void {
        if (this.resetConfirm) { this.renderReset(); return; }
        if (this.overlay) { this.renderOverlay(); return; }
        for (const key of Object.keys(this.elements)) this.elements[key].visible = key === "screenBackground";
        if (this.cards) this.cards.visible = this.screen === "battle";
        if (this.screen === "start") this.renderStart();
        else if (this.screen === "battle") this.renderBattle();
        else this.renderSettlement();
    }
    protected text(key: string, value: string, x: number, y: number, w: number, h: number,
        fontSize = 20, color: string = colors.text): void {
        const label = this.labels[key];
        if (!label) throw new Error(`预制缺少文本 ${key}`);
        label.visible = true; placeInDesign(label, this.root, x, y); label.size(w, h);
        label.text = value; label.fontSize = fontSize; label.color = color;
        label.textIns.color = color; label.textIns.wordWrap = true;
    }
    protected button(key: string, value: string, x: number, y: number, w: number, h = 54,
        enabled = true, selected = false): void {
        const button = this.buttons[key];
        if (!button) throw new Error(`预制缺少按钮 ${key}`);
        button.visible = true; placeInDesign(button, this.root, x, y); button.size(w, h); button.alpha = enabled ? 1 : 0.48;
        button.mouseEnabled = enabled;
        button.graphics.clear();
        button.graphics.drawRect(0, 0, w, h, selected ? "#314e3e" : colors.fill,
            selected ? colors.gold : colors.line, selected ? 2 : 1);
        const label = this.buttonLabel(key);
        label.pos(6, 4); label.size(w - 12, h - 8); label.text = value; label.fontSize = 18;
        label.color = selected ? colors.gold : colors.text;
        label.textIns.color = label.color; label.textIns.wordWrap = true;
    }
    private buttonLabel(key: string): Laya.GTextField {
        const label = this.labels[`txt_${key}`];
        if (!label) throw new Error(`按钮文本未绑定：${key}`);
        return label;
    }

    private statusSummary(statuses: Array<{ type: StatusType }>): string {
        const names: Record<StatusType, string> = { bleed: "流血", burn: "灼烧", chill: "寒意", mark: "雷印" };
        const active = (Object.keys(names) as StatusType[])
            .map(type => ({ name: names[type], count: statuses.filter(status => status.type === type).length }))
            .filter(item => item.count > 0)
            .map(item => `${item.name} ${item.count}`);
        return active.join(" · ");
    }

    protected backdrop(): void {
        const result = this.elements.result;
        // 新战斗界面只用于 battle 屏，不含结算遮罩节点。
        if (!result) return;
        result.visible = true; result.graphics.clear();
        const origin = result.globalToLocal(this.viewport.localToGlobal(new Laya.Point()));
        result.graphics.drawRect(origin.x, origin.y, this.viewport.width, this.viewport.height, "rgba(12,20,16,0.88)");
    }
    protected timeText(): string {
        if (!this.session.snapshot) return "单场试炼";
        const s = Math.ceil(this.session.remainingMs / 1000);
        return `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
    }
    protected renderStart(): void { this.navigate("map"); }
    protected renderBattle(): void {
        if (!this.session.record) { this.navigate("start"); return; }
        this.renderCombat();
    }
    /** 战斗屏：把战斗状态组装成渲染数据，交给卡片渲染器绘制。 */
    private renderCombat(): void {
        this.syncTarget();
        const record = this.session.record, s = record.state, c = s.combat;
        const enabled = !this.busy && s.phase === "player_input";
        const preview = this.previewResult;
        // 预制体文本节点作为语义镜像保留，视觉统一由卡片渲染器呈现；
        // 新战斗界面若不含这些兼容节点，跳过即可，不能因此阻塞出招。
        const mirror = (key: string, value: string) => {
            const node = this.labels[key];
            if (node) node.text = value;
        };
        mirror("round", `第 ${c.round} 回合 · 一次行动`);
        mirror("durability", this.statusSummary(c.p.statuses));
        mirror("event", this.notice || (this.busy ? "招式结算中" : ""));

        const intentNames: Record<string, string> = { strike: "普攻", flurry: "连击", heavy: "重击",
            bolt: "灵弹", ignite: "点火", frost: "寒霜", charge: "蓄力", slam: "重砸", storm: "雷暴",
            guard: "防御", ward: "结界", mend: "疗伤", purify: "净化", drain: "噬血" };
        // 遍历 combat.enemies 渲染多敌人卡片，不再写死 enemies[0]。
        const enemies: IBattleCardEnemy[] = c.enemies.map((e, index) => {
            const code = intent(e, c.round + (e.speed > c.p.speed ? 1 : 0));
            return {
                index, name: e.name, hp: e.hp, maxHp: e.maxHp, shield: e.shield,
                intentLabel: intentNames[code] || code,
                intentValue: e.a,
                intentExtra: e.charged ? "已蓄力" : "",
                statuses: this.statusList(e.statuses),
                dead: e.hp <= 0,
                dimmed: index !== this.targetIndex && c.enemies.length > 1,
                // 所有存活敌人卡都可点：点哪张就以当前主钮招式打哪张。
                targetable: e.hp > 0 && enabled,
                highlight: index === this.targetIndex && c.enemies.length > 1,
                predictedDamage: index === this.targetIndex && preview?.ok
                    ? preview.preview.enemyHpLoss : 0,
                predictedNote: "",
            };
        });

        const skills: IBattleCardSkill[] = [];
        for (let i = 0; i < this.qKeys.length; i++) {
            const key = this.qKeys[i];
            const code = i === 0 ? "basic" : i === 1 ? "guard" : c.build.skills[i - 2];
            const skill = BY_SKILL[code];
            if (!skill) continue;
            const action: BattleAction = i < 2 ? { type: code as "basic" | "guard" }
                : { type: "skill", code, target: this.targetIndex };
            let legal = true;
            try { legal = BattleRules.resolve(record.setup, s, action).ok; } catch { legal = false; }
            const cd = Math.max(0, (c.p.cds[code] ?? 0) - c.p.turns);
            const remain = skill.uses ? Math.max(0, skill.uses - (c.p.uses[code] ?? 0)) : 0;
            const cost = skillCost(c, code);
            const disabledReason = enabled && !legal ? this.skillBlockReason(c, code) : "";
            skills.push({
                key, name: skill.name, cost,
                // 灰掉的小钮直接写明原因，不再只显示「余 N」让人猜。
                tag: disabledReason ? this.shortBlockReason(disabledReason, cd)
                    : cd > 0 ? `冷 ${cd}` : skill.uses ? `余 ${remain}` : "",
                enabled: enabled && legal,
                disabledReason,
                description: skill.description,
                kindText: `灵力 ${cost} · ${skill.kind === 2 ? "法术" : "物理"} · 单攻`,
                expectedDamage: 0,
                cdText: cd > 0 ? `${cd} 回合` : "无",
            });
        }

        const selectedCode = this.selected?.type === "skill" ? this.selected.code : this.selected?.type;
        const buildIndex = c.build.skills.indexOf(selectedCode || "");
        const selectedIndex = selectedCode === "basic" ? 0 : selectedCode === "guard" ? 1
            : buildIndex >= 0 ? buildIndex + 2 : 0;
        const selectedKey = this.qKeys[selectedIndex] || this.qKeys[0];
        const selectedSkill = skills.find(item => item.key === selectedKey);
        const mainTag = selectedSkill
            ? (selectedSkill.kindText.includes("法术") ? "单攻 · 法术" : "单攻 · 物理") : "";
        const mainEnabled = !!selectedSkill?.enabled;
        // 锁暗期由遮罩统一提示，不把技能原因混进来。
        const mainReason = enabled && selectedSkill && !selectedSkill.enabled
            ? (selectedSkill.disabledReason || "当前不可用") : "";

        const potions: IBattleCardPotion[] = [];
        for (let i = 0; i < 5; i++) {
            const item = s.pouch[i];
            potions.push({
                slot: i,
                icon: item ? `ui/atlas/module/inventory/item-${item.itemId}.png` : "",
                enabled: enabled && !!item && !s.potionUsed,
            });
        }
        const potionHint = s.potionUsed ? "本回合已用药" : "每回合限用一次";

        // 招式附加选项（保留雷印、净化状态）沿用预制体 qIntent 键位。
        const options: IBattleCardOption[] = [];
        const selected = this.selected;
        if (selected?.type === "skill" && selected.code === "pierce") {
            options.push({ key: "qIntent1", label: selected.consumeMark === false ? "保留雷印" : "消耗雷印穿甲",
                selected: selected.consumeMark === false });
        } else if (selected?.type === "skill" && ["cleanse", "frostheal"].includes(selected.code)) {
            const names: Record<StatusType, string> = { bleed: "流血", burn: "灼烧", chill: "寒意", mark: "雷印" };
            [...new Set(c.p.statuses.map(x => x.type))].slice(0, 4).forEach((type, i) => {
                options.push({ key: `qIntent${i + 1}`, label: `净化${names[type]}`,
                    selected: selected.type === "skill" && !!selected.cleanseTypes?.includes(type) });
            });
        }

        const model: IBattleCardModel = {
            round: c.round, time: this.timeText(),
            player: { name: "散修", hp: s.player.hp, maxHp: s.player.maxHp,
                mp: s.player.mp, maxMp: s.player.maxMp,
                armor: Math.round(attributes(c).armor), statuses: this.statusList(c.p.statuses) },
            enemies, skills, selectedKey, mainTag, mainEnabled, mainReason,
            expectedDamage: preview?.ok ? preview.preview.enemyHpLoss : 0,
            // 定版说明浮层只留「预计伤害 / 冷却」，资源变化不再挤第三行。
            expectedNote: "",
            potions, potionHint, options,
            notice: this.notice,
            locked: !enabled,
            lockText: this.busy ? "招式结算中 · 不可操作" : "敌方行动中 · 不可操作",
            enemyTurn: !enabled,
        };
        this.cards?.render(model);
    }

    /** 状态小牌文字：按状态类型聚合层数。 */
    private statusList(statuses: Array<{ type: StatusType }>): string[] {
        const names: Record<StatusType, string> = { bleed: "流血", burn: "灼烧", chill: "寒意", mark: "雷印" };
        return (Object.keys(names) as StatusType[])
            .map(type => ({ name: names[type], count: statuses.filter(x => x.type === type).length }))
            .filter(item => item.count > 0)
            .map(item => `${item.name} ×${item.count}`);
    }
    protected renderSettlement(): void {
        const f=(n:number)=>this.format(n);
        this.backdrop();
        const record = this.session.record, s = record?.state;
        this.text("overlayBrand", "末法寻仙", 32, 20, 420, 44, 26, colors.gold);
        this.text("resultTitle", { victory: "试炼胜利", defeat: "试炼失败", timeout: "试炼超时",
            active: "试炼进行中", empty: "暂无试炼" }[this.session.outcome], 290, 88, 700, 58, 32, colors.gold);
        this.text("resultDetail", s ? `生命 ${f(s.player.hp)}/${f(s.player.maxHp)}    灵力 ${f(s.player.mp)}/${f(s.player.maxMp)}\n耐久 ${s.weapon ? `${s.weapon.durability}/${s.weapon.maxDurability}` : "无武器"}    主行动 ${s.mainActions}    用药 ${record!.actions.filter(row => row.action.type === "potion").length}`
            : "", 200, 190, 880, 110, 24);
        this.text("section", record ? `${record.setup.enemy.name}    第 ${this.session.records.length} 场` : "",
            170, 340, 940, 40, 22, colors.jade);
        this.text("overlayMessage", this.notice, 170, 470, 940, 70, 18, colors.red);
        this.button("report", "战斗记录", 170, 600, 240, 54, !!record);
        this.button("lootClose", "继续试炼", 490, 600, 290, 54,
            this.session.outcome === "victory" && this.session.remainingMs > 0);
        this.button("hub", "返回据点", 860, 600, 240);
    }
    protected renderReset(): void {
        this.requestConfirmation("清除本次试炼？", "仅清除当前试炼档，其他存档保留。", () => {
            this.session.resetConfirmed(); this.resetConfirm = false; this.navigate("start");
        }, "确认清除");
    }
    protected requestConfirmation(title: string, detail: string, confirm: () => void, confirmText = "确认"): void {
        if (this.modalOpen || !this.opened) return;
        this.modalOpen = true;
        this.popup = UIManager.ins().openForm(SkillBattleConfirmView, {
            title, detail, confirmText, confirm,
            closed: () => {
                this.modalOpen = false; this.popup = null; this.resetConfirm = false;
                if (this.opened) this.refresh();
            },
        });
    }
    protected openReport(build = false): void {
        this.overlay = build ? "build" : "log";
        this.renderOverlay();
    }
    protected renderOverlay(): void {
        if (this.modalOpen || !this.opened) return;
        const build = this.overlay === "build";
        const records = (build ? [this.session.record].filter(Boolean) : this.session.records).map((record,index) => {
            let lines: string[] = [];
            lines=build?[...record.setup.skills.map(k=>`${BY_SKILL[k].name} · ${BY_SKILL[k].description}`),
                ...record.state.equipment.map(g=>`${g.name} · ${traitDescription(g.instance)}`)]:record.state.combat.log.slice();
            return { title: build ? record.setup.enemy.name : `第 ${index + 1} 场 · ${record.setup.enemy.name}`, lines };
        });
        this.modalOpen = true;
        const request = {
            title: build ? "当前构筑" : "战斗记录", records,
            closed: () => {
                this.overlay = null; this.modalOpen = false; this.popup = null;
                if (this.opened) this.refresh();
            },
        };
        this.popup = build
            ? UIManager.ins().openForm(SkillBattleBuildInfoView, request)
            : UIManager.ins().openForm(SkillBattleReportView, request);
    }

}
