/**
 * 把「残景对峙 · 主钮式」的固定界面节点写入战斗主预制体。
 * 静态框架、卡片、按钮、文本、图标全部是预制体里的 GImage / GTextField 节点，
 * 运行时代码只做 skin / text / visible / alpha / 宽度更新与状态动画。
 * 重复执行会先移除上一次注入的 battleCardArea，再重新写入，保证 .meta 与引用不残留。
 *
 * 复用预制体统一放 assets/ui/prefab/common/skillBattle/：
 * 卡片、头像、丹药格、技能钮各一张，主视图只摆实例，卡面/钮面改一次全同步。
 * 所有分组容器与实例名一律以 Area 结尾：BattleScreenController.visitRegion
 * 会把这类节点当区域递归、不纳入 refresh 的显隐扫描，避免整组被隐藏；
 * 内部节点名与绝对坐标不变，ElementMapper 的 findChild 递归查找照常绑定。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const prefab = path.join(root, "assets", "ui", "prefab", "module", "skillBattle", "SkillBattleBattleView.lh");
const data = JSON.parse(fs.readFileSync(prefab, "utf8"));
const sharedDir = path.join(root, "assets", "ui", "prefab", "common", "skillBattle");

/** 五张共用预制体的固定 UUID：脚本只首次落 .meta，之后由 IDE 接管引用。 */
const SHARED = {
    card: { uuid: "8f4c2a91-6b7d-4e30-9c15-2d8e7f0a3b64", file: "BattleCardItem.lh", name: "BattleCardItem" },
    avatar: { uuid: "e3f1a2b4-5c6d-4e7f-8a90-1b2c3d4e5f60", file: "OrderAvatarItem.lh", name: "OrderAvatarItem" },
    potion: { uuid: "f4a2b3c5-6d7e-4f80-9a01-2c3d4e5f6071", file: "PotionSlotItem.lh", name: "PotionSlotItem" },
    mini: { uuid: "a5b3c4d6-7e8f-4091-ab12-3d4e5f607182", file: "SkillMiniButtonItem.lh", name: "SkillMiniButtonItem" },
    main: { uuid: "b6c4d5e7-8f90-41a2-bc23-4e5f60718293", file: "SkillMainButtonItem.lh", name: "SkillMainButtonItem" },
};

const UI = "ui/texture/skillBattle/cards/ui/";
const CARDS = "ui/texture/skillBattle/cards/";
const C = { text: "#ece4d5", muted: "#a99d8c", copper: "#c99d6c", ember: "#e59b5d",
    danger: "#e3907a", ink: "#1b1816" };

const bound = [];
const nestedRefs = [];
const uid = () => crypto.randomBytes(16).toString("hex");
function make(node) {
    node._$id = uid();
    bound.push(node._$id);
    return node;
}
function img(name, x, y, w, h, file, extra = {}) {
    return make({ _$type: "GImage", name, x, y, width: w, height: h,
        src: file.startsWith("ui/") ? file : UI + file, autoSize: false,
        mouseEnabled: false, ...extra });
}
function txt(name, x, y, w, h, value, size, color = C.text,
    align = "left", kai = false, extra = {}) {
    return make({ _$type: "GTextField", name, x, y, width: w, height: h, text: value,
        fontSize: size, color, align, valign: "middle", wordWrap: true,
        overflow: "shrink", mouseEnabled: false, ...(kai ? { font: "KaiTi" } : {}), ...extra });
}
function box(name, x, y, w, h, children) {
    return make({ _$type: "GWidget", name, x, y, width: w, height: h,
        mouseThrough: true, _$child: children });
}
function hot(name, x, y, w, h) {
    return make({ _$type: "GWidget", name, x, y, width: w, height: h, mouseEnabled: true });
}

// 共用预制体内部节点：id 固定不变，name 由实例覆盖成渲染器认识的唯一名。
function rawImg(id, x, y, w, h, file, extra = {}) {
    return { _$id: id, _$type: "GImage", name: id, x, y, width: w, height: h,
        src: file.startsWith("ui/") ? file : UI + file, autoSize: false,
        mouseEnabled: false, ...extra };
}
function rawTxt(id, x, y, w, h, value, size, color = C.text,
    align = "left", kai = false, extra = {}) {
    return { _$id: id, _$type: "GTextField", name: id, x, y, width: w, height: h,
        text: value, fontSize: size, color, align, valign: "middle", wordWrap: true,
        overflow: "shrink", mouseEnabled: false, ...(kai ? { font: "KaiTi" } : {}), ...extra };
}

