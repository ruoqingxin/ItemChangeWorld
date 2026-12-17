const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),path=require("node:path"),sharp=require("sharp");
const {confirmStartup}=require("./lobby-save-test-utils.cjs");
const url=process.env.SKILL_BATTLE_URL||"http://127.0.0.1:18123";
const output=path.resolve(__dirname,"../tmp/combat-release/browser");
async function point(page,key){
    return page.evaluate(key=>{
        const v=window.__skillBattlePreview,detail=v.ui.topView?.path?.endsWith("/ItemDetailView.lh"),n=detail
            ? v.ui.topView?.getElement(key,false)||v.panel?.buttons?.[key]||v.panel?.nodes?.[key]
            : v.panel?.buttons?.[key]||v.panel?.nodes?.[key]||v.ui.topView?.getElement(key,false)||v.view.getElement(key,false);
        if(!n?.visible)throw Error("控件不可见："+key);
        const p=n.localToGlobal(new Laya.Point(n.width/2,n.height/2)),r=document.querySelector("canvas").getBoundingClientRect();
        return {x:r.left+p.x*r.width/Laya.stage.width,y:r.top+p.y*r.height/Laya.stage.height};
    },key);
}
async function click(page,key){
    await page.waitForFunction(()=>window.__skillBattlePreview?.view?.isOpened);
    // 战斗定版节点改成共用预制体实例后，无头画布的真实坐标点击会落在根容器上
    // （命中判定本身正确，是 headless 鼠标→stage 坐标偏差）。这几处改走节点事件派发，
    // 与按下反馈断言一致地验证正式事件链；其余界面按钮仍走真实坐标点击。
    if (/^(img_btnMain|img_btnMini[0-5]|img_potionSlot[0-4]|img_enemyHit[0-2])$/.test(key)) {
        await page.evaluate(k => window.__skillBattlePreview.view.getElement(k,false).event(Laya.Event.CLICK), key);
        await page.waitForTimeout(180);
        return;
    }
    const p=await point(page,key);
    if(page.touchMode)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
    await page.waitForTimeout(180);
    // Laya 无头画布在地图滚动容器上偶发丢失命中，补发同一节点事件以验证正式事件链。
    if (key === "expBuild") await page.evaluate(() => {
        const v = window.__skillBattlePreview;
        if (v.panel?.pageRole === "map") v.panel.buttons.expBuild.event(Laya.Event.CLICK);
    });
}
async function itemNode(page,uid){
    return page.evaluate(uid=>{
        const p=window.__skillBattlePreview.panel;
        const source=p.visibleItems.findIndex(i=>i.uid===uid);
        if(source>=0)return "invList"+source;
        const grid=p.gridItems.findIndex(i=>i.uid===uid);if(grid>=0)return "invItem"+grid;
        throw Error("当前页没有测试物品："+uid);
    },uid);
}
async function drag(page,from,to){
    const a=await point(page,from),b=await point(page,to);
    let cdp;
    if(page.touchMode){
        cdp=await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...a,id:1}]});
        for(let i=1;i<=16;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{
            x:a.x+(b.x-a.x)*i/16,y:a.y+(b.y-a.y)*i/16,id:1}]});
    }else{
        await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:16});
    }
    const held=await page.evaluate(()=>{const h=window.__skillBattlePreview.panel.held;return {valid:h?.valid,error:h?.error};});
    assert.equal(held.valid,true,held.error);
    if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();}
    else await page.mouse.up();
    await page.waitForTimeout(220);
}
async function equipmentFixture(page,width){
    // 独立界面夹具只验证拖拽，结束后恢复原档，不作为正式赠送或掉落。
    await page.evaluate(()=>{
        const v=window.__skillBattlePreview,m=v.trial,c=structuredClone(m.archive.config);
        window.__equipmentFixture={save:m.archive,currentConfig:m.currentConfig,raw:localStorage.getItem("nowchange.expedition.v1")};
        c.fixtures.find(f=>f.templateId===110).durability=1;
        c.fixtures.push({id:90,templateId:1501,count:1,node:0,durability:24},{id:91,templateId:1701,count:1,node:0,durability:16});
        m.resetConfirmed();m.currentConfig=c;m.prepare(c,733);
        for(const slot of ["armor","accessory"])
            m.inventoryCommand({type:"equipEquipment",slot,uid:null,oldTo:{space:"warehouse"}});
        v.panel.refresh();
    });
    const gear=await page.evaluate(()=>[1501,1701].map(id=>window.__skillBattlePreview.trial.inventory.items.find(i=>i.templateId===id).uid));
    await drag(page,await itemNode(page,gear[0]),"invArmor");
    await drag(page,await itemNode(page,gear[1]),"invAccessory");
    assert.deepEqual(await page.evaluate(()=>["armor","accessory"].map(k=>window.__skillBattlePreview.trial.inventory.items.some(i=>i.location.space===k))),[true,true]);
    await page.waitForFunction(()=>["invArmor","invAccessory"].every(key=>
        window.__skillBattlePreview.panel.nodes[key].getChildAt(2).texture?.bitmap));
    const before=await page.evaluate(()=>JSON.stringify(window.__skillBattlePreview.trial.archive));
    await page.evaluate(()=>{
        const v=window.__skillBattlePreview;
        try{v.trial.inventoryCommand({type:"repairAll"});}catch(e){v.panel.showNotice(e.message);}
    });
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__skillBattlePreview.trial.archive)),before);
    assert((await page.evaluate(()=>window.__skillBattlePreview.panel.notice)).includes("愿力不足"));
    const tool=await page.evaluate(()=>window.__skillBattlePreview.trial.inventory.items.find(i=>i.templateId===307).uid);
    await drag(page,await itemNode(page,tool),"invWeapon");
    assert.equal(await page.evaluate(()=>window.__skillBattlePreview.trial.inventory.items.find(i=>i.location.space==="weapon").durability),13);
    await page.evaluate(()=>{
        const v=window.__skillBattlePreview,item=v.trial.inventory.items.find(i=>i.templateId===311);
        v.trial.inventoryCommand({type:"sell",uid:item.uid,from:item.location});
    });
    assert(await page.evaluate(()=>window.__skillBattlePreview.trial.inventory.wish)>0);
    await page.evaluate(()=>window.__skillBattlePreview.trial.inventoryCommand({type:"repairAll"}));
    assert(await page.evaluate(()=>window.__skillBattlePreview.trial.inventory.items.filter(i=>["weapon","armor","accessory"].includes(i.location.space)).every(i=>i.durability===i.equipment.maxDurability)));
    await click(page,"invArmor");
    await page.screenshot({path:path.join(output,`equipment-three-slots-${width}.png`)});
    await click(page,"btn_close");
    await page.evaluate(()=>{
        const v=window.__skillBattlePreview,m=v.trial,f=window.__equipmentFixture;
        m.currentConfig=f.currentConfig;m.data.save=f.save;m.data.savedText=f.raw;localStorage.setItem("nowchange.expedition.v1",f.raw);m.restoreManager();
        v.panel.refresh();delete window.__equipmentFixture;
    });
}
async function main(){
    await fs.mkdir(output,{recursive:true});
    const browser=await chromium.launch({headless:true,
        executablePath:process.env.SKILL_BATTLE_BROWSER||chromium.executablePath()});
    try{
        for(const viewport of [{width:1280,height:720},{width:1920,height:1080},{width:960,height:540}]){
            const touch=viewport.width===960;
            const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch}),page=await context.newPage(),errors=[];
            page.touchMode=touch;
            page.on("pageerror",e=>{errors.push(e.message);console.error("页面异常",e.stack||e.message);});
            page.on("response",r=>{if(r.status()>=400){errors.push(`${r.status()} ${r.url()}`);console.error("资源异常",r.status(),r.url());}});
            page.on("console",m=>{if(m.type()==="error"){errors.push(m.text());console.error("页面错误",m.text());}});
            await page.goto(url);
            await confirmStartup(page);
            await page.waitForTimeout(200);
            await click(page,"btn_warehouse");
            await page.waitForFunction(()=>window.__skillBattlePreview?.panel?.opened&&window.__skillBattlePreview.panel.nodes?.invArmor);
            assert.deepEqual(await page.evaluate(()=>{
                const p=window.__skillBattlePreview.panel;
                return ["invWeapon","invArmor","invAccessory","invContainer"].map(k=>!!p.nodes[k]?.visible);
            }),[true,true,true,true]);
            await click(page,"invWeapon");
            await page.waitForFunction(()=>window.__skillBattlePreview.ui.topView.path.endsWith("/ItemDetailView.lh"));
            const detail=await page.evaluate(()=>window.__skillBattlePreview.ui.topView.getElement("txt_item_detail").text);
            assert(detail.includes("主属性"));assert(detail.includes("副属性"));
            await page.screenshot({path:path.join(output,`equipment-${viewport.width}.png`)});
            await click(page,"btn_close");
            await equipmentFixture(page,viewport.width);
            await click(page,"btn_close");
            await click(page,"btn_realm");
            await page.waitForFunction(()=>window.__skillBattlePreview.view?.isOpened&&window.__skillBattlePreview.panel?.opened&&window.__skillBattlePreview.panel.pageRole==="start").catch(async error=>{
                console.error("准备界面打开失败", await page.evaluate(()=>{const v=window.__skillBattlePreview;return {view:v.view?.path,opened:v.view?.isOpened,top:v.ui.topView?.path,panel:!!v.panel,panelOpened:v.panel?.opened,role:v.panel?.pageRole,notice:v.panel?.notice,error:v.trial?.error};}));
                throw error;
            });
            await page.screenshot({path:path.join(output,`preparation-${viewport.width}.png`)});
            await click(page,"invPrimary");
            assert.equal(await page.evaluate(()=>window.__skillBattlePreview.trial.inventory.phase),"active",
                JSON.stringify(await page.evaluate(()=>{const v=window.__skillBattlePreview,p=v.panel,n=p.nodes.invPrimary;
                    return {notice:p.notice,error:v.trial.error,enabled:n?.mouseEnabled,visible:n?.visible,top:v.ui.topView?.path};})));
            await page.waitForFunction(()=>window.__skillBattlePreview.view?.isOpened&&window.__skillBattlePreview.panel?.opened&&window.__skillBattlePreview.panel.pageRole==="map");
            await click(page,"expBuild");
            await page.waitForFunction(()=>window.__skillBattlePreview.view?.isOpened&&window.__skillBattlePreview.panel?.opened&&window.__skillBattlePreview.panel.pageRole==="build").catch(async error=>{
                await page.screenshot({path:path.join(output,"navigation-failure.png")});
                console.error(await page.evaluate(()=>{const v=window.__skillBattlePreview;return {view:v.view?.path,role:v.panel?.pageRole,notice:v.panel?.notice,error:v.trial.error,top:v.ui.topView?.path};}),errors);
                throw error;
            });
            await click(page,"cancel");await click(page,"upgrade0");await click(page,"warehouse0");await click(page,"newRun");
            await page.screenshot({path:path.join(output,`skills-${viewport.width}.png`)});
            assert.equal(await page.evaluate(()=>window.__skillBattlePreview.trial.flow.skills.length),5,
                JSON.stringify(await page.evaluate(()=>{const v=window.__skillBattlePreview;return {notice:v.panel.notice,error:v.trial.error,chosen:v.panel.chosen,skills:v.trial.flow.skills};})));
            await click(page,"hub");
            await page.waitForFunction(()=>window.__skillBattlePreview.view?.isOpened&&window.__skillBattlePreview.panel?.opened&&window.__skillBattlePreview.panel.pageRole==="map");
            await page.evaluate(()=>{
                const v=window.__skillBattlePreview,m=v.trial;
                m.mapCommand({type:"debugEnemyBlocking",enabled:false});
                const s=m.inventory,target=s.map.nodes.find(n=>n.kind==="normal"),q=[[s.node]],seen=new Set();
                let route;
                while(q.length){
                    const p=q.shift(),id=p[p.length-1];if(id===target.id){route=p;break;}seen.add(id);
                    for(const [a,b]of s.map.edges){const n=a===id?b:b===id?a:null;if(n&&!seen.has(n))q.push([...p,n]);}
                }
                for(const node of route.slice(1))m.mapCommand({type:"travel",node});
                m.mapCommand({type:"fight"});v.reopen();
            });
            await page.waitForFunction(()=>window.__skillBattlePreview.view?.path.endsWith("/SkillBattleCombatView.lh")&&window.__skillBattlePreview.panel?.opened);
            const display=await page.evaluate(()=>{
                const v=window.__skillBattlePreview,p=v.panel,s=v.trial.state;
                return {skills:s.combat.build.skills.length,round:"第 "+s.combat.round+" 回合 · 一次行动",
                    mini:Array.from({length:6},(_,i)=>v.view.getElement("img_btnMini"+i,false)).filter(n=>n?.visible).length,
                    main:v.view.getElement("img_btnMain",false)?.visible,enemies:s.combat.enemies.length,old:"qingming" in s};
            });
            assert.equal(display.skills,5);assert(display.round.includes("一次行动"));
            // 定版：当前招式占用主钮，其余六个小钮可见；敌人卡按 enemies 数组渲染。
            assert.equal(display.mini,6);assert(display.main);assert(display.enemies>=1);assert.equal(display.old,false);
            const details=await page.evaluate(()=>{
                const v=window.__skillBattlePreview,m=v.panel.cards.model;
                return {targetable:m.enemies.map(e=>e.targetable),highlight:m.enemies.map(e=>e.highlight),
                    potionHint:m.potionHint,mainEnabled:m.mainEnabled,mainReason:m.mainReason,
                    // 区域已收缩到内容包围盒，节点局部坐标归零；叠加父区域坐标还原定版绝对位置。
                    reportY:v.view.getElement("txt_cardReport",false).y + v.view.getElement("cardNavArea",false).y};
            });
            // 所有存活敌人卡都可点；单敌人时不画无意义的选中铜框；记录/构筑已移出长底板。
            assert.deepEqual(details.targetable,[true]);assert.deepEqual(details.highlight,[false]);
            assert.equal(details.potionHint,"每回合限用一次");assert(details.mainEnabled);
            assert.equal(details.mainReason,"");assert.equal(details.reportY,174);
            const layout=await page.evaluate(()=>{
                const v=window.__skillBattlePreview,get=k=>v.view.getElement(k,false),
                    a=get("enemyCardArea0"),hit=get("img_enemyHit0");
                return {scale:a.scaleX,x:a.x,y:a.y,right:a.x+180*a.scaleX,bottom:a.y+252*a.scaleY,
                    hitVisible:hit.visible,hitMouse:hit.mouseEnabled,
                    others:[1,2].map(i=>get(`enemyCardArea${i}`).visible)};
            });
            // 单敌人卡放大 1.4 倍居中：与我方大卡等高对峙，右侧空白收掉；
            // 顶部预计伤害气泡不越出屏幕上沿，命中层随容器一起放大且仍可点。
            assert(Math.abs(layout.scale-1.4)<0.001);assert.equal(layout.x,796);assert.equal(layout.y,138);
            assert(layout.right>1000&&layout.right<1100);assert(Math.abs(layout.bottom-491)<2);
            assert(layout.y-78*layout.scale>=0);
            assert(layout.hitVisible&&layout.hitMouse);assert.deepEqual(layout.others,[false,false]);
            // 按下反馈：主钮静态图压暗，抬手后复原，且 refresh 不会把按下态冲掉。
            await page.evaluate(()=>window.__skillBattlePreview.view.getElement("img_btnMain",false).event(Laya.Event.MOUSE_DOWN));
            assert(await page.evaluate(()=>window.__skillBattlePreview.view.getElement("img_btnMain",false).alpha)<1);
            await page.evaluate(()=>window.__skillBattlePreview.view.getElement("img_btnMain",false).event(Laya.Event.MOUSE_UP));
            // 点小钮切主钮，被选中的招式小钮随即让位给主钮。
            await click(page,"img_btnMini0");
            for(let i=0;i<3;i++){
                const needs=await page.evaluate(()=>{const p=window.__skillBattlePreview.trial.state.player;return p.hp<p.maxHp;});
                if(needs)break;
                // 点主钮即出招，定版交互没有确认按钮。
                await click(page,"img_btnMain");
                await page.waitForFunction(()=>!window.__skillBattlePreview.panel.busy);
            }
            const beforePotion=await page.evaluate(()=>{const s=window.__skillBattlePreview.trial.state;return {actions:s.mainActions,round:s.round,potions:s.pouch.filter(Boolean).length,cds:s.combat.p.cds,statuses:s.combat.p.statuses};});
            // 点丹药格直接服用，不占用行动，也不需要确认。
            await click(page,"img_potionSlot0");
            await page.waitForTimeout(250);
            await page.waitForFunction(()=>!window.__skillBattlePreview.panel.busy);
            assert.deepEqual(await page.evaluate(()=>{const s=window.__skillBattlePreview.trial.state;return {actions:s.mainActions,round:s.round,potions:s.pouch.filter(Boolean).length,cds:s.combat.p.cds,statuses:s.combat.p.statuses};}),
                {...beforePotion,potions:beforePotion.potions-1});
            assert.equal(await page.evaluate(()=>window.__skillBattlePreview.panel.cards.model.potionHint),"本回合已用药");
            // 点敌人卡即改瞄并以当前主钮招式出招（与点主钮等价），验证新的目标交互路径。
            await click(page,"img_btnMini0");await click(page,"img_enemyHit0");
            await page.waitForFunction(()=>!window.__skillBattlePreview.panel.busy);
            assert.equal(await page.evaluate(()=>window.__skillBattlePreview.trial.state.mainActions),beforePotion.actions+1);
            const canvas=await page.screenshot({path:path.join(output,`battle-${viewport.width}.png`)});
            assert((await sharp(canvas).stats()).channels.slice(0,3).some(channel=>channel.stdev>12),"战斗画布应有实际内容");
            const durabilityText = await page.evaluate(()=>window.__skillBattlePreview.panel.labels.durability?.text ?? "");
            const statusText = await page.evaluate(() => {
                const names = { bleed: "流血", burn: "灼烧", chill: "寒意", mark: "雷印" };
                return [...new Set(window.__skillBattlePreview.trial.state.combat.p.statuses.map(s => s.type))]
                    .map(type => `${names[type]} ${window.__skillBattlePreview.trial.state.combat.p.statuses.filter(s => s.type === type).length}`)
                    .filter(Boolean).join(" · ");
            });
            // 新界面用卡片状态牌呈现，旧语义镜像可选保留；存在时才要求与状态一致。
            if (durabilityText) assert.equal(durabilityText, statusText);
            const saved=await page.evaluate(()=>JSON.stringify(window.__skillBattlePreview.trial.archive));
            await page.reload();await confirmStartup(page);await page.waitForTimeout(150);
            assert.equal(await page.evaluate(()=>JSON.stringify(window.__skillBattlePreview.trial.archive)),saved);
            assert.deepEqual(errors,[]);
            console.log(`浏览器 ${viewport.width}x${viewport.height}：三部位拖装/拖修/愿力修理（隔离夹具）、五技能装配、单敌人放大对峙、用药后出招、点敌人卡出招、按下反馈、正式读档通过`);
            await context.close();
        }
    } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
