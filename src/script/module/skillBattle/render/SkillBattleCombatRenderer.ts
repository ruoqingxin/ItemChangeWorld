import { UITheme } from "../../common/ui/UIStyleTokens";
/**
 * 新战斗界面「残景对峙 · 主钮式」节点绑定器，配套 SkillBattleCombatView.lh。
 * 与旧 BattleCardRenderer 的区别：不依赖旧按钮热区节点，点击与按下反馈直接绑在
 * 预制体里的定版节点（img_btnMain / img_btnMiniN / img_potionN / btn_card* / img_enemyHitN），
 * 这样才能在新界面里彻底去掉旧 UI 区域。视觉与状态动画沿用定版，代码不画界面图形。
 */
import type { UIBaseView } from "../../../games/ui/UIBaseView";

const CARD_ROOT = "ui/texture/skillBattle/cards/";
const UI_ROOT = `${CARD_ROOT}ui/`;

/**
 * 递归查找同名子孙节点。预制体 ElementMapper 只绑区域锚点，共用预制体的编号实例
 * 与内部节点按需通过父子关系取用；这里按定版语义名逐层下钻，命中即缓存。
 */
export function findNodeByName(root: Laya.Node, name: string): Laya.Node | null {
    for (let i = 0; i < root.numChildren; i++) {
        const child = root.getChildAt(i);
        if (child.name === name) return child;
        const nested = child.numChildren ? findNodeByName(child, name) : null;
        if (nested) return nested;
    }
    return null;
}

/**
 * 共用预制体实例内部节点的定位映射。
 * IDE 定版把主钮 / 小钮 / 丹药格换成 SkillMainButtonItem / SkillMiniButtonItem / PotionSlotItem
 * 实例，内部节点用的是共用预制默认名（main_face / mini_face / potion_slot …），且 6 个小钮、
 * 5 个丹药格内部重名。这里把渲染器沿用的定版语义名映射到「实例容器名 + 容器内默认名」，
 * el() 先按唯一的实例名定位容器，再在容器内找内部节点，保证取到第 i 个实例的那一份。
 * 行动条实例保留了带编号的 override（img_orderSlotN 等），不走这张表。
 */
export const INSTANCE_NODE: Record<string, { host: string; inner: string }> = (() => {
    const map: Record<string, { host: string; inner: string }> = {
        img_btnMain: { host: "mainButtonArea", inner: "main_face" },
        img_glyphMain: { host: "mainButtonArea", inner: "main_glyph" },
        img_costMain: { host: "mainButtonArea", inner: "main_cost_badge" },
        txt_costMain: { host: "mainButtonArea", inner: "main_cost_text" },
        txt_mainName: { host: "mainButtonArea", inner: "main_name" },
        txt_mainTag: { host: "mainButtonArea", inner: "main_tag" },
        img_mainTagFace: { host: "mainButtonArea", inner: "main_tag_face" },
    };
    const mini: Record<string, string> = {
        img_btnMini: "mini_face", img_glyphMini: "mini_glyph", img_costMini: "mini_cost_badge",
        txt_costMini: "mini_cost_text", txt_miniName: "mini_name",
        img_tagMini: "mini_tag_face", txt_tagMini: "mini_tag_text",
    };
    for (let i = 0; i < 6; i++) {
        for (const [prefix, inner] of Object.entries(mini)) {
            map[`${prefix}${i}`] = { host: `miniButtonArea${i}`, inner };
        }
    }
    for (let i = 0; i < 5; i++) {
        map[`img_potionSlot${i}`] = { host: `PotionSlotItem${i}`, inner: "potion_slot" };
        map[`img_potion${i}`] = { host: `PotionSlotItem${i}`, inner: "potion_icon" };
    }
    return map;
})();

/** 定版操作层配色，仅用于运行时文字与飘字着色。 */
const C = {
    text: "#d0c4b4", muted: UITheme.muted500, copper: UITheme.copper300, ember: "#ecc08a",
    bone: "#efe3cf", ink: UITheme.ink900, damage: "#f4ecdf",
} as const;

const PORTRAITS = {
    player: `${CARD_ROOT}card-player.png`,
    spear: `${CARD_ROOT}card-enemy-spear.png`,
    guard: `${CARD_ROOT}card-enemy-guard.png`,
    mage: `${CARD_ROOT}card-enemy-mage.png`,
    wolf: `${CARD_ROOT}card-enemy-wolf.png`,
    rat: `${CARD_ROOT}card-enemy-rat.png`,
    boar: `${CARD_ROOT}card-enemy-boar.png`,
} as const;

const AVATARS = [
    `${CARD_ROOT}avatar-player.png`, `${CARD_ROOT}avatar-enemy-spear.png`,
    `${CARD_ROOT}avatar-enemy-guard.png`, `${CARD_ROOT}avatar-enemy-mage.png`,
] as const;

const GLYPHS = ["basic", "guard", "rend", "sunder", "drain", "intercept",
    "bloodprice", "default"] as const;
const SKINS = ["frame", "card-hero", "card-enemy", "card-enemy-target", "card-dead",
    "fade-hero", "fade-enemy", "btn-main", "btn-main-off", "btn-mini", "btn-mini-off",
    "ring-mp", "bar-bg", "bar-hp", "bar-mp", "bar-enemy", "bar-ghost",
    "bubble-intent", "bubble-pred", "chip", "chip-plain", "badge-cost", "badge-armor",
    "slot-potion", "tag-mini", "ring-avatar", "flash", "flash-magic", "hit", "slash",
    "veil", "lock"] as const;