// ---------------------------------------------------------------- 共用预制体节点定义

/** 卡片：我方与敌方各一套节点，实例只显示本方一套。 */
const HERO_NODES = [
    { id: "card_hero_base", final: "img_heroCard", node: rawImg("card_hero_base", 0, 0, 236, 340, "card-hero.png") },
    { id: "card_hero_art", final: "img_heroArt", node: rawImg("card_hero_art", 11, -6, 214, 296, `${CARDS}card-player.png`) },
    { id: "card_hero_fade", final: "img_heroFade", node: rawImg("card_hero_fade", 1, 248, 234, 92, "fade-hero.png") },
    { id: "card_hero_name", final: "txt_heroName", node: rawTxt("card_hero_name", 14, 278, 130, 30, "散修", 22, C.text, "left", true) },
    { id: "card_hero_hp", final: "txt_heroHp", node: rawTxt("card_hero_hp", 140, 282, 82, 24, "240 / 240", 13, C.muted, "right") },
    { id: "card_hero_hp_bg", final: "img_heroHpBg", node: rawImg("card_hero_hp_bg", 14, 310, 208, 7, "bar-bg.png") },
    { id: "card_hero_hp_fill", final: "img_heroHpFill", node: rawImg("card_hero_hp_fill", 15, 311, 204, 5, "bar-hp.png") },
    { id: "card_hero_mp_bg", final: "img_heroMpBg", node: rawImg("card_hero_mp_bg", 14, 321, 208, 5, "bar-bg.png") },
    { id: "card_hero_mp_fill", final: "img_heroMpFill", node: rawImg("card_hero_mp_fill", 15, 322, 204, 5, "bar-mp.png") },
    { id: "card_hero_armor", final: "img_armorBadge", node: rawImg("card_hero_armor", -16, 258, 42, 42, "badge-armor.png") },
    { id: "card_hero_armor_value", final: "txt_armorValue", node: rawTxt("card_hero_armor_value", -16, 268, 42, 24, "6", 15, C.text, "center") },
    { id: "card_hero_chip", final: "img_heroChip", node: rawImg("card_hero_chip", -12, 222, 78, 22, "chip.png") },
    { id: "card_hero_chip_text", final: "txt_heroChip", node: rawTxt("card_hero_chip_text", -8, 222, 70, 22, "流血 ×2", 11, "#f0b3a2") },
];
const ENEMY_NODES = [
    { id: "card_enemy_base", final: i => `img_enemyCard${i}`, node: rawImg("card_enemy_base", 0, 0, 180, 252, "card-enemy.png") },
    { id: "card_enemy_art", final: i => `img_enemyArt${i}`, node: rawImg("card_enemy_art", 6, -6, 168, 210, `${CARDS}card-enemy-spear.png`) },
    { id: "card_enemy_fade", final: i => `img_enemyFade${i}`, node: rawImg("card_enemy_fade", 1, 200, 178, 52, "fade-enemy.png") },
    { id: "card_enemy_intent", final: i => `img_enemyIntent${i}`, node: rawImg("card_enemy_intent", 16, -40, 148, 32, "bubble-intent.png") },
    { id: "card_enemy_intent_value", final: i => `txt_enemyIntentValue${i}`, node: rawTxt("card_enemy_intent_value", 24, -36, 34, 24, "10", 15, C.text, "center") },
    { id: "card_enemy_intent_label", final: i => `txt_enemyIntentLabel${i}`, node: rawTxt("card_enemy_intent_label", 60, -36, 58, 24, "普攻", 12, C.muted) },
    { id: "card_enemy_intent_extra", final: i => `txt_enemyIntentExtra${i}`, node: rawTxt("card_enemy_intent_extra", 116, -36, 44, 24, "", 10, C.ember) },
    { id: "card_enemy_pred", final: i => `img_enemyPred${i}`, node: rawImg("card_enemy_pred", 13, -78, 154, 28, "bubble-pred.png") },
    { id: "card_enemy_pred_text", final: i => `txt_enemyPred${i}`, node: rawTxt("card_enemy_pred_text", 19, -78, 142, 28, "预计伤害  −20", 12, "#fff6ea", "center") },
    { id: "card_enemy_name", final: i => `txt_enemyName${i}`, node: rawTxt("card_enemy_name", 10, 204, 108, 26, "山门游兵", 17, C.text, "left", true) },
    { id: "card_enemy_hp", final: i => `txt_enemyHp${i}`, node: rawTxt("card_enemy_hp", 96, 208, 74, 20, "82 / 110", 11, C.muted, "right") },
    { id: "card_enemy_hp_bg", final: i => `img_enemyHpBg${i}`, node: rawImg("card_enemy_hp_bg", 10, 232, 160, 7, "bar-bg.png") },
    { id: "card_enemy_hp_fill", final: i => `img_enemyHpFill${i}`, node: rawImg("card_enemy_hp_fill", 11, 233, 158, 5, "bar-enemy.png") },
    { id: "card_enemy_chip", final: i => `img_enemyChip${i}`, node: rawImg("card_enemy_chip", -12, 174, 78, 22, "chip.png") },
    { id: "card_enemy_chip_text", final: i => `txt_enemyChip${i}`, node: rawTxt("card_enemy_chip_text", -8, 174, 70, 22, "流血 ×2", 11, "#f0b3a2") },
    { id: "card_enemy_dead", final: i => `txt_enemyDead${i}`, node: rawTxt("card_enemy_dead", 0, 100, 180, 48, "殁", 30, C.muted, "center", true) },
    { id: "card_enemy_hit", final: i => `img_enemyHit${i}`, node: rawImg("card_enemy_hit", 0, 0, 180, 252, "hit.png", { mouseEnabled: true }) },
];

