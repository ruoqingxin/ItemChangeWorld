import { UITheme } from "../../common/ui/UIStyleTokens";
/**
 * 凡阶实时战斗界面（云海大厅 · 墨青铜边）。
 * 静态切角面板、状态条、符牌、符印与冷却遮罩全部来自预制体节点和 realm/ 切图；
 * 代码只负责节点绑定、文字刷新、宽度/切图切换与受击飘字等状态动效。
 */
import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { portraitFor } from "./SkillBattleCombatRenderer";
import type { IBattleCardCallbacks, IBattleCardModel, IBattleCardSkill } from "./SkillBattleCombatRenderer";

const CARD_ROOT = "ui/texture/skillBattle/cards/";
const REALM_ROOT = "ui/texture/skillBattle/realm/";
const FLASH = `${CARD_ROOT}ui/flash.png`;
const FLASH_MAGIC = `${CARD_ROOT}ui/flash-magic.png`;

/** 立绘位置：与 RealmCombatTestView.lh 中的初始节点坐标一致。 */
const PLAYER = { x: 171, y: 101, h: 458 };
const ENEMY = { right: 1184, y: 198, h: 352 };

/** 气血条与普攻进度条几何，取自预制体节点。 */
const HP_FILL_MAX = 351;
const HP_PLAYER_X = 115;
const HP_ENEMY_RIGHT = 1165;
const PROG_MAX = 44;
const PROG_PLAYER_X = 204;
const PROG_ENEMY_RIGHT = 1057;
const SHARED_CD_MAX = 358;
const CARD_CD_MAX = 117;

/** 飘字初始位置：整块文本盒 220×48 始终落在安全区内（x∈[40,1240]、顶栏 y=140 以下）。
 * 上飘最高 38，因此起点 y 至少 178；这里取 184，终点落在 146。 */
const FLOAT = {
    player: { x: 170, y: 184, noteY: 232 },
    enemy: { x: 948, y: 184, noteY: 232 },
};
/** 飘字安全区：避开顶栏状态牌（y<140）与屏幕左右边缘。 */
const FLOAT_SAFE = { left: 40, right: 1240, top: 140, width: 220, rise: 38, noteRise: 30 };

const ASPECT: Record<string, number> = {
    "card-player.png": 409 / 680,
    "card-enemy-spear.png": 372 / 460,
    "card-enemy-guard.png": 436 / 460,
    "card-enemy-mage.png": 451 / 460,
    "card-enemy-wolf.png": 1244 / 1386,
    "card-enemy-rat.png": 1513 / 1281,
    "card-enemy-boar.png": 1398 / 1419,
};

/** 五行到符牌插画与朱印的映射；无属性按符箓类型选画、用中性「无」印。 */
const ELEMENT_ART: Record<string, string> = {
    金: "metal", 木: "wood", 水: "water", 火: "fire", 土: "earth",
};
const ELEMENT_CHAR: Record<string, string> = {
    金: "金", 木: "木", 水: "水", 火: "火", 土: "土", 无: "无",
};

const CARD_SLOT = `${REALM_ROOT}slot.png`;
const CARD_SLOT_COOL = `${REALM_ROOT}slot-cool.png`;
const CHIP = `${REALM_ROOT}chip.png`;
const CHIP_COOL = `${REALM_ROOT}chip-cool.png`;
const DOT = `${REALM_ROOT}status-dot.png`;
const DOT_COOL = `${REALM_ROOT}status-dot-cool.png`;
const VEILS = Array.from({ length: 13 }, (_, i) =>
    `${REALM_ROOT}cool-veil-${String(i).padStart(2, "0")}.png`);

export class RealmCombatRenderer {
    private readonly view: UIBaseView;
    private readonly callbacks: IBattleCardCallbacks;
    private readonly pressed = new Set<string>();
    private commandKeys: string[] = [];
    private model: IBattleCardModel | null = null;
    private hitUntil = { player: 0, enemy: 0 };
    private breathUntil = 0;
    /** 符牌名文本的原始位置；空符槽需要把「未装配」居中到空框里。 */
    private readonly cardNameHome: { x: number; y: number }[] = [];
    /** 上一帧气血比例。下降时残影停在旧宽度再收到新血量，回血或换人则直接对齐。 */
    private readonly hpTrack: Record<"player" | "enemy", { name: string; ratio: number }> = {
        player: { name: "", ratio: -1 },
        enemy: { name: "", ratio: -1 },
    };

