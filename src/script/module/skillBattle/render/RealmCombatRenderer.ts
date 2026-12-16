/**
 * 凡阶实时战斗界面。
 * 布局取参考图的上下结构：顶栏双方血条和下一击、中间立绘对峙、底部五格符匣和共用冷却。
 * 皮肤沿用暖炭灰铜边、现有血条和 Q 版立绘，代码只改文字、尺寸、透明度和位移。
 */
import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { portraitFor } from "./SkillBattleCombatRenderer";
import type { IBattleCardCallbacks, IBattleCardModel, IBattleCardSkill } from "./SkillBattleCombatRenderer";

const CARD_ROOT = "ui/texture/skillBattle/cards/";
const FLASH = `${CARD_ROOT}ui/flash.png`;
const FLASH_MAGIC = `${CARD_ROOT}ui/flash-magic.png`;

/** 与 RealmCombatTestView.lh 里的立绘和血条坐标一致。 */
const PLAYER = { x: 136, y: 126, w: 277, h: 460 };
const ENEMY = { right: 1120, y: 186, h: 400 };
const PLAYER_FILL = { x: 113, max: 284 };
const ENEMY_FILL = { x: 883, max: 284 };
const CD_FILL = { x: 283, max: 714 };
const FLOAT = {
    player: { x: 180, y: 250 },
    enemy: { x: 860, y: 260 },
};

const ASPECT: Record<string, number> = {
    "card-player.png": 409 / 680,
    "card-enemy-spear.png": 372 / 460,
    "card-enemy-guard.png": 436 / 460,
    "card-enemy-mage.png": 451 / 460,
};

