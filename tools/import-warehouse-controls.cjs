/** 从已确认原图重建暖炭灰、哑铜细边的正式操作 UI，保留已有资源 UUID。 */
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'art/reference/warehouse/fixed-ui-approved-source.png');
const target = path.join(root, 'assets/ui/atlas/module/warehouse/graphite');
// 名称、原图裁切范围、导入尺寸、固定角区；运行时与 IDE 使用相同九宫参数。
const assets = [
    ['panel-main', [160,30,837,347], [256,256], 13],
    ['panel', [914,32,1577,347], [256,256], 7, 'panel-inner'],
    ['detail-frame', [1659,26,1962,351], [360,420], 10, 'panel-detail'],
    ['panel-strip', [2043,136,2627,248], [256,64], 7],
    ['cell', [302,379,534,609], [54,54], 4],
    ['hint-weapon', [297,626,545,865], [96,136], 0],
    ['hint-armor', [791,628,1044,866], [116,116], 0],
    ['hint-accessory', [1263,628,1454,867], [104,104], 0],
    ['hint-container', [1720,632,1958,866], [108,108], 0],
    ['avatar-frame', [2196,621,2483,873], [144,144], 0],
    ['button-normal', [328,896,962,986], [160,48], 5],
    ['button-pressed', [1061,896,1694,986], [160,48], 5],
    ['button-disabled', [1794,896,2428,986], [160,48], 5],
    ['square-normal', [568,1100,718,1221], [48,48], 5],
    ['square-pressed', [1301,1100,1452,1221], [48,48], 5],
    ['square-disabled', [2035,1100,2186,1221], [48,48], 5],
    ['page-normal', [226,1253,570,1370], [60,40], 10],
    ['page-selected', [721,1253,1066,1370], [60,40], 10],
    ['page-locked', [1229,1253,1573,1370], [60,40], 10],
    ['scroll-track', [1793,1224,1847,1390], [8,166], 2],
    ['scroll-normal', [2092,1234,2157,1380], [10,64], 3],
    ['scroll-pressed', [2431,1234,2493,1380], [10,64], 3],
    ['arrow-left', [180,1404,264,1516], [64,64], 0],
    ['arrow-right', [443,1404,526,1516], [64,64], 0],
    ['close', [1180,1405,1296,1517], [64,64], 0],
    ['sell', [1664,1400,1821,1520], [64,64], 0],
    ['lock', [2206,1398,2313,1521], [64,64], 0],
];

async function crop(bounds) {
    const [left,top,right,bottom] = bounds;
    let image = await sharp(source).extract({left,top,width:right-left,height:bottom-top}).ensureAlpha().png().toBuffer();
    const {data,info} = await sharp(image).raw().toBuffer({resolveWithObject:true});
    let x0=info.width,y0=info.height,x1=-1,y1=-1;
    for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[(y*info.width+x)*4+3]>4){
        x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
    }
    if(x1<0)throw Error('裁切范围没有有效透明轮廓');
    return sharp(image).extract({left:x0,top:y0,width:x1-x0+1,height:y1-y0+1}).png().toBuffer();
}

async function slice(image,name,width,height,corner) {
    if(!corner)return sharp(image).resize(width,height,{fit:'contain',background:'#00000000'}).png().toBuffer();
    const meta = await sharp(image).metadata();
    const sc = Math.min(name==='panel-main'?62:name==='panel-detail'?37:name.startsWith('page-')?56:24,
        Math.floor(meta.width/3),Math.floor(meta.height/3));
    const sx=[0,sc,meta.width-sc,meta.width],sy=[0,sc,meta.height-sc,meta.height];
    const dx=[0,corner,width-corner,width],dy=[0,corner,height-corner,height];
    const pieces=[];
    for(let y=0;y<3;y++)for(let x=0;x<3;x++)pieces.push({
        input:await sharp(image).extract({left:sx[x],top:sy[y],width:sx[x+1]-sx[x],height:sy[y+1]-sy[y]})
            .resize(dx[x+1]-dx[x],dy[y+1]-dy[y],{fit:'fill'}).png().toBuffer(),left:dx[x],top:dy[y]});
    return sharp({create:{width,height,channels:4,background:'#00000000'}}).composite(pieces).png().toBuffer();
}

async function soften(name,buffer) {
    if(!name.startsWith('panel-')&&name!=='cell')return buffer;
    const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const w=info.width,h=info.height;
    const margin=Math.min(name==='panel-main'?15:name==='panel-detail'?12:9,Math.floor(Math.min(w,h)/3));
    const sum=[0,0,0];let count=0;
    for(let y=margin;y<h-margin;y++)for(let x=margin;x<w-margin;x++){
        const i=(y*w+x)*4;if(data[i+3]<128)continue;
        for(let k=0;k<3;k++)sum[k]+=data[i+k];count++;
    }
    if(!count)throw Error('面板内部没有有效像素');
    const mean=sum.map(v=>v/count),lum=mean[0]*0.2126+mean[1]*0.7152+mean[2]*0.0722;
    const target=mean.map(v=>lum+(v-lum)*0.72+0.7);
    // 与确认预览一致：仅减淡底板和普通格线，原始透明度不变。
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=(y*w+x)*4,d=Math.min(x,y,w-1-x,h-1-y);
        for(let k=0;k<3;k++){
            let value;
            if(name==='cell'){
                const center=target[k]+0.8,interior=Math.max(0,Math.min(1,(d-3)/3));
                value=(data[i+k]*0.53+center*0.47)*(1-interior)+(center+(data[i+k]-mean[k])*0.24)*interior;
            }else{
                const blend=Math.max(0,Math.min(1,(d-margin)/5));
                value=data[i+k]*(1-blend)+(target[k]+(data[i+k]-mean[k])*0.23)*blend;
            }
            data[i+k]=Math.max(0,Math.min(255,Math.round(value)));
        }
    }
    return sharp(data,{raw:{width:w,height:h,channels:4}}).png().toBuffer();
}

async function main() {
    const meta=await sharp(source).metadata();
    if(meta.width!==2752||meta.height!==1536)throw Error('原图必须为已确认的 2752×1536 素材图');
    await fs.mkdir(target,{recursive:true});
    const manifest=[];
    for(const [name,bounds,[w,h],corner,alias] of assets){
        const file=path.join(target,name+'.png'),metaFile=file+'.meta',styleName=alias||name;
        await fs.writeFile(file,await soften(styleName,await slice(await crop(bounds),styleName,w,h,corner)));
        let data;
        try{data=JSON.parse(await fs.readFile(metaFile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;data={uuid:randomUUID()};}
        const grid=corner?[corner,corner,corner,corner,0]:undefined;
        data.importer={textureType:2,sRGB:true,premultiplyAlpha:true,generateMipmap:false,...(grid?{sizeGrid:grid}:{})};
        await fs.writeFile(metaFile,JSON.stringify(data,null,2)+'\n');
        manifest.push({name,sourceBounds:bounds,size:[w,h],sizeGrid:grid||null});
    }
    await fs.writeFile(path.join(root,'art/reference/warehouse/fixed-ui-manifest.json'),JSON.stringify({
        style:'暖炭灰底、哑铜细边、低对比微纹理、柔和米白字',source:path.relative(root,source).replaceAll('\\','/'),assets:manifest
    },null,2)+'\n');
    console.log(`已重建 ${manifest.length} 张正式操作 UI 资源；已有 UUID 保持。`);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