/** 按敌人名称中的身份字选立绘，避免依赖配置表 id 或额外映射表。 */
export function portraitFor(name: string, player = false): string {
    if (player) return PORTRAITS.player;
    if (name.includes("狼")) return PORTRAITS.wolf;
    if (name.includes("鼠")) return PORTRAITS.rat;
    if (name.includes("猪")) return PORTRAITS.boar;
    if (name.includes("术") || name.includes("火")) return PORTRAITS.mage;
    if (name.includes("守") || name.includes("甲")) return PORTRAITS.guard;
    return PORTRAITS.spear;
}

function avatarFor(name: string, player = false): string {
    return portraitFor(name, player).replace(`${CARD_ROOT}card-`, `${CARD_ROOT}avatar-`);
}

/** 招式名到线性图标切图的映射。 */
function glyphFor(name: string): string {
    if (name.includes("防御") || name.includes("守")) return `${UI_ROOT}glyph-guard.png`;
    if (name.includes("普攻")) return `${UI_ROOT}glyph-basic.png`;
    if (name.includes("裂")) return `${UI_ROOT}glyph-rend.png`;
    if (name.includes("断") || name.includes("甲")) return `${UI_ROOT}glyph-sunder.png`;
    if (name.includes("饮")) return `${UI_ROOT}glyph-drain.png`;
    if (name.includes("截")) return `${UI_ROOT}glyph-intercept.png`;
    if (name.includes("血偿")) return `${UI_ROOT}glyph-bloodprice.png`;
    return `${UI_ROOT}glyph-default.png`;
}

export interface IBattleCardEnemy {
    /** 对应 CombatState.enemies 的下标，也是 BattleAction.target。 */
    index: number;
    name: string;
    hp: number;
    maxHp: number;
    shield: number;
    intentLabel: string;
    intentValue: number;
    intentExtra: string;
    statuses: string[];
    dead: boolean;
    dimmed: boolean;
    /** 存活且当前可操作：所有活着的敌人卡都能点，点哪张就打哪张。 */
    targetable: boolean;
    /** 仅多敌人时给当前瞄准的卡描铜框，单敌人不再无意义高亮。 */
    highlight: boolean;
    predictedDamage: number;
    predictedNote: string;
    /** 凡阶实时战顶栏：下一击、蓄力或普攻暂停。 */
    nextText?: string;
    /** 凡阶实时战顶栏属性与普攻进度（0~1）。 */
    atk?: number;
    armor?: number;
    speed?: number;
    progress?: number;
}

export interface IBattleCardSkill {
    key: string;
    name: string;
    cost: number;
    /** 符匣卡面中心字。正式符图标补齐前，用符箓角色的首字占位。 */
    mark?: string;
    tag: string;
    enabled: boolean;
    /** 不可用原因（灵力不足 / 冷却 / 次数用尽…），供说明浮层与主钮提示。 */
    disabledReason: string;
    description: string;
    kindText: string;
    expectedDamage: number;
    cdText: string;
    /** 符箓编号，例如 F001。有编号时符牌插画改用对应切图。 */
    code?: string;
    /** 凡阶实时战符牌：五行、类型签、短效果、状态行、同符冷却比例（0~1）。 */
    element?: string;
    roleText?: string;
    effectText?: string;
    stateText?: string;
    coolRatio?: number;
    coolValue?: string;
}

export interface IBattleCardPotion { slot: number; icon: string; enabled: boolean; }
export interface IBattleCardOption { key: string; label: string; selected: boolean; }

export interface IBattleCardModel {
    round: number;
    /** 测试页可覆盖回合标题；正式战斗不传，仍显示“第 N 回合”。 */
    metaLabel?: string;
    time: string;
    player: {
        name: string; hp: number; maxHp: number; mp: number; maxMp: number;
        armor: number; statuses: string[];
        /** 测试页用“灵性”等实际资源说明覆盖固定灵力文案。 */
        resourceText?: string;
        /** 凡阶实时战顶栏：下一击、蓄力或普攻暂停。 */
        nextText?: string;
        /** 凡阶实时战顶栏：实时属性、护盾与普攻进度（0~1）。 */
        atk?: number;
        speed?: number;
        shield?: number;
        progress?: number;
    };
    enemies: IBattleCardEnemy[];
    skills: IBattleCardSkill[];
    selectedKey: string;
    mainTag: string;
    /** 当前主钮招式是否真的可出招；不可用仍可点，但要给出明确原因。 */
    mainEnabled: boolean;
    mainReason: string;
    expectedDamage: number;
    expectedNote: string;
    potions: IBattleCardPotion[];
    /** 丹药囊右上提示，随本回合是否已用药切换。 */
    potionHint: string;
    options: IBattleCardOption[];
    notice: string;
    locked: boolean;
    lockText: string;
    enemyTurn: boolean;
    /** 玩家公共冷却剩余比例，1 表示刚进入冷却。 */
    publicCdRatio?: number;
    /** 底部共用冷却文案。 */
    publicCdText?: string;
    /** 底部共用冷却剩余秒数文案（就绪时显示「就绪」）。 */
    publicCdValue?: string;
}

export interface IBattleCardCallbacks {
    /** 点击小圆钮：把该招式切为主钮。 */
    onSkill(key: string): void;
    /** 点击主钮：对当前目标出招。 */
    onCast(): void;
    /** 点击敌人卡：选中目标并出招。 */
    onTarget(index: number): void;
    /** 点击丹药格：直接使用，不占用行动、不需要确认。 */
    onPotion(slot: number): void;
    onReport(): void;
    onBuild(): void;
}

