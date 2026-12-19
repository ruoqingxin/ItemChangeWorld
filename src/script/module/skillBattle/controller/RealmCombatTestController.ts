import type { UIBaseView } from "../../../games/ui/UIBaseView";
import {
    castAllowed,
    createRealmBattle,
    currentStats,
    publicCdLeft,
    skillCdLeft,
    stepRealmBattle,
} from "../realm/RealmEngine";
import type { CombatUnit, RealmState } from "../realm/RealmEngine";
import {
    ENEMIES,
    SAMPLES,
    TALISMANS,
    bindSlots,
    gearById,
    sampleGear,
    talismanById,
    traitById,
} from "../realm/RealmCatalog";
import { PROG_SCALE } from "../realm/RealmTypes";
import { describeTalisman, shortTalismanEffect } from "../realm/TalismanText";
import type { RealmEvent } from "../realm/RealmTypes";
import { realmLaunch } from "../realm/RealmLaunch";
import { realmSetup } from "../realm/RealmRun";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { realmBattleBrief } from "../../expedition/utils/RealmFlow";
import { InventoryRules as Inventory } from "../../inventory/utils/InventoryRules";
import { RealmCombatRenderer } from "../render/RealmCombatRenderer";
import type {
    IBattleCardEnemy,
    IBattleCardModel,
    IBattleCardOption,
    IBattleCardSkill,
} from "../render/SkillBattleCombatRenderer";

const MAX_STEPS = 180000;
const STEPS_PER_FRAME = 5;
const SPIRIT_RING_MAX = 30;

const RESULT_TEXT = {
    kill: "击杀",
    repel: "击退",
    retreat: "撤退",
    death: "阵亡",
    mutual: "同归于尽",
    timeout: "超时",
} as const;

/** 独立演武控制器只持有内存状态，直接推进凡阶内核的同一份战斗状态。 */
export class RealmCombatTestController {
    readonly cards: RealmCombatRenderer;
    state: RealmState;
    sampleIndex = 0;
    enemyIndex = 0;
    selectedSlot = 0;
    notice = "";
    opened = false;
    /** 秘境开战和独立演武共用控制器，用这个标记区分存档结算。 */
    runMode = false;
    private runSettled = false;
    private settleAttempted = false;
    /** 秘境战斗已经交出本场结算，避免每帧重复打开。 */
    private runPresented = false;
    onFinished: (() => void) | null = null;

    constructor(view: UIBaseView) {
        this.cards = new RealmCombatRenderer(view, {
            onSkill: key => this.onAction(key),
            onCast: () => this.cast(),
            onTarget: () => {},
            onPotion: () => {},
            onReport: () => this.showReport(),
            onBuild: () => this.showBuild(),
        });
    }

    open(): void {
        this.opened = true;
        this.runMode = realmLaunch.kind === "run";
        realmLaunch.kind = "drill";
        this.runSettled = false;
        this.settleAttempted = false;
        this.runPresented = false;
        this.startBattle();
        Laya.timer.loop(50, this, this.onFrame);
    }

    close(): void {
        this.opened = false;
        Laya.timer.clear(this, this.onFrame);
        this.cards.dispose();
    }

    private startBattle(): void {
        if (this.runMode) {
            this.startRunBattle();
            return;
        }
        // 演武页可能比正式入口更早打开。先取统一配置，目录里的样本和敌人才可用。
        GameplayManager.getConfig();
        const sample = SAMPLES[this.sampleIndex];
        this.state = createRealmBattle({
            seed: 1,
            player: {
                gear: sampleGear(this.sampleIndex),
                slots: bindSlots(Array.from(sample.slots)),
            },
            enemy: { templateId: ENEMIES[this.enemyIndex].id },
            autoEnemy: true,
        });
        this.selectedSlot = 0;
        this.notice = `凡阶演武 · ${sample.name} · ${ENEMIES[this.enemyIndex].name}`;
        this.render();
    }

    private startRunBattle(): void {
        const realm = GameplayManager.getMapTrial().inventory?.realm;
        if (!realm) throw new Error("没有进行中的战斗");
        this.state = createRealmBattle(realmSetup(realm));
        this.selectedSlot = 0;
        this.notice = `${realm.firstChallenge ? "首次挑战" : "再次挑战"} · ${this.state.enemy.name}`;
        this.render();
    }

