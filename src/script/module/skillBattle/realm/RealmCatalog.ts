/** 凡阶主表。数值是 V1.0 的默认测试值，还没做平衡验收。 */
import type { CultivatorGen, EnemyDef, GearDef, GearInstance, SlotSpec, Stats, TalismanDef, TalismanSlot, TraitDef } from "./RealmTypes";
import { emptyStats } from "./RealmTypes";

export const NAKED: Stats = { hp: 240, atk: 18, armor: 6, speed: 10, spirit: 0, luck: 0 };

export const TRAITS: TraitDef[] = [
    { id: "WT01", name: "饮血", slot: "weapon" },
    { id: "WT02", name: "嗜血", slot: "weapon" },
    { id: "WT03", name: "百战", slot: "weapon" },
    { id: "WT04", name: "叠锋", slot: "weapon" },
    { id: "WT05", name: "猎弱", slot: "weapon" },
    { id: "WT06", name: "逐伤", slot: "weapon" },
    { id: "WT07", name: "识隙", slot: "weapon" },
    { id: "WT08", name: "余烬", slot: "weapon" },
    { id: "DT01", name: "护体", slot: "armor" },
    { id: "DT02", name: "回甲", slot: "armor" },
    { id: "DT03", name: "守危", slot: "armor" },
    { id: "DT04", name: "养元", slot: "armor" },
    { id: "DT05", name: "反震", slot: "armor" },
    { id: "DT06", name: "守势化锋", slot: "armor" },
    { id: "DT07", name: "血饲", slot: "armor" },
    { id: "DT08", name: "固守", slot: "armor" },
    { id: "AT01", name: "药引", slot: "trinket" },
    { id: "AT02", name: "合律", slot: "trinket" },
    { id: "AT03", name: "归灵", slot: "trinket" },
    { id: "AT04", name: "调息", slot: "trinket" },
    { id: "AT05", name: "节用", slot: "trinket" },
    { id: "AT06", name: "藏锋", slot: "trinket" },
    { id: "AT07", name: "换脉", slot: "trinket" },
    { id: "AT08", name: "启明", slot: "trinket" },
];

export const GEAR: GearDef[] = [
    { id: "W001", name: "青锋剑", slot: "weapon", main: ["atk", 6], sub: ["speed", 1], traits: ["WT01", "WT03", "WT04", "WT07"] },
    { id: "W002", name: "斩岳刀", slot: "weapon", main: ["atk", 6], sub: ["hp", 20], traits: ["WT01", "WT02", "WT05", "WT04"] },
    { id: "W003", name: "玄铁锤", slot: "weapon", main: ["atk", 6], sub: ["armor", 3], traits: ["WT07", "WT03", "WT05", "WT04"] },
    { id: "W004", name: "赤纹剑", slot: "weapon", main: ["atk", 6], sub: ["spirit", 3], traits: ["WT08", "WT06", "WT02", "WT07"] },
    { id: "W005", name: "流云剑", slot: "weapon", main: ["speed", 4], sub: ["atk", 2], traits: ["WT01", "WT03", "WT04", "WT06"] },
    { id: "W006", name: "引灵幡", slot: "weapon", main: ["spirit", 8], sub: ["hp", 20], traits: ["WT06", "WT08", "WT05", "WT01"] },
    { id: "W007", name: "御符笔", slot: "weapon", main: ["spirit", 8], sub: ["speed", 1], traits: ["WT08", "WT06", "WT07", "WT03"] },
    { id: "W008", name: "青木杖", slot: "weapon", main: ["spirit", 8], sub: ["armor", 3], traits: ["WT01", "WT06", "WT04", "WT05"] },
    { id: "D001", name: "玄铁甲", slot: "armor", main: ["armor", 8], sub: ["hp", 20], traits: ["DT01", "DT08", "DT03", "DT05"] },
    { id: "D002", name: "荆棘甲", slot: "armor", main: ["armor", 8], sub: ["atk", 2], traits: ["DT05", "DT06", "DT08", "DT03"] },
    { id: "D003", name: "轻鳞甲", slot: "armor", main: ["armor", 8], sub: ["speed", 1], traits: ["DT01", "DT04", "DT03", "DT02"] },
    { id: "D004", name: "符纹甲", slot: "armor", main: ["armor", 8], sub: ["spirit", 3], traits: ["DT02", "DT01", "DT06", "DT08"] },
    { id: "D005", name: "兽皮袍", slot: "armor", main: ["hp", 45], sub: ["armor", 3], traits: ["DT04", "DT03", "DT05", "DT01"] },
    { id: "D006", name: "血纹袍", slot: "armor", main: ["hp", 45], sub: ["atk", 2], traits: ["DT07", "DT05", "DT03", "DT04"] },
    { id: "D007", name: "青木衣", slot: "armor", main: ["hp", 45], sub: ["spirit", 3], traits: ["DT04", "DT01", "DT02", "DT03"] },
    { id: "D008", name: "聚灵法袍", slot: "armor", main: ["spirit", 8], sub: ["hp", 20], traits: ["DT02", "DT01", "DT07", "DT08"] },
    { id: "A001", name: "虎牙坠", slot: "trinket", main: ["atk", 6], sub: ["hp", 20], traits: ["AT02", "AT06", "AT05", "AT07"] },
    { id: "A002", name: "疾风环", slot: "trinket", main: ["speed", 4], sub: ["atk", 2], traits: ["AT02", "AT06", "AT03", "AT05"] },
    { id: "A003", name: "玄龟佩", slot: "trinket", main: ["armor", 8], sub: ["hp", 20], traits: ["AT04", "AT01", "AT05", "AT07"] },
    { id: "A004", name: "聚灵玉", slot: "trinket", main: ["spirit", 8], sub: ["hp", 20], traits: ["AT08", "AT03", "AT01", "AT07"] },
    { id: "A005", name: "血玉佩", slot: "trinket", main: ["hp", 45], sub: ["atk", 2], traits: ["AT07", "AT01", "AT04", "AT06"] },
    { id: "A006", name: "流光珠", slot: "trinket", main: ["speed", 4], sub: ["spirit", 3], traits: ["AT02", "AT03", "AT06", "AT08"] },
    { id: "A007", name: "纳福钱", slot: "trinket", main: ["luck", 4], sub: ["hp", 20], traits: ["AT05", "AT01", "AT04", "AT08"] },
    { id: "A008", name: "寻灵铃", slot: "trinket", main: ["luck", 4], sub: ["spirit", 3], traits: ["AT05", "AT03", "AT08", "AT01"] },
];