export class RealmCombatRenderer {
    private readonly view: UIBaseView;
    private readonly callbacks: IBattleCardCallbacks;
    private readonly pressed = new Set<string>();
    private commandKeys: string[] = [];
    private model: IBattleCardModel | null = null;
    private hitUntil = { player: 0, enemy: 0 };
    private breathUntil = 0;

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
        this.text("txt_playerName", model.player.name);
        this.text("txt_playerHp", `${this.amount(model.player.hp)}/${this.amount(model.player.maxHp)}`);
        this.text("txt_playerNext", model.player.nextText ?? "");
        this.text("txt_playerStatus", model.player.statuses[0] ?? "");
        const enemy = model.enemies[0];
        this.text("txt_enemyName", enemy?.name ?? "");
        this.text("txt_enemyHp", enemy ? `${this.amount(enemy.hp)}/${this.amount(enemy.maxHp)}` : "");
        this.text("txt_enemyNext", enemy?.nextText ?? "");
        this.text("txt_enemyStatus", enemy?.statuses[0] ?? "");
        this.fill("img_playerHpFill", PLAYER_FILL, model.player.maxHp ? model.player.hp / model.player.maxHp : 0, false);
        this.fill("img_enemyHpFill", ENEMY_FILL, enemy?.maxHp ? enemy.hp / enemy.maxHp : 0, true);
        this.fill("img_cdFill", CD_FILL, model.publicCdRatio ?? 0, false);
        this.text("txt_cd", model.publicCdText ?? "共用冷却");
        this.placePortrait("img_player", "img_flashPlayer", portraitFor(model.player.name, true), PLAYER.h, PLAYER.x + PLAYER.w, PLAYER.y);
        if (enemy) {
            this.placePortrait("img_enemy", "img_flashEnemy", portraitFor(enemy.name), ENEMY.h, ENEMY.right, ENEMY.y);
        }
        this.paintPortraitState();
        this.paintCards();
        this.paintCommands();
    }

    /** 受击只移立绘、闪一下并飘字，不更换静态图。 */
    playImpact(side: "player" | "enemy", _index: number, amount: number, shield: number, magic: boolean): void {
        this.hitUntil[side] = Date.now() + 160;
        const flash = this.image(side === "player" ? "img_flashPlayer" : "img_flashEnemy");
        if (flash) flash.src = magic ? FLASH_MAGIC : FLASH;
        const label = this.field(side === "player" ? "txt_floatPlayer" : "txt_floatEnemy");
        if (!label) {
            this.paintPortraitState();
            return;
        }
        const shieldText = shield > 0 ? `  盾 ${this.amount(shield)}` : "";
        label.text = `-${this.amount(amount)}${shieldText}`;
        label.color = magic ? "#e59b5d" : "#fff6ea";
        label.visible = true;
        label.alpha = 1;
        const origin = FLOAT[side];
        label.pos(origin.x, origin.y);
        Laya.Tween.clearAll(label);
        Laya.Tween.to(label, { y: origin.y - 42, alpha: 0 }, 560, null,
            Laya.Handler.create(this, () => { label.visible = false; }));
        this.paintPortraitState();
    }

    /** 敌方切换符匣时，立绘轻闪一次。 */
    playRoundBreath(): void {
        this.breathUntil = Date.now() + 220;
        this.paintPortraitState();
    }

    dispose(): void {
        for (const name of ["txt_floatPlayer", "txt_floatEnemy", "img_player", "img_enemy"]) {
            const node = this.node(name);
            if (node) Laya.Tween.clearAll(node);
        }
    }

    private release(name: string): void {
        this.pressed.delete(name);
        this.paintCards();
    }

    private paintCards(): void {
        const skills = this.model?.skills ?? [];
        for (let i = 0; i < 5; i++) this.paintCard(i, skills[i]);
    }

    private paintCard(index: number, skill: IBattleCardSkill | undefined): void {
        const card = this.node(`btn_card${index}`);
        if (card) {
            card.visible = true;
            card.alpha = this.pressed.has(card.name) ? 0.72 : skill?.enabled === false ? 0.48 : 1;
        }
        this.text(`txt_cardName${index}`, skill?.name ?? "空符槽");
        this.text(`txt_cardCount${index}`, `×${skill?.cost ?? 0}`);
        this.text(`txt_cardMark${index}`, skill?.mark || "空");
        const waiting = skill?.cdText && skill.cdText !== "无" ? skill.cdText : "";
        const reason = !waiting && skill && !skill.enabled && skill.tag && skill.tag !== "空" ? skill.tag : "";
        const overlay = waiting || reason;
        const cd = this.field(`txt_cardCd${index}`);
        if (cd) {
            cd.text = overlay;
            cd.visible = !!overlay;
        }
        const mark = this.field(`txt_cardMark${index}`);
        if (mark) mark.alpha = overlay ? 0.28 : 1;
    }

    private paintCommands(): void {
        const options = this.model?.options ?? [];
        for (let i = 0; i < 4; i++) {
            const option = options[i];
            const button = this.node(`btn_cmd${i}`);
            if (button) button.visible = !!option;
            this.text(`txt_cmd${i}`, option?.label ?? "");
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
        const aspect = ASPECT[file] ?? image.width / Math.max(1, image.height);
        const width = Math.round(height * aspect);
        const x = right - width;
        image.src = path;
        image.width = width;
        image.height = height;
        image.pos(x, y);
        if (flash) {
            flash.width = width;
            flash.height = height;
            flash.pos(x, y);
        }
    }

    private fill(name: string, slot: { x: number; max: number }, ratio: number, fromRight: boolean): void {
        const node = this.image(name);
        if (!node) return;
        const clamped = Math.min(1, Math.max(0, ratio));
        const width = Math.round(slot.max * clamped);
        node.visible = width > 0;
        node.width = Math.max(1, width);
        node.x = fromRight ? slot.x + slot.max - Math.max(1, width) : slot.x;
    }

    private text(name: string, value: string): void {
        const node = this.field(name);
        if (node) node.text = value;
    }

    private amount(value: number): string {
        const rounded = Math.round(value * 100) / 100;
        return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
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