    private settleRun(): boolean {
        if (this.runSettled) return true;
        if (this.settleAttempted) return false;
        this.settleAttempted = true;
        try {
            GameplayManager.getMapTrial().mapCommand({ type: "realmSettle" });
            this.runSettled = true;
            this.notice = this.runResultText();
        } catch (error) {
            this.notice = (error as Error).message;
            this.render();
            return false;
        }
        this.render();
        return true;
    }

    /**
     * 秘境战斗结束后写入本场简报并打开结算页。
     * 自动只交一次；手动返回可以在结算失败后重试。独立演武不进入这条结算。
     */
    private presentRunResult(manual = false): void {
        if (!this.runMode || (this.runPresented && !manual)) return;
        if (manual) this.settleAttempted = false;
        if (!this.settleRun()) return;
        if (!this.runPresented) this.rememberBattle();
        this.runPresented = true;
        this.onFinished?.();
    }

    /** 本场胜负、剩余生命和节点掉落。只留在内存里，给结算页读取。 */
    private rememberBattle(): void {
        const result = this.state.result;
        if (!result) return;
        const trial = GameplayManager.getMapTrial();
        const state = trial.inventory;
        const ended = state?.phase === "ended";
        let loot = "无";
        let next = "返回地图继续探索。";
        if (result === "death" || result === "mutual") {
            loot = "本场没有可搜索的掉落。";
            next = "探索已经结束。装备和随身物品按失败处理，归真匣里的物品会留下。";
        } else if (result === "repel" || result === "retreat" || result === "timeout") {
            loot = result === "timeout" ? "这场没有分出胜负。" : "敌人还在原地。";
            next = "回到地图后可以再次挑战。";
        } else {
            const names = this.lootNames();
            loot = names || "敌人已清除，这里没有掉落。";
            next = names ? "回到地图后，在这里搜索掉落。" : "敌人已清除，可以继续探索。";
        }
        realmBattleBrief.current = {
            outcome: `本场${RESULT_TEXT[result]}`,
            enemyName: this.state.enemy.name,
            hpText: `${this.number(this.state.player.hp)} / ${this.number(this.state.player.maxHp)}`,
            lootText: loot,
            nextText: next,
            runEnded: !!ended,
        };
    }

    private lootNames(): string {
        const trial = GameplayManager.getMapTrial();
        const state = trial.inventory;
        if (!state || trial.error) return "";
        const box = state.map.sources.find(row => row.node === state.node);
        const names = box?.entries.slice(0, 12).map(item => Inventory.template(trial.config, item).name) ?? [];
        if (!names.length) return "";
        const rest = box!.entries.length - names.length;
        return names.join("、") + (rest > 0 ? `
还有 ${rest} 件` : "");
    }

    /** 说明这场胜负、剩余生命和节点掉落。掉落留在原地，回地图后才搜索。 */
    private runResultText(): string {
        const result = this.state.result;
        if (!result) return "本场尚未结束";
        const head = `本场${RESULT_TEXT[result]} · ${this.state.enemy.name} · 生命 ${this.number(this.state.player.hp)}`;
        if (result === "death" || result === "mutual")
            return `${head}。探索已结束，装备和随身物品按失败处理，归真匣里的物品会留下。`;
        if (result === "repel" || result === "retreat") return `${head}。敌人还在原地，可以再次挑战。`;
        if (result === "timeout") return `${head}。这场没有分出胜负，敌人还在原地。`;
        const trial = GameplayManager.getMapTrial();
        const state = trial.inventory;
        const box = state?.map.sources.find(row => row.node === state.node);
        const names = box?.entries.slice(0, 4).map(item => Inventory.template(trial.config, item).name) ?? [];
        if (!names.length) return `${head}。敌人已清除。`;
        const extra = box!.entries.length > names.length ? `等 ${box!.entries.length} 件` : "";
        return `${head}。掉落 ${names.join("、")}${extra}，回到地图后在这里搜索。`;
    }

    private onFrame(): void {
        if (!this.opened) return;
        if (this.state.result) {
            if (this.runMode) this.presentRunResult();
            return;
        }
        const firstEvent = this.state.events.length;
        for (let i = 0; i < STEPS_PER_FRAME && !this.state.result; i++) stepRealmBattle(this.state);
        if (!this.state.result && this.state.stepIndex >= MAX_STEPS) this.state.result = "timeout";
        const events = this.state.events.slice(firstEvent);
        if (events.length) this.notice = this.eventNotice(events);
        this.render(events);
    }

