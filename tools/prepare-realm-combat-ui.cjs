/**
 * 凡阶实时战斗界面（最终定版「末法残景 · 温铜克制」）运行时切图准备。
 * 静态框架、切角面板、状态条、符牌底板、符印、冷却遮罩等全部预生成 PNG，
 * 由 RealmCombatTestView.lh 中的 GImage 节点引用；运行时代码只改文字、切图、宽度与透明度。
 * 新切图的 .meta 按 LayaAirIDE 导入格式首次落盘（textureType 2 / sRGB / 预乘透明），
 * 已存在的 .meta 不覆盖，保住 IDE 分配的 UUID。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const out = path.join(root, "assets", "ui", "texture", "skillBattle", "realm");
const cards = path.join(root, "assets", "ui", "texture", "skillBattle", "cards");
const ref = path.join(root, "art", "reference", "battle");
fs.mkdirSync(out, { recursive: true });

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

/** 直接在 2 倍像素上输出，坐标仍按 1 倍 CSS 尺寸书写。 */
async function render(name, w, h, body, dir = out) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
    const target = path.join(dir, name);
    await sharp(Buffer.from(svg)).png().toFile(target);
    writeMeta(target);
    return target;
}

const chamfer = (x, y, w, h, cut) =>
    `M${x + cut} ${y} H${x + w - cut} L${x + w} ${y + cut} V${y + h - cut} L${x + w - cut} ${y + h} H${x + cut} L${x} ${y + h - cut} V${y + cut} Z`;

const stop = (offset, color, opacity = 1) =>
    `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`;

