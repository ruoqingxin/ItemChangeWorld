const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

const base = process.env.SKILL_BATTLE_URL || "http://127.0.0.1:18095";
const output = path.resolve(__dirname, "../tmp/realm-combat-test/browser");

async function dispatch(page, key) {
    await page.evaluate(name => {
        const node = window.__skillBattlePreview.ui.topView.getElement(name, false);
        if (!node?.visible) throw new Error(`控件不可见：${name}`);
        node.event(Laya.Event.CLICK);
    }, key);
    await page.waitForTimeout(120);
}

async function main() {
    await fs.mkdir(output, { recursive: true });
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.SKILL_BATTLE_BROWSER || chromium.executablePath(),
    });
    try {
        for (const viewport of [{ width: 1280, height: 720 }, { width: 960, height: 540 }]) {
            const context = await browser.newContext({ viewport });
            const page = await context.newPage();
            const errors = [];
            page.on("pageerror", error => errors.push(error.message));
            page.on("console", message => {
                if (message.type() === "error") errors.push(message.text());
            });
            await page.goto(`${base}/?realmCombatTest=1`);
            await page.waitForFunction(() => {
                const view = window.__skillBattlePreview?.view;
                return view?.isOpened && view.panel?.state && view.path.endsWith("/RealmCombatTestView.lh");
            });
            await page.waitForTimeout(220);

            const initial = await page.evaluate(() => {
                const view = window.__skillBattlePreview.view;
                return {
                    sample: view.panel.sampleIndex,
                    enemy: view.panel.enemyIndex,
                    template: view.panel.state.enemy.templateId,
                    step: view.panel.state.stepIndex,
                    title: view.getElement("txt_roundCard", false).text,
                    activeMini: Array.from({ length: 6 }, (_, i) =>
                        view.getElement(`img_btnMini${i}`, false)?.visible).filter(Boolean).length,
                    potionVisible: Array.from({ length: 5 }, (_, i) =>
                        view.getElement(`img_potionSlot${i}`, false)?.visible).filter(Boolean).length,
                    storage: Object.keys(localStorage).sort(),
                };
            });
            assert.equal(initial.sample, 0);
            assert.equal(initial.enemy, 0);
            assert.equal(initial.template, "M001");
            assert(initial.step > 0, "实时时钟没有推进");
            assert.match(initial.title, /^实时 · 均衡/);
            assert.equal(initial.activeMini, 4);
            assert.equal(initial.potionVisible, 0);

            await dispatch(page, "img_btnMain");
            await page.waitForFunction(() => window.__skillBattlePreview.view.panel.state.events
                .some(event => event.sourceId === "F019" && event.note === "施放"));
            assert.equal(await page.evaluate(() =>
                window.__skillBattlePreview.view.panel.state.player.slots[0].count), 0);

            await page.waitForFunction(() =>
                window.__skillBattlePreview.view.panel.state.player.publicCd === 0);
            await dispatch(page, "img_btnMini0");
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.view.panel.selectedSlot), 1);
            await dispatch(page, "img_btnMain");
            await page.waitForFunction(() => window.__skillBattlePreview.view.panel.state.events
                .some(event => event.sourceId === "F022" && event.note === "施放"));

            await dispatch(page, "img_option3");
            await page.waitForFunction(() => window.__skillBattlePreview.view.panel.state.player.retreatLeft >= 0);
            await dispatch(page, "img_option3");
            await page.waitForFunction(() => window.__skillBattlePreview.view.panel.state.player.retreatLeft < 0);

            await dispatch(page, "img_option0");
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.view.panel.sampleIndex), 1);
            await dispatch(page, "img_option2");
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.view.panel.enemyIndex), 1);
            assert.equal(await page.evaluate(() =>
                window.__skillBattlePreview.view.panel.state.enemy.templateId), "M002");

            const after = await page.evaluate(() => ({
                storage: Object.keys(localStorage).sort(),
                notice: window.__skillBattlePreview.view.panel.notice,
            }));
            assert.deepEqual(after.storage, initial.storage, "独立测试页不应写入正式存档");
            assert.match(after.notice, /凡阶演武/);

            const shot = await page.screenshot({
                path: path.join(output, `realm-combat-test-${viewport.width}.png`),
            });
            assert((await sharp(shot).stats()).channels.slice(0, 3).some(channel => channel.stdev > 10),
                "测试画布应有实际内容");
            assert.deepEqual(errors, []);
            await context.close();
        }
    } finally {
        await browser.close();
    }
    console.log("凡阶战斗测试界面：桌面与手机横屏浏览器验证通过");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
