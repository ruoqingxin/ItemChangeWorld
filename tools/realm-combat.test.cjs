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
    assert.equal(low.heal, 90);
    assert.equal(high.heal, 45);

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
/* ---------- 地 / 天 / 仙 三阶符箓 ---------- */

const hi = {
    // 术法基准值 B 独立于装备生命；高阶百分比测试统一把 B 固定为 500，与旧 H=500 基线一致。
    player: { base: { hp: 500, atk: 18, armor: 0, speed: 0, spirit: 0 }, hp: 500, spellBase: 500, freezeAttack: true },
    enemy: { templateId: "M001", base: { hp: 2000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 2000, spellBase: 500, freezeAttack: true },
    autoEnemy: false,
};
const P = over => ({ ...hi.player, ...over });
const E = over => ({ ...hi.enemy, ...over });
const shieldSum = unit => unit.shields.reduce((sum, row) => sum + row.amount, 0);
const spellHits = (state, id) => state.events.filter(event => event.sourceId === id && event.note === "spell");

test("地阶符箓 A：铸锋、合璧、解甲、拔毒、催荣、盘根、玄武、易潮、封霜", () => {
    const forged = runUntil({ ...hi, player: P({ hp: 260, shield: 140, slots: slots(["D001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(forged.enemy.hp, 2000 - 147);
    assert.equal(shieldSum(forged.player), 140);
    const capped = runUntil({ ...hi, player: P({ hp: 260, shield: 400, slots: slots(["D001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(capped.enemy.hp, 2000 - 168);
    assert.equal(shieldSum(capped.player), 400);

    const merge = runUntil({ ...hi, player: P({ slots: slots(["D002", "L001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 5.6);
    assert.deepEqual(spellHits(merge, "D002").map(event => event.raw), [45, 45]);
    assert.deepEqual(spellHits(merge, "L001").map(event => event.raw), [43, 13, 13, 13, 13]);

    const unplate = runUntil({ ...hi, player: P({ slots: slots(["D003"]) }), enemy: E({ slots: slots(["F028"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.6);
    assert.equal(unplate.enemy.hp, 2000 - 105);
    assert.ok(!unplate.enemy.statuses.some(row => row.name === "石肤符"));
    assert.equal(unplate.enemy.statuses.find(row => row.sourceId === "D003" && row.group === "debuff").value, -22);

    const detox = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["F008", "D004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.5);
    assert.equal(detox.player.hp, 260 + 95 + 22);
    const flourish = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["F010", "D005"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.5);
    assert.equal(flourish.player.hp, 260 + 8 + 90 + 24);

    const rooted = runUntil({ ...hi, player: P({ hp: 480, slots: slots(["D006", "F009"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.5);
    assert.equal(rooted.player.hp, 500);
    assert.equal(shieldSum(rooted.player), 105);
    assert.equal(rooted.player.hi.overhealShield.left, 45);

    const turtle = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["D007"]) }), commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [{ step: 50, sourceId: "重击", from: "enemy", to: "player", raw: 90, kind: "spell", direct: true }, { step: 60, sourceId: "重击", from: "enemy", to: "player", raw: 70, kind: "spell", direct: true }],
    }, 0.7);
    assert.equal(turtle.player.hp, 240);
    assert.equal(turtle.player.hi.xuanwu, undefined);

    const tide = runUntil({ ...hi, player: P({ freezeAttack: false, slots: slots(["D008"]) }), enemy: E({ progress: 0.8 }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0);
    assert.equal(tide.enemy.progress, 0);
    assert.equal(tide.player.progress, 3200);
    assert.ok(tide.events.some(event => event.sourceId === "普攻" && event.from === "player" && event.step === 0));

    const frost = runUntil({ ...hi, player: P({ hp: 260, shield: 80, slots: slots(["D009"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0);
    assert.equal(frost.player.shields.find(row => row.sourceId === "snapshot").frozenUntil, 600);
    assert.equal(frost.player.shields.find(row => row.sourceId === "D009").amount, 95);
    const sealed = runUntil({ ...hi, player: P({ hp: 260, shield: 80, slots: slots(["D009"]) }), enemy: E({ slots: slots(["L029"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, side: "enemy", type: "cast", slot: 0 }] }, 1.5);
    assert.equal(sealed.player.shields.find(row => row.sourceId === "snapshot").amount, 80);
    assert.equal(sealed.player.shields.find(row => row.sourceId === "D009").amount, 55);
});

test("地阶符箓 B：劫火、焚契、借阳、叠嶂、移山、陷地、嫁祸、窃法、颠倒", () => {
    const kindle = runUntil({ ...hi, player: P({ slots: slots(["F021", "D010"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.5);
    assert.deepEqual(spellHits(kindle, "D010").map(event => event.raw), [90, 48]);
    assert.equal(kindle.enemy.hp, 2000 - 12 - 90 - 48);

    const contract = runUntil({ ...hi, player: P({ slots: slots(["F028", "D011"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.6);
    assert.equal(spellHits(contract, "D011")[0].raw, 122);

    const sunlight = runUntil({ ...hi, player: P({ progress: 0.5, slots: slots(["D012"]) }), enemy: E({ base: { hp: 2000, atk: 0, armor: 30, speed: 0, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(sunlight.enemy.hp, 2000 - 83);
    assert.equal(sunlight.player.progress, 4000);

    const ridge1 = runUntil({ ...hi, player: P({ slots: slots(["D013"], 3) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0);
    const ridge2 = runUntil({ ...hi, player: P({ slots: slots(["D013"], 3) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.5);
    const ridge3 = runUntil({ ...hi, player: P({ slots: slots(["D013"], 3) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }, { at: 3, type: "cast", slot: 0 }] }, 3);
    assert.deepEqual([shieldSum(ridge1.player), shieldSum(ridge2.player), shieldSum(ridge3.player)], [100, 240, 380]);

    const mountain = runUntil({ ...hi, player: P({ freezeAttack: false, base: { hp: 500, atk: 18, armor: 12, speed: 0, spirit: 0 }, slots: slots(["D014"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0);
    assert.equal(currentStats(mountain, mountain.player).atk, 44);
    assert.equal(currentStats(mountain, mountain.player).armor, 12);
    assert.equal(mountain.enemy.hp, 2000 - 44);

    const sink = runUntil({ ...hi, player: P({ slots: slots(["D015"]) }), enemy: E({ shield: 150, slots: slots(["F027"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.9, side: "enemy", type: "cast", slot: 0 }] }, 1.9);
    assert.equal(sink.enemy.hp, 2000 - 35);
    assert.equal(sink.enemy.shields.length, 1);
    assert.equal(sink.enemy.shields[0].amount, 22);

    const shift = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["D016"]) }), enemy: E({ slots: slots(["F008"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.5);
    assert.equal(shift.player.hp, 251);
    assert.equal(shift.enemy.hp, 1920);
    assert.ok(!shift.player.statuses.some(row => row.group === "poison" || row.group === "burn"));
    const moved = shift.enemy.statuses.find(row => row.group === "poison");
    assert.equal(moved.transferred, true);
    assert.equal(moved.ticksLeft, 5);
    assert.equal(moved.tickRaw, 9);

    const steal = runUntil({ ...hi, player: P({ slots: slots(["D017"]) }), enemy: E({ slots: slots(["F033"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.5);
    assert.equal(currentStats(steal, steal.player).atk, 27);
    assert.ok(!steal.enemy.statuses.some(row => row.group === "buff"));
    assert.equal(steal.player.statuses.find(row => row.stat === "atk" && row.group === "buff").untilStep, 1000);
    const spirit = runUntil({ ...hi, player: P({ slots: slots(["D017"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0);
    assert.equal(currentStats(spirit, spirit.player).spirit, 15);

    const invert = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["D018"]) }), enemy: E({ slots: slots(["F029"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.5);
    assert.equal(invert.player.hp, 345);
    assert.equal(currentStats(invert, invert.player).atk, 27);
    assert.ok(invert.player.statuses.every(row => row.group !== "debuff"));
    const plain = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["D018"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0);
    assert.equal(shieldSum(plain.player), 60);
});

test("天阶符箓 A：万剑、白虎、兵冢、长生、蛊王、建木、沧溟、寒狱、天河", () => {
    const swords = runUntil({ ...hi, player: P({ base: { hp: 500, atk: 250, armor: 0, speed: 0, spirit: 0 }, slots: slots(["T001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.deepEqual(spellHits(swords, "T001").map(event => event.raw), [225, 200, 200]);
    assert.equal(swords.events.find(event => event.sourceId === "T001" && event.note === "attack").raw, 250);
    assert.equal(swords.enemy.hp, 2000 - 875);

    const tiger = runUntil({ ...hi, player: P({ slots: slots(["T002"]) }), enemy: E({ shield: 200, base: { hp: 2000, atk: 0, armor: 30, speed: 0, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(tiger.enemy.hp, 2000 - 525);
    assert.equal(shieldSum(tiger.enemy), 200);

    const armory = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T003"]) }), enemy: E({ freezeAttack: false, base: { hp: 2000, atk: 10, armor: 0, speed: 10, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 2.6);
    assert.equal(armory.player.hp, 260);
    assert.equal(armory.enemy.hp, 2000 - 225 - 175);
    const deflected = armory.events.find(event => event.sourceId === "普攻" && event.from === "enemy" && event.to === "enemy");
    assert.equal(deflected.life, 175);

    const longlife = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T004"], 2) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 1.6);
    assert.equal(longlife.player.maxHp, 800);
    assert.equal(longlife.player.hp, 710);
    assert.equal(castAllowed(longlife, "player", 0).reason, "同名改写已生效");
    const kept = runRealmBattle({
        ...hi, player: P({ hp: 260, slots: slots(["T004"]) }),
        enemy: { templateId: "M001", base: { hp: 10, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 10, freezeAttack: true },
        commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [{ step: 100, sourceId: "收尾", from: "player", to: "enemy", raw: 100, kind: "spell", direct: true }],
    });
    assert.equal(kept.result, "kill");
    assert.equal(kept.playerHp, 500);
    assert.equal(kept.netLoss, -0.48);

    const gu = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T005"]) }), enemy: E({ slots: slots(["F009"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.0, side: "enemy", type: "cast", slot: 0 }] }, 1.0);
    assert.equal(gu.enemy.hp, 2000 - 225 - 50 - 35);
    assert.equal(gu.player.hp, 295);
    assert.ok(gu.events.some(event => event.sourceId === "F009" && event.note === "被蛊王夺药"));

    const tree = runUntil({ ...hi, player: P({ hp: 500, slots: slots(["T004", "T006"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.6);
    assert.equal(tree.player.hp, 800);
    assert.equal(tree.player.maxHp, 800);
    assert.equal(currentStats(tree, tree.player).atk, 36);
    assert.equal(tree.player.hi.jianmu, 18);
    assert.equal(tree.enemy.hp, 2000 - 36);

    const whale = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T007"]) }), enemy: E({ slots: slots(["F001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.0, side: "enemy", type: "cast", slot: 0 }] }, 1.0);
    assert.equal(whale.player.hp, 260);
    assert.equal(shieldSum(whale.player), 275);
    assert.equal(whale.enemy.hp, 2000 - 175);
    assert.equal(whale.events.some(event => event.sourceId === "F001" && event.note === "spell"), false);
    const rebound = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T007"]) }), enemy: E({ freezeAttack: false, base: { hp: 2000, atk: 10, armor: 0, speed: 10, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 2.2);
    assert.equal(rebound.player.hp, 260);
    assert.equal(rebound.enemy.hp, 2000 - 175);
    assert.ok(rebound.events.some(event => event.sourceId === "T007" && event.note === "收招·普攻"));

    // 寒狱：时钟冻结两步，公共间隔、进度与毒都不走
    const chilled = createRealmBattle({ ...hi, player: P({ hp: 260, slots: slots(["T008"]) }), enemy: E({ slots: slots(["F008"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 0, side: "enemy", type: "cast", slot: 0 }] });
    stepRealmBattle(chilled);
    assert.equal(chilled.stepIndex, 0);
    assert.equal(chilled.freeze.left, 2);
    assert.equal(castAllowed(chilled, "player", 0).reason, "时停中");
    assert.equal(chilled.player.publicCd, 150);
    stepRealmBattle(chilled);
    assert.equal(chilled.stepIndex, 0);
    assert.equal(chilled.freeze.left, 1);
    assert.equal(chilled.player.hp, 260);
    stepRealmBattle(chilled);
    assert.equal(chilled.freeze, undefined);
    assert.equal(chilled.stepIndex, 1);
    assert.equal(chilled.player.hp, 260);
    assert.equal(chilled.player.publicCd, 150);
    assert.equal(chilled.enemy.hp, 2000 - 225 - 118 - 118);
    const choices = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T008", "D006", "D007"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 0, type: "cast", slot: 1 }, { at: 0, type: "cast", slot: 2 }] }, 0.02);
    assert.equal(shieldSum(choices.player), 90);
    assert.equal(choices.player.hi.xuanwu.left, 120);
    assert.deepEqual(choices.player.slots.slice(0, 3).map(row => row.count), [0, 0, 0]);
    assert.equal(choices.enemy.hp, 2000 - 225);
    const skipped = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T008", "D006"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 0, type: "cast", slot: -1 }, { at: 0, type: "cast", slot: -1 }] }, 0.02);
    assert.equal(skipped.enemy.hp, 2000 - 225);
    assert.equal(skipped.player.slots[1].count, 1);
    assert.equal(skipped.player.shields.length, 0);

    const river = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["T009"]) }), enemy: E({ shield: 100, slots: slots(["F008", "F028", "F033"]) }),
        commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, side: "enemy", type: "cast", slot: 1 }, { at: 3, side: "enemy", type: "cast", slot: 2 }, { at: 4.5, type: "cast", slot: 0 }],
    }, 4.6);
    assert.equal(river.player.hp, 499);
    assert.ok(!river.player.statuses.some(row => row.group === "poison" || row.group === "burn"));
    assert.ok(!river.enemy.statuses.some(row => row.stat === "atk"));
    assert.ok(river.enemy.statuses.some(row => row.name === "石肤符" && row.stat === "armor"));
    assert.equal(river.enemy.shields.length, 0);
    assert.equal(round2(river.enemy.hp), 1965.38);
});

test("天阶符箓 B：焚天、朱雀、燎原、不周、地脉、镇狱、天机、禁法、七星", () => {
    const burnHeaven = runUntil({ ...hi, player: P({ slots: slots(["T010"]) }), enemy: E({ shield: 100, slots: slots(["L013"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.5);
    assert.equal(burnHeaven.enemy.hp, 2000 - 450);
    assert.equal(shieldSum(burnHeaven.enemy), 0);
    assert.equal(burnHeaven.enemy.flatGuard, null);

    const phoenix = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T011"]) }), commands: [{ at: 0, type: "cast", slot: 0 }], scheduled: [{ step: 50, sourceId: "重击", from: "enemy", to: "player", raw: 600, kind: "spell", direct: true }] }, 0.6);
    assert.equal(phoenix.player.hp, 300);
    assert.equal(phoenix.player.hi.vermilion, false);
    assert.equal(phoenix.enemy.hp, 2000 - 200);
    assert.ok(phoenix.events.some(event => event.sourceId === "T011" && event.note === "朱雀涅槃"));

    const prairie = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["F008", "T012"]) }), enemy: E({ slots: slots(["L015"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }, { at: 2.0, side: "enemy", type: "cast", slot: 0 }] }, 2.0);
    assert.equal(prairie.enemy.hp, 2000 - 9 - 275 - 480);
    const backlash = prairie.events.filter(event => event.sourceId === "T012" && event.note === "仙法扣血");
    assert.equal(backlash.length, 4);
    assert.ok(backlash.every(event => event.raw === 120));

    const ward = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["T013"]) }), commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [
            { step: 50, sourceId: "A", from: "enemy", to: "player", raw: 260, kind: "spell", direct: true, castIndex: 1 },
            { step: 60, sourceId: "A", from: "enemy", to: "player", raw: 40, kind: "spell", direct: true, castIndex: 1 },
            { step: 70, sourceId: "B", from: "enemy", to: "player", raw: 30, kind: "spell", direct: true, castIndex: 2 },
            { step: 80, sourceId: "B", from: "enemy", to: "player", raw: 30, kind: "spell", direct: true, castIndex: 2 },
            { step: 90, sourceId: "C", from: "enemy", to: "player", raw: 30, kind: "spell", direct: true, castIndex: 3 },
            { step: 100, sourceId: "D", from: "enemy", to: "player", raw: 30, kind: "spell", direct: true, castIndex: 4 },
        ],
    }, 1.1);
    assert.equal(ward.player.hp, 100);

    const vein = runUntil({ ...hi, player: P({ slots: slots(["T014"]) }), enemy: E({ base: { hp: 2000, atk: 0, armor: 28, speed: 0, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(vein.enemy.hp, 2000 - 384);
    assert.equal(currentStats(vein, vein.enemy).armor, 0);
    assert.equal(currentStats(vein, vein.player).armor, 28);
    const thin = runUntil({ ...hi, player: P({ slots: slots(["T014"]) }), enemy: E({ base: { hp: 2000, atk: 0, armor: 10, speed: 0, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(thin.enemy.hp, 2000 - 330);
    assert.equal(currentStats(thin, thin.player).armor, 15);

    const prison = runUntil({ ...hi, player: P({ slots: slots(["T015"]) }), enemy: E({ slots: slots(["F001", "F028"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, side: "enemy", type: "cast", slot: 0 }, { at: 1.6, side: "enemy", type: "cast", slot: 1 }] }, 1.7);
    assert.equal(prison.enemy.hi.sealed, "F001");
    assert.ok(prison.events.some(event => event.sourceId === "F001" && event.note === "招式已被镇狱封禁"));
    assert.ok(prison.enemy.statuses.some(row => row.name === "石肤符"));
    const muted = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T015"]) }), enemy: E({ freezeAttack: false, base: { hp: 2000, atk: 10, armor: 0, speed: 10, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 4.2);
    assert.equal(muted.events.filter(event => event.note === "attack" && event.from === "enemy").length, 0);
    assert.equal(muted.enemy.hi.noBasic, 0);
    const resumed = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T015"]) }), enemy: E({ freezeAttack: false, base: { hp: 2000, atk: 10, armor: 0, speed: 10, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 6.2);
    assert.equal(resumed.events.filter(event => event.note === "attack" && event.from === "enemy").length, 1);

    const rescue = runUntil({ ...hi, player: P({ hp: 200, slots: slots(["T016"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(rescue.player.hp, 255);
    assert.equal(shieldSum(rescue.player), 310);
    assert.equal(rescue.player.hi.xuanwu.left, 120);
    const breach = runUntil({ ...hi, player: P({ slots: slots(["T016"]) }), enemy: E({ base: { hp: 2000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 1000 }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 2.6);
    assert.equal(shieldSum(breach.player), 250);
    assert.equal(breach.enemy.hp, 1000 - 88 - 168);

    const seize = runUntil({ ...hi, player: P({ slots: slots(["T017", "F001"]) }), enemy: E({ slots: slots(["F001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 2 }] }, 1.6);
    assert.equal(seize.player.slots[2].talismanId, "F001");
    assert.equal(seize.player.slots[2].count, 0);
    assert.equal(seize.enemy.slots[0].count, 0);
    assert.equal(seize.enemy.hp, 2000 - 250 - 35);
    const noArt = runUntil({ ...hi, player: P({ slots: slots(["T017"]) }), enemy: E({ slots: slots(["F033"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.5);
    assert.equal(noArt.enemy.hp, 2000 - 250 - 175);
    assert.ok(!noArt.enemy.statuses.some(row => row.group === "buff"));

    const balance = runUntil({ ...hi, player: P({ hp: 500, slots: slots(["T018"]) }), enemy: E({ base: { hp: 2000, atk: 0, armor: 30, speed: 0, spirit: 0 } }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(round2(balance.enemy.hp), 1765.63);
    assert.equal(balance.player.shields.find(row => row.sourceId === "T018").amount, 140);
    const shielded = runUntil({ ...hi, player: P({ hp: 500, slots: slots(["T018"]) }), enemy: E({ shield: 200 }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(shielded.enemy.hp, 2000 - 175);
    assert.equal(shielded.player.shields.find(row => row.sourceId === "T018").amount, 200);
    const mending = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["T018"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(mending.player.hp, 500);
    assert.equal(mending.enemy.hp, 2000 - 135);
});

test("仙阶符箓与公共规则：斩仙、开天、还魂、道果、溯光、移劫、劫尽、金乌、社稷、封禅、化身、归墟", () => {
    const doomed = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S001"]) }), enemy: E({ base: { hp: 2000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 500 }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.1);
    assert.equal(doomed.enemy.hp, 0);
    assert.equal(doomed.result, "kill");
    assert.equal(doomed.events.some(event => event.sourceId === "S001" && event.note === "仙法扣血"), false);
    const marked = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.1);
    assert.equal(marked.enemy.hp, 1750);
    assert.deepEqual(marked.enemy.hi.mark, { until: 400, threshold: 500 });
    const slashed = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }], scheduled: [{ step: 100, sourceId: "追打", from: "player", to: "enemy", raw: 1300, kind: "spell", direct: true }] }, 1.1);
    assert.equal(slashed.enemy.hp, 0);
    assert.equal(slashed.result, "kill");
    assert.ok(slashed.events.some(event => event.sourceId === "S001" && event.note === "斩决"));
    const bossSlash = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S001"]) }), enemy: { templateId: "B002", hp: 240, freezeAttack: true, base: { hp: 700, atk: 0, armor: 0, speed: 0, spirit: 0 } }, commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.ok(bossSlash.events.some(event => event.sourceId === "S001" && event.note === "斩决·转阶段"));
    assert.equal(bossSlash.enemy.hp, 210);

    const split = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S002"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.1);
    assert.equal(split.enemy.maxHp, 1400);
    assert.equal(split.enemy.hp, 1400);
    assert.equal(split.events.filter(event => event.sourceId === "S002" && event.note === "仙法扣血").length, 1);

    const revive = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S003"]) }), commands: [{ at: 0, type: "cast", slot: 0 }], scheduled: [{ step: 50, sourceId: "致命", from: "enemy", to: "player", raw: 600, kind: "spell", direct: true }] }, 1.0);
    assert.equal(revive.result, "");
    assert.equal(revive.player.hp, 500);
    assert.equal(revive.player.slots[0].count, 0);
    assert.equal(revive.player.hi.sxUsed, true);
    assert.equal(revive.player.shields.find(row => row.sourceId === "S003").amount, 250);
    assert.equal(revive.enemy.hp, 2000 - 18);
    const spent = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S005", "S003"]) }), commands: [{ at: 0, type: "cast", slot: 0 }], scheduled: [{ step: 100, sourceId: "致命", from: "enemy", to: "player", raw: 900, kind: "spell", direct: true }] }, 1.1);
    assert.equal(spent.result, "death");
    assert.equal(spent.player.slots[1].count, 1);
    const onceOnly = runUntil({ ...hi, player: P({ slots: slots(["S005", "S004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 1.6);
    assert.equal(castAllowed(onceOnly, "player", 1).reason, "本场已发动过仙阶");

    const fruits = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["S004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [50, 60, 70].map((step, index) => ({ step, sourceId: "致命", from: "enemy", to: "player", raw: 600, kind: "spell", direct: true, castIndex: index + 1 })),
    }, 1.0);
    assert.equal(fruits.player.hi.fruit, 0);
    assert.equal(fruits.player.hp, 250);
    assert.equal(fruits.enemy.hp, 2000 - 375);
    assert.equal(fruits.events.filter(event => event.sourceId === "S004" && event.note === "道果碎").length, 3);
    const sameAction = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["S004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [50, 60].map(step => ({ step, sourceId: "连击", from: "enemy", to: "player", raw: 600, kind: "spell", direct: true, castIndex: 7 })),
    }, 1.0);
    assert.equal(sameAction.player.hi.fruit, 2);
    assert.equal(sameAction.result, "death");
    const both = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["T011", "S004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }],
        scheduled: [200, 250, 260, 270].map((step, index) => ({ step, sourceId: "致命", from: "enemy", to: "player", raw: 900, kind: "spell", direct: true, castIndex: 11 + index })),
    }, 2.8);
    assert.equal(both.result, "");
    assert.equal(both.player.hi.fruit, 0);
    assert.equal(both.player.hi.vermilion, false);
    assert.equal(both.player.hp, 300);
    assert.equal(both.enemy.hp, 2000 - 375 - 200);
    assert.ok(both.events.some(event => event.sourceId === "T011" && event.note === "朱雀涅槃"));

    const rewind = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["S005"], 2) }), commands: [{ at: 1.5, type: "cast", slot: 0 }],
        scheduled: [{ step: 100, sourceId: "重击", from: "enemy", to: "player", raw: 200, kind: "spell", direct: true }],
    }, 1.6);
    assert.equal(rewind.player.hp, 260);
    assert.equal(rewind.player.shields.find(row => row.sourceId === "S005").amount, 300);
    assert.equal(rewind.enemy.hp, 2000 - 18);

    const transfer = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["S006"], 2) }), commands: [{ at: 2.5, type: "cast", slot: 0 }],
        scheduled: [{ step: 100, sourceId: "重击", from: "enemy", to: "player", raw: 160, kind: "spell", direct: true }, { step: 200, sourceId: "重击", from: "enemy", to: "player", raw: 50, kind: "spell", direct: true }],
    }, 2.6);
    assert.equal(transfer.player.hp, 50 + 410);
    assert.equal(transfer.enemy.hp, 2000 - 485);

    const incense = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S007"]) }), enemy: E({ slots: slots(["F009"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.0, side: "enemy", type: "cast", slot: 0 }] }, 4.2);
    // 治疗 35 后缺口为 2000 - 1710 = 290，再扣 290 后剩 1420。
    assert.equal(incense.enemy.hp, 2000 - 325 + 35 - 290);
    assert.equal(incense.events.filter(event => event.sourceId === "S007" && event.note === "仙法扣血").length, 2);

    const crow = runUntil({
        ...hi, player: P({ hp: 500, slots: [slot("S008"), slot("F001", 3), slot("L001"), slot("D001"), slot("T004")] }),
        commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }, { at: 3.0, type: "cast", slot: 2 }, { at: 4.5, type: "cast", slot: 3 }, { at: 6.0, type: "cast", slot: 4 }],
    }, 6.2);
    assert.equal(crow.player.hi.crow, 2);
    assert.equal(crow.player.slots[1].count, 2);
    assert.equal(spellHits(crow, "F001").length, 2);
    assert.equal(spellHits(crow, "D001").length, 2);
    assert.equal(spellHits(crow, "L001").length, 8);
    assert.equal(crow.events.filter(event => event.sourceId === "S008" && event.note === "金乌复制").length, 3);
    assert.ok(!crow.events.some(event => event.sourceId === "T004" && event.note === "金乌复制"));

    const altar = runUntil({
        ...hi, player: P({ hp: 260, slots: slots(["S009"]) }), commands: [{ at: 0, type: "cast", slot: 0 }],
        scheduled: [
            { step: 100, sourceId: "重击", from: "enemy", to: "player", raw: 100, kind: "spell", direct: true },
            { step: 150, sourceId: "毒", from: "enemy", to: "player", raw: 40, kind: "dot" },
            { step: 200, sourceId: "重击", from: "enemy", to: "player", raw: 300, kind: "spell", direct: true },
        ],
    }, 6.1);
    assert.equal(altar.player.hp, 260);
    assert.equal(altar.enemy.hp, 2000 - 715);
    assert.ok(altar.events.some(event => event.sourceId === "S009" && event.note === "仙法扣血" && event.raw === 715));
    assert.equal(altar.player.hi.altar, undefined);

    const fengSetup = { ...hi, player: P({ hp: 500, slots: slots(["S010", "T010", "T014"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 3.0, type: "cast", slot: 1 }, { at: 6.0, type: "cast", slot: 2 }] };
    const fengMid = runUntil(fengSetup, 3.05);
    assert.equal(fengMid.player.hi.sealT, 300);
    assert.equal(fengMid.player.hi.seals, 2);
    const feng = runUntil(fengSetup, 6.2);
    assert.equal(feng.result, "kill");
    assert.equal(feng.enemy.hp, 0);
    assert.ok(feng.events.some(event => event.sourceId === "S010" && event.note === "三印归零"));
    const cadence = runUntil({ ...hi, player: P({ hp: 500, slots: slots(["S010", "T010"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 2.6);
    assert.equal(cadence.player.hi.seals, 2);
    assert.equal(cadence.player.hi.sealLast, 200);
    const mutedSeal = runUntil({ ...hi, player: P({ hp: 500, slots: slots(["S010", "T008"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 2.0);
    assert.equal(mutedSeal.player.hi.seals, 1);
    assert.equal(mutedSeal.player.hi.sealProgress, 0);
    assert.equal(mutedSeal.enemy.hp, 2000 - 225 - 118 - 118);

    const avatar = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S011", "F001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 1.6);
    assert.equal(avatar.player.hp, 500);
    assert.equal(avatar.player.hi.avatar.saved.hp, 260);
    assert.deepEqual(avatar.player.hi.avatar.virtual, ["D012", "D007", "D010"]);
    assert.equal(castAllowed(avatar, "player", 1).reason, "化身在场，本体符匣封存");
    const virtual = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S011", "F001"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 5 }, { at: 3.0, type: "cast", slot: 5 }, { at: 3.0, type: "cast", slot: 6 }, { at: 4.5, type: "cast", slot: 7 }] }, 4.6);
    assert.deepEqual(virtual.player.hi.avatar.used, [true, true, true]);
    assert.equal(virtual.enemy.hp, 2000 - 18 - 83 - 90);
    assert.equal(virtual.player.slots[1].count, 1);
    assert.equal(shieldSum(virtual.player), 0);
    assert.equal(virtual.player.hi.xuanwu.left, 120);
    const returned = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S011"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 8.1);
    assert.equal(returned.player.hp, 260);
    assert.equal(returned.player.hi.avatar, undefined);
    const shattered = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S011"]) }), commands: [{ at: 0, type: "cast", slot: 0 }], scheduled: [{ step: 100, sourceId: "巨力", from: "enemy", to: "player", raw: 900, kind: "spell", direct: true }] }, 1.2);
    assert.equal(shattered.player.hp, 260);
    assert.equal(shattered.player.hi.avatar, undefined);
    assert.ok(shattered.events.some(event => event.sourceId === "S011" && event.note === "化身归体·碎"));

    const leave = runUntil({ ...hi, player: P({ hp: 260, slots: slots(["S012"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.1);
    assert.equal(leave.result, "retreat");
    assert.equal(leave.voidUsed, true);
    assert.equal(leave.challenges.returnVoid, true);
    assert.equal(leave.player.slots[0].count, 0);
    const leaveReport = runRealmBattle({ ...hi, player: P({ hp: 260, slots: slots(["S012"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] });
    assert.equal(leaveReport.result, "retreat");
    assert.equal(leaveReport.lootTalismans, 0);
    assert.equal(leaveReport.chargeReturnMove, true);
    const blocked = createRealmBattle({ ...hi, player: P({ hp: 260, slots: slots(["S012"]) }), enemy: { templateId: "B001", freezeAttack: true } });
    assert.equal(castAllowed(blocked, "player", 0).reason, "封锁区域无法归墟");
});
test("评估剩余项：灵阶 V1.1、玄阶 P2 与术法基准 B", () => {
    const base = {
        player: { base: { hp: 500, atk: 18, armor: 0, speed: 0, spirit: 0 }, hp: 500, freezeAttack: true },
        enemy: { templateId: "M001", base: { hp: 2000, atk: 0, armor: 0, speed: 0, spirit: 0 }, hp: 2000, freezeAttack: true },
        autoEnemy: false,
    };
    const p = over => ({ ...base.player, ...over });
    const e = over => ({ ...base.enemy, ...over });

    // 灵阶 V1.1：藏锋初始 25；焚骨 46/82；血掌 40+6×已损档；石拳 38+护甲 100% 上限 40；寒蛇有盾 74。
    const charge = runUntil({ ...base, player: p({ slots: slots(["L004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(charge.player.chargeEdge.base, 25);
    const fire = runUntil({ ...base, player: p({ slots: slots(["L017"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(fire.events.find(event => event.sourceId === "L017" && event.note === "spell").raw, 46);
    const fireUp = runUntil({ ...base, player: p({ slots: slots(["F021", "L017"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.55);
    assert.equal(fireUp.events.find(event => event.sourceId === "L017" && event.note === "spell").raw, 82);
    const blood = runUntil({ ...base, player: p({ hp: 250, slots: slots(["L018"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(blood.events.find(event => event.sourceId === "L018" && event.note === "spell").raw, 70);
    const fist = runUntil({ ...base, player: p({ base: { hp: 500, atk: 18, armor: 21, speed: 0, spirit: 0 }, slots: slots(["L021"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(fist.events.find(event => event.sourceId === "L021" && event.note === "spell").raw, 59);
    const snake = runUntil({ ...base, player: p({ shield: 20, slots: slots(["L011"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(snake.events.find(event => event.sourceId === "L011" && event.note === "spell").raw, 74);

    // 玄阶 P2：洗髓 60+25×净化项；烙心灼烧时直伤 70；坠铅遇已有降攻/降速改为 18/6；照妖每驱散 1 项 +12 伤害与护盾。
    const wash = runUntil({ ...base, player: p({ hp: 100, slots: slots(["X012"]) }), enemy: e({ slots: slots(["F005", "F016"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 2, side: "enemy", type: "cast", slot: 1 }, { at: 2.5, type: "cast", slot: 0 }] }, 2.55);
    assert.equal(wash.events.find(event => event.sourceId === "X012" && event.note === "治疗").heal, 110);
    assert.ok(wash.player.statuses.every(row => row.group !== "debuff"));
    const brand = runUntil({ ...base, player: p({ slots: slots(["F021", "X013"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.55);
    assert.equal(brand.events.find(event => event.sourceId === "X013" && event.note === "spell").raw, 70);
    const brandPlain = runUntil({ ...base, player: p({ slots: slots(["X013"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(brandPlain.events.find(event => event.sourceId === "X013" && event.note === "spell").raw, 46);
    const lead = runUntil({ ...base, player: p({ slots: slots(["X019"]) }), commands: [{ at: 1.5, type: "cast", slot: 0 }] }, 1.55);
    assert.equal(lead.enemy.statuses.find(row => row.name === "坠铅符·降攻").value, -12);
    assert.equal(lead.enemy.statuses.find(row => row.name === "坠铅符·降速").value, -4);
    const leadUp = runUntil({ ...base, player: p({ slots: slots(["F016", "X019"]) }), commands: [{ at: 0, type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 1 }] }, 1.55);
    assert.equal(leadUp.enemy.statuses.find(row => row.name === "坠铅符·降攻").value, -18);
    assert.equal(leadUp.enemy.statuses.find(row => row.name === "坠铅符·降速").value, -6);
    const mirror = runUntil({ ...base, player: p({ slots: slots(["X021"]) }), enemy: e({ slots: slots(["F033"]) }), commands: [{ at: 0, side: "enemy", type: "cast", slot: 0 }, { at: 1.5, type: "cast", slot: 0 }] }, 1.55);
    assert.equal(mirror.events.find(event => event.sourceId === "X021" && event.note === "spell").raw, 74);
    assert.equal(shieldSum(mirror.player), 12);
    assert.ok(!mirror.enemy.statuses.some(row => row.group === "buff"));
    const mirrorPlain = runUntil({ ...base, player: p({ slots: slots(["X021"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(mirrorPlain.events.find(event => event.sourceId === "X021" && event.note === "spell").raw, 62);
    assert.equal(shieldSum(mirrorPlain.player), 0);

    // 术法基准 B：装备/基础生命提高不影响高阶百分比，B 由境界基准给定；长生只改生命上限不改 B。
    const tiger = runUntil({ ...hi, player: P({ hp: 1000, base: { hp: 1000, atk: 18, armor: 0, speed: 0, spirit: 0 }, spellBase: 240, slots: slots(["T002"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(tiger.events.find(event => event.sourceId === "T002" && event.note === "spell").raw, 156);
    const long = runUntil({ ...hi, player: P({ slots: slots(["T004"]) }), commands: [{ at: 0, type: "cast", slot: 0 }] }, 0.05);
    assert.equal(long.player.maxHp, 800);
    assert.equal(long.player.spellBase, 500);
});
test("镇狱封印分级与禁法夺术映射", () => {
    const fire = createRealmBattle({
        player: { hp: 1200, base: { hp: 1200, atk: 18, armor: 0, speed: 0, spirit: 0 }, slots: slots(["T015"]) },
        enemy: { templateId: "E003", base: { hp: 1200, atk: 0, armor: 0, speed: 0 }, hp: 1200 },
        commands: [{ at: 4.5, type: "cast", slot: 0 }], autoEnemy: false,
    });
    for (let i = 0; i < 1400 && !fire.result; i += 1) stepRealmBattle(fire);
    assert.ok(fire.enemy.hi.sealedSkills.includes("foxfire"));
    assert.equal(fire.events.filter(event => event.sourceId === "妖火术").length, 0);
    assert.ok(fire.events.some(event => event.sourceId === "T015" && event.note === "封禁妖火术"));

    const core = {
        player: { hp: 5000, base: { hp: 5000, atk: 18, armor: 0, speed: 0, spirit: 0 }, slots: slots(["T015"]) },
        enemy: { templateId: "B001", base: { hp: 4000, atk: 0, armor: 0, speed: 0 }, hp: 4000, freezeAttack: true },
        commands: [{ at: 0, type: "cast", slot: 0 }], autoEnemy: false,
    };
    const pending = runUntil(core, 33.33);
    assert.equal(pending.enemy.charge, null);
    assert.deepEqual(pending.enemy.hi.suppress, { key: "heavy", until: -1, weak: true });
    assert.ok(pending.events.some(event => event.sourceId === "T015" && event.note === "镇压震怒重击·震地"));
    const delayed = runUntil(core, 39.4);
    const heavyHits = delayed.events.filter(event => event.sourceId === "震怒重击");
    assert.equal(heavyHits.length, 1);
    assert.equal(heavyHits[0].step, 3934);
    assert.equal(heavyHits[0].raw, 70);
    assert.equal(delayed.enemy.hi.suppress, undefined);

    const spring = runUntil({
        player: { hp: 3000, base: { hp: 3000, atk: 18, armor: 0, speed: 0, spirit: 0 }, slots: slots(["T015"]) },
        enemy: { templateId: "B002", base: { hp: 1000, atk: 0, armor: 0, speed: 0 }, hp: 300 },
        commands: [{ at: 0.5, type: "cast", slot: 0 }], autoEnemy: false,
    }, 9.6);
    assert.ok(spring.events.some(event => event.sourceId === "T015" && event.note === "镇压枯木逢春"));
    const heals = spring.events.filter(event => event.sourceId === "枯木逢春" && event.heal > 0);
    assert.equal(heals.length, 1);
    assert.equal(heals[0].step, 950);
    assert.equal(heals[0].raw, 74);
    assert.equal(spring.enemy.hi.suppress, undefined);

    const steal = createRealmBattle({
        player: { hp: 1200, base: { hp: 1200, atk: 18, armor: 0, speed: 0, spirit: 0 }, slots: slots(["T017"]) },
        enemy: { templateId: "E003", base: { hp: 1200, atk: 0, armor: 0, speed: 0 }, hp: 1200 },
        commands: [{ at: 0, type: "cast", slot: 0 }], autoEnemy: false,
    });
    for (let i = 0; i < 1500 && !steal.result; i += 1) stepRealmBattle(steal);
    assert.equal(steal.player.slots[1].talismanId, "F019");
    assert.equal(steal.player.slots[1].count, 1);
    const stolenFires = steal.events.filter(event => event.sourceId === "妖火术");
    assert.equal(stolenFires.length, 1);
    assert.equal(stolenFires[0].step, 1400);
    assert.ok(steal.events.some(event => event.sourceId === "T017" && event.note === "截获妖火术"));

    const noSteal = runUntil({
        player: { hp: 2000, base: { hp: 2000, atk: 18, armor: 0, speed: 0, spirit: 0 }, slots: slots(["T017"]) },
        enemy: { templateId: "B001", base: { hp: 4000, atk: 0, armor: 0, speed: 0 }, hp: 4000 },
        commands: [{ at: 0, type: "cast", slot: 0 }], autoEnemy: false,
    }, 0.1);
    assert.equal(noSteal.player.slots[1], null);
    const sealHits = noSteal.events.filter(event => event.sourceId === "T017" && event.note === "spell");
    assert.equal(sealHits.length, 2);
    assert.equal(sealHits[0].raw, 120);
    assert.equal(sealHits[1].raw, 84);
});
console.log(`实时战斗内核：${passed} 项通过`);