/** 卡片固定几何，取自 1280×720 定版图，与预制体节点坐标一致。 */
const HERO = { x: 112, y: 150, w: 236, h: 340 };
const ENEMY_SLOTS = [
    { x: 648, y: 132, w: 180, h: 252, scale: 1 },
    { x: 850, y: 168, w: 180, h: 252, scale: 1 },
    { x: 1052, y: 128, w: 180, h: 252, scale: 1 },
];
/**
 * 正式遭遇仍只投一个敌人：把唯一卡放大 1.4 倍并置于右侧居中，与我方大卡等高对峙，
 * 收掉单敌人时右侧的大片空白。缩放只作用于预制体里的整卡容器，静态图形、切图与
 * 子节点坐标一律不改；w/h 是放大后的视觉包围盒，供斩线、飘字等动态层定位。
 */
const SOLO_SLOT = { x: 796, y: 138, w: 252, h: 353, scale: 1.4 };
/**
 * 从整屏 frame.png 拆出的静态底板节点：薄雾仍在 battleTopArea，其余按归属分别挂到
 * 说明浮层 / 丹药囊 / 技能栏 / 卡片导航。行动条暗槽已随共用头像项下沉到项内，
 * 由 bindOrderRail 恢复。每次 render 恢复这些节点可见，避免被控制器的全量显隐扫描清掉；
 * 只控制显隐，不参与数据绑定与坐标重算。
 */
const DECOR_BASES = [
    "img_tipPanel", "img_pouchPanel", "img_arcLine",
    "img_mpPlate", "img_groupPlate", "img_mainTagFace",
] as const;
/** 行动头像项尺寸，与预制体 orderArea 内头像项尺寸一致。 */
const ORDER_ITEM_SIZE = 70;
/**
 * 行动条九宫竖条的高度换算：IDE 定版 4 格总高 329、项间距 83，
 * 单枚占 83，剩余 329-4*83=-3 为上下留边补偿；按实际单位数换算，避免固定高度空槽。
 */
const ORDER_RAIL_STEP = 83;
const ORDER_RAIL_EXTRA = 329 - 4 * ORDER_RAIL_STEP;
const MINI_POSITIONS = [
    { x: 601, y: 618 }, { x: 682, y: 630 }, { x: 763, y: 634 },
    { x: 844, y: 624 }, { x: 925, y: 606 }, { x: 1006, y: 580 },
];
const SKILL_KEYS = ["skill1", "skill2", "skill3", "skill4", "upgrade0", "qFall", "qEnd"];

export class SkillBattleCombatRenderer {
    private static loading: Promise<void> | null = null;

    /** 预加载立绘、头像与切图，避免切 skin 时出现空白帧。 */
    static preload(): Promise<void> {
        if (!this.loading) {
            const paths: string[] = [
                ...Object.values(PORTRAITS), ...AVATARS,
                ...SKINS.map(name => `${UI_ROOT}${name}.png`),
                ...GLYPHS.map(name => `${UI_ROOT}glyph-${name}.png`),
                ...Array.from({ length: 9 }, (_, i) => `${UI_ROOT}ring-mp-${i}.png`),
            ];
            for (let id = 301; id <= 309; id++) {
                paths.push(`ui/atlas/module/inventory/item-${id}.png`);
            }
            this.loading = Promise.all(paths.map(async path => {
                try { await Laya.loader.load(path); } catch { /* 可选资源缺失时保持节点占位 */ }
            })).then(() => undefined);
        }
        return this.loading;
    }

    private readonly view: UIBaseView;
    private readonly callbacks: IBattleCardCallbacks;
    private readonly area: Laya.GWidget | null;
    private readonly cache = new Map<string, Laya.Sprite>();
    private readonly nodes: Laya.Sprite[] = [];
    private model: IBattleCardModel | null = null;
    /** 上次血量比例，用于绘制血条残影。 */
    private readonly hpMemory = new Map<string, number>();
    /** 按下中的节点名：refresh 重绘时保持按下态，避免刚按下就被重置回常态。 */
    private readonly pressed = new Set<string>();
    /** 小钮 hotkey → 对应静态圆钮节点，切主钮后映射会跟着变。 */
    private readonly miniNodeByKey = new Map<string, string>();

