const { chromium } = require("playwright");
const sharp = require("sharp");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { confirmStartup } = require("./lobby-save-test-utils.cjs");
const url = process.env.SKILL_BATTLE_URL || "http://127.0.0.1:18095";
const out = path.resolve(__dirname, "../tmp/combat-release/lobby");
const facilities = ["alchemy", "forge", "talisman", "warehouse", "market", "realm", "compendium"];
const labels = {
    alchemy: "炼丹", forge: "炼器", talisman: "制符", warehouse: "仓库",
    market: "坊市", realm: "秘境入口", compendium: "图鉴",
};
const skins = [
    "img_player_strip", "img_player_portrait", "img_player_frame",
    "img_alchemy_lock", "img_compendium_lock", "img_wish_strip", "img_wish", "img_settings_skin", "img_settings",
    ...facilities.flatMap(name => [`img_${name}_building`, `img_${name}_plate`]),
];

async function checkEditorSnapshot() {
    const prefab = path.resolve(__dirname, "../assets/ui/prefab/module/lobby/LobbyView.lh");
    const meta = JSON.parse(await fs.readFile(prefab + ".meta", "utf8"));
    const snapshot = path.resolve(__dirname, "../library/cache", meta.uuid + ".lh");
    checkBuildings(JSON.parse(await fs.readFile(prefab, "utf8")), "源文件");
    try { checkBuildings(JSON.parse(await fs.readFile(snapshot, "utf8")), "IDE 快照"); }
    catch (error) {
        if (error.code === "ENOENT") return;
        throw error;
    }
}

function checkBuildings(data, source) {
    const images = new Set(), buttons = new Set();
    const visit = node => {
        if (node._$type === "GImage" && node.src) images.add(node.src);
        if (node.name && node.name.startsWith("btn_")) buttons.add(node.name);
        (node._$child || []).forEach(visit);
    };
    visit(data);
    for (const facility of facilities) {
        assert.ok(buttons.has(`btn_${facility}`),
            `大厅${source}缺少 ${facility} 热区；编辑器仍保留旧预制体，需重新加载后再运行。`);
        assert.ok(images.has(`ui/texture/lobby/building-${facility}.webp`),
            `大厅${source}缺少 ${facility} 独立建筑图；编辑器仍保留旧预制体，需重新加载后再运行。`);
    }
    assert.ok(!buttons.has("btn_library") && !images.has("ui/texture/lobby/building-library.png"),
        "IDE 大厅快照仍保留旧功法阁节点；编辑器仍保留旧预制体，需重新加载后再运行。");
}

async function click(page, key, part = null) {
    const point = await page.evaluate(({ key, part }) => {
        const preview = window.__skillBattlePreview;
        const node = preview.ui.topView?.getElement(key, false) || preview.view.getElement(key, false);
        if (!node?.visible || !node.mouseEnabled) throw new Error(`控件不可用：${key}`);
        const target = part ? preview.view.getElement(part) : node;
        // 整景背景按 cover 铺满，边缘建筑在非 16:9 视口会被裁掉一部分，
        // 点击点取「屏幕上可见部分」的中心，避免点在视口外。
        const start = target.localToGlobal(new Laya.Point());
        const end = target.localToGlobal(new Laya.Point(target.width, target.height));
        const center = new Laya.Point(
            (Math.max(start.x, 0) + Math.min(end.x, Laya.stage.width)) / 2,
            (Math.max(start.y, 0) + Math.min(end.y, Laya.stage.height)) / 2);
        const rect = document.querySelector("canvas").getBoundingClientRect();
        return { x: rect.left + center.x * rect.width / Laya.stage.width,
            y: rect.top + center.y * rect.height / Laya.stage.height };
    }, { key, part });
    if (page.touchMode) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(100);
}

async function waitMessageTip(page, message) {
    await page.waitForFunction(expected => {
        const views = window.__skillBattlePreview.ui._openedViewList || [];
        const tip = views.find(view => view.isOpened && String(view.path || "").endsWith("/UIMessageTipView.lh"));
        return tip?.getElement("txt_content")?.text === expected;
    }, message, { timeout: 10000 });
}

