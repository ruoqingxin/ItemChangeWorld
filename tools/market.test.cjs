const assert = require("node:assert/strict");
const { config, tables, load } = require("./config-fixture.cjs");
const { MarketConfigUtils } = load("module/market/utils/MarketConfigUtils.js");
const { MarketRules } = load("module/market/utils/MarketRules.js");
const { InventoryRules } = load("module/inventory/utils/InventoryRules.js");
const { ExpeditionRules } = load("module/expedition/utils/ExpeditionRules.js");
const { ExpeditionRunManager } = load("module/expedition/manager/ExpeditionRunManager.js");
const { SkillBattleManager } = load("module/skillBattle/manager/SkillBattleManager.js");
const goods = MarketConfigUtils.read(tables), clone = structuredClone;
const bag = { space: "bag", x: 1, y: 0, rotated: true };
let checks = 0;
function test(name, body) { body(); checks++; console.log("通过", name); }
function session(cfg = config) {
    const data = new Map();
    const storage = { fail: false, getItem: key => data.get(key) ?? null,
        setItem(key, value) { if (this.fail) throw Error("写入失败"); data.set(key, value); },
        removeItem: key => data.delete(key) };
    const create = () => new ExpeditionRunManager(new SkillBattleManager(), storage, () => 1000, cfg);
    const manager = create(); manager.prepare(cfg, 733);
    return { manager, storage, create };
}
// 出售起始仓库补给换愿力；高阶用例追加一件高回收材料来源以覆盖多次符箓买卖的差额。
const richConfig = clone(config);
richConfig.fixtures.push({ id: 20, templateId: 311, count: 30, durability: 0, node: 0 });
richConfig.fixtures.push({ id: 21, templateId: 311, count: 30, durability: 0, node: 0 });
function sellWarehouse(manager) {
    for (const item of manager.inventory.items.filter(i => i.location.space === "warehouse"))
        manager.inventoryCommand({ type: "sell", uid: item.uid, from: item.location });
}
function sell(manager, uid) {
    const state = InventoryRules.bagProjection(config, manager.inventory).state;
    const item = uid ? state.items.find(row => row.uid === uid) : state.items.find(row => row.location.space === "bag");
    return manager.sellMarketItem(item.uid, item.location);
}
function fit(save, offer) {
    const template = config.templates.find(row => row.id === offer.itemId);
    // 符箓不再进入背包，坊市购买时直接登记到符箓区域；其余商品仍走八列背包落点。
    if (template.kind === "talisman") {
        const to = { space: "talismanStore" };
        const state = ExpeditionRules.apply(config, save.state, { type: "buyMarketGoods", offer, to }, 1000, save.seed).state;
        return { to, state };
    }
    for (const rotated of template.rotate ? [false, true] : [false])
        for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
            const to = { space: "bag", x, y, rotated };
            try {
                const state = ExpeditionRules.apply(config, save.state, { type: "buyMarketGoods", offer, to }, 1000, save.seed).state;
                return { to, state };
            } catch {}
        }
    throw Error("未找到背包落点：" + offer.itemId);
}
test("330件真实商品引用完整，符箓售价与限购来自生成表（符箓限购10、其余1）", () => {
    assert.equal(goods.length, 330);
    assert.deepEqual(goods.map(row => row.itemId), config.templates.map(row => row.id));
    const talismanIds = new Set(config.templates.filter(row => row.kind === "talisman").map(row => row.id));
    const talismanGoods = goods.filter(row => talismanIds.has(row.itemId));
    assert.equal(talismanGoods.length, 138);
    assert(talismanGoods.every(row => row.price >= 60 && row.price % 5 === 0));
    assert(goods.filter(row => !talismanIds.has(row.itemId)).every(row => row.price === 0));
    assert(goods.every(row => row.limitCount === (talismanIds.has(row.itemId) ? 10 : 1) && row.enabled));
});
test("六类货架覆盖全部商品、多格不重叠且九页武器全部可达", () => {
    const state = ExpeditionRules.start(config, 733, "expedition_1000_733"), seen = new Set();
    for (const category of ["weapon", "armor", "accessory", "container", "material", "talisman"]) {
        const shelf = MarketRules.shelf(config, state, goods, category, 733), cells = new Set();
        assert(shelf.length);
        if (category === "weapon") assert.equal(Math.max(...shelf.map(row => row.slot.page)) + 1, 9);
        for (const { offer, item, slot } of shelf) {
            assert(!seen.has(offer.id)); seen.add(offer.id);
            const t = config.templates.find(row => row.id === item.templateId);
            assert(slot.x + t.width <= 8 && slot.y + t.height <= 7);
            for (let y = slot.y; y < slot.y + t.height; y++) for (let x = slot.x; x < slot.x + t.width; x++) {
                const key = `${slot.page}:${x}:${y}`; assert(!cells.has(key)); cells.add(key);
            }
        }
    }
    assert.equal(seen.size, 330);
});
test("拖动预览不保存，落点购买入背包且装备与预览一致，限购读档保持", () => {
    const { manager, storage, create } = session(), before = manager.archive, text = storage.getItem(ExpeditionRunManager.key);
    const offer = goods[0], preview = MarketRules.preview(config, before.state, offer, 733);
    const command = { type: "buyMarketGoods", offer, to: bag };
    const expected = manager.previewMarketTrade(command).state;
    assert.deepEqual(manager.archive, before); assert.equal(storage.getItem(ExpeditionRunManager.key), text);
    manager.buyMarketGoods(offer.id, goods, bag);
    assert.deepEqual(manager.inventory, expected);
    const bought = manager.inventory.items.find(row => row.uid === preview.uid);
    assert.deepEqual(bought, { ...preview, location: bag });
    assert.equal(manager.inventory.bagColumns, 8);
    assert.equal(manager.inventory.wish, before.state.wish);
    assert.equal(manager.inventory.revision, before.state.revision + 1);
    assert.deepEqual(manager.inventory.items.filter(row => row.location.space === "warehouse"),
        before.state.items.filter(row => row.location.space === "warehouse"));
    const restored = create(); assert.equal(restored.error, "");
    assert.deepEqual(restored.archive, manager.archive);
    assert.throws(() => restored.buyMarketGoods(offer.id, goods, bag), /限购/);
});
test("背包拖入坊市出售按回收价到账，原物移除且重复出售拒绝", () => {
    const { manager, create } = session(), before = manager.archive;
    const item = InventoryRules.bagProjection(config, before.state).state.items.find(row => row.location.space === "bag");
    const price = config.templates.find(row => row.id === item.templateId).recyclePrice;
    manager.previewMarketTrade({ type: "sellMarketItem", uid: item.uid, from: item.location });
    assert.deepEqual(manager.archive, before);
    sell(manager, item.uid);
    const after = manager.archive;
    assert.equal(after.state.items.find(row => row.uid === item.uid).location.space, "consumed");
    assert.equal(after.state.wish, before.state.wish + price);
    assert.equal(after.state.revision, before.state.revision + 1);
    assert.throws(() => manager.sellMarketItem(item.uid, item.location), /背包/);
    assert.deepEqual(manager.archive, after); assert.deepEqual(create().archive, after);
});
test("重复购买、过期拖动和其他标签页覆盖均不增发物品", () => {
    const { manager, create, storage } = session(), other = create(), token = manager.token;
    manager.buyMarketGoods(goods[0].id, goods, bag, token);
    const text = storage.getItem(ExpeditionRunManager.key), before = manager.archive;
    assert.throws(() => manager.buyMarketGoods(goods[1].id, goods, bag, token), /过期/);
    assert.throws(() => manager.buyMarketGoods(goods[0].id, goods, bag), /限购/);
    assert.throws(() => other.buyMarketGoods(goods[1].id, goods, bag), /其他页面/);
    assert.deepEqual(manager.archive, before); assert.equal(storage.getItem(ExpeditionRunManager.key), text);
});
test("买卖保存失败均整笔回滚，重试只成交一次", () => {
    const { manager, storage } = session();
    const item = manager.inventory.items.find(row => row.location.space === "bag");
    let before = manager.archive, text = storage.getItem(ExpeditionRunManager.key);
    storage.fail = true;
    assert.throws(() => sell(manager, item.uid), /写入失败/);
    assert.deepEqual(manager.archive, before); assert.equal(storage.getItem(ExpeditionRunManager.key), text);
    storage.fail = false; sell(manager, item.uid);
    const catalog = [{ ...goods[0], price: 1 }];
    before = manager.archive; text = storage.getItem(ExpeditionRunManager.key); storage.fail = true;
    assert.throws(() => manager.buyMarketGoods(catalog[0].id, catalog, bag), /写入失败/);
    assert.deepEqual(manager.archive, before); assert.equal(storage.getItem(ExpeditionRunManager.key), text);
    storage.fail = false; manager.buyMarketGoods(catalog[0].id, catalog, bag);
    assert.equal(manager.inventory.wish, before.state.wish - 1);
    assert.equal(MarketRules.purchased(manager.inventory, catalog[0].id), 1);
});
test("松手时碰撞、越界、末行空格、非法目标和旋转均拒绝且不扣限购", () => {
    const { manager } = session(), before = manager.archive;
    for (const to of [
        { ...bag, x: 0 }, { ...bag, x: -1 }, { ...bag, x: 5 }, { ...bag, y: 1 },
        { ...bag, rotated: false }, { ...bag, rotated: "true" }, { space: "warehouse" },
        { space: "weapon" }, { space: "safe", x: 0, y: 0, rotated: false }, null,
    ]) {
        assert.throws(() => manager.buyMarketGoods(goods[0].id, goods, to));
        assert.deepEqual(manager.archive, before);
    }
});
test("商品可拖入空护甲栏、空饰品栏、空武器栏与空容器栏直接购入，非空或错位拒绝", () => {
    const { manager, create } = session();
    const offerOf = kind => goods.find(row => config.templates.find(t => t.id === row.itemId).kind === kind);
    const armor = offerOf("armor"), accessory = offerOf("accessory");
    manager.buyMarketGoods(armor.id, goods, { space: "armor" });
    let state = manager.inventory;
    assert.deepEqual(state.items.find(row => row.location.space === "armor").location, { space: "armor" });
    assert.equal(state.items.find(row => row.location.space === "armor").durability,
        config.templates.find(t => t.id === armor.itemId).weaponDurability);
    manager.buyMarketGoods(accessory.id, goods, { space: "accessory" });
    state = manager.inventory;
    assert.deepEqual(state.items.find(row => row.location.space === "accessory").location, { space: "accessory" });
    assert.deepEqual(create().archive, manager.archive);
    let before = manager.archive;
    assert.throws(() => manager.buyMarketGoods(offerOf("weapon").id, goods, { space: "armor" }), /武器只能拖入空武器栏/);
    assert.throws(() => manager.buyMarketGoods(offerOf("weapon").id, goods, { space: "weapon" }), /武器栏不是空的/);
    assert.throws(() => manager.buyMarketGoods(offerOf("armor").id + 1, goods, { space: "armor" }), /护甲栏不是空的/);
    assert.throws(() => manager.buyMarketGoods(offerOf("container").id, goods, { space: "container" }), /容器栏不是空的/);
    assert.throws(() => manager.buyMarketGoods(offerOf("weapon").id, goods, { space: "container" }), /武器只能拖入空武器栏/);
    assert.throws(() => manager.buyMarketGoods(offerOf("container").id, goods, { space: "weapon" }), /纳虚器只能拖入空容器栏/);
    assert.throws(() => manager.buyMarketGoods(offerOf("accessory").id + 1, goods, { space: "accessory", x: 0 }), /不能指定格坐标/);
    assert.deepEqual(manager.archive, before);
    // 空武器栏与空容器栏：先把原有装备与背包物品卸回仓库，再直接拖入购买。
    const start = ExpeditionRules.start(config, 733, "expedition_1000_733"), empty = clone(start);
    for (const space of ["weapon", "container", "bag"]) {
        const item = empty.items.find(row => row.location.space === space);
        item.location = { space: "warehouse" };
    }
    const afterWeapon = ExpeditionRules.apply(config, empty,
        { type: "buyMarketGoods", offer: offerOf("weapon"), to: { space: "weapon" } }, 1000, 733).state;
    const weapon = afterWeapon.items.find(row => row.location.space === "weapon");
    assert.equal(weapon.templateId, offerOf("weapon").itemId);
    assert.deepEqual(weapon.location, { space: "weapon" });
    assert.equal(weapon.durability, config.templates.find(t => t.id === offerOf("weapon").itemId).weaponDurability);
    const afterContainer = ExpeditionRules.apply(config, empty,
        { type: "buyMarketGoods", offer: offerOf("container"), to: { space: "container" } }, 1000, 733).state;
    const container = afterContainer.items.find(row => row.location.space === "container");
    assert.equal(container.templateId, offerOf("container").itemId);
    assert.deepEqual(container.location, { space: "container" });
    assert.equal(afterContainer.items.filter(row => row.location.space === "container").length, 1);
    assert.throws(() => ExpeditionRules.apply(config, empty,
        { type: "buyMarketGoods", offer: offerOf("weapon"), to: { space: "armor" } }, 1000, 733), /武器只能拖入空武器栏/);
});
test("商品可拖入归真匣空位直接购入，占用、越界、禁用与非法旋转拒绝", () => {
    const { manager, create } = session();
    const safeOffers = goods.filter(row => {
        const t = config.templates.find(t => t.id === row.itemId);
        return t.safe && t.width <= 1 && t.height <= 1 && t.kind !== "talisman";
    });
    assert.ok(safeOffers.length >= 2);
    manager.buyMarketGoods(safeOffers[0].id, goods, { space: "safe", x: 1, y: 0, rotated: false });
    let state = manager.inventory;
    assert.deepEqual(state.items.find(row => row.uid.endsWith(`:market:${safeOffers[0].id}:1`)).location,
        { space: "safe", x: 1, y: 0, rotated: false });
    assert.deepEqual(create().archive, manager.archive);
    let before = manager.archive;
    assert.throws(() => manager.buyMarketGoods(safeOffers[1].id, goods, { space: "safe", x: 1, y: 0, rotated: false }), /已有物品/);
    assert.throws(() => manager.buyMarketGoods(safeOffers[1].id, goods, { space: "safe", x: 2, y: 0, rotated: false }), /空间不足/);
    assert.throws(() => manager.buyMarketGoods(safeOffers[1].id, goods, { space: "safe", x: 0, y: 0, rotated: true }), /旋转无效/);
    assert.throws(() => manager.buyMarketGoods(safeOffers[1].id, goods, { space: "safe", x: 0, y: 0 }), /旋转无效/);
    assert.throws(() => manager.buyMarketGoods(safeOffers[1].id, goods, { space: "safe", x: 0, y: 0, rotated: false, extra: 1 }), /落点无效/);
    assert.throws(() => manager.buyMarketGoods(goods[0].id, goods, { space: "safe", x: 0, y: 0, rotated: false }), /归真匣禁止装备/);
    assert.throws(() => manager.buyMarketGoods(safeOffers[1].id, goods, { space: "warehouse" }), /商品只能拖入/);
    assert.deepEqual(manager.archive, before);
    manager.buyMarketGoods(safeOffers[1].id, goods, { space: "safe", x: 0, y: 0, rotated: false });
    state = manager.inventory;
    assert.deepEqual(state.items.find(row => row.uid.endsWith(`:market:${safeOffers[1].id}:1`)).location,
        { space: "safe", x: 0, y: 0, rotated: false });
    assert.equal(state.items.filter(row => row.location.space === "safe").length, 2);
    assert.deepEqual(create().archive, manager.archive);
});
test("无背包与负重超限拒绝购买，装备、斗法匣和仓库物品不能直接出售", () => {
    const { manager } = session(), before = manager.archive;
    const heavy = goods.find(row => config.templates.find(t => t.id === row.itemId).weight === 7);
    const reduced = { ...config, weight: { ...config.weight, base: 1 } };
    assert.throws(() => ExpeditionRules.apply(reduced, before.state, { type: "buyMarketGoods", offer: heavy, to: bag }, 1000, 733), /负重/);
    const noBag = clone(before.state);
    noBag.items.find(row => row.location.space === "container").location = { space: "warehouse" };
    assert.throws(() => ExpeditionRules.apply(config, noBag, { type: "buyMarketGoods", offer: goods[0], to: bag }, 1000, 733));
    for (const item of before.state.items.filter(row => row.location.space !== "bag")) {
        assert.throws(() => manager.sellMarketItem(item.uid, item.location), /背包/);
        assert.deepEqual(manager.archive, before);
    }
    const item = before.state.items.find(row => row.location.space === "bag");
    assert.throws(() => manager.sellMarketItem(item.uid, { ...item.location, x: 6 }), /来源/);
});
test("愿力不足、下架、缺少引用和非法售价数量均拒绝", () => {
    const { manager } = session(), before = manager.archive;
    for (const invalid of [
        // 新档初始愿力 10 万，用超过余额的售价覆盖「愿力不足」拒绝。
        { price: 100001 }, { enabled: false }, { itemId: 101 }, { price: -1 },
        { price: 0.5 }, { limitCount: 0 }, { limitCount: -1 }, { id: 0 },
    ]) {
        const offer = { ...goods[0], ...invalid };
        assert.throws(() => manager.buyMarketGoods(offer.id, [offer], bag));
        assert.deepEqual(manager.archive, before);
    }
    assert.throws(() => manager.buyMarketGoods(99999, goods, bag));
    const original = tables.market_goods.getDataList()[0];
    for (const invalid of [{ item_id: 101 }, { price: -1 }, { limit_count: 0 }, { enabled: 2 }])
        assert.throws(() => MarketConfigUtils.read({
            item: tables.item, market_goods: { getDataList: () => [{ ...original, ...invalid }] },
        }));
});
test("局内买卖及绕过专用入口拒绝", () => {
    const { manager } = session(), item = manager.inventory.items.find(row => row.location.space === "bag");
    manager.inventoryCommand({ type: "enter" }); const before = manager.archive;
    assert.throws(() => manager.buyMarketGoods(goods[0].id, goods, bag), /局外/);
    assert.throws(() => manager.sellMarketItem(item.uid, item.location), /局外/);
    assert.throws(() => manager.mapCommand({ type: "buyMarketGoods", offer: goods[0], to: bag }), /专用入口/);
    assert.throws(() => manager.mapCommand({ type: "sellMarketItem", uid: item.uid, from: item.location }), /专用入口/);
    assert.deepEqual(manager.archive, before);
});
test("买入再出售不恢复限购，未来改价不改变成交重放", () => {
    const { manager, create } = session();
    manager.buyMarketGoods(goods[0].id, goods, bag);
    const uid = manager.inventory.items.find(row => row.uid.includes(":market:")).uid;
    sell(manager, uid);
    assert.equal(MarketRules.remaining(manager.inventory, goods[0]), 0);
    assert.throws(() => manager.buyMarketGoods(goods[0].id, goods.map(row => ({ ...row, price: 10 })), bag), /限购/);
    assert.deepEqual(create().archive, manager.archive);
});
test("全部330件可逐件购入（符箓入符箓区域、其余入背包），满耐久、出售及限购完整重放", () => {
    const { manager } = session();
    const talismanIds = new Set(config.templates.filter(row => row.kind === "talisman").map(row => row.id));
    // 以成交快照价 0 重放全部商品，验证改价与成交快照互不影响。
    const replayGoods = goods.map(row => talismanIds.has(row.itemId) ? { ...row, price: 0 } : row);
    const large = goods.find(row => row.itemId === 1211), first = fit(manager.archive, large);
    manager.buyMarketGoods(large.id, goods, first.to);
    const backpack = manager.inventory.items.find(row => row.uid.includes(":market:"));
    manager.inventoryCommand(InventoryRules.containerPlan(config, manager.inventory, backpack.uid));
    const save = manager.archive;
    for (const offer of replayGoods.filter(row => row.id !== large.id)) {
        const next = fit(save, offer), command = { type: "buyMarketGoods", offer, to: next.to };
        save.state = next.state; save.commands.push({ at: 1000, command });
        const item = save.state.items.find(row => row.uid === `${save.runId}:market:${offer.id}:1`);
        const expected = config.templates.find(row => row.id === offer.itemId).kind === "talisman" ? "talismanStore" : "bag";
        assert.equal(item.location.space, expected);
        if (item.equipment) assert.equal(item.durability, item.equipment.maxDurability);
        const sell = { type: "sellMarketItem", uid: item.uid, from: item.location };
        save.state = ExpeditionRules.apply(config, save.state, sell, 1000, 733).state;
        save.commands.push({ at: 1000, command: sell });
    }
    assert.equal(save.state.marketPurchases.length, 330);
    assert(save.state.marketPurchases.every(row => row.count === 1));
    ExpeditionRunManager.validate(save);
    const tampered = clone(save); tampered.state.marketPurchases[0].count = 2;
    assert.throws(() => ExpeditionRunManager.validate(tampered), /重放/);
});
test("符箓商品可指定落入符箓区域空槽，占用槽位拒绝且不扣款", () => {
    const { manager, create } = session();
    const offers = goods.filter(row => config.templates.find(t => t.id === row.itemId).kind === "talisman");
    assert.ok(offers.length >= 2);
    sellWarehouse(manager);
    const before = manager.archive, to = { space: "talismanStore", storeSlot: 7 };
    manager.buyMarketGoods(offers[0].id, goods, to);
    const after = manager.archive;
    assert.equal(after.state.talismanStore.length, 18);
    assert.equal(after.state.talismanStore[7], offers[0].itemId);
    assert.equal(after.state.wish, before.state.wish - offers[0].price);
    const item = after.state.items.find(row => row.location.space === "talismanStore" && row.templateId === offers[0].itemId);
    assert.ok(item, "指定槽位购买的符箓未存入符箓区域");
    assert.deepEqual(create().archive, after);
    const raw = JSON.stringify(after);
    assert.throws(() => manager.buyMarketGoods(offers[1].id, goods, to), /该格已有符箓/);
    assert.equal(JSON.stringify(manager.archive), raw);
});
test("符箓商品每件限购10张，买满后第11张拒绝且不扣存档", () => {
    const { manager, create } = session(richConfig);
    sellWarehouse(manager);
    const offer = goods.find(row => config.templates.find(t => t.id === row.itemId)?.kind === "talisman");
    assert.equal(offer.limitCount, 10);
    assert.equal(MarketRules.remaining(manager.inventory, offer), 10);
    for (let i = 1; i <= 10; i++) {
        manager.buyMarketGoods(offer.id, goods, { space: "talismanStore" });
        assert.equal(MarketRules.remaining(manager.inventory, offer), 10 - i);
        const item = manager.inventory.items.find(row => row.uid === `${manager.inventory.runId}:market:${offer.id}:${i}`);
        assert.equal(item.location.space, "talismanStore");
        manager.sellMarketItem(item.uid, item.location);
    }
    const before = manager.archive;
    assert.throws(() => manager.buyMarketGoods(offer.id, goods, { space: "talismanStore" }), /限购/);
    assert.deepEqual(manager.archive, before);
    const restored = create();
    assert.equal(restored.archive.state.marketPurchases.find(row => row.goodsId === offer.id).count, 10);
});
test("符箓售价、回收与制符配方成本按同一公式联动", () => {
    const talismans = config.templates.filter(row => row.kind === "talisman");
    const offers = new Map(goods.map(row => [row.itemId, row]));
    assert.equal(config.recipes.length, talismans.length);
    const up5 = cost => Math.floor((Math.trunc(cost * 1.45) + 4) / 5) * 5;
    const down5 = cost => Math.floor(Math.trunc(cost * 0.55) / 5) * 5;
    for (const recipe of config.recipes) {
        const output = talismans.find(t => t.id === recipe.itemId);
        assert.ok(output && recipe.makeCount === 1 && recipe.materials.length >= 1);
        let materialCost = 0;
        for (const m of recipe.materials) {
            const mat = config.templates.find(t => t.id === m.itemId);
            assert.ok(mat && mat.kind === "material" && m.count >= 1);
            materialCost += mat.recyclePrice * m.count;
        }
        const cost = materialCost + recipe.wishCost;
        const offer = offers.get(recipe.itemId);
        assert.ok(offer, "符箓缺少坊市商品");
        assert.equal(offer.price, up5(cost), `售价不符：${output.name}`);
        assert.equal(output.recyclePrice, down5(cost), `回收不符：${output.name}`);
        assert.ok(output.recyclePrice > 0 && output.recyclePrice < offer.price, `回收应低于售价：${output.name}`);
    }
});
console.log(`坊市：${checks}组背包买卖、落点、限购与存档边界通过`);