    private eventNotice(events: RealmEvent[]): string {
        const event = [...events].reverse().find(row => row.life > 0 || row.heal > 0 || row.reduced > 0);
        if (!event) return this.notice;
        const name = TALISMANS.find(row => row.id === event.sourceId)?.name ?? event.sourceId;
        if (event.heal > 0) return `${name} · 回复 ${this.number(event.heal)}`;
        if (event.life > 0) return `${name} · 生命 −${this.number(event.life)}`;
        return `${name} · 减伤 ${this.number(event.reduced)}`;
    }

    private onAction(key: string): void {
        if (key.startsWith("slot")) {
            const slot = Number(key.slice(4));
            if (slot >= 0 && slot < 5) {
                this.selectedSlot = slot;
                this.cast();
            }
            return;
        }
        if (key === "back") {
            this.presentRunResult(true);
            return;
        }
        if (this.runMode) {
            if (key === "retreat") this.schedule(this.state.player.retreatLeft >= 0 ? "cancelRetreat" : "retreat");
            else if (key === "report") this.showReport();
            return;
        }
        if (key === "restart") {
            this.startBattle();
        } else if (key === "sample") {
            this.sampleIndex = (this.sampleIndex + 1) % SAMPLES.length;
            this.startBattle();
        } else if (key === "enemyPrev" || key === "enemy" || key === "enemyNext") {
            const direction = key === "enemyPrev" ? -1 : 1;
            this.enemyIndex = (this.enemyIndex + direction + ENEMIES.length) % ENEMIES.length;
            this.startBattle();
        } else if (key === "retreat") {
            this.schedule(this.state.player.retreatLeft >= 0 ? "cancelRetreat" : "retreat");
        } else if (key === "report") {
            this.showReport();
        }
    }

    private cast(): void {
        if (this.state.result) {
            this.notice = this.runMode ? this.runResultText() : `本场${RESULT_TEXT[this.state.result]}，点第一项重开`;
            this.render();
            return;
        }
        const allowed = castAllowed(this.state, "player", this.selectedSlot);
        if (!allowed.ok) {
            this.notice = allowed.reason;
            this.render();
            return;
        }
        this.schedule("cast");
        this.notice = `已安排施放${talismanById(this.state.player.slots[this.selectedSlot].talismanId).name}`;
        this.render();
    }

    private schedule(type: "cast" | "retreat" | "cancelRetreat"): void {
        const command = {
            at: this.state.stepIndex / 100,
            type,
            ...(type === "cast" ? { slot: this.selectedSlot } : {}),
        };
        if (this.runMode) GameplayManager.getMapTrial().mapCommand({ type: "realmAct", action: command });
        this.state.commands.push(command);
    }

    private showReport(): void {
        const events = this.state.events.slice(-3).reverse().map(event => {
            const time = `${this.number(event.step / 100)}秒`;
            if (event.heal > 0) return `${time} ${event.sourceId} 回复${this.number(event.heal)}`;
            if (event.life > 0) return `${time} ${event.sourceId} 伤害${this.number(event.life)}`;
            return `${time} ${event.sourceId}${event.note ? ` ${event.note}` : ""}`;
        });
        this.notice = events.length ? events.join(" ｜ ") : "尚无战斗事件";
        this.render();
    }

    private showBuild(): void {
        const sample = SAMPLES[this.sampleIndex];
        const gear = sampleGear(this.sampleIndex).map(item =>
            `${gearById(item.gearId).name}·${traitById(item.traitId).name}`).join(" / ");
        const slots = Array.from(sample.slots).map(id => talismanById(id).name).join(" / ");
        this.notice = `${sample.name}：${gear} ｜ 符匣：${slots}`;
        this.render();
    }

    private render(events: RealmEvent[] = []): void {
        if (!this.state) return;
        const card = this.makeModel();
        this.cards.render(card);
        if (!this.presentEvents(events) && events.some(row => row.sourceId === "符匣切换")) {
            this.cards.playRoundBreath();
        }
    }

    /** 同一帧里同一侧的伤害和治疗各收成一次飘字，避免连击只留下最后一下。 */
    private presentEvents(events: RealmEvent[]): boolean {
        let shown = false;
        for (const side of ["player", "enemy"] as const) {
            let life = 0;
            let shield = 0;
            let heal = 0;
            let magic = false;
            let note = "";
            for (const row of events) {
                if (row.to !== side) continue;
                if (row.life > 0 || row.shield > 0) {
                    life += row.life;
                    shield += row.shield;
                    if (row.note === "spell" || row.note === "dot" || row.sourceId.startsWith("F")) magic = true;
                    const def = TALISMANS.find(item => item.id === row.sourceId);
                    if (def) note = `${def.name} · ${def.role}`;
                    else if (row.sourceId && row.sourceId !== "普攻") note = row.sourceId;
                }
                if (row.heal > 0) heal += row.heal;
            }
            if (life > 0 || shield > 0) {
                if (heal > 0) note = note ? `${note}  +${this.number(heal)}` : `回复 +${this.number(heal)}`;
                this.cards.playImpact(side, 0, life, shield, magic, note);
                shown = true;
            } else if (heal > 0) {
                this.cards.playRecover(side, heal);
                shown = true;
            }
        }
        return shown;
    }

