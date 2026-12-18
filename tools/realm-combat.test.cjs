const assert = require("node:assert/strict");
require("./config-fixture.cjs");
const path = require("node:path");
const build = path.resolve(process.argv[2] || path.join(__dirname, "..", "bin/gameplay-tests"));
const engine = require(path.join(build, "script/module/skillBattle/realm/RealmEngine.js"));
const catalog = require(path.join(build, "script/module/skillBattle/realm/RealmCatalog.js"));
const { round2 } = require(path.join(build, "script/module/skillBattle/realm/RealmTypes.js"));
const { runRealmBattle, runUntil, createRealmBattle, stepRealmBattle, currentStats, combineStats, castAllowed, publicCdLeft, skillCdLeft } = engine;

let passed = 0;
function test(name, body) {
    try { body(); passed += 1; }
    catch (error) { console.error(`失败：${name}`); throw error; }
}
function slot(id, count = 1) { return { talismanId: id, count, core: true, revealed: true }; }
function slots(ids, count = 1) { return [0, 1, 2, 3, 4].map(index => ids[index] ? slot(ids[index], count) : null); }
function lifeOf(report, source) {
    return report.events.filter(event => event.sourceId === source).reduce((sum, event) => sum + event.life, 0);
}

test("主表数量、特性池和六套样本面板", () => {
    assert.equal(catalog.TALISMANS.length, 138);
    assert.equal(catalog.GEAR.length, 24);
    assert.equal(catalog.TRAITS.length, 24);
    assert.equal(catalog.ENEMIES.length, 18);
    assert.equal(new Set(catalog.TALISMANS.map(row => row.id)).size, 138);
    const direct = catalog.TALISMANS.filter(row => row.direct);
    assert.equal(direct.length, 50);
    assert.equal(catalog.TALISMANS.filter(row => row.id.startsWith("D")).length, 18);
    assert.equal(catalog.TALISMANS.filter(row => row.id.startsWith("T")).length, 18);
    assert.equal(catalog.TALISMANS.filter(row => row.id.startsWith("S")).length, 12);
    assert.ok(direct.every(row => row.role === "攻伐" && !["F008", "F021"].includes(row.id)));
    for (const gear of catalog.GEAR) {
        assert.equal(new Set(gear.traits).size, 4);
        for (const trait of gear.traits) assert.equal(catalog.TRAITS.find(row => row.id === trait).slot, gear.slot);
    }
    catalog.SAMPLES.forEach((sample, index) => {
        const stats = catalog.residentStats(catalog.NAKED, catalog.sampleGear(index));
        assert.deepEqual([stats.hp, stats.atk, stats.armor, stats.speed, stats.spirit, stats.luck], [...sample.panel]);
    });
    const panels = catalog.enumeratePanels();
    assert.equal(panels.sets, 512);
    assert.equal(panels.unique, 379);
    assert.deepEqual(panels.max, { hp: 350, atk: 32, armor: 25, speed: 19, spirit: 24, luck: 4 });
});

test("T01 纯普攻", () => {
    const report = runRealmBattle({ player: { slots: slots(["F019"], 2) }, enemy: { templateId: "M001" }, autoEnemy: false });
    assert.equal(report.result, "kill");
    assert.equal(report.time, 16);
    assert.equal(round2(report.playerHp), 168.57);
    assert.equal(report.slots[0].count, 2);
    assert.equal(report.events.filter(event => event.note === "attack" && event.from === "player").length, 8);
});

test("T02 0秒火球", () => {
    const report = runRealmBattle({
        player: { slots: slots(["F019"], 2) }, enemy: { templateId: "M001" }, autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }],
    });
    assert.equal(report.result, "kill");
    assert.equal(report.time, 12);
    assert.equal(round2(report.playerHp), 186.43);
    assert.equal(report.slots[0].count, 1);
});

test("T03 0秒和6秒火球", () => {
    const report = runRealmBattle({
        player: { slots: slots(["F019"], 2) }, enemy: { templateId: "M001" }, autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }, { at: 6, type: "cast", slot: 0 }],
    });
    assert.equal(report.result, "kill");
    assert.equal(report.time, 8);
    assert.equal(round2(report.playerHp), 204.29);
    assert.equal(report.slots[0].count, 0);
    assert.equal(report.slots[0].talismanId, "F019");
});