    constructor(view: UIBaseView, callbacks: IBattleCardCallbacks) {
        this.view = view;
        this.callbacks = callbacks;
        for (let i = 0; i < 5; i++) {
            const name = `btn_card${i}`;
            const card = this.node(name);
            const cast = () => this.callbacks.onSkill(`slot${i}`);
            card?.on(Laya.Event.CLICK, this, cast);
            const face = this.node(`img_cardFace${i}`);
            if (face) {
                face.mouseEnabled = true;
                face.on(Laya.Event.CLICK, this, (event: Laya.Event) => {
                    event.stopPropagation();
                    cast();
                });
            }
            card?.on(Laya.Event.MOUSE_DOWN, this, () => {
                this.pressed.add(name);
                this.paintCards();
            });
            card?.on(Laya.Event.MOUSE_UP, this, () => this.release(name));
            card?.on(Laya.Event.MOUSE_OUT, this, () => this.release(name));
            const cardName = this.field(`txt_cardName${i}`);
            this.cardNameHome.push(cardName ? { x: cardName.x, y: cardName.y } : { x: 93, y: 16 });
        }
        for (let i = 0; i < 4; i++) {
            const press = () => {
                const key = this.commandKeys[i];
                if (key) this.callbacks.onSkill(key);
            };
            this.node(`btn_cmd${i}`)?.on(Laya.Event.CLICK, this, press);
            const face = this.node(`img_cmdFace${i}`);
            if (face) {
                face.mouseEnabled = true;
                face.on(Laya.Event.CLICK, this, (event: Laya.Event) => {
                    event.stopPropagation();
                    press();
                });
            }
        }
    }

    render(model: IBattleCardModel): void {
        this.model = model;
        this.commandKeys = model.options.map(option => option.key);
        this.text("txt_autoTitle", "自动普攻");
        this.text("txt_notice", model.notice);

        this.paintPlate("player", model.player, true);
        const enemy = model.enemies[0];
        if (enemy) {
            this.paintPlate("enemy", enemy, false);
            this.src("img_enemyAvatar", `${REALM_ROOT}avatar-${avatarKeyFor(enemy.name)}.png`);
            this.placePortrait("img_enemy", "img_flashEnemy", portraitFor(enemy.name), ENEMY.h, ENEMY.right, ENEMY.y);
        } else {
            const portrait = this.image("img_enemy");
            if (portrait) portrait.visible = false;
            const flash = this.image("img_flashEnemy");
            if (flash) flash.visible = false;
        }
        this.placePortrait("img_player", "img_flashPlayer", portraitFor(model.player.name, true), PLAYER.h,
            PLAYER.x + Math.round(PLAYER.h * (ASPECT["card-player.png"] ?? 409 / 680)), PLAYER.y);

        this.text("txt_cd", "共用冷却");
        this.text("txt_cdValue", model.publicCdValue ?? (model.publicCdRatio ? "处理中" : "就绪"));
        this.width("img_cdFill", SHARED_CD_MAX, model.publicCdRatio ?? 0, false, 0);
        this.paintPortraitState();
        this.paintCards();
        this.paintCommands();
    }

