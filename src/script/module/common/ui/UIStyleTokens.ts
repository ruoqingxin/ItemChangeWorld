/** 当前正式 UI 统一使用的颜色、格距和公共资源路径。 */
export const UIColors = {
    text: "#e8edf0",
    textStrong: "#fff9e7",
    muted: "#b3bbb6",
    gold: "#dfc58d",
    goldStrong: "#ffd879",
    jade: "#a1d7ba",
    valid: "#76ffad",
    danger: "#efa797",
    invalid: "#ff6262",
    warning: "#f1b586",
    blue: "#9ec9ec",
    panel: "#1c2924",
    panelDeep: "#18201a",
    border: "#7a8876",
} as const;

/** 固定操作 UI 定版色；本轮用于背包、仓库、坊市共用区及物品详情。 */
export const UIInventoryStyle = {
    text: "#e4dccd",
    selectedText: "#e4dccd",
    mutedText: "#e4dccd",
    panel: "#383431",
    panelInset: "#332f2c",
    border: "#95806b",
} as const;

export const UIGrid = {
    cell: 56,
    gap: 2,
} as const;

/** 六档品质文字色：普通白、优秀绿、精良蓝、稀有紫、史诗金、传说红；索引 1–6，0 仅作占位。 */
export const UIQualityColors = ["#e8e2d4", "#e8e2d4", "#86e08c", "#7ec8f2", "#c39cff", "#f2c65a", "#f26b62"] as const;

/** 品质越界或缺失时按普通白显示，不改写模板品质。 */
export function qualityColor(quality?: number): string {
    const value = Number.isInteger(quality) ? quality as number : 1;
    return UIQualityColors[Math.max(1, Math.min(6, value))];
}

export const UIAssets = {
    warehouseRoot: "ui/atlas/module/warehouse/graphite/",
    qualityRoot: "ui/atlas/module/inventory/quality-",
} as const;
