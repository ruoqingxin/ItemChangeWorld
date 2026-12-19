import { EItemKind, Tables } from "../../../config/schema";
import { byConfigId } from "../../../config/ConfigRows";
import { configCategory, ITEM_KINDS, TALISMAN_UNLOCK_KINDS } from "../../../config/ConfigCategories";
import { BuildConfigUtils } from "../../build/utils/BuildConfigUtils";
import { BASES, RULES } from "../../skillBattle/utils/CombatConfig";

import type { InventoryConfig, InventoryTemplate, TalismanRecipe, TalismanUnlock } from "../types/InventoryTypes";

export class InventoryConfigUtils {
    static read(tables: Tables): InventoryConfig {
        const build = BuildConfigUtils.read(tables);
        const rule = tables.inventory_rule.get(1), mapRule = tables.map_rule.get(1);
        if (!rule || !mapRule) throw new Error("三空间或地图规则表缺失");
        const items = byConfigId(tables.item.getDataList(), "物品表");
        const detailKinds = [
            [tables.equipment, [EItemKind.weapon,EItemKind.armor,EItemKind.accessory], "装备表"],
            [tables.potion_item, [EItemKind.hp, EItemKind.mp, EItemKind.mixed, EItemKind.shield], "药品表"],
            [tables.repair, [EItemKind.repair], "修理补给表"],
            [tables.stamina, [EItemKind.stamina], "体力补给表"],
            [tables.container, [EItemKind.container], "纳虚器表"],
        ] as const;
        for (const [table, kinds, name] of detailKinds) {
            const detailIds = new Set<number>();
            for (const detail of byConfigId<{ id: number }>(table.getDataList(), name)) {
                const item = tables.item.get(detail.id);
                if (!item || !(kinds as readonly EItemKind[]).includes(item.kind))
                    throw new Error(`${name} 引用的物品编号或类别无效：${detail.id}`);
                detailIds.add(detail.id);
            }
            for (const item of items) {
                if ((kinds as readonly EItemKind[]).includes(item.kind) && !detailIds.has(item.id))
                    throw new Error(`${name} 缺少物品 ${item.id} 的专属配置`);
            }
        }
        for (const item of items) {
            configCategory(item.kind, ITEM_KINDS, "物品类别");
            if (item.enabled !== 0 && item.enabled !== 1)
                throw new Error(`物品 ${item.id} 的投放开关必须为 0 或 1`);
        }
        const fixtures = byConfigId(tables.inventory_start.getDataList(), "起始物品表").map(t => {
            const item = tables.item.get(t.item_id);
            const link = tables.equipment.get(t.item_id);
            const base = link && tables.equipment_base.get(link.base_id);
            const durability = base ? base.durability + RULES.durabilityQuality[item.quality - 1] : 0;
            if (!item || item.enabled !== 1 || !Number.isSafeInteger(t.count) || t.count <= 0 ||
                !Number.isSafeInteger(t.durability) || t.durability < 0 ||
                (base ? t.durability > durability : t.durability !== 0))
                throw new Error(`起始物品编号或数量、耐久无效：${t.item_id}`);
            return { id: t.id, templateId: t.item_id, count: t.count, durability: t.durability, node: 0 };
        });
        for (const kind of [EItemKind.weapon, EItemKind.container]) {
            const equipped = fixtures.filter(f => tables.item.get(f.templateId)?.kind === kind);
            if (equipped.length !== 1 || equipped[0].count !== 1)
                throw new Error("起始装备必须各有一件武器和纳虚器");
        }
        const templates: InventoryTemplate[] = items.filter(t => t.enabled === 1).map(t => {
            const link = tables.equipment.get(t.id), base = link && BASES.find(b=>b.id===link.base_id), container = tables.container.get(t.id);
            if(link && (!base || base.slot !== (t.kind===EItemKind.weapon?1:t.kind===EItemKind.armor?2:3)))
                throw new Error(`装备底材引用或部位无效：${t.id}`);
            return {
                id: t.id, name: t.name, kind: configCategory(t.kind, ITEM_KINDS, "物品类别"),
                width: t.width, height: t.height, rotate: t.rotate === 1, battle: t.battle === 1,
                safe: t.safe === 1, stack: t.stack, bagWidth: container?.width ?? 0, bagHeight: container?.height ?? 0,
                icon: t.icon.startsWith("ui/") ? t.icon : `ui/atlas/module/inventory/${t.icon}.png`,
                quality: t.quality,
                weight: t.weight, weightLimit: container?.weight_limit ?? 0,
                staminaRestore: tables.stamina.get(t.id)?.amount ?? 0,
                equipmentBase: base?.code ?? null,
                weaponDurability: base ? base.durability + RULES.durabilityQuality[t.quality-1] : 0, repairAmount: tables.repair.get(t.id)?.amount ?? 0,
                recyclePrice: t.recycle_price,
            };
        });
        const recipes = this.readRecipes(tables, items, templates);
        const config: InventoryConfig = {
            nodeLimit: 65,
            weight: { base: rule.base_weight, sourcePages: rule.source_pages },
            staminaMax: mapRule.stamina_max,
            build,
            spaces: { battleWidth: rule.battle_width, battleHeight: rule.battle_height,
                safeWidth: rule.safe_width, safeHeight: rule.safe_height },
            templates,
            fixtures,
            recipes,
        };
        return config;
    }
    private static readRecipes(tables: Tables,
        items: ReadonlyArray<{ id: number; kind: EItemKind; enabled: number }>,
        templates: readonly InventoryTemplate[]): TalismanRecipe[] {
        const recipeRows = byConfigId(tables.realm_talisman_recipe.getDataList(), "制符配方表");
        const materialRows = byConfigId(tables.realm_talisman_material.getDataList(), "制符材料表");
        const recipeIds = new Set(recipeRows.map(row => row.id));
        const materials = new Map<number, Array<{ itemId: number; count: number }>>();
        for (const row of materialRows) {
            if (!recipeIds.has(row.recipe_id))
                throw new Error(`制符材料缺少所属配方：${row.id}`);
            const item = items.find(t => t.id === row.item_id);
            if (!item || item.enabled !== 1 || item.kind !== EItemKind.material ||
                !Number.isSafeInteger(row.count) || row.count <= 0)
                throw new Error(`制符材料条目无效：${row.id}`);
            const list = materials.get(row.recipe_id) ?? [];
            if (list.some(m => m.itemId === row.item_id))
                throw new Error(`制符材料重复：${row.id}`);
            list.push({ itemId: row.item_id, count: row.count });
            materials.set(row.recipe_id, list);
        }
        const unlocks = new Map<number, TalismanUnlock>();
        for (const row of byConfigId(tables.realm_talisman_unlock.getDataList(), "制符解锁表")) {
            if (!recipeIds.has(row.recipe_id))
                throw new Error(`制符解锁条目缺少所属配方：${row.id}`);
            if (unlocks.has(row.recipe_id))
                throw new Error(`制符解锁条目重复：${row.id}`);
            const kind = configCategory(row.unlock_kind, TALISMAN_UNLOCK_KINDS, "符箓解锁类别");
            if (!Number.isSafeInteger(row.required_count) || row.required_count < 0 ||
                (kind === "initial" ? row.required_count !== 0 : row.required_count < 1))
                throw new Error(`制符解锁门槛无效：${row.id}`);
            unlocks.set(row.recipe_id, { kind, requiredCount: row.required_count });
        }
        const recipeItems = new Set<number>();
        const recipes = recipeRows.map(row => {
            const template = templates.find(t => t.id === row.talisman_id);
            if (!template || template.kind !== "talisman")
                throw new Error(`制符配方成品无效：${row.id}`);
            if (recipeItems.has(row.talisman_id))
                throw new Error(`符箓存在重复配方：${row.id}`);
            recipeItems.add(row.talisman_id);
            if (!Number.isSafeInteger(row.wish_cost) || row.wish_cost < 0 ||
                !Number.isSafeInteger(row.make_count) || row.make_count <= 0 || row.make_count > 99)
                throw new Error(`制符配方手工费或产出数量无效：${row.id}`);
            const list = materials.get(row.id);
            if (!list?.length) throw new Error(`制符配方缺少材料：${row.id}`);
            const unlock = unlocks.get(row.id);
            if (!unlock) throw new Error(`制符配方缺少解锁条件：${row.id}`);
            return { id: row.id, itemId: row.talisman_id, wishCost: row.wish_cost, makeCount: row.make_count,
                materials: list.slice().sort((a, b) => a.itemId - b.itemId), unlock };
        });
        for (const template of templates) {
            if (template.kind === "talisman" && !recipeItems.has(template.id))
                throw new Error(`符箓缺少制符配方：${template.id}`);
        }
        return recipes;
    }
}
