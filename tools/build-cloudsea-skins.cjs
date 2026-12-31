/** 云海大厅共用皮肤。保留原图尺寸、九宫切片与导入信息，只更新底板和控件。 */
const sharp = require('sharp');
const path = require('node:path');
const root = path.resolve(__dirname, '../assets/ui');
const warehouse = 'atlas/module/warehouse/graphite/';
const map = 'atlas/module/expedition/handpainted/';
const battle = 'texture/skillBattle/realm/';
const palette = {
    main: ['#283b40','#142329','#c5a26a'], panel: ['#2c4045','#1b2b30','#86795f'],
    button: ['#40585b','#26383b','#c5a26a'], pressed: ['#1a2d33','#345154','#efcf92'],
    selected: ['#a74c31','#62281e','#f2cb88'], disabled: ['#293436','#20292c','#536064'],
    cell: ['#15242a','#203137','#536467'], locked: ['#101b20','#152227','#344347'],
    hover: ['#49686a','#30494c','#f1d49a'], cool: ['#373c3a','#1e2c30','#d58a52'],
};
function outline(w,h,c,i) {
    const a=Math.max(c-i*.5,1)+i;
    return `M${a} ${i} H${w-a} L${w-i} ${a} V${h-a} L${w-a} ${h-i} H${a} L${i} ${h-a} V${a} Z`;
}
// 大幅弹窗以远山为暗纹，云纹与菱形铜钉只放在留白处，避免挡住正文。
async function landscape(w,h) {
    const sky=await sharp(path.resolve(root,'../../art/reference/lobby/cloudsea-scene.png'))
        .extract({left:0,top:0,width:1120,height:418}).resize(w,h,{fit:'fill'}).grayscale().blur(1.4).png().toBuffer();
    return `<image x="0" y="0" width="${w}" height="${h}" opacity=".095" href="data:image/png;base64,${sky.toString('base64')}"/>`;
}
async function draw(file,kind,cut,trim=0,wide=false) {
    const dest=path.resolve(root,file+'.png');
    const {width:w,height:h}=await sharp(dest).metadata();
    const [top,bottom,edge]=palette[kind], shape=outline(w,h,cut,.75);
    const corners=['','translate('+w+' 0) scale(-1 1)','translate(0 '+h+') scale(1 -1)','translate('+w+' '+h+') scale(-1 -1)'];
    const ornaments=corners.map(t=>`<g transform="${t}"><path d="M8 42 V22 H15 V15 H22 V8 H56 M12 29 V25 H18 V18 H25 V12 H37" fill="none" stroke="#dab77b"/><path d="M8 10 L12 6 L16 10 L12 14Z" fill="#ecc88a"/></g>`).join('');
    const mark=`<path d="M-74 0 H-10 L-5 -3 L0 0 L5 -3 L10 0 H74 M-5 0 L0 4 L5 0" fill="none" stroke="#d3ae71"/><path d="M-3 0 L0 -3 L3 0 L0 3Z" fill="#eacb91"/>`;
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w*2}" height="${h*2}" viewBox="0 0 ${w} ${h}">
      <defs><linearGradient id="face" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
      <clipPath id="mask"><path d="${shape}"/></clipPath></defs>
      <path d="${shape}" fill="url(#face)"/>
      ${wide?`<g clip-path="url(#mask)">${await landscape(w,h)}</g>`:''}
      <path d="${shape}" fill="none" stroke="${edge}" stroke-width="1.5"/>
      ${trim?`<path d="${outline(w,h,cut,trim)}" fill="none" stroke="${edge}" stroke-width="1" opacity=".42"/>`:''}
      ${wide?`${ornaments}<g transform="translate(${w/2} 8)">${mark}</g><g transform="translate(${w/2} ${h-8}) scale(1 -1)">${mark}</g>`:''}
      ${file.endsWith('cell-locked')?'<path d="M23 25 V22 A4 4 0 0 1 31 22 V25" fill="none" stroke="#647276" stroke-width="2"/><rect x="20" y="24" width="14" height="11" rx="2" fill="#647276"/><path d="M27 27 V32" stroke="#16272b" stroke-width="2"/>':''}
    </svg>`;
    await sharp(Buffer.from(svg)).resize(w,h).png().toFile(dest);
}
async function main() {
    await draw('texture/lobby/settings-panel','main',12,8,true);
    await draw('texture/inventory/warehouse-body','main',12,8,true);
    await draw('texture/inventory/tooltip','main',6,3);
    for(const [key,role,c,t] of [['panel','panel',5,0],['panel-strip','main',5,0],['panel-main','main',9,4],['detail-frame','main',7,3],['cell','cell',2,0],['cell-locked','locked',2,0],['page-normal','button',6,3],['page-locked','disabled',6,0],['page-selected','selected',6,3]]) await draw(warehouse+key,role,c,t);
    for(const state of ['normal','pressed','disabled','hover']) {
        const role=state==='normal'?'button':state;
        if(state!=='hover') for(const key of ['button','square']) await draw(warehouse+key+'-'+state,role,3,0);
        for(const key of ['map-button','map-toolbar']) await draw(map+key+'-'+state,role,10,4);
    }
    for(const key of ['map-header-panel','map-player-panel','map-panel','map-notice-panel']) await draw(map+key,'main',7,3);
    await draw(map+'map-slot','cell',3);
    for(const [key,role] of Object.entries({plate:'main',slot:'panel','slot-cool':'cool','btn-cmd':'button','btn-cmd-sel':'selected',chip:'button','chip-cool':'cool','shield-chip':'panel'})) await draw(battle+key,role,key.startsWith('chip')?4:11,key.includes('chip')?0:5);
    // 受击高光在立绘边缘完全淡出，避免显示矩形贴图轮廓。
    for(const [name,tint] of [['flash','#ffe5ba'],['flash-magic','#b4fff0']]) {
        const dest=path.resolve(root,`texture/skillBattle/cards/ui/${name}.png`);
        const {width,height}=await sharp(dest).metadata();
        const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
            <defs><radialGradient id="glow"><stop stop-color="#fffdf3"/><stop offset=".45" stop-color="${tint}" stop-opacity=".54"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient></defs>
            <rect width="100%" height="100%" fill="url(#glow)"/></svg>`;
        await sharp(Buffer.from(svg)).png().toFile(dest);
    }
    const scene=path.resolve(root,'../../art/reference/lobby/cloudsea-scene.png');
    await sharp(scene).resize(2560,1440).blur(3.5).modulate({brightness:.81,saturation:.78}).png().toFile(path.resolve(root,'texture/common/hub_background.png'));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
