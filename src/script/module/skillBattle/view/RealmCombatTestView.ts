import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { RealmCombatTestController } from "../controller/RealmCombatTestController";
import { openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import {
    findNodeByName,
    INSTANCE_NODE,
} from "../render/SkillBattleCombatRenderer";

/** 凡阶实时战斗独立演武页，不进入探索或存档流程。 */
export class RealmCombatTestView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/skillBattle/RealmCombatTestView.lh"; }
    panel: RealmCombatTestController;

    /** 共用按钮实例的内部节点沿用正式战斗页的语义映射。 */
    public getElement<T extends Laya.Sprite = Laya.Sprite>(name: string, showTips: boolean = true): T {
        let node = super.getElement<T>(name, false);
        if (!node && this.view) {
            const ref = INSTANCE_NODE[name];
            if (ref) {
                const host = findNodeByName(this.view, ref.host);
                if (host) node = findNodeByName(host, ref.inner) as T;
            }
            if (!node) node = findNodeByName(this.view, name) as T;
            if (node && this.uiElement) (this.uiElement as any)[name] = node;
        }
        if (!node && showTips) console.error("找不到节点：" + name);
        return node || null;
    }

    protected onConstruct(): void {
        this.panel = new RealmCombatTestController(this);
        this.panel.onFinished = () => openSkillBattleScreen("map");
    }

    onOpen(): void {
        this.panel.open();
    }

    protected onClose(): void {
        this.panel?.close();
    }
}