    constructor(view: UIBaseView, _root: Laya.GWidget, callbacks: IBattleCardCallbacks) {
        this.view = view;
        this.callbacks = callbacks;
        // 容器本身不纳入 hideAll，否则整层会被隐藏。
        this.area = view.getElement<Laya.GWidget>("battleCardArea", false);
        for (let i = 0; i < 3; i++) {
            const hit = this.el<Laya.GWidget>(`img_enemyHit${i}`);
            hit?.on(Laya.Event.CLICK, this, () => {
                const target = this.model?.enemies[i];
                // 锁暗期不接受出招；其余存活敌人卡一律可点，点哪张即以当前主钮招式打哪张。
                if (target && !target.dead && target.targetable && !this.model?.locked) {
                    this.callbacks.onTarget(target.index);
                }
            });
        }
        this.el<Laya.GWidget>("btn_cardReport")?.on(Laya.Event.CLICK, this, this.callbacks.onReport);
        this.el<Laya.GWidget>("btn_cardBuild")?.on(Laya.Event.CLICK, this, this.callbacks.onBuild);
        // 主钮：定版节点直接出招，锁暗期仍可点（控制器负责给出原因提示）。
        const main = this.el<Laya.GWidget>("img_btnMain");
        main?.on(Laya.Event.CLICK, this, () => this.callbacks.onCast());
        // 按下反馈只改静态图 alpha，不画任何图形；refresh 期间靠 pressed 集合保持。
        this.bindPress(main, "confirm");
        // 小钮与丹药格是动态槽位：点击时按当前渲染数据反查 key，绑定一次即可。
        for (let i = 0; i < MINI_POSITIONS.length; i++) {
            const node = this.el<Laya.GWidget>(`img_btnMini${i}`);
            node?.on(Laya.Event.CLICK, this, () => {
                const name = `img_btnMini${i}`;
                const key = [...this.miniNodeByKey.entries()].find(([, value]) => value === name)?.[0]
                    || SKILL_KEYS[i];
                if (this.model && !this.model.locked) this.callbacks.onSkill(key);
            });
            this.bindPress(node, `mini${i}`);
        }
        for (let i = 0; i < 5; i++) {
            const node = this.el<Laya.GWidget>(`img_potionSlot${i}`);
            node?.on(Laya.Event.CLICK, this, () => {
                if (this.model && !this.model.locked) this.callbacks.onPotion(i);
            });
            this.bindPress(node, `pouch${i}`);
        }
    }

    /** 把按下反馈绑到定版节点；press 键仍然走控制器的语义 key。 */
    private bindPress(node: Laya.GWidget | null, key: string): void {
        if (!node) return;
        node.on(Laya.Event.MOUSE_DOWN, this, () => this.onPress(key));
        node.on(Laya.Event.MOUSE_UP, this, () => this.onRelease(key));
        node.on(Laya.Event.MOUSE_OUT, this, () => this.onRelease(key));
    }

    get visible(): boolean { return this.area?.visible ?? false; }
    set visible(value: boolean) { if (this.area) this.area.visible = value; }

    /** 顶部计时单独刷新，避免每 250ms 重绘整屏。 */
    setTime(text: string): void {
        this.text("txt_timeCard", text);
        if (this.model) this.model.time = text;
    }

    /** 缓存节点；每个名字只查找一次，全部纳入显隐控制。 */
    private el<T extends Laya.Sprite = Laya.Sprite>(name: string): T | null {
        let node = this.cache.get(name);
        if (!node) {
            node = this.view.getElement<Laya.Sprite>(name, false);
            if (node) { this.cache.set(name, node); this.nodes.push(node); }
        }
        return (node as T) || null;
    }

    private show(name: string, visible: boolean, alpha = 1): void {
        const node = this.el(name);
        if (!node) return;
        node.visible = visible;
        // 按下中的节点在重绘后仍保持轻微压暗，直到 MOUSE_UP / MOUSE_OUT 才复原。
        node.alpha = visible && this.pressed.has(name) ? 0.72 : alpha;
    }

    /** 绑定键 → 参与按下反馈的定版节点；小钮槽位键直接对应静态图。 */
    private pressNodeName(key: string): string | null {
        if (key === "confirm") return "img_btnMain";
        if (/^pouch[0-4]$/.test(key)) return `img_potion${key.slice(5)}`;
        if (/^mini[0-5]$/.test(key)) return `img_btnMini${key.slice(4)}`;
        return null;
    }
    private onPress(key: string): void {
        const name = this.pressNodeName(key);
        if (!name || !this.el(name)?.visible) return;
        this.pressed.add(name);
        const node = this.el(name);
        if (node) node.alpha = 0.72;
    }
    private onRelease(key: string): void {
        const name = this.pressNodeName(key);
        if (!name || !this.pressed.delete(name)) return;
        const node = this.el(name);
        if (!node) return;
        Laya.Tween.clearAll(node);
        Laya.Tween.to(node, { alpha: 1 }, 110);
    }
    private text(name: string, value: string): void {
        const node = this.el<Laya.GTextField>(name);
        if (node) node.text = value;
    }
    private src(name: string, path: string): void {
        const node = this.el<Laya.GImage>(name);
        if (node) (node as Laya.GImage).src = path;
    }
    private color(name: string, value: string): void {
        const node = this.el<Laya.GTextField>(name);
        if (node) node.color = value;
    }
    private width(name: string, value: number): void {
        const node = this.el(name);
        if (node) node.width = Math.max(1, value);
    }

    /** 全量刷新预制体节点；静态图形仍在预制体，这里只做数据绑定。 */
    render(model: IBattleCardModel): void {
        this.model = model;
        for (const node of this.nodes) { node.visible = false; node.alpha = 1; }
        if (this.area) this.area.visible = true;
        this.show("img_battleFrame", true);
        // 从 frame.png 拆出的静态底板：控制器 refresh 会按 ElementMapper 扫描隐藏节点，
        // 这些装饰虽在同区域的 Area 容器内，仍可能被收进扫描，随每次 render 显式恢复。
        for (const base of DECOR_BASES) this.show(base, true);
        this.show("txt_groupTag", true);
        this.show("heroCardArea", true);
        // 控制器的 refresh 会按 ElementMapper 扫描隐藏所有节点，共用预制体的实例容器
        // 虽以 Area 结尾仍被收进该扫描；这里随每次 render 显式恢复，否则只剩单实例的主钮可见。
        for (let i = 0; i < 4; i++) this.show(`orderAvatarArea${i}`, true);
        for (let i = 0; i < 5; i++) this.show(`PotionSlotItem${i}`, true);
        // 定版把主钮实例又套进 box_mainButton（含灵力环 img_ringMp），这个父容器同样会被
        // 控制器的全量显隐扫描清掉；只恢复子实例 mainButtonArea 不够，父不可见整棵都不显示。
        this.show("box_mainButton", true);
        this.show("mainButtonArea", true);
        for (let i = 0; i < 6; i++) this.show(`miniButtonArea${i}`, true);

        this.bindMeta(model);
        this.bindOrderRail(model);
        this.bindHero(model);
        this.bindEnemies(model);
        this.bindTip(model);
        this.bindPouch(model);
        this.bindMain(model);
        this.bindHotspots(model);
        this.show("txt_notice", !!model.notice);
        if (model.notice) this.text("txt_notice", model.notice);
        this.show("img_lock", model.locked);
        this.show("txt_lock", model.locked);
        if (model.locked) this.text("txt_lock", model.lockText);
    }

