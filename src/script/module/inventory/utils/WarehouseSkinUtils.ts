export class WarehouseSkinUtils {
    static configure(root: Laya.GWidget): void {
        const grids: Record<string, number[]> = {
            "graphite/panel": [7, 7, 7, 7, 0],
            "graphite/panel-main": [13, 13, 13, 13, 0],
            "graphite/panel-strip": [7, 7, 7, 7, 0],
            "graphite/detail-frame": [10, 10, 10, 10, 0],
            "graphite/cell": [4, 4, 4, 4, 0],
            "graphite/cell-locked": [4, 4, 4, 4, 0],
            "graphite/scroll-track": [2, 2, 2, 2, 0],
        };
        for (const state of ["normal", "pressed", "disabled"]) {
            grids[`graphite/button-${state}`] = [5, 5, 5, 5, 0];
            grids[`graphite/square-${state}`] = [5, 5, 5, 5, 0];
        }
        for (const state of ["normal", "selected", "locked"])
            grids[`graphite/page-${state}`] = [10, 10, 10, 10, 0];
        for (const state of ["normal", "pressed"])
            grids[`graphite/scroll-${state}`] = [3, 3, 3, 3, 0];
        // 原 PNG 预览和编辑器导入共用九宫参数，并提前准备选中纹理。
        for (const [name, grid] of Object.entries(grids)) {
            const texture = Laya.loader.getRes(`ui/atlas/module/warehouse/${name}.png`) as Laya.Texture;
            if (texture) texture._sizeGrid = grid;
        }
        const refresh = (node: Laya.GWidget): void => {
            if (node instanceof Laya.GImage && node.src.startsWith("ui/atlas/module/warehouse/")) {
                const src = node.src;
                node.src = "";
                node.src = src;
            }
            for (let i = 0; i < node.numChildren; i++) refresh(node.getChildAt(i) as Laya.GWidget);
        };
        refresh(root);
    }
}
