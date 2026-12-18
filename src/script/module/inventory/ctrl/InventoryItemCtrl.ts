import { ListItemCtrl } from "../../../games/uilib/ListItemCtrl";
import type { InventoryTemplate } from "../types/InventoryTypes";
import { UIColors, UIAssets } from "../../common/ui/UIStyleTokens";

export interface IInventoryItemData {
    template: InventoryTemplate; width: number; height: number; rotated: boolean;
    selected?: boolean; outline?: string;
    footer?: string;
}

export class InventoryItemCtrl extends ListItemCtrl<IInventoryItemData> {
    private frame: Laya.GImage;
    private icon: Laya.GImage;
    private selection: Laya.GWidget;
    private caption: Laya.GTextField;
    private data: IInventoryItemData | null = null;
    setComponents(rootNode: Laya.GWidget, _index: number): void {
        this._rootNode = rootNode;
        // 每个物品只缓存自身组件，内部节点不加入页面映射。
        this.frame = (rootNode.getChildByName("background") || rootNode.getChildByName(`${rootNode.name}Bg`)) as Laya.GImage;
        this.icon = (rootNode.getChildByName("icon") || rootNode.getChildByName(`${rootNode.name}Icon`)) as Laya.GImage;
        this.selection = (rootNode.getChildByName("selection") || rootNode.getChildByName(`${rootNode.name}Selection`)) as Laya.GWidget;
        const text = (rootNode.getChildByName("text") || rootNode.getChildByName(`${rootNode.name}Text`)) as Laya.GWidget;
        if (text) text.visible = false;
        this.caption = (rootNode.getChildByName("caption") || rootNode.getChildByName(`${rootNode.name}Caption`)) as Laya.GTextField;
        if(this.caption){
            this.caption.visible=false;
        }
        this.frame.on(Laya.Event.LOADED,this,this.refreshFrame);
        // 图标异步加载完成后按真实宽高比重新布局，避免首帧按占位尺寸被拉伸成正方形。
        this.icon.on(Laya.Event.LOADED,this,this.refreshIcon);
    }
    update(data: IInventoryItemData, _index: number): void {
        this.data = data;
        const {template:t,width,height,selected,outline} = data;
        this.rootNode.size(width,height); this.rootNode.visible = true; this.rootNode.alpha = 1;
        this.frame.size(width,height); this.frame.visible = true;
        this.frame.src = `${UIAssets.qualityRoot}${t.quality || 1}.png`;
        this.refreshFrame();
        this.icon.src = t.icon; this.icon.visible = true;
        this.refreshIcon();
        if(this.caption){
            this.caption.visible=!!data.footer;
            this.caption.text=data.footer||"";
            this.caption.pos(3,height-23);this.caption.size(width-6,20);
            this.caption.fontSize=12;this.caption.align="center";this.caption.valign="middle";
            this.caption.color=UIColors.gold;
        }
        this.selection.size(width,height); this.selection.visible=!!selected;
        this.selection.graphics.clear();
        if(selected)this.selection.graphics.drawRoundRect(1,1,width-2,height-2,6,6,6,6,null,outline||UIColors.text,2);
    }
    clear(): void {
        this.data=null;
        this.rootNode.visible=true;this.rootNode.alpha=1;
        this.frame.visible=false;this.icon.visible=false;this.selection.visible=false;
        if(this.caption)this.caption.visible=false;
    }
    private refreshIcon(): void {
        const data=this.data;
        if(!data)return;
        const {template:t,width,height,rotated}=data;
        const texture=Laya.loader.getRes(t.icon) as Laya.Texture;
        if(!texture||!texture.width||!texture.height){
            // 纹理尚未加载完成时先收起，等 LOADED 事件到达后再按纹理真实尺寸排版。
            this.icon.size(0,0);
            return;
        }
        const footerHeight=data.footer?20:0;
        const tw=texture.width,th=texture.height;
        const ratio=Math.min((width-12)/(rotated?th:tw),(height-12-footerHeight)/(rotated?tw:th));
        const w=tw*ratio,h=th*ratio;
        this.icon.rotation=rotated?90:0;
        this.icon.size(w,h);
        this.icon.pos((width-(rotated?h:w))/2+(rotated?h:0),(height-footerHeight-(rotated?w:h))/2);
    }
    private refreshFrame(): void {
        const texture=this.frame.texture;
        if(!texture)return;
        if(texture._sizeGrid?.join(",")==="8,8,8,8,0"&&
            this.frame.graphics.cmds.some(c=>c.cmdID===Laya.Draw9GridTextureCmd.ID))return;
        texture._sizeGrid=[8,8,8,8,0];
        const src=this.frame.src;this.frame.src="";this.frame.src=src;
    }
}