function talisman(partial: TalismanDef): TalismanDef { return partial; }

export const TALISMANS: TalismanDef[] = [
    talisman({ id: "F001", name: "金光符", element: "金", role: "攻伐", direct: true, kind: "hit", amount: 35 }),
    talisman({ id: "F002", name: "飞针符", element: "金", role: "攻伐", direct: true, kind: "multi", hits: [{ delay: 0, amount: 14 }, { delay: 0.4, amount: 14 }, { delay: 0.8, amount: 14 }] }),
    talisman({ id: "F003", name: "金刃符", element: "金", role: "攻伐", direct: true, kind: "hit", amount: 30, pierce: 0.5 }),
    talisman({ id: "F004", name: "飞剑符", element: "金", role: "攻伐", direct: true, kind: "hit", amount: 43, delay: 1 }),
    talisman({ id: "F005", name: "破甲符", element: "金", role: "减益", direct: false, kind: "stat", stat: "armor", amount: -15, duration: 8 }),
    talisman({ id: "F006", name: "锐锋符", element: "金", role: "增益", direct: false, kind: "edge", amount: 28, duration: 6 }),
    talisman({ id: "F007", name: "木刺符", element: "木", role: "攻伐", direct: true, kind: "hit", amount: 32 }),
    talisman({ id: "F008", name: "毒草符", element: "木", role: "攻伐", direct: false, kind: "poison", amount: 9, ticks: 6 }),
    talisman({ id: "F009", name: "回春符", element: "木", role: "治愈", direct: false, kind: "heal", amount: 35 }),
    talisman({ id: "F010", name: "生肌符", element: "木", role: "治愈", direct: false, kind: "hot", amount: 8, ticks: 6 }),
    talisman({ id: "F011", name: "养血符", element: "木", role: "治愈", direct: false, kind: "heal", amount: 45, delay: 2 }),
    talisman({ id: "F012", name: "解毒符", element: "木", role: "特殊", direct: false, kind: "cleansePoison" }),
    talisman({ id: "F013", name: "水箭符", element: "水", role: "攻伐", direct: true, kind: "hit", amount: 34 }),
    talisman({ id: "F014", name: "冰锥符", element: "水", role: "攻伐", direct: true, kind: "speedHit", amount: 30, alt: 48 }),
    talisman({ id: "F015", name: "水爆符", element: "水", role: "攻伐", direct: true, kind: "shred", shred: 35, amount: 28 }),
    talisman({ id: "F016", name: "寒气符", element: "水", role: "减益", direct: false, kind: "stat", stat: "speed", amount: -4, duration: 8 }),
    talisman({ id: "F017", name: "轻身符", element: "水", role: "增益", direct: false, kind: "stat", stat: "speed", amount: 4, duration: 8 }),
    talisman({ id: "F018", name: "清心符", element: "水", role: "特殊", direct: false, kind: "dispelDebuff" }),
    talisman({ id: "F019", name: "火球符", element: "火", role: "攻伐", direct: true, kind: "hit", amount: 38 }),
    talisman({ id: "F020", name: "连火符", element: "火", role: "攻伐", direct: true, kind: "multi", hits: [{ delay: 0, amount: 26 }, { delay: 0.6, amount: 16 }] }),
    talisman({ id: "F021", name: "引火符", element: "火", role: "攻伐", direct: false, kind: "burn", amount: 12, ticks: 4 }),
    talisman({ id: "F022", name: "爆炎符", element: "火", role: "攻伐", direct: true, kind: "hit", amount: 50, delay: 2.5 }),
    talisman({ id: "F023", name: "燃血符", element: "火", role: "攻伐", direct: true, kind: "payHit", pay: 10, amount: 55 }),
    talisman({ id: "F024", name: "烈气符", element: "火", role: "增益", direct: false, kind: "payStat", pay: 8, stat: "atk", amount: 14, duration: 8 }),
    talisman({ id: "F025", name: "土锥符", element: "土", role: "攻伐", direct: true, kind: "hit", amount: 36 }),
    talisman({ id: "F026", name: "地刺符", element: "土", role: "攻伐", direct: true, kind: "hit", amount: 46, delay: 1.5 }),
    talisman({ id: "F027", name: "护体符", element: "土", role: "护身", direct: false, kind: "shield", amount: 45, duration: 6 }),
    talisman({ id: "F028", name: "石肤符", element: "土", role: "增益", direct: false, kind: "stat", stat: "armor", amount: 15, duration: 10 }),
    talisman({ id: "F029", name: "重压符", element: "土", role: "减益", direct: false, kind: "stat", stat: "atk", amount: -9, duration: 8 }),
    talisman({ id: "F030", name: "岩甲符", element: "土", role: "护身", direct: false, kind: "rock", duration: 5, ratio: 0.7, cap: 65 }),
    talisman({ id: "F031", name: "灵弹符", element: "无", role: "攻伐", direct: true, kind: "hit", amount: 30 }),
    talisman({ id: "F032", name: "追魂符", element: "无", role: "攻伐", direct: true, kind: "execute", amount: 25, alt: 55 }),
    talisman({ id: "F033", name: "强攻符", element: "无", role: "增益", direct: false, kind: "stat", stat: "atk", amount: 9, duration: 10 }),
    talisman({ id: "F034", name: "聚灵符", element: "无", role: "增益", direct: false, kind: "stat", stat: "spirit", amount: 10, duration: 8 }),
    talisman({ id: "F035", name: "迅疾符", element: "无", role: "特殊", direct: false, kind: "progress", amount: 0.6 }),
    talisman({ id: "F036", name: "破障符", element: "无", role: "特殊", direct: false, kind: "dispelBuff" }),
];