    /** 受击只移立绘、闪一下并飘字，不更换静态图。note 为「符名 · 类型」注脚。 */
    playImpact(side: "player" | "enemy", _index: number, amount: number, shield: number, magic: boolean, note: string = ""): void {
        this.hitUntil[side] = Date.now() + 160;
        const flash = this.image(side === "player" ? "img_flashPlayer" : "img_flashEnemy");
        if (flash) flash.src = magic ? FLASH_MAGIC : FLASH;
        const label = this.field(side === "player" ? "txt_floatPlayer" : "txt_floatEnemy");
        const sub = this.field(side === "player" ? "txt_floatPlayerNote" : "txt_floatEnemyNote");
        const origin = floatOrigin(side);
        if (!label) {
            this.paintPortraitState();
            return;
        }
        const parts: string[] = [];
        if (amount > 0) parts.push(`−${this.amount(amount)}`);
        if (shield > 0) parts.push(`盾 −${this.amount(shield)}`);
        if (!parts.length) {
            this.paintPortraitState();
            return;
        }
        label.text = parts.join("  ");
        label.color = "#efe3cf";
        label.visible = true;
        label.alpha = 1;
        label.pos(origin.x, origin.y);
        Laya.Tween.clearAll(label);
        Laya.Tween.to(label, { y: origin.y - FLOAT_SAFE.rise, alpha: 0 }, 560, null,
            Laya.Handler.create(this, () => { label.visible = false; }));
        if (sub) {
            sub.text = note;
            sub.visible = !!note;
            sub.alpha = 1;
            sub.pos(origin.x, origin.noteY);
            Laya.Tween.clearAll(sub);
            if (note) {
                Laya.Tween.to(sub, { y: origin.noteY - FLOAT_SAFE.noteRise, alpha: 0 }, 560, null,
                    Laya.Handler.create(this, () => { sub.visible = false; }));
            }
        }
        this.paintPortraitState();
    }

    /** 治疗飘字。用暖骨色加号，不用鲜绿，和伤害的减号分开。 */
    playRecover(side: "player" | "enemy", amount: number): void {
        if (amount <= 0) return;
        const label = this.field(side === "player" ? "txt_floatPlayer" : "txt_floatEnemy");
        const sub = this.field(side === "player" ? "txt_floatPlayerNote" : "txt_floatEnemyNote");
        const origin = floatOrigin(side);
        if (!label) return;
        if (sub) {
            Laya.Tween.clearAll(sub);
            sub.visible = false;
        }
        label.text = `+${this.amount(amount)}`;
        label.color = "#efe3cf";
        label.visible = true;
        label.alpha = 1;
        label.pos(origin.x, origin.y);
        Laya.Tween.clearAll(label);
        Laya.Tween.to(label, { y: origin.y - 32, alpha: 0 }, 560, null,
            Laya.Handler.create(this, () => { label.visible = false; }));
    }

    /** 敌方切换符匣时，立绘轻闪一次。 */
    playRoundBreath(): void {
        this.breathUntil = Date.now() + 220;
        this.paintPortraitState();
    }

    dispose(): void {
        for (const name of ["txt_floatPlayer", "txt_floatEnemy", "txt_floatPlayerNote", "txt_floatEnemyNote",
            "img_player", "img_enemy", "img_playerHpGhost", "img_enemyHpGhost"]) {
            const node = this.node(name);
            if (node) Laya.Tween.clearAll(node);
        }
    }