    private bindMeta(model: IBattleCardModel): void {
        this.show("txt_roundCard", true);
        this.text("txt_roundCard", model.metaLabel ?? `第 ${model.round} 回合`);
        this.show("txt_timeCard", true);
        this.text("txt_timeCard", model.time);
    }

    /**
     * 左上行动顺序条：4 枚共用头像项竖排。每枚含暗槽、头像、铜环（都在项内），
     * 这里只切 skin、按当前行动方缩放头像并亮起该项铜环；坐标均为项内相对坐标。
     * 正式遭遇单敌人只显示前两枚，空项连实例容器一起隐藏，避免压住「记录/构筑」。
     */
    private bindOrderRail(model: IBattleCardModel): void {
        const units = [{ name: "散修", player: true }, ...model.enemies.map(e => ({ name: e.name, player: false }))];
        const activeIndex = model.enemyTurn ? 1 : 0;
        // 胶囊竖条底板：老大在 IDE 用九宫图（panel-order-2.png 的 meta 带 sizeGrid），
        // 一张图适配任意高度，不再按格数切 src（切到没九宫的图会把圆角拉扁）。
        // 高度随实际单位数缩放，单敌人只包两枚，避免固定 4 格空出两格压住「记录/构筑」。
        // 基准 4 格=329、项间距 83，均来自 IDE 定版；x/y/width 保持预制体里的值。
        const railCount = Math.max(1, Math.min(units.length, 4));
        const rail = this.el<Laya.GImage>("img_orderRail");
        if (rail) {
            rail.src = `${CARD_ROOT}ui/panel-order-2.png`;
            rail.height = railCount * ORDER_RAIL_STEP + ORDER_RAIL_EXTRA;
            rail.visible = true;
        }
        for (let i = 0; i < 4; i++) {
            const unit = units[i];
            if (!unit) {
                this.show(`orderAvatarArea${i}`, false);
                continue;
            }
            this.show(`orderAvatarArea${i}`, true);
            // 暗槽也是项内节点，render 开头全量隐藏后需显式恢复。
            this.show(`img_orderSlot${i}`, true);
            const active = i === activeIndex;
            const size = active ? 62 : 50;
            // 头像在项内 70×70 居中：中心 35 → pos = 35 - size/2。
            const node = this.el<Laya.GWidget>(`img_orderAvatar${i}`);
            if (node) {
                node.pos(ORDER_ITEM_SIZE / 2 - size / 2, ORDER_ITEM_SIZE / 2 - size / 2);
                node.width = size; node.height = size;
                node.visible = true;
                node.alpha = active ? 1 : 0.72;
                (node as Laya.GImage).src = avatarFor(unit.name, unit.player);
            }
            // 铜环只在当前行动方那一枚亮起，其余项内铜环隐藏。
            this.show(`img_orderRing${i}`, active);
        }
    }

    private bindHero(model: IBattleCardModel): void {
        const p = model.player;
        this.show("img_heroCard", true);
        this.show("img_heroArt", true);
        this.src("img_heroArt", PORTRAITS.player);
        this.show("img_heroFade", true);
        const card = this.el<Laya.GWidget>("heroCardArea");
        if (card) { card.pos(HERO.x, HERO.y); card.rotation = 0; card.alpha = 1; card.visible = true; }
        this.show("txt_heroName", true); this.text("txt_heroName", p.name);
        this.show("txt_heroHp", true); this.text("txt_heroHp", `${p.hp} / ${p.maxHp}`);
        this.show("img_heroHpBg", true); this.show("img_heroHpFill", true);
        this.show("img_heroMpBg", true); this.show("img_heroMpFill", true);
        this.width("img_heroHpFill", 204 * (p.maxHp ? p.hp / p.maxHp : 0));
        this.width("img_heroMpFill", 204 * (p.maxMp ? p.mp / p.maxMp : 0));
        this.show("img_armorBadge", true); this.show("txt_armorValue", true);
        this.text("txt_armorValue", String(p.armor));
        const status = p.statuses[0] || "";
        this.show("img_heroChip", !!status); this.show("txt_heroChip", !!status);
        if (status) this.text("txt_heroChip", status);
        // 灵力环按当前/上限切九档弧长，不靠运行时画弧。
        const ratio = p.maxMp ? Math.max(0, Math.min(1, p.mp / p.maxMp)) : 0;
        const step = Math.max(0, Math.min(8, Math.round(ratio * 8)));
        this.show("img_ringMp", true); this.show("img_ringMpArc", true);
        this.src("img_ringMpArc", `${UI_ROOT}ring-mp-${step}.png`);
        this.show("txt_mpValue", true);
        this.text("txt_mpValue", p.resourceText ?? `灵力 ${p.mp}/${p.maxMp}`);
    }

