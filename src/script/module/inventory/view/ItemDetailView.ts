import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import type { InventoryTemplate } from "../types/InventoryTypes";
import type { EquipmentInstance } from "../../skillBattle/types/CombatTypes";
import { QUALITY_NAMES, STAT_NAMES, traitDescription } from "../../skillBattle/utils/CombatConfig";
import { UITheme, qualityColor } from "../../common/ui/UIStyleTokens";
import { TALISMANS } from "../../skillBattle/realm/RealmCatalog";
import { describeTalisman } from "../../skillBattle/realm/TalismanText";
import { InventoryRules } from "../utils/InventoryRules";
import { WarehouseSkinUtils } from "../utils/WarehouseSkinUtils";

export interface IItemDetailRequest {
    template: InventoryTemplate;
    durability: number | null;
    rotated: boolean;
    anchor: Laya.GWidget;
    equipment?: EquipmentInstance;
    action?: string;
    extra?: string;
    actionEnabled?: boolean;
    perform?(): void;
    closed?(): void;
}

/** 详情正文的语义色，均配深色底板使用。 */
const DETAIL_COLORS = {
    value: "#d0c4b4",
    label: UITheme.muted500,
    jade: "#8fa591",
    gold: "#ecc08a",
    danger: "#d0907f",
} as const;

