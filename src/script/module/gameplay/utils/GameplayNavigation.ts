import { UIManager } from "../../../games/ui/UIManager";
import { SkillBattleStartView } from "../view/SkillBattleStartView";
import { SkillBattleCombatView } from "../../skillBattle/view/SkillBattleCombatView";
import { SkillBattleSettlementView } from "../view/SkillBattleSettlementView";
import type { UIBaseView } from "../../../games/ui/UIBaseView";
import { SkillBattleMapView } from "../../expedition/view/SkillBattleMapView";
import { GameplayManager } from "../manager/GameplayManager";
import { SkillBattleInventoryView } from "../../inventory/view/SkillBattleInventoryView";
import { SkillBattleBuildView } from "../../build/view/SkillBattleBuildView";
import { SkillBattleConfirmView } from "../view/SkillBattleConfirmView";
import { SkillBattleReportView } from "../../skillBattle/view/SkillBattleReportView";
import { SkillBattleBuildInfoView } from "../../build/view/SkillBattleBuildInfoView";
import type { SkillBattlePage } from "./GameplayLayout";
import { LobbyView } from "../../lobby/view/LobbyView";
import { LobbySettingsView } from "../../lobby/view/LobbySettingsView";
import { LobbySaveView } from "../../lobby/view/LobbySaveView";
import type { BattleScreenController } from "../../skillBattle/controller/BattleScreenController";
import { MarketView } from "../../market/view/MarketView";
import { TalismanAreaView } from "../../inventory/view/TalismanAreaView";
import type { TalismanAreaContext } from "../../inventory/controller/TalismanAreaController";
import { RealmCombatTestView } from "../../skillBattle/view/RealmCombatTestView";
import { realmLaunch } from "../../skillBattle/realm/RealmLaunch";
import { RealmEntryView } from "../../expedition/view/RealmEntryView";
import { RealmMapSelectView } from "../../expedition/view/RealmMapSelectView";
import { RealmBattleResultView } from "../../expedition/view/RealmBattleResultView";
import { RealmRunResultView } from "../../expedition/view/RealmRunResultView";

export type SkillBattleScreen = SkillBattlePage;
export let currentSkillBattleView: UIBaseView;
let inventoryReturnView: UIBaseView | null = null;

export function closeSkillBattleScreens(): void {
    inventoryReturnView = null;
    const ui = UIManager.ins();
    for (const view of [SkillBattleStartView, SkillBattleCombatView, SkillBattleMapView,
        SkillBattleSettlementView, SkillBattleInventoryView, SkillBattleBuildView,
        SkillBattleConfirmView, SkillBattleReportView, SkillBattleBuildInfoView,
        LobbyView, LobbySettingsView, LobbySaveView, MarketView, TalismanAreaView, RealmCombatTestView,
        RealmEntryView, RealmMapSelectView, RealmBattleResultView, RealmRunResultView]) ui.closeForm<UIBaseView>(view);
}

export function openGameEntry(): void {
    closeSkillBattleScreens();
    GameplayManager.onTrialExpired = () => {};
    currentSkillBattleView = UIManager.ins().openForm(LobbySaveView);
}

/** 独立演武不读探索档。秘境确认开战传入 run，沿用同一内核和界面。 */
export function openRealmCombatTestScreen(kind: "drill" | "run" = "drill"): void {
    realmLaunch.kind = kind;
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(RealmCombatTestView);
}
realmLaunch.open = openRealmCombatTestScreen;

export function openRealmEntry(): void {
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(RealmEntryView);
}

export function openRealmMapSelect(): void {
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(RealmMapSelectView);
}

export function openRealmBattleResult(): void {
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(RealmBattleResultView);
}

export function openRealmRunResult(): void {
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(RealmRunResultView);
}

/** 大厅的秘境入口。进行中的探索继续原流程，结束的探索先看结算。 */
export function openRealmGate(): void {
    const trial = GameplayManager.getMapTrial();
    const state = trial.inventory;
    if (trial.error || !state || state.phase === "preparation") {
        openRealmEntry();
        return;
    }
    openSkillBattleScreen(state.phase === "ended" ? "settlement" : "map");
}

