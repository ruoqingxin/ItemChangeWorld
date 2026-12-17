import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";
import { InventoryGridItemCtrl } from "../ctrl/InventoryGridItemCtrl";
import { WarehouseSkinUtils } from "../utils/WarehouseSkinUtils";
import { TalismanAreaController, type TalismanAreaContext } from "../controller/TalismanAreaController";

/** 符箓区域弹窗：五格装配符槽与 12×6 格（18 槽）专用储物区，右侧随来源显示仓库符箓或坊市符箓货架。 */
export class TalismanAreaView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/inventory/TalismanAreaView.lh"; }
    private panel: TalismanAreaController;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        const source = this.elems.getList<InventoryGridItemCtrl>("list_source_cells");
        source.itemCtrl = InventoryGridItemCtrl;
        source.isVirtual = false;
        source.autoSelectOnChange = false;
        source.rootNode.itemTemplate = Laya.loader.getRes("ui/prefab/common/inventory/InventoryGridCell.lh");
        this.panel = new TalismanAreaController(this, GameplayManager.getMapTrial(), { source });
        this.addClickListener(this.getElement("btn_close"), () => this.close());
    }

    onOpen(context: TalismanAreaContext = "inventory"): void {
        this.panel.open(context);
        this.panel.resizeTo(this.view);
    }

    protected onClose(): void {
        this.panel?.suspend();
    }
}