    /** 顶栏状态牌：名号、气血、下一击与进度、实时属性、护盾徽标。 */
    private paintPlate(side: "player" | "enemy", unit: {
        name: string; hp: number; maxHp: number; armor?: number; atk?: number; speed?: number;
        shield?: number; progress?: number; statuses: string[]; nextText?: string;
    }, isPlayer: boolean): void {
        const p = side;
        this.text(`txt_${p}Name`, unit.name);
        this.text(`txt_${p}Hp`, this.amount(unit.hp));
        this.text(`txt_${p}HpMax`, `/ ${this.amount(unit.maxHp)}`);
        this.paintNext(p, unit.nextText);

        // 气血条：我方左起、敌方右起。残影只在掉血时露出旧宽度。
        const ratio = unit.maxHp > 0 ? Math.min(1, Math.max(0, unit.hp / unit.maxHp)) : 0;
        const width = Math.max(0, Math.round(HP_FILL_MAX * ratio));
        const fill = this.image(`img_${p}HpFill`);
        if (fill) {
            fill.width = Math.max(1, width);
            fill.x = isPlayer ? HP_PLAYER_X : HP_ENEMY_RIGHT - Math.max(1, width);
            fill.visible = width > 0;
        }
        this.paintGhost(p, unit.name, ratio, isPlayer);
        if (!isPlayer) {
            const edge = this.image("img_enemyHpEdge");
            if (edge) {
                edge.x = fill ? fill.x : HP_PLAYER_X;
                edge.visible = width > 0;
            }
        }

        // 普攻进度：我方左起、敌方右起。
        this.width(`img_${p}ProgFill`, PROG_MAX, unit.progress ?? 0, !isPlayer, isPlayer ? PROG_PLAYER_X : 0);

        // 属性与护盾徽标
        const atk = this.amount(unit.atk ?? 0);
        const armor = this.amount(unit.armor ?? 0);
        const speed = this.amount(unit.speed ?? 0);
        this.text(`txt_${p}Stats`, `攻 ${atk}  甲 ${armor}  速 ${speed}`);
        const shield = Math.round((unit.shield ?? 0) * 100) / 100;
        const hasShield = shield > 0;
        const chip = this.image(`img_${p}ShieldChip`);
        const shieldText = this.field(`txt_${p}Shield`);
        if (chip) chip.visible = hasShield;
        if (shieldText) {
            shieldText.visible = hasShield;
            shieldText.text = hasShield ? `盾 ${this.amount(shield)}` : "";
        }

        // 状态短语：只列增益/减益与蓄力，护盾、撤退已在其它位置呈现。
        const status = unit.statuses[0] ?? "";
        const statusNode = this.field(`txt_${p}Status`);
        if (statusNode) {
            statusNode.text = status;
            statusNode.visible = !!status;
            statusNode.color = status.startsWith("预警") ? "#d0907f" : "#ecc08a";
        }
    }

    /** 骨白残影：掉血从旧宽度收到当前血量，治疗和换目标直接跟上，避免假受击。 */
    private paintGhost(side: "player" | "enemy", name: string, ratio: number, isPlayer: boolean): void {
        const ghost = this.image(side === "player" ? "img_playerHpGhost" : "img_enemyHpGhost");
        if (!ghost) return;
        const track = this.hpTrack[side];
        if (track.name !== name) {
            track.name = name;
            track.ratio = -1;
        }
        const previous = track.ratio;
        track.ratio = ratio;
        if (previous < 0 || ratio >= previous - 0.002) {
            if (previous < 0 || ratio > previous + 0.002) {
                Laya.Tween.clearAll(ghost);
                ghost.alpha = 1;
                this.placeGhost(ghost, ratio, isPlayer);
            }
            return;
        }
        Laya.Tween.clearAll(ghost);
        const shown = Math.max(previous, ghost.width / HP_FILL_MAX);
        ghost.alpha = 1;
        this.placeGhost(ghost, shown, isPlayer);
        const targetWidth = Math.max(1, Math.round(HP_FILL_MAX * ratio));
        const targetX = isPlayer ? HP_PLAYER_X : HP_ENEMY_RIGHT - targetWidth;
        Laya.Tween.to(ghost, { width: targetWidth, x: targetX, alpha: 0.4 }, 300, null,
            Laya.Handler.create(this, () => {
                if (this.hpTrack[side].ratio <= 0) ghost.visible = false;
            }));
    }

    private placeGhost(ghost: Laya.GImage, ratio: number, isPlayer: boolean): void {
        const width = Math.max(1, Math.round(HP_FILL_MAX * Math.min(1, Math.max(0, ratio))));
        ghost.visible = ratio > 0;
        ghost.width = width;
        ghost.x = isPlayer ? HP_PLAYER_X : HP_ENEMY_RIGHT - width;
    }

    private paintNext(prefix: "player" | "enemy", nextText: string | undefined): void {
        const raw = (nextText ?? "").trim();
        let label = "下一击";
        let value = "—";
        if (!raw) {
            label = "";
            value = "";
        } else if (raw.startsWith("下一击")) {
            value = raw.replace(/^下一击\s*/, "") || "—";
        } else if (raw.startsWith("蓄力")) {
            label = "蓄力";
            value = raw.replace(/^蓄力\s*/, "");
        } else if (raw.startsWith("撤退")) {
            label = "撤退";
            value = raw.replace(/^撤退\s*/, "") || "—";
        } else if (raw.startsWith("普攻暂停")) {
            label = "普攻";
            value = "暂停";
        } else if (raw.includes("倒下")) {
            label = "已";
            value = "倒下";
        } else {
            label = "";
            value = raw;
        }
        this.text(`txt_${prefix}NextLabel`, label);
        this.text(`txt_${prefix}Next`, value);
        const seconds = value.endsWith("秒") ? Number.parseFloat(value) : Number.NaN;
        const urgent = Number.isFinite(seconds) && seconds <= 0.6;
        const color = label === "撤退" || urgent
            ? (prefix === "player" ? "#ecc08a" : "#d0907f")
            : (prefix === "player" ? "#ecc08a" : "#d0907f");
        this.color(`txt_${prefix}Next`, color);
    }