    /** 遍历 enemies 渲染卡片；单敌人放大居中，双敌人左右，三敌人按定版错落。 */
    private slotsFor(count: number): typeof ENEMY_SLOTS {
        if (count <= 1) return [SOLO_SLOT];
        if (count === 2) return [ENEMY_SLOTS[0], ENEMY_SLOTS[2]];
        return ENEMY_SLOTS.slice(0, 3);
    }

    private bindEnemies(model: IBattleCardModel): void {
        const slots = this.slotsFor(model.enemies.length);
        for (let i = 0; i < 3; i++) {
            const enemy = model.enemies[i], slot = slots[i];
            const area = this.el<Laya.GWidget>(`enemyCardArea${i}`);
            if (!area) continue;
            area.visible = !!enemy && !!slot;
            if (!enemy || !slot) continue;
            area.pos(slot.x, slot.y);
            // 单敌人整体放大：卡底、立绘、文字、血条、命中层按同一比例同步变大。
            area.scale(slot.scale, slot.scale);
            area.rotation = 0;
            // 非目标只轻微降亮，不能像禁用；多敌人时点哪张都能直接打。
            area.alpha = enemy.dead ? 0.42 : enemy.dimmed ? 0.82 : 1;
            const skin = enemy.dead ? "card-dead.png" : enemy.highlight ? "card-enemy-target.png" : "card-enemy.png";
            this.show(`img_enemyCard${i}`, true);
            this.src(`img_enemyCard${i}`, `${UI_ROOT}${skin}`);
            this.show(`img_enemyArt${i}`, true);
            this.src(`img_enemyArt${i}`, portraitFor(enemy.name));
            this.show(`img_enemyFade${i}`, true);
            this.show(`txt_enemyDead${i}`, enemy.dead);
            if (enemy.dead) {
                this.show(`img_enemyHit${i}`, false);
                continue;
            }
            const intent = !!enemy.intentLabel;
            this.show(`img_enemyIntent${i}`, intent);
            this.show(`txt_enemyIntentValue${i}`, intent);
            this.show(`txt_enemyIntentLabel${i}`, intent);
            this.show(`txt_enemyIntentExtra${i}`, intent && !!enemy.intentExtra);
            if (intent) {
                this.text(`txt_enemyIntentValue${i}`, String(enemy.intentValue || ""));
                this.text(`txt_enemyIntentLabel${i}`, enemy.intentLabel);
                this.text(`txt_enemyIntentExtra${i}`, enemy.intentExtra);
            }
            const predicted = enemy.predictedDamage > 0;
            this.show(`img_enemyPred${i}`, predicted);
            this.show(`txt_enemyPred${i}`, predicted);
            if (predicted) this.text(`txt_enemyPred${i}`, `预计伤害  −${enemy.predictedDamage}`);
            this.show(`txt_enemyName${i}`, true); this.text(`txt_enemyName${i}`, enemy.name);
            this.show(`txt_enemyHp${i}`, true); this.text(`txt_enemyHp${i}`, `${enemy.hp} / ${enemy.maxHp}`);
            this.show(`img_enemyHpBg${i}`, true); this.show(`img_enemyHpFill${i}`, true);
            this.width(`img_enemyHpFill${i}`, 158 * (enemy.maxHp ? enemy.hp / enemy.maxHp : 0));
            this.recordHp(`enemy${i}`, enemy.maxHp ? enemy.hp / enemy.maxHp : 0,
                slot.x + 11 * slot.scale, slot.y + 233 * slot.scale, slot.scale);
            const status = enemy.statuses[0] || "";
            this.show(`img_enemyChip${i}`, !!status); this.show(`txt_enemyChip${i}`, !!status);
            if (status) this.text(`txt_enemyChip${i}`, status);
            this.show(`img_enemyHit${i}`, enemy.targetable);
        }
    }

    private bindTip(model: IBattleCardModel): void {
        const selected = model.skills.find(s => s.key === model.selectedKey);
        this.show("img_tipGlyph", !!selected);
        this.show("txt_tipName", !!selected);
        this.show("txt_tipCost", !!selected);
        this.show("txt_tipDesc", true);
        this.show("txt_tipDamage", true);
        this.show("txt_tipCd", true);
        this.show("txt_tipNote", !!model.expectedNote);
        if (!selected) {
            this.text("txt_tipName", "选择招式");
            this.text("txt_tipDesc", "点选招式查看说明与预计伤害");
            this.color("txt_tipDamage", C.text);
            return;
        }
        this.src("img_tipGlyph", glyphFor(selected.name));
        this.text("txt_tipName", selected.name);
        this.text("txt_tipCost", selected.kindText);
        this.text("txt_tipDesc", selected.description || "点选招式查看说明与预计伤害");
        // 主钮招式不可用时，把「预计伤害 —」换成具体原因，玩家点了才知道为什么。
        this.text("txt_tipDamage", model.mainReason || `预计伤害  ${model.expectedDamage > 0 ? model.expectedDamage : "—"}`);
        this.color("txt_tipDamage", model.mainReason ? "#d0907f" : C.text);
        this.text("txt_tipCd", `冷却  ${selected.cdText || "无"}`);
        if (model.expectedNote) this.text("txt_tipNote", model.expectedNote);
    }

