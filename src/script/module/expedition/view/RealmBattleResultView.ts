import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { openRealmRunResult, openSkillBattleScreen } from "../../gameplay/utils/GameplayNavigation";
import { WarehouseSkinUtils } from "../../inventory/utils/WarehouseSkinUtils";
import { realmBattleBrief } from "../utils/RealmFlow";
import { RealmFlowUi, type RealmFlowModel } from "../utils/RealmFlowUi";

/** 一场秘境战斗结束后的结算，不复用战斗操作条。 */
export class RealmBattleResultView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/expedition/RealmBattleResultView.lh"; }
    private flow: RealmFlowUi;
    private runEnded = false;

    protected onConstruct(): void {
        WarehouseSkinUtils.configure(this.view);
        this.flow = new RealmFlowUi(this);
        this.addClickListener(this.flow.primary, this.onClickNext);
    }

    onOpen(): void { this.refreshResult(); }

    private refreshResult(): void {
        const brief = realmBattleBrief.current;
        if (!brief) {
            this.runEnded = false;
            const model: RealmFlowModel = {
                kicker: "战斗 · 结算", title: "本场结算", idName: "散修", idMeta: "",
                leftTitle: "— 本场结果", rightTitle: "— 接下来",
                tiles: [null, null, null, null],
                rows: [{ label: "结果", value: "没有可查看的战斗结果。" }, null, null, null],
                notes: [{ title: "继续探索", desc: "返回地图后可继续探索或搜索。" }],
                error: "",
                buttons: { primary: "返回地图" },
            };
            this.flow.apply(model);
            return;
        }
        this.runEnded = brief.runEnded;
        const [hpText, maxText] = brief.hpText.split("/").map(part => part.trim());
        const hp = Number(hpText), maxHp = Number(maxText);
        const numeric = hpText !== "" && maxText !== "" && Number.isFinite(hp) && Number.isFinite(maxHp) && maxHp > 0;
        const model: RealmFlowModel = {
            kicker: "战斗 · 结算", title: brief.outcome, titleColor: brief.runEnded ? "#d0907f" : undefined,
            idName: "散修", idMeta: "",
            leftTitle: "— 本场结果", rightTitle: "— 接下来",
            tiles: [
                { label: "对手", value: brief.enemyName },
                numeric
                    ? { label: "剩余生命", value: `${hp}`, sub: `/ ${maxHp}`, ratio: Math.max(0, Math.min(1, hp / maxHp)), jade: true }
                    : { label: "剩余生命", value: brief.hpText },
                null, null,
            ],
            rows: [
                { label: "战果", value: brief.outcome },
                { label: "掉落", value: brief.lootText.replace(/\n/g, "、") },
                null, null,
            ],
            notes: [{ title: "接下来", desc: brief.nextText }],
            error: "",
            buttons: { primary: brief.runEnded ? "查看探索结算" : "返回地图" },
        };
        this.flow.apply(model);
    }

    private onClickNext(): void {
        if (this.runEnded) openRealmRunResult();
        else openSkillBattleScreen("map");
    }

    protected onClose(): void {}
}
