const assert=require("node:assert/strict");
const {load,config:c}=require("./config-fixture.cjs");
const {InventoryRules:I}=load("module/inventory/utils/InventoryRules.js");
const {ExpeditionRules:R}=load("module/expedition/utils/ExpeditionRules.js");
const {ExpeditionRunManager:Session}=load("module/expedition/manager/ExpeditionRunManager.js");
const {SkillBattleManager:BattleManager}=load("module/skillBattle/manager/SkillBattleManager.js");
const {InventoryTransferUtils:Transfer}=load("module/inventory/utils/InventoryTransferUtils.js");
let groups=0;
const test=(name,fn)=>{fn();groups++;console.log("通过 "+name);};
const start=(seed=17)=>R.start(c,seed,"inventory-map");
const enter=s=>R.apply(c,s,{type:"enter"},1000,17).state;
const move=(s,item,to)=>I.apply(c,s,{type:"move",move:{uid:item.uid,from:item.location,to}},1000).state;
// 起始整备里的仓库补给可出售换愿力，供符箓售价改为非零后的购买用例使用。
const sellWarehouse=(session)=>{for(const item of session.inventory.items.filter(i=>i.location.space==="warehouse"))
    session.inventoryCommand({type:"sell",uid:item.uid,from:item.location});};
test("确认重新开始一次替换整备和探索进度，保留其他设置并可重放",()=>{
    const saved=new Map([["other-setting","keep"]]);let at=1000,writes=0;
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>{writes++;saved.set(k,v);},
        removeItem:()=>{throw Error("重新开始不应先删除原档");}};
    const session=new Session(new BattleManager(),storage,()=>at,c);
    session.prepare(c,17);
    const template=c.templates.find(t=>t.kind==="material"&&t.width===1&&t.height===1);
    session.buyMarketGoods(1,[{id:1,itemId:template.id,price:0,limitCount:1,enabled:true}],
        {space:"bag",x:1,y:0,rotated:false});
    const bought=session.inventory.items.find(i=>i.uid.includes(":market:"));
    session.sellMarketItem(bought.uid,bought.location);
    assert.ok(session.inventory.marketPurchases.length);
    assert.ok(session.inventory.wish>0);
    const before=session.archive;
    at=2000;session.restartConfirmed(c,19);
    assert.equal(writes,4);
    assert.notEqual(session.archive.runId,before.runId);
    assert.deepEqual(session.inventory,R.start(c,19,session.archive.runId));
    assert.deepEqual(session.archive.commands,[]);
    assert.equal(saved.get("other-setting"),"keep");
    session.inventoryCommand({type:"enter"});
    assert.equal(session.inventory.phase,"active");
    at=3000;session.restartConfirmed(c,23);
    assert.equal(session.inventory.phase,"preparation");
    assert.deepEqual(new Session(new BattleManager(),storage,()=>at,c).archive,session.archive);
});
test("重新开始写失败或跨页更新时保留原档和内存，重试只生成一次",()=>{
    const saved=new Map();let fail=false,writes=0;
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>{
        if(fail)throw Error("模拟写失败");writes++;saved.set(k,v);
    },removeItem:()=>{throw Error("不应删除");}};
    const session=new Session(new BattleManager(),storage,()=>1000,c);
    session.prepare(c,17);
    const raw=saved.get(Session.key),before=session.archive;
    fail=true;assert.throws(()=>session.restartConfirmed(c,19),/写失败/);
    assert.equal(saved.get(Session.key),raw);assert.deepEqual(session.archive,before);
    fail=false;saved.set(Session.key,"其他页面已写入");
    assert.throws(()=>session.restartConfirmed(c,19),/其他页面/);
    assert.equal(saved.get(Session.key),"其他页面已写入");assert.deepEqual(session.archive,before);
    saved.set(Session.key,raw);session.restartConfirmed(c,19);
    assert.equal(writes,2);assert.equal(session.archive.seed,19);
});
test("损坏存档只能确认后重新开始，失败保持原文和错误",()=>{
    let raw="{broken-save",fail=true;
    const storage={getItem:()=>raw,setItem:(k,v)=>{if(fail)throw Error("模拟写失败");raw=v;},
        removeItem:()=>{throw Error("不应删除");}};
    const session=new Session(new BattleManager(),storage,()=>1000,c);
    const error=session.error;
    assert.ok(error);assert.equal(session.inventory,null);
    assert.throws(()=>session.prepare(c,17));
    assert.throws(()=>session.restartConfirmed(c,17),/写失败/);
    assert.equal(raw,"{broken-save");assert.equal(session.error,error);assert.equal(session.inventory,null);
    fail=false;session.restartConfirmed(c,17);
    assert.equal(session.error,"");assert.equal(session.inventory.phase,"preparation");
    assert.deepEqual(new Session(new BattleManager(),storage,()=>1000,c).archive,session.archive);
});
test("当前页整理保留其他页、携带物品，重复整理位置稳定",()=>{
    const s=start(),outside=s.items.filter(i=>i.location.space==="warehouse");
    s.warehouseLayout=I.warehousePlacements(c,s);
    const first=s.warehouseLayout.find(p=>p.uid===outside[0].uid);
    first.x=7;first.y=6;
    const other=s.warehouseLayout.find(p=>p.uid===outside[1].uid);other.page=1;
    const before=structuredClone(s),result=I.apply(c,s,{type:"sortStorage",page:0},1000).state;
    assert.deepEqual(s,before);assert.equal(result.revision,s.revision+1);
    assert.deepEqual(result.items,s.items);
    assert.deepEqual(result.warehouseLayout.find(p=>p.uid===other.uid),other);
    assert.ok(!I.same(result.warehouseLayout,s.warehouseLayout));
    assert.deepEqual(I.sortedStorage(c,result,0),result.warehouseLayout);
    assert.throws(()=>I.apply(c,s,{type:"sortStorage",page:7},1000),/页码/);
});
test("局内整理保留未知物位置和来源进度，不解锁其他来源",()=>{
    const s=enter(start()),node=s.node,t=c.templates.find(t=>t.kind==="material"&&t.width===1&&t.height===1);
    const known={uid:"sort-known",templateId:t.id,durability:null,location:{space:"source",node}},
        unknown={...known,uid:"sort-unknown"};
    s.items.push(known);s.map.sources.push({node,entries:[known,unknown],opened:true,revealed:1,progressMs:120});
    s.interactionSource=node;s.sourceLayouts.push({node,slots:I.sourcePlacements(c,s)});
    s.sourceLayouts[0].slots.find(p=>p.uid===known.uid).x=7;
    const before=structuredClone(s),result=I.apply(c,s,{type:"sortStorage",page:0},1000).state;
    assert.deepEqual(result.map.sources,before.map.sources);
    assert.deepEqual(result.sourceLayouts[0].slots.find(p=>p.uid===unknown.uid),
        before.sourceLayouts[0].slots.find(p=>p.uid===unknown.uid));
    assert.equal(result.items.some(i=>i.uid===unknown.uid),false);
    assert.deepEqual(result.items,s.items);assert.deepEqual(s,before);
    s.interactionSource=null;assert.throws(()=>I.apply(c,s,{type:"sortStorage",page:0},1000),/交互仓库/);
    assert.throws(()=>I.apply(c,before,{type:"sortStorage",page:0},before.deadlineAt),/截止/);
});
test("整理一次保存与完整重放，写失败及过期修订不改档",()=>{
    const saved=new Map();let fail=false,writes=0;
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>{
        if(fail)throw new Error("模拟写失败");writes++;saved.set(k,v);
    },removeItem:k=>saved.delete(k)};
    const restore=()=>new Session(new BattleManager(),storage,()=>1000,c),session=restore();
    session.prepare(c,17);
    const before=session.archive,raw=saved.get(Session.key),token=session.token,cmd={type:"sortStorage",page:0};
    fail=true;assert.throws(()=>session.inventoryCommand(cmd,token),/写失败/);
    assert.deepEqual(session.archive,before);assert.equal(saved.get(Session.key),raw);
    fail=false;session.inventoryCommand(cmd,token);assert.equal(writes,2);
    assert.equal(session.inventory.revision,before.state.revision+1);
    assert.deepEqual(restore().archive,session.archive);
    assert.throws(()=>session.inventoryCommand(cmd,token),/过期/);
});
test("整批收取只处理当前页，空间不足保留原物且不动装备药匣",()=>{
    const s=start(),t=c.templates.find(t=>t.kind==="material"&&t.width===1&&t.height===1);
    for(let i=0;i<24;i++)s.items.push({uid:"bulk-"+i,templateId:t.id,durability:null,location:{space:"warehouse"}});
    s.warehouseLayout=I.warehousePlacements(c,s);
    s.warehouseLayout.find(p=>p.uid==="bulk-23").page=1;
    const before=structuredClone(s),plan=Transfer.plan(c,s,true,0);
    assert.ok(plan.moved>0);assert.ok(plan.remaining>0);assert.match(plan.reason,/不足/);
    assert.deepEqual(s,before);
    const result=I.apply(c,s,plan.command,1000).state;
    assert.equal(result.revision,s.revision+1);
    assert.equal(I.item(result,"bulk-23").location.space,"warehouse");
    assert.equal(result.items.length,s.items.length);
    for(const space of ["weapon","container","safe","battle"])
        assert.deepEqual(result.items.filter(i=>i.location.space===space),s.items.filter(i=>i.location.space===space));
    I.validate(c,result);
    const returned=Transfer.plan(c,result,false,0),restored=I.apply(c,result,returned.command,1000).state;
    assert.equal(restored.items.filter(i=>i.location.space==="bag").length,0);
    assert.equal(restored.items.length,s.items.length);
});
test("整批移动校验负重、未装备背包与空清单",()=>{
    const s=start();
    const config=structuredClone(c);
    config.weight.base=1;
    I.template(config,s.items.find(i=>i.location.space==="container")).weightLimit=I.weight(c,s).current-1;
    // 仅为本组测试把可用承重压到当前重量，不改正式配置。
    const plan=Transfer.plan(config,s,true,0);
    assert.equal(plan.command,null);assert.ok(plan.remaining>0);assert.match(plan.reason,/负重/);
    const removed=I.apply(c,s,I.containerPlan(c,s,null),1000).state;
    assert.equal(Transfer.plan(c,removed,true,0).command,null);
    assert.equal(Transfer.plan(c,removed,false,0).command,null);
    assert.throws(()=>I.apply(c,s,{type:"moveBatch",moves:[]},1000),/清单/);
    const bag=s.items.find(i=>i.location.space==="bag");
    const m={uid:bag.uid,from:bag.location,to:{space:"warehouse"}};
    assert.throws(()=>I.apply(c,s,{type:"moveBatch",moves:[m,m]},1000),/清单/);
    assert.throws(()=>I.apply(c,s,{type:"moveBatch",moves:[{...m,from:{space:"battle"}}]},1000),/同向/);
});
test("整批移动一次写入和重放，保存失败及过期修订保持原档",()=>{
    const saved=new Map();let fail=false,writes=0;
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>{
        if(fail)throw new Error("模拟写失败");writes++;saved.set(k,v);
    },removeItem:k=>saved.delete(k)};
    const session=new Session(new BattleManager(),storage,()=>1000,c);
    session.prepare(c,17);
    const plan=Transfer.plan(c,session.inventory,true,0),before=session.archive,raw=saved.get(Session.key),token=session.token;
    session.previewMove(plan.command,token);
    assert.equal(writes,1);assert.deepEqual(session.archive,before);
    fail=true;assert.throws(()=>session.inventoryCommand(plan.command,token),/写失败/);
    assert.deepEqual(session.archive,before);assert.equal(saved.get(Session.key),raw);
    fail=false;session.inventoryCommand(plan.command,token);
    assert.equal(writes,2);assert.equal(session.archive.commands.length,1);
    assert.equal(session.inventory.revision,before.state.revision+1);
    const committed=session.archive;
    assert.throws(()=>session.inventoryCommand(plan.command,token),/过期/);
    assert.deepEqual(session.archive,committed);
    assert.deepEqual(new Session(new BattleManager(),storage,()=>1000,c).archive,committed);
    const invalid=structuredClone(plan.command);
    const moves=invalid.type==="reflowBag"?invalid.action.moves:invalid.moves;
    moves.at(-1).to={space:"bag",x:100,y:100,rotated:false};
    assert.throws(()=>I.apply(c,before.state,invalid,1000),/边界/);
    assert.deepEqual(session.archive,committed);
});
test("来源整批收取不揭示未知物，整批放回保留未知物占格",()=>{
    const s=enter(start()),node=s.node,t=c.templates.find(t=>t.kind==="material"&&t.width===1&&t.height===1);
    const known={uid:"bulk-known",templateId:t.id,durability:null,location:{space:"source",node}};
    const unknown={...known,uid:"bulk-unknown"};
    s.items.push(known);
    s.map.sources.push({node,entries:[known,unknown],opened:true,revealed:1,progressMs:0});
    s.interactionSource=node;
    s.sourceLayouts.push({node,slots:I.sourcePlacements(c,s)});
    const unknownSlot=structuredClone(s.sourceLayouts[0].slots.find(p=>p.uid===unknown.uid));
    const picked=Transfer.plan(c,s,true,0);
    assert.equal(picked.moved,1);
    const next=I.apply(c,s,picked.command,1000).state;
    assert.equal(next.items.some(i=>i.uid===unknown.uid),false);
    assert.deepEqual(next.sourceLayouts[0].slots.find(p=>p.uid===unknown.uid),unknownSlot);
    const stored=Transfer.plan(c,next,false,0),after=I.apply(c,next,stored.command,1000).state;
    assert.equal(after.items.filter(i=>i.location.space==="bag").length,0);
    assert.deepEqual(after.sourceLayouts[0].slots.find(p=>p.uid===unknown.uid),unknownSlot);
    assert.throws(()=>I.apply(c,s,picked.command,s.deadlineAt),/截止/);
});
test("归真匣四种规格的边界、碰撞、禁入与存档重放",()=>{
    assert.deepEqual([c.spaces.safeWidth,c.spaces.safeHeight],[2,1]);
    for(const [width,height] of [[2,1],[2,2],[3,2],[3,3]]){
        const config=structuredClone(c);
        config.spaces.safeWidth=width;config.spaces.safeHeight=height;
        const saved=new Map(),storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
        const restore=()=>new Session(new BattleManager(),storage,()=>1000,config);
        const session=restore();session.prepare(config,17);
        const potion=session.inventory.items.find(i=>I.template(config,i).kind==="hp");
        const to={space:"safe",x:width-1,y:height-1,rotated:false};
        session.inventoryCommand({type:"move",move:{uid:potion.uid,from:potion.location,to}});
        assert.deepEqual(I.item(session.inventory,potion.uid).location,to);
        assert.deepEqual(restore().archive,session.archive);
        const other=session.inventory.items.find(i=>I.template(config,i).kind==="mp");
        const archive=session.archive;
        assert.throws(()=>I.apply(config,session.inventory,{type:"move",move:{uid:other.uid,from:other.location,to}},1000),/相交/);
        assert.throws(()=>I.apply(config,session.inventory,{type:"move",move:{uid:other.uid,from:other.location,
            to:{space:"safe",x:width,y:0,rotated:false}}},1000),/越界|尺寸|网格/);
        assert.throws(()=>I.apply(config,session.inventory,{type:"equipEquipment",slot:"weapon",uid:null,oldTo:to},1000));
        assert.deepEqual(session.archive,archive);
    }
    for(const [width,height] of [[1,2],[1,1],[2,3],[4,2]]){
        const config=structuredClone(c);config.spaces.safeWidth=width;config.spaces.safeHeight=height;
        assert.throws(()=>I.validateConfig(config),/三空间配置无效/);
    }
});
test("八列背包保留六档总容量，末行禁放与原档重放",()=>{
    for(const id of [1201,1203,1205,1207,1209,1211]){
        const config=structuredClone(c);
        config.fixtures.find(f=>f.templateId===1201).templateId=id;
        const saved=new Map(),storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
        const restore=()=>new Session(new BattleManager(),storage,()=>1000,config);
        let session=restore();session.prepare(config,17);
        const original=session.archive,raw=saved.get(Session.key);
        const projection=I.bagProjection(config,session.inventory),capacity=I.bagCapacity(config,session.inventory);
        assert.equal(projection.overflow.length,0);assert.equal(saved.get(Session.key),raw);
        assert.deepEqual(session.archive,original);
        assert.deepEqual(I.size(config,projection.state,"bag"),[8,Math.ceil(capacity/8)]);
        const item=projection.state.items.find(i=>i.templateId===309);
        const to={space:"bag",x:(capacity-1)%8,y:Math.floor((capacity-1)/8),rotated:false};
        const command={type:"reflowBag",action:{type:"move",move:{uid:item.uid,from:item.location,to}}};
        session.inventoryCommand(command);
        assert.equal(I.bagCapacity(config,session.inventory),capacity);
        assert.deepEqual(I.item(session.inventory,item.uid).location,to);
        assert.equal(session.inventory.bagColumns,8);
        session=restore();assert.equal(session.error,"");assert.deepEqual(session.inventory.bagColumns,8);
        assert.deepEqual(session.archive.commands.at(-1).command,command);
        const before=session.archive;
        if(capacity%8)assert.throws(()=>I.apply(config,session.inventory,{type:"move",move:{
            uid:item.uid,from:to,to:{space:"bag",x:capacity%8,y:Math.floor(capacity/8),rotated:false}}},1000),/末行/);
        assert.throws(()=>I.apply(config,session.inventory,{type:"reflowBag",action:{type:"enter"}},1000),/整理一并提交/);
        assert.deepEqual(session.archive,before);
    }
});
test("八列多格碰撞、旋转、换包与无法重排时保留原物",()=>{
    let s=start();
    const item=s.items.find(i=>i.templateId===309);
    const p=I.bagProjection(c,s);
    const mixed={uid:"wide",templateId:906,durability:null,location:{space:"warehouse"}};
    p.state.items.push(mixed);
    let arranged=I.apply(c,p.state,{type:"move",move:{uid:item.uid,from:item.location,
        to:{space:"bag",x:7,y:0,rotated:false}}},1000).state;
    assert.throws(()=>I.apply(c,arranged,{type:"move",move:{uid:mixed.uid,from:mixed.location,
        to:{space:"bag",x:7,y:0,rotated:true}}},1000),/边界/);
    arranged=I.apply(c,arranged,{type:"move",move:{uid:mixed.uid,from:mixed.location,
        to:{space:"bag",x:2,y:1,rotated:true}}},1000).state;
    assert.deepEqual(I.dimensions(I.template(c,mixed),I.item(arranged,mixed.uid).location),[2,1]);
    assert.throws(()=>I.apply(c,arranged,{type:"move",move:{uid:item.uid,from:I.item(arranged,item.uid).location,
        to:{space:"bag",x:3,y:1,rotated:false}}},1000),/相交/);
    const plan=I.containerPlan(c,arranged,null),removed=I.apply(c,arranged,plan,1000).state;
    assert.equal(removed.items.filter(i=>i.location.space==="bag").length,0);
    s.items.filter(i=>i.location.space==="bag").forEach(i=>i.location={space:"warehouse"});
    for(let i=0;i<2;i++)s.items.push(I.createItem(c,110,"packed-weapon-"+i,
        {space:"bag",x:i*2,y:0,rotated:false},17));
    I.validate(c,s);
    const before=structuredClone(s),projection=I.bagProjection(c,s);
    assert.equal(projection.overflow.length,1);assert.deepEqual(s,before);
    assert.throws(()=>I.apply(c,s,{type:"reflowBag",action:{type:"arrangeWarehouse",uid:item.uid,
        from:item.location,to:{page:0,x:3,y:3,rotated:false}}},1000),/先取出/);
    const overflow=I.item(s,projection.overflow[0]);
    s=I.apply(c,s,{type:"move",move:{uid:overflow.uid,from:overflow.location,to:{space:"warehouse"}}},1000).state;
    assert.equal(I.bagProjection(c,s).overflow.length,0);assert.equal(s.items.length,before.items.length);
});
test("八列整理和移动同笔保存，写失败、碰撞与过期均不发布",()=>{
    const saved=new Map();let fail=false;
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>{
        if(fail)throw new Error("模拟写失败");saved.set(k,v);
    },removeItem:k=>saved.delete(k)};
    const session=new Session(new BattleManager(),storage,()=>1000,c);session.prepare(c,17);
    const projected=I.bagProjection(c,session.inventory).state;
    const item=projected.items.find(i=>i.templateId===309),token=session.token;
    const command={type:"reflowBag",action:{type:"move",move:{uid:item.uid,from:item.location,
        to:{space:"bag",x:1,y:0,rotated:false}}}};
    const before=session.archive,raw=saved.get(Session.key);
    session.previewMove(command,token);
    assert.deepEqual(session.archive,before);assert.equal(saved.get(Session.key),raw);
    fail=true;assert.throws(()=>session.inventoryCommand(command,token),/写失败/);
    assert.deepEqual(session.archive,before);assert.equal(saved.get(Session.key),raw);
    fail=false;
    assert.throws(()=>session.inventoryCommand({...command,action:{...command.action,move:{...command.action.move,
        to:{space:"bag",x:0,y:0,rotated:false}}}},token),/相交/);
    assert.deepEqual(session.archive,before);assert.equal(saved.get(Session.key),raw);
    session.inventoryCommand(command,token);
    assert.equal(session.inventory.bagColumns,8);
    assert.equal(session.inventory.revision,before.state.revision+1);
    assert.equal(session.archive.commands.length,before.commands.length+1);
    const committed=session.archive,committedRaw=saved.get(Session.key);
    assert.throws(()=>session.inventoryCommand(command,token),/过期|修订/);
    assert.deepEqual(session.archive,committed);assert.equal(saved.get(Session.key),committedRaw);
    assert.deepEqual(new Session(new BattleManager(),storage,()=>1000,c).archive,committed);
});
test("网格碰撞、越界、归真匣限制与失败原子性",()=>{
    const s=start(),p=s.items.find(i=>I.template(c,i).kind==="hp"),before=structuredClone(s);
    assert.throws(()=>move(s,p,{space:"battle",x:1,y:0,rotated:false}),/相交/);
    assert.throws(()=>move(s,p,{space:"safe",x:2,y:0,rotated:false}),/越界|尺寸|网格/);
    const w=s.items.find(i=>i.location.space==="weapon");
    assert.throws(()=>I.apply(c,s,{type:"equipEquipment",slot:"weapon",uid:null,oldTo:{space:"safe",x:0,y:0,rotated:false}},1000));
    assert.deepEqual(s,before);
    const safe=move(s,p,{space:"safe",x:0,y:0,rotated:false});
    assert.equal(I.item(safe,p.uid).location.space,"safe");
});
test("仓库定点排列、旋转与换包内容完整性",()=>{
    const s=start(),weapon=s.items.find(i=>i.location.space==="weapon");
    const u=I.apply(c,s,{type:"equipEquipment",slot:"weapon",uid:null,oldTo:{space:"warehouse"}},1000).state;
    const a=I.apply(c,u,{type:"arrangeWarehouse",uid:weapon.uid,from:{space:"warehouse"},
        to:{page:0,x:3,y:3,rotated:true}},1000).state;
    assert.deepEqual(I.warehousePlacements(c,a).find(p=>p.uid===weapon.uid),
        {uid:weapon.uid,page:0,x:3,y:3,rotated:true});
    const plan=I.containerPlan(c,s,null);
    assert.equal(plan.contents.length,s.items.filter(i=>i.location.space==="bag").length);
    assert.throws(()=>I.apply(c,s,{...plan,contents:[]},1000));
    const removed=I.apply(c,s,plan,1000).state;
    assert.equal(removed.items.filter(i=>["bag","container"].includes(i.location.space)).length,0);
});
test("来源仓库为未揭示物品预留位置",()=>{
    const s=enter(start()),node=s.node;
    const t=c.templates.find(t=>t.kind==="material");
    const unknown={uid:"unknown",templateId:t.id,location:{space:"source",node},durability:null};
    s.map.sources.push({node,entries:[unknown],opened:true,revealed:0,progressMs:0});
    const slots=I.sourcePlacements(c,s,node);
    assert.ok(slots.some(p=>p.uid==="unknown"));
    const p=s.items.find(i=>I.template(c,i).kind==="hp");
    s.interactionSource=node;s.sourceLayouts=[{node,slots}];
    const reserved=slots[0],before=structuredClone(s);
    assert.throws(()=>move(s,p,{space:"source",node,x:reserved.x,y:reserved.y,rotated:false}),/相交/);
    assert.deepEqual(s,before);
});
test("承重限制、修补与体力药按实际实例消费",()=>{
    const s=enter(start()),tool=s.items.find(i=>I.template(c,i).kind==="repair");
    const weapon=s.items.find(i=>i.location.space==="weapon");weapon.durability=weapon.equipment.durability=1;
    const repaired=I.apply(c,s,{type:"use",uid:tool.uid,from:tool.location},1000).state;
    assert.equal(I.item(repaired,tool.uid).location.space,"consumed");
    assert.equal(repaired.items.find(i=>i.location.space==="weapon").durability,13);
    const prep=start(),stamina=prep.items.find(i=>I.template(c,i).kind==="stamina");
    const carrying=move(prep,stamina,{space:"bag",x:1,y:0,rotated:false}),active=enter(carrying);
    active.stamina=1;
    const used=I.apply(c,active,{type:"use",uid:stamina.uid,from:I.item(active,stamina.uid).location},1000).state;
    assert.ok(used.stamina>1);assert.equal(I.item(used,stamina.uid).location.space,"consumed");
    const heavy=structuredClone(active);heavy.items.push({...stamina,uid:"heavy",location:{space:"bag",x:2,y:0,rotated:false}});
    const limited=structuredClone(c);limited.weight.base=1;
    limited.templates.filter(t=>t.kind==="container").forEach(t=>t.weightLimit=1);
    assert.throws(()=>I.validate(limited,heavy),/负重/);
});
test("三部位装备逐件耐久上限与两档修理有效",()=>{
    for(const t of c.templates.filter(t=>I.isEquipment(t.kind))){
        let s=start();
        const item=I.createItem(c,t.id,"new-equipment",{space:"warehouse"},17);
        s.items.push(item);
        s=I.apply(c,s,{type:"equipEquipment",slot:t.kind,uid:item.uid,from:item.location,oldTo:{space:"warehouse"}},1000).state;
        assert.deepEqual(I.carry(c,s).equipment.find(g=>g.itemUid===item.uid).instance,item.equipment);
        s=enter(s);I.item(s,item.uid).durability=I.item(s,item.uid).equipment.durability=1;
        const tool=s.items.find(i=>i.templateId===307);
        s=I.apply(c,s,{type:"repair",uid:tool.uid,from:tool.location,targetUid:item.uid},1000).state;
        assert.equal(I.item(s,item.uid).durability,13);
        const full={uid:"full-repair",templateId:308,durability:null,location:{space:"bag",x:1,y:0,rotated:false}};
        s.items.push(full);
        s=I.apply(c,s,{type:"repair",uid:full.uid,from:full.location,targetUid:item.uid},1000).state;
        assert.equal(I.item(s,item.uid).durability,t.weaponDurability);
        const unused={...full,uid:"unused"};s.items.push(unused);
        const before=structuredClone(s);
        assert.throws(()=>I.apply(c,s,{type:"repair",uid:unused.uid,from:unused.location,targetUid:item.uid},1000),/已满/);
        assert.deepEqual(s,before);
        I.item(s,item.uid).durability=t.weaponDurability+1;
        assert.throws(()=>I.validate(c,s),/实际耐久/);
    }
});
test("单格药品仅占一格，移出和消费不留下虚假占位",()=>{
    const config=structuredClone(c);
    config.fixtures.find(f=>f.templateId===301).templateId=303;
    config.fixtures.find(f=>f.templateId===303).count=1;
    config.fixtures.find(f=>f.templateId===302).templateId=304;
    config.fixtures.find(f=>f.templateId===304).count=1;
    let s=R.start(config,17,"wide-potion");
    const item=s.items.find(i=>i.templateId===303);
    assert.deepEqual(item.location,{space:"battle",x:0,y:0,rotated:false});
    assert.deepEqual(s.items.find(i=>i.templateId===304).location,{space:"battle",x:1,y:0,rotated:false});
    assert.equal(I.carry(config,s).pouch.filter(Boolean).length,2);
    const before=structuredClone(s);
    assert.throws(()=>I.apply(config,s,{type:"move",move:{uid:item.uid,from:item.location,
        to:{space:"battle",x:5,y:0,rotated:false}}},1000),/尺寸|越界/);
    assert.deepEqual(s,before);
    s=R.apply(config,s,{type:"enter"},1000,17).state;s.hp=40;
    s=I.apply(config,s,{type:"use",uid:item.uid,from:item.location},1000).state;
    assert.equal(s.hp,190);assert.equal(I.item(s,item.uid).location.space,"consumed");
    assert.equal(I.carry(config,s).pouch[0],null);assert(I.carry(config,s).pouch[1]);
});
test("战外双恢复按各自缺口消费，护盾药不在战外消耗",()=>{
    const base=enter(start());
    const mixed={uid:"mixed",templateId:305,durability:null,location:{space:"safe",x:0,y:0,rotated:false}};
    base.items.push(mixed);const max=I.stats(c,base);base.hp=max.hp-5;base.mp=max.mp-5;
    const used=I.apply(c,base,{type:"use",uid:mixed.uid,from:mixed.location},1000).state;
    assert.equal(used.hp,max.hp);assert.equal(used.mp,max.mp);
    assert.equal(I.item(used,mixed.uid).location.space,"consumed");
    base.hp=max.hp;base.mp=max.mp;
    assert.throws(()=>I.apply(c,base,{type:"use",uid:mixed.uid,from:mixed.location},1000),/已满/);
    mixed.templateId=306;
    assert.throws(()=>I.apply(c,base,{type:"use",uid:mixed.uid,from:mixed.location},1000),/仅可在战斗/);
    assert.equal(I.item(base,mixed.uid).location.space,"safe");
});
test("掉落引用覆盖全部新物品，草药矿材兽材按来源区分",()=>{
    const base=start(),seen=new Set();
    for(const pool of c.pools){
        const node=c.nodes.find(n=>n.poolId===pool.id);
        assert.ok(node);
        for(let seed=1;seed<=2048;seed++){
            const s=structuredClone(base);s.node=node.id;R.makeSource(c,s,seed);
            const entries=R.source(s).entries;
            if(pool.code==="alchemy"){
                assert.equal(I.template(c,entries[0]).kind,"hp");
                assert.equal(I.template(c,entries[1]).kind,"mp");
            }
            for(const item of entries){
                const t=I.template(c,item);seen.add(t.id);
                if(t.kind==="talisman")continue;
                if(pool.code==="herb")assert.ok(t.id>=901&&t.id<=906);
                if(pool.code==="ore")assert.ok(t.id>=907&&t.id<=912);
                if(pool.code==="beast")assert.ok(!(t.id>=919&&t.id<=924));
                if(t.kind==="weapon")assert.ok(item.durability>=0&&item.durability<=t.weaponDurability);
            }
        }
    }
    // 普通掉落由物品变体表覆盖，符箓按符箓秘境掉落表进入地图来源。
    const dropped=c.templates.filter(t=>t.kind!=="talisman");
    assert.deepEqual([...new Set(c.variants.map(v=>v.templateId))].sort((a,b)=>a-b),dropped.map(t=>t.id));
    for(const family of ["weapon","armor","accessory","hp","mp","material","book","container"])
        assert([...seen].some(id=>c.templates.find(t=>t.id===id).kind===family),family);
    // 逐条强制对应类别及品质，验证低概率条目也有合法产出路径。
    for(const template of dropped){
        const config=structuredClone(c),variant=config.variants.find(v=>v.templateId===template.id);
        config.variants=[variant];
        for(const pool of config.pools)pool.qualities=Array.from({length:6},(_,i)=>i===template.quality-1?100:0);
        const pool=config.pools.find(p=>p.code!=="alchemy");
        const families=require("./config-fixture.cjs").load("module/expedition/types/ExpeditionRunTypes.js").EXPEDITION_LOOT_FAMILIES;
        pool.categories=families.map(f=>f===variant.family?100:0);
        const s=structuredClone(base);s.node=config.nodes.find(n=>n.poolId===pool.id).id;
        R.makeSource(config,s,733);assert(R.source(s).entries.some(i=>i.templateId===template.id));
    }
});
test("失败保护归真匣与撤离返还装备",()=>{
    const s=start(),p=s.items.find(i=>I.template(c,i).kind==="hp");
    const carrying=move(s,p,{space:"safe",x:0,y:0,rotated:false});
    const failed=enter(carrying),extracted=structuredClone(failed);
    I.settle(failed,"defeat");I.settle(extracted,"extract");
    assert.ok(failed.returned.includes(p.uid));
    assert.equal(failed.items.find(i=>I.template(c,i).kind==="weapon").location.space,"lost");
    assert.equal(extracted.items.find(i=>I.template(c,i).kind==="weapon").location.space,"warehouse");
});
test("搜索首次扣费、检查点与尾段保存、刷新暂停和逐件揭示",()=>{
    let now=1000,tick=0;
    const saved=new Map(),storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
    const restore=()=>new Session(new BattleManager(),storage,()=>now,c,()=>tick);
    let session=restore();
    session.prepare(c,17);session.inventoryCommand({type:"enter"});
    session.mapCommand({type:"debugEnemyBlocking",enabled:false});
    const state=session.inventory,queue=[[state.node]],seen=new Set([state.node]);
    let route;
    for(const p of queue){
        if(state.map.nodes.find(n=>n.id===p.at(-1)).kind==="search"){route=p;break;}
        for(const [a,b]of state.map.edges){
            const next=a===p.at(-1)?b:b===p.at(-1)?a:null;
            if(next&&!seen.has(next)){seen.add(next);queue.push([...p,next]);}
        }
    }
    assert.ok(route);
    for(const node of route.slice(1))session.mapCommand({type:"travel",node});
    const before=session.inventory.stamina,unknown=R.source(session.inventory).entries[0].uid;
    session.openSource();
    assert.equal(session.inventory.stamina,before-c.rules.searchCost);
    assert.equal(session.inventory.items.some(i=>i.uid===unknown),false);
    tick+=R.searchCheckpointMs;now+=R.searchCheckpointMs;
    assert.equal(session.advanceSearch(),true);
    tick+=100;now+=100;session.pauseSearch();
    assert.equal(R.source(session.inventory).progressMs,R.searchCheckpointMs+100);
    const archive=session.archive;
    session=restore();
    assert.equal(session.searching,false);assert.deepEqual(session.archive,archive);
    const paid=session.inventory.stamina;
    session.startSearch();assert.equal(session.inventory.stamina,paid);
    tick+=1500;now+=1500;
    assert.equal(session.advanceSearch(),false);
    assert.equal(R.source(session.inventory).progressMs,R.searchCheckpointMs+100);
    session.startSearch();
    for(let i=0;i<24&&!R.source(session.inventory).revealed;i++){
        tick+=R.searchCheckpointMs;now+=R.searchCheckpointMs;session.advanceSearch();
    }
    assert.equal(R.source(session.inventory).revealed,1);
    assert.equal(session.inventory.items.filter(i=>i.uid===unknown).length,1);
    assert.equal(session.inventory.stamina,paid);
    session.pauseSearch();assert.deepEqual(restore().archive,session.archive);
});
test("128 个种子的地图预算、连通性、确定性和首领出口",()=>{
    for(let seed=1;seed<=128;seed++){
        const a=R.apply(c,start(seed),{type:"enter"},1000,seed).state;
        const b=R.apply(c,start(seed),{type:"enter"},1000,seed).state;
        assert.deepEqual(a.map,b.map);
        const {nodes,edges}=a.map;
        assert.ok(nodes.length>=45&&nodes.length<=65);
        assert.equal(new Set(nodes.map(n=>n.id)).size,nodes.length);
        const count=kind=>nodes.filter(n=>n.kind===kind).length;
        for(const [kind,min,max]of [["normal",13,16],["elite",4,7],["search",8,12],["borrow",3,5],["insight",2,4]])
            assert.ok(count(kind)>=min&&count(kind)<=max,kind);
        const seen=new Set([1]),queue=[1];
        for(const id of queue)for(const [x,y]of edges){
            assert.ok(nodes.some(n=>n.id===x)&&nodes.some(n=>n.id===y));
            const next=id===x?y:id===y?x:null;
            if(next&&!seen.has(next)){seen.add(next);queue.push(next);}
        }
        assert.equal(seen.size,nodes.length);
        const boss=nodes.find(n=>n.kind==="boss"),last=nodes.filter(n=>n.kind==="extract").sort((a,b)=>b.x-a.x)[0];
        assert.ok(edges.some(([x,y])=>x===boss.id&&y===last.id||y===boss.id&&x===last.id));
    }
});

