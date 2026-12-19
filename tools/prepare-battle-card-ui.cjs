/**
 * 战斗界面定版切图。静态框架、卡片、按钮、血条等全部预先生成为 PNG，
 * 由 SkillBattleCombatView.lh 与 RealmCombatTestView.lh 中的 GImage 节点引用；运行时代码不再绘制静态 UI。
 * 源图风格取自 document/UI风格设计/战斗界面对照/效果图/定版_战斗界面_主钮式.png。
 * 新切图的 .meta 由脚本按 LayaAirIDE 导入格式首次落盘（textureType 2 / sRGB / 预乘透明），
 * 已存在的 .meta 不覆盖，保住 IDE 分配的 UUID；格式与 EditorSettings.textureType=2 一致。
 */
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const out = path.join(root, "assets", "ui", "texture", "skillBattle", "cards", "ui");
fs.mkdirSync(out, { recursive: true });

const DEFS = `
<defs>
  <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#322d29" stop-opacity=".55"/>
    <stop offset="1" stop-color="#1c1917" stop-opacity=".9"/>
  </linearGradient>
  <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#322d29" stop-opacity=".96"/>
    <stop offset="1" stop-color="#1b1816" stop-opacity=".97"/>
  </linearGradient>
  <radialGradient id="btn" cx="50%" cy="32%" r="72%">
    <stop offset="0" stop-color="#6a5744"/>
    <stop offset="1" stop-color="#2a2522"/>
  </radialGradient>
  <radialGradient id="mini" cx="50%" cy="30%" r="75%">
    <stop offset="0" stop-color="#453e39"/>
    <stop offset="1" stop-color="#221f1d"/>
  </radialGradient>
  <linearGradient id="hp" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#b6dfbf"/><stop offset="1" stop-color="#86bd95"/>
  </linearGradient>
  <linearGradient id="mp" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#b0cde4"/><stop offset="1" stop-color="#7fa3c2"/>
  </linearGradient>
  <linearGradient id="danger" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e6a494"/><stop offset="1" stop-color="#c27b68"/>
  </linearGradient>
  <linearGradient id="fadeTop" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#161311" stop-opacity=".44"/>
    <stop offset="1" stop-color="#161311" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#161311" stop-opacity="0"/>
    <stop offset="1" stop-color="#161311" stop-opacity=".62"/>
  </linearGradient>
  <linearGradient id="fadePlate" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#1b1816" stop-opacity="0"/>
    <stop offset=".38" stop-color="#1b1816" stop-opacity=".72"/>
    <stop offset="1" stop-color="#1b1816" stop-opacity=".94"/>
  </linearGradient>
</defs>`;

/** 每个资源是一段 SVG 内容，统一用 1280×720 以外的自身尺寸渲染。 */
const assets = [];

function define(name, w, h, body) { assets.push({ name, w, h, body }); }

// —— 全屏薄雾：frame.png 只保留上下薄雾这一层整屏氛围，其余装饰全部拆成独立切图，
// 分别挂到各自区域节点，避免把头像槽、说明板、药囊板、细弧、小牌烤在同一张底图上。
const frame = [];
frame.push(`<rect x="0" y="0" width="1280" height="180" fill="url(#fadeTop)"/>`);
frame.push(`<rect x="0" y="470" width="1280" height="250" fill="url(#fadeBottom)"/>`);
define("frame.png", 1280, 720, frame.join(""));

// 行动条头像槽暗圆：两枚各自作为独立节点，放在 orderAvatarArea（半径 32、直径 64）。
define("slot-order.png", 64, 64,
    `<circle cx="32" cy="32" r="32" fill="#1e1b19" fill-opacity=".52" stroke="#a58d74" stroke-opacity=".34"/>`);
