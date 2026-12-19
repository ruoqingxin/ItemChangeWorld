import type { BattleWeapon } from "../../skillBattle/types/BattleTypes";
import type { BuildConfig, BuildState } from "../../build/types/BuildTypes";
import type { EQuality } from "../../../config/schema";
import type { EquipmentInstance } from "../../skillBattle/types/CombatTypes";
import type { MarketPurchaseCount } from "../../market/types/MarketTypes";

export type InventorySpace = "warehouse" | "battle" | "safe" | "bag" | "talisman" | "talismanStore" | "weapon" | "armor" | "accessory" | "container" |
    "source" | "consumed" | "lost";
export interface InventoryLocation { space: InventorySpace; x?: number; y?: number; rotated?: boolean; node?: number;
    /** 仅作为 move / 坊市购买的目标落点时使用：指定存入符箓区域的第几个 2×2 槽位（0–17）。物品实际位置不保存该字段。 */
    storeSlot?: number; }
export interface InventoryTemplate {
    id: number; name: string; kind: "hp" | "mp" | "mixed" | "shield" | "repair" | "stamina" | "book" | "material" | "weapon" | "armor" | "accessory" | "container" | "talisman";
    width: number; height: number; rotate: boolean; battle: boolean; safe: boolean; stack: number;
    bagWidth: number; bagHeight: number; icon: string; quality: EQuality;
    weight: number; weightLimit: number; staminaRestore: number;
    weaponDurability: number; repairAmount: number; recyclePrice: number;
    equipmentBase: string | null;
}
export interface InventoryItem { uid: string; templateId: number; location: InventoryLocation; durability: number | null; equipment?: EquipmentInstance; }
export interface InventoryWarehousePlacement { uid: string; page: number; x: number; y: number; rotated: boolean; }
export type InventoryWarehouseTarget = Omit<InventoryWarehousePlacement,"uid">;
export type TalismanUnlockKind = "initial" | "insight";
export interface TalismanUnlock { kind: TalismanUnlockKind; requiredCount: number; }
export interface TalismanRecipeMaterial { itemId: number; count: number; }
export interface TalismanRecipe {
    id: number; itemId: number; wishCost: number; makeCount: number;
    materials: TalismanRecipeMaterial[];
    /** 配方解锁条件：初始掌握或累计参悟达标。 */
    unlock: TalismanUnlock;
}
/** 跨局累计的配方解锁进度，保存在探索档中随命令完整重放。 */
export interface TalismanProgress {
    /** 在借法台/悟道点累计参悟的次数。 */
    insights: number;
}
export interface InventoryConfig {
    build: BuildConfig; templates: InventoryTemplate[];
    nodeLimit: number;
    weight: { base: number; sourcePages: number };
    staminaMax: number;
    spaces: { battleWidth: number; battleHeight: number; safeWidth: number; safeHeight: number };
    fixtures: Array<{ id: number; templateId: number; count: number; node: number; durability: number }>;
    /** 制符配方：材料按物品编号与数量，产出符箓进入符箓区域，并扣除愿力手工费。 */
    recipes: TalismanRecipe[];
}
export interface InventoryState {
    runId: string; revision: number; phase: "preparation" | "active" | "ended";
    enteredAt: number | null; deadlineAt: number | null; flow: BuildState | null;
    items: InventoryItem[]; hp: number; mp: number; node: number; revealed: number[];
    result: "extract" | "defeat" | "abandon" | "timeout" | null;
    returned: string[]; lost: string[]; consumed: string[];
    warehouseLayout?: InventoryWarehousePlacement[];
    sourceLayouts?: Array<{ node: number; slots: InventoryWarehousePlacement[] }>;
    interactionSource?: number | null;
    stamina?: number;
    bagColumns?: 8;
    wish: number;
    marketPurchases?: MarketPurchaseCount[];
    /** 符箓匣五槽，记录已放入的符种。同名符箓叠加且张数不限，实体离开背包。空槽为 null。 */
    talismanSlots?: Array<number | null>;
    /** 符箓区域：专用符箓储物区，12 列 × 6 行普通格，每张符箓占 2×2 格且不可叠加，共 18 槽；每槽记录一张符箓的模板 ID。不占背包格、不计负重、不随战斗结算损失。 */
    talismanStore?: Array<number | null>;
    /** 符箓配方解锁进度：累计击败、撤离与开启来源次数，跨局保留。 */
    progress?: TalismanProgress;
}
export interface InventoryMove { uid: string; from: InventoryLocation; to: InventoryLocation; }
export type InventoryAction =
    | { type: "enter" }
    | { type: "move"; move: InventoryMove; warehouseTo?: InventoryWarehouseTarget }
    | { type: "moveBatch"; moves: InventoryMove[] }
    | { type: "arrangeWarehouse"; uid: string; from: InventoryLocation; to: InventoryWarehouseTarget }
    | { type: "sortStorage"; page: number }
    | { type: "equipEquipment"; slot: "weapon" | "armor" | "accessory"; uid: string | null; from?: InventoryLocation;
        oldTo?: InventoryLocation; warehouseTo?: InventoryWarehouseTarget }
    | { type: "repair"; uid: string; from: InventoryLocation; targetUid: string }
    | { type: "repairAll" }
    | { type: "sell"; uid: string; from: InventoryLocation }
    | { type: "bindTalisman"; slot: number; uid: string; from: InventoryLocation }
    | { type: "clearTalisman"; slot: number }
    | { type: "swapTalisman"; from: number; to: number }
    | { type: "swapTalismanStore"; from: number; to: number }
    | { type: "equipContainer"; uid: string | null; from?: InventoryLocation; oldTo?: InventoryLocation; contents: InventoryMove[];
        warehouseTo?: InventoryWarehouseTarget }
    | { type: "use"; uid: string; from: InventoryLocation }
    | { type: "extract" | "abandon" | "timeout" }
    | { type: "craftTalisman"; recipeId: number; storeSlot?: number };
export type InventoryCommand = InventoryAction | { type: "reflowBag"; action: InventoryAction };
export type InventoryWeapon = BattleWeapon;