test("符箓匣收走实体，同名按品阶上限叠加，战斗按匣内张数扣符",()=>{
    const {tables}=require("./config-fixture.cjs");
    const {MarketConfigUtils}=load("module/market/utils/MarketConfigUtils.js");
    const {talismanById}=load("module/skillBattle/realm/RealmCatalog.js");
    const goods=MarketConfigUtils.read(tables);
    const attack=c.templates.find(t=>{
        if(t.kind!=="talisman")return false;
        const code=t.icon.match(/[FLX]\d{3}/); if(!code) return false; const def=talismanById(code[0]);
        return def.direct&&!def.pay&&def.kind!=="heal";
    });
    const other=c.templates.find(t=>t.kind==="talisman"&&t.id!==attack.id);
    assert.ok(attack&&other);
    let s=start();
    s.items.push(
        I.createItem(c,attack.id,"rune-a",{space:"warehouse"},17),
        I.createItem(c,attack.id,"rune-b",{space:"warehouse"},17),
        I.createItem(c,attack.id,"rune-d",{space:"warehouse"},17),
        I.createItem(c,attack.id,"rune-e",{space:"warehouse"},17),
        I.createItem(c,other.id,"rune-c",{space:"warehouse"},17));
    const at=state=>uid=>state.items.find(i=>i.uid===uid);
    const bind=(state,uid,slot)=>{
        const item=at(state)(uid);
        return I.apply(c,state,{type:"bindTalisman",slot,uid:item.uid,from:item.location},1000).state;
    };
    s=bind(s,"rune-a",0);
    assert.deepEqual(s.talismanSlots,[attack.id,null,null,null,null]);
    assert.equal(at(s)("rune-a").location.space,"talisman");
    assert.equal(I.talismanLoadout(c,s)[0].count,1);
    assert.equal(I.battleTalismanSlots(c,s)[0].count,1);
    assert.equal(I.battleTalismanSlots(c,start()),undefined);
    s=bind(s,"rune-b",1);
    s=bind(s,"rune-d",2);
    s=bind(s,"rune-e",4);
    assert.deepEqual(s.talismanSlots,[attack.id,null,null,null,null]);
    assert.equal(I.talismanCount(s,attack.id),4);
    assert.ok(["rune-b","rune-d","rune-e"].every(uid=>at(s)(uid).location.space==="talisman"));
    assert.throws(()=>bind(s,"rune-c",0),/其他符箓/);
    s=bind(s,"rune-c",1);
    assert.equal(s.talismanSlots[1],other.id);
    s=I.apply(c,s,{type:"swapTalisman",from:0,to:4},1000).state;
    assert.equal(s.talismanSlots[4],attack.id);
    assert.equal(s.talismanSlots[0],null);
    assert.throws(()=>I.apply(c,s,{type:"clearTalisman",slot:4},1000),/拖出/);
    // 符箓不再进入背包：拖到背包任意格子都会被拒绝。
    const leaving=at(s)("rune-a");
    assert.throws(()=>I.apply(c,s,{type:"move",move:{uid:leaving.uid,from:leaving.location,
        to:{space:"bag",x:0,y:0,rotated:false}}},1000),/符箓不能放入背包/);
    // 拖入符箓区域：12×6 普通格中每张符箓占 2×2 格，不可叠加，共 18 张；实体计入区域库存。
    let stored=I.apply(c,s,{type:"move",move:{uid:leaving.uid,from:leaving.location,
        to:{space:"talismanStore"}}},1000).state;
    assert.equal(at(stored)("rune-a").location.space,"talismanStore");
    assert.equal(I.talismanCount(stored,attack.id),3);
    assert.equal(stored.talismanStore.length,18);
    assert.equal(stored.talismanStore[0],attack.id);
    // 不可叠加：同种符箓不再合并到已有槽位，应指向下一个空槽。
    assert.equal(I.talismanStoreTarget(stored,attack.id),1);
    assert.throws(()=>I.apply(c,stored,{type:"move",move:{uid:"rune-b",from:at(stored)("rune-b").location,
        to:{space:"talismanStore",x:0,y:0,rotated:false}}},1000),/符箓区域不保留格坐标/);
    assert.throws(()=>I.validate(c,{...stored,talismanStore:stored.talismanStore.slice(0,17)}),/符箓区域/);
    stored=I.apply(c,stored,{type:"move",move:{uid:"rune-c",from:at(stored)("rune-c").location,
        to:{space:"talismanStore"}}},1000).state;
    assert.deepEqual(stored.talismanStore.filter(Boolean),[attack.id,other.id]);
    stored=I.apply(c,stored,{type:"move",move:{uid:"rune-e",from:at(stored)("rune-e").location,
        to:{space:"talismanStore"}}},1000).state;
    assert.equal(at(stored)("rune-e").location.space,"talismanStore");
    // 第二张同种符箓占用新的 2×2 槽位，而不是叠加到第一张。
    assert.deepEqual(stored.talismanStore.filter(Boolean),[attack.id,other.id,attack.id]);
    assert.equal(I.talismanStoreTarget(stored,attack.id),3);
    // 区域内自由换位：拖到空槽是移动，拖到已有符箓的槽位是互换；实体不变且槽位数量仍与实体一致。
    const moved=I.apply(c,stored,{type:"swapTalismanStore",from:0,to:5},1000).state;
    assert.equal(moved.revision,stored.revision+1);
    assert.deepEqual(moved.talismanStore.slice(0,6),[null,other.id,attack.id,null,null,attack.id]);
    assert.equal(moved.talismanStore.length,18);
    assert.equal(at(moved)("rune-e").location.space,"talismanStore");
    assert.equal(I.talismanCount(moved,attack.id),2);
    I.validate(c,moved);
    const exchanged=I.apply(c,moved,{type:"swapTalismanStore",from:5,to:1},1000).state;
    assert.deepEqual(exchanged.talismanStore.slice(0,6),[null,attack.id,attack.id,null,null,other.id]);
    assert.equal(at(exchanged)("rune-e").location.space,"talismanStore");
    I.validate(c,exchanged);
    assert.throws(()=>I.apply(c,stored,{type:"swapTalismanStore",from:4,to:0},1000),/该符箓格是空的/);
    assert.throws(()=>I.apply(c,stored,{type:"swapTalismanStore",from:0,to:0},1000),/符箓位置没有变化/);
    assert.throws(()=>I.apply(c,stored,{type:"swapTalismanStore",from:0,to:18},1000),/符箓区域槽位无效/);
    assert.throws(()=>I.apply(c,stored,{type:"swapTalismanStore",from:-1,to:3},1000),/符箓区域槽位无效/);
    // 指定空槽存放：落入指定槽位；指定槽位已被占用时拒绝且不改动。
    let targeted=start();
    targeted.items.push(I.createItem(c,attack.id,"rune-target",{space:"warehouse"},17));
    targeted=I.apply(c,targeted,{type:"move",move:{uid:"rune-target",from:{space:"warehouse"},
        to:{space:"talismanStore",storeSlot:9}}},1000).state;
    assert.equal(targeted.talismanStore[9],attack.id);
    assert.equal(at(targeted)("rune-target").location.space,"talismanStore");
    I.validate(c,targeted);
    const blocked=JSON.parse(JSON.stringify(targeted));
    blocked.items.push(I.createItem(c,attack.id,"rune-blocked",{space:"warehouse"},17));
    assert.throws(()=>I.apply(c,blocked,{type:"move",move:{uid:"rune-blocked",from:{space:"warehouse"},
        to:{space:"talismanStore",storeSlot:9}}},1000),/该格已有符箓/);
    assert.equal(blocked.talismanStore[9],attack.id);
    assert.equal(blocked.items.find(i=>i.uid==="rune-blocked").location.space,"warehouse");
    // 每种符箓的槽位数量必须与区域内实体数量一致。
    assert.throws(()=>I.validate(c,{...stored,talismanStore:stored.talismanStore.map((id,index)=>index===2?null:id)}),/符箓区域/);
    // 某张符箓离开区域时释放它实际占用的槽位，其他同种符箓保留；放回仓库则恢复占格。
    const cleared=I.apply(c,stored,{type:"move",move:{uid:"rune-c",from:at(stored)("rune-c").location,
        to:{space:"warehouse"}}},1000).state;
    assert.deepEqual(cleared.talismanStore.slice(0,3),[attack.id,null,attack.id]);
    assert.equal(at(cleared)("rune-c").location.space,"warehouse");
    // 装配走一张同种符箓只释放该张对应的槽位，其余同种符箓仍在区域内。
    const bindBack=I.apply(c,stored,{type:"bindTalisman",slot:4,uid:"rune-e",from:at(stored)("rune-e").location},1000).state;
    assert.equal(at(bindBack)("rune-e").location.space,"talisman");
    assert.equal(bindBack.talismanSlots[4],attack.id);
    assert.deepEqual(bindBack.talismanStore.slice(0,3),[attack.id,other.id,null]);
    assert.deepEqual(bindBack.talismanStore.filter(Boolean),[attack.id,other.id]);
    // 区域库存不计负重，也不随结算撤离或失败损失。
    assert.equal(I.weight(c,{...stored,items:stored.items.filter(i=>i.location.space==="talismanStore")}).current,0);
    I.validate(c,stored);
    const failed=JSON.parse(JSON.stringify(stored));
    I.settle(failed,"defeat");
    assert.equal(failed.items.find(i=>i.uid==="rune-a").location.space,"talismanStore");
    assert.equal(failed.items.find(i=>i.uid==="rune-e").location.space,"talismanStore");
    assert.ok(I.talismanStoreSlots(failed).includes(other.id));
    // 战斗仍按符槽内张数扣符，扣完保留槽位绑定；符箓区域内的库存不受影响。
    const battleState=JSON.parse(JSON.stringify(bindBack));
    const before=I.battleTalismanSlots(c,battleState);
    assert.equal(before[4].count,3);
    assert.equal(before[4].talismanId,attack.icon.match(/F\d{3}/)[0]);
    const after=before.map((row,index)=>index===4?{...row,count:2}:row);
    I.consumeTalismans(c,battleState,before,after);
    assert.equal(battleState.items.filter(i=>i.templateId===attack.id&&i.location.space==="consumed").length,1);
    assert.equal(battleState.talismanSlots[4],attack.id);
    assert.equal(I.talismanCount(battleState,attack.id),2);
    I.validate(c,battleState);
    // 区域容量固定 18 张（12×6 格中每张占 2×2）：第 19 张被拒绝，满时不合并到已有槽位。
    let full=start();
    const extras=Array.from({length:19},(_,i)=>I.createItem(c,attack.id,"rune-fill"+String(i).padStart(2,"0"),{space:"warehouse"},17));
    full.items.push(...extras);
    for(let i=0;i<18;i++) full=I.apply(c,full,{type:"move",move:{uid:extras[i].uid,from:at(full)(extras[i].uid).location,
        to:{space:"talismanStore"}}},1000).state;
    assert.equal(full.talismanStore.length,18);
    assert.ok(full.talismanStore.every(id=>id===attack.id));
    assert.equal(I.talismanStoreTarget(full,attack.id),-1);
    assert.throws(()=>I.apply(c,full,{type:"move",move:{uid:extras[18].uid,from:at(full)(extras[18].uid).location,
        to:{space:"talismanStore"}}},1000),/符箓区域已满（最多 18 张）/);
    assert.equal(at(full)(extras[18].uid).location.space,"warehouse");
    I.validate(c,full);

    const saved=new Map();
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
    const session=new Session(new BattleManager(),storage,()=>1000,c);
    session.prepare(c,733);
    const offer=goods.find(row=>row.itemId===attack.id);
    assert.ok(offer,"坊市配置缺少符箓商品");
    sellWarehouse(session);
    assert.ok(session.inventory.wish>=offer.price,"出售起始仓库补给后应足以购买一张凡阶符箓");
    assert.throws(()=>session.buyMarketGoods(offer.id,goods,{space:"bag",x:0,y:0,rotated:false}),/符箓商品请拖入符箓匣/);
    assert.throws(()=>session.buyMarketGoods(offer.id,goods,{space:"talismanStore",x:0,y:0}),/符箓区域不保留格坐标|符箓商品/);
    session.buyMarketGoods(offer.id,goods,{space:"talismanStore"});
    const bought=session.inventory.items.find(i=>i.templateId===attack.id&&i.location.space==="talismanStore");
    assert.ok(bought,"购买符箓后未存入符箓区域");
    const storeSlot=session.inventory.talismanStore.indexOf(attack.id);
    assert.ok(storeSlot>=0);
    session.inventoryCommand({type:"bindTalisman",slot:0,uid:bought.uid,from:{space:"talismanStore"}});
    assert.equal(session.inventory.items.find(i=>i.uid===bought.uid).location.space,"talisman");
    assert.equal(I.talismanCount(session.inventory,attack.id),1);
    assert.equal(session.inventory.talismanStore[storeSlot],null,"最后一张离开区域时应释放槽位");
    const reloaded=new Session(new BattleManager(),storage,()=>1000,c);
    assert.equal(reloaded.error,"");
    assert.deepEqual(reloaded.inventory.talismanSlots,session.inventory.talismanSlots);
    session.inventoryCommand({type:"enter"});
    session.mapCommand({type:"debugEnemyBlocking",enabled:false});
    const route=(()=>{const state=session.inventory,target=state.map.nodes.find(n=>n.kind==="normal"),queue=[[state.node]],seen=new Set();
        while(queue.length){const path=queue.shift(),node=path[path.length-1];if(node===target.id)return path;seen.add(node);
            for(const [a,b] of state.map.edges){const next=a===node?b:b===node?a:null;if(next&&!seen.has(next))queue.push([...path,next]);}}})();
    for(const node of route.slice(1))session.mapCommand({type:"travel",node});
    session.mapCommand({type:"realmFight"});
    assert.equal(session.inventory.realm.playerSlots[0].talismanId,attack.icon.match(/F\d{3}/)[0]);
    assert.equal(session.inventory.realm.playerSlots[0].count,1);
    assert.throws(()=>session.inventoryCommand({type:"clearTalisman",slot:0}),/战斗/);
    session.mapCommand({type:"realmAct",action:{at:0,type:"cast",slot:0}});
    session.mapCommand({type:"realmSettle"});
    assert.equal(session.inventory.realm,null);
    assert.equal(session.inventory.items.find(i=>i.uid===bought.uid).location.space,"consumed");
    assert.equal(session.inventory.talismanSlots[0],attack.id);
    assert.equal(I.talismanCount(session.inventory,attack.id),0);
    const again=new Session(new BattleManager(),storage,()=>1000,c);
    assert.equal(again.error,"");
    assert.equal(again.inventory.items.find(i=>i.uid===bought.uid).location.space,"consumed");
});
test("旧24槽叠加与旧15槽符箓区域存档读取时按当前18槽规则重放转换",()=>{
    const {tables}=require("./config-fixture.cjs");
    const {MarketConfigUtils}=load("module/market/utils/MarketConfigUtils.js");
    const goods=MarketConfigUtils.read(tables);
    const tal=c.templates.find(t=>t.kind==="talisman"),offer=goods.find(row=>row.itemId===tal.id);
    assert.ok(tal&&offer);
    const saved=new Map();
    const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
    const first=new Session(new BattleManager(),storage,()=>1000,c);
    first.prepare(c,733);
    sellWarehouse(first);
    first.buyMarketGoods(offer.id,goods,{space:"talismanStore"});
    const legacy=JSON.parse(saved.get(Session.key));
    assert.equal(legacy.state.talismanStore.length,18);
    // 旧版 24 槽叠加格式：槽位长度不是 18，读档时按当前规则重放命令重建（内含 1 张已购符箓 → 占第 1 槽）。
    legacy.state.talismanStore=[tal.id,...Array.from({length:23},()=>null)];
    saved.set(Session.key,JSON.stringify(legacy));
    const loaded=new Session(new BattleManager(),storage,()=>1000,c);
    assert.equal(loaded.error,"");
    assert.equal(loaded.inventory.talismanStore.length,18);
    assert.deepEqual(loaded.inventory.talismanStore.slice(0,2),[tal.id,null]);
    assert.equal(loaded.inventory.marketPurchases.find(row=>row.goodsId===offer.id).count,1);
    // 旧版 15 槽（10×6 格）格式：同样按当前 18 槽规则重放转换。
    const short=JSON.parse(JSON.stringify(legacy));
    short.state.talismanStore=[tal.id,...Array.from({length:14},()=>null)];
    saved.set(Session.key,JSON.stringify(short));
    const reloaded=new Session(new BattleManager(),storage,()=>1000,c);
    assert.equal(reloaded.error,"");
    assert.equal(reloaded.inventory.talismanStore.length,18);
    assert.deepEqual(reloaded.inventory.talismanStore.slice(0,2),[tal.id,null]);
    assert.equal(reloaded.inventory.marketPurchases.find(row=>row.goodsId===offer.id).count,1);
});
test("符匣单格携带上限按品阶：凡6灵5玄4地3天2仙1",()=>{
    const caps={F:6,L:5,X:4,D:3,T:2,S:1};
    for(const [prefix,cap] of Object.entries(caps)){
        const t=c.templates.find(row=>row.kind==="talisman"&&row.icon.includes("/talisman/"+prefix));
        assert.ok(t,prefix);
        let state=start();
        const items=[];
        for(let i=0;i<cap+1;i++){
            const item=I.createItem(c,t.id,`cap-${prefix}-${i}`,{space:"warehouse"},17);
            items.push(item);state.items.push(item);
        }
        for(let i=0;i<cap;i++){
            const item=items[i];
            state=I.apply(c,state,{type:"bindTalisman",slot:0,uid:item.uid,from:item.location},1000).state;
        }
        assert.equal(I.talismanCount(state,t.id),cap);
        const extra=items[cap];
        assert.throws(()=>I.apply(c,state,{type:"bindTalisman",slot:0,uid:extra.uid,from:extra.location},1000),
            new RegExp(`最多携带 ${cap} 张`));
    }
});
test("制符配方按材料与愿力产出符箓并进入符箓区域，不足或非法均拒绝",()=>{
    assert.equal(c.recipes.length,138,"每张已投放符箓都应有制符配方");
    assert.equal(new Set(c.recipes.map(r=>r.itemId)).size,138);
    const recipe=c.recipes.find(r=>r.id===1),base=start();
    const withMaterials=(copies,fee)=>{const s=structuredClone(base);s.wish=fee;
        for(const m of recipe.materials)for(let i=0;i<m.count*copies;i++)
            s.items.push(I.createItem(c,m.itemId,`craft-mat-${m.itemId}-${i}`,{space:"warehouse"},17));return s;};
    let state=I.apply(c,withMaterials(1,100),{type:"craftTalisman",recipeId:recipe.id,storeSlot:4},1000).state;
    assert.equal(state.wish,100-recipe.wishCost);
    assert.equal(state.talismanStore[4],recipe.itemId);
    const crafted=state.items.find(i=>i.uid===`${state.runId}:craft:${recipe.id}:1`);
    assert.ok(crafted&&crafted.location.space==="talismanStore"&&crafted.templateId===recipe.itemId);
    for(const m of recipe.materials)
        assert.equal(state.items.filter(i=>i.templateId===m.itemId&&i.location.space==="consumed").length,m.count);
    I.validate(c,state);
    // 连续制作编号顺延，未指定槽位时依次占用首个空槽。
    state=I.apply(c,withMaterials(2,recipe.wishCost*2+1),{type:"craftTalisman",recipeId:recipe.id},1000).state;
    state=I.apply(c,state,{type:"craftTalisman",recipeId:recipe.id},1000).state;
    assert.equal(state.wish,1);
    assert.ok(state.items.some(i=>i.uid===`${state.runId}:craft:${recipe.id}:1`));
    assert.ok(state.items.some(i=>i.uid===`${state.runId}:craft:${recipe.id}:2`));
    assert.equal(state.talismanStore.filter(id=>id===recipe.itemId).length,2);
    I.validate(c,state);
    const empty=withMaterials(0,100),raw=JSON.stringify(empty);
    assert.throws(()=>I.apply(c,empty,{type:"craftTalisman",recipeId:recipe.id},1000),/制符材料不足：/);
    assert.equal(JSON.stringify(empty),raw);
    assert.throws(()=>I.apply(c,withMaterials(1,recipe.wishCost-1),{type:"craftTalisman",recipeId:recipe.id},1000),/愿力不足/);
    const full=withMaterials(1,100);full.talismanStore=Array(18).fill(recipe.itemId);
    assert.throws(()=>I.apply(c,full,{type:"craftTalisman",recipeId:recipe.id},1000),/符箓区域已满/);
    const sourced=withMaterials(0,100);
    for(const m of recipe.materials)for(let i=0;i<m.count;i++)
        sourced.items.push(I.createItem(c,m.itemId,`source-mat-${m.itemId}-${i}`,{space:"source",node:1},17));
    assert.throws(()=>I.apply(c,sourced,{type:"craftTalisman",recipeId:recipe.id},1000),/制符材料不足：/);
    assert.throws(()=>I.apply(c,withMaterials(1,100),{type:"craftTalisman",recipeId:99999},1000),/制符配方不存在/);
    const missing=structuredClone(c);missing.recipes=missing.recipes.slice(1);
    assert.throws(()=>I.validateConfig(missing),/已投放符箓缺少制符配方/);
    const none=structuredClone(c);delete none.recipes;
    assert.throws(()=>I.validateConfig(none),/制符配方配置无效/);
});
test("符箓秘境掉落按掉落池独立判定并追加到来源",()=>{
    assert.ok(c.talismanDrops.length>0,"缺少符箓秘境掉落配置");
    const pool=c.pools.find(row=>row.code==="herb"),node=c.nodes.find(n=>n.poolId===pool.id);
    const config=structuredClone(c);
    config.talismanDrops=[{id:1,poolId:pool.id,itemId:1901,chance:100,min:1,max:1}];
    const s=structuredClone(start());s.node=node.id;
    R.makeSource(config,s,733);
    assert.equal(R.source(s).entries.filter(item=>item.templateId===1901).length,1);
    const miss=structuredClone(c);
    miss.talismanDrops=[{id:1,poolId:pool.id,itemId:1901,chance:0,min:1,max:1}];
    assert.throws(()=>R.validateConfig(miss),/符箓掉落配置无效/);
    const otherNode=c.nodes.find(n=>n.kind==="search"&&n.poolId&&n.poolId!==pool.id);
    assert.ok(otherNode);
    const other=structuredClone(start());other.node=otherNode.id;
    R.makeSource(config,other,733);
    assert.equal(R.source(other).entries.filter(item=>item.templateId===1901).length,0);
});
test("配方按品阶参悟解锁，未达门槛拒绝制符",()=>{
    const recipe=c.recipes.find(r=>r.unlock.kind==="insight"&&r.unlock.requiredCount===1);
    assert.ok(recipe,"应存在灵阶参悟 1 次的配方");
    const base=start();
    assert.equal(I.talismanUnlocked(c,base,recipe.id),false);
    assert.match(I.unlockStatusText(c,base,recipe.id),/未解锁：累计参悟 1 次（0\/1）/);
    const build=(s)=>{s.wish=100;
        for(const m of recipe.materials)for(let i=0;i<m.count;i++)
            s.items.push(I.createItem(c,m.itemId,`unlock-mat-${m.itemId}-${i}`,{space:"warehouse"},17));
        return s;};
    const locked=build(structuredClone(base));
    assert.throws(()=>I.apply(c,locked,{type:"craftTalisman",recipeId:recipe.id},1000),/配方尚未解锁/);
    const unlocked=build(structuredClone(base));I.addInsight(unlocked);
    assert.equal(I.talismanUnlocked(c,unlocked,recipe.id),true);
    assert.match(I.unlockStatusText(c,unlocked,recipe.id),/已解锁（累计参悟 1 次）/);
    const crafted=I.apply(c,unlocked,{type:"craftTalisman",recipeId:recipe.id},1000).state;
    assert.ok(crafted.items.some(i=>i.uid===`${crafted.runId}:craft:${recipe.id}:1`));
    I.validate(c,crafted);
});
console.log(`储物与地图：${groups} 组通过`);