// 行动顺序条背景：圆角胶囊竖条，包住头像项。老大 2026-12-09 在 IDE 改用九宫拉伸，
// 一张图适配任意高度（高度随实际敌人数由渲染器设），不再按格数出多张切图。
// 文件名沿用 panel-order-2.png 以保住 IDE 加的九宫 meta（sizeGrid）；已有 meta 不覆盖。
// 项 70×70、居中 x=35；胶囊上下端半圆，透出场景背景，"记录/构筑"在竖条外下方。
define("panel-order-2.png", 70, 140,
    `<rect x="1" y="1" width="68" height="138" rx="34" fill="#1b1816" fill-opacity=".58" stroke="#a58d74" stroke-opacity=".5"/>
<line x1="35" y1="35" x2="35" y2="105" stroke="#a58d74" stroke-opacity=".3"/>`);
// 招式说明浮层底板：236×190，外框 + 内描边，放 tipArea。
define("panel-tip.png", 236, 190,
    `<rect x="0" y="0" width="236" height="190" rx="9" fill="url(#panel)" stroke="#a58d74" stroke-opacity=".8"/>
<rect x="5" y="5" width="226" height="180" rx="6" fill="none" stroke="#a58d74" stroke-opacity=".34"/>`);
// 丹药囊底板：236×104，外框 + 内描边，放 pouchArea。
define("panel-pouch.png", 236, 104,
    `<rect x="0" y="0" width="236" height="104" rx="12" fill="url(#panel)" stroke="#a58d74" stroke-opacity=".8"/>
<rect x="4" y="4" width="228" height="96" rx="9" fill="none" stroke="#a58d74" stroke-opacity=".34"/>`);
// 底部细弧：取自原整屏图 350→1080 段，相对坐标重绘放 cardNavArea。
define("line-arc.png", 730, 74,
    `<path d="M0 16 C 80 20, 146 58, 228 54 S 520 70, 682 20 S 722 6, 730 0" fill="none" stroke="#a58d74" stroke-opacity=".26"/>`);
// 三块分区小牌：招式牌、灵力牌（蓝边）、主钮下方牌，尺寸与配色照原整屏图。
define("plate-group.png", 76, 22,
    `<rect x="0" y="0" width="76" height="22" rx="11" fill="#1b1816" fill-opacity=".82" stroke="#a58d74" stroke-opacity=".34"/>`);
define("plate-mp.png", 88, 22,
    `<rect x="0" y="0" width="88" height="22" rx="11" fill="#1b1816" fill-opacity=".92" stroke="#8aa6b8" stroke-opacity=".7"/>`);
define("plate-main.png", 96, 19,
    `<rect x="0" y="0" width="96" height="19" rx="10" fill="#1b1816" fill-opacity=".7" stroke="#a58d74" stroke-opacity=".34"/>`);

// —— 卡片底：我方大卡、敌人小卡、选中目标态、阵亡态。
function card(w, h, strong) {
    return `<rect x="0" y="0" width="${w}" height="${h}" rx="9" fill="url(#card)" stroke="${strong ? "#d9b586" : "#a58d74"}" stroke-opacity="${strong ? 1 : .8}" stroke-width="${strong ? 2 : 1}"/>
<rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="6" fill="none" stroke="#a58d74" stroke-opacity=".34"/>`;
}
define("fade-hero.png", 236, 92, `<rect x="1" y="0" width="234" height="92" fill="url(#fadePlate)"/>`);
define("fade-enemy.png", 180, 52, `<rect x="1" y="0" width="178" height="52" fill="url(#fadePlate)"/>`);
define("card-hero.png", 236, 340, card(236, 340, true) +
    `<path d="M110 -12 L118 -12 L126 -2 L110 -2 Z" fill="#d9b586"/>`);
define("card-enemy.png", 180, 252, card(180, 252, false));
define("card-enemy-target.png", 180, 252, card(180, 252, true) +
    `<g stroke="#d9b586" stroke-width="2" fill="none">
<path d="M-9 8 L-9 -9 L8 -9"/><path d="M171 8 L189 -9 L172 -9"/>
<path d="M-9 244 L-9 261 L8 261"/><path d="M189 244 L189 261 L172 261"/></g>
<ellipse cx="90" cy="252" rx="75" ry="13" fill="none" stroke="#e59b5d" stroke-opacity=".75" stroke-width="2"/>`);
define("card-dead.png", 180, 252, card(180, 252, false) +
    `<rect x="0" y="0" width="180" height="252" rx="9" fill="#151312" fill-opacity=".55"/>`);