/** 行动顺序头像：单张圆形头像，四实例按数据切 skin。 */
const AVATAR_NODES = [
    { id: "avatar_face", node: rawImg("avatar_face", 0, 0, 62, 62, `${CARDS}avatar-player.png`) },
];

/** 丹药格：槽底 + 药品图标，五实例。 */
const POTION_NODES = [
    { id: "potion_slot", node: rawImg("potion_slot", 0, 0, 38, 38, "slot-potion.png") },
    { id: "potion_icon", node: rawImg("potion_icon", 6, 4, 26, 30, "ui/atlas/module/inventory/item-301.png") },
];

/** 技能小钮：钮底 + 图标 + 消耗角标 + 名字 + 冷却小牌，六实例。 */
const MINI_NODES = [
    { id: "mini_face", node: rawImg("mini_face", 0, 0, 62, 62, "btn-mini.png") },
    { id: "mini_glyph", node: rawImg("mini_glyph", 15, 15, 32, 32, "glyph-default.png") },
    { id: "mini_cost_badge", node: rawImg("mini_cost_badge", 40, -2, 24, 24, "badge-cost.png") },
    { id: "mini_cost_text", node: rawTxt("mini_cost_text", 40, -2, 24, 24, "2", 11, C.ink, "center") },
    { id: "mini_name", node: rawTxt("mini_name", -15, 67, 92, 20, "普攻", 14, C.text, "center", true) },
    { id: "mini_tag_face", node: rawImg("mini_tag_face", 5, 88, 52, 15, "tag-mini.png") },
    { id: "mini_tag_text", node: rawTxt("mini_tag_text", 5, 88, 52, 15, "冷 1", 10, C.copper, "center") },
];

/** 主钮：钮底 + 图标 + 消耗角标 + 名字 + 定位牌，单实例。 */
const MAIN_NODES = [
    { id: "main_face", node: rawImg("main_face", 0, 0, 92, 92, "btn-main.png") },
    { id: "main_glyph", node: rawImg("main_glyph", 30, 30, 32, 32, "glyph-default.png") },
    { id: "main_cost_badge", node: rawImg("main_cost_badge", 52, -10, 24, 24, "badge-cost.png") },
    { id: "main_cost_text", node: rawTxt("main_cost_text", 52, -10, 24, 24, "2", 12, C.ink, "center") },
    { id: "main_name", node: rawTxt("main_name", -44, 118, 180, 26, "断甲刺", 19, C.text, "center", true) },
    { id: "main_tag", node: rawTxt("main_tag", -2, 134, 96, 19, "单攻 · 物理", 11, C.copper, "center") },
];

// ---------------------------------------------------------------- 实例装配

/**
 * 摆一个共用预制体实例。实例容器固定 0,0 全屏，内部节点用绝对坐标覆盖，
 * 这样渲染器已有的绝对坐标定位逻辑不必改动；实例名以 Area 结尾避开控制器的显隐扫描。
 */
