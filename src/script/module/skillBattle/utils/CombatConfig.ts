import { Tables } from "../../../config/schema";
import type { CombatStats, EquipmentInstance, EquipmentTrait, StatKey } from "../types/CombatTypes";

export const STAT_KEYS: StatKey[] = ["hp","mp","a","s","armor","speed"];
export const STAT_NAMES: Record<StatKey,string> = {hp:"生命",mp:"法力",a:"物攻",s:"精神",armor:"护甲",speed:"速度"};
export const QUALITY_NAMES = ["普通","优秀","精良","稀有","史诗","传说"];
export interface CombatRuleConfig {
    player: CombatStats;
    durabilityQuality: number[];
    repairPrice: number[];
}
export interface EquipmentBase { id: number; code: string; name: string; slot: number; main: StatKey; weight?: number; durability: number; }
export interface TraitTemplate { id: number; code: string; name: string; slot: number; text: string; p: number[][]; n?: number[][]; }
/**
 * 整备与物品面板沿用的基础数值。旧回合制战斗规则表删除后固定为常量：
 * 生命/物攻/护甲/速度与 realm_rule 裸装一致，法力与精神沿用整备面板的 36/18；
 * 耐久品质加成与愿力修复单价同样来自原规则参数，调整时与《符箓经济数值设定》同步。
 */
export const RULES: CombatRuleConfig = {
    player: { hp: 240, mp: 36, a: 18, s: 18, armor: 6, speed: 10 },
    durabilityQuality: [0, 4, 8, 12, 16, 20],
    repairPrice: [1, 1, 2, 2, 3, 4],
};
export let BASES: EquipmentBase[] = [];
export let TRAITS: TraitTemplate[] = [];
export let WINDOWS: number[][] = [];
export let MAIN: Record<string,number[][]> = {};
export let SUB: Record<string,number[][]> = {};
export let POTIONS: Array<{code:string; name:string; resource:number; hp:number; mp:number; shield:number}> = [];
export class CombatConfig {
    static load(t: Tables): void {
        BASES = t.equipment_base.getDataList().map(b=>({id:b.id,code:b.code,name:b.name,slot:b.slot,main:STAT_KEYS[b.main_stat-1],durability:b.durability}));
        MAIN = {}; SUB = {};
        for(const key of STAT_KEYS) {
            const rows=t.equipment_band.getDataList().filter(b=>b.stat===STAT_KEYS.indexOf(key)+1).sort((a,b)=>a.band-b.band);
            if(rows.length!==6)throw new Error("装备属性档位不完整");
            MAIN[key]=rows.map(b=>[b.main_min,b.main_max]);SUB[key]=rows.map(b=>[b.sub_min,b.sub_max]);
        }
        WINDOWS=t.equipment_quality.getDataList().sort((a,b)=>a.quality-b.quality).map(q=>[q.band_min,q.band_max]);
        TRAITS=t.equipment_trait.getDataList().map(tr=>{
            const rolls=t.equipment_trait_roll.getDataList().filter(r=>r.trait_id===tr.id).sort((a,b)=>a.quality-b.quality);
            if(rolls.length!==6)throw new Error("装备特性品质区间不完整");
            return {id:tr.id,code:tr.code,name:tr.name,slot:tr.slot,text:tr.description,p:rolls.map(r=>[r.p_min,r.p_max]),
                ...(rolls.some(r=>r.n_max>0)?{n:rolls.map(r=>[r.n_min,r.n_max])}:{})};
        });
        POTIONS=t.potion.getDataList().sort((a,b)=>a.id-b.id).map((p,i)=>({
            code:["hp","mp","hpPlus","mpPlus","dual","ward"][i],name:t.item.get(301+i)?.name || "",
            resource:p.resource,hp:[1,3].includes(p.resource)?p.amount:0,mp:p.resource===2?p.amount:p.secondary_amount,
            shield:p.resource===4?p.amount:0,
        }));
        if(TRAITS.length!==24 || BASES.length!==24 || POTIONS.length!==6 || WINDOWS.length!==6)throw new Error("装备与药效配置不完整");
    }
}
export function rng(seed:number):()=>number {
    let v=seed>>>0;
    return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296;};
}
export const integer=(random:()=>number,low:number,high:number)=>low+Math.floor(random()*(high-low+1));
export function rollItem(code:string,quality:number,seed:number,traitCode?:string):EquipmentInstance {
    const base=BASES.find(b=>b.code===code);
    if(!base || !Number.isInteger(quality) || quality<1 || quality>6)throw new Error("无效装备底材或品质");
    const random=rng(seed),tr=rng(seed^0x9e3779b9),[lo,hi]=WINDOWS[quality-1];
    const mainBand=integer(random,lo,hi),sub=STAT_KEYS[integer(random,0,5)],subBand=integer(random,lo,hi);
    const mainRange=MAIN[base.main][mainBand-1],subRange=SUB[sub][subBand-1];
    const mainValue=integer(random,mainRange[0],mainRange[1]),subValue=integer(random,subRange[0],subRange[1]);
    const pool=TRAITS.filter(t=>t.slot===base.slot),source=traitCode?pool.find(t=>t.code===traitCode):pool[integer(tr,0,pool.length-1)];
    if(!source)throw new Error("特性不属于该部位");
    const range=source.p[quality-1],trait:EquipmentTrait={code:source.code,name:source.name,p:integer(tr,range[0],range[1])};
    if(source.n){const nr=source.n[quality-1];trait.n=integer(tr,nr[0],nr[1]);}
    const maxDurability=base.durability+RULES.durabilityQuality[quality-1];
    return {code,name:base.name,slot:base.slot,quality,main:base.main,mainBand,mainValue,sub,subBand,subValue,trait,durability:maxDurability,maxDurability,kills:0};
}
export function statsFromItems(items:EquipmentInstance[],player:CombatStats=RULES.player):CombatStats {
    const stats={...player};
    for(const item of items){
        const contribution=Object.fromEntries(STAT_KEYS.map(k=>[k,0])) as CombatStats;
        contribution[item.main]+=item.mainValue;contribution[item.sub]+=item.subValue;
        for(const key of STAT_KEYS)stats[key]+=Math.round(contribution[key]*(item.durability>0?1:0.5));
    }
    return stats;
}
export function activeTraits(items:EquipmentInstance[]):Record<string,EquipmentTrait> {
    const result:Record<string,EquipmentTrait>={};
    for(const item of items){
        const trait={...item.trait,kills:item.kills},old=result[trait.code];
        if(!old || trait.p>old.p || trait.p===old.p&&(trait.n??0)<(old.n??0))result[trait.code]=trait;
    }
    return result;
}
export function traitDescription(item:EquipmentInstance):string {
    const source=TRAITS.find(t=>t.code===item.trait.code);
    return `${item.trait.name}：${(source?.text||"").replace(/P/g,String(item.trait.p)).replace(/N/g,String(item.trait.n??0))}`;
}
