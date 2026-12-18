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
import type { RealmEvent, TalismanDef } from "../realm/RealmTypes";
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

/** 地 / 天 / 仙三阶符箓的符牌短效果与完整说明，数值以战斗内核按比例结算为准。 */
const HIGH_SHORT: Record<string, string> = {
    forgeBlade: "借盾伤92+", twinMerge: "双刃90·合击", unplate: "卸甲22·伤80", toxinHeal: "回95·借毒至130",
    springHeal: "回90·复制治疗", rootBarrier: "盾90·溢疗盾60", xuanwuWard: "抵120·溢伤减半", tideShift: "夺进度·即普攻",
    frostSeal: "盾95·旧盾冰封", kindleBurn: "伤90·双倍引爆", burnContract: "借增益伤92+", sunStrike: "额外普攻+65穿甲",
    ridgeGuard: "盾100·叠至140", moveMountain: "攻+20~30·即出手", sinkEarth: "破盾100·伤85", misfortune: "伤80·转毒火60",
    stealArt: "伤85·夺法或加灵", invert: "回85·反转或盾",
    myriadSwords: "剑击45%H·复制两遍", whiteTiger: "穿盾65%H+盾伤40%H", armory: "伤45%H·敌普攻反噬", longevity: "上限+60%H·回90%H",
    guKing: "伤45%H·毒40%H·夺药", jianmu: "回55%H·血化攻", cangming: "盾55%H·吞下一招", coldPrison: "伤45%H·时停两次行动",
    heavenRiver: "回55%H·伤35%H·清负", burnHeaven: "破防70%H+最多40%H", vermilion: "回40%H·立命契", prairieFire: "伤55%H·六团灼烧",
    buzhou: "盾40%H·三招各限10%H", earthVein: "伤60%H·夺甲化攻", prisonSeal: "伤55%H·盾30%H·封招", heavenSecret: "盾50%H·三选一组合",
    forbidArt: "伤50%H·截获敌术", sevenStars: "伤75%H 或 治疗75%H",
    immortalSlash: "50%H伤·残血斩决", openHeaven: "切上限40%M~120%H", returnSoul: "阵亡后满血再战", daoFruit: "三枚道果替命",
    traceLight: "回60%H+盾·满血", shiftCalamity: "回L+40%H·伤L+55%H", calamityEnd: "伤65%H·四息追债", goldenCrow: "两次35%H·五次复制",
    stateAltar: "六息代死·伤归己", fengshan: "60%H盾·三印定胜负", avatar: "满血接手·三张虚符", returnVoid: "舍战携物归宗",
};

