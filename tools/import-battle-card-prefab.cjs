/**
 * 把「残景对峙 · 主钮式」的固定界面节点写入战斗主预制体。
 * 静态框架、卡片、按钮、文本、图标全部是预制体里的 GImage / GTextField 节点，
 * 运行时代码只做 skin / text / visible / alpha / 宽度更新与状态动画。
 * 重复执行会先移除上一次注入的 battleCardArea，再重新写入，保证 .meta 与引用不残留。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const prefab = path.join(root, "assets", "ui", "prefab", "module", "skillBattle", "SkillBattleBattleView.lh");
const data = JSON.parse(fs.readFileSync(prefab, "utf8"));

const UI = "ui/texture/skillBattle/cards/ui/";
const CARDS = "ui/texture/skillBattle/cards/";
const C = { text: "#ece4d5", muted: "#a99d8c", copper: "#c99d6c", ember: "#e59b5d",
    danger: "#e3907a", ink: "#1b1816" };

const bound = [];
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

const HERO = { x: 112, y: 150, w: 236, h: 340 };
const ENEMY_SLOTS = [{ x: 648, y: 132 }, { x: 850, y: 168 }, { x: 1052, y: 128 }];
const MINI = [{ x: 601, y: 618 }, { x: 682, y: 630 }, { x: 763, y: 634 },
    { x: 844, y: 624 }, { x: 925, y: 606 }, { x: 1006, y: 580 }];
const MAIN = { x: 1130, y: 572 };
const POUCH = { x: 112, y: 560 };
const TIP = { x: 392, y: 132 };

const layers = [];
// 背景薄雾与所有不动的面板框架。
layers.push(img("img_battleFrame", 0, 0, 1280, 720, "frame.png"));
layers.push(txt("txt_roundCard", 1050, 16, 120, 30, "第 1 回合", 18, C.copper, "right", true));
layers.push(txt("txt_timeCard", 1190, 18, 74, 28, "20:00", 15, C.text));

// 左上行动顺序条：头像按数据切 skin，当前行动方叠铜圈。
// 底板由 frame.png 的两枚圆框提供，单敌人时正好填满；多敌人时多余头像不另加框。
for (let i = 0; i < 4; i++) {
    layers.push(img(`img_orderAvatar${i}`, 20, 24 + i * 58, 62, 62,
        `${CARDS}avatar-player.png`));
}
layers.push(img("img_orderRing", 17, 21, 68, 68, "ring-avatar.png"));

// 我方大卡：单独容器，出招与受击时整卡位移。
layers.push(box("heroCardArea", HERO.x, HERO.y, HERO.w, HERO.h, [
    img("img_heroCard", 0, 0, 236, 340, "card-hero.png"),
    img("img_heroArt", 11, -6, 214, 296, `${CARDS}card-player.png`),
    img("img_heroFade", 1, 248, 234, 92, "fade-hero.png"),
    txt("txt_heroName", 14, 278, 130, 30, "散修", 22, C.text, "left", true),
    txt("txt_heroHp", 140, 282, 82, 24, "240 / 240", 13, C.muted, "right"),
    img("img_heroHpBg", 14, 310, 208, 7, "bar-bg.png"),
    img("img_heroHpFill", 15, 311, 204, 5, "bar-hp.png"),
    img("img_heroMpBg", 14, 321, 208, 5, "bar-bg.png"),
    img("img_heroMpFill", 15, 322, 204, 5, "bar-mp.png"),
    img("img_armorBadge", -16, 258, 42, 42, "badge-armor.png"),
    txt("txt_armorValue", -16, 268, 42, 24, "6", 15, C.text, "center"),
    img("img_heroChip", -12, 222, 78, 22, "chip.png"),
    txt("txt_heroChip", -8, 222, 70, 22, "流血 ×2", 11, "#f0b3a2"),
]));

// 三张敌人小卡：数量由数据决定，预制体固定上限三张。
// 单敌人时渲染器把 area0 整体缩放 1.4 倍并移到 (796,138)，与我方大卡等高对峙；
// 这里是初始坐标，静态图形与子节点尺寸一律不变，不为此另建一套大卡节点。
for (let i = 0; i < 3; i++) {
    const slot = ENEMY_SLOTS[i];
    layers.push(box(`enemyCardArea${i}`, slot.x, slot.y, 180, 252, [
        img(`img_enemyCard${i}`, 0, 0, 180, 252, "card-enemy.png"),
        img(`img_enemyArt${i}`, 6, -6, 168, 210, `${CARDS}card-enemy-spear.png`),
        img(`img_enemyFade${i}`, 1, 200, 178, 52, "fade-enemy.png"),
        img(`img_enemyIntent${i}`, 16, -40, 148, 32, "bubble-intent.png"),
        txt(`txt_enemyIntentValue${i}`, 24, -36, 34, 24, "10", 15, C.text, "center"),
        txt(`txt_enemyIntentLabel${i}`, 60, -36, 58, 24, "普攻", 12, C.muted),
        txt(`txt_enemyIntentExtra${i}`, 116, -36, 44, 24, "", 10, C.ember),
        img(`img_enemyPred${i}`, 13, -78, 154, 28, "bubble-pred.png"),
        txt(`txt_enemyPred${i}`, 19, -78, 142, 28, "预计伤害  −20", 12, "#fff6ea", "center"),
        txt(`txt_enemyName${i}`, 10, 204, 108, 26, "山门游兵", 17, C.text, "left", true),
        txt(`txt_enemyHp${i}`, 96, 208, 74, 20, "82 / 110", 11, C.muted, "right"),
        img(`img_enemyHpBg${i}`, 10, 232, 160, 7, "bar-bg.png"),
        img(`img_enemyHpFill${i}`, 11, 233, 158, 5, "bar-enemy.png"),
        img(`img_enemyChip${i}`, -12, 174, 78, 22, "chip.png"),
        txt(`txt_enemyChip${i}`, -8, 174, 70, 22, "流血 ×2", 11, "#f0b3a2"),
        txt(`txt_enemyDead${i}`, 0, 100, 180, 48, "殁", 30, C.muted, "center", true),
        // 几乎透明的命中层，点击后由控制器选中目标并出招。
        img(`img_enemyHit${i}`, 0, 0, 180, 252, "hit.png", { mouseEnabled: true }),
    ]));
}

// 招式说明浮层。
layers.push(img("img_tipGlyph", 410, 150, 32, 32, "glyph-default.png"));
layers.push(txt("txt_tipName", 464, 152, 150, 32, "断甲刺", 22, C.text, "left", true));
layers.push(txt("txt_tipCost", 464, 184, 150, 20, "灵力 2 · 单攻 · 物理", 12, C.copper));
layers.push(txt("txt_tipDesc", 408, 220, 204, 54, "点选招式查看说明与预计伤害", 12, C.muted));
layers.push(txt("txt_tipDamage", 408, 280, 130, 20, "预计伤害  —", 12, C.muted));
layers.push(txt("txt_tipCd", 518, 280, 94, 20, "冷却  无", 12, C.muted, "right"));
layers.push(txt("txt_tipNote", 408, 300, 204, 18, "", 10, C.copper));

// 丹药囊五格。
layers.push(txt("txt_pouchLabel", 126, 570, 90, 24, "丹 药", 16, C.copper, "left", true));
layers.push(txt("txt_pouchHint", 230, 572, 104, 20, "每回合限用一次", 11, C.muted, "right"));
for (let i = 0; i < 5; i++) {
    const cx = POUCH.x + 24 + i * 42, cy = POUCH.y + 62;
    layers.push(img(`img_potionSlot${i}`, cx - 19, cy - 19, 38, 38, "slot-potion.png"));
    layers.push(img(`img_potion${i}`, cx - 13, cy - 15, 26, 30,
        "ui/atlas/module/inventory/item-301.png"));
}

// 灵力环、主钮与定位牌。
layers.push(img("img_ringMp", 1065, 507, 130, 130, "ring-mp.png"));
layers.push(img("img_ringMpArc", 1065, 507, 130, 130, "ring-mp-8.png"));
layers.push(txt("txt_mpValue", 1086, 465, 88, 22, "灵力 36/36", 11, "#d5e2ea", "center"));
layers.push(img("img_btnMain", 1084, 526, 92, 92, "btn-main.png"));
layers.push(img("img_glyphMain", 1114, 556, 32, 32, "glyph-default.png"));
layers.push(img("img_costMain", 1136, 516, 24, 24, "badge-cost.png"));
layers.push(txt("txt_costMain", 1136, 516, 24, 24, "2", 12, C.ink, "center"));
layers.push(txt("txt_mainName", 1040, 644, 180, 26, "断甲刺", 19, C.text, "center", true));
layers.push(txt("txt_mainTag", 1082, 660, 96, 19, "单攻 · 物理", 11, C.copper, "center"));

// 六个小圆钮，主钮 92px、小钮 62px。
MINI.forEach((pos, i) => {
    layers.push(img(`img_btnMini${i}`, pos.x - 31, pos.y - 31, 62, 62, "btn-mini.png"));
    layers.push(img(`img_glyphMini${i}`, pos.x - 16, pos.y - 16, 32, 32, "glyph-default.png"));
    layers.push(img(`img_costMini${i}`, pos.x + 9, pos.y - 33, 24, 24, "badge-cost.png"));
    layers.push(txt(`txt_costMini${i}`, pos.x + 9, pos.y - 33, 24, 24, "2", 11, C.ink, "center"));
    layers.push(txt(`txt_miniName${i}`, pos.x - 46, pos.y + 36, 92, 20, "普攻", 14, C.text, "center", true));
    layers.push(img(`img_tagMini${i}`, pos.x - 26, pos.y + 57, 52, 15, "tag-mini.png"));
    layers.push(txt(`txt_tagMini${i}`, pos.x - 26, pos.y + 57, 52, 15, "冷 1", 10, C.copper, "center"));
});

// 分区小牌文字：牌底已烘在全屏框架里。
layers.push(txt("txt_groupTag", 438, 634, 76, 18, "招 式", 12, C.copper, "center", true));

// 记录 / 构筑：与两枚圆框拉开间距独立成行，不再贴在长底板下沿像被吞进去。
layers.push(hot("btn_cardReport", 18, 174, 66, 22));
layers.push(hot("btn_cardBuild", 18, 200, 66, 22));
layers.push(txt("txt_cardReport", 18, 174, 66, 22, "记录", 12, C.copper, "center"));
layers.push(txt("txt_cardBuild", 18, 200, 66, 22, "构筑", 12, C.copper, "center"));

// 招式附加选项（保留雷印 / 净化状态）。
for (let i = 0; i < 4; i++) {
    const x = TIP.x + (i % 2) * 120, y = TIP.y + 182 + Math.floor(i / 2) * 30;
    layers.push(img(`img_option${i}`, x, y, 112, 26, "chip-plain.png"));
    layers.push(txt(`txt_option${i}`, x + 4, y, 104, 26, "保留雷印", 12, C.muted, "center"));
}

// 敌方回合锁暗与提示。
layers.push(img("img_lock", 0, 500, 1280, 220, "lock.png"));
layers.push(txt("txt_lock", 470, 498, 340, 24, "敌方行动中 · 不可操作", 13, C.muted, "center"));

// 动态状态层：斩线、薄闪、血条残影、飘字、暗角呼吸、提示。
layers.push(img("img_slash", 348, 300, 700, 360, "slash.png"));
layers.push(img("img_flash", 0, 0, 180, 252, "flash.png"));
layers.push(img("img_ghost", 0, 0, 220, 5, "bar-ghost.png"));
layers.push(img("img_roundVeil", 0, 0, 1280, 720, "veil.png"));
layers.push(txt("txt_damage", 0, 0, 240, 34, "", 24, "#f0e6d6", "center"));
layers.push(txt("txt_notice", 400, 486, 480, 26, "", 14, C.ember, "center"));

// 注入：先清掉上一次写入的容器与绑定，避免重复节点和悬空引用。
const adapter = data._$child[0];
const mapper = data._$comp.find(component => Array.isArray(component.elements));
if (!mapper) throw new Error("预制体缺少 ElementMapper 组件");
const previous = (adapter._$child || []).filter(child => child.name === "battleCardArea");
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
    mapper.elements = mapper.elements.filter(entry => !stale.has(entry._$ref));
}
adapter._$child = (adapter._$child || []).filter(child => child.name !== "battleCardArea");
adapter._$child.push(box("battleCardArea", 0, 0, 1280, 720, layers));
for (const id of bound) mapper.elements.push({ _$ref: id });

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

fs.writeFileSync(prefab, `${JSON.stringify(data, null, 2)}\n`);
console.log(`已注入 ${bound.length} 个定版节点到 ${path.relative(root, prefab)}`);