function escapeHtml(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 内核只解析 font / b / i / u / br 等基础标签，不支持 span 的 style 属性。 */
function tint(value: string, color: string, bold = false): string {
    const text = escapeHtml(value);
    return `<font color="${color}">${bold ? `<b>${text}</b>` : text}</font>`;
}

function label(value: string): string {
    return tint(value, DETAIL_COLORS.label);
}

export class ItemDetailView extends UIBaseView {
    get layer(): UILayer { return UILayer.OnlyTip; }
    get path(): string { return "ui/prefab/module/inventory/ItemDetailView.lh"; }
    private panel: Laya.GWidget;
    private frame: Laya.GImage;
    private title: Laya.GTextField;
    private detail: Laya.GTextField;
    private action: Laya.GWidget;
    private actionText: Laya.GTextField;
    private request: IItemDetailRequest | null = null;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.panel=this.getElement("box_item_detail");
        this.frame=this.getElement("img_detail_frame");
        this.title=this.getElement("txt_item_name");
        this.detail=this.getElement("txt_item_detail");
        this.detail.html=true;
        this.action=this.getElement("btn_item_action");
        this.actionText=this.getElement("txt_item_action");
        this.addClickListener(this.action,()=>{
            const perform=this.request?.perform;this.close();perform?.();
        });
        this.addClickListener(this.getElement("btn_close"),this.close);
    }

    onOpen(request: IItemDetailRequest): void {
        // 详情含操作按钮，由外部点击关闭，避免提示层在松手时抢先关闭。
        Laya.stage.off(Laya.Event.MOUSE_UP,this,this.close);
        this.request=request;
        const t=request.template,w=request.rotated?t.height:t.width,h=request.rotated?t.width:t.height;
        const quality=this.qualityIndex(t.quality),color=qualityColor(quality);
        this.title.text=t.name;
        this.title.color=color;
        this.title.bold=true;
        this.detail.text=this.describe(request,quality,w,h);
        this.action.visible=!!request.action;this.actionText.text=request.action||"";
        this.action.mouseEnabled=request.actionEnabled!==false;
        this.action.alpha=request.actionEnabled===false?0.45:1;
        this.fitPanel(!!request.action);
        this.placeNearItem();
        Laya.stage.on(Laya.Event.MOUSE_DOWN,this,this.onPointerDown);
        Laya.stage.on(Laya.Event.KEY_DOWN,this,this.onKeyDown);
        Laya.stage.on(Laya.Event.RESIZE,this,this.onResize);
    }

    /** 模板品质缺失或越界时只按普通显示，与品质框的回退规则一致。 */
    private qualityIndex(value: number): number {
        return Number.isInteger(value) && value >= 1 && value <= QUALITY_NAMES.length ? value : 1;
    }

    private describe(request: IItemDetailRequest, quality: number, width: number, height: number): string {
        const t=request.template,e=request.equipment;
        const color=qualityColor(quality);
        const lines:string[]=[];
        const meta=[tint(QUALITY_NAMES[quality-1],color,true),tint(`${width}×${height}${request.rotated?" · 旋转":""}`,DETAIL_COLORS.label),tint(`重量 ${t.weight}`,DETAIL_COLORS.label)];
        lines.push(meta.join(tint("  ·  ",DETAIL_COLORS.label)));
        if(e){
            const dur=request.durability??0;
            const low=e.maxDurability>0&&dur<=Math.max(1,Math.floor(e.maxDurability*0.25));
            lines.push(`${label("耐久")} ${tint(`${dur}/${e.maxDurability}`,dur<=0?DETAIL_COLORS.danger:low?DETAIL_COLORS.gold:DETAIL_COLORS.value)}`);
            lines.push(`${label("主属性")} ${tint(`${STAT_NAMES[e.main]} +${e.mainValue}`,DETAIL_COLORS.jade,true)}`);
            lines.push(`${label("副属性")} ${tint(`${STAT_NAMES[e.sub]} +${e.subValue}`,DETAIL_COLORS.jade,true)}`);
            const trait=traitDescription(e),split=trait.indexOf("：");
            lines.push(split>0?`${label("特性")} ${tint(trait.slice(0,split),DETAIL_COLORS.gold,true)}${tint(trait.slice(split),DETAIL_COLORS.value)}`:`${label("特性")} ${tint(trait,DETAIL_COLORS.value)}`);
            if(e.kills)lines.push(`${label("探索击杀")} ${tint(String(e.kills),DETAIL_COLORS.value)}`);
            if(dur<=0)lines.push(tint("零耐久：主副属性减半",DETAIL_COLORS.danger,true));
        }
        if(t.kind==="talisman"){
            const effect=this.talismanEffect(t);
            if(effect)lines.push(`${label("效果")} ${tint(effect,DETAIL_COLORS.value)}`);
        }
        if(t.kind==="container")lines.push(`${label("容量")} ${tint(`${t.bagWidth*t.bagHeight} 格`,DETAIL_COLORS.jade)}  ${label("承重")} ${tint(`+${t.weightLimit}`,DETAIL_COLORS.jade)}`);
        if(t.kind==="repair")lines.push(`${label("修理")} ${tint(t.repairAmount===-1?"全部耐久":`+${t.repairAmount} 耐久`,DETAIL_COLORS.jade)}`);
        if(t.kind==="stamina")lines.push(`${label("恢复体力")} ${tint(String(t.staminaRestore),DETAIL_COLORS.jade)}`);
        lines.push(tint(t.safe?"可放归真匣":"禁止归真匣",t.safe?DETAIL_COLORS.jade:DETAIL_COLORS.danger));
        if(request.extra){
            for(const row of request.extra.split("\n"))if(row)lines.push(tint(row,DETAIL_COLORS.gold));
        }
        return lines.join("<br>");
    }

    /** 符箓效果取自实时符箓目录，与演武符牌共用同一份描述；目录缺失时不影响其他信息显示。 */
    private talismanEffect(template: InventoryTemplate): string {
        let code: string;
        try {
            code=InventoryRules.talismanCode(template);
        } catch {
            return "";
        }
        const def=TALISMANS.find(row=>row.id===code);
        return def?describeTalisman(def):"";
    }

    /** 正文按自然高度收放面板；超长文本允许面板增高，最后再由 placeNearItem 整体缩放适配视口。 */
    private fitPanel(hasAction: boolean): void {
        const maxDetail=420;
        const padding=this.detail.padding,padY=(padding[0]??0)+(padding[2]??0);
        this.panel.scale(1,1);
        // 正文 overflow 为 visible、wordWrap 开启：textHeight 是真实换行后的自然高度，不会再被 shrink 整段缩小。
        this.detail.height=maxDetail;
        const natural=Math.ceil(this.detail.textHeight);
        const measured=natural>0?natural:this.detail.fontSize*2;
        const detailHeight=Math.max(20,Math.min(maxDetail,measured+padY));
        const actionY=64+detailHeight+14;
        const panelHeight=Math.max(180,hasAction?actionY+40+16:64+detailHeight+20);
        this.detail.height=detailHeight;
        this.panel.height=panelHeight;
        this.frame.height=panelHeight;
        this.action.y=actionY;
    }

    private placeNearItem(): void {
        const anchor=this.request?.anchor;
        if(!anchor||anchor.destroyed||!anchor.visible){this.close();return;}
        const parent=this.panel.parent as Laya.GWidget;
        const start=parent.globalToLocal(anchor.localToGlobal(new Laya.Point()));
        const end=parent.globalToLocal(anchor.localToGlobal(new Laya.Point(anchor.width,anchor.height)));
        const topLeft=parent.globalToLocal(new Laya.Point());
        const bottomRight=parent.globalToLocal(new Laya.Point(Laya.stage.width,Laya.stage.height));
        const margin=12,gap=10,width=bottomRight.x-topLeft.x,height=bottomRight.y-topLeft.y;
        const scale=Math.min(1,(width-margin*2)/this.panel.width,(height-margin*2)/this.panel.height);
        this.panel.scale(scale,scale);
        const panelWidth=this.panel.width*scale,panelHeight=this.panel.height*scale;
        // 优先贴物品右侧，右侧不足则翻到左侧，再限制到完整视口内。
        const right=end.x+gap,left=start.x-gap-panelWidth;
        const x=right+panelWidth<=bottomRight.x-margin?right:left>=topLeft.x+margin?left:start.x;
        this.panel.pos(
            Math.max(topLeft.x+margin,Math.min(x,bottomRight.x-margin-panelWidth)),
            Math.max(topLeft.y+margin,Math.min(start.y,bottomRight.y-margin-panelHeight)));
    }

    private onResize(): void { Laya.timer.callLater(this,this.placeNearItem); }
    private onPointerDown(event: Laya.Event): void {
        for(let node=event.target as Laya.Node;node;node=node.parent)if(node===this.panel)return;
        this.close();
    }
    private onKeyDown(event: Laya.Event): void {
        if((event.nativeEvent as KeyboardEvent)?.key==="Escape")this.close();
    }
    protected onClose(): void {
        Laya.stage.off(Laya.Event.MOUSE_DOWN,this,this.onPointerDown);
        Laya.stage.off(Laya.Event.KEY_DOWN,this,this.onKeyDown);
        Laya.stage.off(Laya.Event.RESIZE,this,this.onResize);
        Laya.timer.clearAll(this);
        const request=this.request;this.request=null;request?.closed?.();
    }
}
