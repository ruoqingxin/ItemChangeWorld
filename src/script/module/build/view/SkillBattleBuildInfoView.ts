import { UIBaseView } from "../../../games/ui/UIBaseView";
import { UILayer } from "../../../games/ui/UILayer";
import { PagedReportController, type PagedReportRequest } from "../../common/controller/PagedReportController";

export class SkillBattleBuildInfoView extends UIBaseView {
    get layer(): UILayer { return UILayer.Second; }
    get path(): string { return "ui/prefab/module/build/SkillBattleBuildInfoView.lh"; }
    private report: PagedReportController;

    protected onConstruct(): void {
        this.report = new PagedReportController(this);
    }

    onOpen(request: PagedReportRequest): void {
        this.report.open(request);
    }

    protected onClose(): void {
        this.report?.close();
    }
}
