import type { UIBaseView } from "../../../games/ui/UIBaseView";
import type { BattleCardRenderer, IBattleCardCallbacks } from "../../skillBattle/render/BattleCardRenderer";
import type { SkillBattleCombatRenderer } from "../../skillBattle/render/SkillBattleCombatRenderer";

/** 战斗卡渲染器类型：旧界面用 BattleCardRenderer，新界面用 SkillBattleCombatRenderer。 */
export type CombatRenderer = BattleCardRenderer | SkillBattleCombatRenderer;
export type CombatRendererFactory = (view: UIBaseView, root: Laya.GWidget,
    buttons: { [key: string]: Laya.GWidget }, callbacks: IBattleCardCallbacks) => CombatRenderer;
