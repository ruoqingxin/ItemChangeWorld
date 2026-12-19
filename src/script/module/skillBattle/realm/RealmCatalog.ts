/** 凡阶实时战斗目录。数值来自配置表，由 loadRealmCatalog 填入。 */
import {
    EEnemyTier, EEquipmentSlot, ERealmRace, ERealmStat, ETalismanElement, ETalismanRole, Tables,
} from "../../../config/schema";
import type { CultivatorGen, EnemyDef, EnemySkillDef, GearDef, GearInstance, GearSlot, StatName, Stats, TalismanDef, TalismanSlot, TraitDef } from "./RealmTypes";
import { emptyStats } from "./RealmTypes";

export interface RealmRule {
    version: string;
    /** 术法基准值 B：境界标准生命，不随装备与临时生命上限变化。 */
    spellBase: number;
    guardPercent: number;
    guardSeconds: number;
    drinkPercent: number;
    nurture: number;
}
export interface RealmSample {
    name: string;
    gear: Array<[string, string]>;
    slots: string[];
    panel: number[];
}

export let REALM_RULE: RealmRule = { version: "", spellBase: 0, guardPercent: 0, guardSeconds: 0, drinkPercent: 0, nurture: 0 };
export let NAKED: Stats = { hp: 0, atk: 0, armor: 0, speed: 0, spirit: 0, luck: 0 };
export let TRAITS: TraitDef[] = [];
export let GEAR: GearDef[] = [];
export let TALISMANS: TalismanDef[] = [];
export let ENEMIES: EnemyDef[] = [];
export let SAMPLES: RealmSample[] = [];
export let ENEMY_SKILLS: EnemySkillDef[] = [];
export let B003_SETS: string[][] = [];

const SLOT_NAME: Record<number, GearSlot> = {
    [EEquipmentSlot.weapon]: "weapon",
    [EEquipmentSlot.armor]: "armor",
    [EEquipmentSlot.accessory]: "trinket",
};
const STAT_NAME: Record<number, StatName> = {
    [ERealmStat.hp]: "hp", [ERealmStat.atk]: "atk", [ERealmStat.armor]: "armor",
    [ERealmStat.speed]: "speed", [ERealmStat.spirit]: "spirit", [ERealmStat.luck]: "luck",
};
const ELEMENT_NAME: Record<number, string> = {
    [ETalismanElement.metal]: "金", [ETalismanElement.wood]: "木", [ETalismanElement.water]: "水",
    [ETalismanElement.fire]: "火", [ETalismanElement.earth]: "土", [ETalismanElement.none]: "无",
};
const ROLE_NAME: Record<number, TalismanDef["role"]> = {
    [ETalismanRole.attack]: "攻伐", [ETalismanRole.heal]: "治愈", [ETalismanRole.guard]: "护身",
    [ETalismanRole.buff]: "增益", [ETalismanRole.debuff]: "减益", [ETalismanRole.special]: "特殊",
    [ETalismanRole.control]: "控制",
};
const RANK_NAME: Record<number, EnemyDef["rank"]> = {
    [EEnemyTier.normal]: "normal", [EEnemyTier.elite]: "elite", [EEnemyTier.boss]: "boss",
};
const RACE_NAME: Record<number, string> = {
    [ERealmRace.beast]: "野兽", [ERealmRace.monster]: "妖兽", [ERealmRace.cultivator]: "修士", [ERealmRace.plant]: "灵植",
};

const decimal = (value: number) => Number(value.toFixed(6));
const optional = (value: number) => {
    const number = decimal(value);
    return number === 0 ? undefined : number;
};
const byId = <T extends { id: number }>(rows: T[], label: string) => {
    const map = new Map<number, T>();
    for (const row of [...rows].sort((a, b) => a.id - b.id)) {
        if (map.has(row.id)) throw new Error(`${label}编号重复：${row.id}`);
        map.set(row.id, row);
    }
    return map;
};
const children = <T extends { sort: number }>(rows: T[], id: number, pick: (row: T) => number) =>
    rows.filter(row => pick(row) === id).sort((a, b) => a.sort - b.sort);