test("T04 爆炎冷却", () => {
    const early = runUntil({ player: { slots: slots(["F022", "F001"]) }, enemy: { templateId: "M001", base: { hp: 5000 }, hp: 5000, freezeAttack: true }, autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }] }, 1.49);
    assert.equal(castAllowed(early, "player", 1).ok, false);
    const ready = runUntil({ player: { slots: slots(["F022", "F001"]) }, enemy: { templateId: "M001", base: { hp: 5000 }, hp: 5000, freezeAttack: true }, autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }] }, 1.5);
    assert.equal(castAllowed(ready, "player", 1).ok, true);
    const hit = runUntil({ player: { slots: slots(["F022"]) }, enemy: { templateId: "M001", base: { hp: 5000, armor: 0 }, hp: 5000, freezeAttack: true }, autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }] }, 2.5);
    assert.ok(hit.events.some(event => event.sourceId === "F022" && event.step === 250 && event.life === 50));
    assert.equal(skillCdLeft(hit.player, "F022"), 3.5);
});

test("交互步进与整场运行共用同一状态", () => {
    const setup = {
        player: { slots: slots(["F022"]) },
        enemy: { templateId: "M001", base: { hp: 500, armor: 0 }, hp: 500, freezeAttack: true },
        autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }],
    };
    const stepped = createRealmBattle(setup);
    for (let i = 0; i < 251; i++) stepRealmBattle(stepped);
    const batch = runUntil(setup, 2.5);
    assert.equal(stepped.stepIndex, batch.stepIndex);
    assert.equal(stepped.player.hp, batch.player.hp);
    assert.equal(stepped.enemy.hp, batch.enemy.hp);
    assert.equal(stepped.player.slots[0].count, batch.player.slots[0].count);
    assert.deepEqual(stepped.events, batch.events);
});

test("T05 迅疾与撤退拒绝", () => {
    const moved = runUntil({
        player: { progress: 0.9, slots: slots(["F035"]) },
        enemy: { templateId: "M001", base: { hp: 5000 }, hp: 5000, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    assert.equal(moved.player.progress, 4000);
    assert.equal(moved.player.slots[0].count, 0);
    assert.ok(moved.events.some(event => event.note === "attack" && event.from === "player"));
    const blocked = runUntil({
        player: { progress: 0.9, slots: slots(["F035"]) },
        enemy: { templateId: "M001", freezeAttack: true }, autoEnemy: false,
        commands: [{ at: 0, type: "retreat" }, { at: 0, type: "cast", slot: 0 }],
    }, 0);
    assert.equal(blocked.player.slots[0].count, 1);
    assert.equal(blocked.player.progress, 7200);
    assert.equal(castAllowed(blocked, "player", 0).reason, "撤退中不能使用该符");
});

test("T06 同属性取极值", () => {
    assert.deepEqual(combineStats({ hp: 100, atk: 32, armor: 0, speed: 10, spirit: 0, luck: 0 }, {
        trait: { atk: 5 }, buffs: [{ stat: "atk", value: 9 }, { stat: "atk", value: 14 }], debuffs: [{ stat: "atk", value: 9 }],
    }).atk, 42);
    assert.deepEqual(combineStats({ hp: 100, atk: 32, armor: 0, speed: 10, spirit: 0, luck: 0 }, {
        trait: { atk: 5 }, buffs: [{ stat: "atk", value: 9 }], debuffs: [{ stat: "atk", value: 9 }],
    }).atk, 37);
    const state = runUntil({
        player: { base: { hp: 500, atk: 32, armor: 0, speed: 0, spirit: 0 }, hp: 500, traits: ["WT04"], diefeng: 5, freezeAttack: true, slots: slots(["F024", "F033"]) },
        enemy: { templateId: "M001", base: { hp: 500 }, hp: 500, freezeAttack: true, slots: slots(["F029"]) },
        autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }, { at: 2, side: "enemy", type: "cast", slot: 0 }],
    }, 2);
    assert.equal(currentStats(state, state.player).atk, 42);
    const later = runUntil({
        player: { base: { hp: 500, atk: 32, armor: 0, speed: 0, spirit: 0 }, hp: 500, traits: ["WT04"], diefeng: 5, freezeAttack: true, slots: slots(["F024", "F033"]) },
        enemy: { templateId: "M001", base: { hp: 500 }, hp: 500, freezeAttack: true, slots: slots(["F029"]) },
        autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }, { at: 2, side: "enemy", type: "cast", slot: 0 }],
    }, 8.01);
    assert.equal(currentStats(later, later.player).atk, 37);
});