const slot = (options: string[], count: [number, number] = [1, 1], chance = 100, core = false): SlotSpec =>
    ({ options, count, chance, core });

function cult(partial: CultivatorGen): CultivatorGen { return partial; }

const LOST: CultivatorGen = cult({
    weapon: 50, armor: 20, trinket: 5, weapons: ["W001", "W003"], armors: ["D005", "D001"], trinkets: ["A007"], durability: [10, 50],
    slots: [slot(["F031"], [1, 2], 100, true), slot(["F007", "F013", "F025"], [1, 1], 80), slot(["F009", "F010"], [1, 1], 50), slot(["F033", "F027"], [1, 1], 20)],
});
const BANDIT: CultivatorGen = cult({
    weapon: 100, armor: 50, trinket: 20, weapons: ["W001", "W002", "W005"], armors: ["D006", "D003"], trinkets: ["A001", "A002"], durability: [30, 90],
    slots: [slot(["F033"], [1, 1], 100, true), slot(["F006"], [1, 1], 100, true), slot(["F019", "F001", "F025"], [1, 2]), slot(["F002", "F020", "F004"], [1, 1], 80), slot(["F027", "F009"], [1, 1], 30)],
});
const HERBAL: CultivatorGen = cult({
    weapon: 50, armor: 40, trinket: 40, weapons: ["W008", "W006"], armors: ["D007", "D005"], trinkets: ["A004", "A008"], durability: [30, 80],
    slots: [slot(["F009"], [1, 2], 100, true), slot(["F007"], [1, 2], 100, true), slot(["F010", "F011"], [1, 1], 80), slot(["F008"], [1, 1], 60), slot(["F012", "F018"], [1, 1], 50)],
});
const HERETIC: CultivatorGen = cult({
    weapon: 100, armor: 100, trinket: 70, weapons: ["W004", "W006"], armors: ["D006", "D004"], trinkets: ["A001", "A004"], durability: [50, 100], trial: true,
    slots: [slot(["F019"], [3, 3], 100, true), slot(["F027"], [2, 2], 100, true), slot(["F009"], [2, 2], 100, true), slot(["F033"], [1, 1], 100, true), slot(["F023"], [1, 1], 100, true)],
});
const POISONER: CultivatorGen = cult({
    weapon: 100, armor: 100, trinket: 70, weapons: ["W006", "W004"], armors: ["D007", "D004"], trinkets: ["A004", "A006"], durability: [50, 100],
    slots: [slot(["F008"], [2, 3], 100, true), slot(["F016", "F029"], [1, 2]), slot(["F010", "F009"], [1, 2]), slot(["F027", "F028"], [1, 2]), slot(["F005", "F021", "F018"], [1, 2], 80)],
});
const DAN: CultivatorGen = cult({
    weapon: 100, armor: 100, trinket: 70, weapons: ["W007", "W006"], armors: ["D008", "D004"], trinkets: ["A004", "A006"], durability: [50, 100],
    slots: [slot(["F034"], [1, 2], 100, true), slot(["F019"], [2, 3], 100, true), slot(["F022", "F004"], [2, 3]), slot(["F027", "F030"], [1, 2]), slot(["F009", "F023", "F032"], [1, 2])],
});