function sharedInstance(name, sharedKey, overrides) {
    const node = make({
        _$id: uid(), name, x: 0, y: 0, width: 1280, height: 720,
        _$prefab: SHARED[sharedKey].uuid, _$child: [],
    });
    for (const o of overrides) {
        node._$child.push({ _$override: o.id, name: o.name, x: o.x, y: o.y });
        nestedRefs.push([node._$id, o.id]);
    }
    return node;
}

/** 卡片实例：另带本方节点集与对方节点集的显隐覆盖。 */
function cardInstance(name, x, y, w, h, active, inactive, index = 0) {
    const node = make({
        _$id: uid(), name, x, y, width: w, height: h,
        _$prefab: SHARED.card.uuid, _$child: [],
    });
    for (const item of active) {
        const finalName = typeof item.final === "function" ? item.final(index) : item.final;
        node._$child.push({ _$override: item.id, name: finalName });
        nestedRefs.push([node._$id, item.id]);
    }
    // 另一方的节点默认隐藏，且改名保持中性，避免被 ElementMapper 绑定后与活跃卡重名。
    for (const item of inactive) node._$child.push({ _$override: item.id, visible: false });
    return node;
}

const MINI_LAYOUT = [
    { id: "mini_face", name: i => `img_btnMini${i}`, x: p => p.x - 31, y: p => p.y - 31 },
    { id: "mini_glyph", name: i => `img_glyphMini${i}`, x: p => p.x - 16, y: p => p.y - 16 },
    { id: "mini_cost_badge", name: i => `img_costMini${i}`, x: p => p.x + 9, y: p => p.y - 33 },
    { id: "mini_cost_text", name: i => `txt_costMini${i}`, x: p => p.x + 9, y: p => p.y - 33 },
    { id: "mini_name", name: i => `txt_miniName${i}`, x: p => p.x - 46, y: p => p.y + 36 },
    { id: "mini_tag_face", name: i => `img_tagMini${i}`, x: p => p.x - 26, y: p => p.y + 57 },
    { id: "mini_tag_text", name: i => `txt_tagMini${i}`, x: p => p.x - 26, y: p => p.y + 57 },
];
const MAIN_LAYOUT = [
    { id: "main_face", name: () => "img_btnMain", x: () => 1084, y: () => 526 },
    { id: "main_glyph", name: () => "img_glyphMain", x: () => 1114, y: () => 556 },
    { id: "main_cost_badge", name: () => "img_costMain", x: () => 1136, y: () => 516 },
    { id: "main_cost_text", name: () => "txt_costMain", x: () => 1136, y: () => 516 },
    { id: "main_name", name: () => "txt_mainName", x: () => 1040, y: () => 644 },
    { id: "main_tag", name: () => "txt_mainTag", x: () => 1082, y: () => 660 },
];

/** 一次写出五张共用预制体与各自的 .meta；只首次落 UUID，IDE 之后接管。 */
function writeSharedPrefabs() {
    fs.mkdirSync(sharedDir, { recursive: true });
    const groups = {
        card: [...HERO_NODES.map(item => item.node), ...ENEMY_NODES.map(item => item.node)],
        avatar: AVATAR_NODES.map(item => item.node),
        potion: POTION_NODES.map(item => item.node),
        mini: MINI_NODES.map(item => item.node),
        main: MAIN_NODES.map(item => item.node),
    };
    for (const [key, entry] of Object.entries(SHARED)) {
        const unit = {
            _$id: key === "card" ? "battle_card_item" : `${key}_item`,
            _$type: "GWidget", name: entry.name,
            x: 0, y: 0, width: 1280, height: 720, mouseThrough: true,
            _$child: groups[key], _$ver: 1,
        };
        const file = path.join(sharedDir, entry.file);
        fs.writeFileSync(file, `${JSON.stringify(unit, null, 2)}\n`);
        const meta = `${file}.meta`;
        if (!fs.existsSync(meta)) fs.writeFileSync(meta, `${JSON.stringify({ uuid: entry.uuid }, null, 2)}\n`);
    }
}

// ---------------------------------------------------------------- 主视图节点

const HERO = { x: 112, y: 150, w: 236, h: 340 };
const ENEMY_SLOTS = [{ x: 648, y: 132 }, { x: 850, y: 168 }, { x: 1052, y: 128 }];
const MINI = [{ x: 601, y: 618 }, { x: 682, y: 630 }, { x: 763, y: 634 },
    { x: 844, y: 624 }, { x: 925, y: 606 }, { x: 1006, y: 580 }];
