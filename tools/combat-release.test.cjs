const assert=require("node:assert/strict");
const {config:c,load,tables}=require("./config-fixture.cjs");
const {InventoryRules:I}=load("module/inventory/utils/InventoryRules.js");
const {ExpeditionRules:X}=load("module/expedition/utils/ExpeditionRules.js");
const {BattleRules:B}=load("module/skillBattle/utils/BattleRules.js");
const realm=load("module/skillBattle/realm/RealmCatalog.js");
const {BuildRules:F}=load("module/build/utils/BuildRules.js");
const {SkillBattleManager}=load("module/skillBattle/manager/SkillBattleManager.js");
const {ExpeditionRunManager:M}=load("module/expedition/manager/ExpeditionRunManager.js");
const C=load("module/skillBattle/utils/CombatConfig.js");
let checks=0;
function test(name,fn){fn();checks++;console.log("通过",name);}
const state=()=>X.start(c,733,"expedition_1000_733");
const clone=B.clone;
function memory(){
    const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test("真实配置包、六属性与整备药效",()=>{
    assert.deepEqual(C.RULES.player,{hp:240,mp:36,a:18,s:18,armor:6,speed:10});
    assert.equal(C.BASES.length,24);assert.equal(C.TRAITS.length,24);
    assert.equal(C.RULES.durabilityQuality.length,6);assert.equal(C.RULES.repairPrice.length,6);
    assert.equal(c.build.setup.potions.length,6);assert.ok(c.build.encounters.length>0);
    for(let id=101;id<=108;id++){
        assert.equal(tables.item.get(id),undefined);assert.equal(tables.equipment.get(id),undefined);
        assert(!tables.map_variant.getDataList().some(row=>row.item_id===id));
    }
    assert.equal(tables.item.get(110).name,"精锻青钢剑");assert.equal(tables.item.get(601).name,"青冥剑典");
    assert.equal(c.fixtures.find(f=>f.id===1).templateId,110);
    const itemIds=tables.item.getDataList().map(row=>row.id);
    assert.deepEqual(itemIds,[...itemIds].sort((a,b)=>a-b));
    assert.equal(c.templates.length,330);
    assert.equal(tables.item.get(1901).quality,1);
    assert.equal(tables.item.get(1937).quality,2);
    assert.equal(tables.item.get(1967).quality,3);
    assert.equal(tables.item.get(1991).quality,4);
    assert.equal(tables.item.get(2009).quality,5);
    assert.equal(tables.item.get(2027).quality,6);
});
test("六药单格单份与正确药效",()=>{
    for(let i=0;i<6;i++){const t=c.templates.find(t=>t.id===301+i);assert.equal(t.width*t.height,1);assert.equal(t.stack,1);}
    assert.deepEqual(C.POTIONS.map(p=>[p.hp,p.mp,p.shield]),[[90,0,0],[0,18,0],[150,0,0],[0,30,0],[45,9,0],[0,0,45]]);
});
test("初始整备按装备上限补满，后续换装和修理不补血蓝",()=>{
    for(let seed=1;seed<=48;seed++){
        let s=X.start(c,seed,"initial_"+seed);
        const initial=I.stats(c,s);
        assert.equal(s.hp,initial.hp);assert.equal(s.mp,initial.mp);
        s.hp=90;s.mp=4;
        const armor=I.createItem(c,1501,"new-armor",{space:"warehouse"},seed);
        s.items.push(armor);
        s=I.apply(c,s,I.equipmentPlan(c,s,armor.uid),1000).state;
        assert.equal(s.hp,90);assert.equal(s.mp,4);
        const weapon=s.items.find(i=>i.location.space==="weapon");
        weapon.durability=0;weapon.equipment.durability=0;
        const tool=s.items.find(i=>i.templateId===307);
        s=I.apply(c,s,{type:"repair",uid:tool.uid,from:tool.location,targetUid:weapon.uid},1000).state;
        assert.equal(s.hp,90);assert.equal(s.mp,4);
    }
});
test("全底材、六品质独立属性档位与特性池",()=>{
    for(const base of C.BASES)for(let q=1;q<=6;q++)for(let seed=1;seed<=16;seed++){
        const gear=C.rollItem(base.code,q,seed),[lo,hi]=C.WINDOWS[q-1];
        assert(gear.mainBand>=lo&&gear.mainBand<=hi);assert(gear.subBand>=lo&&gear.subBand<=hi);
        assert(C.TRAITS.some(t=>t.code===gear.trait.code&&t.slot===base.slot));assert(gear.subValue>0);
    }
});
test("零耐久同属性合并后减半、特性继续存在",()=>{
    const gear=C.rollItem("steelSword",6,4);gear.sub=gear.main;gear.mainValue=13;gear.subValue=5;gear.durability=0;
    assert.equal(C.statsFromItems([gear]).a,27);assert(C.activeTraits([gear])[gear.trait.code]);
});
test("三装备实例生成固定、换装及修理不重抽",()=>{
    let s=state();const t=c.templates.find(t=>t.kind==="armor");
    const armor=I.createItem(c,t.id,"armor",{space:"warehouse"},733);s.items.push(armor);
    const rolled=clone(armor.equipment);
    s=I.apply(c,s,I.equipmentPlan(c,s,armor.uid),1000).state;
    assert.deepEqual(I.item(s,"armor").equipment,rolled);
    const equipped=I.item(s,"armor");equipped.durability=1;equipped.equipment.durability=1;
    const tool=s.items.find(i=>i.templateId===307);
    s=I.apply(c,s,{type:"repair",uid:tool.uid,from:tool.location,targetUid:"armor"},1000).state;
    assert.equal(I.item(s,"armor").durability,13);
    assert.deepEqual({...I.item(s,"armor").equipment,durability:rolled.durability},rolled);
    assert.equal(I.item(s,tool.uid).location.space,"consumed");
});
test("愿力修理不足整笔回滚，出售所得进入同档账本",()=>{
    let s=state();s.wish=0;const weapon=s.items.find(i=>i.location.space==="weapon");weapon.durability=1;weapon.equipment.durability=1;
    const before=JSON.stringify(s);assert.throws(()=>I.apply(c,s,{type:"repairAll"},1000),/愿力不足/);assert.equal(JSON.stringify(s),before);
    const sold=s.items.find(i=>i.templateId===311),price=I.template(c,sold).recyclePrice;
    s=I.apply(c,s,{type:"sell",uid:sold.uid,from:sold.location},1000).state;assert.equal(s.wish,price);
    const cost=I.repairCost(s);assert(s.wish>=cost);
    s=I.apply(c,s,{type:"repairAll"},1000).state;assert.equal(s.wish,price-cost);assert.equal(I.repairCost(s),0);
});
test("探索流程只保留阶段与结束原因，旧技能操作不再存在",()=>{
    const s=F.start(c.build,733,"flow");
    assert.equal(s.phase,"ready");assert.deepEqual(s.battles,[]);
    const complete=F.apply(c.build,s,{type:"extract"},1000).state;
    assert.equal(complete.phase,"ended");assert.equal(complete.endReason,"complete");
    assert.throws(()=>F.apply(c.build,complete,{type:"abandon"},1000),/本局已结束/);
    assert.throws(()=>F.apply(c.build,s,{type:"choose"},1000),/不支持的探索操作/);
    assert.equal(typeof F.offer, "undefined");
});
test("借法台与悟道点改为参悟，不再进入技能三选一",()=>{
    const base=X.start(c,733,"insight");
    let s=X.apply(c,base,{type:"enter"},1000,733).state;
    const node=s.map.nodes.find(n=>n.kind==="insight");
    assert.ok(node);
    s=structuredClone(s);s.node=node.id;s.map.used=[];s.realm=null;
    const after=X.apply(c,s,{type:"insight"},1000,733).state;
    assert.equal(after.progress.insights,1);
    assert.equal(after.flow.phase,"ready");
    assert.ok(!("pending" in after.flow));
    assert.deepEqual(after.map.used,[node.id]);
    assert.throws(()=>X.apply(c,after,{type:"insight"},1000,733),/此处奖励不可用/);
});
test("新地图敌人按实时品级固定、掉落包含三部位且可重放",()=>{
    const a=X.apply(c,state(),{type:"enter"},1000,733).state,b=X.apply(c,state(),{type:"enter"},1000,733).state;
    assert.deepEqual(a,b);
    for(const n of a.map.nodes.filter(n=>["normal","elite","boss"].includes(n.kind))){
        const e=realm.ENEMIES.find(e=>e.name===n.name);
        assert.equal(e.rank,n.kind==="boss"?"boss":n.kind==="elite"?"elite":"normal");
    }
    assert(c.variants.some(v=>v.family==="armor"));assert(c.variants.some(v=>v.family==="accessory"));
});
test("旧版本存档必须清除后才能继续",()=>{
    const storage=memory(),original=JSON.stringify({version:4,runId:"old"});
    storage.setItem(M.key,original);
    const refused=new M(new SkillBattleManager(),storage,()=>1000,c);
    assert.match(refused.error,/必须清除/);
    assert.equal(storage.getItem(M.key),original);
    assert.equal(refused.archive,null);
});
test("整备、读档、完整命令回放与配置不匹配保留原文",()=>{
    const storage=memory(),m=new M(new SkillBattleManager(),storage,()=>1000,c);
    m.prepare(c,733);m.inventoryCommand({type:"enter"});
    const reloaded=new M(new SkillBattleManager(),storage,()=>1000,c);assert.equal(reloaded.error,"");assert.deepEqual(reloaded.archive,m.archive);
    const original=storage.getItem(M.key),other=clone(c);other.mapVersion+="changed";
    const refused=new M(new SkillBattleManager(),storage,()=>1000,other);assert(refused.error.includes("原文保留"));
    assert.equal(storage.getItem(M.key),original);
});
test("保存失败与过期预览不发布，其他标签页覆盖拒绝",()=>{
    const storage=memory(),manager=new SkillBattleManager(),m=new M(manager,storage,()=>1000,c);
    m.prepare(c,733);const before=JSON.stringify(m.archive),write=storage.setItem;
    storage.setItem=()=>{throw Error("磁盘满");};assert.throws(()=>m.inventoryCommand({type:"enter"}),/磁盘满/);
    assert.equal(JSON.stringify(m.archive),before);storage.setItem=write;
    const old=m.token;m.inventoryCommand({type:"enter"});assert.throws(()=>m.previewMove({type:"sortStorage",page:0},old),/过期/);
    storage.data.set(M.key,"external");assert.throws(()=>m.mapCommand({type:"debugEnemyBlocking",enabled:false}),/其他页面/);
});
test("实时开战写入节点次数，读档后重试不再视为首次",()=>{
    const storage=memory(),m=new M(new SkillBattleManager(),storage,()=>1000,c);
    m.prepare(c,733);m.inventoryCommand({type:"enter"});m.mapCommand({type:"debugEnemyBlocking",enabled:false});
    const route=(()=>{const s=m.inventory,target=s.map.nodes.find(n=>n.kind==="normal"),queue=[[s.node]],seen=new Set();
        while(queue.length){const p=queue.shift(),v=p[p.length-1];if(v===target.id)return p;seen.add(v);for(const [a,b]of s.map.edges){
            const n=a===v?b:b===v?a:null;if(n&&!seen.has(n))queue.push([...p,n]);}}})();
    for(const node of route.slice(1))m.mapCommand({type:"travel",node});
    const nodeId=m.inventory.node;
    const before=m.inventory.map.nodes.find(n=>n.id===nodeId);
    assert.equal(before.battleCount,undefined);
    const other=m.inventory.map.nodes.find(n=>n.kind==="normal"&&n.id!==nodeId);
    m.mapCommand({type:"realmFight"});
    assert.equal(m.inventory.map.nodes.find(n=>n.id===nodeId).battleCount,1);
    assert.equal(other.battleCount,undefined);
    assert.equal(m.inventory.realm.firstChallenge,true);
    assert.equal(typeof m.inventory.realm.templateId,"string");
    const mid=new M(new SkillBattleManager(),storage,()=>1000,c);
    assert.equal(mid.inventory.map.nodes.find(n=>n.id===nodeId).battleCount,1);
    assert.equal(mid.inventory.realm.firstChallenge,true);
    mid.mapCommand({type:"realmAct",action:{at:0,type:"retreat"}});
    mid.mapCommand({type:"realmSettle"});
    assert.equal(mid.inventory.realm,null);
    assert.equal(mid.inventory.map.nodes.find(n=>n.id===nodeId).battleCount,1);
    const restored=new M(new SkillBattleManager(),storage,()=>1000,c);
    assert.equal(restored.error,"");
    assert.equal(restored.inventory.map.nodes.find(n=>n.id===nodeId).battleCount,1);
    if(restored.inventory.phase==="active"){
        restored.mapCommand({type:"realmFight"});
        assert.equal(restored.inventory.realm.firstChallenge,false);
        assert.equal(restored.inventory.map.nodes.find(n=>n.id===nodeId).battleCount,2);
        restored.mapCommand({type:"realmSettle"});
    }
});
console.log(`正式客户端规则与事务：${checks} 组通过；装备生成2304次。`);
module.exports={checks};