const HIGH_DESC: Record<string, string> = {
    forgeBlade: "立即造成92直伤；按当前盾量加伤：前80点盾每点加0.5（最多加40），超出80的部分每点加0.25，加伤上限为40＋2×施放前基础物攻；保留全部盾。",
    twinMerge: "立即打出两刃各45；随后6秒内下一张剑雨、连火、火鸦或落岩在首段时合为一击并加30基础伤害；没有后续符也能打出双刃。",
    unplate: "先驱散敌全部普通护甲增益，再减甲22持续10秒并造成80伤害；驱散成功时首次命中另加25。",
    toxinHeal: "立即回复95；读取自身施加在敌人身上的剩余毒伤总量，再回复其50%，最多加35，毒照常跳。",
    springHeal: "立即回复90；将自身未来3秒内持续治疗的每一跳复制一份立即结算，额外最多45，原治疗保留。",
    rootBarrier: "获得90盾持续8秒；随后6秒内自身治疗的溢出量等额转盾，累计再给60，每层持续6秒，归元治疗除外。",
    xuanwuWard: "8秒内护甲后、普通盾前累计抵挡120点直接伤害；首次超额的溢出部分再减半，追加减免最多30，随后结束。",
    tideShift: "敌普攻进度回退80个百分点（最低0）；自身推进100个百分点，再加实际回退量的一半。",
    frostSeal: "获得95盾持续8秒；指定自身一层已有普通盾冰封6秒，期间仍正常挡伤计时，但不被普通驱散、削盾、窃取或改期。",
    kindleBurn: "立即造成90直伤；从自身施加的灼烧中按最近跳伤顺序提前引爆最多30点余伤，按双倍造成独立火伤，超额按原时间保留。",
    burnContract: "立即造成92直伤；读取自身剩余时间最长的普通属性增益，每满1秒加5，最多加30，该增益保留。",
    sunStrike: "立即额外发动一次本体普攻，此击加65基础伤害并忽略护甲；保留原进度与下次出手时间。",
    ridgeGuard: "获得100盾持续8秒；将已有普通盾剩余时间延至至少8秒，按旧盾总量的40%再加盾，最多加40。",
    moveMountain: "物攻提高20持续10秒，另将施放前自身护甲的一半计入该增益（最多再加10），护甲不减；随后立即推进100个百分点。",
    sinkEarth: "永久削掉敌最多100点普通盾，再造成85伤害；随后4秒内敌方新获普通盾量减半。",
    misfortune: "造成80伤害并清除自身全部普通毒火，将其未结算伤害按原时序转给敌方，最多60，超额清除。",
    stealArt: "造成85伤害；夺取敌方剩余时间最长的一项普通属性增益，持续至少6秒、最多10秒；无可夺目标则自身灵性加15持续8秒。",
    invert: "清除自身全部普通属性减益并立即回复85；将其中绝对值最大的一项翻为等额增益持续8秒；无减益则获得60盾持续6秒。",
    myriadSwords: "立即打出45%H剑击，再发动一次不耗进度的本体普攻；将这次普攻命中时本体及友方附击的防御前伤害合为剑谱并复制两遍，每遍保底20%H、上限40%H。",
    whiteTiger: "本击跳过普通盾、护甲和单次格挡，造成65%H伤害；再按敌当前普通盾总量追加等量伤害，最多40%H，同样穿透，敌盾原封不动。",
    armory: "造成45%H伤害；敌方下一次本体普攻改为打向自己，该击防御前伤害至少35%H、最多90%H；敌无普攻模块则当场追加45%H。",
    longevity: "本战最大生命上限提高60%H，同时当前生命增加60%H，再治疗30%H；战后恢复原上限，只截断超额生命。",
    guKing: "造成45%H直伤并植入总量40%H的四跳普通蛊毒；夺走敌方下一次主动治疗整单，按其原始治疗量反向扣敌生命并等量治疗己方，各最多45%H。",
    jianmu: "立即恢复55%H；把min(当前生命×10%，施放前基础物攻×100%，25%H)写入本场基础物攻，不扣生命；立即发动一次本体普攻。",
    cangming: "先给55%H盾；下一次敌方直接攻击按整招收走，取消该招全部伤害段及敌对附效，再将整招防御前伤害合为一道潮击返还，最低35%H、最高100%H。",
    coldPrison: "造成45%H伤害；立刻进入两次单方行动：每步选一次本体普攻（附加20%H），或消耗一张施放时已在符匣的凡至地阶实物符；期间战斗时钟、公共间隔、进度、持续伤害与治疗、限时状态等全部暂停。",
    heavenRiver: "自身回复55%H、敌受35%H伤害；清除自身全部可清负面，并驱散敌方全部攻击向普通正面（属性增益、限次强化、待发反击），不再清除敌盾与防御向增益。",
    burnHeaven: "先焚毁敌方全部普通盾、可破独立法障、普通减伤和本阶段可破保命契约，再造成70%H直伤；每焚毁一种防御类别追加10%H，最多四类。",
    vermilion: "立即回复40%H并立下命契；本场下一次生命将归零时截住整次致命扣血，生命设为当前上限的60%，清除普通毒火，造成40%H神火反击；可被焚天破除。",
    prairieFire: "立即斩出55%H伤害；把敌身上每一类普通负面各复制为一团12%H的独立灼烧，额外自带三团，总计最多六团，每团两秒两跳；被提前净化则在净化者身上立即结算余伤。",
    buzhou: "立即获得40%H盾；本场接下来三招敌方直接攻击，每一整招最多扣除10%H生命，单段与多段共享额度，超额消失。",
    earthVein: "立即造成60%H伤害；将敌方当前正护甲挖走并凝成己方本场基础护甲，最多30点，不足15点时补到15点；夺来的每点护甲另造3点穿甲伤害。",
    prisonSeal: "造成55%H伤害、给自身30%H盾；施放前从敌方已公开的主动招式中选一招按封印等级结算：普通招本场禁发，核心招打断蓄力并令下一次延后3秒且数值降低30%；无可选则剥夺敌方接下来两次本体普攻。",
    heavenSecret: "立即给50%H盾；从三条双符组合中选一条同刻按顺序完整施放（五雷→铸锋 / 回澜→玄武 / 移山→借阳），不扣实物、不占额外符位、不产生封禅法印。",
    forbidArt: "立即造成50%H伤害；截获敌方下一招可夺普通主动术，敌方照付代价、原术取消，原符位暂变为该术由玩家免费施放一次；无可夺则获得破法印：追加35%H伤害并清除全部敌方普通增益。",
    sevenStars: "施放时预演两份完整结果并择一：天枢打75%H直伤，未造成的生命伤害按差额转为己盾；天权治疗75%H，溢出治疗转为穿甲直伤；差额最多75%H。",
    immortalSlash: "目标生命不高于min(35%M，100%H)时立即斩决，越过道果、朱雀、还魂及普通保命；否则造成50%H仙法扣血并留剑痕4秒，剑痕期间目标受任意直接伤害后入线即斩决。",
    openHeaven: "从敌方当前阶段生命上限中永久切走min(40%M，120%H)，保留至少1点上限，并按实际切走量扣除当前生命，按仙法扣血；此后治疗与复生都受新上限约束，转阶段后恢复。",
    returnSoul: "携入符匣待命，阵亡且本次仙阶机会仍在时可耗符还魂：重建角色，生命回满至当前有效上限，清除自身普通状态和本方待发攻击，获得50%H普通盾，普攻进度设为100%。",
    daoFruit: "立即回满并凝成三枚道果；同一根动作至多碎一果，首个致死段改为生命上限的50%，敌人再受25%H仙法扣血；道果先于朱雀触发。",
    traceLight: "回看本阶段最近5秒快照，恢复生命与普通盾最高的一刻（可手选），清除普通负面，再给60%H普通盾和一次不耗进度的普攻；敌方已受伤害照留。",
    shiftCalamity: "累计本阶段最近4秒由敌人造成的实际生命损失L；先恢复min(L，100%H)＋40%H生命，再令敌方承受min(L，100%H)＋55%H仙法扣血。",
    calamityEnd: "立即造成65%H仙法扣血并点燃四息劫香；第4秒按敌方当前有效上限减当前生命的缺口额外造成等量仙法扣血，上限150%H；提前转阶段则香灭。",
    goldenCrow: "立即发出两道各35%H直伤；随后本场每次自然本体普攻或玩家主动使用凡至地阶实物符时，完整再施一次，最多兑现5次；复制不耗库存、不占公共间隔、不产生法印。",
    stateAltar: "立一方山河持续6秒；期间一切针对自身的敌方伤害改由山河承受，己方生命与盾不扣；到时敌人承受55%H＋min(R，100%H)仙法扣血，R为转走的原应扣血与扣盾总额。",
    fengshan: "把本阶段剩余战斗改为三印争夺：立即给己方60%H盾并占一印；双方各自每累计max(30%H，15%M)有效战果取一印，取印间隔至少2秒；先集齐三印者令对手本阶段生命归零。",
    avatar: "本体封存，化身以H生命和本体基础属性接战8秒；化身自带三枚一次性虚符（借阳、玄武、劫火）并立即额外普攻一次；化身离开时伤势与负面消失。",
    returnVoid: "放弃当前遭遇，按特殊撤离结束本次探索：保留已穿戴装备和已入包物品，消耗本符，不获得正常撤离额外奖励；每次探索限成功一次，封锁区域与首领战不可发动。",
};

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
                description: def ? this.describeTalisman(def) : "此槽未绑定符箓",
                kindText: def
                    ? `库存 ${bound.count} · 公共冷却 ${this.cooldown(publicCd)} · 同种冷却 ${this.cooldown(sameCd)}`
                    : "未绑定",
                expectedDamage: def?.amount ?? 0,
                cdText: cd > 0 ? `${this.cooldown(cd)}秒` : "",
                element: def?.element ?? "",
                roleText: def?.role ?? "",
                effectText: def ? this.shortEffect(def) : "",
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

    private describeTalisman(def: TalismanDef): string {
        const amount = def.amount == null ? 0 : this.number(def.amount);
        const duration = def.duration == null ? "" : `，持续 ${this.number(def.duration)} 秒`;
        const delay = def.delay ? `，${this.number(def.delay)} 秒后` : "";
        if (def.kind === "hit") return `${delay}造成 ${amount} 点术法伤害${def.pierce ? `，忽略 ${this.number(def.pierce * 100)}% 护甲` : ""}`;
        if (def.kind === "multi") return `${def.hits?.map(hit => this.number(hit.amount)).join(" / ") ?? amount} 点分段伤害`;
        if (def.kind === "stat") return `令${def.stat === "armor" ? "护甲" : def.stat === "atk" ? "物攻" : def.stat === "speed" ? "速度" : "灵性"} ${def.amount! > 0 ? "+" : ""}${amount}${duration}`;
        if (def.kind === "edge") return `下次普攻基础增加 ${amount}${duration}`;
        if (def.kind === "poison" || def.kind === "burn") return `每秒 ${amount}，共 ${def.ticks} 次`;
        if (def.kind === "heal" || def.kind === "hot") return `回复 ${amount}${delay || (def.ticks ? `，共 ${def.ticks} 跳` : "")}`;
        if (def.kind === "cleansePoison") return "清除全部可解普通中毒";
        if (def.kind === "speedHit") return `速度较高时造成 ${this.number(def.alt ?? def.amount)} 点伤害，否则 ${amount}`;
        if (def.kind === "shred") return `先削盾至多 ${this.number(def.shred)}，再造成 ${amount} 点伤害`;
        if (def.kind === "dispelDebuff") return "净化一个普通减益";
        if (def.kind === "payHit") return `支付 ${this.number(def.pay)} 生命，造成 ${amount} 点伤害`;
        if (def.kind === "payStat") return `支付 ${this.number(def.pay)} 生命，提升属性 ${amount}${duration}`;
        if (def.kind === "shield") return `获得 ${amount} 点护盾${duration}`;
        if (def.kind === "rock") return `${duration}内减免下次直接攻击 ${this.number((def.ratio ?? 0) * 100)}%`;
        if (def.kind === "execute") return `造成 ${amount} 点伤害；目标生命不高于 30% 时改为 ${this.number(def.alt)}`;
        if (def.kind === "progress") return `普攻进度增加 ${this.number(def.amount! * 100)} 个百分点`;
        if (def.kind === "dispelBuff") return "驱散敌方一个普通增益";
        if (def.kind === "wheel") return `去程造成 ${amount} 点伤害，${this.number(def.delay ?? 0)} 秒后返程再造成 ${amount} 点，返程忽略 ${this.number((def.pierce ?? 0) * 100)}% 护甲`;
        if (def.kind === "batchShield") return `分批获得护盾 ${this.hitText(def)}，每层持续 ${this.number(def.duration ?? 0)} 秒`;
        if (def.kind === "chargeEdge") return `${this.number(def.duration ?? 0)} 秒内下一次普攻额外造成 ${amount} 点，每 ${this.number(def.delay ?? 0)} 秒再加 ${this.number(def.alt ?? 0)} 点，上限 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "weakenStrike") return `${this.number(def.duration ?? 0)} 秒内敌方接下来 ${def.ticks ?? 0} 次普攻物攻降低 ${this.number((def.amount ?? 0) * 100)}%`;
        if (def.kind === "rampPoison") return `递增毒伤 ${this.hitText(def)}`;
        if (def.kind === "bee") return `${this.number(def.duration ?? 0)} 秒内每次普攻追加 ${amount} 点，最多 ${def.ticks ?? 0} 次`;
        if (def.kind === "reflect") return `${this.number(def.duration ?? 0)} 秒内反弹普攻实际生命损失的 ${this.number((def.ratio ?? 0) * 100)}%，最多 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "lowHeal") return `恢复 ${amount} 点；生命不高于 ${this.number((def.ratio ?? 0) * 100)}% 时改为 ${this.number(def.alt ?? 0)} 点`;
        if (def.kind === "leech") return `${this.number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 次普攻命中各恢复 ${amount} 点`;
        if (def.kind === "shieldHit") return `造成 ${amount} 点；自身有护盾时改为 ${this.number(def.alt ?? 0)} 点`;
        if (def.kind === "progressHit") return `造成 ${amount} 点，敌方普攻进度每 10% 再加 ${this.number(def.alt ?? 0)} 点，最多再加 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "flatGuard") return `${this.number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 次直接攻击各最多减免 ${amount} 点`;
        if (def.kind === "pause") return `暂停敌方普攻进度 ${this.number(def.duration ?? 0)} 秒`;
        if (def.kind === "purify") return "清除全部普通中毒和灼烧，并清除 1 个普通减益";
        if (def.kind === "burnHit") return `造成 ${amount} 点；目标灼烧时改为 ${this.number(def.alt ?? 0)} 点`;
        if (def.kind === "bloodHit") return `造成 ${amount} 点，已损失生命每满 10% 再加 ${this.number(def.alt ?? 0)} 点`;
        if (def.kind === "overGuard") return `${this.number(def.duration ?? 0)} 秒内减免超过 ${amount} 点的部分，累计最多 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "drum") return `${this.number(def.duration ?? 0)} 秒内接下来的普攻额外增加 ${this.hitText(def)} 点`;
        if (def.kind === "armorHit") return `造成 ${amount} 点，另加当前护甲的 ${this.number((def.ratio ?? 0) * 100)}%，额外部分上限 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "dynamicArmor") return `${this.number(def.duration ?? 0)} 秒内按已损生命获得 ${amount}～${this.number(def.cap ?? 0)} 点护甲`;
        if (def.kind === "rewind") return `敌方普攻进度回退 ${this.number((def.amount ?? 0) * 100)} 个百分点`;
        if (def.kind === "sunder") return `${this.number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 次直接攻击忽略 ${this.number((def.pierce ?? 0) * 100)}% 护甲`;
        if (def.kind === "buffHit") return `造成 ${amount} 点；目标有普通增益时改为 ${this.number(def.alt ?? 0)} 点`;
        if (def.kind === "convertShield") return `消耗最多 ${amount} 点护盾，按 ${this.number((def.ratio ?? 0) * 100)}% 恢复生命，最多 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "decoy") return `${this.number(def.duration ?? 0)} 秒内替身代受下一次普攻，最多 ${this.number(def.cap ?? 0)} 点`;
        if (def.kind === "seal") return `驱散最多 ${def.ticks ?? 0} 个普通增益，并削减最多 ${this.number(def.shred ?? 0)} 点护盾`;
        if (def.kind === "banner") return `${this.number(def.duration ?? 0)} 秒内接下来 ${def.ticks ?? 0} 张攻伐符基础伤害提高 ${this.number((def.ratio ?? 0) * 100)}%`;
        if (def.kind === "thunder") return `先削甲 ${this.number(def.shred ?? 0)}，持续 ${this.number(def.duration ?? 0)} 秒，再按减甲后的护甲结算五雷共 ${this.number((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}`;
        if (def.kind === "parry") return `${this.number(def.duration ?? 0)} 秒内下一次直接攻击减伤 ${this.number((def.ratio ?? 0) * 100)}%，最多 ${this.number(def.cap ?? 0)}，成功后反击 ${this.number(def.amount ?? 0)}`;
        if (def.kind === "hone") return `${this.number(def.duration ?? 0)} 秒内前 ${def.ticks ?? 0} 次普攻各加 ${this.number(def.amount ?? 0)}，并忽略 ${this.number((def.pierce ?? 0) * 100)}% 护甲`;
        if (def.kind === "poisonStrike") return `造成 ${this.number(def.amount ?? 0)}，每秒 ${this.number(def.alt ?? 0)} 毒伤共 ${def.ticks ?? 0} 次，物攻降低 ${this.number(def.cap ?? 0)}，持续 ${this.number(def.duration ?? 0)} 秒`;
        if (def.kind === "bloom") return `立即回复 ${this.number(def.amount ?? 0)}。${this.number(def.duration ?? 0)} 秒内首次普攻命中再回复 ${this.number(def.alt ?? 0)}，并追加 ${this.number(def.cap ?? 0)} 伤害`;
        if (def.kind === "cocoon") return `获得 ${this.number(def.amount ?? 0)} 点护盾，持续 ${this.number(def.duration ?? 0)} 秒。该层被打破且仍然存活时回复 ${this.number(def.alt ?? 0)}`;
        if (def.kind === "wither") return `敌速度降低 ${this.number(def.cap ?? 0)}，持续 ${this.number(def.duration ?? 0)} 秒。立即回复 ${this.number(def.amount ?? 0)}，再每秒回复 ${this.number(def.alt ?? 0)} 共 ${def.ticks ?? 0} 次`;
        if (def.kind === "frost") return `造成 ${this.number(def.amount ?? 0)}，敌速度降低 ${this.number(def.cap ?? 0)}，持续 ${this.number(def.duration ?? 0)} 秒`;
        if (def.kind === "tide") return `回复 ${this.number(def.amount ?? 0)} 并获得 ${this.number(def.alt ?? 0)} 点护盾，持续 ${this.number(def.duration ?? 0)} 秒。满血可用`;
        if (def.kind === "clepsydra") return `自身进度增加 ${this.number((def.amount ?? 0) * 100)} 个百分点，敌普攻暂停 ${this.second(def.duration ?? 0)} 秒`;
        if (def.kind === "wash") return `清除最多 ${def.ticks ?? 0} 项普通减益，再回复 ${this.number(def.amount ?? 0)}`;
        if (def.kind === "brand") return `造成 ${this.number(def.amount ?? 0)}，每秒灼烧 ${this.number(def.alt ?? 0)} 共 ${def.ticks ?? 0} 次`;
        if (def.kind === "melt") return `造成 ${this.number(def.amount ?? 0)}。${this.number(def.duration ?? 0)} 秒内敌接下来 ${def.ticks ?? 0} 次普攻物攻降低 ${this.number((def.shred ?? 0) * 100)}%`;
        if (def.kind === "beacon") return `速度提高 ${this.number(def.amount ?? 0)}，持续 ${this.number(def.duration ?? 0)} 秒。期间首次普攻命中施加每秒 ${this.number(def.alt ?? 0)} 的灼烧，共 ${def.ticks ?? 0} 次`;
        if (def.kind === "emberDash") return `造成 ${this.number(def.amount ?? 0)}，${this.second(def.delay ?? 0)} 秒后再造成 ${this.number(def.alt ?? 0)}，并推进自身 ${this.number((def.shred ?? 0) * 100)} 个百分点`;
        if (def.kind === "quake") return `造成 ${this.number(def.amount ?? 0)}，敌普攻进度回退 ${this.number((def.shred ?? 0) * 100)} 个百分点`;
        if (def.kind === "rampart") return `获得 ${this.number(def.amount ?? 0)} 点护盾，持续 ${this.number(def.duration ?? 0)} 秒，并提高护甲 ${this.number(def.alt ?? 0)}，持续 ${this.number(def.delay ?? 0)} 秒`;
        if (def.kind === "plummet") return `敌物攻降低 ${this.number(def.amount ?? 0)}、速度降低 ${this.number(def.alt ?? 0)}，均持续 ${this.number(def.duration ?? 0)} 秒，两项可分别净化`;
        if (def.kind === "stake") return `获得 ${this.number(def.amount ?? 0)} 点护盾，持续 ${this.number(def.duration ?? 0)} 秒。${this.number(def.delay ?? 0)} 秒内前 ${def.ticks ?? 0} 次直接攻击各抵 ${this.number(def.alt ?? 0)}，每次成功抵挡推进 ${this.number((def.shred ?? 0) * 100)} 个百分点`;
        if (def.kind === "mirror") return `驱散最多 ${def.ticks ?? 0} 项普通增益，再造成 ${this.number(def.amount ?? 0)}`;
        if (def.kind === "verdict") return `造成 ${this.number(def.amount ?? 0)}。${this.number(def.delay ?? 0)} 秒后再造成 ${this.number(def.alt ?? 0)}；若此时敌生命不高于 ${this.number((def.shred ?? 0) * 100)}%，改为先削盾 ${this.number(def.pierce ?? 0)} 再造成 ${this.number(def.ratio ?? 0)}`;
        if (def.kind === "stepStar") return `灵性提高 ${this.number(def.amount ?? 0)}，持续 ${this.number(def.duration ?? 0)} 秒，再推进自身 ${this.number((def.shred ?? 0) * 100)} 个百分点`;
        if (def.kind === "ward") return `清除全部普通毒火，再获得 ${this.number(def.amount ?? 0)} 点护盾，持续 ${this.number(def.duration ?? 0)} 秒`;
        if (HIGH_DESC[def.kind]) return HIGH_DESC[def.kind];
        return `${def.role}符`;
    }

    private hitText(def: TalismanDef): string {
        return def.hits?.map(hit => this.number(hit.amount)).join("+") ?? "";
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

    /** 符牌短效果，压缩到符牌右侧一行内。 */
    private shortEffect(def: TalismanDef): string {
        const n = (value: number) => this.number(value);
        switch (def.kind) {
            case "hit":
                return def.delay
                    ? `${n(def.amount ?? 0)} · 延迟${n(def.delay)}秒`
                    : `伤害 ${n(def.amount ?? 0)}${def.pierce ? ` · 穿${n(def.pierce * 100)}%` : ""}`;
            case "multi":
                return `伤害 ${def.hits?.map(hit => n(hit.amount)).join("+") ?? n(def.amount ?? 0)}`;
            case "stat": {
                const label = def.stat === "armor" ? "甲" : def.stat === "atk" ? "攻" : def.stat === "speed" ? "速" : "灵";
                const value = def.amount ?? 0;
                return `${label} ${value > 0 ? "+" : "−"}${n(Math.abs(value))}${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
            }
            case "edge":
                return `下击 +${n(def.amount ?? 0)}${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
            case "poison":
            case "burn":
                return `每跳 ${n(def.amount ?? 0)} · ${def.ticks ?? 0}次`;
            case "heal":
                return `回复 ${n(def.amount ?? 0)}${def.delay ? ` · 延迟${n(def.delay)}秒` : ""}`;
            case "hot":
                return `回复 ${n(def.amount ?? 0)} · ${def.ticks ?? 0}跳`;
            case "cleansePoison":
                return "清除中毒";
            case "speedHit":
                return `伤害 ${n(def.alt ?? def.amount ?? 0)}/${n(def.amount ?? 0)}`;
            case "shred":
                return `削盾${n(def.shred ?? 0)} · 伤害${n(def.amount ?? 0)}`;
            case "dispelDebuff":
                return "净化减益";
            case "payHit":
                return `损血${n(def.pay ?? 0)} · 伤害${n(def.amount ?? 0)}`;
            case "payStat":
                return `损血${n(def.pay ?? 0)} · 属性+${n(def.amount ?? 0)}`;
            case "shield":
                return `护盾${n(def.amount ?? 0)}${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
            case "rock":
                return `减伤${n((def.ratio ?? 0) * 100)}%${def.duration ? ` · ${n(def.duration)}秒` : ""}`;
            case "execute":
                return `伤害 ${n(def.amount ?? 0)}/${n(def.alt ?? 0)}`;
            case "progress":
                return `普攻 +${n((def.amount ?? 0) * 100)}%`;
            case "dispelBuff":
                return "驱散增益";
            case "wheel":
                return `往返各 ${n(def.amount ?? 0)}`;
            case "batchShield":
                return `分批补盾 ${this.compactHits(def)}`;
            case "chargeEdge":
                return `下击蓄力 +${n(def.amount ?? 0)}～${n(def.cap ?? 0)}`;
            case "weakenStrike":
                return `敌普攻物攻 −${n((def.amount ?? 0) * 100)}%×${def.ticks ?? 0}`;
            case "rampPoison":
                return `递增毒伤共 ${n((def.hits ?? []).reduce((sum, hit) => sum + hit.amount, 0))}`;
            case "bee":
                return `普攻追伤 ${n(def.amount ?? 0)}×${def.ticks ?? 0}`;
            case "reflect":
                return `普攻反伤 ${n((def.ratio ?? 0) * 100)}%`;
            case "lowHeal":
                return `恢复 ${n(def.amount ?? 0)}／${n(def.alt ?? 0)}`;
            case "leech":
                return `命中回血 ${n(def.amount ?? 0)}×${def.ticks ?? 0}`;
            case "shieldHit":
                return `有盾伤害 ${n(def.alt ?? 0)}`;
            case "progressHit":
                return `伤害 ${n(def.amount ?? 0)}～${n((def.amount ?? 0) + (def.cap ?? 0))}`;
            case "flatGuard":
                return `每击减 ${n(def.amount ?? 0)}×${def.ticks ?? 0}`;
            case "pause":
                return `暂停普攻 ${n(def.duration ?? 0)} 秒`;
            case "purify":
                return "解毒灭火，除 1 减益";
            case "burnHit":
                return `灼烧时伤害 ${n(def.alt ?? 0)}`;
            case "bloodHit":
                return "血越少伤害越高";
            case "overGuard":
                return `单击超 ${n(def.amount ?? 0)} 抵扣`;
            case "drum":
                return `普攻 +${this.compactHits(def, "／")}`;
            case "armorHit":
                return `护甲增伤，最高 ${n((def.amount ?? 0) + (def.cap ?? 0))}`;
            case "dynamicArmor":
                return `残血护甲 +${n(def.amount ?? 0)}～${n(def.cap ?? 0)}`;
            case "rewind":
                return `普攻回退 ${n((def.amount ?? 0) * 100)} 点进度`;
            case "sunder":
                return `穿甲 ${n((def.pierce ?? 0) * 100)}%×${def.ticks ?? 0}`;
            case "buffHit":
                return `敌有增益伤害 ${n(def.alt ?? 0)}`;
            case "convertShield":
                return `护盾转血 ${n((def.ratio ?? 0) * 100)}%`;
            case "decoy":
                return `替身挡普攻 ≤${n(def.cap ?? 0)}`;
            case "seal":
                return `驱散 ${def.ticks ?? 0} 项，削盾 ${n(def.shred ?? 0)}`;
            case "banner":
                return `两张攻符增伤 ${n((def.ratio ?? 0) * 100)}%`;
            case "thunder":
                return `削甲${n(def.shred ?? 0)}，五雷${n((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}`;
            case "parry":
                return `挡一击，反击${n(def.amount ?? 0)}`;
            case "hone":
                return `${def.ticks ?? 0}击加${n(def.amount ?? 0)}穿甲`;
            case "poisonStrike":
                return `毒击共${n((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}，降攻${n(def.cap ?? 0)}`;
            case "bloom":
                return `回${n(def.amount ?? 0)}，命中再回${n(def.alt ?? 0)}`;
            case "cocoon":
                return `盾${n(def.amount ?? 0)}，破盾回${n(def.alt ?? 0)}`;
            case "wither":
                return `降速${n(def.cap ?? 0)}，回共${n((def.amount ?? 0) + (def.alt ?? 0) * (def.ticks ?? 0))}`;
            case "frost":
                return `伤${n(def.amount ?? 0)}，降速${n(def.cap ?? 0)}`;
            case "tide":
                return `回${n(def.amount ?? 0)}，盾${n(def.alt ?? 0)}`;
            case "clepsydra":
                return `自进${n((def.amount ?? 0) * 100)}，敌停${this.second(def.duration ?? 0)}秒`;
            case "wash":
                return `解${def.ticks ?? 0}项，回${n(def.amount ?? 0)}`;
            case "brand":
                return `直伤${n(def.amount ?? 0)}，灼烧${n((def.alt ?? 0) * (def.ticks ?? 0))}`;
            case "melt":
                return `伤${n(def.amount ?? 0)}，弱敌${def.ticks ?? 0}击`;
            case "beacon":
                return `提速${n(def.amount ?? 0)}，点火${n((def.alt ?? 0) * (def.ticks ?? 0))}`;
            case "emberDash":
                return `两击${n((def.amount ?? 0) + (def.alt ?? 0))}，自进${n((def.shred ?? 0) * 100)}`;
            case "quake":
                return `伤${n(def.amount ?? 0)}，敌退${n((def.shred ?? 0) * 100)}`;
            case "rampart":
                return `盾${n(def.amount ?? 0)}，护甲加${n(def.alt ?? 0)}`;
            case "plummet":
                return `降攻${n(def.amount ?? 0)}，降速${n(def.alt ?? 0)}`;
            case "stake":
                return `盾${n(def.amount ?? 0)}，挡${def.ticks ?? 0}击催攻`;
            case "mirror":
                return `驱${def.ticks ?? 0}项，伤${n(def.amount ?? 0)}`;
            case "verdict":
                return `两击${n((def.amount ?? 0) + (def.alt ?? 0))}，残血${n((def.amount ?? 0) + (def.ratio ?? 0))}`;
            case "stepStar":
                return `灵性加${n(def.amount ?? 0)}，自进${n((def.shred ?? 0) * 100)}`;
            case "ward":
                return `清毒火，盾${n(def.amount ?? 0)}`;
            default:
                return HIGH_SHORT[def.kind] ?? def.role;
        }
    }

    /** 相同后续段写成 30+25×2，否则按分隔符连起来。 */
    private compactHits(def: TalismanDef, separator = "+"): string {
        const hits = def.hits ?? [];
        if (!hits.length) return "";
        const rest = hits.slice(1);
        if (rest.length > 1 && rest.every(hit => hit.amount === rest[0].amount)) {
            return `${this.number(hits[0].amount)}+${this.number(rest[0].amount)}×${rest.length}`;
        }
        return hits.map(hit => this.number(hit.amount)).join(separator);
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
