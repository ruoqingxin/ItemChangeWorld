/**
 * 符箓实机战斗平衡模拟（直接驱动 RealmEngine 的真实结算）。
 *
 * 用法：
 *   node tools/realm-balance-sim.cjs [buildDir] [--json out.json] [--md out.md]
 *
 * 内容：
 *   1. 配装 × 敌人矩阵（普通/精英/首领，含随机修士多 seed 胜率）；
 *   2. 高生命首领扫描（测试百分比伤害与符匣耗尽后的下限）；
 *   3. 连续多场战斗（同一符匣不补给，测资源消耗与支撑场次）。
 */
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const buildArg = args.find(arg => !arg.startsWith("--") && fs.existsSync(path.resolve(arg)) && fs.statSync(path.resolve(arg)).isDirectory());
const build = buildArg ? path.resolve(buildArg) : path.join(root, "bin/gameplay-tests");
const fixture = require("./config-fixture.cjs");
const engine = require(path.join(build, "script/module/skillBattle/realm/RealmEngine.js"));
const catalog = require(path.join(build, "script/module/skillBattle/realm/RealmCatalog.js"));
catalog.loadRealmCatalog(fixture.tables);

const { createRealmBattle, stepRealmBattle, castAllowed, freezeAllowed } = engine;
const { round2 } = require(path.join(build, "script/module/skillBattle/realm/RealmTypes.js"));

/** 方案 B：符匣单格同种堆叠上限（与 InventoryRules.talismanCarryCap 一致）。 */
const CAP = { F: 6, L: 5, X: 4, D: 3, T: 2, S: 1 };
const TIER = { F: "凡", L: "灵", X: "玄", D: "地", T: "天", S: "仙" };

/**
 * 各阶代表符匣：5 格，每格一种符并塞满该阶单格上限。
 * 仙阶每战仅能成功发动一次，故单列「全仙」作规则边界，实战用「天+仙」。
 */
const LOADOUTS = {
    "无符": [],
    "全凡": ["F019", "F022", "F009", "F027", "F033"],
    "全灵": ["L001", "L016", "L018", "L009", "L013"],
    "全玄": ["X001", "X013", "X021", "X012", "X007"],
    "全地": ["D001", "D015", "D010", "D013", "D004"],
    "全天": ["T001", "T002", "T004", "T009", "T013"],
    "天+仙": ["T001", "T002", "T004", "T013", "S001"],
    "全仙": ["S001", "S002", "S004", "S008", "S009"],
    "六阶混搭": ["F019", "L001", "X001", "D001", "T001"],
};
const ENEMIES_ALL = ["M001", "M003", "M004", "M007", "M008", "E001", "E002", "E003", "E004", "E005", "E006", "B001", "B002", "B003"];
const ENEMIES_CORE = ["M001", "M007", "E001", "E003", "B001", "B002", "B003"];
const RANDOM_SEEDS = 8;
const TARGET_SECONDS = { normal: [10, 20], elite: [25, 40], boss: [45, 75] };

function slotsOf(ids, counts) {
    const slots = ids.map((id, i) => ({ talismanId: id, count: counts ? counts[i] : CAP[id[0]], core: true, revealed: true }));
    while (slots.length < 5) slots.push(null);
    return slots.slice(0, 5);
}
function sumShield(unit) {
    return unit.shields.reduce((sum, row) => sum + row.amount, 0);
}

/** 早置类效果优先到位；其余按 急救 > 护盾 > 攻伐/增益 > 减益控制 > 特殊 的固定顺序。 */
const SETUP_KINDS = new Set([
    "longevity", "jianmu", "twinMerge", "hone", "banner", "beacon", "drum", "chargeEdge", "honeEdge",
    "dynamicArmor", "parry", "reflect", "cocoon", "stake", "buzhou", "xuanwuWard", "rootBarrier", "ridgeGuard",
]);
function scoreSlot(state, def) {
    const p = state.player;
    const hpRatio = p.maxHp > 0 ? p.hp / p.maxHp : 0;
    const shield = sumShield(p);
    if (SETUP_KINDS.has(def.kind)) return 900;
    if (def.role === "治愈") {
        if (hpRatio <= 0.55) return 1000;
        if (hpRatio <= 0.8) return 350;
        return 2;
    }
    if (def.role === "护身") return shield < p.maxHp * 0.3 ? 800 : 180;
    if (def.role === "增益") return 520;
    if (def.role === "控制" || def.role === "减益") return 480;
    if (def.role === "攻伐") return 500;
    return 420;
}
function chooseCast(state) {
    if (state.result) return null;
    if (state.freeze) {
        if (state.freeze.side !== "player") return null;
        let best = null;
        for (let i = 0; i < 5; i += 1) {
            if (!freezeAllowed(state, "player", i).ok) continue;
            const bound = state.player.slots[i];
            const def = bound ? catalog.talismanById(bound.talismanId) : null;
            const score = def ? scoreSlot(state, def) : 0;
            if (!best || score > best.score) best = { slot: i, score };
        }
        return best ? best.slot : -1;
    }
    let best = null;
    for (let i = 0; i < 5; i += 1) {
        if (!castAllowed(state, "player", i).ok) continue;
        const bound = state.player.slots[i];
        if (!bound) continue;
        const def = catalog.talismanById(bound.talismanId);
        const score = scoreSlot(state, def);
        if (!best || score > best.score) best = { slot: i, score };
    }
    return best ? best.slot : null;
}