// —— 圆形按钮：主钮 92px，小钮 62px，比例约 1.5 : 1。
// clean=true 保留定版的温铜金线双环，但去掉 r+5 的暖光晕：那圈超出画布会被裁断，
// 留下一圈淡色脏边（放大后像没抠干净的毛边）。柔光交给预制外的灵力环 img_ringMp。
function circleBtn(r, fill, glow, clean) {
    const c = r;
    if (clean) {
        // 圆要比画布半径小一圈：描边一半会溢出边界被裁，正方向（0/90/180/270°）
        // 会比斜角少 2.5px，四边出现被切平的缺角。留 3.5px 给 2px 描边。
        const cr = r - 3.5;
        return `<circle cx="${c}" cy="${c}" r="${cr}" fill="url(#${fill})" stroke="#d9b586" stroke-opacity="1" stroke-width="2"/>
<circle cx="${c}" cy="${c}" r="${cr - 4}" fill="none" stroke="#d9b586" stroke-opacity=".5" stroke-width="1"/>
<circle cx="${c}" cy="${c}" r="${cr - 9}" fill="#6a5744" fill-opacity=".55"/>`;
    }
    return `${glow ? `<circle cx="${c}" cy="${c}" r="${r + 5}" fill="#d9b586" fill-opacity=".14"/>` : ""}
<circle cx="${c}" cy="${c}" r="${r}" fill="url(#${fill})" stroke="${glow ? "#d9b586" : "#a58d74"}" stroke-opacity="${glow ? 1 : .34}" stroke-width="${glow ? 2 : 1}"/>
<circle cx="${c}" cy="${c}" r="${r - 4}" fill="none" stroke="#d9b586" stroke-opacity="${glow ? .5 : 0}" stroke-width="1"/>
<circle cx="${c}" cy="${c}" r="${r - 9}" fill="${glow ? "#6a5744" : "#000000"}" fill-opacity="${glow ? .55 : .22}"/>`;
}
define("btn-main.png", 92, 92, circleBtn(46, "btn", false, true));
define("btn-main-off.png", 92, 92, circleBtn(46, "mini", false));
define("btn-mini.png", 62, 62, circleBtn(31, "mini", false));
define("btn-mini-off.png", 62, 62, circleBtn(31, "mini", false) +
    `<circle cx="31" cy="31" r="31" fill="#151312" fill-opacity=".55"/>`);

// —— 灵力环：底环 + 九档弧长，按当前/上限切换 skin。
define("ring-mp.png", 130, 130,
    `<circle cx="65" cy="65" r="60" fill="none" stroke="#0a0908" stroke-opacity=".7" stroke-width="6"/>
<circle cx="65" cy="65" r="55" fill="none" stroke="#a58d74" stroke-opacity=".32" stroke-width="1"/>`);
for (let step = 0; step <= 8; step++) {
    const ratio = step / 8;
    const segments = [];
    const total = 72, count = Math.round(total * ratio);
    for (let i = 0; i < count; i++) {
        const a1 = -Math.PI / 2 + (i / total) * Math.PI * 2;
        const a2 = -Math.PI / 2 + ((i + 1) / total) * Math.PI * 2;
        segments.push(`<line x1="${(65 + Math.cos(a1) * 60).toFixed(2)}" y1="${(65 + Math.sin(a1) * 60).toFixed(2)}" x2="${(65 + Math.cos(a2) * 60).toFixed(2)}" y2="${(65 + Math.sin(a2) * 60).toFixed(2)}"/>`);
    }
    define(`ring-mp-${step}.png`, 130, 130,
        `<g stroke="#8aa6b8" stroke-width="6" stroke-linecap="round" fill="none" opacity=".86">${segments.join("")}</g>`);
}

