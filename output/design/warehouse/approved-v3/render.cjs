const path=require('node:path');
const fs=require('node:fs/promises');
const root='E:/NowChange/ItemChangeWorld';
const {chromium}=require(path.join(root,'node_modules/playwright'));
const sharp=require(path.join(root,'node_modules/sharp'));
const {confirmStartup}=require(path.join(root,'tools/lobby-save-test-utils.cjs'));
const assets=path.join(__dirname,'../approved-v2/assets');
const prepared=new Map();
let calm=false;

// 预览只调整底板材质与普通格线，保留原有透明边缘和物品资源。
async function soften(name,buffer){
 if(!name.startsWith('panel-')&&name!=='cell')return buffer;
 const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const w=info.width,h=info.height;
 const margin=Math.min(name==='panel-main'?15:name==='panel-detail'?12:9,Math.floor(Math.min(w,h)/3));
 let sum=[0,0,0],count=0;
 for(let y=margin;y<h-margin;y++)for(let x=margin;x<w-margin;x++){
  const i=(y*w+x)*4;if(data[i+3]<128)continue;
  for(let k=0;k<3;k++)sum[k]+=data[i+k];count++;
 }
 if(!count)return buffer;
 const mean=sum.map(v=>v/count);
 const lum=mean[0]*0.2126+mean[1]*0.7152+mean[2]*0.0722;
 const target=mean.map(v=>lum+(v-lum)*0.72+0.7);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,d=Math.min(x,y,w-1-x,h-1-y);
  if(name==='cell'){
   const center=target.map(v=>v+0.8);
   const interior=Math.max(0,Math.min(1,(d-3)/3));
   for(let k=0;k<3;k++){
    const flat=center[k]+(data[i+k]-mean[k])*0.24;
    const quietEdge=data[i+k]*0.53+center[k]*0.47;
    data[i+k]=Math.max(0,Math.min(255,Math.round(quietEdge*(1-interior)+flat*interior)));
   }
  }else{
   const blend=Math.max(0,Math.min(1,(d-margin)/5));
   for(let k=0;k<3;k++){
    const flat=target[k]+(data[i+k]-mean[k])*0.23;
    data[i+k]=Math.max(0,Math.min(255,Math.round(data[i+k]*(1-blend)+flat*blend)));
   }
  }
 }
 return sharp(data,{raw:{width:w,height:h,channels:4}}).png().toBuffer();
}

