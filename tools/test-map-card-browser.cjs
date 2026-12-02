const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { confirmStartup } = require('./lobby-save-test-utils.cjs');
const { load, config } = require('./config-fixture.cjs');
const { ExpeditionRules: Rules } = load('module/expedition/utils/ExpeditionRules.js');

const output = path.resolve(__dirname, '../tmp/map-card/browser');
const url = process.env.SKILL_BATTLE_URL || 'http://127.0.0.1:18095';
const maps = Array.from({ length: 128 }, (_, i) => {
    const seed = i + 1;
    const s = Rules.apply(config, Rules.start(config, seed, `layout-${seed}`), { type: 'enter' }, 1000, seed).state;
    return { runId: s.runId, map: s.map };
});
async function point(page, key) {
    return page.evaluate(key => {
        const v = window.__skillBattlePreview;
        const n = v.panel?.buttons?.[key] || v.panel?.nodes?.[key] || v.view.getElement(key, false);
        if (!n?.visible) throw Error(`控件不可见：${key}`);
        const p = n.localToGlobal(new Laya.Point(n.width / 2, n.height / 2));
        const r = document.querySelector('canvas').getBoundingClientRect();
        return { x: r.left + p.x * r.width / Laya.stage.width, y: r.top + p.y * r.height / Laya.stage.height };
    }, key);
}
async function click(page, key) {
    const p = await point(page, key);
    if (page.touchMode) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
}
async function settled(page) {
    await page.waitForFunction(() => {
        const p = window.__skillBattlePreview.panel;
        return p.opened && !p.movement && !p.mapBatchTransition;
    });
}
async function travel(page, id) {
    await click(page, `expNode${id}`);
    await page.waitForFunction(id => window.__skillBattlePreview.trial.inventory.node === id, id);
    await settled(page);
}
async function snapshot(page) {
    return page.evaluate(() => JSON.stringify(window.__skillBattlePreview.trial.archive));
}
async function main() {
    await fs.mkdir(output, { recursive: true });
    const browser = await chromium.launch({ headless: true,
        executablePath: process.env.SKILL_BATTLE_BROWSER || chromium.executablePath() });
    try {
        for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 960, height: 540 }]) {
            const touch = viewport.width === 960;
            const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
            const page = await context.newPage(), errors = [];
            page.touchMode = touch;
            page.on('pageerror', e => errors.push(e.message));
            page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
            page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
            await page.goto(url); await confirmStartup(page);
            await click(page, 'btn_realm');
            await page.waitForFunction(() => window.__skillBattlePreview.panel?.pageRole === 'start');
            // 独立浏览器上下文固定种子，使用正式命令生成地图，不改用户浏览器中的存档。
            await page.evaluate(() => {
                const v = window.__skillBattlePreview;
                v.trial.restartConfirmed(v.trial.config, 4); v.panel.refresh();
            });
            await click(page, 'invPrimary');
            await page.waitForFunction(() => window.__skillBattlePreview.view.isOpened &&
                window.__skillBattlePreview.panel?.pageRole === 'map');
            await page.waitForTimeout(150);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.buttons.btn_map_next.visible), false);
            const layoutFailures = await page.evaluate(maps => {
                const p = window.__skillBattlePreview.panel, failures = [];
                for (const s of maps) {
                    const batches = p.mapBatches(s);
                    const ids = batches.flatMap(b => b.nodeIds);
                    if (new Set(ids).size !== s.map.nodes.length || ids.length !== s.map.nodes.length)
                        failures.push(`${s.runId}：批次重复或遗漏节点`);
                    for (const b of batches) {
                        const positions = p.mapPositions(s, b.startX);
                        const nodes = b.nodeIds.map(id => ({ id, ...positions.get(id) }));
                        for (const n of nodes) {
                            if (n.x - 104 < 0 || n.x + 104 > p.expeditionNodes.expViewport.width ||
                                n.y - 48 < 0 || n.y + 48 > p.mapAreas.mapActionsArea.y - 22)
                                failures.push(`${s.runId}：第${b.index}批节点${n.id}越界`);
                            const hud = p.mapAreas.mapPlayerArea;
                            if (n.x - 104 < hud.x + hud.width && n.y - 48 < hud.y + hud.height)
                                failures.push(`${s.runId}：节点${n.id}遮挡头像栏`);
                            for (const other of nodes) if (n.id < other.id && Math.abs(n.x - other.x) < 208 && Math.abs(n.y - other.y) < 96)
                                failures.push(`${s.runId}：节点${n.id}与${other.id}重叠`);
                        }
                    }
                }
                return failures.slice(0, 10);
            }, maps);
            assert.deepEqual(layoutFailures, []);
            const boundaryChecks = await page.evaluate(() => {
                const p = window.__skillBattlePreview.panel, s = window.__skillBattlePreview.trial.inventory;
                const c = window.__skillBattlePreview.trial.config;
                // 另一条路线仍有更靠右的节点，当前分支在半列处已经跨批，必须独立判定。
                s.map.nodes = [
                    { id: 1, kind: 'start', x: 0, y: 0 }, { id: 2, kind: 'transit', x: 1, y: 0 },
                    { id: 3, kind: 'search', x: 3.5, y: 1 }, { id: 4, kind: 'transit', x: 4, y: 0 },
                    { id: 5, kind: 'transit', x: 5, y: 1 }
                ];
                s.map.edges = [[1, 2], [2, 3], [2, 4], [3, 5], [4, 5]];
                s.map.used = []; s.map.cleared = []; s.map.sources = []; s.node = 3;
                s.flow.pending = null;
                const batches = p.mapBatches(s), check = () => p.canViewNextBatch(c, s, batches[0], batches);
                const checks = [!check()];
                s.map.sources.push({ node: 3, entries: [{}], revealed: 0 }); checks.push(!check());
                s.map.sources[0].revealed = 1; checks.push(check());
                s.map.nodes[2].kind = 'normal'; checks.push(!check());
                s.map.cleared.push(3); checks.push(check());
                s.flow.pending = {}; checks.push(!check()); s.flow.pending = null;
                s.node = 2; checks.push(!check());
                s.node = 3; s.map.nodes[2].kind = 'recovery'; checks.push(check());
                s.hp = 1; checks.push(!check()); s.map.used.push(3); checks.push(check());
                s.map.nodes[2].kind = 'extract'; checks.push(check());
                return checks;
            });
            assert(boundaryChecks.every(Boolean), JSON.stringify(boundaryChecks));
            await travel(page, 2); await travel(page, 3);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.mapAreas.nodeActionArea.visible), true);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.part('expUse', 'Text').text), '开战');
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.buttons.btn_map_next.visible), false);
            await page.screenshot({ path: path.join(output, `selected-${viewport.width}.png`) });
            await click(page, 'expEnemyBlocking');
            await page.waitForFunction(() => window.__skillBattlePreview.trial.inventory.map.debugEnemyBlocking === false);
            await travel(page, 4); await travel(page, 5);
            const before = await snapshot(page);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.buttons.btn_map_next.visible), true);
            await click(page, 'btn_map_next'); await page.waitForTimeout(80);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.mapBatchTransition), true);
            assert(await page.evaluate(() => window.__skillBattlePreview.panel.expeditionNodes.expMapContent.alpha < 1));
            await settled(page);
            assert.equal(await snapshot(page), before);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.mapBatchIndex), 1);
            assert(await page.evaluate(() => window.__skillBattlePreview.panel.expeditionNodes.expLines.graphics.cmds.length > 0));
            await travel(page, 6);
            const afterTravel = await snapshot(page);
            await click(page, 'btn_map_prev'); await settled(page);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.mapBatchIndex), 0);
            assert.equal(await snapshot(page), afterTravel);
            await click(page, 'expNode5');
            assert.equal(await snapshot(page), afterTravel);
            await click(page, 'btn_map_next'); await settled(page);
            assert.equal(await snapshot(page), afterTravel);
            // 滚轮、鼠标拖动和触摸拖动均不能移动地图。
            await page.mouse.move(viewport.width / 2, viewport.height / 2);
            await page.mouse.wheel(800, 300);
            if (touch) {
                const cdp = await context.newCDPSession(page);
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 500, y: 350, id: 1 }] });
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 150, y: 350, id: 1 }] });
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
            } else {
                await page.mouse.move(700, 500); await page.mouse.down();
                await page.mouse.move(200, 500, { steps: 12 }); await page.mouse.up();
            }
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(() => Math.abs(window.__skillBattlePreview.panel.scroller.scrollingPosX)), 0);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.mapBatchIndex), 1);
            await page.screenshot({ path: path.join(output, `next-${viewport.width}.png`) });
            await page.reload(); await confirmStartup(page);
            await page.waitForFunction(() => window.__skillBattlePreview.view.isOpened &&
                window.__skillBattlePreview.panel?.pageRole === 'map');
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.trial.inventory.node), 6);
            assert.equal(await page.evaluate(() => window.__skillBattlePreview.panel.mapBatchIndex), 1);
            assert.deepEqual(errors, []);
            console.log(`通过 ${viewport.width}×${viewport.height}：128种子布局、分支解锁、卡片移动、底部操作、动画、跨批连线、只读返回、禁止滑动及读档`);
            await context.close();
        }
    } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