/** 打一场；counts 为各槽初始张数（缺省按上限）。返回结果与战后各槽剩余。 */
function simulate(ids, enemyId, options = {}) {
    const counts = options.counts ?? ids.map(id => CAP[id[0]]);
    const state = createRealmBattle({
        seed: options.seed ?? 1,
        player: { slots: slotsOf(ids, counts) },
        enemy: { templateId: enemyId, ...(options.enemy || {}) },
        autoEnemy: true,
    });
    const maxSteps = options.maxSteps ?? 14000;
    while (!state.result && state.stepIndex < maxSteps) {
        const slot = chooseCast(state);
        if (slot !== null && slot !== undefined) {
            state.commands.push({ at: state.stepIndex / 100, side: "player", type: "cast", slot, used: false });
        }
        stepRealmBattle(state);
    }
    const after = ids.map((_, i) => (state.player.slots[i] && state.player.slots[i].count > 0 ? state.player.slots[i].count : 0));
    const used = counts.map((n, i) => Math.max(0, n - after[i]));
    return {
        result: state.result || "timeout",
        time: round2(state.stepIndex / 100),
        playerHpPct: round2(state.player.hp / Math.max(1, state.player.maxHp) * 100),
        enemyHpPct: round2(state.enemy.hp / Math.max(1, state.enemy.maxHp) * 100),
        casts: state.player.castCount,
        usedTotal: used.reduce((a, b) => a + b, 0),
        usedBy: Object.fromEntries(ids.map((id, i) => [id, used[i]])),
        after,
    };
}

function isRandomEnemy(id) {
    const e = catalog.enemyById(id);
    return !!(e.cultivator || id === "B003");
}

function simulateGroup(ids, enemyId, options = {}) {
    const enemy = catalog.enemyById(enemyId);
    const runs = [];
    const n = isRandomEnemy(enemyId) ? (options.seeds ?? RANDOM_SEEDS) : 1;
    for (let seed = 1; seed <= n; seed += 1) {
        runs.push(simulate(ids, enemyId, { ...options, seed }));
    }
    const avg = key => runs.reduce((sum, r) => sum + r[key], 0) / runs.length;
    return {
        enemyId, enemyName: enemy.name, rank: enemy.rank, runs: n,
        wins: runs.filter(r => r.result === "kill" || r.result === "repel").length,
        winRate: round2(runs.filter(r => r.result === "kill" || r.result === "repel").length / n * 100),
        deaths: runs.filter(r => r.result === "death").length,
        timeouts: runs.filter(r => r.result === "timeout").length,
        avgTime: round2(avg("time")),
        avgPlayerHpPct: round2(avg("playerHpPct")),
        avgCasts: round2(avg("casts")),
        avgUsed: round2(avg("usedTotal")),
        details: runs,
    };
}

/** 连续多场：同一符匣不补给，直到团灭、符尽或打满场次。 */
function simulateSeries(ids, enemyId, maxBattles = 10) {
    let counts = ids.map(id => CAP[id[0]]);
    const battles = [];
    for (let index = 0; index < maxBattles; index += 1) {
        if (counts.every(n => n <= 0)) break;
        const r = simulate(ids, enemyId, { counts });
        battles.push({ index: index + 1, result: r.result, time: r.time, used: r.usedTotal, hpLeft: r.playerHpPct, remaining: r.after.reduce((a, b) => a + b, 0) });
        counts = r.after;
        if (r.result !== "kill" && r.result !== "repel") break;
    }
    const wins = battles.filter(b => b.result === "kill" || b.result === "repel").length;
    const totalUsed = battles.reduce((sum, b) => sum + b.used, 0);
    return { enemyId, enemyName: catalog.enemyById(enemyId).name, battles, wins, totalUsed, avgUsed: battles.length ? round2(totalUsed / battles.length) : 0, totalCap: ids.reduce((sum, id) => sum + CAP[id[0]], 0) };
}

