import { selectedRealmRegion } from "./RealmRegions";
import { UITheme } from "../../common/ui/UIStyleTokens";
import type { UIBaseView } from "../../../games/ui/UIBaseView";

/** 流程弹窗族的统一骨架（进入秘境 / 选择地图 / 本场击杀 / 探索结算）：
 * 页头（眉标 + 标题 + 身份条）→ 左列 2×2 数值块 + 键值行 / 右列编号要点 → 页脚操作带。
 * 节点名与 tools/rebuild-flow-views-2026-12-20.py 生成的预制体一一对应。 */

export interface RealmStatTile {
    label: string;
    value: string;
    /** 数值后的单位或上限，如「/ 240」「分钟」。 */
    sub?: string;
    /** 有值时显示进度条（0–1），否则显示 cap 说明。 */
    ratio?: number;
    cap?: string;
    /** 生命条用灰玉渐变，其余用哑铜渐变。 */
    jade?: boolean;
}

export interface RealmKeyValue { label: string; value: string; }

export interface RealmNote { title: string; desc: string; }

export interface RealmButtons {
    back?: string;
    secondary?: string;
    craft?: string;
    primary: string;
    primaryEnabled?: boolean;
}

export interface RealmFlowModel {
    kicker: string;
    title: string;
    titleColor?: string;
    idName: string;
    idMeta: string;
    leftTitle: string;
    rightTitle: string;
    tiles: Array<RealmStatTile | null>;
    rows: Array<RealmKeyValue | null>;
    notes: Array<RealmNote | null>;
    error: string;
    buttons: RealmButtons;
}

const BAR_WIDTH = 203;
const TILE_VALUE_X = 14;
const PAPER = "#f4ecdf";
const MUTED = UITheme.muted500;
const JADE_BAR = "ui/texture/skillBattle/realm/hp-fill-ally.png";
const COPPER_BAR = "ui/texture/skillBattle/realm/prog-fill-ally.png";
const PRIMARY_SKIN = "ui/atlas/module/warehouse/graphite/page-selected.png";
const DISABLED_SKIN = "ui/atlas/module/warehouse/graphite/button-disabled.png";

interface TileRefs { box: Laya.GWidget; label: Laya.GTextField; value: Laya.GTextField; sub: Laya.GTextField; cap: Laya.GTextField; track: Laya.GImage; fill: Laya.GImage; }
interface RowRefs { box: Laya.GWidget; label: Laya.GTextField; value: Laya.GTextField; }
interface NoteRefs { box: Laya.GWidget; title: Laya.GTextField; desc: Laya.GTextField; }

/** 数值宽度估算：数字按等宽 12px、其它字符按 21px 字号估算，用来把单位紧跟在数值后面。 */
function valueWidth(value: string): number {
    let width = 0;
    for (const ch of value) width += /[0-9.,+\-/]/.test(ch) ? 12.2 : 21;
    return width;
}

export class RealmFlowUi {
    readonly primary: Laya.GWidget;
    readonly secondary: Laya.GWidget;
    readonly craft: Laya.GWidget;
    readonly back: Laya.GWidget;
    private readonly background: Laya.GImage;
    private readonly kicker: Laya.GTextField;
    private readonly title: Laya.GTextField;
    private readonly idName: Laya.GTextField;
    private readonly idMeta: Laya.GTextField;
    private readonly leftTitle: Laya.GTextField;
    private readonly rightTitle: Laya.GTextField;
    private readonly error: Laya.GTextField;
    private readonly kvEnd: Laya.GImage;
    private readonly notesBg: Laya.GImage;
    private readonly primaryText: Laya.GTextField;
    private readonly primarySkin: Laya.GImage;
    private readonly backText: Laya.GTextField;
    private readonly secondaryText: Laya.GTextField;
    private readonly craftText: Laya.GTextField;
    private readonly tiles: TileRefs[] = [];
    private readonly rows: RowRefs[] = [];
    private readonly notes: NoteRefs[] = [];

    constructor(view: UIBaseView) {
        const el = <T extends Laya.Sprite>(name: string): T => view.getElement<T>(name, false);
        this.background = el<Laya.GImage>("screenBackground");
        this.kicker = el<Laya.GTextField>("txt_kicker");
        this.title = el<Laya.GTextField>("txt_title");
        this.idName = el<Laya.GTextField>("txt_id_name");
        this.idMeta = el<Laya.GTextField>("txt_id_meta");
        this.leftTitle = el<Laya.GTextField>("txt_left_title");
        this.rightTitle = el<Laya.GTextField>("txt_right_title");
        this.error = el<Laya.GTextField>("txt_error");
        this.kvEnd = el<Laya.GImage>("img_kv_end");
        this.notesBg = el<Laya.GImage>("img_notes_bg");
        this.back = el<Laya.GWidget>("btn_back");
        this.secondary = el<Laya.GWidget>("btn_secondary");
        this.craft = el<Laya.GWidget>("btn_craft");
        this.primary = el<Laya.GWidget>("btn_primary");
        this.primaryText = el<Laya.GTextField>("txt_primary");
        this.primarySkin = el<Laya.GImage>("btn_primary_skin");
        this.backText = el<Laya.GTextField>("txt_back");
        this.secondaryText = el<Laya.GTextField>("txt_secondary");
        this.craftText = el<Laya.GTextField>("txt_craft");
        for (let i = 1; i <= 4; i++) {
            this.tiles.push({
                box: el<Laya.GWidget>(`box_stat${i}`), label: el<Laya.GTextField>(`txt_stat${i}_label`),
                value: el<Laya.GTextField>(`txt_stat${i}_value`), sub: el<Laya.GTextField>(`txt_stat${i}_sub`),
                cap: el<Laya.GTextField>(`txt_stat${i}_cap`), track: el<Laya.GImage>(`img_stat${i}_track`),
                fill: el<Laya.GImage>(`img_stat${i}_fill`),
            });
            this.rows.push({
                box: el<Laya.GWidget>(`box_kv${i}`), label: el<Laya.GTextField>(`txt_kv${i}_label`),
                value: el<Laya.GTextField>(`txt_kv${i}_value`),
            });
        }
        for (let i = 1; i <= 3; i++) {
            this.notes.push({
                box: el<Laya.GWidget>(`box_note${i}`), title: el<Laya.GTextField>(`txt_note${i}_title`),
                desc: el<Laya.GTextField>(`txt_note${i}_desc`),
            });
        }
    }