    private makeModel(): IBattleCardModel {
        const state = this.state;
        const player = state.player;
        const enemy = state.enemy;
        const playerStats = currentStats(state, player);
        const ended = !!state.result;
        const playerShield = player.shields.reduce((sum, row) => sum + row.amount, 0);
        const publicCdAll = publicCdLeft(player);
        const skills: IBattleCardSkill[] = player.slots.map((bound, slot) => {
            const def = bound ? talismanById(bound.talismanId) : null;
            const allowed = !ended && castAllowed(state, "player", slot);
            const publicCd = publicCdAll;
            const sameCd = def ? skillCdLeft(player, def.id) : 0;
            const cd = Math.max(publicCd, sameCd);
            const reason = ended ? "本场已结束" : allowed.reason;
            let stateText = "可用";
            if (ended) stateText = "本场已结束";
            else if (!def || !bound) stateText = "空符槽";
            else if (sameCd > 0) stateText = "同符冷却中";
            else if (!allowed.ok) {
                if (reason.includes("冷却")) stateText = publicCd > 0 ? "共用冷却中" : "同符冷却中";
                else if (reason.includes("库存")) stateText = "用尽";
                else if (reason.includes("已施符")) stateText = "本步已施";
                else if (reason.includes("撤退")) stateText = "撤退中";
                else if (reason.includes("生命")) stateText = "生命不足";
                else if (reason.includes("满血")) stateText = "满血";
                else if (reason.includes("解毒")) stateText = "无可解毒";
                else if (reason.includes("净化")) stateText = "无减益";
                else if (reason.includes("驱散")) stateText = "无增益";
                else if (reason.includes("无法行动")) stateText = "已倒下";
                else if (reason.includes("时停")) stateText = "时停中";
                else if (reason.includes("化身")) stateText = "化身在身";
                else if (reason.includes("同名改写")) stateText = "已改写";
                else if (reason.includes("仙阶")) stateText = "已用仙阶";
                else if (reason.includes("命契")) stateText = "已立命契";
                else if (reason.includes("归墟")) stateText = "不可归墟";
                else if (reason.includes("镇狱")) stateText = "已封禁";
                else if (reason.includes("阵亡")) stateText = "未阵亡";
                else stateText = "不可用";
            }
            // 符牌级冷却态只表现同符冷却；共用冷却由符匣下方独立进度条呈现。
            const coolRatio = sameCd > 0 ? Math.min(1, sameCd / 6) : 0;
            return {
                key: `slot${slot}`,
                name: def?.name ?? "空符槽",
                cost: bound?.count ?? 0,
                code: def?.id,
                mark: def ? def.role.slice(0, 1) : "空",
                tag: reason ? this.shortReason(reason) : cd > 0 ? `冷 ${this.cooldown(cd)}` : `${bound?.count ?? 0} 张`,
                enabled: allowed.ok,
                disabledReason: reason,
                description: def ? describeTalisman(def) : "此槽未绑定符箓",
                kindText: def
                    ? `库存 ${bound.count} · 公共冷却 ${this.cooldown(publicCd)} · 同种冷却 ${this.cooldown(sameCd)}`
                    : "未绑定",
                expectedDamage: def?.amount ?? 0,
                cdText: cd > 0 ? `${this.cooldown(cd)}秒` : "",
                element: def?.element ?? "",
                roleText: def?.role ?? "",
                effectText: def ? shortTalismanEffect(def) : "",
                stateText,
                coolRatio,
                coolValue: sameCd > 0 ? this.cooldown(sameCd) : "",
            };
        });
        const selected = skills[this.selectedSlot] ?? skills[0];
        const enemyStats = currentStats(state, enemy);
        const enemyShield = enemy.shields.reduce((sum, row) => sum + row.amount, 0);
        const enemyStatus = this.statusText(enemy);
        const enemyCard: IBattleCardEnemy = {
            index: 0,
            name: enemy.name,
            hp: enemy.hp,
            maxHp: enemy.maxHp,
            shield: enemyShield,
            intentLabel: enemy.charge ? "蓄力" : "自动",
            intentValue: 0,
            intentExtra: enemy.charge
                ? `剩余 ${this.number(Math.max(0, enemy.charge.untilStep - state.stepIndex) / 100)} 秒`
                : this.enemyResourceText(enemy),
            statuses: enemyStatus ? [enemyStatus] : [],
            dead: enemy.hp <= 0,
            dimmed: false,
            targetable: false,
            highlight: false,
            predictedDamage: 0,
            predictedNote: "",
            nextText: this.nextAttackText(enemy, enemyStats),
            atk: enemyStats.atk,
            armor: enemyStats.armor,
            speed: enemyStats.speed,
            progress: Math.min(1, Math.max(0, enemy.progress / PROG_SCALE)),
        };
        const options = this.options();
        const playerStatus = this.threatText(enemy, enemyStats, player, playerStats) || this.statusText(player);
        return {
            round: 0,
            metaLabel: this.runMode ? `实时 · ${this.state.enemy.name}` : `实时 · ${SAMPLES[this.sampleIndex].name}`,
            time: this.timeText(),
            player: {
                name: "散修",
                hp: player.hp,
                maxHp: player.maxHp,
                mp: playerStats.spirit,
                maxMp: SPIRIT_RING_MAX,
                armor: playerStats.armor,
                statuses: playerStatus ? [playerStatus] : [],
                nextText: this.nextAttackText(player, playerStats),
                resourceText: `灵性 ${this.number(playerStats.spirit)} · 攻 ${this.number(playerStats.atk)} · 甲 ${this.number(playerStats.armor)}`,
                atk: playerStats.atk,
                speed: playerStats.speed,
                shield: playerShield,
                progress: Math.min(1, Math.max(0, player.progress / PROG_SCALE)),
            },
            enemies: [enemyCard],
            skills,
            selectedKey: `slot${this.selectedSlot}`,
            mainTag: "凡阶符匣",
            mainEnabled: !!selected?.enabled,
            mainReason: ended ? `本场${RESULT_TEXT[state.result]}` : selected?.disabledReason ?? "",
            expectedDamage: selected?.expectedDamage ?? 0,
            expectedNote: "",
            potions: [],
            potionHint: "双方自动普攻 · 手动施符",
            options,
            notice: this.notice,
            locked: false,
            lockText: "",
            enemyTurn: false,
            publicCdRatio: publicCdLeft(player) / 1.5,
            publicCdText: publicCdLeft(player) > 0
                ? `共用冷却 ${this.cooldown(publicCdLeft(player))}秒`
                : "共用冷却 就绪",
            publicCdValue: publicCdLeft(player) > 0
                ? `${this.cooldown(publicCdLeft(player))} 秒`
                : "就绪",
        };
    }

