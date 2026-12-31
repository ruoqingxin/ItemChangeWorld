const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { confirmStartup } = require("./lobby-save-test-utils.cjs");
const url = process.env.SKILL_BATTLE_URL || "http://127.0.0.1:18095";
const out = path.resolve(__dirname, "../tmp/talisman");

async function point(page, key) {
    return page.evaluate(key => {
        const v = window.__skillBattlePreview, top = v.ui.topView;
        const find = n => {
            if (!n) return null;
            if (n.name === key && n.visible !== false) return n;
            for (let i = 0; i < n.numChildren; i++) { const f = find(n.getChildAt(i)); if (f) return f; }
            return null;
        };
        const n = top?.getElement(key, false) || find(top?.view) || find(v.view) || v.view.getElement(key, false);
        if (!n || !n.visible) throw Error("控件不可见：" + key);
        const p = n.localToGlobal(new Laya.Point(n.width / 2, n.height / 2));
        const canvas = document.querySelector("canvas").getBoundingClientRect();
        return { x: canvas.left + p.x * canvas.width / Laya.stage.width,
            y: canvas.top + p.y * canvas.height / Laya.stage.height };
    }, key);
}
async function gridPoint(page, x, y, w = 2, h = 2) {
    return page.evaluate(([x, y, w, h]) => {
        const p = window.__skillBattlePreview.ui.topView.panel, g = p.gridGeometry();
        const local = p.root.localToGlobal(new Laya.Point(g.x + (x + 0.5 * w) * 56, g.y + (y + 0.5 * h) * 56));
        const canvas = document.querySelector("canvas").getBoundingClientRect();
        return { x: canvas.left + local.x * canvas.width / Laya.stage.width,
            y: canvas.top + local.y * canvas.height / Laya.stage.height };
    }, [x, y, w, h]);
}
async function click(page, key) {
    const p = await point(page, key);
    if (page.touchMode) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(150);
}
async function dragTo(page, from, target, { cancel = false, expectValid = true } = {}) {
    const a = typeof from === "string" ? await point(page, from) : from;
    const b = typeof target === "string" ? await point(page, target) : target;
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 18 });
    const held = await page.evaluate(() => {
        const p = window.__skillBattlePreview.ui.topView?.panel, h = p?.held;
        return { active: !!h, valid: !!h?.valid, error: h?.error || "", hint: h?.hint || "",
            target: h?.target || null, notice: p?.notice || "",
            floating: !!p?.floating?.rootNode?.visible, marks: p?.nodes?.box_drag_feedback?.graphics?.cmds?.length || 0 };
    });
    assert.equal(held.active, true, "拖拽未开始：" + JSON.stringify(held));
    assert.equal(held.floating, true, "拖动浮层未显示");
    if (expectValid) assert.ok(held.marks > 0, "落点反馈未绘制");
    assert.equal(held.valid, expectValid, held.error || JSON.stringify(held));
    if (cancel) await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => {
        const p = window.__skillBattlePreview.ui.topView?.panel;
        return { notice: p?.notice || "", held: !!p?.held, marks: p?.nodes?.box_drag_feedback?.graphics?.cmds?.length || 0 };
    });
    assert.equal(after.held, false);
    assert.equal(after.marks, 0);
    return { held, notice: after.notice };
}
async function dragFreeCell(page, from, w = 2, h = 2) {
    for (const [x, y] of [[0, 0], [2, 0], [4, 0], [6, 0], [0, 2], [2, 2], [4, 2], [6, 2], [0, 4], [2, 4], [4, 4], [6, 4]]) {
        const target = await gridPoint(page, x, y, w, h);
        const a = typeof from === "string" ? await point(page, from) : from;
        await page.mouse.move(a.x, a.y); await page.mouse.down();
        await page.mouse.move(target.x, target.y, { steps: 14 });
        const held = await page.evaluate(() => {
            const p = window.__skillBattlePreview.ui.topView.panel, h = p.held;
            return { valid: !!h?.valid, x: h?.target?.x, y: h?.target?.y, hint: h?.hint, error: h?.error };
        });
        if (held.valid) {
            await page.mouse.up(); await page.waitForTimeout(200);
            return { x: held.x, y: held.y, hint: held.hint,
                notice: await page.evaluate(() => window.__skillBattlePreview.ui.topView.panel.notice) };
        }
        await page.keyboard.press("Escape"); await page.mouse.up(); await page.waitForTimeout(80);
    }
    throw Error("仓库没有可放置的 2×2 空格");
}
async function openTalisman(page) {
    await click(page, "battleItemsArea");
    await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/TalismanAreaView.lh") &&
        window.__skillBattlePreview.ui.topView.panel?.opened);
    await page.waitForTimeout(150);
}
async function talismanLayout(page) {
    const problems = await page.evaluate(() => {
        const v = window.__skillBattlePreview, top = v.ui.topView, p = top.panel, out = [];
        const bounds = n => { const a = n.localToGlobal(new Laya.Point()), b = n.localToGlobal(new Laya.Point(n.width, n.height));
            return { x: a.x, y: a.y, r: b.x, b: b.y }; };
        const popup = bounds(p.root);
        if (popup.x < 0 || popup.y < 0 || popup.r > Laya.stage.width + 0.5 || popup.b > Laya.stage.height + 0.5) out.push("弹窗越出视口");
        if (p.storeSlots.length !== 18) out.push("符箓区域不是 18 个 2×2 槽位");
        const area = p.nodes.talismanStoreArea, cells = [];
        for (let i = 0; i < area.numChildren; i++) {
            const n = area.getChildAt(i);
            if (/^storeCell\d+$/.test(n.name || "")) cells.push(n);
        }
        if (area.width !== 670 || area.height !== 334) out.push("符箓区域不是 12×6 普通格尺寸");
        if (cells.length !== 72) out.push("符箓区域普通格不是 72 格");
        for (const cell of cells) {
            const index = Number(cell.name.slice(9)) - 1;
            if (!cell.visible || cell.width !== 54 || cell.height !== 54 ||
                !cell.src.endsWith("/warehouse/graphite/cell.png")) out.push("区域普通格底图与背包不一致 " + index);
            if (Math.abs(cell.x - (index % 12) * 56) > 0.5 || Math.abs(cell.y - Math.floor(index / 12) * 56) > 0.5)
                out.push("区域普通格排列 " + index);
        }
        for (const slot of p.storeSlots) {
            if (slot.root.width !== 110 || slot.root.height !== 110) out.push("区域槽位不是 2×2 尺寸 " + slot.index);
            if (Math.abs(slot.root.x - (slot.index % 6) * 112) > 0.5 ||
                Math.abs(slot.root.y - Math.floor(slot.index / 6) * 112) > 0.5) out.push("区域槽位排列 " + slot.index);
            // 每张占 2×2 格且不可叠加，不能再出现旧纸符占位或叠放张数文本。
            for (const suffix of ["Hint", "Cell", "Text"]) {
                if (slot.root.getChildByName(`storeSlot${slot.index + 1}${suffix}`)) out.push(`符箓槽残留${suffix} ${slot.index}`);
            }
        }
        const checkIcon = (icon, label) => {
            if (!icon?.visible || !icon.texture?.width || icon.width <= 0 || icon.height <= 0) return;
            // 图标须按纹理原始宽高比缩放，不能在异步加载前被占位尺寸拉伸成正方形。
            if (Math.abs(icon.width / icon.height - icon.texture.width / icon.texture.height) > 0.01)
                out.push(label + "图标比例失真");
        };
        for (const slot of p.storeSlots) checkIcon(slot.ctrl.icon, "符箓区域槽位" + slot.index);
        for (const slot of p.talismanBoxes) checkIcon(slot.ctrl.icon, "装配符槽" + slot.index);
        if (p.context === "market") for (const ctrl of p.marketItems.values())
            if (ctrl.rootNode.visible) checkIcon(ctrl.icon, "坊市商品" + ctrl.rootNode.name);
        if (p.talismanBoxes.length !== 5) out.push("装配符槽不是 5 个");
        for (const slot of p.talismanBoxes) {
            const box = bounds(slot.root), area = bounds(p.nodes.battleItemsArea);
            if (box.x < area.x - 0.5 || box.r > area.r + 0.5 || box.y < area.y - 0.5 || box.b > area.b + 0.5)
                out.push("装配符槽越出符箓匣 " + slot.index);
            if (slot.text.mouseEnabled || !slot.text.visible && slot.view.alpha !== 1) out.push("符槽数量提示状态 " + slot.index);
        }
        const grid = bounds(p.nodes.talismanStoreArea), left = bounds(p.nodes.card_store), right = bounds(p.nodes.sourceArea);
        if (grid.x < left.x || grid.r > left.r || grid.b > left.b + 0.5) out.push("符箓区域越出左面板");
        if (left.r > right.x + 0.5) out.push("左右面板重叠");
        if (p.context === "market") {
            if (!p.nodes.marketPagesArea.visible || p.nodes.sourcePagesArea.visible) out.push("坊市来源页签显隐");
            for (const name of ["btn_market_prev", "btn_market_next"]) {
                const node = p.nodes[name], b = bounds(node);
                if (b.x < right.x || b.r > right.r || b.y < right.y || b.b > right.b) out.push(name + "越出右面板");
            }
        } else {
            if (p.nodes.marketPagesArea.visible || !p.nodes.sourcePagesArea.visible) out.push("仓库来源页签显隐");
            if (!p.nodes.btn_sort.visible) out.push("仓库整理按钮缺失");
        }
        const visible = n => { for (let v = n; v; v = v.parent) if (!v.visible) return false; return true; };
        for (const n of Object.values(p.nodes)) {
            if (!n.parent || !visible(n)) continue;
            // 全屏场景底图与压暗层按舞台等比铺满，不参与节点溢出检查。
            if (n.name === "screenBackground" || n.name === "img_dim") continue;
            const b = bounds(n);
            if (b.x < -0.5 || b.y < -0.5 || b.r > Laya.stage.width + 0.5 || b.b > Laya.stage.height + 0.5)
                out.push(n.name + "越出视口");
            if (n instanceof Laya.GTextField && n.text) {
                n.textIns.typeset(true);
                if (n.textIns.textWidth > n.width + 2 || n.textIns.textHeight > n.height + 2) out.push(n.name + "文字溢出");
            }
        }
        return [...new Set(out)];
    });
    assert.deepEqual(problems, []);
}
async function slotView(page) {
    return page.evaluate(() => {
        const p = window.__skillBattlePreview.ui.topView.panel, s = p.state;
        return {
            context: p.context,
            store: p.storeSlots.map((slot, i) => slot.root.mouseEnabled && slot.ctrl.icon?.visible ? p.state.talismanStore[i] : null),
            equip: p.talismanBoxes.map(slot => [slot.index, slot.text.visible ? slot.text.text : null, slot.view.alpha]),
            labels: {
                feedback: p.nodes.txt_inventory_feedback.text,
                marketPage: p.nodes.txt_market_page.text,
                sourceTitle: p.nodes.invSourceTitle.text,
                pageCount: p.marketPageCount, page: p.marketPage,
            },
            saved: { store: s.talismanStore || null, slots: s.talismanSlots || null,
                wish: s.wish, purchases: s.marketPurchases || [], items: s.items.length },
        };
    });
}

