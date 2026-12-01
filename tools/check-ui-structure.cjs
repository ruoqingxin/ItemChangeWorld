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

function readPrefabInfo(file) {
    let data;
    try {
        data = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
        errors.push(`${relative(file)} 不是可解析的 Laya 预制体 JSON：${error.message}`);
        return { rootType: null, names: new Set(), listNames: new Set(), hasMapper: false };
    }
    const namesById = new Map();
    const lists = new Set();
    let rootType = null;
    function visit(node, isRoot = false) {
        if (!node || typeof node !== "object") return;
        if (node._$id && typeof node.name === "string") namesById.set(node._$id, node.name);
        if (node.name && /^list_/.test(node.name)) lists.add(node.name);
        if (isRoot) rootType = node._$type;
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach((item) => visit(item));
            else if (value && typeof value === "object") visit(value);
        }
    }
    visit(data, true);
    const mapper = Array.isArray(data._$comp) ? data._$comp.find((component) => component && component.elements) : null;
    const mappedNames = new Set((mapper?.elements || []).map((ref) => namesById.get(ref?._$ref)).filter(Boolean));
    return { rootType, names: mappedNames, listNames: lists, hasMapper: Boolean(mapper) };
}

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
    const prefabInfo = readPrefabInfo(file);
    if (!name.endsWith("Item")) {
        if (prefabInfo.rootType !== "GWidget") errors.push(`${rel} 根节点类型必须是 GWidget，当前为 ${prefabInfo.rootType || "未知"}`);
        if (!prefabInfo.hasMapper) errors.push(`${rel} 缺少 ElementMapper 组件`);
    }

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
    for (const match of source.matchAll(/\bgetElement(?:<[^>]+>)?\(\s*["']([^"']+)["']/g)) {
        if (!prefabInfo.names.has(match[1])) errors.push(`${expected} 使用了未在 ElementMapper 绑定的节点 ${match[1]}`);
    }
    for (const match of source.matchAll(/\bgetList(?:<[^>]+>)?\(\s*["']([^"']+)["']/g)) {
        if (!prefabInfo.names.has(match[1])) errors.push(`${expected} 使用了未在 ElementMapper 绑定的列表 ${match[1]}`);
        if (!prefabInfo.listNames.has(match[1])) errors.push(`${expected} 绑定的列表 ${match[1]} 在预制体中不存在`);
    }
    const listVariables = [...source.matchAll(/(?:const|let|private\s+\w+\s*:\s*[^=]+)\s+(\w+)\s*=\s*(?:this\.elems\.getList|this\.elems\.getList<[^>]+>)\s*\(/g)].map((match) => match[1]);
    for (const variable of listVariables) {
        const firstArray = source.search(new RegExp(`\\b${variable}\\.array\\s*=`));
        if (firstArray < 0) continue;
        const init = source.slice(0, firstArray);
        if (!new RegExp(`\\b${variable}\\.itemCtrl\\s*=`).test(init)) errors.push(`${expected} 的列表 ${variable} 在首次赋值 array 前未设置 itemCtrl`);
        if (!new RegExp(`\\b${variable}\\.isVirtual\\s*=`).test(init)) errors.push(`${expected} 的列表 ${variable} 在首次赋值 array 前未设置 isVirtual`);
        if (!new RegExp(`\\b${variable}\\.rootNode\\.itemTemplate\\s*=`).test(init)) errors.push(`${expected} 的列表 ${variable} 在首次赋值 array 前未设置 itemTemplate`);
        if (/\.setClickListener\s*\(/.test(source) && !new RegExp(`\\b${variable}\\.setClickListener\\s*\\(`).test(init) && source.includes(`${variable}.setClickListener`)) {
            errors.push(`${expected} 的列表 ${variable} 在首次赋值 array 前未设置点击回调`);
        }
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
    if (file.includes("/view/") && /export\s+class\s+(BattleSpineActor|BattleUISkin)\b/.test(source)) {
        errors.push(`${file} 的渲染/皮肤辅助类不应放在 view 目录`);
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
