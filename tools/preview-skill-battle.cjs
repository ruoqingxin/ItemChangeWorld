const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const ide = process.env.LAYA_IDE_RESOURCES || [
    path.join(process.env.ProgramFiles || "C:/Program Files", "LayaAirIDE/resources"),
    path.join(process.env.LOCALAPPDATA || "", "Programs/LayaAirIDE/resources"),
].find(candidate => fs.existsSync(path.join(candidate, "node_modules/esbuild")));
if (!ide) throw new Error("LayaAirIDE resources not found. Set LAYA_IDE_RESOURCES.");
const esbuild = require(path.join(ide, "node_modules/esbuild"));
const port = Number(process.env.PORT || 18095);
const { createPrefabResolver } = require("./ui-prefab.cjs");
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>末法寻仙 · 战斗</title><style>html,body{margin:0;width:100%;height:100%;background:#111613;overflow:hidden;font-family:Arial,"Microsoft YaHei",sans-serif}</style>
</head><body><script src="/libs/laya.core.js"></script><script src="/libs/laya.webgl_2D.js"></script>
<script src="/libs/laya.ui2.js"></script><script src="/libs/spine-core-3.8.js"></script><script src="/libs/laya.spine.js"></script><script src="/jslib/asgard.js"></script><script src="/preview.js"></script></body></html>`;
// 独立浏览器预览不经过 IDE，沿用项目设置中的默认字体引用。
const fontRef = JSON.parse(fs.readFileSync(path.join(root, "settings/PlayerSettings.json"), "utf8"))["2D"].defaultFont;
const fontDir = path.join(root, "assets/ttf");
const fontMeta = fs.readdirSync(fontDir).find(file => file.endsWith(".ttf.meta") &&
    `res://${JSON.parse(fs.readFileSync(path.join(fontDir, file), "utf8")).uuid}` === fontRef);
if (!fontMeta) throw new Error(`项目默认字体未找到：${fontRef}`);
const types = { ".js": "application/javascript", ".bin": "application/octet-stream", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf" };
http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://localhost:${port}`).pathname;
        if (url === "/favicon.ico") { res.writeHead(204).end(); return; }
        if (url === "/") {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(html);
            return;
        }
        if (url === "/ui-prefab-uuids.json") {
            res.setHeader("Content-Type", "application/json");
            res.setHeader("Cache-Control", "no-store");
            res.end(JSON.stringify(Object.fromEntries(createPrefabResolver().uuids)));
            return;
        }
        if (url === "/preview.js") {
            const result = await esbuild.build({
                entryPoints: [path.join(__dirname, "preview-skill-battle.ts")],
                define: { PROJECT_DEFAULT_FONT: JSON.stringify("ttf/" + fontMeta.slice(0, -5)) },
                bundle: true, write: false, format: "iife", target: "es2020",
                tsconfig: path.join(root, "tsconfig.json"),
            });
            res.setHeader("Content-Type", "application/javascript");
            res.setHeader("Cache-Control", "no-store");
            res.end(result.outputFiles[0].contents);
            return;
        }
        const base = url.startsWith("/libs/") ? path.join(ide, "engine/libs") : path.join(root, "assets");
        const relative = url.startsWith("/libs/") ? url.slice(6) : url.slice(1);
        const file = path.resolve(base, relative);
        if (!file.startsWith(path.resolve(base) + path.sep)) { res.writeHead(403).end(); return; }
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
        res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
        res.end(fs.readFileSync(file));
    } catch (error) {
        console.error(error.message);
        res.writeHead(500).end(error.message);
    }
}).listen(port, "127.0.0.1", () => console.log(`Skill battle preview: http://127.0.0.1:${port}`));
