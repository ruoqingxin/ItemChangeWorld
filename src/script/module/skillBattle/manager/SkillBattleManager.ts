/** 正式探索不再持有回合制战斗。保留空管理器，避免各入口再分叉一套单例。 */
export class SkillBattleManager {
    private static instance: SkillBattleManager;
    static ins(): SkillBattleManager { return this.instance ||= new SkillBattleManager(); }
    reset(): void { /* 回合制状态已删除，重置只为兼容原调用点。 */ }
}