    private options(): IBattleCardOption[] {
        if (this.runMode) {
            if (this.state.result) {
                return [{ key: "back", label: "查看本场结算", selected: false }];
            }
            const retreating = this.state.player.retreatLeft >= 0;
            return [
                { key: "retreat", label: retreating ? "取消撤退" : "撤退", selected: retreating },
                { key: "report", label: "战报", selected: false },
            ];
        }
        if (this.state.result) {
            return [
                { key: "restart", label: `重开 · ${SAMPLES[this.sampleIndex].name}`, selected: false },
                { key: "sample", label: "换样本", selected: false },
                { key: "enemy", label: "换敌人", selected: false },
                { key: "report", label: "战报", selected: false },
            ];
        }
        const retreating = this.state.player.retreatLeft >= 0;
        return [
            { key: "sample", label: `样本：${SAMPLES[this.sampleIndex].name}`, selected: false },
            { key: "enemyPrev", label: "敌人 ‹", selected: false },
            { key: "enemyNext", label: "敌人 ›", selected: false },
            { key: "retreat", label: retreating ? "取消撤退" : "撤退", selected: retreating },
        ];
    }

    private enemyResourceText(enemy: CombatUnit): string {
        if (enemy.templateId === "B001") return `怒 ${this.number(enemy.rage / 100)}`;
        if (enemy.templateId === "B002") return `生机 ${this.number(enemy.vitality)}`;
        if (enemy.sets) return `符匣 ${enemy.setIndex + 1}/3`;
        return "";
    }