async function checkRepair(page) {
    // 只修改隔离浏览器内的测试档，让初始武器需要修理。
    await page.evaluate(() => {
        const trial = window.__skillBattlePreview.trial, config = trial.config;
        const weapon = trial.inventory.items.find(item => item.location.space === "weapon");
        config.fixtures.find(row => row.templateId === weapon.templateId).durability = 1;
        trial.currentConfig = config;
        trial.restartConfirmed(config, 733);
    });
    const read = () => page.evaluate(() => {
        const state = window.__skillBattlePreview.trial.inventory;
        const weapon = state.items.find(item => item.location.space === "weapon");
        return { wish: state.wish, durability: weapon.durability, max: weapon.equipment.maxDurability };
    });
    const open = async () => {
        await click(page, "btn_forge");
        await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.isOpened &&
            window.__skillBattlePreview.ui.topView.path.endsWith("/UIMessageBoxView.lh"));
    };
    const before = await read();
    await open();
    await click(page, "btn_cancel");
    assert.deepEqual(await read(), before, "取消修理应保留愿力和耐久");
    await open();
    const text = await page.evaluate(() => window.__skillBattlePreview.ui.topView.getElement("txt_content").text);
    const cost = Number(text.match(/(\d+) 愿力/)[1]);
    assert.ok(cost > 0);
    await click(page, "btn_ok");
    const after = await read();
    assert.equal(after.wish, before.wish - cost);
    assert.equal(after.durability, before.max);
    assert.equal(await page.evaluate(() => window.__skillBattlePreview.view.getElement("txt_wish_amount").text), String(after.wish));
    await click(page, "btn_forge");
    await waitMessageTip(page, "当前装备无需修理");
    assert.deepEqual(await read(), after, "满耐久时不重复收费");
}

async function waitLobby(page) {
    await page.waitForFunction(() => window.__skillBattlePreview?.view?.isOpened &&
        window.__skillBattlePreview.view.path.endsWith("/LobbyView.lh"));
    await page.waitForFunction(keys => keys.every(key => {
        const image = window.__skillBattlePreview.view.getElement(key, false);
        return image?.visible && image.texture?.bitmap && image.texture.width > 0 && image.texture.height > 0;
    }), skins);
}

async function screenshot(page, name) {
    const bytes = await page.screenshot({ path: path.join(out, name + ".png") });
    const stats = await sharp(bytes).stats();
    // 设置/发现存档等暗色弹窗整体亮度低但画面清晰；仅排除空白画布（stdev 接近 0）。
    assert.ok(stats.channels.slice(0, 3).some(channel => channel.stdev > 8), "场景画布非空");
}