// —— 血条：底槽与三种填充，运行时只改填充节点宽度。
define("bar-bg.png", 220, 7, `<rect x="0" y="0" width="220" height="7" rx="4" fill="#0c0a09" fill-opacity=".78"/>`);
define("bar-hp.png", 220, 5, `<rect x="0" y="0" width="220" height="5" rx="3" fill="url(#hp)"/>`);
define("bar-mp.png", 220, 5, `<rect x="0" y="0" width="220" height="5" rx="3" fill="url(#mp)"/>`);
define("bar-enemy.png", 220, 5, `<rect x="0" y="0" width="220" height="5" rx="3" fill="url(#danger)"/>`);
define("bar-ghost.png", 220, 5, `<rect x="0" y="0" width="220" height="5" rx="3" fill="#f0e6d6" fill-opacity=".45"/>`);

// —— 气泡、小牌、圆标、药槽、头像铜圈。
define("bubble-intent.png", 148, 32,
    `<rect x="0" y="0" width="148" height="32" rx="16" fill="#1b1816" fill-opacity=".92" stroke="#a58d74" stroke-opacity=".8"/>`);
define("bubble-pred.png", 154, 28,
    `<rect x="0" y="0" width="154" height="28" rx="5" fill="#b55d3a" fill-opacity=".95" stroke="#e9b58f"/>`);
define("chip.png", 78, 22,
    `<rect x="0" y="0" width="78" height="22" rx="4" fill="#1b1816" fill-opacity=".95" stroke="#b6553f"/>`);
define("chip-plain.png", 78, 22,
    `<rect x="0" y="0" width="78" height="22" rx="4" fill="#1b1816" fill-opacity=".95" stroke="#a58d74" stroke-opacity=".8"/>`);
define("badge-cost.png", 24, 24,
    `<circle cx="12" cy="12" r="11" fill="#c99d6c" stroke="#2a2623" stroke-width="2"/>`);
define("badge-armor.png", 42, 42,
    `<circle cx="21" cy="21" r="20" fill="#2a2623" stroke="#a58d74" stroke-width="1.5"/>
<path d="M21 7 L31 11 V21 C31 27 27 31 21 34 C15 31 11 27 11 21 V11 Z" fill="none" stroke="#c99d6c" stroke-width="1.5"/>`);
define("slot-potion.png", 38, 38,
    `<circle cx="19" cy="19" r="18.5" fill="#1f1c1a" stroke="#a58d74" stroke-opacity=".34"/>
<circle cx="19" cy="19" r="15" fill="#151312" fill-opacity=".55"/>`);
define("tag-mini.png", 52, 15,
    `<rect x="0" y="0" width="52" height="15" rx="4" fill="#1b1816" fill-opacity=".92" stroke="#a58d74" stroke-opacity=".6"/>`);
define("ring-avatar.png", 68, 68,
    `<circle cx="34" cy="34" r="32" fill="none" stroke="#d9b586" stroke-width="2"/>
<circle cx="34" cy="34" r="30" fill="none" stroke="#e59b5d" stroke-opacity=".35" stroke-width="6"/>`);
define("flash.png", 180, 252,
    `<rect x="2" y="2" width="176" height="248" rx="8" fill="#f0e6d6" fill-opacity=".55"/>`);
define("lock.png", 1280, 220,
    `<rect x="0" y="0" width="1280" height="220" fill="#0c0a09" fill-opacity=".48"/>`);