function beast(id: string, name: string, rank: EnemyDef["rank"], race: string, hp: number, atk: number, armor: number, speed: number, spirit: number, wear: number, cultivator?: CultivatorGen): EnemyDef {
    return { id, name, rank, race, base: { hp, atk, armor, speed, spirit, luck: 0 }, wear, cultivator };
}

export const ENEMIES: EnemyDef[] = [
    beast("M001", "山野狼", "normal", "野兽", 144, 10, 0, 10, 0, 1),
    beast("M002", "山鼠", "normal", "野兽", 68, 8, 0, 5, 0, 1),
    beast("M003", "铁背猪", "normal", "野兽", 128, 16, 30, 4, 0, 1),
    beast("M004", "疾风狼", "normal", "野兽", 126, 7, 3, 20, 0, 1),
    beast("M005", "毒瘴蛇", "normal", "野兽", 130, 8, 3, 10, 0, 1),
    beast("M006", "石甲蜥", "normal", "妖兽", 132, 12, 8, 8, 0, 1),
    beast("M007", "落魄散修", "normal", "修士", 125, 9, 2, 8, 0, 1, LOST),
    beast("M008", "山野劫修", "normal", "修士", 145, 11, 3, 10, 0, 1, BANDIT),
    beast("M009", "采药散修", "normal", "修士", 135, 8, 3, 8, 3, 1, HERBAL),
    beast("E001", "狂暴狼王", "elite", "野兽", 360, 13, 8, 15, 0, 3),
    beast("E002", "玄甲龟", "elite", "妖兽", 300, 18, 35, 5, 0, 3),
    beast("E003", "赤焰妖狐", "elite", "妖兽", 335, 10, 6, 12, 0, 3),
    beast("E004", "邪道散修", "elite", "修士", 240, 13, 5, 10, 5, 3, HERETIC),
    beast("E005", "邪道毒修", "elite", "修士", 230, 10, 4, 10, 6, 3, POISONER),
    beast("E006", "丹阳符修", "elite", "修士", 220, 8, 3, 9, 8, 3, DAN),
    beast("B001", "撼山妖猿", "boss", "妖兽", 800, 20, 15, 8, 0, 5),
    beast("B002", "千年树妖", "boss", "灵植", 700, 14, 18, 6, 0, 5),
    beast("B003", "玄符真人", "boss", "修士", 700, 8, 3, 9, 8, 5),
];

