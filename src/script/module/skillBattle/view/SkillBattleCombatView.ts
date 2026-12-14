import { GameplayScreenControllerFactory } from "../../gameplay/utils/GameplayScreenControllerFactory";
import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { BattleScreenController } from "../controller/BattleScreenController";
import { SkillBattleCombatRenderer, findNodeByName, INSTANCE_NODE } from "../render/SkillBattleCombatRenderer";
import { openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";

/**
 * 新战斗界面：预制体只含定版新节点，旧 UI 区域已去除。
 * 渲染器改为直接绑定定版节点热区，控制器与其他界面继续共用。
 */
export class SkillBattleCombatView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/skillBattle/SkillBattleCombatView.lh"; }
    protected panel: BattleScreenController;

    /**
     * 预制体 ElementMapper 只登记区域锚点，共用预制体的编号实例与内部节点不逐个绑定。
     * 这里按节点名从界面根节点递归查找作为兜底，并回填到元素表缓存，避免重复遍历；
     * 控制器、渲染器与测试脚本仍可用同一名字取节点，布局与交互逻辑无需改动。
     */
    public getElement<T extends Laya.Sprite = Laya.Sprite>(name: string, showTips: boolean = true): T {
        let node = super.getElement<T>(name, false);
        if (!node && this.view) {
            // 主钮 / 小钮 / 丹药格已改成共用预制实例，内部节点用默认名且实例间重名：
            // 语义名先映射到「实例容器 + 容器内默认名」，按唯一实例名定位后再在容器内取。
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
        this.panel = GameplayScreenControllerFactory.createPanel(this, "battle",
            screen => openSkillBattleScreen(screen), "battle",
            (view, root, _buttons, callbacks) => new SkillBattleCombatRenderer(view, root, callbacks));
        this.view.on(Laya.Event.RESIZE, this, this.resize);
    }

    onOpen(): void {
        this.panel.openEncounter();
        this.resize();
    }

    protected onClose(): void { this.panel?.suspend(); }

    protected resize(): void {
        this.panel.resizeTo(this.view);
    }
}