// —— 七个招式线性图标：普攻、防御、裂帛、断甲刺、饮血刃、截脉、血偿。
const glyphs = {
    basic: `<path d="M4 20 L17 7"/><path d="M13 5 L19 5 L19 11"/><path d="M4 9 L8 13"/>`,
    guard: `<path d="M12 3 L19 6 V12 C19 16.5 16 19.5 12 21 C8 19.5 5 16.5 5 12 V6 Z"/><path d="M12 8 V16"/>`,
    rend: `<path d="M5 5 L11 19"/><path d="M11 4 L17 18"/><path d="M17 5 L21 12"/>`,
    sunder: `<path d="M4 20 L17 7"/><path d="M13 5 L19 5 L19 11"/><path d="M9 16 L13 12"/>`,
    drain: `<path d="M19 4.5 L10 13.5"/><path d="M8 11.5 L12.5 16"/><path d="M5.5 18.5 L8.5 15.5"/><path d="M17 12 c0 0 -2.6 3 -2.6 4.6 a2.6 2.6 0 0 0 5.2 0 c0 -1.6 -2.6 -4.6 -2.6 -4.6 z"/>`,
    intercept: `<path d="M3 12 h4 l2 -5 l3 10 l2 -5 h7"/><path d="M13.5 6.5 L16 17.5"/>`,
    bloodprice: `<path d="M12 3.5 C12 3.5 6.5 10.5 6.5 14.5 a5.5 5.5 0 0 0 11 0 C17.5 10.5 12 3.5 12 3.5 z"/><path d="M12 11.2 c0 0 -1.9 2.3 -1.9 3.4 a1.9 1.9 0 0 0 3.8 0 c0 -1.1 -1.9 -3.4 -1.9 -3.4 z"/>`,
};
for (const [key, body] of Object.entries(glyphs)) {
    define(`glyph-${key}.png`, 32, 32,
        `<g fill="none" stroke="#ece4d5" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" transform="scale(1.33)">${body}</g>`);
}
define("glyph-default.png", 32, 32,
    `<g fill="none" stroke="#ece4d5" stroke-width="1.7" stroke-linecap="round"><path d="M4 20 L17 7"/><path d="M13 5 L19 5 L19 11"/></g>`);

// —— 动态反馈层：法术薄闪、敌人卡透明命中区、余烬斩线、回合暗角。
define("flash-magic.png", 180, 252,
    `<rect x="2" y="2" width="176" height="248" rx="8" fill="#e59b5d" fill-opacity=".55"/>`);
define("hit.png", 180, 252,
    `<rect x="0" y="0" width="180" height="252" fill="#ffffff" fill-opacity=".004"/>`);
define("slash.png", 700, 360,
    `<path d="M0 150 C 180 170, 400 210, 700 120" fill="none" stroke="#e59b5d" stroke-opacity=".85" stroke-width="2"/>
<path d="M0 154 C 180 174, 400 214, 700 124" fill="none" stroke="#e59b5d" stroke-opacity=".26" stroke-width="6"/>`);
define("veil.png", 1280, 720,
    `<rect x="0" y="0" width="1280" height="720" fill="#0c0a09" fill-opacity=".28"/>`);

const crypto = require("node:crypto");

/**
 * 新切图的 .meta 按 LayaAirIDE 导入格式落盘：textureType 2（精灵纹理）、sRGB、预乘透明，
 * 与 settings/EditorSettings.json 的 textureType=2 一致。已有 .meta 一律不覆盖，保住 IDE
 * 已分配的 UUID；只有新文件首次生成，UUID 用随机 32 位十六进制（标准 UUID v4 形式）。
 */
function writeMeta(target) {
    const meta = `${target}.meta`;
    if (fs.existsSync(meta)) return false;
    const hex = crypto.randomBytes(16);
    hex[6] = (hex[6] & 0x0f) | 0x40;
    hex[8] = (hex[8] & 0x3f) | 0x80;
    const h = hex.toString("hex");
    const uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    fs.writeFileSync(meta, `${JSON.stringify({
        uuid,
        importer: { textureType: 2, sRGB: true, premultiplyAlpha: true },
    }, null, 2)}\n`);
    return true;
}

async function main() {
    let created = 0;
    for (const item of assets) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${item.w}" height="${item.h}" viewBox="0 0 ${item.w} ${item.h}">${DEFS}${item.body}</svg>`;
        const target = path.join(out, item.name);
        await sharp(Buffer.from(svg), { density: 96 }).png().toFile(target);
        if (writeMeta(target)) created++;
    }
    console.log(`战斗界面切图 ${assets.length} 张（新 meta ${created} 张）→ ${path.relative(root, out)}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
