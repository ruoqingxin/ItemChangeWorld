/**
 * 大厅云海水墨风界面改造：按确认的云海整景参考图重绘顶栏与名称牌，并同步预制体文字样式。
 * 参考图气质：云海青灰、黛瓦墨色、松烟绿与灯火琥珀，线条细而柔。
 * 匾额取意水墨画里的题字木牌：墨玉底、金线细边、云纹收口，浅色字压在雾面上依然清楚。
 * 幂等：素材按固定矢量重绘，保留已有 .meta。
 */
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const atlas = path.join(root, "assets/ui/atlas/module/lobby");
const prefabPath = path.join(root, "assets/ui/prefab/module/lobby/LobbyView.lh");

// 参考图取色：黛瓦墨青、云海浅灰、松烟绿、灯火琥珀与金色细边。
const color = {
    panelHigh: "#394749",
    panelMid: "#243134",
    panelLow: "#172024",
    inkLine: "#1C2326",
    goldHigh: "#E6CA92",
    goldMid: "#C5A26A",
    goldLow: "#8A6A3E",
    jade: "#A9C4BD",
    amber: "#E9B87B",
    amberText: "#ecc08a",
    ivory: "#f4ecdf",
    muted: "#d0c4b4",
};

/** 墨玉牌面与金边定义，所有条状素材共用一套色，保证同一画风。 */
const panelDefs = `
    <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color.panelHigh}"/>
      <stop offset="0.5" stop-color="${color.panelMid}"/>
      <stop offset="1" stop-color="${color.panelLow}"/>
    </linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/>
      <stop offset="0.42" stop-color="#FFFFFF" stop-opacity="0.02"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.2"/>
    </linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color.goldHigh}"/>
      <stop offset="0.55" stop-color="${color.goldMid}"/>
      <stop offset="1" stop-color="${color.goldLow}"/>
    </linearGradient>`;

/** 云纹卷草：一段开口螺旋，用作匾额两端的装饰。 */
const cloudCurl = (x, y, scale, mirror) => `
    <g transform="translate(${x} ${y}) scale(${mirror ? -scale : scale} ${scale})"
       fill="none" stroke="${color.jade}" stroke-width="3.4" stroke-linecap="round" opacity="0.4">
      <path d="M0 26 C0 10 12 0 26 4 C38 8 42 22 34 30 C27 37 16 33 16 24 C16 16 25 13 29 19"/>
      <path d="M4 45 C15 41 26 43 33 49" opacity="0.7"/>
    </g>`;

/** 胶囊轮廓：顶栏与货币条使用两端半圆，避免与名称牌抢装饰感。 */
const capsulePath = (width, height) => {
    const l = 6, r = width - 6, t = 10, b = height - 10, radius = (b - t) / 2;
    return `M${l + radius} ${t} H${r - radius} A${radius} ${radius} 0 0 1 ${r - radius} ${b}` +
        ` H${l + radius} A${radius} ${radius} 0 0 1 ${l + radius} ${t} Z`;
};

/** 底板叠层：投影、墨玉面、侧向柔光、金线、墨线与内侧暗金细线。 */
const slabLayers = (shape, width, height) => {
    const inner = `translate(${width / 2} ${height / 2}) scale(0.945) translate(${-width / 2} ${-height / 2})`;
    return `<path d="${shape}" transform="translate(0 9)" fill="#20282C" opacity="0.3"/>
    <path d="${shape}" transform="translate(0 4)" fill="#20282C" opacity="0.22"/>
    <path d="${shape}" fill="url(#panel)"/>
    <path d="${shape}" fill="url(#sheen)"/>
    <path d="${shape}" fill="none" stroke="url(#rim)" stroke-width="5.5"/>
    <path d="${shape}" fill="none" stroke="${color.inkLine}" stroke-width="1.8" opacity="0.6"/>
    <path d="${shape}" transform="${inner}" fill="none" stroke="${color.goldMid}"
          stroke-width="2" opacity="0.34"/>`;
};