    private timeText(): string {
        const total = Math.max(0, Math.round(this.state.stepIndex / 100));
        const minutes = Math.floor(total / 60);
        const seconds = total % 60;
        return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }

    /** 顶栏下一击。撤退和蓄力会停掉普攻进度，这时不把剩余时间伪装成继续倒数。 */
    private nextAttackText(unit: CombatUnit, stats: { speed: number }): string {
        if (unit.hp <= 0) return "已倒下";
        if (unit.retreatLeft >= 0) return `撤退 ${this.second(unit.retreatLeft / 100)}秒`;
        if (unit.charge) {
            const left = Math.max(0, unit.charge.untilStep - this.state.stepIndex) / 100;
            return `蓄力 ${this.second(left)}秒`;
        }
        if (unit.attackPaused || unit.retreatLeft >= 0) return "普攻暂停";
        const add = Math.round((10 + stats.speed) * 2);
        if (add <= 0) return "下一击 —";
        const remain = Math.max(0, PROG_SCALE - unit.progress);
        const steps = remain === 0 ? 0 : Math.ceil(remain / add);
        return `下一击 ${this.second(steps / 100)}秒`;
    }

    /** 顶栏附加状态：剩余时间、蓄力打断进度和首领资源。装备特性已经体现在攻甲速里，不再重复。 */
    private statusText(unit: CombatUnit): string {
        const rows: string[] = [];
        if (unit.charge) rows.push(this.chargeText(unit));
        for (const row of unit.statuses) {
            if (row.group === "trait" || rows.length >= 3) continue;
            rows.push(this.statusLabel(row));
        }
        if (rows.length < 3 && unit.templateId === "B001" && unit.rage > 0) rows.push(`怒 ${this.number(unit.rage / 100)}`);
        if (rows.length < 3 && unit.templateId === "B002" && (unit.vitality > 0 || unit.charge)) {
            rows.push(`生机 ${this.number(unit.vitality)}`);
        }
        if (rows.length < 3 && unit.sets) rows.push(`符匣 ${unit.setIndex + 1}/3`);
        return rows.join(" · ");
    }

    private statusLabel(row: { name: string; value: number; untilStep: number; group: string }): string {
        const left = Math.max(0, row.untilStep - this.state.stepIndex) / 100;
        const time = left > 0 && left < 180 ? ` ${this.number(left)}秒` : "";
        if (row.group === "poison" || row.group === "burn" || row.group === "hot") {
            const tick = row.value ? ` ${this.number(row.value)}` : "";
            return `${row.name}${tick}${time}`;
        }
        const value = row.value ? ` ${row.value > 0 ? "+" : ""}${this.number(row.value)}` : "";
        return `${row.name}${value}${time}`;
    }

    /** 蓄力要能看懂在蓄什么、还要打掉多少才能打断。 */
    private chargeText(unit: CombatUnit): string {
        const charge = unit.charge;
        if (!charge) return "";
        const left = Math.max(0, charge.untilStep - this.state.stepIndex) / 100;
        const name = charge.kind === "heavy" ? (unit.phase >= 3 ? "震地" : "震怒")
            : charge.kind === "regen" ? "回生"
                : charge.kind === "spring" ? "逢春"
                    : charge.kind === "fox" ? "妖火"
                        : "蓄力";
        const text = `${name} ${this.second(left)}秒`;
        if (charge.threshold == null) return text;
        return `${text} ${this.number(charge.damageTaken)}/${this.number(charge.threshold)}`;
    }

    /**
     * 即将打到玩家身上的一下。蓄力、延迟术和 0.8 秒内的普攻给出名称、时间和大约掉血。
     * 只读当前盾、甲和岩甲，不结算、不消耗。
     */
    private threatText(
        enemy: CombatUnit,
        enemyStats: { atk: number; armor: number; speed: number },
        player: CombatUnit,
        playerStats: { armor: number },
    ): string {
        const queued = new Map<number, Array<{ sourceId: string; raw: number; pierce: number; kind: string; direct: boolean; shred?: number; segment?: number }>>();
        for (const hit of this.state.hits) {
            if (hit.to !== "player" || hit.from === hit.to || hit.step <= this.state.stepIndex) continue;
            const list = queued.get(hit.step) ?? [];
            list.push(hit);
            queued.set(hit.step, list);
        }
        let bestStep = Number.POSITIVE_INFINITY;
        let bestName = "";
        let bestLife = 0;
        let telegraph = false;
        for (const [step, hits] of queued) {
            if (step >= bestStep) continue;
            bestStep = step;
            hits.sort((a, b) => (a.segment ?? 0) - (b.segment ?? 0));
            bestName = this.hitName(hits[0].sourceId);
            bestLife = this.previewLife(player, playerStats.armor, hits);
            telegraph = true;
        }
        const basicDelay = this.basicDelay(enemy, enemyStats.speed);
        const queuedDelay = telegraph ? (bestStep - this.state.stepIndex) / 100 : Number.POSITIVE_INFINITY;
        const queuedSoon = telegraph && queuedDelay <= 5;
        if (basicDelay != null && basicDelay <= 0.8 && basicDelay < queuedDelay) {
            const blow = this.previewBasic(enemy, player, enemyStats);
            bestName = blow.name;
            bestLife = this.previewLife(player, playerStats.armor, [blow]);
            return this.threatLabel(bestName, basicDelay, bestLife);
        }
        if (!queuedSoon) return "";
        return this.threatLabel(bestName, queuedDelay, bestLife);
    }

