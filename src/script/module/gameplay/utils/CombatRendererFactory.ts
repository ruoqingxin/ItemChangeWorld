import type { UIBaseView } from "../../../games/ui/UIBaseView";
import type { IBattleCardCallbacks, SkillBattleCombatRenderer } from "../../skillBattle/render/SkillBattleCombatRenderer";

/** 战斗卡渲染器：统一使用实时战斗渲染器。 */
export type CombatRenderer = SkillBattleCombatRenderer;
export type CombatRendererFactory = (view: UIBaseView, root: Laya.GWidget,
    buttons: { [key: string]: Laya.GWidget }, callbacks: IBattleCardCallbacks) => CombatRenderer;