const svg = (width, height, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>${panelDefs}</defs>${body}
</svg>`;

/** 墨色折角匾额。两侧对称回纹，朱漆只用于秘境主入口。 */
const nameplateSvg = (realm = false) => {
    const edge = "M10 20 L17 13 V9 Q23 9 23 3 H129 Q129 9 135 9 V13 L142 20 L135 27 V31 Q129 31 129 37 H23 Q23 31 17 31 V27 Z";
    const end = `<path d="M12 20 L21 11 H33 M12 20 L21 29 H33 M19 20 L25 14 H30 V17 H27 M19 20 L25 26 H30 V23 H27" fill="none" stroke="#dfbf89" stroke-width=".9"/>
        <path d="M5 20 L11 15 L16 20 L11 25 Z M30 20 L33 18 L36 20 L33 22 Z" fill="url(#rim)"/>`;
    return svg(608, 160, `<linearGradient id="lacquer" x2="0" y2="1">
        <stop stop-color="#a74c31"/><stop offset="1" stop-color="#62281e"/></linearGradient>
        <g transform="scale(4)"><path d="${edge}" transform="translate(0 1)" stroke="#221913" stroke-width="2" opacity=".55"/>
        <path d="${edge}" fill="url(#${realm ? 'lacquer' : 'panel'})" stroke="url(#rim)" stroke-width="1.35"/>
        <path d="M27 6 H125 M27 34 H125" stroke="#e1bd88" opacity=".48" stroke-width=".7"/>
        ${end}<g transform="translate(152 0) scale(-1 1)">${end}</g></g>`);
};

/** 玩家信息条：808x216（显示 202x54），左侧被头像框压住，右端留云纹收口。 */
const playerStripSvg = () => svg(808, 216, `
  ${slabLayers(capsulePath(808, 216), 808, 216)}
  ${cloudCurl(636, 62, 1.5, true)}
  <path d="M648 168 H 744" stroke="${color.goldMid}" stroke-width="2.4" opacity="0.4" stroke-linecap="round"/>`);

/** 愿力胶囊：832x192（显示 208x48），金色内线点出数值区。 */
const currencyStripSvg = () => svg(832, 192, `
  ${slabLayers(capsulePath(832, 192), 832, 192)}
  <path d="M350 56 V136" stroke="${color.goldMid}" stroke-width="4" opacity=".55"/>`);

/** 圆形图标钮：192x192（显示 48x48），墨玉盘配金环。 */
const iconButtonSvg = () => svg(192, 192, `
  <circle cx="100" cy="104" r="86" fill="#20282C" opacity="0.3"/>
  <circle cx="98" cy="101" r="86" fill="#20282C" opacity="0.22"/>
  <circle cx="96" cy="96" r="86" fill="url(#panel)"/>
  <circle cx="96" cy="96" r="86" fill="url(#sheen)"/>
  <circle cx="96" cy="96" r="83.5" fill="none" stroke="url(#rim)" stroke-width="5.5"/>
  <circle cx="96" cy="96" r="83.5" fill="none" stroke="${color.inkLine}" stroke-width="1.8" opacity="0.6"/>
  <circle cx="96" cy="96" r="73" fill="none" stroke="${color.goldMid}" stroke-width="2" opacity="0.36"/>
  <circle cx="96" cy="22" r="4.5" fill="${color.amber}" opacity="0.85"/>
  <circle cx="96" cy="170" r="4.5" fill="${color.amber}" opacity="0.55"/>`);

/** 头像框：304x312（显示 76x78），中心透明，只留金环与墨线。 */
const avatarFrameSvg = () => svg(304, 312, `


  <circle cx="152" cy="156" r="144" fill="none" stroke="url(#rim)" stroke-width="17"/>
  <circle cx="152" cy="156" r="144" fill="none" stroke="${color.inkLine}" stroke-width="1.8" opacity="0.55"/>
  <circle cx="152" cy="156" r="129" fill="none" stroke="${color.goldMid}" stroke-width="2.4" opacity="0.5"/>
  <circle cx="152" cy="156" r="153" fill="none" stroke="${color.inkLine}" stroke-width="1.4" opacity="0.3"/>
  <circle cx="152" cy="4" r="6" fill="${color.amber}" opacity="0.85"/>`);

/** 愿力图标：128x128（显示 32x32），松烟绿灵珠配琥珀星点。 */
const wishSvg = () => `
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="orb" cx="0.38" cy="0.32" r="0.78">
      <stop offset="0" stop-color="#EAF6EF"/>
      <stop offset="0.38" stop-color="#9CC4B6"/>
      <stop offset="0.78" stop-color="#5E8C82"/>
      <stop offset="1" stop-color="#3D6159"/>
    </radialGradient>
    <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0.55" stop-color="#F5D9A8" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#F5D9A8" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="64" cy="64" r="62" fill="url(#halo)"/>
  <circle cx="64" cy="66" r="50" fill="url(#orb)" stroke="#2C3F3B" stroke-width="1.6" stroke-opacity="0.45"/>
  <path d="M34 52 C46 34 70 30 84 40" fill="none" stroke="#FFFFFF" stroke-width="7"
        stroke-linecap="round" opacity="0.5"/>
  <path d="M38 84 C50 96 70 98 84 90" fill="none" stroke="#2F4A44" stroke-width="5"
        stroke-linecap="round" opacity="0.28"/>
  <circle cx="92" cy="34" r="7" fill="${color.amber}" opacity="0.92"/>
  <circle cx="92" cy="34" r="12" fill="none" stroke="${color.amber}" stroke-width="1.6" opacity="0.4"/>
</svg>`;

/** 设置齿轮：120x120（显示 28x28），金色齿轮压深色盘，小尺寸也认得出。 */
const settingsSvg = () => {
    const teeth = 8, outer = 52, inner = 38, hub = 15;
    const points = [];
    for (let index = 0; index < teeth * 2; index += 1) {
        const angle = (Math.PI / teeth) * index - Math.PI / 2;
        const radius = index % 2 === 0 ? outer : inner;
        points.push(`${(60 + Math.cos(angle) * radius).toFixed(1)} ${(60 + Math.sin(angle) * radius).toFixed(1)}`);
    }
    // 齿顶做成圆角：在每段折点之间用二次曲线过渡，避免小尺寸显示成锯齿。
    const shape = points.map((point, index) => {
        const next = points[(index + 1) % points.length];
        const [x1, y1] = point.split(" "), [x2, y2] = next.split(" ");
        return `${index === 0 ? `M${point}` : ""}Q${((+x1 + +x2) / 2).toFixed(1)} ${((+y1 + +y2) / 2).toFixed(1)} ${next}`;
    }).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
  <defs>
    <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F3DEB2"/>
      <stop offset="0.5" stop-color="#CFAC72"/>
      <stop offset="1" stop-color="#9C7B4B"/>
    </linearGradient>
  </defs>
  <path d="${shape}" fill="url(#metal)" stroke="#3A2F1E" stroke-width="1.8" stroke-opacity="0.5"/>
  <circle cx="60" cy="60" r="${hub + 9}" fill="none" stroke="#172024" stroke-width="2" stroke-opacity="0.5"/>
  <circle cx="60" cy="60" r="${hub}" fill="#3A464E" stroke="#E4C88F" stroke-width="3"/>
</svg>`;
};