/** 从已导出的配置表装载实时战斗目录。重复调用会覆盖内存目录。 */
export function loadRealmCatalog(tables: Tables): void {
    const rule = tables.realm_rule.get(1);
    if (!rule || rule.version !== "V1.0.1") throw new Error("实时战斗规则版本无效");
    REALM_RULE = {
        version: rule.version, spellBase: rule.spell_base, guardPercent: rule.guard_percent, guardSeconds: rule.guard_seconds,
        drinkPercent: rule.drink_percent, nurture: rule.nurture,
    };
    NAKED = {
        hp: rule.player_hp, atk: rule.player_atk, armor: rule.player_armor,
        speed: rule.player_speed, spirit: rule.player_spirit, luck: rule.player_luck,
    };
    const traitRows = byId(tables.realm_trait.getDataList(), "实时特性");
    const gearRows = byId(tables.realm_gear.getDataList(), "实时装备");
    const talismanRows = byId(tables.realm_talisman.getDataList(), "实时符箓");
    const links = tables.realm_gear_trait.getDataList();
    TRAITS = [...traitRows.values()].map(row => ({
        id: row.code, name: row.name, slot: SLOT_NAME[row.slot],
    }));
    GEAR = [...gearRows.values()].map(row => ({
        id: row.code, name: row.name, slot: SLOT_NAME[row.slot],
        main: [STAT_NAME[row.main_stat], row.main_value],
        sub: [STAT_NAME[row.sub_stat], row.sub_value],
        traits: children(links, row.id, link => link.gear_id).map(link => {
            const trait = traitRows.get(link.trait_id);
            if (!trait) throw new Error(`装备特性引用无效：${link.id}`);
            return trait.code;
        }),
    }));
    const hits = tables.realm_talisman_hit.getDataList();
    TALISMANS = [...talismanRows.values()].map(row => {
        const segments = children(hits, row.id, hit => hit.talisman_id);
        const def: TalismanDef = {
            id: row.code, name: row.name, element: ELEMENT_NAME[row.element], role: ROLE_NAME[row.role],
            direct: row.direct === 1, kind: row.kind,
        };
        const amount = optional(row.amount), alt = optional(row.alt), delay = optional(row.delay);
        const duration = optional(row.duration), pierce = optional(row.pierce), shred = optional(row.shred), ratio = optional(row.ratio);
        if (amount !== undefined) def.amount = amount;
        if (alt !== undefined) def.alt = alt;
        if (delay !== undefined) def.delay = delay;
        if (row.ticks) def.ticks = row.ticks;
        if (duration !== undefined) def.duration = duration;
        if (row.stat) def.stat = STAT_NAME[row.stat] as TalismanDef["stat"];
        if (row.pay) def.pay = row.pay;
        if (pierce !== undefined) def.pierce = pierce;
        if (shred !== undefined) def.shred = shred;
        if (ratio !== undefined) def.ratio = ratio;
        if (row.cap) def.cap = row.cap;
        if (segments.length) def.hits = segments.map(hit => ({ delay: decimal(hit.delay), amount: decimal(hit.amount) }));
        return def;
    });
    const cultivators = byId(tables.realm_cultivator.getDataList(), "修士生成");
    const pools = tables.realm_cultivator_gear.getDataList();
    const slotRows = tables.realm_cultivator_slot.getDataList();
    const spellRows = tables.realm_cultivator_spell.getDataList();
    const cultivatorById = (id: number): CultivatorGen => {
        const row = cultivators.get(id);
        if (!row) throw new Error(`修士生成不存在：${id}`);
        const gearOf = (slot: EEquipmentSlot) => pools
            .filter(item => item.cultivator_id === id && item.slot === slot)
            .sort((a, b) => a.id - b.id)
            .map(item => {
                const gear = gearRows.get(item.gear_id);
                if (!gear) throw new Error(`修士装备引用无效：${item.id}`);
                return gear.code;
            });
        return {
            weapon: row.weapon, armor: row.armor, trinket: row.trinket,
            weapons: gearOf(EEquipmentSlot.weapon), armors: gearOf(EEquipmentSlot.armor), trinkets: gearOf(EEquipmentSlot.accessory),
            durability: [row.dur_min, row.dur_max],
            slots: children(slotRows, id, item => item.cultivator_id).map(slot => ({
                options: children(spellRows, slot.id, item => item.slot_id).map(spell => {
                    const talisman = talismanRows.get(spell.talisman_id);
                    if (!talisman) throw new Error(`修士符箓引用无效：${spell.id}`);
                    return talisman.code;
                }),
                count: [slot.count_min, slot.count_max] as [number, number],
                chance: slot.chance, core: slot.core === 1,
            })),
            ...(row.trial ? { trial: true } : {}),
        };
    };
    ENEMIES = tables.realm_enemy.getDataList().sort((a, b) => a.id - b.id).map(row => ({
        id: row.code, name: row.name, rank: RANK_NAME[row.rank], race: RACE_NAME[row.race],
        base: { hp: row.hp, atk: row.atk, armor: row.armor, speed: row.speed, spirit: row.spirit, luck: 0 },
        wear: row.wear,
        ...(row.cultivator_id ? { cultivator: cultivatorById(row.cultivator_id) } : {}),
    }));
    const sampleGear = tables.realm_sample_gear.getDataList();
    const sampleSpell = tables.realm_sample_spell.getDataList();
    SAMPLES = tables.realm_sample.getDataList().sort((a, b) => a.id - b.id).map(row => ({
        name: row.name,
        gear: children(sampleGear, row.id, item => item.sample_id).map(item => {
            const gear = gearRows.get(item.gear_id), trait = traitRows.get(item.trait_id);
            if (!gear || !trait) throw new Error(`演武样本装备无效：${item.id}`);
            return [gear.code, trait.code] as [string, string];
        }),
        slots: children(sampleSpell, row.id, item => item.sample_id).map(item => {
            const talisman = talismanRows.get(item.talisman_id);
            if (!talisman) throw new Error(`演武样本符箓无效：${item.id}`);
            return talisman.code;
        }),
        panel: [row.hp, row.atk, row.armor, row.speed, row.spirit, row.luck],
    }));
    const boss = tables.realm_boss_spell.getDataList();
    const setNos = [...new Set(boss.map(row => row.set_no))].sort((a, b) => a - b);
    B003_SETS = setNos.map(setNo => boss.filter(row => row.set_no === setNo).sort((a, b) => a.sort - b.sort).map(row => {
        const talisman = talismanRows.get(row.talisman_id);
        if (!talisman) throw new Error(`首领符匣引用无效：${row.id}`);
        return talisman.code;
    }));
    ENEMY_SKILLS = tables.realm_enemy_skill.getDataList().sort((a, b) => a.id - b.id).map(row => ({
        enemyCode: row.enemy_code, skill: row.skill, name: row.name, sealTier: row.seal_tier, stealTo: row.steal_to || "",
    }));
    if (TRAITS.length !== 24 || GEAR.length !== 24 || TALISMANS.length !== 138 || ENEMIES.length !== 18 ||
        SAMPLES.length !== 6 || B003_SETS.length !== 3 || ENEMY_SKILLS.length === 0 ||
        TALISMANS.some(row => !row.id) || GEAR.some(row => row.traits.length !== 4) ||
        ENEMY_SKILLS.some(row => ![0, 1, 2].includes(row.sealTier))) throw new Error("实时战斗配置不完整");
}

export const gearById = (id: string): GearDef => {
    const row = GEAR.find(item => item.id === id);
    if (!row) throw new Error(`未知装备 ${id}`);
    return row;
};
export const traitById = (id: string): TraitDef => {
    const row = TRAITS.find(item => item.id === id);
    if (!row) throw new Error(`未知特性 ${id}`);
    return row;
};
export const talismanById = (id: string): TalismanDef => {
    const row = TALISMANS.find(item => item.id === id);
    if (!row) throw new Error(`未知符箓 ${id}`);
    return row;
};
export const enemySkillOf = (enemyCode: string, skill: string): EnemySkillDef | undefined => {
    return ENEMY_SKILLS.find(item => item.enemyCode === enemyCode && item.skill === skill);
};
export const enemySkillsOf = (enemyCode: string): EnemySkillDef[] => {
    return ENEMY_SKILLS.filter(item => item.enemyCode === enemyCode);
};
export const enemyById = (id: string): EnemyDef => {
    const row = ENEMIES.find(item => item.id === id);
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