    /** 按模型刷新整页；缺省的块整块隐藏，不留下空框。 */
    apply(model: RealmFlowModel): void {
        this.background.src = selectedRealmRegion().bg;
        this.kicker.text = model.kicker;
        this.title.text = model.title;
        this.title.color = model.titleColor || PAPER;
        this.idName.text = model.idName;
        this.idMeta.text = model.idMeta;
        this.leftTitle.text = model.leftTitle;
        this.rightTitle.text = model.rightTitle;
        this.error.text = model.error;
        this.applyTiles(model.tiles);
        const tileCount = model.tiles.filter(Boolean).length;
        this.applyRows(model.rows, tileCount > 2 ? 330 : tileCount > 0 ? 256 : 160);
        this.applyNotes(model.notes);
        this.applyButtons(model.buttons);
    }

    /** 操作失败时只替换错误行，不重排整页。 */
    applyError(text: string): void { this.error.text = text; }

    private applyTiles(tiles: RealmFlowModel["tiles"]): void {
        this.tiles.forEach((tile, index) => {
            const data = tiles[index];
            tile.box.visible = !!data;
            if (!data) return;
            tile.label.text = data.label;
            tile.value.text = data.value;
            const sub = data.sub ?? "";
            tile.sub.visible = !!sub;
            tile.sub.text = sub;
            tile.sub.x = Math.round(TILE_VALUE_X + valueWidth(data.value) + 5);
            const bar = data.ratio !== undefined;
            tile.track.visible = bar;
            tile.fill.visible = bar;
            tile.cap.visible = !bar;
            if (bar) {
                const ratio = Math.max(0, Math.min(1, data.ratio!));
                tile.fill.src = data.jade ? JADE_BAR : COPPER_BAR;
                tile.fill.width = ratio > 0 ? Math.max(3, Math.round(BAR_WIDTH * ratio)) : 0;
            } else {
                tile.cap.text = data.cap ?? "";
            }
        });
    }

    private applyRows(rows: RealmFlowModel["rows"], startY: number): void {
        let shown = 0;
        this.rows.forEach((row, index) => {
            const data = rows[index];
            row.box.visible = !!data;
            if (!data) return;
            row.box.y = startY + shown * 38;
            shown++;
            row.label.text = data.label;
            row.value.text = data.value;
        });
        this.kvEnd.visible = shown > 0;
        // 键值行紧接数值块、收尾发丝线与错误行紧跟最后一行，块少的界面不留空带。
        this.kvEnd.y = startY + shown * 38;
        this.error.y = startY + shown * 38 + 12;
    }

    private applyNotes(notes: RealmFlowModel["notes"]): void {
        let shown = 0;
        this.notes.forEach((note, index) => {
            const data = notes[index];
            note.box.visible = !!data;
            if (!data) return;
            note.box.y = 172 + shown * 72;
            note.title.text = data.title;
            note.desc.text = data.desc;
            shown++;
        });
        this.notesBg.visible = shown > 0;
        // 说明盒九宫底随可见条数收高，避免单条要点托着半截空盒。
        this.notesBg.height = 10 + shown * 72;
    }

    private applyButtons(spec: RealmButtons): void {
        this.back.visible = !!spec.back;
        this.secondary.visible = !!spec.secondary;
        this.craft.visible = !!spec.craft;
        this.backText.text = spec.back ?? "";
        this.secondaryText.text = spec.secondary ?? "";
        this.craftText.text = spec.craft ?? "";
        // 次操作从左起排：返回大厅可见时占第一位，否则后续按钮顶到最左。
        const startX = spec.back ? 180 : 44;
        this.secondary.x = startX;
        this.craft.x = startX + (spec.secondary ? 140 : 0);
        const enabled = spec.primaryEnabled !== false;
        this.primaryText.text = spec.primary;
        this.primary.mouseEnabled = enabled;
        this.primary.alpha = enabled ? 1 : 0.5;
        this.primarySkin.src = enabled ? PRIMARY_SKIN : DISABLED_SKIN;
        this.primaryText.color = enabled ? PAPER : MUTED;
    }
}
