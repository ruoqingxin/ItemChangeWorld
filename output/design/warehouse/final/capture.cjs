const path=require('node:path');
const fs=require('node:fs/promises');
const root='E:/NowChange/ItemChangeWorld';
const {chromium}=require(path.join(root,'node_modules/playwright'));
const sharp=require(path.join(root,'node_modules/sharp'));
const {confirmStartup}=require(path.join(root,'tools/lobby-save-test-utils.cjs'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe')});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const page=await context.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:18098');await confirmStartup(page);
  await page.evaluate(()=>window.__skillBattlePreview.view.getElement('btn_warehouse').event(Laya.Event.CLICK));
  await page.waitForFunction(()=>window.__skillBattlePreview.panel?.opened);
  await page.waitForTimeout(400);
  await page.evaluate(()=>{
   const v=window.__skillBattlePreview,p=v.panel,s=v.trial.data.save.state,c=p.config.templates;
   // 演示物品只存在于本次独立浏览器内存中，不提交存档。
   const picks=[['weapon',3],['weapon',4],['armor',2],['accessory',4],['container',3],['book',3],['material',2]];
   for(const [kind,quality]of picks){const t=c.find(t=>t.kind===kind&&t.quality===quality&&t.icon);if(t)s.items.push({uid:'preview-'+kind+'-'+quality,templateId:t.id,location:{space:'warehouse'},durability:null});}
   s.bagColumns=7;s.items.find(i=>i.location.space==='container').templateId=1205;
   for(const [id,x,y]of [[301,2,0],[302,3,0],[309,0,1]]){const t=c.find(t=>t.id===id);if(t)s.items.push({uid:'preview-bag-'+id,templateId:id,location:{space:'bag',x,y,rotated:false},durability:null});}
   p.refresh();
  });
  await page.waitForTimeout(350);
  const actual=await page.screenshot({path:path.join(__dirname,'背包正式替换.png')});
  const approved=await fs.readFile(path.join(root,'document/UI风格设计/背包组合预览/背包风格组合预览_减淡版.png'));
  await sharp({create:{width:2560,height:720,channels:4,background:'#111111'}}).composite([
   {input:approved,left:0,top:0},{input:actual,left:1280,top:0}
  ]).png().toFile(path.join(__dirname,'定版对照_左确认图右正式界面.png'));
  const metrics=await page.evaluate(()=>{
   const p=window.__skillBattlePreview.panel;
   return {warehouseCells:p.lists.source.arrayLen,bagCells:p.lists.bag.arrayLen,warehouseColumns:8,bagColumns:7,viewport:[Laya.stage.width,Laya.stage.height],visibleItems:p.visibleItems.length};
  });
  // 使用现有装备入口展示真实物品详情浮层。
  await page.evaluate(()=>window.__skillBattlePreview.panel.nodes.invWeapon.event(Laya.Event.CLICK));
  await page.waitForTimeout(250);
  await page.screenshot({path:path.join(__dirname,'背包正式替换_详情.png')});
  const resources=await page.evaluate(()=>{
   const nodes=[];function walk(n){if(n instanceof Laya.GImage&&n.src.includes('/warehouse/'))nodes.push({name:n.name,src:n.src,sizeGrid:n.texture?._sizeGrid});for(let i=0;i<n.numChildren;i++)walk(n.getChildAt(i));}walk(window.__skillBattlePreview.view.view);return nodes;
  });
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:844,height:390});await page.waitForTimeout(250);
  await page.screenshot({path:path.join(__dirname,'背包正式替换_手机.png')});
  await fs.writeFile(path.join(__dirname,'正式替换验证.json'),JSON.stringify({metrics,resources,errors,scope:'直接加载正式资源和预制体；没有拦截贴图或临时替换；演示物品仅存在独立浏览器内存'},null,2));
  if(errors.length)throw Error(errors.join('\n'));
  console.log(JSON.stringify({metrics,errors,output:__dirname}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