/** 写 PNG 并按 IDE 规格维护 .meta：uuid 不变，仅新图写入导入参数。 */
const writeTexture = async (name, markup, width, height) => {
    const file = path.join(atlas, `${name}.png`);
    const buffer = await sharp(Buffer.from(markup)).resize(width, height).png().toBuffer();
    fs.writeFileSync(file, buffer);
    const metaPath = `${file}.meta`;
    if (fs.existsSync(metaPath)) return;
    const meta = { uuid: randomUUID() };
    meta.importer = { textureType: 2, sRGB: true, premultiplyAlpha: true, generateMipmap: false };
    fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
    console.log(`已重绘 ${name}.png ${width}x${height}`);
};

/** 预制体同步：文字改用浅象牙色与琥珀数值，调整顶栏留白与名牌位置。 */
const patchPrefab = () => {
    const data = JSON.parse(fs.readFileSync(prefabPath, "utf8"));
    const styles = {
        txt_player_name: { color: color.ivory, fontSize: 21, y: 9 },
        txt_player_realm: { color: color.muted, fontSize: 13, y: 37 },
        txt_wish_label: { color: color.muted, fontSize: 15, x: 49, y: 10, width: 36, height: 28 },
        txt_wish_amount: { color: color.amberText, fontSize: 21, x: 92, width: 96 },
        img_wish: { x: 13 },
        img_realm_plate: { src: "ui/atlas/module/lobby/realm-nameplate.png" },
        txt_alchemy: { color: color.ivory },
        txt_forge: { color: color.ivory },
        txt_talisman: { color: color.ivory },
        txt_warehouse: { color: color.ivory },
        txt_market: { color: color.ivory },
        txt_realm: { color: color.ivory },
        txt_compendium: { color: color.ivory },
    };
    const seen = new Set();
    const visit = node => {
        if (node && typeof node === "object") {
            const style = node.name && styles[node.name];
            if (style) {
                Object.assign(node, style);
                seen.add(node.name);
            }
            (node._$child || []).forEach(visit);
        }
    };
    visit(data);
    const missing = Object.keys(styles).filter(name => !seen.has(name));
    if (missing.length) throw new Error(`大厅预制体缺少节点：${missing.join(",")}`);
    fs.writeFileSync(prefabPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    console.log("大厅预制体文字配色已同步");
};

(async () => {
    fs.mkdirSync(atlas, { recursive: true });
    await writeTexture("facility-nameplate", nameplateSvg(), 152, 40);
    await writeTexture("realm-nameplate", nameplateSvg(true), 152, 40);
    await writeTexture("player-info-strip", playerStripSvg(), 808, 216);
    await writeTexture("currency-strip", currencyStripSvg(), 832, 192);
    await writeTexture("icon-button", iconButtonSvg(), 192, 192);
    await writeTexture("avatar-frame", avatarFrameSvg(), 304, 312);
    await writeTexture("wish", wishSvg(), 128, 128);
    await writeTexture("settings", settingsSvg(), 120, 120);
    patchPrefab();
})().catch(error => { console.error(error); process.exitCode = 1; });