    private threatLabel(name: string, delay: number, life: number): string {
        const when = delay <= 0 ? "即将" : `${this.second(delay)}秒`;
        const hurt = life > 0 ? `约 ${this.number(life)}` : "被挡下";
        return `预警 ${name} ${when} ${hurt}`;
    }

    private hitName(sourceId: string): string {
        return TALISMANS.find(row => row.id === sourceId)?.name ?? (sourceId || "来袭");
    }

    /** 下一记普攻还要多久。停手、撤退和蓄力期间没有普攻预警。 */
    private basicDelay(unit: CombatUnit, speed: number): number | null {
        if (unit.hp <= 0 || unit.attackPaused || unit.retreatLeft >= 0) return null;
        if (unit.charge?.pauseAttack && this.state.stepIndex <= unit.charge.untilStep) return null;
        const add = Math.round((10 + speed) * 2);
        if (add <= 0) return null;
        const remain = Math.max(0, PROG_SCALE - unit.progress);
        const steps = remain === 0 ? 0 : Math.ceil(remain / add);
        return steps / 100;
    }

    /** 按正式普攻公式预览下一击的原伤，不消耗锐锋、藏锋、战鼓、锁兵、余烬、砺刃和并蒂，也不揭晓特性。 */
    private previewBasic(attacker: CombatUnit, defender: CombatUnit, stats: { atk: number; armor: number }): {
        sourceId: string; raw: number; pierce: number; kind: string; direct: boolean; name: string;
    } {
        const nth = attacker.basicCount + 1;
        let atk = stats.atk;
        const weaken = attacker.weaken;
        if (weaken && this.state.stepIndex <= weaken.until && weaken.charges > 0) atk *= 1 - weaken.ratio;
        if (attacker.templateId === "B001" && nth % 4 === 0) {
            return { sourceId: "碎岩拳", name: "碎岩拳", raw: atk * 1.6, pierce: 0, kind: "attack", direct: true };
        }
        let raw = atk + this.previewEdge(attacker) + this.previewDrum(attacker);
        let pierce = 0;
        const hone = attacker.hone;
        if (hone && this.state.stepIndex <= hone.until && hone.charges > 0) {
            raw += hone.bonus;
            pierce = Math.max(pierce, hone.pierce);
        }
        const bloom = attacker.bloom;
        if (bloom && !bloom.used && this.state.stepIndex <= bloom.until) raw += bloom.bonus;
        let pct = 0;
        if (attacker.emberArmed && this.state.stepIndex <= attacker.emberUntil) raw += 10;
        if (attacker.traits.includes("DT06")) raw += stats.armor * 0.15;
        const atkRatio = attacker.maxHp > 0 ? attacker.hp / attacker.maxHp : 1;
        const defRatio = defender.maxHp > 0 ? defender.hp / defender.maxHp : 1;
        if (attacker.traits.includes("WT02") && atkRatio <= 0.4) pct += 0.25;
        if (attacker.traits.includes("WT03") && nth % 4 === 0) pct += 0.4;
        if (attacker.traits.includes("WT05") && defRatio <= 0.3) pct += 0.3;
        if (attacker.traits.includes("WT06") && defender.statuses.some(row => row.group === "poison" || row.group === "burn")) pct += 0.18;
        if (attacker.templateId === "E001" && nth % 4 === 0) raw += 12;
        if (attacker.traits.includes("WT07")) pierce = Math.max(pierce, 0.2);
        return { sourceId: "普攻", name: "普攻", raw: raw * (1 + pct), pierce, kind: "attack", direct: true };
    }

