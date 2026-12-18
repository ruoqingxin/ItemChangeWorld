import type { UIBaseView } from "../../../games/ui/UIBaseView";
import type { ExpeditionRunManager } from "../../expedition/manager/ExpeditionRunManager";
import { UIManager } from "../../../games/ui/UIManager";
import { SkillBattleConfirmView } from "../../gameplay/view/SkillBattleConfirmView";
import { SkillBattleReportView } from "../view/SkillBattleReportView";
import { SkillBattleBuildInfoView } from "../../build/view/SkillBattleBuildInfoView";
import { placeInDesign, visitRegion } from "../../gameplay/utils/GameplayLayout";
import type { SkillBattlePage } from "../../gameplay/utils/GameplayLayout";
import { BY_SKILL, traitDescription } from "../utils/CombatConfig";
import type { CombatRendererFactory } from "../../gameplay/utils/CombatRendererFactory";
import { showMessageTip } from "../../tips/view/UIMessageTipView";

type Screen = "start" | "battle" | "settlement";
export type BattleScreenControllerSession = ExpeditionRunManager;
/** 战斗与结算统一沿用「末法残景 · 温铜克制」的暖炭灰铜色。 */
const colors = { text: "#ece4d5", muted: "#a99d8c", gold: "#c99d6c", jade: "#a3d0ae",
    red: "#e3907a", blue: "#96b8d2", fill: "rgba(44,39,36,0.92)", line: "#95806b" };


export class BattleScreenController {
    readonly buttons: { [key: string]: Laya.GWidget } = {};
    readonly labels: { [key: string]: Laya.GTextField } = {};
    protected notice = "";
    protected opened = false;
    /** 探索结算页返回大厅。其他页面不使用。 */
    onExitToLobby: (() => void) | null = null;
    protected busy = false;
    protected resetConfirm = false;
    protected overlay: "log" | "build" | null = null;
    protected root: Laya.GWidget;
    private viewport: Laya.GWidget;
    protected elements: { [key: string]: Laya.GWidget } = {};
    protected modalOpen = false;
    private popup: UIBaseView;
    protected readonly view: UIBaseView;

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
    constructor(view: UIBaseView, readonly session: BattleScreenControllerSession,
        protected readonly navigate: (screen: SkillBattlePage) => void, readonly screen: Screen,
        readonly pageRole: SkillBattlePage = screen, _rendererFactory?: CombatRendererFactory) {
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
        this.opened = false; this.busy = false;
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
                if (this.labels.upgrades?.visible) this.labels.upgrades.text = time;
                if (this.labels.currency?.visible) this.labels.currency.text = time;
            }
        }, false);
    }
    protected run(fn: () => void, refresh = true): void {
        try { fn(); }
        catch (error) {
            this.notice = (error as Error).message;
            showMessageTip(this.notice);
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
        });
    }
    refresh(): void {
        if (this.resetConfirm) { this.renderReset(); return; }
        if (this.overlay) { this.renderOverlay(); return; }
        for (const key of Object.keys(this.elements)) this.elements[key].visible = key === "screenBackground";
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
        this.notice = "回合制战斗已移除";
        this.navigate("map");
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
            lines = [...record.setup.skills.map(k => `${BY_SKILL[k].name} · ${BY_SKILL[k].description}`),
                ...record.state.equipment.map(g => `${g.name} · ${traitDescription(g.instance)}`)];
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
