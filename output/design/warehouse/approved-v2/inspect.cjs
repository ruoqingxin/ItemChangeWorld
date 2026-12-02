const path = require('node:path');
const fs = require('node:fs/promises');
const root = 'E:/NowChange/ItemChangeWorld';
const {chromium} = require(path.join(root, 'node_modules/playwright'));
const {confirmStartup} = require(path.join(root, 'tools/lobby-save-test-utils.cjs'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:path.join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe')});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.on('pageerror',e=>process.stderr.write(e.message+'\n'));
  await page.goto('http://127.0.0.1:18098');
  await confirmStartup(page);
  await page.evaluate(()=>window.__skillBattlePreview.view.getElement('btn_warehouse').event(Laya.Event.CLICK));
  await page.waitForFunction(()=>window.__skillBattlePreview.panel?.opened);
  await page.waitForTimeout(700);
  await page.screenshot({path:path.join(__dirname,'before.png')});
  const info=await page.evaluate(()=>{
   const v=window.__skillBattlePreview,p=v.panel,images=[];
   function walk(n){if(n instanceof Laya.GImage)images.push({name:n.name,src:n.src,width:n.width,height:n.height,sizeGrid:n.sizeGrid,textureGrid:n.texture?.sizeGrid});for(let i=0;i<n.numChildren;i++)walk(n.getChildAt(i));}
   walk(v.view.view);
   return {images,templates:p.config.templates.slice(0,12),items:p.state.items};
  });
  await fs.writeFile(path.join(__dirname,'scene.json'),JSON.stringify(info,null,2));
  console.log(JSON.stringify({images:info.images.filter(x=>/panel|hint|portrait|frame|button/.test(x.src)),items:info.items}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