    /** 藏锋与锐锋取较高值。只读，不出手不清除。 */
    private previewEdge(attacker: CombatUnit): number {
        let bonus = 0;
        if (attacker.edgeArmed && this.state.stepIndex <= attacker.edgeUntil) bonus = Math.max(bonus, attacker.edgeBonus || 0);
        const charge = attacker.chargeEdge;
        if (charge && this.state.stepIndex <= charge.until) {
            const grown = charge.base + Math.floor((this.state.stepIndex - charge.started) / Math.max(1, charge.interval)) * charge.per;
            bonus = Math.max(bonus, Math.min(charge.cap, grown));
        }
        return bonus;
    }

    /** 战鼓只看下一次加成，不推进次数。 */
    private previewDrum(attacker: CombatUnit): number {
        const drum = attacker.drum;
        if (!drum || this.state.stepIndex > drum.until || drum.index >= drum.bonuses.length) return 0;
        return drum.bonuses[drum.index] ?? 0;
    }

    /** 按护甲、岩甲和当前护盾估算这批伤害会扣多少生命。不改盾层和岩甲。 */
    private previewLife(defender: CombatUnit, armor: number, hits: Array<{ raw: number; pierce: number; kind: string; direct: boolean; shred?: number }>): number {
        let shield = defender.shields.reduce((sum, row) => sum + Math.max(0, row.amount), 0);
        let hp = Math.max(0, defender.hp);
        let rock = !!(defender.rock && this.state.stepIndex <= defender.rock.untilStep);
        let parry = defender.parry && this.state.stepIndex <= defender.parry.until ? defender.parry : null;
        let stake = defender.stake && this.state.stepIndex <= defender.stake.until && defender.stake.charges > 0 ? defender.stake : null;
        let lost = 0;
        for (const hit of hits) {
            const shred = Math.max(0, hit.shred ?? 0);
            if (shred > 0) shield = Math.max(0, shield - Math.min(shred, shield));
            const effective = Math.max(0, armor * (1 - (hit.pierce || 0)));
            let damage = hit.raw * 50 / (50 + effective);
            if (hit.kind !== "dot" && hit.direct && rock && defender.rock) {
                damage -= Math.min(damage * defender.rock.ratio, defender.rock.cap);
                rock = false;
            }
            if (hit.kind !== "dot" && hit.direct && damage > 0 && parry) {
                damage -= Math.min(damage, damage * parry.ratio, parry.cap);
                parry = null;
            }
            if (hit.kind !== "dot" && hit.direct && damage > 0 && stake && stake.charges > 0) {
                damage -= Math.min(damage, stake.amount);
                stake = { ...stake, charges: stake.charges - 1 };
            }
            damage = Math.max(0, damage);
            const blocked = Math.min(shield, damage);
            shield -= blocked;
            const life = Math.min(hp, damage - blocked);
            hp -= life;
            lost += life;
        }
        return lost;
    }

    /** 撤退、蓄力和下一击保留一位小数。 */
    private second(value: number): string {
        return this.tenth(value);
    }

    /** 冷却保留一位小数，方便看清共用冷却和同符冷却还剩多少。 */
    private cooldown(value: number): string {
        return this.tenth(value);
    }

    /** 四舍五入到一位小数；正好是整数时不补 0。 */
    private tenth(value: number): string {
        const rounded = Math.round(value * 10) / 10;
        return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    }

    private shortReason(reason: string): string {
        if (reason.includes("库存")) return "空";
        if (reason.includes("冷却")) return "冷却";
        if (reason.includes("满血")) return "满血";
        if (reason.includes("撤退")) return "撤退";
        if (reason.includes("护盾")) return "护盾";
        if (reason.includes("进度")) return "进度";
        if (reason.includes("保护")) return "保护";
        if (reason.includes("封灵")) return "封灵";
        if (reason.includes("状态")) return "无目标";
        if (reason.includes("生命")) return "生命";
        if (reason.includes("时停")) return "时停";
        if (reason.includes("化身")) return "化身";
        if (reason.includes("同名改写")) return "改写";
        if (reason.includes("仙阶")) return "仙阶";
        if (reason.includes("命契")) return "命契";
        if (reason.includes("归墟")) return "归墟";
        if (reason.includes("镇狱")) return "封禁";
        return "不可";
    }

    /** 界面数字只显示整数。四舍五入发生在显示前，不改战斗结算。 */
    private number(value: number): string {
        return String(Math.round(value));
    }
}