/** 极细柔边圆头像。 */
async function makeRoundAvatar(src, name) {
    const size = 120;
    const input = await sharp(src).resize(size, size, { fit: "cover" }).ensureAlpha().png().toBuffer();
    const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="60" cy="60" r="60" fill="#fff"/></svg>`;
    const target = path.join(out, name);
    await sharp(input).composite([{ input: Buffer.from(mask), blend: "dest-in" }]).png().toFile(target);
    writeMeta(target);
}

/** 符箓插画窗：74×92 切角 5、1px 铜边与内暗角，插画内容按 cover 裁入。 */
async function makeArtWindow(src, name) {
    const W = 148, H = 184;
    const art = await sharp(src).resize(W, H, { fit: "cover" }).ensureAlpha().png().toBuffer();
    const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path d="${chamfer(0, 0, W, H, 10)}" fill="#fff"/></svg>`;
    const clipped = await sharp(art).composite([{ input: Buffer.from(mask), blend: "dest-in" }]).png().toBuffer();
    const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 74 92">
<defs>
  <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">${stop(0, "#caae8f", .86)}${stop(1, "#625146", .62)}</linearGradient>
  <linearGradient id="vl" x1="0" y1="0" x2="0" y2="1">${stop(0, "#0a0908", .22)}${stop(.24, "#0a0908", 0)}${stop(.76, "#0a0908", 0)}${stop(1, "#0a0908", .30)}</linearGradient>
  <radialGradient id="vr" cx="50%" cy="50%" r="56%">${stop(.52, "#080706", 0)}${stop(1, "#080706", .34)}</radialGradient>
  <clipPath id="c"><path d="${chamfer(0, 0, 74, 92, 5)}"/></clipPath>
</defs>
<g clip-path="url(#c)">
  <rect width="74" height="92" fill="url(#vl)"/>
  <rect width="74" height="92" fill="url(#vr)"/>
</g>
<path d="${chamfer(0, 0, 74, 92, 5)} ${chamfer(1, 1, 72, 90, 4)}" fill="url(#f)" fill-rule="evenodd"/>
</svg>`;
    const target = path.join(out, name);
    await sharp(clipped).composite([{ input: Buffer.from(overlay) }]).png().toFile(target);
    writeMeta(target);
}

async function main() {
    // ---------- 场景氛围层 ----------
    await render("scene-grade.png", 1280, 720, `
<defs>
  <radialGradient id="glow" cx="50%" cy="34%" r="58%">${stop(0, "#a88f71", .11)}${stop(.38, "#605245", .04)}${stop(.6, "#605245", 0)}</radialGradient>
  <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">${stop(0, "#181512", .52)}${stop(.20, "#1c1916", .10)}${stop(.42, "#1c1916", 0)}${stop(.60, "#100e0c", .14)}${stop(.92, "#0d0b0a", .86)}${stop(1, "#0b0a09", .96)}</linearGradient>
  <radialGradient id="vig" cx="50%" cy="44%" r="76%">${stop(.44, "#080706", 0)}${stop(1, "#080706", .46)}</radialGradient>
</defs>
<rect width="1280" height="720" fill="url(#shade)"/>
<rect width="1280" height="720" fill="url(#glow)"/>
<rect width="1280" height="720" fill="url(#vig)"/>`);

    await render("pouch-fade.png", 1280, 182, `
<defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1">${stop(0, "#12100e", 0)}${stop(.20, "#12100e", .56)}${stop(.58, "#0e0c0b", .90)}${stop(1, "#0b0a09", .96)}</linearGradient></defs>
<rect width="1280" height="182" fill="url(#p)"/>`);

    // ---------- 立绘脚下落地影 ----------
    for (const [name, w] of [["shadow-player.png", 158], ["shadow-enemy.png", 252]]) {
        await render(name, w, 20, `
<defs><radialGradient id="s" cx="50%" cy="50%" r="52%">${stop(0, "#080706", .62)}${stop(.46, "#080706", .27)}${stop(.78, "#080706", 0)}</radialGradient></defs>
<ellipse cx="${w / 2}" cy="10" rx="${w / 2}" ry="10" fill="url(#s)"/>`);
    }

    // ---------- 顶栏状态牌 ----------
    await render("plate.png", 466, 104, `
<defs>
  <linearGradient id="edge" x1="0" y1="0" x2="0" y2="1">${stop(0, "#c6ac8e", .84)}${stop(1, "#7a6653", .48)}</linearGradient>
  <linearGradient id="body" x1="0" y1="0" x2="1" y2="1">${stop(0, "#4a433c", .90)}${stop(.44, "#322d29", .95)}${stop(1, "#211e1b", .97)}</linearGradient>
  <radialGradient id="hi" cx="10%" cy="0%" r="46%">${stop(0, "#806e5b", .18)}${stop(.4, "#806e5b", 0)}</radialGradient>
</defs>
<path d="${chamfer(0, 0, 466, 104, 10)}" fill="url(#edge)"/>
<path d="${chamfer(1, 1, 464, 102, 9)}" fill="url(#body)"/>
<path d="${chamfer(1, 1, 464, 102, 9)}" fill="url(#hi)"/>
<path d="${chamfer(5, 5, 456, 94, 10)}" fill="none" stroke="#bea486" stroke-opacity=".16" stroke-width="1"/>`);

    await render("portrait-ring.png", 66, 66, `
<defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
  ${stop(0, "#77644f")}${stop(.28, "#c9af92")}${stop(.52, "#74604d")}${stop(.78, "#b69b7e")}${stop(1, "#77644f")}
</linearGradient></defs>
<circle cx="33" cy="33" r="33" fill="#221f1c"/>
<circle cx="33" cy="33" r="30" fill="none" stroke="url(#ring)" stroke-width="6"/>
<circle cx="33" cy="33" r="31.5" fill="none" stroke="#161310" stroke-opacity=".7" stroke-width="1"/>`);

    // ---------- 头像（圆裁） ----------
    await makeRoundAvatar(path.join(ref, "battle-avatar-player.png"), "avatar-player.png");
    await makeRoundAvatar(path.join(ref, "battle-avatar-wolf.png"), "avatar-wolf.png");
    await makeRoundAvatar(path.join(ref, "battle-avatar-rat.png"), "avatar-rat.png");
    await makeRoundAvatar(path.join(ref, "battle-avatar-boar.png"), "avatar-boar.png");
    // 其余敌人沿用既有头像，补圆裁并提升到 2 倍尺寸。
    for (const key of ["spear", "guard", "mage"]) {
        const source = path.join(cards, `avatar-enemy-${key}.png`);
        const up = await sharp(source).resize(120, 120, { fit: "cover" }).sharpen({ sigma: .5 }).png().toBuffer();
        const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><circle cx="60" cy="60" r="60" fill="#fff"/></svg>`;
        const target = path.join(out, `avatar-${key}.png`);
        await sharp(up).ensureAlpha().composite([{ input: Buffer.from(mask), blend: "dest-in" }]).png().toFile(target);
        writeMeta(target);
    }

    // ---------- 血条 353×13（内槽 351×11） ----------
    await render("hp-track.png", 353, 13, `
<rect x=".5" y="2.5" width="352" height="8" fill="#161311"/>
<rect x=".5" y=".5" width="352" height="12" fill="none" stroke="#a78e70" stroke-opacity=".5"/>
<rect x="1" y="1" width="351" height="3" fill="#0d0b0a" fill-opacity=".55"/>`);

    await render("hp-fill-ally.png", 351, 11, `
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#5d7364")}${stop(.55, "#8fa591")}${stop(1, "#cdd1ba")}</linearGradient>
</defs>
<rect width="351" height="11" fill="url(#g)"/>
<rect width="351" height="2" fill="#fffaec" fill-opacity=".24"/>`);

    await render("hp-fill-foe.png", 351, 11, `
<defs><linearGradient id="g" x1="1" y1="0" x2="0" y2="0">${stop(0, "#69433f")}${stop(.58, "#a65d53")}${stop(1, "#d0907f")}</linearGradient></defs>
<rect width="351" height="11" fill="url(#g)"/>
<rect width="351" height="2" fill="#ffeede" fill-opacity=".2"/>`);

    await render("hp-foe-edge.png", 2, 11, `
<rect width="2" height="11" fill="#f8ead6" fill-opacity=".88"/>`);

    await render("hp-ghost.png", 351, 11, `
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#f2e2c8", .34)}${stop(.48, "#f2e2c8", .18)}${stop(1, "#f2e2c8", .08)}</linearGradient>
  <pattern id="stripe" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
    <rect width="3" height="6" fill="#f0e0c6" fill-opacity=".10"/>
  </pattern>
</defs>
<rect width="351" height="11" fill="url(#g)"/>
<rect width="351" height="11" fill="url(#stripe)"/>`);

    await render("hp-ticks.png", 353, 13, `
<g stroke="#0e0b09" stroke-opacity=".52" stroke-width="1">
  <line x1="88.25" y1="1" x2="88.25" y2="12"/>
  <line x1="176.5" y1="1" x2="176.5" y2="12"/>
  <line x1="264.75" y1="1" x2="264.75" y2="12"/>
</g>`);

    // ---------- 普攻进度小条 46×4（内槽 44×2） ----------
    await render("prog-track.png", 46, 4, `
<rect x=".5" y=".5" width="45" height="3" fill="#14110f" stroke="#a68e70" stroke-opacity=".24"/>`);
    await render("prog-fill-ally.png", 44, 2, `
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#86663f")}${stop(1, "#ecc08a")}</linearGradient></defs>
<rect width="44" height="2" fill="url(#g)"/>`);
    await render("prog-fill-foe.png", 44, 2, `
<defs><linearGradient id="g" x1="1" y1="0" x2="0" y2="0">${stop(0, "#8a5248")}${stop(1, "#dfa092")}</linearGradient></defs>
<rect width="44" height="2" fill="url(#g)"/>`);

    // ---------- 护盾徽标 / 标题线 / 中央按钮 ----------
    await render("shield-chip.png", 54, 18, `
<rect x=".5" y=".5" width="53" height="17" rx="2" fill="#1c1916" fill-opacity=".5" stroke="#d6c7ae" stroke-opacity=".42"/>`);

    await render("title-line-l.png", 28, 1, `
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#c8ad8f", 0)}${stop(1, "#c8ad8f", .9)}</linearGradient></defs>
<rect width="28" height="1" fill="url(#g)"/>`);
    await render("title-line-r.png", 28, 1, `
<defs><linearGradient id="g" x1="1" y1="0" x2="0" y2="0">${stop(0, "#c8ad8f", 0)}${stop(1, "#c8ad8f", .9)}</linearGradient></defs>
<rect width="28" height="1" fill="url(#g)"/>`);

    for (const [name, edge0, edge1, body0, body1] of [
        ["btn-cmd.png", ["#c0a688", .72], ["#766452", .48], ["#3a3530", .94], ["#231f1c", .96]],
        ["btn-cmd-sel.png", ["#e3a468", .85], ["#7c5a40", .55], ["#44382e", .95], ["#2a231e", .97]],
    ]) {
        await render(name, 92, 26, `
<defs>
  <linearGradient id="e" x1="0" y1="0" x2="0" y2="1">${stop(0, edge0[0], edge0[1])}${stop(1, edge1[0], edge1[1])}</linearGradient>
  <linearGradient id="b" x1="0" y1="0" x2="0" y2="1">${stop(0, body0[0], body0[1])}${stop(1, body1[0], body1[1])}</linearGradient>
</defs>
<path d="${chamfer(0, 0, 92, 26, 5)}" fill="url(#e)"/>
<path d="${chamfer(1, 1, 90, 24, 4)}" fill="url(#b)"/>`);
    }

    // ---------- 底部符匣 ----------
    await render("pouch-rule-l.png", 112, 1, `
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#b89b7b", 0)}${stop(1, "#b89b7b", .55)}</linearGradient></defs>
<rect width="112" height="1" fill="url(#g)"/>`);
    await render("pouch-rule-r.png", 112, 1, `
<defs><linearGradient id="g" x1="1" y1="0" x2="0" y2="0">${stop(0, "#b89b7b", 0)}${stop(1, "#b89b7b", .55)}</linearGradient></defs>
<rect width="112" height="1" fill="url(#g)"/>`);

    await render("lock-icon.png", 13, 13, `
<g transform="scale(0.5417)" fill="none" stroke="#a3978a" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
  <rect x="4.5" y="10" width="15" height="10.5" rx="2"/>
  <path d="M8 10V7.2a4 4 0 0 1 8 0V10"/>
</g>`);

    // 符牌底板 222×110（常态 / 冷却态）
    for (const [name, e0, e1, b0, b1, b2, hi] of [
        ["slot.png", ["#bca081", .66], ["#68564a", .44], ["#443e39", 1], ["#383431", 1], ["#2d2926", 1], "#7a6956"],
        ["slot-cool.png", ["#e8a060", .96], ["#744d33", .68], ["#4a423b", 1], ["#3a342f", 1], ["#2b2724", 1], "#986e4c"],
    ]) {
        await render(name, 222, 110, `
<defs>
  <linearGradient id="e" x1="0" y1="0" x2="0" y2="1">${stop(0, e0[0], e0[1])}${stop(1, e1[0], e1[1])}</linearGradient>
  <linearGradient id="b" x1="0" y1="0" x2="1" y2="1">${stop(0, b0[0], b0[1])}${stop(.44, b1[0], b1[1])}${stop(1, b2[0], b2[1])}</linearGradient>
  <radialGradient id="hi" cx="14%" cy="10%" r="42%">${stop(0, hi, .18)}${stop(.42, hi, 0)}</radialGradient>
</defs>
<path d="${chamfer(0, 0, 222, 110, 9)}" fill="url(#e)"/>
<path d="${chamfer(1, 1, 220, 108, 8)}" fill="url(#b)"/>
<path d="${chamfer(1, 1, 220, 108, 8)}" fill="url(#hi)"/>
<path d="${chamfer(4, 4, 214, 102, 6)}" fill="none" stroke="#b59b7d" stroke-opacity=".13" stroke-width="1"/>`);
    }

    // 符箓插画窗（五行术法显化）
    const artMap = {
        metal: "battle-talisman-feijian.png",
        wood: "battle-talisman-huichun.png",
        water: "battle-talisman-hanqi.png",
        fire: "battle-talisman-huoqiu.png",
        earth: "battle-talisman-huti.png",
    };
    for (const [element, file] of Object.entries(artMap)) {
        await makeArtWindow(path.join(ref, file), `art-${element}.png`);
    }

    // 冷却遮罩：12 档顺时针收拢楔形 + 整体压暗
    for (let k = 0; k <= 12; k++) {
        const sweep = (k / 12) * 360;
        let wedge = "";
        if (k >= 12) {
            wedge = `<circle cx="37" cy="46" r="130" fill="#0b0908" fill-opacity=".30"/>`;
        } else if (k > 0) {
            const rad = ((sweep - 90) * Math.PI) / 180;
            const ex = (37 + 130 * Math.cos(rad)).toFixed(2);
            const ey = (46 + 130 * Math.sin(rad)).toFixed(2);
            const large = sweep > 180 ? 1 : 0;
            wedge = `<path d="M37 46 L37 -84 A130 130 0 ${large} 1 ${ex} ${ey} Z" fill="#0b0908" fill-opacity=".30"/>`;
        }
        await render(`cool-veil-${String(k).padStart(2, "0")}.png`, 74, 92, `
<defs><clipPath id="c"><path d="${chamfer(0, 0, 74, 92, 5)}"/></clipPath></defs>
<g clip-path="url(#c)">
  <rect width="74" height="92" fill="#0b0908" fill-opacity=".30"/>
  ${wedge}
</g>`);
    }

    // 五行朱印底板
    const seals = {
        metal: ["#b38f5d", "#80623b"],
        wood: ["#76906a", "#4f6648"],
        water: ["#6f919e", "#4c6874"],
        fire: ["#bd6246", "#8b3f2e"],
        earth: ["#a67e50", "#775838"],
        none: ["#7c766e", "#55504a"],
    };
    for (const [key, [c0, c1]] of Object.entries(seals)) {
        await render(`seal-${key}.png`, 20, 20, `
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${stop(0, c0)}${stop(1, c1)}</linearGradient></defs>
<rect x=".5" y=".5" width="19" height="19" rx="2" fill="url(#g)" stroke="#f6ecdc" stroke-opacity=".34"/>
<rect x="2" y="2" width="16" height="16" rx="1" fill="none" stroke="#1e140e" stroke-opacity=".34"/>`);
    }

    // 类型签（常态 / 冷却态）
    await render("chip.png", 36, 17, `
<rect x=".5" y=".5" width="35" height="16" fill="#1c1916" fill-opacity=".42" stroke="#c5a886" stroke-opacity=".42"/>`);
    await render("chip-cool.png", 36, 17, `
<rect x=".5" y=".5" width="35" height="16" fill="#2b1f17" fill-opacity=".45" stroke="#e29c5e" stroke-opacity=".55"/>`);

    // 状态点与冷却条
    await render("status-dot.png", 6, 6, `<circle cx="3" cy="3" r="2.6" fill="#94a892"/>`);
    await render("status-dot-cool.png", 6, 6, `<circle cx="3" cy="3" r="3" fill="#eba869" fill-opacity=".5"/><circle cx="3" cy="3" r="2" fill="#eba869"/>`);
    await render("cool-track-bg.png", 117, 2, `<rect width="117" height="2" fill="#ffecd3" fill-opacity=".12"/>`);
    await render("cool-track-fill.png", 100, 2, `
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#a8673f")}${stop(.7, "#e0a56e")}${stop(1, "#f6cf9e")}</linearGradient></defs>
<rect width="100" height="2" fill="url(#g)"/>`);

    // 符匣共用冷却条
    await render("shared-track-bg.png", 360, 4, `
<rect x=".5" y=".5" width="359" height="3" fill="#eddcc5" fill-opacity=".09" stroke="#b09475" stroke-opacity=".3"/>`);
    await render("shared-track-fill.png", 358, 2, `
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stop(0, "#94603e")}${stop(.55, "#d9965c")}${stop(1, "#f3ce9c")}</linearGradient></defs>
<rect width="358" height="2" fill="url(#g)"/>`);

    // ---------- 新敌人立绘转入运行资源（保留原图透明底） ----------
    for (const [source, target] of [
        ["battle-enemy-wolf.png", "card-enemy-wolf.png"],
        ["battle-enemy-rat.png", "card-enemy-rat.png"],
        ["battle-enemy-boar.png", "card-enemy-boar.png"],
    ]) {
        const dst = path.join(cards, target);
        fs.copyFileSync(path.join(ref, source), dst);
        writeMeta(dst);
    }
    const count = fs.readdirSync(out).filter(file => file.endsWith(".png")).length;
    console.log(`战斗界面切图已生成：realm/ ${count} 张，新敌人立绘 3 张`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
