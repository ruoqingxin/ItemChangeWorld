/** 古宗遗迹三档区域：外围、内部、核心。
 * 当前仅用于地图选择界面的选择与地图场景背景切换，不改变探索规则或存档结构。 */
export type RealmRegionId = "outer" | "inner" | "core";

export interface RealmRegion {
    id: RealmRegionId;
    /** 区域名，显示在选图卡片上。 */
    name: string;
    /** 区域特征短名，显示在卡片右下角与详情标题。 */
    subtitle: string;
    /** 详情标题，如「外围 · 荒废山门」。 */
    title: string;
    /** 详情右侧的难度说明。 */
    difficulty: string;
    desc: string;
    /** 选图页与地图页共用的全屏背景资源。 */
    bg: string;
}

const STORAGE_KEY = "nowchange.realm.region.v1";
export const DEFAULT_REALM_REGION: RealmRegionId = "outer";

/** 外围为荒废山门、内部为沉寂水庭、核心为封禁主殿，由外到内画面渐暗。 */
export const REALM_REGIONS: readonly RealmRegion[] = [
    {
        id: "outer", name: "外围", subtitle: "荒废山门", title: "外围 · 荒废山门", difficulty: "难度 · 外围",
        desc: "穿过残缺的石门，沿着长满青苔的石阶上山。远处的断墙隐入薄雾。",
        bg: "ui/texture/expedition/ancient-sect-outer-bg.png",
    },
    {
        id: "inner", name: "内部", subtitle: "沉寂水庭", title: "内部 · 沉寂水庭", difficulty: "难度 · 内部",
        desc: "湖水漫过庭院，断柱沉在水底。越过石桥，便能看见回廊后残破的殿宇。",
        bg: "ui/texture/expedition/ancient-sect-inner-bg.png",
    },
    {
        id: "core", name: "核心", subtitle: "封禁主殿", title: "核心 · 封禁主殿", difficulty: "难度 · 核心",
        desc: "光从破损的殿顶落下。穿过两列朱柱，石阶尽头的青铜门仍然紧闭。",
        bg: "ui/texture/expedition/ancient-sect-core-bg.png",
    },
];

function isRealmRegionId(value: string | null): value is RealmRegionId {
    return value === "outer" || value === "inner" || value === "core";
}

/** 读取上次选择的区域；首次进入或存储不可用时按外围处理。 */
export function readRealmRegion(storage: Storage = window.localStorage): RealmRegionId {
    try {
        const value = storage.getItem(STORAGE_KEY);
        if (isRealmRegionId(value)) return value;
    } catch {
        // 本地设置不可读时回退默认区域。
    }
    return DEFAULT_REALM_REGION;
}

/** 记住当前选择的区域，供地图页切换背景与刷新后恢复。 */
export function writeRealmRegion(id: RealmRegionId, storage: Storage = window.localStorage): void {
    try {
        storage.setItem(STORAGE_KEY, id);
    } catch {
        // 本地设置写入失败时只在本次会话内生效，不打断选图。
    }
}

export function realmRegion(id: RealmRegionId): RealmRegion {
    return REALM_REGIONS.find(region => region.id === id) || REALM_REGIONS[0];
}

export function selectedRealmRegion(storage: Storage = window.localStorage): RealmRegion {
    return realmRegion(readRealmRegion(storage));
}