(async () => {
    await fs.mkdir(out, { recursive: true });
    const browser = await chromium.launch({ headless: true, executablePath: process.env.SKILL_BATTLE_BROWSER,
        channel: process.env.SKILL_BATTLE_BROWSER ? undefined : "chromium" });
    try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: false, isMobile: false });
        const page = await context.newPage(), errors = [];
        page.on("pageerror", e => errors.push(e.message));
        await page.goto(url); await confirmStartup(page); await click(page, "btn_warehouse");
        await page.waitForFunction(() => {
            const v = window.__skillBattlePreview;
            return v.view.path.endsWith("/SkillBattleInventoryView.lh") && v.view.isOpened && v.panel?.opened;
        });
        // 通过真实坊市命令购入符箓进入符箓区域：不可叠加，1901×2 各占一个 2×2 槽位，1902 占第三格。
        const seeded = await page.evaluate(() => {
            const v = window.__skillBattlePreview, c = v.trial.data.save.config;
            const tal = c.templates.filter(t => t.kind === "talisman");
            const goods = [
                { id: 9001, itemId: tal[0].id, price: 0, limitCount: 5, enabled: true },
                { id: 9002, itemId: tal[0].id, price: 0, limitCount: 5, enabled: true },
                { id: 9003, itemId: tal[1].id, price: 0, limitCount: 5, enabled: true },
            ];
            goods.forEach(g => v.trial.buyMarketGoods(g.id, goods, { space: "talismanStore" }));
            v.panel.refresh();
            return [tal[0].id, tal[1].id];
        });
        const [talismanA, talismanB] = seeded;
        await openTalisman(page);
        let view = await slotView(page);
        assert.equal(view.context, "inventory");
        assert.equal(view.labels.sourceTitle, "仓库");
        assert.deepEqual(view.store.slice(0, 4), [talismanA, talismanA, talismanB, null]);
        assert.deepEqual(view.saved.store.slice(0, 4), [talismanA, talismanA, talismanB, null]);
        assert.equal(view.saved.store.length, 18);
        await talismanLayout(page);
        await page.screenshot({ path: path.join(out, "inventory-open.png") });

        // 区域内部自由换位：拖到空槽为移动，拖到已有符箓的槽位为互换。
        const movedSlot = await dragTo(page, "storeSlot1", "storeSlot4");
        assert.equal(movedSlot.held.hint, "移到第 4 格");
        assert.equal(movedSlot.notice, "移到第 4 格");
        view = await slotView(page);
        assert.deepEqual(view.store.slice(0, 4), [null, talismanA, talismanB, talismanA]);
        assert.deepEqual(view.saved.store.slice(0, 4), [null, talismanA, talismanB, talismanA]);
        const swappedSlot = await dragTo(page, "storeSlot4", "storeSlot3");
        assert.equal(swappedSlot.held.hint, "与第 3 格交换");
        assert.equal(swappedSlot.notice, "与第 3 格交换");
        view = await slotView(page);
        assert.deepEqual(view.store.slice(0, 4), [null, talismanA, talismanA, talismanB]);
        assert.deepEqual(view.saved.store.slice(0, 4), [null, talismanA, talismanA, talismanB]);
        await page.screenshot({ path: path.join(out, "inventory-swapped.png") });
        // 拖回原位，验证可自由放回任意空格。
        const back1 = await dragTo(page, "storeSlot3", "storeSlot1");
        assert.equal(back1.held.hint, "移到第 1 格");
        const back2 = await dragTo(page, "storeSlot4", "storeSlot3");
        assert.equal(back2.held.hint, "移到第 3 格");
        view = await slotView(page);
        assert.deepEqual(view.store.slice(0, 4), [talismanA, talismanA, talismanB, null]);
        assert.deepEqual(view.saved.store.slice(0, 4), [talismanA, talismanA, talismanB, null]);

        // 区域 → 仓库：拖走第一格后该槽位释放，其余同种符箓仍在各自槽位（不叠加合并）。
        const placed = await dragFreeCell(page, "storeSlot1");
        assert.equal(placed.hint, "放回仓库");
        assert.match(placed.notice, /^放回仓库$/);
        view = await slotView(page);
        assert.deepEqual(view.store.slice(0, 3), [null, talismanA, talismanB]);
        assert.equal(view.saved.store[0], null);
        assert.equal(view.saved.store[1], talismanA);
        assert.equal(view.saved.store[2], talismanB);
        assert.equal(await page.evaluate(id => window.__skillBattlePreview.trial.inventory.items
            .filter(i => i.templateId === id && i.location.space === "warehouse").length, talismanA), 1);
        // 右侧只列出仓库中的符箓，普通物品不混入。
        const sourceList = await page.evaluate(() => {
            const p = window.__skillBattlePreview.ui.topView.panel;
            return p.visibleItems.map(i => p.config.templates.find(t => t.id === i.templateId).kind);
        });
        assert.deepEqual(sourceList, ["talisman"]);
        await page.screenshot({ path: path.join(out, "inventory-source.png") });

        // 仓库符箓 → 装配符槽：入匣后从仓库列表消失并计入符槽张数。
        const bound = await dragTo(page, "taSourceItem0", "box_talisman1");
        assert.equal(bound.held.hint, "装配到符槽 1");
        assert.equal(bound.notice, "装配到符槽 1");
        view = await slotView(page);
        assert.equal(view.saved.slots[0], talismanA);
        assert.deepEqual(view.equip[0], [0, "1", 1]);
        assert.equal(await page.evaluate(() => window.__skillBattlePreview.ui.topView.panel.visibleItems.length), 0);

        // 区域第二张同名符 → 同名符槽：装配张数增加并释放该张占用的 2×2 槽位。
        const stacked = await dragTo(page, "storeSlot2", "box_talisman1");
        assert.equal(stacked.held.hint, "装配到符槽 1");
        view = await slotView(page);
        assert.deepEqual(view.store.slice(0, 3), [null, null, talismanB]);
        assert.equal(view.saved.store[1], null);
        assert.equal(view.saved.store[2], talismanB);
        assert.deepEqual(view.equip[0], [0, "2", 1]);

        // 点击已装配符槽查看详情，关闭后仍停留在符箓区域。
        await click(page, "box_talisman1");
        await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/ItemDetailView.lh"));
        const detail = await page.evaluate(() => {
            const d = window.__skillBattlePreview.ui.topView;
            return { text: d.getElement("txt_item_detail").text, hasAction: d.getElement("btn_item_action").visible };
        });
        assert.match(detail.text, /符箓匣已装配 2 张/);
        assert.equal(detail.hasAction, false);
        await page.keyboard.press("Escape"); await page.waitForTimeout(180);
        await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/TalismanAreaView.lh"));

        // 非法落点（左侧空白标题处）不具备落点且不改存档。
        const beforeInvalid = await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1"));
        const invalid = await dragTo(page, "invTalismanSlot0", "txt_store_hint", { expectValid: false });
        assert.match(invalid.held.error, /请拖到符箓区域、符槽或右侧面板/);
        assert.equal(await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1")), beforeInvalid);

        // 符槽 → 区域：装配张数减一，该张占进第一个空的 2×2 槽位。
        const returned = await dragTo(page, "invTalismanSlot0", "storeSlot1");
        assert.equal(returned.held.hint, "存入符箓区域");
        view = await slotView(page);
        assert.deepEqual(view.store.slice(0, 3), [talismanA, null, talismanB]);
        assert.deepEqual(view.saved.store.slice(0, 3), [talismanA, null, talismanB]);
        assert.deepEqual(view.equip[0], [0, "1", 1]);

        // 视角缩放后弹窗仍不出界。
        await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(220);
        await talismanLayout(page);
        await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(220);

        // 关闭后回到仓库界面，背包符箓匣应已按最新存档刷新，存档可重放且重新打开状态一致。
        const savedState = await slotView(page);
        await click(page, "btn_close");
        await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/SkillBattleInventoryView.lh"));
        const bagSynced = await page.evaluate(() => {
            const v = window.__skillBattlePreview, top = v.ui.topView, p = top.panel;
            return {
                equip: p.talismanBoxes.map(slot => [slot.index, slot.text.visible ? slot.text.text : null, slot.view.alpha]),
                slots: p.state?.talismanSlots || null,
            };
        });
        assert.deepEqual(bagSynced.equip, savedState.equip, "关闭符箓区域后背包界面符箓匣未及时刷新");
        assert.deepEqual(bagSynced.slots, savedState.saved.slots);
        const raw = await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1"));
        await page.reload(); await confirmStartup(page); await click(page, "btn_warehouse");
        await page.waitForFunction(() => {
            const v = window.__skillBattlePreview;
            return v.view.path.endsWith("/SkillBattleInventoryView.lh") && v.view.isOpened && v.panel?.opened;
        });
        await openTalisman(page);
        const reloaded = await slotView(page);
        assert.deepEqual(reloaded.saved, savedState.saved);
        assert.deepEqual(reloaded.store.filter(text => text !== null), savedState.store.filter(text => text !== null));
        assert.deepEqual(reloaded.equip, savedState.equip);
        assert.ok(raw && raw.includes("talismanStore"));

        // 坊市上下文：点击坊市符箓匣打开，右侧为符箓货架，可从货架拖入区域购买、从区域拖回右栏出售。
        await click(page, "btn_close");
        await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/SkillBattleInventoryView.lh"));
        await click(page, "btn_close"); await click(page, "btn_market");
        await page.waitForFunction(() => {
            const view = window.__skillBattlePreview.ui.topView;
            return view?.path.endsWith("/MarketView.lh") && view.isOpened && view.panel?.opened;
        });
        // 符箓按品阶定价后，先出售仓库补给换愿力，再在坊市购买符箓。
        await page.evaluate(() => {
            const t = window.__skillBattlePreview.trial;
            for (const item of t.inventory.items.filter(i => i.location.space === "warehouse"))
                t.inventoryCommand({ type: "sell", uid: item.uid, from: item.location });
        });
        await openTalisman(page);
        view = await slotView(page);
        assert.equal(view.context, "market");
        assert.equal(view.labels.sourceTitle, "坊市");
        assert.ok(view.labels.pageCount >= 1);
        assert.equal(view.labels.marketPage, `1 / ${view.labels.pageCount}`);
        await talismanLayout(page);
        await page.screenshot({ path: path.join(out, "market-open.png") });
        // 找到当前页在售且未售罄的符箓商品。
        const offer = await page.evaluate(() => {
            const p = window.__skillBattlePreview.ui.topView.panel;
            for (const [id, ctrl] of p.marketItems) {
                if (!ctrl.rootNode.visible || ctrl.rootNode.alpha < 0.9) continue;
                const offer = p.goods.find(g => g.id === id);
                const used = p.state.marketPurchases?.find(r => r.goodsId === id)?.count || 0;
                if (offer.limitCount - used > 0) return { id, itemId: offer.itemId, price: offer.price,
                    name: ctrl.rootNode.name, x: ctrl.rootNode.x, y: ctrl.rootNode.y };
            }
            return null;
        });
        assert.ok(offer, "坊市符箓货架当前页没有可购商品");
        const beforeBuy = await slotView(page);
        const buyTarget = await point(page, "talismanStoreArea");
        const bought = await dragTo(page, offer.name, buyTarget);
        assert.match(bought.held.hint, /购买 · \d+ 愿力（存入符箓区域）/);
        assert.equal(bought.notice, "购买成功，符箓已存入符箓区域");
        view = await slotView(page);
        assert.equal(view.saved.items, beforeBuy.saved.items + 1);
        assert.equal(view.saved.wish, beforeBuy.saved.wish - offer.price);
        assert.equal(view.saved.purchases.find(r => r.goodsId === offer.id).count, 1);
        const boughtItem = await page.evaluate(offer => {
            const s = window.__skillBattlePreview.trial.inventory;
            return s.items.find(i => i.location.space === "talismanStore" && i.templateId === offer.itemId &&
                s.marketPurchases.some(r => r.goodsId === offer.id));
        }, offer);
        assert.ok(boughtItem, "符箓商品未进入符箓区域");
        // 重复拖同一种已售罄商品应被拒绝并保持原档。
        const soldOut = await page.evaluate(() => {
            const p = window.__skillBattlePreview.ui.topView.panel;
            for (const [id, ctrl] of p.marketItems) if (ctrl.rootNode.visible && ctrl.rootNode.alpha < 0.9) return ctrl.rootNode.name;
            return null;
        });
        if (soldOut) {
            const rawBefore = await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1"));
            const rejected = await dragTo(page, soldOut, buyTarget, { expectValid: false });
            assert.match(rejected.held.error, /限购/);
            assert.equal(await page.evaluate(() => localStorage.getItem("nowchange.expedition.v1")), rawBefore);
        }
        // 区域 → 坊市右栏：按回收价出售，消耗该张符箓并释放它占用的 2×2 槽位。
        const sellSlot = await page.evaluate(() => {
            const p = window.__skillBattlePreview.ui.topView.panel;
            const s = p.state;
            const index = (s.talismanStore || []).findIndex(id => id != null);
            return index >= 0 ? { index, templateId: s.talismanStore[index] } : null;
        });
        assert.ok(sellSlot, "符箓区域没有可出售符箓");
        const beforeSell = await slotView(page);
        const recycle = await page.evaluate(id => window.__skillBattlePreview.trial.data.save.config.templates.find(t => t.id === id).recyclePrice, sellSlot.templateId);
        const sold = await dragTo(page, "storeSlot" + (sellSlot.index + 1), "sourceItemsArea");
        assert.equal(sold.held.hint, `出售 · ${recycle} 愿力`);
        assert.equal(sold.notice, `出售成功，获得 ${recycle} 愿力`);
        view = await slotView(page);
        assert.equal(view.saved.items, beforeSell.saved.items);
        assert.equal(view.saved.wish, beforeSell.saved.wish + recycle);
        assert.equal(view.saved.store[sellSlot.index], null);
        assert.equal(view.store[sellSlot.index], null);
        // 坊市货架翻页（多页时），首末页按钮禁用。
        if (view.labels.pageCount > 1) {
            await page.waitForTimeout(120);
            await click(page, "btn_market_next");
            const second = await slotView(page);
            assert.equal(second.labels.page, 1);
            assert.equal(second.labels.marketPage, `2 / ${view.labels.pageCount}`);
            await click(page, "btn_market_prev");
            assert.equal((await slotView(page)).labels.page, 0);
        }
        await page.screenshot({ path: path.join(out, "market-after-trade.png") });
        // 关闭符箓区域回到坊市；存档重放一致。
        await click(page, "btn_close");
        await page.waitForFunction(() => window.__skillBattlePreview.ui.topView?.path.endsWith("/MarketView.lh"));
        // 坊市主界面符箓分类：商品直接拖到符箓匣区域也能购入并存入符箓区域，不会进入背包。
        await click(page, "btn_category_talisman");
        await page.waitForTimeout(180);
        const mainOffer = await page.evaluate(() => {
            const m = window.__skillBattlePreview.view;
            for (const [id, ctrl] of m.items) {
                if (!ctrl.rootNode.visible || ctrl.rootNode.alpha < 0.9) continue;
                const offer = m.goods.find(g => g.id === id);
                return { id, name: "marketGoods" + id, itemId: offer.itemId, price: offer.price };
            }
            return null;
        });
        assert.ok(mainOffer, "坊市符箓分类没有在售商品");
        const beforeMain = await page.evaluate(() => window.__skillBattlePreview.trial.archive);
        const mainBuy = await dragTo(page, mainOffer.name, "battleItemsArea");
        assert.match(mainBuy.held.hint, new RegExp(`购买 · ${mainOffer.price} 愿力`));
        assert.equal(mainBuy.notice, "购买成功，符箓已存入符箓区域");
        const afterMain = await page.evaluate(() => window.__skillBattlePreview.trial.archive);
        assert.equal(afterMain.state.items.length, beforeMain.state.items.length + 1);
        assert.equal(afterMain.state.wish, beforeMain.state.wish - mainOffer.price);
        assert.ok(afterMain.state.talismanStore.includes(mainOffer.itemId));
        const mainBought = afterMain.state.items.filter(i => i.location.space === "talismanStore" && i.templateId === mainOffer.itemId);
        assert.equal(mainBought.length, beforeMain.state.items.filter(i => i.location.space === "talismanStore" && i.templateId === mainOffer.itemId).length + 1);
        const beforeMainCount = beforeMain.state.marketPurchases?.find(r => r.goodsId === mainOffer.id)?.count || 0;
        assert.equal(afterMain.state.marketPurchases.find(r => r.goodsId === mainOffer.id).count, beforeMainCount + 1);
        const marketSaved = await page.evaluate(() => window.__skillBattlePreview.trial.archive);
        await page.reload(); await confirmStartup(page);
        assert.deepEqual(await page.evaluate(() => window.__skillBattlePreview.trial.archive), marketSaved);
        assert.deepEqual(errors, []);
        console.log("通过 符箓区域：点击符箓匣打开、符箓不入背包、12×6 格中 18 个 2×2 不可叠加槽位与装配槽交互、关闭返回刷新背包符箓匣、坊市符箓购买/出售、分页及存档重放。");
        await context.close();
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