    private release(name: string): void {
        this.pressed.delete(name);
        this.paintCards();
    }

    private paintCards(): void {
        const skills = this.model?.skills ?? [];
        for (let i = 0; i < 5; i++) this.paintCard(i, skills[i]);
    }

    /** 单格符牌：已装配时画插画窗、五行朱印、符名、库存、类型签、效果数值、状态行与冷却遮罩；
     * 空符槽只保留简洁空框与居中的「未装配」，不再重复淡化插画、库存「×0」与状态小字。 */
    private paintCard(index: number, skill: IBattleCardSkill | undefined): void {
        const name = `btn_card${index}`;
        const box = this.node(name);
        if (box) {
            box.visible = true;
            box.alpha = this.pressed.has(name) ? 0.82 : 1;
        }
        const empty = !skill || !skill.name || skill.name === "空符槽" || skill.name === "未装配";
        const cooling = !empty && (skill?.coolRatio ?? 0) > 0;
        const unavailable = !empty && !skill?.enabled && !cooling;
        const element = skill?.element ?? "";
        const artKey = elementArtKey(element, skill?.roleText ?? "");

        this.src(`img_cardFace${index}`, cooling ? CARD_SLOT_COOL : CARD_SLOT);
        const art = this.image(`img_cardArt${index}`);
        if (art) {
            art.visible = !empty;
            if (!empty) {
                // 已装备的凡阶符用自己的切图；其余回落共用插画。
                const ownArt = /^[FLXDTS]\d{3}$/.test(skill?.code ?? "");
                this.src(`img_cardArt${index}`, ownArt
                    ? `${REALM_ROOT}talisman/${skill?.code}.png`
                    : `${REALM_ROOT}art-${artKey}.png`);
                art.alpha = unavailable ? 0.72 : 1;
            }
        }

        const showSeal = !empty;
        const sealBg = this.image(`img_cardSealBg${index}`);
        if (sealBg) {
            sealBg.visible = showSeal;
            if (showSeal) this.src(`img_cardSealBg${index}`, `${REALM_ROOT}seal-${ELEMENT_ART[element] ?? "none"}.png`);
        }
        const sealText = this.field(`txt_cardSeal${index}`);
        if (sealText) {
            sealText.visible = showSeal;
            sealText.text = showSeal ? (ELEMENT_CHAR[element] ?? "无") : "";
        }

        const title = this.field(`txt_cardName${index}`);
        if (title) {
            const home = this.cardNameHome[index] ?? { x: title.x, y: title.y };
            title.text = empty ? "未装配" : (skill?.name ?? "");
            if (empty) {
                // 空框没有插画与朱印，把「未装配」放到框心。
                const face = this.image(`img_cardFace${index}`);
                title.pos(
                    face ? Math.round((face.width - title.width) / 2) : home.x,
                    face ? Math.round((face.height - title.height) / 2) : home.y,
                );
            } else {
                title.pos(home.x, home.y);
            }
        }
        const count = this.field(`txt_cardCount${index}`);
        if (count) {
            count.visible = !empty;
            count.text = empty ? "" : `×${skill?.cost ?? 0}`;
        }
        const role = empty ? "" : (skill?.roleText ?? "");
        this.text(`txt_cardRole${index}`, role);
        const chipBg = this.image(`img_cardChipBg${index}`);
        const chipText = this.field(`txt_cardRole${index}`);
        if (chipBg) {
            chipBg.visible = !!role;
            this.src(`img_cardChipBg${index}`, cooling ? CHIP_COOL : CHIP);
        }
        if (chipText) chipText.visible = !!role;
        const effectText = empty ? "" : (skill?.effectText ?? "");
        this.text(`txt_cardEffect${index}`, effectText);
        const effect = this.field(`txt_cardEffect${index}`);
        if (effect) effect.visible = !!effectText;
        const stateText = empty ? "" : (skill?.stateText ?? (skill?.enabled ? "可用" : "不可用"));
        this.text(`txt_cardState${index}`, stateText);

        // 状态点、文案与冷却遮罩随冷却/可用态换色。
        const dot = this.image(`img_cardDot${index}`);
        if (dot) {
            dot.visible = !empty;
            dot.alpha = unavailable ? 0.6 : 1;
            this.src(`img_cardDot${index}`, cooling ? DOT_COOL : DOT);
        }
        const roleColor = cooling ? "#ecc08a" : UITheme.muted500;
        const coolingText = (skill?.stateText ?? "").includes("冷却");
        const stateColor = cooling ? "#ecc08a" : coolingText ? "#ecc08a" : (skill && !skill.enabled ? "#d0907f" : UITheme.muted500);
        this.color(`txt_cardName${index}`, empty ? UITheme.muted500 : "#f4ecdf");
        this.color(`txt_cardCount${index}`, cooling ? "#ecc08a" : UITheme.copper300);
        this.color(`txt_cardRole${index}`, roleColor);
        this.color(`txt_cardEffect${index}`, cooling ? "#ecc08a" : UITheme.muted500);
        this.color(`txt_cardState${index}`, stateColor);
        const stateLabel = this.field(`txt_cardState${index}`);
        if (stateLabel) stateLabel.visible = !!stateText;

        const ratio = cooling ? Math.min(1, Math.max(0, skill?.coolRatio ?? 0)) : 0;
        const veil = this.image(`img_cardVeil${index}`);
        if (veil) {
            veil.visible = cooling;
            if (cooling) {
                const frame = Math.min(12, Math.max(1, Math.round(ratio * 12)));
                this.src(`img_cardVeil${index}`, VEILS[frame]);
            }
        }
        const coolText = this.field(`txt_cardCool${index}`);
        if (coolText) {
            coolText.visible = cooling;
            coolText.text = cooling ? (skill?.coolValue ?? "") : "";
        }
        const trackBg = this.image(`img_cardCoolTrackBg${index}`);
        if (trackBg) trackBg.visible = cooling;
        const trackFill = this.image(`img_cardCoolTrackFill${index}`);
        if (trackFill) {
            trackFill.visible = cooling && ratio > 0;
            trackFill.width = Math.max(2, Math.round(CARD_CD_MAX * ratio));
        }
    }

