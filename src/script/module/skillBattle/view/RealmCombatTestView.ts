import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { RealmCombatTestController } from "../controller/RealmCombatTestController";
import { openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { findNodeByName } from "../render/SkillBattleCombatRenderer";
import { GameplayManager } from "../../gameplay/manager/GameplayManager";

/** 凡阶实时战斗独立演武页，不进入探索或存档流程。 */
export class RealmCombatTestView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/skillBattle/RealmCombatTestView.lh"; }
    panel: RealmCombatTestController;

    /** 顶层节点在 ElementMapper 里绑定；漏绑时再按名字下钻，避免战斗页因一个节点中断。 */
    public getElement<T extends Laya.Sprite = Laya.Sprite>(name: string, showTips: boolean = true): T {
        let node = super.getElement<T>(name, false);
        if (!node && this.view) {
            node = findNodeByName(this.view, name) as T;
            if (node && this.uiElement) (this.uiElement as any)[name] = node;
        }
        if (!node && showTips) console.error("找不到节点：" + name);
        return node || null;
    }

    protected onConstruct(): void {
        this.panel = new RealmCombatTestController(this);
        this.panel.onFinished = () => {
            const ended = GameplayManager.getMapTrial().inventory?.phase === "ended";
            openSkillBattleScreen(ended ? "settlement" : "map");
        };
    }

    onOpen(): void {
        this.panel.open();
    }

    protected onClose(): void {
        this.panel?.close();
    }
}
