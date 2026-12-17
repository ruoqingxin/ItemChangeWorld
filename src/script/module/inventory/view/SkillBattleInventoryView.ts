import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { closeInventoryScreen } from "../../gameplay/utils/GameplayNavigation";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { WarehouseController } from "../controller/WarehouseController";
import { InventoryGridItemCtrl } from "../ctrl/InventoryGridItemCtrl";
import { WarehouseSkinUtils } from "../utils/WarehouseSkinUtils";

export class SkillBattleInventoryView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/inventory/SkillBattleInventoryView.lh"; }
    private panel: WarehouseController;
    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        const lists = {
            safe:this.elems.getList<InventoryGridItemCtrl>("list_safe_cells"),
            bag:this.elems.getList<InventoryGridItemCtrl>("list_bag_cells"),
            source:this.elems.getList<InventoryGridItemCtrl>("list_source_cells"),
        };
        for(const list of Object.values(lists)){
            list.itemCtrl=InventoryGridItemCtrl;list.isVirtual=false;list.autoSelectOnChange=false;
            list.rootNode.itemTemplate=Laya.loader.getRes("ui/prefab/common/inventory/InventoryGridCell.lh");
        }
        this.panel = new WarehouseController(this,GameplayManager.getMapTrial(),lists);
        this.addClickListener(this.getElement("btn_close"), closeInventoryScreen);
    }
    onOpen(): void {
        this.panel.openHubScreen();
        this.panel.resizeTo(this.view);
    }
    /** 从符箓区域等全屏弹窗返回时立即刷新符箓匣与列表，不等下一次定时轮询。 */
    protected onDisplayChange(active: boolean): void {
        if (active && this.panel?.opened) this.panel.refresh();
    }
    protected onClose(): void { this.panel?.suspend(); }
}
