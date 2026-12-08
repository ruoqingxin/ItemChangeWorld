/**
 * 战斗卡片立绘与背景资源准备。
 * 源图位于 art/reference/battle/，属于设计参考稿；本脚本把定版素材按运行时尺寸
 * 压缩后拷入 assets/ui/texture/skillBattle/cards/。
 * .meta 一律由 LayaAirIDE 在导入资源时自动生成，脚本不创建、不修改；
 * EditorSettings.textureType 为 2，IDE 会写入正确的精灵纹理与预乘透明设置。
 */
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const sourceDir = path.join(root, "art", "reference", "battle");
const targetDir = path.join(root, "assets", "ui", "texture", "skillBattle", "cards");

/** 立绘按卡片实际显示高度的 2 倍左右保留，避免放大失真又不浪费体积。 */
const jobs = [
    { from: "battle-player.png", to: "card-player.png", height: 680 },
    { from: "battle-enemy-spear.png", to: "card-enemy-spear.png", height: 460 },
    { from: "battle-enemy-guard.png", to: "card-enemy-guard.png", height: 460 },
    { from: "battle-enemy-mage.png", to: "card-enemy-mage.png", height: 460 },
    { from: "battle-bg-warm.png", to: "battle-bg-warm.png", height: 720 },
];

/** 行动顺序条用 64px 圆形头像：取立绘上半身裁成圆，避免运行时遮罩裁切。 */
async function buildAvatar(source, target) {
    const meta = await sharp(source, { limitInputPixels: false }).metadata();
    const head = Math.max(1, Math.round(meta.height * 0.34));
    const cropped = await sharp(source, { limitInputPixels: false })
        .extract({ left: 0, top: 0, width: meta.width, height: head })
        .resize(64, 64, { fit: "cover", position: "top" })
        .png().toBuffer();
    const mask = Buffer.from('<svg width="64" height="64"><circle cx="32" cy="32" r="31" fill="#fff"/></svg>');
    await sharp(cropped).composite([{ input: mask, blend: "dest-in" }]).png().toFile(target);
}

async function main() {
    fs.mkdirSync(targetDir, { recursive: true });
    for (const job of jobs) {
        const source = path.join(sourceDir, job.from);
        const target = path.join(targetDir, job.to);
        const image = sharp(source, { limitInputPixels: false });
        const options = { fit: "inside", withoutEnlargement: false };
        if (job.to.startsWith("battle-bg")) {
            // 背景是不透明场景图，用调色板压缩；立绘保留透明通道与渐变。
            await image.resize({ height: job.height, ...options })
                .png({ palette: true, quality: 92, effort: 8, compressionLevel: 9 })
                .toFile(target);
        } else {
            await image.resize({ height: job.height, ...options })
                .png({ compressionLevel: 9, effort: 9 })
                .toFile(target);
        }
        const size = (fs.statSync(target).size / 1024).toFixed(0);
        console.log(`${job.to}  ${size} KB`);
    }
    for (const job of jobs.filter(item => item.to.startsWith("card-"))) {
        const avatar = job.to.replace("card-", "avatar-");
        await buildAvatar(path.join(sourceDir, job.from), path.join(targetDir, avatar));
        console.log(`${avatar}  圆形头像`);
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
