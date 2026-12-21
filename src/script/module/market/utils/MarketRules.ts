import type { InventoryConfig, InventoryItem, InventoryLocation, InventoryState, InventoryTemplate, InventoryWarehousePlacement } from "../../inventory/types/InventoryTypes";
import { InventoryRules } from "../../inventory/utils/InventoryRules";
import type { MarketCategory, MarketGoods } from "../types/MarketTypes";

export class MarketRules {
    static validateOffer(config: InventoryConfig, offer: MarketGoods): void {
        if (!offer || !Number.isSafeInteger(offer.id) || offer.id <= 0 ||
            !Number.isSafeInteger(offer.itemId) || !config.templates.some(t => t.id === offer.itemId) ||
            !Number.isSafeInteger(offer.price) || offer.price < 0 ||
            !Number.isSafeInteger(offer.limitCount) || offer.limitCount < 1 || offer.enabled !== true)
            throw new Error("商品已下架或配置无效");
    }

    static purchased(state: InventoryState, goodsId: number): number {
        return state.marketPurchases?.find(row => row.goodsId === goodsId)?.count ?? 0;
    }

    static remaining(state: InventoryState, offer: MarketGoods): number {
        return Math.max(0, offer.limitCount - this.purchased(state, offer.id));
    }

    static preview(config: InventoryConfig, state: InventoryState, offer: MarketGoods, seed: number): InventoryItem {
        this.validateOffer(config, offer);
        const count = Math.min(offer.limitCount, this.purchased(state, offer.id) + 1);
        return InventoryRules.createItem(config, offer.itemId, `${state.runId}:market:${offer.id}:${count}`,
            { space: "warehouse" }, seed);
    }

    static purchase(config: InventoryConfig, state: InventoryState, offer: MarketGoods, to: InventoryLocation, seed: number): void {
        this.validateOffer(config, offer);
        if (state.phase !== "preparation") throw new Error("坊市仅在局外开放");
        const record = state.marketPurchases?.find(row => row.goodsId === offer.id);
        if (record && record.itemId !== offer.itemId) throw new Error("商品编号关联的物品已改变");
        if (!this.remaining(state, offer)) throw new Error("该商品已达限购数量");
        if (state.wish < offer.price) throw new Error(`愿力不足，需要${offer.price}，当前${state.wish}`);
        const template = config.templates.find(t => t.id === offer.itemId)!;
        const talisman = template.kind === "talisman";
        if (talisman) {
            // 符箓不再进入背包：购买后直接登记到符箓区域，每张占一个 2×2 格槽位，不可叠加；可指定空槽位落点。
            if (!to || to.space !== "talismanStore" || Object.keys(to).some(key => key !== "space" && key !== "storeSlot"))
                throw new Error("符箓商品请拖入符箓匣，购买后存入符箓区域");
            if (InventoryRules.talismanStoreTarget(state, template.id) < 0)
                throw new Error("符箓区域已满（最多 18 张），请先取出不用的符箓");
            if (to.storeSlot !== undefined) {
                if (!Number.isInteger(to.storeSlot) || to.storeSlot < 0 || to.storeSlot >= InventoryRules.TALISMAN_STORE_SLOTS)
                    throw new Error("符箓区域槽位无效");
                if (InventoryRules.talismanStoreSlots(state)[to.storeSlot] != null)
                    throw new Error("该格已有符箓，请拖到空格或与区域内符箓换位");
            }
        } else if (to?.space === "bag") {
            if (Object.keys(to).some(key => !["space", "x", "y", "rotated"].includes(key)))
                throw new Error("背包落点无效");
        } else {
            // 除符箓外，商品还可直接拖入空装备栏、空容器栏或归真匣空位购买。
            this.validatePurchaseSlot(config, state, template, to);
        }
        const projection = talisman ? null : InventoryRules.bagProjection(config, state);
        if (projection?.overflow.length) throw new Error("背包空间不足，请先取出待整理物品");
        const item = this.preview(config, state, offer, seed);
        if (state.items.some(existing => existing.uid === item.uid)) throw new Error("商品已购买，请刷新");
        if (projection) this.applyBagProjection(state, projection.state);
        if (talisman) {
            const slots = InventoryRules.talismanStoreSlots(state);
            const slot = to!.storeSlot ?? InventoryRules.talismanStoreTarget(state, template.id);
            slots[slot] = template.id;
            state.talismanStore = slots;
            item.location = { space: "talismanStore" };
        } else item.location = { ...to! };
        state.items.push(item);
        // 落格（或符箓区域登记）、扣款和限购在同一条命令中校验并保存。
        state.wish -= offer.price;
        state.marketPurchases ||= [];
        if (record) record.count++;
        else state.marketPurchases.push({ goodsId: offer.id, itemId: offer.itemId, count: 1 });
    }