test("T07 强攻覆盖到期当步", () => {
    const state = runUntil({
        player: { slots: slots(["F033"]) },
        enemy: { templateId: "M001", base: { hp: 5000, armor: 0 }, hp: 5000, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 12);
    const at = step => state.events.find(event => event.note === "attack" && event.from === "player" && event.step === step);
    assert.equal(at(1000).raw, 27);
    assert.equal(at(1200).raw, 18);
});

test("T08 解毒取消末跳", () => {
    const state = runUntil({
        player: { base: { hp: 500, armor: 0 }, hp: 500, slots: slots(["F012"]), freezeAttack: true },
        enemy: { templateId: "M001", base: { hp: 5000, armor: 0 }, hp: 5000, freezeAttack: true, slots: slots(["F008"]) },
        autoEnemy: false, commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 6, type: "cast", slot: 0 }],
    }, 6);
    const dots = state.events.filter(event => event.sourceId === "F008" && event.note === "dot");
    assert.equal(dots.length, 5);
    assert.equal(dots.reduce((sum, event) => sum + event.raw, 0), 45);
    assert.ok(dots.every(event => event.step < 600));
});

test("T09 岩甲、护盾和同刻顺序", () => {
    const state = runUntil({
        player: { freezeAttack: true },
        enemy: { templateId: "M001", base: { hp: 200, armor: 0 }, hp: 200, shield: 20, rock: true, freezeAttack: true },
        autoEnemy: false,
        scheduled: [
            { step: 0, sourceId: "术法", from: "player", to: "enemy", raw: 100, kind: "spell", direct: true },
            { step: 0, sourceId: "普攻", from: "player", to: "enemy", raw: 20, kind: "attack", direct: true },
            { step: 0, sourceId: "毒", from: "player", to: "enemy", raw: 9, kind: "dot", direct: false },
        ],
    }, 0);
    const events = state.events.filter(event => ["术法", "普攻", "毒"].includes(event.sourceId));
    assert.deepEqual(events.map(event => event.life), [15, 20, 9]);
    assert.equal(events.reduce((sum, event) => sum + event.life, 0), 44);
    assert.equal(events[0].reduced, 65);
    assert.equal(events[0].shield, 20);
});