function computeAll() {
    const matrix = {};
    for (const [name, ids] of Object.entries(LOADOUTS)) {
        matrix[name] = {};
        for (const enemyId of ENEMIES_ALL) matrix[name][enemyId] = simulateGroup(ids, enemyId);
    }
    const bossSweep = {};
    for (const name of ["全凡", "全灵", "全玄", "全地", "全天", "天+仙"]) {
        bossSweep[name] = [];
        for (const hp of [800, 1200, 1600, 2000, 2400, 3000, 4000]) {
            const r = simulate(LOADOUTS[name], "B001", { enemy: { base: { hp }, hp } });
            bossSweep[name].push({ hp, result: r.result, time: r.time, playerHpPct: r.playerHpPct, enemyHpPct: r.enemyHpPct, used: r.usedTotal });
        }
    }
    const seriesTargets = {
        "全凡": "B002", "全灵": "B002", "全玄": "B001", "全地": "B001", "全天": "B001", "天+仙": "B001", "六阶混搭": "B001",
    };
    const series = {};
    for (const [name, enemyId] of Object.entries(seriesTargets)) series[name] = simulateSeries(LOADOUTS[name], enemyId, 8);
    return { matrix, bossSweep, series };
}

/* ---------------- Markdown 输出 ---------------- */
const fmtTime = (r) => `${r.winRate}% / ${r.avgTime}s`;
function buildMarkdown(data) {
    const { matrix, bossSweep, series } = data;
    const lines = [];
    lines.push("# 符箓实机战斗平衡模拟报告（2026-12-19）", "");
    lines.push("> 由 `node tools/realm-balance-sim.cjs` 直接驱动 `RealmEngine` 真实结算生成；非纯木桩公式。", "");
    lines.push("## 一、模拟口径", "");
    lines.push("- **角色基线**：`realm_rule` 裸装（生命 240 / 物攻 18 / 护甲 6 / 速度 10 / 灵性 0），术法基准 B=240，零装备、零灵性；未另行假设各阶角色成长。");
    lines.push("- **符匣**：5 格，每格 1 种符并装满该阶单格堆叠上限（方案 B：凡 6 / 灵 5 / 玄 4 / 地 3 / 天 2 / 仙 1）。");
    lines.push("- **玩家策略**：固定启发式（早置增益/护盾优先，生命 ≤55% 急救，其余按攻伐/控制/增益顺序），对各阶一致；每步只出一次施符指令，占公共间隔 1.5 秒。");
    lines.push("- **敌人**：真实配置面板与招式脚本；带修士生成的敌人（M007/M008/E004–E006/B003）取 seed 1–8 的均值/胜率，其余为确定性单场。");
    lines.push("- **目标时长参考**（出自《灵阶符箓设计 V2.0》）：普通 10–20 秒、精英 25–40 秒、首领 45–75 秒。", "");

    lines.push("## 二、配装 × 核心敌人矩阵（胜率 / 平均耗时）", "");
    lines.push("| 配装 | " + ENEMIES_CORE.map(id => `${id} ${catalog.enemyById(id).name}`).join(" | ") + " |");
    lines.push("|---|" + ENEMIES_CORE.map(() => "---").join("|") + "|");
    for (const name of Object.keys(LOADOUTS)) {
        lines.push(`| ${name} | ` + ENEMIES_CORE.map(id => fmtTime(matrix[name][id])).join(" | ") + " |");
    }
    lines.push("", "平均符箓消耗与战后生命（核心敌人）：", "");
    lines.push("| 配装 | " + ENEMIES_CORE.map(id => `${id} 耗符/血%`).join(" | ") + " |");
    lines.push("|---|" + ENEMIES_CORE.map(() => "---").join("|") + "|");
    for (const name of Object.keys(LOADOUTS)) {
        lines.push(`| ${name} | ` + ENEMIES_CORE.map(id => {
            const r = matrix[name][id];
            return `${r.avgUsed} / ${r.avgPlayerHpPct}%`;
        }).join(" | ") + " |");
    }
    lines.push("", "全敌人明细（均以 胜率 / 耗时 / 平均耗符 表示）：", "");
    lines.push("| 配装 | " + ENEMIES_ALL.map(id => id).join(" | ") + " |");
    lines.push("|---|" + ENEMIES_ALL.map(() => "---").join("|") + "|");
    for (const name of Object.keys(LOADOUTS)) {
        lines.push(`| ${name} | ` + ENEMIES_ALL.map(id => {
            const r = matrix[name][id];
            return `${r.winRate}%/${r.avgTime}s/${r.avgUsed}`;
        }).join(" | ") + " |");
    }

    lines.push("", "## 三、高生命首领扫描（B001 撼山妖猿，只放大生命）", "");
    lines.push("| 配装 | " + [800, 1200, 1600, 2000, 2400, 3000, 4000].map(hp => `HP ${hp}`).join(" | ") + " |");
    lines.push("|---|" + [800, 1200, 1600, 2000, 2400, 3000, 4000].map(() => "---").join("|") + "|");
    for (const name of Object.keys(bossSweep)) {
        lines.push(`| ${name} | ` + bossSweep[name].map(r => `${r.result === "kill" ? "胜" : r.result === "death" ? "败" : r.result} ${r.time}s / 耗${r.used}`).join(" | ") + " |");
    }

    lines.push("", "## 四、连续多场战斗（同一符匣不补给）", "");
    lines.push("| 配装 | 对手 | 总携带上限 | 实际场次 | 胜利场次 | 总耗符 | 场均耗符 | 过程（结果/耗时/耗符/余符） |");
    lines.push("|---|---|---|---|---|---|---|---|");
    for (const [name, s] of Object.entries(series)) {
        const trace = s.battles.map(b => `${b.index}:${b.result === "kill" ? "胜" : b.result === "death" ? "败" : "超时"}${b.time}s/-${b.used}/余${b.remaining}`).join("；");
        lines.push(`| ${name} | ${s.enemyId} ${s.enemyName} | ${s.totalCap} | ${s.battles.length} | ${s.wins} | ${s.totalUsed} | ${s.avgUsed} | ${trace} |`);
    }
    lines.push("", "## 五、经济消耗侧折算（按当前回收基价 10 愿力/张）", "");
    const recycle = 10;
    lines.push("| 配装 | 满匣张数 | 满匣回收价 | 核心敌场均耗符 | 折合回收价值/场 | 连续同匣可胜场次 |");
    lines.push("|---|---|---|---|---|---|");
    for (const name of Object.keys(LOADOUTS)) {
        if (!LOADOUTS[name].length) continue;
        const cap = LOADOUTS[name].reduce((sum, id) => sum + CAP[id[0]], 0);
        const coreUsed = ENEMIES_CORE.map(id => matrix[name][id]).filter(r => r.wins > 0);
        const avgUsed = coreUsed.length ? round2(coreUsed.reduce((sum, r) => sum + r.avgUsed, 0) / coreUsed.length) : 0;
        const seriesWins = series[name] ? series[name].wins : "-";
        lines.push(`| ${name} | ${cap} | ${cap * recycle} | ${avgUsed} | ${round2(avgUsed * recycle)} | ${seriesWins} |`);
    }
    lines.push("", "> 说明：经济侧目前 `坊市配置表` 所有商品售价均为 0（未定价），`物品配置表` 138 张符箓回收基价统一为 10 愿力，且尚无制符配方/秘境掉落表，故本报告只给出消耗张数与按回收基价折算的参考值，不能计算真实利润。", "");
    return lines.join("\n");
}

if (require.main === module) {
    const data = computeAll();
    const jsonIdx = args.indexOf("--json");
    if (jsonIdx >= 0 && args[jsonIdx + 1]) fs.writeFileSync(args[jsonIdx + 1], JSON.stringify(data, null, 2));
    const mdIdx = args.indexOf("--md");
    if (mdIdx >= 0 && args[mdIdx + 1]) {
        fs.writeFileSync(args[mdIdx + 1], buildMarkdown(data), "utf8");
        console.log("报告已写入", args[mdIdx + 1]);
    } else {
        console.log(buildMarkdown(data));
    }
}
module.exports = { simulate, simulateGroup, simulateSeries, LOADOUTS, ENEMIES_ALL, ENEMIES_CORE, CAP, slotsOf, computeAll, buildMarkdown };