    private bindPouch(model: IBattleCardModel): void {
        this.show("txt_pouchLabel", true); this.show("txt_pouchHint", true);
        this.text("txt_pouchHint", model.potionHint);
        for (let i = 0; i < 5; i++) {
            const potion = model.potions[i];
            const hasIcon = !!potion?.icon;
            this.show(`img_potionSlot${i}`, true);
            this.show(`img_potion${i}`, hasIcon, potion?.enabled ? 1 : 0.38);
            if (hasIcon) this.src(`img_potion${i}`, potion.icon);
        }
    }

    private bindMain(model: IBattleCardModel): void {
        const selected = model.skills.find(s => s.key === model.selectedKey);
        this.show("img_btnMain", true);
        // 敌方回合锁暗、或当前招式不可用时都用暗态主钮，但仍可点以给出原因提示。
        this.src("img_btnMain", `${UI_ROOT}${model.locked || !model.mainEnabled ? "btn-main-off.png" : "btn-main.png"}`);
        this.show("img_glyphMain", !!selected);
        if (selected) this.src("img_glyphMain", glyphFor(selected.name));
        const cost = selected?.cost || 0;
        this.show("img_costMain", cost > 0); this.show("txt_costMain", cost > 0);
        if (cost > 0) this.text("txt_costMain", String(cost));
        this.show("txt_mainName", true);
        this.text("txt_mainName", selected?.name || "选择招式");
        this.show("txt_mainTag", !!model.mainTag);
        if (model.mainTag) this.text("txt_mainTag", model.mainTag);
    }

    /** 新界面没有旧按钮热区：可用性直接写到定版节点的 visible / mouseEnabled / alpha。 */
    private bindHotspots(model: IBattleCardModel): void {
        this.miniNodeByKey.clear();
        const others = model.skills.filter(s => s.key !== model.selectedKey).slice(0, MINI_POSITIONS.length);
        const main = this.el<Laya.GWidget>("img_btnMain");
        if (main) {
            main.visible = true;
            main.mouseEnabled = !model.locked;
            main.alpha = 1;
        }
        others.forEach((skill, i) => {
            this.miniNodeByKey.set(skill.key, `img_btnMini${i}`);
            const node = this.el<Laya.GImage>(`img_btnMini${i}`);
            if (node) {
                node.visible = true;
                node.mouseEnabled = skill.enabled && !model.locked;
                node.alpha = 1;
                node.src = `${UI_ROOT}${skill.enabled && !model.locked ? "btn-mini.png" : "btn-mini-off.png"}`;
            }
            this.show(`img_glyphMini${i}`, true);
            this.src(`img_glyphMini${i}`, glyphFor(skill.name));
            const cost = skill.cost > 0;
            this.show(`img_costMini${i}`, cost); this.show(`txt_costMini${i}`, cost);
            if (cost) this.text(`txt_costMini${i}`, String(skill.cost));
            this.show(`txt_miniName${i}`, true); this.text(`txt_miniName${i}`, skill.name);
            this.show(`img_tagMini${i}`, !!skill.tag); this.show(`txt_tagMini${i}`, !!skill.tag);
            if (skill.tag) this.text(`txt_tagMini${i}`, skill.tag);
        });
        // 未使用的小钮整体隐藏，当前招式让位给主钮。
        for (let i = others.length; i < MINI_POSITIONS.length; i++) {
            for (const suffix of [`img_btnMini${i}`, `img_glyphMini${i}`, `img_costMini${i}`,
                `txt_costMini${i}`, `txt_miniName${i}`, `img_tagMini${i}`, `txt_tagMini${i}`]) {
                this.show(suffix, false);
            }
        }
        for (let i = 0; i < 5; i++) {
            const potion = model.potions[i];
            const node = this.el<Laya.GWidget>(`img_potionSlot${i}`);
            if (node) {
                node.visible = !!potion?.icon;
                node.mouseEnabled = !!potion?.icon && potion.enabled && !model.locked;
                node.alpha = 1;
            }
            this.show(`img_potion${i}`, !!potion?.icon);
        }
        this.show("btn_cardReport", true); this.show("btn_cardBuild", true);
        this.show("txt_cardReport", true); this.show("txt_cardBuild", true);

        model.options.slice(0, 4).forEach((option, i) => {
            this.show(`img_option${i}`, true); this.show(`txt_option${i}`, true);
            this.text(`txt_option${i}`, option.label);
            this.color(`txt_option${i}`, option.selected ? "#ecc08a" : C.muted);
            const node = this.el<Laya.GWidget>(`img_option${i}`);
            if (node) { node.mouseEnabled = !model.locked; node.alpha = 1; }
            node?.offAll(Laya.Event.CLICK);
            node?.on(Laya.Event.CLICK, this, () => {
                if (!this.model?.locked) this.callbacks.onSkill(option.key);
            });
        });
        for (let i = model.options.length; i < 4; i++) {
            this.show(`img_option${i}`, false); this.show(`txt_option${i}`, false);
        }
    }

    /** 记录血量比例，下降时留一条半透骨白残影。 */
    private recordHp(key: string, ratio: number, x: number, y: number, scale = 1): void {
        const previous = this.hpMemory.get(key);
        if (previous !== undefined && previous > ratio + 0.001) {
            const ghost = this.el<Laya.GImage>("img_ghost");
            if (ghost) {
                Laya.Tween.clearAll(ghost);
                ghost.pos(x, y);
                ghost.width = Math.max(2, 158 * previous * scale);
                ghost.height = 5 * scale;
                ghost.visible = true; ghost.alpha = 1;
                Laya.Tween.to(ghost, { alpha: 0 }, 300, null,
                    Laya.Handler.create(this, () => { ghost.visible = false; }));
            }
        }
        this.hpMemory.set(key, ratio);
    }

