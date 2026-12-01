import { ListItemCtrl } from "../../../games/uilib/ListItemCtrl";
import { UIColors, UIAssets } from "../../common/ui/UIStyleTokens";

export interface ILobbySkinItemData {
    label: string;
    meta: string;
    width: number;
    selected: boolean;
}

export class LobbySkinItemCtrl extends ListItemCtrl<ILobbySkinItemData> {
    private background: Laya.GImage;
    private label: Laya.GTextField;
    private meta: Laya.GTextField;

    setComponents(rootNode: Laya.GWidget, _index: number): void {
        this._rootNode = rootNode;
        this.background = rootNode.getChildByName("img_item_bg") as Laya.GImage;
        this.label = rootNode.getChildByName("txt_item_name") as Laya.GTextField;
        this.meta = rootNode.getChildByName("txt_item_meta") as Laya.GTextField;
    }

    update(data: ILobbySkinItemData, _index: number): void {
        this.rootNode.visible = true;
        this.rootNode.size(data.width, 38);
        this.background.size(data.width, 38);
        this.background.src = data.selected
            ? `${UIAssets.warehouseRoot}page-selected.png`
            : `${UIAssets.warehouseRoot}page-normal.png`;
        this.label.text = data.label;
        this.label.color = data.selected ? "#fff0c9" : UIColors.text;
        this.label.bold = data.selected;
        this.meta.pos(data.width - 50, 2);
        this.meta.text = data.meta;
        this.meta.color = data.selected ? UIColors.gold : UIColors.muted;
    }
}