// 在预览中按控件尺寸执行九宫绘制，固定角区不随面板拉伸。
async function skin(name,width,height){
 const key=`${calm?'calm':'base'}-${name}-${width}-${height}`;
 if(prepared.has(key))return prepared.get(key);
 const file=path.join(assets,name+'.png');
 const meta=await sharp(file).metadata();
 const icon=/hint-|avatar|arrow-|^close$|^sort$|^sell$|^repair$|^lock$|^rotate$/.test(name);
 let result;
 if(icon){result=await sharp(file).resize(width,height,{fit:'contain',background:'#00000000'}).png().toBuffer();}
 else{
  const sourceCorner=Math.min(name==='panel-main'?62:name==='panel-detail'?37:name.startsWith('page-')?56:24,Math.floor(meta.width/3),Math.floor(meta.height/3));
  const corner=Math.min(name==='panel-main'?13:name==='panel-detail'?10:name.startsWith('page-')?10:name==='cell'?4:name.startsWith('panel-')?7:5,Math.floor(width/3),Math.floor(height/3));
  const sx=[0,sourceCorner,meta.width-sourceCorner,meta.width],sy=[0,sourceCorner,meta.height-sourceCorner,meta.height];
  const dx=[0,corner,width-corner,width],dy=[0,corner,height-corner,height];
  const pieces=[];
  for(let y=0;y<3;y++)for(let x=0;x<3;x++)pieces.push({input:await sharp(file).extract({left:sx[x],top:sy[y],width:sx[x+1]-sx[x],height:sy[y+1]-sy[y]}).resize(dx[x+1]-dx[x],dy[y+1]-dy[y],{fit:'fill'}).png().toBuffer(),left:dx[x],top:dy[y]});
  result=await sharp({create:{width,height,channels:4,background:'#00000000'}}).composite(pieces).png().toBuffer();
 }
 if(calm)result=await soften(name,result);
 prepared.set(key,result);
 return result;
}
function assetFor(n){
 const file=path.basename(n.src,'.png');
 if(n.src.includes('/graphite/')){
  if(file==='panel')return ['invLeftPanel','invRightPanel'].includes(n.name)&&n.width>300?'panel-main':n.name==='img_battle_well'||n.name==='invBagLimitPanel'?'panel-strip':'panel-inner';
  if(file==='detail-frame'||file==='detail-fill')return file==='detail-frame'?'panel-detail':null;
  return file;
 }
 if(n.src.includes('/jade/')&&(/hint-|avatar-frame/.test(file)))return file;
 return null;
}
async function apply(page){
 const nodes=await page.evaluate(()=>{
  const found=[];let index=0;
  function walk(n){
   if(n instanceof Laya.GImage){
    if(!n.__previewOriginal)n.__previewOriginal=n.src;
    n.__previewId=index++;
    if(n.__previewOriginal.includes('/warehouse/'))found.push({id:n.__previewId,name:n.name,src:n.__previewOriginal,width:Math.max(1,Math.round(n.width)),height:Math.max(1,Math.round(n.height))});
   }
   for(let i=0;i<n.numChildren;i++)walk(n.getChildAt(i));
  }
  walk(Laya.stage);return found;
 });
 const updates=[];
 for(const n of nodes){const asset=assetFor(n);if(!asset)continue;
  const key=`${calm?'calm':'base'}-${asset}-${n.width}-${n.height}`;
  await skin(asset,n.width,n.height);updates.push({id:n.id,key});
 }
 await page.evaluate(async updates=>{
  const textures=new Map();
  await Promise.all(updates.map(async u=>{const texture=await Laya.loader.load('/__skin_preview/'+u.key+'.png');textures.set(u.id,texture);}));
  function walk(n){
   if(n instanceof Laya.GImage&&textures.has(n.__previewId)){n.autoSize=false;n.texture=textures.get(n.__previewId);}
   if(n instanceof Laya.GTextField&&n.text)n.color='#e4dccd';
   for(let i=0;i<n.numChildren;i++)walk(n.getChildAt(i));
  }
  walk(window.__skillBattlePreview.view.view);
  const tip=window.__skillBattlePreview.ui.topView;
  if(tip&&tip!==window.__skillBattlePreview.view)walk(tip.view);
 },updates);
 await page.waitForTimeout(180);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe')});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const page=await context.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/__skin_preview/*.png',async route=>{
   const key=path.basename(new URL(route.request().url()).pathname,'.png');
   const bytes=prepared.get(key);if(!bytes)throw Error('Missing preview texture '+key);
   await route.fulfill({contentType:'image/png',body:bytes});
  });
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
  await page.waitForTimeout(350);await apply(page);
  const before=await page.screenshot({path:path.join(__dirname,'背包调整前.png')});
  calm=true;await apply(page);
  const after=await page.screenshot({path:path.join(__dirname,'背包风格组合预览_减淡版.png')});
  await sharp({create:{width:2560,height:720,channels:4,background:'#111111'}}).composite([
   {input:before,left:0,top:0},{input:after,left:1280,top:0}
  ]).png().toFile(path.join(__dirname,'背包前后对照_左原版右减淡版.png'));
  const metrics=await page.evaluate(()=>{
   const p=window.__skillBattlePreview.panel;
   return {warehouseCells:p.lists.source.arrayLen,bagCells:p.lists.bag.arrayLen,warehouseColumns:8,bagColumns:7,viewport:[Laya.stage.width,Laya.stage.height],visibleItems:p.visibleItems.length};
  });
  // 使用现有装备入口展示真实物品详情浮层。
  await page.evaluate(()=>window.__skillBattlePreview.panel.nodes.invWeapon.event(Laya.Event.CLICK));
  await page.waitForTimeout(250);await apply(page);
  await page.screenshot({path:path.join(__dirname,'背包风格组合预览_详情减淡版.png')});
  const region={left:1080,top:575,width:100,height:15};
  const oldStats=await sharp(await sharp(before).extract(region).png().toBuffer()).stats(),newStats=await sharp(await sharp(after).extract(region).png().toBuffer()).stats();
  const texture={region,beforeStd:oldStats.channels.slice(0,3).map(c=>c.stdev),afterStd:newStats.channels.slice(0,3).map(c=>c.stdev)};
  await fs.writeFile(path.join(__dirname,'preview-check.json'),JSON.stringify({metrics,texture,errors,source:'用户确认的细修素材图',scope:'独立预览；只调整面板材质与普通空格边线；未修改正式预制体、代码或玩家存档'},null,2));
  if(errors.length)throw Error(errors.join('\n'));
  console.log(JSON.stringify({metrics,errors,output:__dirname}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
