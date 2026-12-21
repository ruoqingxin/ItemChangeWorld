// 行囊 / 坊市背包区的未解锁格：静态背景格改用独立的 cell-locked.png（压暗 + 居中淡锁），
// 列表生成的已解锁格仍用 cell.png；两处预制体的 img_bag_bg_* 一并改为引用新图。
// 可重复执行：PNG 每次重绘，.meta 仅在缺失时首写，已有 uuid 不覆盖。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'assets', 'ui', 'atlas', 'module', 'warehouse', 'graphite');
const TARGET = path.join(DIR, 'cell-locked.png');
const META = TARGET + '.meta';
const PREFABS = [
    path.join(ROOT, 'assets', 'ui', 'prefab', 'module', 'inventory', 'SkillBattleInventoryView.lh'),
    path.join(ROOT, 'assets', 'ui', 'prefab', 'module', 'market', 'MarketView.lh'),
];

async function buildTexture() {
    const { data, info } = await sharp(path.join(DIR, 'cell.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const ch = info.channels, w = info.width, h = info.height;
    // 底图压暗到 58%，保留透明圆角与原边框走势，形成“凹槽”观感；与普通格拉开明度差。
    for (let i = 0; i < data.length; i += ch)
        for (let k = 0; k < 3; k++) data[i + k] = Math.round(data[i + k] * 0.58);
    const base = await sharp(Buffer.from(data), { raw: { width: w, height: h, channels: ch } }).png().toBuffer();
    // 居中放一枚 18×18 的淡锁：略微染成暖灰铜、透明度 0.42，暗底上清楚但不抢已解锁格。
    const lock = await sharp(path.join(DIR, 'lock.png')).resize(18, 18).ensureAlpha();
    const { data: ldata, info: linfo } = await lock.raw().toBuffer({ resolveWithObject: true });
    const lc = linfo.channels;
    for (let i = 0; i < ldata.length; i += lc) {
        ldata[i] = Math.round(ldata[i] * 0.72 + 150 * 0.28);
        ldata[i + 1] = Math.round(ldata[i + 1] * 0.72 + 135 * 0.28);
        ldata[i + 2] = Math.round(ldata[i + 2] * 0.72 + 118 * 0.28);
        ldata[i + 3] = Math.round(ldata[i + 3] * 0.42);
    }
    const lockOut = await sharp(Buffer.from(ldata), { raw: { width: 18, height: 18, channels: lc } }).png().toBuffer();
    const png = await sharp(base).composite([{ input: lockOut, left: (w - 18) >> 1, top: (h - 18) >> 1 }])
        .png({ compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(TARGET, png);
    if (!fs.existsSync(META)) {
        // 与同目录 cell.png.meta 同格式；仅首次写入，已有 uuid 不覆盖。
        fs.writeFileSync(META, JSON.stringify({
            uuid: crypto.randomUUID(),
            importer: {
                textureType: 2, sRGB: true, premultiplyAlpha: true, generateMipmap: false,
                sizeGrid: [4, 4, 4, 4, 0],
            },
        }, null, 2) + '\n');
        console.log('meta created:', path.relative(ROOT, META));
    }
    console.log('texture written:', path.relative(ROOT, TARGET), png.length, 'bytes');
}

function patchPrefab(file) {
    const source = fs.readFileSync(file, 'utf8');
    const pattern = /("name":\s*"img_bag_bg_\d+"[\s\S]{0,220}?"src":\s*"ui\/atlas\/module\/warehouse\/graphite\/)cell\.png"/g;
    let changed = 0;
    const next = source.replace(pattern, (_, head) => { changed++; return `${head}cell-locked.png"`; });
    if (changed) fs.writeFileSync(file, next);
    const total = (next.match(/"name":\s*"img_bag_bg_\d+"/g) || []).length;
    console.log(path.relative(ROOT, file), `patched ${changed} / ${total}`);
    return changed;
}

(async () => {
    await buildTexture();
    for (const file of PREFABS) patchPrefab(file);
})();