const MAIN = { x: 1130, y: 572 };
const POUCH = { x: 112, y: 560 };
const TIP = { x: 392, y: 132 };

const layers = [];
// 顶部框架：背景薄雾与回合/计时，收进区域容器便于节点树阅读。
layers.push(box("battleTopArea", 0, 0, 1280, 720, [
    img("img_battleFrame", 0, 0, 1280, 720, "frame.png"),
    txt("txt_roundCard", 1050, 16, 120, 30, "第 1 回合", 18, C.copper, "right", true),
    txt("txt_timeCard", 1190, 18, 74, 28, "20:00", 15, C.text),
]));

// 左上行动顺序条：头像四实例共用一张预制体，铜环是独立行动指示器留在区域内。
const orderArea = [];
for (let i = 0; i < 4; i++) {
    orderArea.push(sharedInstance(`orderAvatarArea${i}`, "avatar", [
        { id: "avatar_face", name: `img_orderAvatar${i}`, x: 20, y: 24 + i * 58 },
    ]));
}
orderArea.push(img("img_orderRing", 17, 21, 68, 68, "ring-avatar.png"));
layers.push(box("orderAvatarArea", 0, 0, 1280, 720, orderArea));

// 我方与敌方卡片共用同一张 BattleCardItem 预制体，四个实例直接摆在卡片层。
layers.push(cardInstance("heroCardArea", HERO.x, HERO.y, HERO.w, HERO.h, HERO_NODES, ENEMY_NODES));
// 单敌人时渲染器把 area0 整体缩放 1.4 倍并移到 (796,138)，与我方大卡等高对峙。
for (let i = 0; i < 3; i++) {
    const slot = ENEMY_SLOTS[i];
    layers.push(cardInstance(`enemyCardArea${i}`, slot.x, slot.y, 180, 252, ENEMY_NODES, HERO_NODES, i));
}

// 招式说明浮层：七个文字/图标收进一个区域。
layers.push(box("tipArea", 0, 0, 1280, 720, [
    img("img_tipGlyph", 410, 150, 32, 32, "glyph-default.png"),
    txt("txt_tipName", 464, 152, 150, 32, "断甲刺", 22, C.text, "left", true),
    txt("txt_tipCost", 464, 184, 150, 20, "灵力 2 · 单攻 · 物理", 12, C.copper),
    txt("txt_tipDesc", 408, 220, 204, 54, "点选招式查看说明与预计伤害", 12, C.muted),
    txt("txt_tipDamage", 408, 280, 130, 20, "预计伤害  —", 12, C.muted),
    txt("txt_tipCd", 518, 280, 94, 20, "冷却  无", 12, C.muted, "right"),
    txt("txt_tipNote", 408, 300, 204, 18, "", 10, C.copper),
]));

// 丹药栏：标签、提示与五格槽，五格共用一张预制体。
const pouchArea = [
    txt("txt_pouchLabel", 126, 570, 90, 24, "丹 药", 16, C.copper, "left", true),
    txt("txt_pouchHint", 230, 572, 104, 20, "每回合限用一次", 11, C.muted, "right"),
];
for (let i = 0; i < 5; i++) {
    const cx = POUCH.x + 24 + i * 42, cy = POUCH.y + 62;
    pouchArea.push(sharedInstance(`potionSlotArea${i}`, "potion", [
        { id: "potion_slot", name: `img_potionSlot${i}`, x: cx - 19, y: cy - 19 },
        { id: "potion_icon", name: `img_potion${i}`, x: cx - 13, y: cy - 15 },
    ]));
}
layers.push(box("pouchArea", 0, 0, 1280, 720, pouchArea));

// 技能栏：灵力环、主钮与六个小钮，主钮一张、小钮一张共用预制体。
const skillArea = [
    img("img_ringMp", 1065, 507, 130, 130, "ring-mp.png"),
    img("img_ringMpArc", 1065, 507, 130, 130, "ring-mp-8.png"),
    txt("txt_mpValue", 1086, 465, 88, 22, "灵力 36/36", 11, "#d5e2ea", "center"),
    sharedInstance("mainButtonArea", "main", MAIN_LAYOUT.map(item => ({
        id: item.id, name: item.name(0), x: item.x(MAIN), y: item.y(MAIN),
    }))),
    txt("txt_groupTag", 438, 634, 76, 18, "招 式", 12, C.copper, "center", true),
];
// 主钮 92px、小钮 62px。
MINI.forEach((pos, i) => {
    skillArea.push(sharedInstance(`miniButtonArea${i}`, "mini", MINI_LAYOUT.map(item => ({
        id: item.id, name: item.name(i), x: item.x(pos), y: item.y(pos),
    }))));
});
layers.push(box("skillArea", 0, 0, 1280, 720, skillArea));

