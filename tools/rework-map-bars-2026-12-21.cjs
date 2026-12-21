// 地图 HUD 四条进度条（生命 / 灵力 / 体力 / 负重）填充图重绘。
// 旧图上半截是半透明高光、下半截才是不透明色，横向裁切后像“只装了半管”；
// 这里改成整条不透明的竖向渐变，圆角与 map-bar-track 对齐，尺寸仍为 128×20，不改文件名与 .meta。
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const DIR = path.join(__dirname, '..', 'assets', 'ui', 'atlas', 'module', 'expedition', 'handpainted');
const WIDTH = 128, HEIGHT = 20, RADIUS = 4;

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');

// mid 为原图下半截的实际颜色，保持色相不变；上端略提亮、下端略压暗，做出厚度但不抢文字。
const BARS = {
    hp: [148, 172, 152],
    mp: [187, 161, 133],
    stamina: [225, 176, 124],
    weight: [173, 152, 127],
};
const LIGHT = [255, 248, 236], DARK = [46, 34, 24];

function svg(mid) {
    const top = hex(mix(mid, LIGHT, 0.16));
    const bottom = hex(mix(mid, DARK, 0.14));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${top}"/>
      <stop offset="0.55" stop-color="${hex(mid)}"/>
      <stop offset="1" stop-color="${bottom}"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" rx="${RADIUS}" ry="${RADIUS}" fill="url(#fill)"/>
  <rect x="1.5" y="1.2" width="${WIDTH - 3}" height="3" rx="1.5" ry="1.5" fill="#fffaf0" opacity="0.16"/>
</svg>`;
}

(async () => {
    for (const [key, mid] of Object.entries(BARS)) {
        const file = path.join(DIR, `map-bar-${key}.png`);
        const before = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
        const png = await sharp(Buffer.from(svg(mid))).png({ compressionLevel: 9 }).toBuffer();
        fs.writeFileSync(file, png);
        console.log(`map-bar-${key}.png`, png.length, 'bytes', before ? '(meta 未动)' : '');
    }
})();