    /** 校验非符箓商品直接落入装备栏、容器栏或归真匣的落点合法性。 */
    private static validatePurchaseSlot(config: InventoryConfig, state: InventoryState,
        template: InventoryTemplate, to: InventoryLocation): void {
        if (!to) throw new Error("商品只能拖入空背包格、对应空装备栏、归真匣空位或空容器栏购买");
        const slotLabels: { [key: string]: string } = { weapon: "武器栏", armor: "护甲栏", accessory: "饰品栏", container: "容器栏" };
        const kindLabels: { [key: string]: string } = { weapon: "武器", armor: "护甲", accessory: "饰品", container: "纳虚器" };
        if (slotLabels[to.space]) {
            if (Object.keys(to).some(key => key !== "space"))
                throw new Error("装备栏与容器栏购买不能指定格坐标");
            if (template.kind !== to.space)
                throw new Error(`${kindLabels[template.kind] || "该物品"}只能拖入空${slotLabels[template.kind] || "装备栏"}购买`);
            if (state.items.some(item => item.location.space === to.space))
                throw new Error(`${slotLabels[to.space]}不是空的，请先卸下后再购买`);
            return;
        }
        if (to.space !== "safe")
            throw new Error("商品只能拖入空背包格、对应空装备栏、归真匣空位或空容器栏购买");
        if (Object.keys(to).some(key => !["space", "x", "y", "rotated"].includes(key)))
            throw new Error("归真匣落点无效");
        if (!template.safe) throw new Error("归真匣禁止装备与纳虚器");
        if (typeof to.rotated !== "boolean" || (to.rotated && !template.rotate) ||
            !Number.isInteger(to.x) || !Number.isInteger(to.y) || to.x! < 0 || to.y! < 0)
            throw new Error("归真匣落点或旋转无效");
        const [w, h] = InventoryRules.dimensions(template, to);
        const [width, height] = InventoryRules.size(config, state, "safe");
        if (to.x! + w > width || to.y! + h > height) throw new Error("归真匣空间不足，请拖到空位购买");
        const occupied = new Set<string>();
        for (const existing of state.items.filter(item => item.location.space === "safe")) {
            const [ew, eh] = InventoryRules.dimensions(InventoryRules.template(config, existing), existing.location);
            for (let y = existing.location.y!; y < existing.location.y! + eh; y++)
                for (let x = existing.location.x!; x < existing.location.x! + ew; x++) occupied.add(`${x}:${y}`);
        }
        for (let y = to.y!; y < to.y! + h; y++) for (let x = to.x!; x < to.x! + w; x++)
            if (occupied.has(`${x}:${y}`)) throw new Error("归真匣该位置已有物品，请拖到空位购买");
    }

    static sell(config: InventoryConfig, state: InventoryState, uid: string, from: InventoryLocation): void {
        if (state.phase !== "preparation") throw new Error("坊市仅在局外开放");
        const item = InventoryRules.item(state, uid);
        if (from?.space === "talismanStore") {
            if (item.location.space !== "talismanStore" || !InventoryRules.same(item.location, from))
                throw new Error("物品来源已改变，请重新拖动");
            state.wish += InventoryRules.template(config, item).recyclePrice;
            item.location = { space: "consumed" };
            state.consumed.push(uid);
            InventoryRules.releaseTalismanStore(state, item.templateId, uid);
            return;
        }
        if (item.location.space !== "bag" || from?.space !== "bag") throw new Error("只能出售当前背包或符箓区域内的物品");
        const projection = InventoryRules.bagProjection(config, state);
        const shown = InventoryRules.item(projection.state, uid);
        if (!InventoryRules.same(shown.location, from)) throw new Error("物品来源已改变，请重新拖动");
        if (!projection.overflow.length) this.applyBagProjection(state, projection.state);
        state.wish += InventoryRules.template(config, item).recyclePrice;
        item.location = { space: "consumed" };
        state.consumed.push(uid);
    }

    private static applyBagProjection(state: InventoryState, projected: InventoryState): void {
        for (const item of state.items.filter(row => row.location.space === "bag"))
            item.location = { ...InventoryRules.item(projected, item.uid).location };
        state.bagColumns = InventoryRules.BAG_COLUMNS;
    }

    static category(kind: string): MarketCategory {
        return ["weapon", "armor", "accessory", "container", "talisman"].includes(kind) ? kind as MarketCategory : "material";
    }

    static shelf(config: InventoryConfig, state: InventoryState, goods: readonly MarketGoods[],
        category: MarketCategory, seed: number): Array<{ offer: MarketGoods; item: InventoryItem; slot: InventoryWarehousePlacement }> {
        const selected = goods.filter(offer => offer.enabled &&
            this.category(config.templates.find(t => t.id === offer.itemId)?.kind ?? "") === category);
        const items = selected.map(offer => this.preview(config, state, offer, seed));
        const slots = InventoryRules.warehousePlacements(config, { ...state, items, warehouseLayout: undefined });
        return selected.map((offer, index) => ({ offer, item: items[index], slot: slots[index] }));
    }
}
