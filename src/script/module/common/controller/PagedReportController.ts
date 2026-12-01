import type { UIBaseView } from "../../../games/ui/UIBaseView";

export interface PagedReportRequest {
    title: string;
    records: Array<{ title: string; lines: string[] }>;
    closed(): void;
}

/** 报告弹窗的翻页状态与节点刷新，供不同业务报告页面复用。 */
export class PagedReportController {
    private request: PagedReportRequest | null = null;
    private index = 0;
    private page = 0;
    private readonly title: Laya.GTextField;
    private readonly section: Laya.GTextField;
    private readonly body: Laya.GTextField;
    private readonly pageLabel: Laya.GTextField;
    private readonly navigation: Record<string, Laya.GWidget> = {};

    constructor(private readonly view: UIBaseView) {
        this.title = view.getElement("reportTitle");
        this.section = view.getElement("reportSection");
        this.body = view.getElement("reportBody");
        this.pageLabel = view.getElement("page");
        this.view.getElement("reportClose").on(Laya.Event.CLICK, view, view.close);
        for (const key of ["previousPage", "nextPage", "olderReport", "newerReport"]) {
            this.navigation[key] = view.getElement(key);
            this.navigation[key].on(Laya.Event.CLICK, view, () => this.onNavigate(key));
        }
    }

    open(request: PagedReportRequest): void {
        this.request = request;
        this.index = Math.max(0, request.records.length - 1);
        this.page = 0;
        this.refresh();
    }

    close(): void {
        const request = this.request;
        this.request = null;
        request?.closed();
    }

    private onNavigate(key: string): void {
        if (key === "previousPage") this.page--;
        if (key === "nextPage") this.page++;
        if (key === "olderReport") { this.index--; this.page = 0; }
        if (key === "newerReport") { this.index++; this.page = 0; }
        this.refresh();
    }

    private refresh(): void {
        if (!this.request) return;
        const record = this.request.records[this.index];
        const lines = record?.lines || [];
        const pages = Math.max(1, Math.ceil(lines.length / 10));
        this.page = Math.max(0, Math.min(this.page, pages - 1));
        this.title.text = this.request.title;
        this.section.text = record?.title || "";
        this.body.text = lines.slice(this.page * 10, this.page * 10 + 10).join("\n") || "暂无记录";
        this.pageLabel.text = `${this.page + 1}/${pages}`;
        for (const [key, enabled] of [
            ["previousPage", this.page > 0],
            ["nextPage", this.page + 1 < pages],
            ["olderReport", this.index > 0],
            ["newerReport", this.index + 1 < this.request.records.length],
        ] as const) {
            const node = this.navigation[key];
            node.mouseEnabled = enabled;
            node.alpha = enabled ? 1 : 0.4;
        }
    }
}
