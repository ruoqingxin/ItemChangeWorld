import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { PagedReportController, type PagedReportRequest } from "../../common/controller/PagedReportController";

export type SkillBattleReport = PagedReportRequest;

export class SkillBattleReportView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/skillBattle/SkillBattleReportView.lh"; }
    private report: PagedReportController;

    protected onConstruct(): void {
        this.report = new PagedReportController(this);
    }

    onOpen(request: SkillBattleReport): void {
        this.report.open(request);
    }

    protected onClose(): void {
        this.report?.close();
    }
}