export function closeInventoryScreen(): void {
    const previous = inventoryReturnView;
    inventoryReturnView = null;
    UIManager.ins().closeForm(SkillBattleInventoryView);
    if (previous?.isOpened) {
        currentSkillBattleView = previous;
        const panel = (previous as UIBaseView & { panel?: BattleScreenController }).panel;
        if (panel) { panel.openHubScreen(); panel.resizeTo(previous.view); }
    } else openLobbyScreen();
}

export function openMarketScreen(): void {
    const trial = GameplayManager.getMapTrial();
    if (trial.error) throw new Error(trial.error);
    if (trial.inventory?.phase !== "preparation") throw new Error("坊市仅在局外开放");
    if (currentSkillBattleView instanceof MarketView && currentSkillBattleView.isOpenedOrOpening) return;
    UIManager.ins().closeForm(LobbySettingsView);
    currentSkillBattleView = UIManager.ins().openForm(MarketView);
}

export function closeMarketScreen(): void {
    UIManager.ins().closeForm(TalismanAreaView);
    UIManager.ins().closeForm(MarketView);
    currentSkillBattleView = UIManager.ins().getForm(LobbyView);
    if (!currentSkillBattleView?.isOpened) openLobbyScreen();
}

/** 点击仓库/坊市的符箓匣打开符箓区域弹窗；右侧来源随入口区分，关闭后回到原界面。 */
export function openTalismanAreaScreen(context: TalismanAreaContext = "inventory"): void {
    const ui = UIManager.ins();
    if (ui.getForm(TalismanAreaView)?.isOpenedOrOpening) return;
    ui.openForm(TalismanAreaView, context);
}

export function closeTalismanAreaScreen(): void {
    UIManager.ins().closeForm(TalismanAreaView);
}

export function openLobbyScreen(): void {
    const trial = GameplayManager.getActive();
    if (!trial.error && !trial.inventory) {
        openGameEntry();
        return;
    }
    if (trial.error || trial.inventory?.phase === "active" || trial.inventory?.phase === "ended") {
        openSkillBattleScreen(trial.screen);
        return;
    }
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(LobbyView);
}

/** 探索已经结束后回大厅。进行中的局仍按原入口恢复，不把未结束的探索丢在大厅。 */
export function openLobbyHome(): void {
    const trial = GameplayManager.getActive();
    if (trial.error || trial.inventory?.phase === "active") {
        openLobbyScreen();
        return;
    }
    closeSkillBattleScreens();
    currentSkillBattleView = UIManager.ins().openForm(LobbyView);
}

export function openSkillBattleScreen(screen: SkillBattleScreen): void {
    const state = GameplayManager.getMapTrial().inventory;
    if (state?.phase !== "ended" && state?.realm) {
        openRealmCombatTestScreen("run");
        return;
    }
    if (state?.phase === "ended") screen = "settlement";
    else if (state?.phase === "active" && state.flow?.phase === "battle") screen = "battle";
    else if (state?.phase === "active" && state.flow?.pending) screen = "build";
    else if (screen === "start" && state?.phase === "active") screen = "map";
    else if (!state || state.phase === "preparation") screen = screen === "inventory" ? "inventory" : "start";
    GameplayManager.onTrialExpired = () => openSkillBattleScreen("settlement");
    const ui = UIManager.ins();
    if (screen === "inventory") {
        if (currentSkillBattleView instanceof SkillBattleInventoryView &&
            currentSkillBattleView.isOpenedOrOpening) return;
        if (!currentSkillBattleView?.isOpenedOrOpening) {
            currentSkillBattleView = state?.phase === "active" ?
                ui.openForm(SkillBattleMapView) : ui.openForm(LobbyView);
        }
        inventoryReturnView = currentSkillBattleView;
        (inventoryReturnView as UIBaseView & { panel?: BattleScreenController }).panel?.suspend();
        currentSkillBattleView = ui.openForm(SkillBattleInventoryView);
        return;
    }
    closeSkillBattleScreens();
    if (screen === "start") currentSkillBattleView = ui.openForm(RealmEntryView);
    else if (screen === "battle") currentSkillBattleView = ui.openForm(SkillBattleCombatView);
    else if (screen === "map") currentSkillBattleView = ui.openForm(SkillBattleMapView);
    else if (screen === "build") currentSkillBattleView = ui.openForm(SkillBattleBuildView);
    else currentSkillBattleView = ui.openForm(RealmRunResultView);
}