test("T10 水爆削盾不溢伤", () => {
    const state = runUntil({
        player: { slots: slots(["F015"]) },
        enemy: { templateId: "M001", base: { hp: 100, armor: 0 }, hp: 100, shield: 1, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const event = state.events.find(row => row.sourceId === "F015" && row.note === "spell");
    assert.equal(event.shield, 1);
    assert.equal(event.life, 28);
    assert.equal(state.enemy.hp, 72);
});

test("T11 反震先于饮血", () => {
    const report = runRealmBattle({
        player: { base: { hp: 2, atk: 30, armor: 0, speed: 10, spirit: 0 }, hp: 2, traits: ["WT01"], progress: 0.995 },
        enemy: { templateId: "M001", base: { hp: 10, atk: 1, armor: 0, speed: 0, spirit: 0 }, hp: 10, shield: 10, traits: ["DT05"], freezeAttack: true },
        autoEnemy: false,
    });
    assert.equal(report.result, "mutual");
    assert.equal(report.playerHp, 0);
    const counter = report.events.find(event => event.sourceId === "反震");
    assert.equal(counter.life, 2);
    assert.equal(report.events.find(event => event.note === "attack").life, 10);
    assert.ok(!report.events.some(event => event.sourceId === "WT01" && event.heal > 0));
});

test("T12 燃血支付与血饲", () => {
    const denied = runUntil({
        player: { base: { hp: 10, atk: 18, armor: 0, speed: 0, spirit: 0 }, hp: 10, shield: 100, slots: slots(["F023"]) },
        enemy: { templateId: "M001", freezeAttack: true }, autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    assert.equal(denied.player.hp, 10);
    assert.equal(denied.player.slots[0].count, 1);
    assert.equal(denied.player.publicCd, 0);
    const paid = runUntil({
        player: { base: { hp: 11, atk: 18, armor: 0, speed: 0, spirit: 0 }, hp: 11, traits: ["DT07"], slots: slots(["F023"]) },
        enemy: { templateId: "M001", base: { hp: 500 }, hp: 500, freezeAttack: true }, autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    assert.equal(paid.player.hp, 1);
    assert.equal(paid.player.shields.find(row => row.sourceId === "DT07").amount, 10);
    assert.equal(paid.player.slots[0].count, 0);
});

test("T13 回春乘灵性和药引", () => {
    const state = runUntil({
        player: { base: { hp: 100, atk: 18, armor: 0, speed: 0, spirit: 20 }, hp: 40, traits: ["AT01"], slots: slots(["F009"]) },
        enemy: { templateId: "M001", freezeAttack: true }, autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const healing = state.events.find(event => event.sourceId === "F009" && event.note === "治疗");
    assert.equal(round2(healing.heal), 54.25);
    assert.equal(round2(state.player.hp), 94.25);
});

test("T14 劫修穿戴与重试快照", () => {
    const gear = [catalog.makeGear("W005", "WT01", 80, "sword"), catalog.makeGear("D003", "DT01", 70, "armor")];
    const state = createRealmBattle({ enemy: { templateId: "M008", gear }, autoEnemy: false });
    assert.deepEqual([state.enemy.resident.hp, state.enemy.resident.atk, state.enemy.resident.armor, state.enemy.resident.speed, state.enemy.resident.spirit], [145, 13, 11, 15, 0]);
    const fled = runRealmBattle({
        player: { freezeAttack: true }, enemy: { templateId: "M008", gear, freezeAttack: true }, autoEnemy: false,
        commands: [{ at: 0, type: "retreat" }], maxSteps: 400,
    });
    assert.equal(fled.result, "retreat");
    assert.deepEqual(fled.snapshotGear, gear);
    assert.equal(fled.chargeReturnMove, true);
});

test("T15 同刻死亡优先于撤退", () => {
    const dead = runRealmBattle({
        player: { base: { hp: 1, atk: 1, armor: 0, speed: 10, spirit: 0 }, hp: 1 },
        enemy: { templateId: "M001", base: { hp: 100000, atk: 10, armor: 0, speed: 0, spirit: 0 }, hp: 100000, progress: 0.25 },
        autoEnemy: false, commands: [{ at: 0, type: "retreat" }],
    });
    assert.equal(dead.result, "death");
    assert.equal(dead.time, 3);
    assert.equal(dead.chargeReturnMove, false);
    const won = runRealmBattle({
        player: { freezeAttack: true },
        enemy: { templateId: "M001", base: { hp: 40, armor: 0 }, hp: 40, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "retreat" }],
        scheduled: [{ step: 300, sourceId: "F022", from: "player", to: "enemy", raw: 50, kind: "spell", direct: true }],
    });
    assert.equal(won.result, "kill");
    assert.equal(won.time, 3);
    assert.equal(won.chargeReturnMove, false);
});

test("T16 地脉归元截止", () => {
    const broken = runUntil({
        player: { freezeAttack: true },
        enemy: { templateId: "B001", phase: "dipai", base: { armor: 0 }, freezeAttack: true },
        autoEnemy: false, scheduled: [{ step: 600, sourceId: "破盾", from: "player", to: "enemy", raw: 100, kind: "spell", direct: true, pierce: 1 }],
    }, 6);
    assert.equal(broken.challenges.dipaiBroken, true);
    assert.equal(broken.enemy.flags.exhausting, true);
    assert.equal(broken.events.some(event => event.sourceId === "地脉归元" && event.note === "治疗"), false);
    const held = runUntil({
        player: { freezeAttack: true },
        enemy: { templateId: "B001", phase: "dipai", base: { armor: 0 }, hp: 560, freezeAttack: true },
        autoEnemy: false, scheduled: [{ step: 600, sourceId: "破盾", from: "player", to: "enemy", raw: 99, kind: "spell", direct: true, pierce: 1 }],
    }, 6);
    assert.equal(held.challenges.dipaiBroken, false);
    assert.equal(held.enemy.shields.find(row => row.tag === "guiyuan").amount, 1);
    assert.equal(held.enemy.hp, 640);
});

test("T17 回生刚好打断", () => {
    const state = runUntil({
        player: { freezeAttack: true },
        enemy: { templateId: "B002", phase: "regen", freezeAttack: true },
        autoEnemy: false, scheduled: [{ step: 300, sourceId: "打断", from: "player", to: "enemy", raw: 60, kind: "spell", direct: true, pierce: 1 }],
    }, 3);
    assert.equal(state.challenges.regenInterrupted, true);
    assert.equal(state.enemy.vitality, 0);
    assert.equal(Number(state.enemy.flags.regenDone || 0), 0);
    assert.ok(!state.events.some(event => event.sourceId === "回生术"));
});

test("T18 玄符真人切换与搜刮", () => {
    const opened = createRealmBattle({ enemy: { templateId: "B003" }, autoEnemy: false });
    assert.deepEqual([opened.enemy.resident.hp, opened.enemy.resident.atk, opened.enemy.resident.armor, opened.enemy.resident.speed, opened.enemy.resident.spirit], [740, 8, 3, 10, 32]);
    const switched = runUntil({
        player: { freezeAttack: true }, enemy: { templateId: "B003" }, autoEnemy: false,
        commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }],
        scheduled: [{ step: 50, sourceId: "压血", from: "player", to: "enemy", raw: 300, kind: "spell", direct: true, pierce: 1 }],
    }, 0.5);
    assert.equal(switched.enemy.setIndex, 1);
    assert.equal(publicCdLeft(switched.enemy), 1);
    const killed = runRealmBattle({
        player: { base: { hp: 5000 }, hp: 5000, freezeAttack: true }, enemy: { templateId: "B003", freezeAttack: true }, autoEnemy: false,
        commands: [0, 150, 300, 450, 600, 750, 900].map((step, index) => ({ at: step / 100, side: "enemy", type: "cast", slot: [2, 1, 0, 3, 2, 1, 0][index] })),
        scheduled: [{ step: 950, sourceId: "终结", from: "player", to: "enemy", raw: 5000, kind: "spell", direct: true, pierce: 1 }],
    });
    assert.equal(killed.result, "kill");
    assert.equal(killed.lootTalismans, 23);
});

test("T19 耐久归零后主副减半", () => {
    const worn = catalog.applyWear([catalog.makeGear("W001", "WT01", 1, "sword")], 1)[0];
    assert.equal(worn.durability, 0);
    assert.equal(worn.traitId, "WT01");
    const stats = catalog.residentStats(catalog.NAKED, [worn]);
    assert.equal(stats.atk - catalog.NAKED.atk, 3);
    assert.equal(stats.speed - catalog.NAKED.speed, 0.5);
    const report = runRealmBattle({
        player: { gear: [catalog.makeGear("W001", "WT01", 1, "sword")] },
        enemy: { templateId: "M002", freezeAttack: true }, autoEnemy: false,
    });
    assert.equal(report.result, "kill");
    assert.equal(report.gear[0].durability, 0);
    assert.equal(report.gear[0].traitId, "WT01");
});

test("T20 归灵空数值消耗机会", () => {
    const state = runUntil({
        player: { traits: ["AT03"], slots: slots(["F017", "F028", "F033", "F019"]) },
        enemy: { templateId: "M001", base: { hp: 5000, armor: 0 }, hp: 5000, freezeAttack: true },
        autoEnemy: false,
        commands: [0, 1.5, 3, 4.5].map((at, index) => ({ at, type: "cast", slot: index })),
    }, 4.5);
    const casts = state.events.filter(event => event.note === "施放");
    assert.deepEqual(casts.map(event => event.sourceId), ["F017", "F028", "F033", "F019"]);
    assert.equal(casts[2].raw, 0);
    const fire = state.events.find(event => event.sourceId === "F019" && event.note === "spell");
    assert.equal(fire.raw, 38);
});

test("同一种子的修士生成可复现", () => {
    const first = catalog.rollCultivator(catalog.ENEMIES.find(row => row.id === "M008"), 7);
    const second = catalog.rollCultivator(catalog.ENEMIES.find(row => row.id === "M008"), 7);
    assert.deepEqual(first, second);
    assert.equal(catalog.rollCultivator(catalog.ENEMIES.find(row => row.id === "B001"), 1).xiMing, false);
});


function hutiShield(state) {
    return round2(state.player.shields.filter(row => row.tag === "huti").reduce((sum, row) => sum + row.amount, 0));
}
function drinkGear(durability = 100) {
    return [
        catalog.makeGear("W001", "WT01", durability, "w"),
        catalog.makeGear("D001", "DT01", durability, "d"),
        catalog.makeGear("A001", "AT05", durability, "a"),
    ];
}
function retreatAfterFirst(setup) {
    const state = createRealmBattle(setup);
    const opening = hutiShield(state);
    const started = state.player.hp;
    let armed = false;
    while (!state.result && state.stepIndex < 5000) {
        const mark = state.events.length;
        stepRealmBattle(state);
        if (!armed && state.events.slice(mark).some(event => event.from === "player" && event.note === "attack")) {
            state.commands.push({ at: state.stepIndex / 100, type: "retreat" });
            armed = true;
        }
    }
    return { state, opening, net: round2(state.player.hp - started) };
}

test("T21 金刃符32攻击0甲", () => {
    assert.equal(catalog.talismanById("F003").amount, 32);
    const state = runUntil({
        player: { base: { hp: 240, atk: 18, armor: 0, speed: 0, spirit: 0 }, freezeAttack: true, slots: slots(["F003"]) },
        enemy: { templateId: "M001", base: { hp: 500, armor: 0 }, hp: 500, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const hit = state.events.find(event => event.sourceId === "F003" && event.note === "spell");
    assert.equal(round2(hit.life), 32);
});

test("T22 金刃符32攻击30甲", () => {
    const state = runUntil({
        player: { base: { hp: 240, atk: 18, armor: 0, speed: 0, spirit: 0 }, freezeAttack: true, slots: slots(["F003"]) },
        enemy: { templateId: "M001", base: { hp: 500, armor: 30 }, hp: 500, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const hit = state.events.find(event => event.sourceId === "F003" && event.note === "spell");
    assert.equal(round2(hit.life), 24.62);
});

test("T23 金刃符32攻击35甲", () => {
    const state = runUntil({
        player: { base: { hp: 240, atk: 18, armor: 0, speed: 0, spirit: 0 }, freezeAttack: true, slots: slots(["F003"]) },
        enemy: { templateId: "M001", base: { hp: 500, armor: 35 }, hp: 500, freezeAttack: true },
        autoEnemy: false, commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const hit = state.events.find(event => event.sourceId === "F003" && event.note === "spell");
    assert.equal(round2(hit.life), 23.70);
});

test("T24 首次挑战穿戴护体", () => {
    const state = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: true });
    assert.equal(hutiShield(state), round2(state.player.maxHp * 0.06));
    assert.equal(hutiShield(state), 16.8);
});

test("T25 同节点撤退后重新挑战", () => {
    const first = retreatAfterFirst({ player: { gear: drinkGear(), hp: 112 }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: true });
    assert.equal(first.state.result, "retreat");
    assert.equal(first.opening, 16.8);
    assert.equal(first.net, 3);
    const worn = catalog.applyWear(drinkGear(), 1);
    const second = retreatAfterFirst({ player: { gear: worn, hp: first.state.player.hp }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: false });
    assert.equal(second.opening, 0);
    assert.equal(second.net, -12.62);
});

test("T26 撤退后更换其他护体防具", () => {
    const first = retreatAfterFirst({ player: { gear: drinkGear(), hp: 112 }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: true });
    const worn = catalog.applyWear(first.state.player.gear, 0);
    const swapped = [catalog.applyWear([drinkGear()[0]], 1)[0], catalog.makeGear("D003", "DT01", 99, "d2"), catalog.applyWear([drinkGear()[2]], 1)[0]];
    const second = retreatAfterFirst({ player: { gear: swapped, hp: first.state.player.hp }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: false });
    assert.equal(second.opening, 0);
    assert.equal(second.net, -12.62);
    assert.equal(worn.length, 3);
});

test("T27 耐久归零后重复挑战", () => {
    const first = retreatAfterFirst({ player: { gear: drinkGear(0), hp: 104 }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: true });
    assert.equal(first.opening, 15.6);
    assert.equal(first.net, 1.33);
    const second = retreatAfterFirst({ player: { gear: drinkGear(0), hp: first.state.player.hp }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: false });
    assert.equal(second.opening, 0);
    assert.equal(second.net, -14.27);
});

test("T28 首次未穿护体，重试时穿戴", () => {
    const bare = [catalog.makeGear("W001", "WT01", 100, "w"), catalog.makeGear("D002", "DT05", 100, "d"), catalog.makeGear("A001", "AT05", 100, "a")];
    const first = createRealmBattle({ player: { gear: bare }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: true });
    assert.equal(hutiShield(first), 0);
    const second = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: false });
    assert.equal(hutiShield(second), 0);
});

test("T29 其他未挑战节点仍给护体", () => {
    const retry = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: false });
    const other = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M002" }, autoEnemy: false, firstChallenge: true });
    assert.equal(hutiShield(retry), 0);
    assert.equal(hutiShield(other), 16.8);
});

test("T30 新一次探索重新允许护体", () => {
    const again = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: true });
    assert.equal(hutiShield(again), 16.8);
});

test("T31 主动回春后撤退保留治疗", () => {
    const report = runRealmBattle({
        player: { gear: catalog.sampleGear(0), hp: 140, freezeAttack: true, slots: slots(["F009"]) },
        enemy: { templateId: "M001", base: { atk: 0 }, freezeAttack: true },
        autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }, { at: 0.1, type: "retreat" }],
    });
    assert.equal(report.result, "retreat");
    assert.equal(round2(report.playerHp), 184.1);
    assert.equal(round2(report.events.find(event => event.sourceId === "F009" && event.heal > 0).heal), 44.1);
});

test("T32 饮血加养元击杀山鼠", () => {
    const gear = [
        catalog.makeGear("W001", "WT01", 100, "w"),
        catalog.makeGear("D005", "DT04", 100, "d"),
        catalog.makeGear("A007", "AT05", 100, "a"),
    ];
    const opened = createRealmBattle({ player: { gear, hp: 152.5 }, enemy: { templateId: "M002" }, autoEnemy: false });
    const report = runRealmBattle({ player: { gear, hp: 152.5 }, enemy: { templateId: "M002" }, autoEnemy: false });
    assert.equal(report.result, "kill");
    assert.equal(round2(report.playerHp - opened.player.hp), 3.24);
    assert.equal(round2(report.events.find(event => event.sourceId === "DT04").heal), 10);
});

test("T33 撤退后的节点记录可随存档重放", () => {
    const fought = { battleCount: 1, firstChallenge: false };
    const restored = JSON.parse(JSON.stringify(fought));
    const state = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: restored.battleCount === 0 });
    assert.equal(restored.firstChallenge, false);
    assert.equal(hutiShield(state), 0);
});

test("T34 未开战不消耗首次机会", () => {
    const node = { battleCount: 0 };
    const looked = JSON.parse(JSON.stringify(node));
    assert.equal(looked.battleCount, 0);
    const state = createRealmBattle({ player: { gear: drinkGear() }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: looked.battleCount === 0 });
    assert.equal(hutiShield(state), 16.8);
});

test("T35 取消撤退不重复触发开场护体", () => {
    const state = runUntil({
        player: { gear: drinkGear(), freezeAttack: true },
        enemy: { templateId: "M001", freezeAttack: true },
        autoEnemy: false,
        commands: [{ at: 0, type: "retreat" }, { at: 0.01, type: "cancelRetreat" }],
    }, 0.05);
    assert.equal(state.player.shields.filter(row => row.tag === "huti").length, 1);
    assert.equal(hutiShield(state), 16.8);
    assert.equal(state.player.retreatLeft, -1);
});

test("T36 同一节点六次撤退只有首次有护体", () => {
    let gear = drinkGear();
    let hp = 112;
    const nets = [];
    const shields = [];
    for (let i = 0; i < 6; i++) {
        const played = retreatAfterFirst({ player: { gear, hp }, enemy: { templateId: "M001" }, autoEnemy: false, firstChallenge: i === 0 });
        assert.equal(played.state.result, "retreat");
        nets.push(played.net);
        shields.push(played.opening);
        hp = played.state.player.hp;
        gear = catalog.applyWear(gear, 1);
    }
    assert.deepEqual(shields, [16.8, 0, 0, 0, 0, 0]);
    assert.deepEqual(nets, [3, -12.62, -12.62, -12.62, -12.62, -12.62]);
});

test("不同帧打包不改变同一指令的结果", () => {
    const setup = {
        player: { slots: slots(["F019"], 2) }, enemy: { templateId: "M001" }, autoEnemy: false,
        commands: [{ at: 0, type: "cast", slot: 0 }],
    };
    const full = runRealmBattle(setup);
    const state = createRealmBattle(setup);
    while (!state.result && state.stepIndex < 180000) {
        for (let i = 0; i < 5 && !state.result; i++) stepRealmBattle(state);
    }
    assert.equal(state.result, full.result);
    assert.equal(state.stepIndex, full.step);
    assert.equal(round2(state.player.hp), round2(full.playerHp));
    assert.equal(state.events.length, full.events.length);
});
test("灵阶目录与设计稿边界", () => {
    assert.equal(catalog.TALISMANS.filter(row => row.id.startsWith("L")).length, 30);
    assert.equal(catalog.talismanById("L014").role, "控制");
    assert.equal(catalog.talismanById("L024").role, "控制");
    const quiet = {
        player: { base: { hp: 240, atk: 18, armor: 0, speed: 0, spirit: 0 }, freezeAttack: true },
        enemy: { templateId: "M001", base: { hp: 2000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 2000, freezeAttack: true },
        autoEnemy: false,
    };
    const rain = runUntil({
        ...quiet,
        player: { ...quiet.player, slots: slots(["L001"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 4);
    const swords = rain.events.filter(event => event.sourceId === "L001" && event.note === "spell");
    assert.equal(swords.length, 5);
    assert.equal(round2(swords.reduce((sum, event) => sum + event.life, 0)), 65);

    const healAt = (hp) => runUntil({
        ...quiet,
        player: { ...quiet.player, hp, slots: slots(["L009"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const low = healAt(72).events.find(event => event.sourceId === "L009" && event.note === "治疗");
    const high = healAt(73).events.find(event => event.sourceId === "L009" && event.note === "治疗");
    assert.equal(low.heal, 85);
    assert.equal(high.heal, 40);

    const convert = runUntil({
        ...quiet,
        player: { ...quiet.player, hp: 140, shield: 90, slots: slots(["L027"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const restored = convert.events.find(event => event.sourceId === "L027" && event.note === "治疗");
    assert.equal(restored.heal, 84);
    assert.equal(round2(convert.player.shields.reduce((sum, row) => sum + row.amount, 0)), 20);
    assert.equal(round2(convert.player.hp), 224);

    const vortex = runUntil({
        ...quiet,
        player: { ...quiet.player, slots: slots(["L012"]) },
        enemy: { ...quiet.enemy, progress: 0.85 },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    const spun = vortex.events.find(event => event.sourceId === "L012" && event.note === "spell");
    assert.equal(round2(spun.raw), 67);
    assert.equal(round2(spun.life), 67);

    const scales = runUntil({
        ...quiet,
        player: { ...quiet.player, slots: slots(["L019"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [
            { step: 10, sourceId: "重击", from: "enemy", to: "player", raw: 90, kind: "spell", direct: true },
            { step: 20, sourceId: "重击", from: "enemy", to: "player", raw: 80, kind: "spell", direct: true },
        ],
    }, 0.2);
    const blows = scales.events.filter(event => event.sourceId === "重击" && event.note === "spell");
    assert.deepEqual(blows.map(event => round2(event.life)), [35, 60]);
    assert.deepEqual(blows.map(event => round2(event.reduced)), [55, 20]);
});

test("玄阶目录与设计稿边界", () => {
    assert.equal(catalog.TALISMANS.filter(row => row.id.startsWith("X")).length, 24);
    const quiet = {
        player: { base: { hp: 500, atk: 18, armor: 0, speed: 0, spirit: 0 }, hp: 500, freezeAttack: true },
        enemy: { templateId: "M001", base: { hp: 2000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 2000, freezeAttack: true },
        autoEnemy: false,
    };
    const thunder = runUntil({
        ...quiet,
        player: { ...quiet.player, slots: slots(["X001"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 2);
    const bolts = thunder.events.filter(event => event.sourceId === "X001" && event.note === "spell");
    assert.equal(bolts.length, 5);
    assert.deepEqual(bolts.map(event => event.life), [40, 12, 12, 12, 12]);
    assert.equal(currentStats(thunder, thunder.enemy).armor, 0);

    const full = runUntil({
        ...quiet,
        player: { ...quiet.player, hp: 500, slots: slots(["X010"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 0);
    assert.equal(full.player.slots[0].count, 0);
    assert.equal(full.player.shields.find(row => row.sourceId === "X010").amount, 60);
    assert.equal(full.events.find(event => event.sourceId === "X010" && event.note === "治疗").heal, 0);

    const hone = runUntil({
        ...quiet,
        player: { ...quiet.player, freezeAttack: false, slots: slots(["X004"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 4);
    const swings = hone.events.filter(event => event.note === "attack" && event.from === "player");
    assert.equal(swings.length, 1);
    assert.equal(swings[0].raw, 36);
    assert.equal(hone.player.hone.charges, 2);
    assert.equal(hone.player.hone.pierce, 0.5);

    const high = runUntil({
        ...quiet,
        player: { ...quiet.player, slots: slots(["X022"]) },
        enemy: { ...quiet.enemy, base: { hp: 1000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 1000 },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 2);
    const highHits = high.events.filter(event => event.sourceId === "X022" && event.note === "spell");
    assert.deepEqual(highHits.map(event => event.life), [52, 32]);

    const low = runUntil({
        ...quiet,
        player: { ...quiet.player, slots: slots(["X022"]) },
        enemy: { ...quiet.enemy, base: { hp: 1000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 400 },
        commands: [{ at: 0, type: "cast", slot: 0 }],
    }, 2);
    const lowHits = low.events.filter(event => event.sourceId === "X022" && event.note === "spell");
    assert.deepEqual(lowHits.map(event => event.life), [52, 56]);

    const shell = runUntil({
        ...quiet,
        player: { ...quiet.player, hp: 200, slots: slots(["X007"]) },
        commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [{ step: 0, sourceId: "重击", from: "enemy", to: "player", raw: 100, kind: "spell", direct: true }],
    }, 0);
    assert.equal(shell.player.hp, 210);
    assert.equal(shell.events.find(event => event.sourceId === "X007" && event.note === "治疗").heal, 35);
    assert.equal(shell.player.cocoon, null);
});
console.log(`实时战斗内核：${passed} 项通过`);
