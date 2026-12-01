const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sourceRoot = path.join(root, "src", "script", "module");
const prefabRoot = path.join(root, "assets", "ui", "prefab", "module");

function walk(directory, extension) {
    if (!fs.existsSync(directory)) return [];
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(directory, entry.name);
        return entry.isDirectory() ? walk(file, extension) : file.endsWith(extension) ? [file] : [];
    });
}

function relative(file) {
    return path.relative(root, file).replaceAll("\\", "/");
}

const errors = [];
const warnings = [];
const prefabs = walk(prefabRoot, ".lh");
const scripts = walk(sourceRoot, ".ts");
const scriptText = new Map(scripts.map((file) => [relative(file), fs.readFileSync(file, "utf8")]));

for (const file of prefabs) {
    const rel = relative(file);
    const prefabSource = fs.readFileSync(file, "utf8");
    if (prefabSource.includes("testPanel") || prefabSource.includes("TestSkin") || prefabSource.includes("test_skin")) {
        errors.push(`${rel} 仍包含已废弃的测试界面命名`);
    }
    const parts = rel.split("/");
    const moduleName = parts[parts.indexOf("module") + 1];
    const name = path.basename(file, ".lh");
    if (!moduleName || !name) continue;

    // 列表项由 ListItemCtrl 控制，不要求单独的 View 类。
    if (name.endsWith("Item")) continue;

    const expected = `src/script/module/${moduleName}/view/${name}.ts`;
    if (!scriptText.has(expected)) {
        errors.push(`${rel} 缺少同名界面脚本 ${expected}`);
        continue;
    }

    const source = scriptText.get(expected);
    if (!new RegExp(`export\\s+class\\s+${name}\\b`).test(source)) {
        errors.push(`${expected} 未导出与预制体同名的界面类 ${name}`);
    }
    for (const method of ["onConstruct", "onOpen", "onClose"]) {
        if (!new RegExp(`\\b${method}\\s*\\(`).test(source)) {
            errors.push(`${expected} 缺少 UI 生命周期 ${method}`);
        }
    }
    if (!source.includes("extends UIBaseView")) {
        errors.push(`${expected} 未继承 UIBaseView`);
    }
    const expectedPath = `ui/prefab/module/${moduleName}/${name}.lh`;
    if (!source.includes(`get path(): string { return "${expectedPath}"; }`)) {
        errors.push(`${expected} 的 path 未指向 ${expectedPath}`);
    }
}

for (const [file, source] of scriptText) {
    if (file.includes("/view/") && /getChildByName|getChildAt|getChildByPath/.test(source)) {
        errors.push(`${file} 的 View 仍直接查找子节点，应在 onConstruct 中通过 ElementMapper 绑定`);
    }
    if (file.includes("/view/") && /from ["'][^"']*ConfigUtil["']/.test(source)) {
        errors.push(`${file} 的 View 直接读取 ConfigUtil，应由管理器或配置访问层提供数据`);
    }
    if (file.includes("/view/") && /window\.localStorage/.test(source)) {
        errors.push(`${file} 的 View 直接操作 localStorage，应由存档或设置服务处理`);
    }
    if (source.includes("testPanel") || source.includes("TestSkin") || source.includes("test_skin")) {
        errors.push(`${file} 仍包含已废弃的测试界面命名`);
    }
    if (file.includes("/view/") && /class\s+\w+Panel\b/.test(source)) {
        errors.push(`${file} 仍在 view 目录声明 Panel 业务控制器`);
    }
}

const legacyPaths = [
    "src/script/module/testPanel",
    "assets/ui/prefab/module/testPanel",
];
for (const legacy of legacyPaths) {
    if (fs.existsSync(path.join(root, legacy))) warnings.push(`旧目录仍存在：${legacy}`);
}

console.log(`UI 预制体：${prefabs.length}；模块脚本：${scripts.length}`);
for (const warning of warnings) console.warn(`警告：${warning}`);
if (errors.length) {
    for (const error of errors) console.error(`错误：${error}`);
    process.exitCode = 1;
} else {
    console.log("UI 结构检查通过。");
}