    private paintCommands(): void {
        const options = this.model?.options ?? [];
        const count = Math.min(4, options.length);
        const total = count * 68 + Math.max(0, count - 1) * 4;
        const start = Math.round(640 - total / 2);
        for (let i = 0; i < 4; i++) {
            const option = options[i];
            const button = this.node(`btn_cmd${i}`);
            if (button) {
                button.visible = !!option;
                if (option) button.x = start + i * 72;
            }
            const label = this.field(`txt_cmd${i}`);
            if (label) {
                label.text = option?.label ?? "";
                const retreat = !!option && option.key === "retreat";
                label.color = option?.selected ? "#ecc08a" : retreat ? "#f4ecdf" : UITheme.muted500;
            }
            const face = this.image(`img_cmdFace${i}`);
            if (face && option) {
                this.src(`img_cmdFace${i}`, option.selected ? `${REALM_ROOT}btn-cmd-sel.png` : `${REALM_ROOT}btn-cmd.png`);
            }
        }
    }

    private paintPortraitState(): void {
        const enemy = this.model?.enemies[0];
        const now = Date.now();
        const player = this.image("img_player");
        const playerFlash = this.image("img_flashPlayer");
        if (player) player.x = PLAYER.x + (now < this.hitUntil.player ? 16 : 0);
        if (playerFlash) {
            playerFlash.visible = now < this.hitUntil.player;
            playerFlash.alpha = now < this.hitUntil.player ? 0.55 : 0;
            playerFlash.x = player?.x ?? PLAYER.x;
        }
        const foe = this.image("img_enemy");
        const foeFlash = this.image("img_flashEnemy");
        if (foe) {
            const kicked = now < this.hitUntil.enemy;
            foe.x = ENEMY.right - foe.width - (kicked ? 16 : 0);
            foe.alpha = enemy?.dead ? 0.35 : now < this.breathUntil ? 0.6 : 1;
        }
        if (foeFlash && foe) {
            foeFlash.visible = now < this.hitUntil.enemy;
            foeFlash.alpha = now < this.hitUntil.enemy ? 0.55 : 0;
            foeFlash.pos(foe.x, foe.y);
        }
    }