// 记录 / 构筑：与两枚圆框拉开间距独立成行。
layers.push(box("cardNavArea", 0, 0, 1280, 720, [
    hot("btn_cardReport", 18, 174, 66, 22),
    hot("btn_cardBuild", 18, 200, 66, 22),
    txt("txt_cardReport", 18, 174, 66, 22, "记录", 12, C.copper, "center"),
    txt("txt_cardBuild", 18, 200, 66, 22, "构筑", 12, C.copper, "center"),
]));

// 招式附加选项（保留雷印 / 净化状态）。
const optionArea = [];
for (let i = 0; i < 4; i++) {
    const x = TIP.x + (i % 2) * 120, y = TIP.y + 182 + Math.floor(i / 2) * 30;
    optionArea.push(img(`img_option${i}`, x, y, 112, 26, "chip-plain.png"));
    optionArea.push(txt(`txt_option${i}`, x + 4, y, 104, 26, "保留雷印", 12, C.muted, "center"));
}
layers.push(box("optionArea", 0, 0, 1280, 720, optionArea));

// 敌方回合锁暗与提示。
layers.push(box("lockArea", 0, 0, 1280, 720, [
    img("img_lock", 0, 500, 1280, 220, "lock.png"),
    txt("txt_lock", 470, 498, 340, 24, "敌方行动中 · 不可操作", 13, C.muted, "center"),
]));

// 动态状态层：斩线、薄闪、血条残影、飘字、暗角呼吸、提示。
layers.push(box("effectsArea", 0, 0, 1280, 720, [
    img("img_slash", 348, 300, 700, 360, "slash.png"),
    img("img_flash", 0, 0, 180, 252, "flash.png"),
    img("img_ghost", 0, 0, 220, 5, "bar-ghost.png"),
    img("img_roundVeil", 0, 0, 1280, 720, "veil.png"),
    txt("txt_damage", 0, 0, 240, 34, "", 24, "#f0e6d6", "center"),
    txt("txt_notice", 400, 486, 480, 26, "", 14, C.ember, "center"),
]));

// 注入：先清掉上一次写入的整组区域与绑定，避免重复节点和悬空引用。
const adapter = data._$child[0];
const mapper = data._$comp.find(component => Array.isArray(component.elements));
if (!mapper) throw new Error("预制体缺少 ElementMapper 组件");
const REGIONS = ["battleCardArea"];
const previous = (adapter._$child || []).filter(child => REGIONS.includes(child.name));
if (previous.length) {
    const stale = new Set();
    const collect = value => {
        if (!value || typeof value !== "object") return;
        if (value._$id) stale.add(value._$id);
        for (const item of Object.values(value)) {
            if (Array.isArray(item)) item.forEach(collect);
            else if (item && typeof item === "object") collect(item);
        }
    };
    previous.forEach(collect);
    mapper.elements = mapper.elements.filter(entry =>
        !(Array.isArray(entry._$ref) ? stale.has(entry._$ref[0]) : stale.has(entry._$ref)));
}
adapter._$child = (adapter._$child || []).filter(child => !REGIONS.includes(child.name));
adapter._$child.push(box("battleCardArea", 0, 0, 1280, 720, layers));
for (const id of bound) mapper.elements.push({ _$ref: id });
for (const ref of nestedRefs) mapper.elements.push({ _$ref: ref });

function find(node, name) {
    if (!node || typeof node !== "object") return null;
    if (node.name === name) return node;
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) {
            for (const child of value) { const hit = find(child, name); if (hit) return hit; }
        } else if (value && typeof value === "object") {
            const hit = find(value, name); if (hit) return hit;
        }
    }
    return null;
}
const background = find(data, "screenBackground");
if (!background) throw new Error("预制体缺少 screenBackground");
background.src = `${CARDS}battle-bg-warm.png`;
background.alpha = 1;

writeSharedPrefabs();
fs.writeFileSync(prefab, `${JSON.stringify(data, null, 2)}\n`);
console.log(`已注入 ${bound.length} 个定版节点、${nestedRefs.length} 个共用预制体内部绑定到 ${path.relative(root, prefab)}`);