export const SAMPLES = [
    { name: "均衡", gear: [["W001", "WT01"], ["D001", "DT01"], ["A004", "AT08"]], slots: ["F019", "F022", "F009", "F027", "F033"], panel: [280, 24, 14, 11, 8, 0] },
    { name: "强攻", gear: [["W001", "WT04"], ["D002", "DT06"], ["A001", "AT06"]], slots: ["F033", "F006", "F035", "F005", "F009"], panel: [260, 32, 14, 11, 0, 0] },
    { name: "极速", gear: [["W005", "WT01"], ["D003", "DT04"], ["A002", "AT02"]], slots: ["F033", "F017", "F006", "F035", "F027"], panel: [240, 22, 14, 19, 0, 0] },
    { name: "纯符修", gear: [["W007", "WT08"], ["D008", "DT02"], ["A004", "AT08"]], slots: ["F034", "F019", "F022", "F027", "F009"], panel: [280, 18, 6, 11, 24, 0] },
    { name: "玄甲反击", gear: [["W003", "WT04"], ["D002", "DT06"], ["A003", "AT04"]], slots: ["F028", "F027", "F030", "F029", "F009"], panel: [260, 26, 25, 10, 0, 0] },
    { name: "探索续航", gear: [["W001", "WT01"], ["D005", "DT04"], ["A007", "AT05"]], slots: ["F007", "F033", "F009", "F010", "F027"], panel: [305, 24, 9, 11, 0, 4] },
] as const;

/** B003 演武三套符匣。库存对象跨阶段共用，切换只换绑定。 */
export const B003_SETS: string[][] = [
    ["F033", "F033", "F004", "F004", "F004", "F019", "F019", "F019", "F027", "F027", "F009"],
    ["F034", "F034", "F022", "F022", "F022", "F005", "F005", "F008", "F008", "F028"],
    ["F024", "F023", "F023", "F023", "F032", "F032", "F030", "F030", "F010"],
];

const gearMap = new Map(GEAR.map(row => [row.id, row]));
const traitMap = new Map(TRAITS.map(row => [row.id, row]));
const talismanMap = new Map(TALISMANS.map(row => [row.id, row]));
const enemyMap = new Map(ENEMIES.map(row => [row.id, row]));

export const gearById = (id: string): GearDef => {
    const row = gearMap.get(id);
    if (!row) throw new Error(`未知装备 ${id}`);
    return row;
};
export const traitById = (id: string): TraitDef => {
    const row = traitMap.get(id);
    if (!row) throw new Error(`未知特性 ${id}`);
    return row;
};
export const talismanById = (id: string): TalismanDef => {
    const row = talismanMap.get(id);
    if (!row) throw new Error(`未知符箓 ${id}`);
    return row;
};
export const enemyById = (id: string): EnemyDef => {
    const row = enemyMap.get(id);
    if (!row) throw new Error(`未知敌人 ${id}`);
    return row;
};

export function rng(seed: number): () => number {
    let value = seed >>> 0;
    return () => {
        value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
        return value / 4294967296;
    };
}

export function integer(random: () => number, low: number, high: number): number {
    return low + Math.floor(random() * (high - low + 1));
}

/** 耐久为 0 时主副属性减半，特性仍由调用方保留。 */
export function attributeValue(value: number, durability: number): number {
    return durability <= 0 ? value / 2 : value;
}

export function residentStats(base: Stats, gear: GearInstance[]): Stats {
    const stats = emptyStats(base);
    for (const item of gear) {
        const def = gearById(item.gearId);
        stats[def.main[0]] += attributeValue(def.main[1], item.durability);
        stats[def.sub[0]] += attributeValue(def.sub[1], item.durability);
    }
    return stats;
}

export function wearAmount(rank: EnemyDef["rank"], secret = false): number {
    if (secret) return 8;
    if (rank === "boss") return 5;
    if (rank === "elite") return 3;
    return 1;
}

export function applyWear(gear: GearInstance[], amount: number): GearInstance[] {
    return gear.map(item => ({ ...item, durability: Math.max(0, item.durability - amount) }));
}

