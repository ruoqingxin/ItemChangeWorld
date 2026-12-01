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

export const UIGrid = {
    cell: 56,
    gap: 2,
} as const;

export const UIAssets = {
    warehouseRoot: "ui/atlas/module/warehouse/graphite/",
    qualityRoot: "ui/atlas/module/inventory/quality-",
} as const;