    // ---------------------------------------------------------------- 状态表现

    /** 我方出招：整卡前冲 14px、倾角 2°，并连一道余烬斩线到目标。 */
    playCast(targetSlot: number): void {
        const hero = this.el<Laya.GWidget>("heroCardArea");
        if (hero) {
            Laya.Tween.clearAll(hero);
            hero.rotation = 0;
            Laya.Tween.to(hero, { x: HERO.x + 14, rotation: 2 }, 120, null,
                Laya.Handler.create(this, () => Laya.Tween.to(hero, { x: HERO.x, rotation: 0 }, 220)));
        }
        const slots = this.slotsFor(this.model?.enemies.length ?? 1);
        const slot = slots[targetSlot] || slots[0];
        const slash = this.el<Laya.GImage>("img_slash");
        if (slash) {
            Laya.Tween.clearAll(slash);
            // 起点固定在我方卡右缘；曲线落在目标卡中心高度，宽度收束到卡中心。
            slash.pos(348, Math.max(0, slot.y + slot.h / 2 - 150));
            slash.width = Math.max(200, slot.x + slot.w / 2 - 348);
            slash.visible = true; slash.alpha = 1;
            Laya.Tween.to(slash, { alpha: 0 }, 260, null,
                Laya.Handler.create(this, () => { slash.visible = false; }));
        }
    }

    /** 命中：受击卡后仰、骨白/余烬橙薄闪、伤害飘字、血条残影。 */
    playImpact(target: "player" | "enemy", enemyIndex: number, damage: number,
        absorbed: number, magic: boolean): void {
        const color = magic ? C.ember : C.bone;
        if (target === "player") {
            const hero = this.el<Laya.GWidget>("heroCardArea");
            if (hero) {
                Laya.Tween.clearAll(hero);
                hero.rotation = 0;
                Laya.Tween.to(hero, { x: HERO.x - 13, rotation: -2 }, 110, null,
                    Laya.Handler.create(this, () => Laya.Tween.to(hero, { x: HERO.x, rotation: 0 }, 220)));
            }
            this.flash(HERO.x, HERO.y, magic);
            this.floating(HERO.x + HERO.w / 2, HERO.y + 90, damage, absorbed, color);
            this.armorGlow();
        } else {
            const slots = this.slotsFor(this.model?.enemies.length ?? 1);
            const slot = slots[enemyIndex] || slots[0];
            const card = this.el<Laya.GWidget>(`enemyCardArea${enemyIndex}`);
            if (card) {
                Laya.Tween.clearAll(card);
                Laya.Tween.to(card, { x: slot.x + 12 * slot.scale, rotation: 2 }, 110, null,
                    Laya.Handler.create(this, () => Laya.Tween.to(card, { x: slot.x, rotation: 0 }, 220)));
            }
            // 薄闪与飘字是容器外的独立节点，需按放大比例跟随，不能只覆盖左上小片。
            this.flash(slot.x, slot.y, magic, slot.scale);
            this.floating(slot.x + slot.w / 2, slot.y + 80 * slot.scale, damage, absorbed, color);
        }
    }

    private flash(x: number, y: number, magic: boolean, scale = 1): void {
        const cover = this.el<Laya.GImage>("img_flash");
        if (!cover) return;
        Laya.Tween.clearAll(cover);
        cover.src = `${UI_ROOT}${magic ? "flash-magic.png" : "flash.png"}`;
        cover.pos(x, y);
        cover.scale(scale, scale);
        cover.visible = true; cover.alpha = 1;
        Laya.Tween.to(cover, { alpha: 0 }, 120, null,
            Laya.Handler.create(this, () => { cover.visible = false; }));
    }

    private floating(cx: number, y: number, damage: number, absorbed: number, color: string): void {
        const label = this.el<Laya.GTextField>("txt_damage");
        if (!label) return;
        Laya.Tween.clearAll(label);
        label.text = `-${damage}${absorbed ? `   盾 -${absorbed}` : ""}`;
        label.color = color;
        label.pos(cx - 120, y);
        label.visible = true; label.alpha = 1;
        Laya.Tween.to(label, { y: y - 40, alpha: 0 }, 280, null,
            Laya.Handler.create(this, () => { label.visible = false; }));
    }

    private armorGlow(): void {
        const badge = this.el<Laya.GImage>("img_armorBadge");
        if (!badge) return;
        Laya.Tween.clearAll(badge);
        badge.visible = true; badge.alpha = 1;
        Laya.Tween.to(badge, { alpha: 0.45 }, 160, null,
            Laya.Handler.create(this, () => Laya.Tween.to(badge, { alpha: 1 }, 180)));
    }

    /** 回合切换只做一次极轻暗角呼吸，定版不显示大字回合提示。 */
    playRoundBreath(): void {
        const veil = this.el<Laya.GImage>("img_roundVeil");
        if (!veil) return;
        Laya.Tween.clearAll(veil);
        veil.visible = true; veil.alpha = 0;
        Laya.Tween.to(veil, { alpha: 1 }, 180, null, Laya.Handler.create(this, () => {
            Laya.Tween.to(veil, { alpha: 0 }, 260, null,
                Laya.Handler.create(this, () => { veil.visible = false; }));
        }));
    }

    dispose(): void {
        for (const node of this.nodes) Laya.Tween.clearAll(node);
    }
}
