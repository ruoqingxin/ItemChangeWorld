/**
 * 新建独立战斗界面 SkillBattleCombatView.lh：只放定版新节点，旧 UI 区域一律不带入。
 * 新节点整棵从 SkillBattleBattleView.lh 的 battleCardArea 提取，避免两处维护同一套节点；
 * 控制器共用的三个语义镜像文本（round / durability / event）放入 mirrorArea 保留。
 * 重复执行幂等：整份重写，ElementMapper 只登记新树里的节点。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = path.resolve(__dirname, "..");
const dir = path.join(root, "assets", "ui", "prefab", "module", "skillBattle");
const source = path.join(dir, "SkillBattleBattleView.lh");
const target = path.join(dir, "SkillBattleCombatView.lh");
const uuid = "c73d9e02-5b18-4a6d-9f31-6e8b2a4d715c";
const newId = () => crypto.randomBytes(16).toString("hex");

const src = JSON.parse(fs.readFileSync(source, "utf8"));
const findByName = name => {
    const find = node => {
        if (!node || typeof node !== "object") return null;
        if (node.name === name) return node;
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) {
                for (const child of value) {
                    const hit = find(child);
                    if (hit) return hit;
                }
            } else if (value && typeof value === "object") {
                const hit = find(value);
                if (hit) return hit;
            }
        }
        return null;
    };
    return find(src);
};

const background = findByName("screenBackground");
const area = findByName("battleCardArea");
if (!background || !area) throw new Error("旧战斗界面缺少 screenBackground 或 battleCardArea");

// 语义镜像：控制器 renderCombat 会写这三个文本，保留原节点对象与 id，绑定依旧成立。
const mirror = ["round", "durability", "event"].map(name => {
    const node = findByName(name);
    if (!node) throw new Error(`旧战斗界面缺少语义镜像节点 ${name}`);
    return node;
});

// 深拷贝时剥掉 relations：旧区域的关联目标已被删除，留着会成为悬空引用。
const clone = node => {
    const copy = JSON.parse(JSON.stringify(node));
    const strip = current => {
        delete current.relations;
        for (const value of Object.values(current)) {
            if (Array.isArray(value)) {
                value.forEach(child => { if (child && typeof child === "object") strip(child); });
            } else if (value && typeof value === "object") strip(value);
        }
    };
    strip(copy);
    return copy;
};

const adapterId = newId();
const children = [
    clone(background),
    clone(area),
    {
        _$id: newId(), _$type: "GWidget", name: "mirrorArea",
        x: 0, y: 0, width: 1280, height: 720, mouseThrough: true,
        _$child: mirror.map(node => ({ ...clone(node), visible: false })),
    },
];

// ElementMapper 只登记结构锚点：区域容器 + 背景。共用预制体的编号实例与内部节点
// 不再逐个绑定，由 SkillBattleCombatView 从父节点递归查找，避免映射表堆满相同节点。
const ANCHORS = new Set([
    "screenBackground", "battleTopArea", "orderAvatarArea", "battleCardArea",
    "tipArea", "pouchArea", "skillArea", "cardNavArea", "optionArea",
    "lockArea", "effectsArea", "mirrorArea",
]);
const ids = new Set();
const nameById = new Map();
const collect = node => {
    if (!node || typeof node !== "object") return;
    if (node._$id) { ids.add(node._$id); nameById.set(node._$id, node.name); }
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(collect);
        else if (value && typeof value === "object") collect(value);
    }
};
children.forEach(collect);

const mapper = src._$comp.find(component => Array.isArray(component.elements));
if (!mapper) throw new Error("旧战斗界面缺少 ElementMapper 组件");
const elements = mapper.elements.filter(entry => {
    const ref = Array.isArray(entry._$ref) ? entry._$ref[0] : entry._$ref;
    return ids.has(ref) && ANCHORS.has(nameById.get(ref));
});

const output = {
    _$ver: 1,
    _$id: newId(),
    _$type: "GWidget",
    name: "SkillBattleCombatView",
    width: 1280,
    height: 720,
    _$comp: [{
        _$type: mapper._$type,
        scriptPath: mapper.scriptPath,
        adapter: { _$ref: adapterId },
        mapperType: mapper.mapperType,
        elements,
    }],
    _$child: [{
        _$id: adapterId,
        _$type: "GWidget",
        name: "adapter",
        x: 0, y: 0, width: 1280, height: 720, mouseThrough: true,
        _$child: children,
    }],
};
fs.writeFileSync(target, `${JSON.stringify(output, null, 2)}\n`);
const meta = `${target}.meta`;
if (!fs.existsSync(meta)) fs.writeFileSync(meta, `${JSON.stringify({ uuid }, null, 2)}\n`);
console.log(`已生成 ${path.relative(root, target)}：${elements.length} 个绑定、纯定版节点`);
