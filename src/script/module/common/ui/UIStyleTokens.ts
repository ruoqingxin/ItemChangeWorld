/** 项目 UI 定版令牌（末法残景 · 温铜克制，2026-12-16 定版，2026-12-19 全界面统一）。
 * 全部界面、预制体与运行时着色只取这里的色值；预制体里写死的色值必须与这些令牌一致。 */
export const UITheme = {
    /** 最深底、血条槽、内嵌阴影 */
    ink950: "#12100e",
    /** 界面底、浮层底 */
    ink900: "#171412",
    /** 内嵌区、槽体背光侧 */
    panel800: "#2c2825",
    /** 主面板、槽体主面 */
    panel700: "#383431",
    /** 浮起面、槽体受光侧 */
    panel600: "#443e39",
    /** 哑铜外描边、分隔线 */
    copper500: "#95806b",
    /** 高亮描边、标题饰线、楷体标签 */
    copper300: "#c8ad8f",
    /** 主文字、名号、符名 */
    paper100: "#f4ecdf",
    /** 数值、正文 */
    paper300: "#d0c4b4",
    /** 次要标签、单位、提示 */
    muted500: "#a3978a",
    /** 唯一强调色：当前选中、我方出手、伤害焦点 */
    ember500: "#d58a52",
    /** 强调色亮端（文字、进度条亮端） */
    ember300: "#ecc08a",
    /** 我方气血 / 正向状态 */
    jade500: "#8fa591",
    /** 敌方气血 / 深红底 */
    crimson500: "#b3655a",
    /** 警示文字、失败提示 */
    crimson300: "#d0907f",
    /** 护盾、伤害数字、物理薄闪、血条残影 */
    bone300: "#efe3cf",
} as const;

/** 运行期着色使用的语义色（全部指向定版令牌，不再另设冷白、青绿或亮金）。 */
export const UIColors = {
    text: UITheme.paper300,
    textStrong: UITheme.paper100,
    muted: UITheme.muted500,
    gold: UITheme.copper300,
    goldStrong: UITheme.ember300,
    jade: UITheme.jade500,
    valid: UITheme.jade500,
    danger: UITheme.crimson300,
    invalid: UITheme.crimson300,
    warning: UITheme.ember300,
    blue: UITheme.copper500,
    panel: UITheme.panel700,
    panelDeep: UITheme.ink900,
    border: UITheme.copper500,
} as const;

/** 固定操作 UI 定版色；用于背包、仓库、坊市共用区及物品详情。 */
export const UIInventoryStyle = {
    text: UITheme.paper100,
    selectedText: UITheme.paper100,
    mutedText: UITheme.muted500,
    panel: UITheme.panel700,
    panelInset: UITheme.panel800,
    border: UITheme.copper500,
} as const;

export const UIGrid = {
    cell: 56,
    gap: 2,
} as const;

/** 统一字号阶（1280×720 画布）：主标题 29 / 分区名 21 / 数值 17 / 正文与按钮 15 / 标签 13 / 注释 11–12。 */
export const UIFontSize = {
    title: 29,
    heading: 21,
    value: 17,
    body: 15,
    label: 13,
    note: 11,
} as const;

/** 六档品质文字色：档位可辨但收进温铜克制体系——普通暖灰、优秀灰玉、精良青瓷蓝、稀有暮紫、史诗古金、传说朱砂；索引 1–6，0 仅作占位。 */
export const UIQualityColors = ["#d8cfc0", "#d8cfc0", "#9cc2a8", "#9dbdd4", "#bcaad4", "#dcbd7c", "#d49388"] as const;

/** 品质越界或缺失时按普通白显示，不改写模板品质。 */
export function qualityColor(quality?: number): string {
    const value = Number.isInteger(quality) ? quality as number : 1;
    return UIQualityColors[Math.max(1, Math.min(6, value))];
}

export const UIAssets = {
    warehouseRoot: "ui/atlas/module/warehouse/graphite/",
    qualityRoot: "ui/atlas/module/inventory/quality-",
} as const;
