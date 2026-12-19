import { ListItemCtrl } from "../../../games/uilib/ListItemCtrl";
import { UIAssets, qualityColor } from "../../common/ui/UIStyleTokens";

export interface ITalismanRecipeItemData {
    name: string;
    icon: string;
    quality: number;
    state: string;
    stateColor: string;
    selected: boolean;
}

/** 制符列表单行：底板、符箓图标、名称与可制状态。 */
export class TalismanRecipeItemCtrl extends ListItemCtrl<ITalismanRecipeItemData> {
    private bg: Laya.GImage;
    private icon: Laya.GImage;
    private nameText: Laya.GTextField;
    private stateText: Laya.GTextField;

    setComponents(rootNode: Laya.GWidget, _index: number): void {
        this._rootNode = rootNode;
        this.bg = rootNode.getChildByName("img_item_bg") as Laya.GImage;
        this.icon = rootNode.getChildByName("img_item_icon") as Laya.GImage;
        this.nameText = rootNode.getChildByName("txt_item_name") as Laya.GTextField;
        this.stateText = rootNode.getChildByName("txt_item_state") as Laya.GTextField;
    }

    update(data: ITalismanRecipeItemData, _index: number): void {
        this.rootNode.visible = true;
        this.rootNode.size(428, 48);
        this.bg.size(428, 48);
        this.bg.src = `${UIAssets.warehouseRoot}${data.selected ? "page-selected.png" : "page-normal.png"}`;
        this.icon.src = data.icon;
        this.icon.visible = true;
        this.nameText.text = data.name;
        this.nameText.color = data.selected ? "#fff0c9" : qualityColor(data.quality);
        this.nameText.bold = data.selected;
        this.stateText.text = data.state;
        this.stateText.color = data.stateColor;
    }
}