async function assertLayout(page) {
    const issues = await page.evaluate(expectedLabels => {
        const view = window.__skillBattlePreview.view, issues = [];
        const facilities = ["alchemy", "forge", "talisman", "warehouse", "market", "realm", "compendium"];
        const bounds = node => {
            const a = node.localToGlobal(new Laya.Point());
            const b = node.localToGlobal(new Laya.Point(node.width, node.height));
            return { left: a.x, top: a.y, right: b.x, bottom: b.y };
        };
        const intersects = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 &&
            a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
        const buttons = facilities.map(name => ({ name, box: bounds(view.getElement("btn_" + name)) }));
        const hud = ["box_player", "box_wish", "btn_settings"].map(key => bounds(view.getElement(key)));
        for (const key of ["img_player_strip", "img_player_portrait", "img_player_frame", "txt_player_name",
            "txt_player_realm", "img_wish_strip", "img_wish", "txt_wish_amount",
            "img_settings_skin", "img_settings"]) {
            const node = view.getElement(key), box = bounds(node);
            if (box.left < 0 || box.top < 0 || box.right > Laya.stage.width + 0.5 ||
                box.bottom > Laya.stage.height + 0.5) issues.push(key + "顶部控件超出视口");
            if (node instanceof Laya.GTextField) {
                node.textIns.typeset(true);
                if (node.textIns.textWidth > node.width + 1 || node.textIns.textHeight > node.height + 1)
                    issues.push(key + "顶部文字溢出");
            }
        }
        if (hud.some((box, index) => hud.slice(index + 1).some(other => intersects(box, other))))
            issues.push("顶部信息栏相互重叠");
        for (const name of facilities) {
            // 整景背景按 cover 铺满，非 16:9 视口会裁掉画面边缘，热区允许越过视口，
            // 但必须仍有可见命中区；名称牌与文字则必须完整留在视口内。
            for (const key of ["btn_" + name, "img_" + name + "_plate", "txt_" + name]) {
                const node = view.getElement(key), box = bounds(node);
                if (key.startsWith("btn_")) {
                    if (box.right <= 0 || box.left >= Laya.stage.width ||
                        box.bottom <= 0 || box.top >= Laya.stage.height) issues.push(key + "完全移出视口");
                } else if (box.left < -0.5 || box.top < -0.5 || box.right > Laya.stage.width + 0.5 ||
                    box.bottom > Laya.stage.height + 0.5) issues.push(key + "超出视口");
                if (node instanceof Laya.GTextField) {
                    node.textIns.typeset(true);
                    if (node.textIns.textWidth > node.width + 1 || node.textIns.textHeight > node.height + 1)
                        issues.push(key + "文字溢出");
                    const fontSize = node.fontSize * (box.bottom - box.top) / node.height;
                    // 定版字号阶：名签统一 21px（heading 档）
                    if (Math.abs(fontSize - 21) > 0.01) issues.push(key + "字号随建筑缩放");
                }
            }
            const plate = bounds(view.getElement("img_" + name + "_plate"));
            if (Math.abs(plate.right - plate.left - 152) > 0.01 ||
                Math.abs(plate.bottom - plate.top - 40) > 0.01) issues.push(name + "名称牌尺寸不统一");
            const building = bounds(view.getElement("img_" + name + "_building"));
            if (building.right - building.left < 60 || building.bottom - building.top < 60)
                issues.push(name + "独立建筑图过小");
            if (view.getElement("txt_" + name).text !== expectedLabels[name])
                issues.push(name + "名称不正确");
        }
        buttons.forEach((button, i) => {
            if (hud.some(box => intersects(button.box, box))) issues.push(button.name + "遮挡状态栏");
            for (const other of buttons.slice(i + 1))
                if (intersects(button.box, other.box)) issues.push(button.name + "与" + other.name + "热区重叠");
        });
        const background = bounds(view.getElement("img_courtyard"));
        if (background.left > 0.5 || background.top > 0.5 || background.right < Laya.stage.width - 0.5 ||
            background.bottom < Laya.stage.height - 0.5) issues.push("背景未铺满");
        const image = view.getElement("img_courtyard");
        if (Math.abs(image.width / image.height - 16 / 9) > 0.001) issues.push("背景被拉伸");
        if (view.getElement("box_courtyard").scaleX !== 1) issues.push("背景容器带动建筑裁切");
        return issues;
    }, labels);
    assert.deepEqual(issues, []);
}