export function makeGear(gearId: string, traitId: string, durability = 100, uid = gearId): GearInstance {
    const gear = gearById(gearId);
    const trait = traitById(traitId);
    if (trait.slot !== gear.slot || !gear.traits.includes(traitId)) throw new Error(`${gearId} 不能携带 ${traitId}`);
    return { uid, gearId, traitId, durability };
}

export function sampleGear(index: number): GearInstance[] {
    return SAMPLES[index].gear.map(([gearId, traitId], position) => makeGear(gearId, traitId, 100, `${gearId}-${position}`));
}

export function emptySlots(): Array<TalismanSlot | null> {
    return [null, null, null, null, null];
}

export function bindSlots(ids: string[], count = 1): Array<TalismanSlot | null> {
    const slots = emptySlots();
    ids.slice(0, 5).forEach((id, index) => {
        slots[index] = { talismanId: id, count, core: true, revealed: true };
    });
    return slots;
}

/** 满耐久、每部位一件。特性不进常驻面板。 */
export function enumeratePanels(): { sets: number; unique: number; max: Stats } {
    const weapons = GEAR.filter(row => row.slot === "weapon");
    const armors = GEAR.filter(row => row.slot === "armor");
    const trinkets = GEAR.filter(row => row.slot === "trinket");
    const seen = new Set<string>();
    const max = emptyStats();
    for (const weapon of weapons) for (const armor of armors) for (const trinket of trinkets) {
        const stats = residentStats(NAKED, [
            makeGear(weapon.id, weapon.traits[0], 100, "w"),
            makeGear(armor.id, armor.traits[0], 100, "d"),
            makeGear(trinket.id, trinket.traits[0], 100, "a"),
        ]);
        seen.add([stats.hp, stats.atk, stats.armor, stats.speed, stats.spirit, stats.luck].join("/"));
        (Object.keys(max) as Array<keyof Stats>).forEach(key => { max[key] = Math.max(max[key], stats[key]); });
    }
    return { sets: weapons.length * armors.length * trinkets.length, unique: seen.size, max };
}

export function b003Slots(): TalismanSlot[][] {
    return B003_SETS.map(ids => {
        const counts = new Map<string, number>();
        ids.forEach(id => counts.set(id, (counts.get(id) ?? 0) + 1));
        return [...counts.entries()].map(([talismanId, count]) => ({ talismanId, count, core: true, revealed: true }));
    });
}

export function rollCultivator(enemy: EnemyDef, seed: number): { gear: GearInstance[]; slots: Array<TalismanSlot | null>; xiMing: boolean } {
    const spec = enemy.cultivator;
    if (!spec) return { gear: [], slots: emptySlots(), xiMing: false };
    const random = rng(seed);
    const gear: GearInstance[] = [];
    const rollPart = (chance: number, pool: string[], label: string) => {
        if (pool.length === 0 || random() * 100 >= chance) return;
        const gearId = pool[integer(random, 0, pool.length - 1)];
        const def = gearById(gearId);
        const traitId = def.traits[integer(random, 0, def.traits.length - 1)];
        const durability = integer(random, spec.durability[0], spec.durability[1]);
        gear.push({ uid: `${enemy.id}-${label}-${seed}`, gearId, traitId, durability });
    };
    rollPart(spec.weapon, spec.weapons, "weapon");
    rollPart(spec.armor, spec.armors, "armor");
    rollPart(spec.trinket, spec.trinkets, "trinket");
    const slots = emptySlots();
    const placed = new Map<string, TalismanSlot>();
    for (const specSlot of spec.slots) {
        if (random() * 100 >= (specSlot.chance ?? 100)) continue;
        const talismanId = specSlot.options[integer(random, 0, specSlot.options.length - 1)];
        const count = integer(random, specSlot.count[0], specSlot.count[1]);
        const existing = placed.get(talismanId);
        if (existing) {
            existing.count += count;
            continue;
        }
        const index = slots.findIndex(row => !row);
        const row: TalismanSlot = { talismanId, count, core: !!specSlot.core, revealed: !!specSlot.core };
        slots[index] = row;
        placed.set(talismanId, row);
    }
    const xiChance = enemy.rank === "normal" ? 3 : enemy.rank === "elite" ? 1 : 0;
    return { gear, slots, xiMing: random() * 100 < xiChance };
}