    private placePortrait(name: string, flashName: string, path: string, height: number, right: number, y: number): void {
        const image = this.image(name);
        const flash = this.image(flashName);
        if (!image) return;
        const file = path.slice(path.lastIndexOf("/") + 1);
        const aspect = ASPECT[file] ?? 409 / 680;
        const width = Math.round(height * aspect);
        const x = right - width;
        this.src(name, path);
        image.width = width;
        image.height = height;
        image.pos(x, y);
        if (flash) {
            flash.width = width;
            flash.height = height;
            flash.pos(x, y);
        }
    }

    /** 按比例设置进度条宽度；adopt 为 true 时贴右端。 */
    private width(name: string, max: number, ratio: number, anchorRight: boolean, leftX: number): void {
        const node = this.image(name);
        if (!node) return;
        const clamped = Math.min(1, Math.max(0, ratio));
        const width = Math.round(max * clamped);
        node.visible = width > 0;
        node.width = Math.max(1, width);
        node.x = anchorRight ? (PROG_ENEMY_RIGHT - Math.max(1, width)) : leftX;
    }

    private src(name: string, value: string): void {
        const node = this.image(name);
        if (node && node.src !== value) node.src = value;
    }

    private color(name: string, value: string): void {
        const node = this.field(name);
        if (node && node.color !== value) node.color = value;
    }

    private text(name: string, value: string): void {
        const node = this.field(name);
        if (node) node.text = value;
    }

    /** 气血、属性和飘字都显示整数，四舍五入，不改结算。 */
    private amount(value: number): string {
        return String(Math.round(value));
    }

    private node(name: string): Laya.Sprite | null {
        return this.view.getElement(name, false);
    }

    private image(name: string): Laya.GImage | null {
        return this.node(name) as Laya.GImage | null;
    }

    private field(name: string): Laya.GTextField | null {
        return this.node(name) as Laya.GTextField | null;
    }
}

/** 把飘字起点收进安全区：横向不越左右留白，纵向连同上飘终点都在顶栏下沿以下。 */
function floatOrigin(side: "player" | "enemy"): { x: number; y: number; noteY: number } {
    const base = FLOAT[side];
    const x = Math.min(FLOAT_SAFE.right - FLOAT_SAFE.width, Math.max(FLOAT_SAFE.left, base.x));
    return {
        x,
        y: Math.max(FLOAT_SAFE.top + FLOAT_SAFE.rise, base.y),
        noteY: Math.max(FLOAT_SAFE.top + FLOAT_SAFE.noteRise, base.noteY),
    };
}

/** 敌人名称到圆头像文件名。 */
function avatarKeyFor(name: string): string {
    if (name.includes("狼")) return "wolf";
    if (name.includes("鼠")) return "rat";
    if (name.includes("猪")) return "boar";
    if (name.includes("术") || name.includes("火")) return "mage";
    if (name.includes("守") || name.includes("甲")) return "guard";
    return "spear";
}

/** 五行（或无属性按类型）选符牌插画。 */
function elementArtKey(element: string, role: string): string {
    if (ELEMENT_ART[element]) return ELEMENT_ART[element];
    if (role === "治愈") return "wood";
    if (role === "护身") return "earth";
    if (role === "减益") return "water";
    if (role === "增益") return "fire";
    if (role === "控制") return "water";
    return "metal";
}