(async () => {
    await fs.mkdir(out, { recursive: true });
    await checkEditorSnapshot();
    const browser = await chromium.launch({ headless: true,
        executablePath: process.env.SKILL_BATTLE_BROWSER,
        channel: process.env.SKILL_BATTLE_BROWSER ? undefined : "chromium" });
    try {
        const repairPage = await browser.newPage();
        await repairPage.goto(url);
        await confirmStartup(repairPage);
        await waitLobby(repairPage);
        await checkRepair(repairPage);
        await repairPage.close();
        console.log("通过修理费用确认、取消、余额刷新和满耐久保护");
        for (const [name, width, height, touch] of [
            ["desktop", 1280, 720, false], ["wide", 1560, 720, false], ["mobile", 844, 390, true],
            ["tablet", 1024, 768, true], ["laptop", 1440, 900, false], ["ultrawide", 2560, 1080, false],
            ["compact", 667, 375, true],
        ]) {
            const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
            const page = await context.newPage(), errors = [];
            page.touchMode = touch;
            page.on("pageerror", error => errors.push(error.message));
            await page.goto(url);
            await confirmStartup(page);
            await waitLobby(page);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.trial.inventory.phase), "preparation",
                "进入大厅前已确认创建整备存档");
            await assertLayout(page);
            await screenshot(page, "lobby-" + name);
            if (name === "desktop") {
                for (const size of [{ width: 1560, height: 720 }, { width: 1024, height: 768 },
                    { width: 2560, height: 1080 }, { width, height }]) {
                    await page.setViewportSize(size);
                    await page.waitForTimeout(150);
                    await assertLayout(page);
                }
                await click(page, "btn_alchemy");
                await waitMessageTip(page, "炼丹炉尚未开放");
                assert.equal(await page.evaluate(() => {
                    const views = window.__skillBattlePreview.ui._openedViewList || [];
                    const tip = views.find(view => view.isOpened && String(view.path || "").endsWith("/UIMessageTipView.lh"));
                    return !!tip?.view?.mouseThrough;
                }), true, "浮动提示不拦截大厅点击");
                await screenshot(page, "lobby-notice-" + name);
            }
            for (const [key, message] of [
                ["btn_alchemy", "炼丹炉尚未开放"], ["btn_forge", "当前装备无需修理"],
                ["btn_compendium", "图鉴尚未开放"],
            ]) {
                const facility = key.slice(4);
                for (const part of [null, "img_" + facility + "_plate"]) {
                    await click(page, key, part);
                    await waitMessageTip(page, message);
                }
            }
            for (const part of [null, "img_market_plate"]) {
                const saved = await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1"));
                await click(page, "btn_market", part);
                await page.waitForFunction(() => window.__skillBattlePreview.view.path.endsWith("/MarketView.lh") &&
                    window.__skillBattlePreview.view.isOpened);
                await screenshot(page, "lobby-market-" + name);
                await click(page, "btn_close");
                await waitLobby(page);
                assert.equal(await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1")), saved);
            }
            await click(page, "btn_settings");
            await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/LobbySettingsView.lh"));
            await screenshot(page, "lobby-settings-" + name);
            await click(page, "btn_music");
            await click(page, "btn_sound");
            assert.deepEqual(await page.evaluate(() => [Laya.SoundManager.musicMuted, Laya.SoundManager.soundMuted]), [true, true]);
            await click(page, "btn_close");
            await click(page, "btn_talisman", "img_talisman_plate");
            await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/TalismanCraftView.lh"));
            await screenshot(page, "lobby-talisman-" + name);
            await click(page, "btn_back");
            await waitLobby(page);
            await click(page, "btn_warehouse", "img_warehouse_plate");
            await page.waitForFunction(() => window.__skillBattlePreview.view.path.endsWith("/SkillBattleInventoryView.lh") &&
                window.__skillBattlePreview.view.isOpened);
            await screenshot(page, "lobby-warehouse-" + name);
            await click(page, "btn_close");
            await waitLobby(page);
            await click(page, "btn_realm");
            await page.waitForFunction(() => window.__skillBattlePreview.view.path.endsWith("/RealmEntryView.lh") &&
                window.__skillBattlePreview.view.isOpened);
            await screenshot(page, "lobby-preparation-" + name);
            const saved = await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1"));
            assert.ok(saved);
            await click(page, "btn_back");
            await waitLobby(page);
            assert.equal(await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1")), saved,
                "返回大厅不修改已准备的物品或探索状态");
            await page.reload();
            await confirmStartup(page);
            await waitLobby(page);
            assert.deepEqual(await page.evaluate(() => [Laya.SoundManager.musicMuted, Laya.SoundManager.soundMuted]), [true, true]);
            await click(page, "btn_realm");
            await page.waitForFunction(() => window.__skillBattlePreview.view.path.endsWith("/RealmEntryView.lh") &&
                window.__skillBattlePreview.view.isOpened);
            await click(page, "btn_primary");
            await page.waitForFunction(() => window.__skillBattlePreview.view.path.endsWith("/RealmMapSelectView.lh") &&
                window.__skillBattlePreview.view.isOpened);
            await click(page, "btn_primary");
            await page.waitForFunction(() => window.__skillBattlePreview.trial.inventory?.phase === "active");
            await page.reload();
            await confirmStartup(page);
            await page.waitForFunction(() => window.__skillBattlePreview?.panel?.pageRole === "map");
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.trial.inventory.phase), "active",
                "刷新进行中的探索仍恢复原地图");
            assert.deepEqual(await page.evaluate(() => [Laya.SoundManager.musicMuted, Laya.SoundManager.soundMuted]), [true, true]);
            assert.deepEqual(errors, []);
            await context.close();
            console.log(`通过 ${name}：建筑与名称完整、热区无重叠、背景铺满、实际点击/触摸、设置及往返恢复`);
        }
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
