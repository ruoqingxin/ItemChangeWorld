/**
 * 将大厅预制体改为「云海整景底图 + 7 座独立建筑 + 透明热区 + 名称牌」的分离层级。
 * 布局数据来自 tools/lobby-cloudsea-layout.json，与 prepare-lobby-layers.py 共用同一套坐标。
 * 7 个入口：炼丹、炼器、制符、仓库、坊市、秘境入口、图鉴。幂等。
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const prefabPath = path.join(root, "assets/ui/prefab/module/lobby/LobbyView.lh");
const layout = JSON.parse(fs.readFileSync(path.join(__dirname, "lobby-cloudsea-layout.json"), "utf8"));
const [REF_W, REF_H] = layout.referenceSize;
const [DESIGN_W, DESIGN_H] = layout.designSize;
const SCALE_X = DESIGN_W / REF_W, SCALE_Y = DESIGN_H / REF_H;

const find = (node, id) => {
    if (node._$id === id) return node;
    for (const child of node._$child || []) {
        const hit = find(child, id);
        if (hit) return hit;
    }
    return null;
};

const round = value => Math.round(value * 100) / 100;

const main = () => {
    const data = JSON.parse(fs.readFileSync(prefabPath, "utf8"));
    const adapter = find(data, "lobby_adapter");
    const scene = find(data, "lobby_scene");
    const background = find(data, "lobby_background");
    if (!adapter || !scene || !background) throw new Error("大厅预制体结构不符，未找到场景节点");
    const hudIds = ["lobby_player", "lobby_wish", "lobby_settings"];
    const hud = hudIds.map(id => {
        const node = find(data, id);
        if (!node) throw new Error(`大厅预制体缺少 HUD 节点：${id}`);
        return node;
    });

    // 建筑精灵与热区都摆在场景层；名称牌仍在场景层之外，避免随视口缩放把文字一起拉伸。
    const buildings = [], buttons = [], plates = [];
    for (const facility of layout.facilities) {
        const { id, label, bbox, hotzone, plate } = facility;
        const [x0, y0, x1, y1] = bbox;
        buildings.push({
            _$id: `${id}_building`,
            _$type: "GImage",
            name: `img_${id}_building`,
            x: round(x0 * SCALE_X),
            y: round(y0 * SCALE_Y),
            width: round((x1 - x0) * SCALE_X),
            height: round((y1 - y0) * SCALE_Y),
            _mouseState: 1,
            src: `ui/texture/lobby/building-${id}.webp`,
            autoSize: false,
        });
        buttons.push({
            _$id: `lobby_${id}`,
            _$type: "GWidget",
            name: `btn_${id}`,
            x: hotzone[0],
            y: hotzone[1],
            width: hotzone[2],
            height: hotzone[3],
            _mouseState: 2,
            _$child: [],
        });
        const locked = id === "alchemy" || id === "compendium";
        plates.push({
            _$id: `${id}_plate`,
            _$type: "GImage",
            name: `img_${id}_plate`,
            x: plate[0] - 76,
            y: plate[1] - 20,
            width: 152,
            height: 40,
            _mouseState: 2,
            src: id === "realm" ? "ui/atlas/module/lobby/realm-nameplate.png" : "ui/atlas/module/lobby/facility-nameplate.png",
            alpha: locked ? 0.86 : 1,
            autoSize: false,
            _$child: [{
                _$id: `${id}_text`,
                _$type: "GTextField",
                name: `txt_${id}`,
                x: locked ? 24 : 12,
                y: 2,
                width: 128,
                height: 36,
                _mouseState: 1,
                text: label,
                fontSize: 21,
                color: locked ? "#d2d8d4" : "#f4ecdf",
                align: "center",
                valign: "middle",
                overflow: "shrink",
            }, ...(locked ? [{
                _$id: `${id}_lock`, _$type: "GImage", name: `img_${id}_lock`,
                x: 39, y: 10, width: 19, height: 19, mouseEnabled: false, autoSize: false,
                src: "ui/texture/skillBattle/realm/lock-icon.png",
            }] : [])],
        });
    }

    background.width = DESIGN_W;
    background.height = DESIGN_H;
    background.src = "ui/texture/lobby/lobby-courtyard.webp";
    background.autoSize = false;
    scene._$child = [background, ...buildings, ...buttons];
    adapter._$child = [scene, ...plates, ...hud];

    // ElementMapper 只绑定当前存在的节点；顺序与界面层级一致。
    const comp = data._$comp.find(item => item.elements);
    const hudRefs = ["lobby_player", "player_strip", "player_portrait", "player_frame", "player_name",
        "player_realm", "lobby_wish", "wish_strip", "wish_icon", "wish_amount", "wish_label",
        "lobby_settings", "settings_skin", "settings_icon"];
    comp.elements = [
        { _$ref: "lobby_adapter" }, { _$ref: "lobby_scene" }, { _$ref: "lobby_background" },
        ...layout.facilities.flatMap(({ id }) => [
            { _$ref: `lobby_${id}` }, { _$ref: `${id}_building` },
            { _$ref: `${id}_plate` }, { _$ref: `${id}_text` },
        ]),
        ...plates.flatMap(plate => plate._$child.slice(1).map(child => ({ _$ref: child._$id }))),
        ...hudRefs.map(ref => ({ _$ref: ref })),
    ];

    fs.writeFileSync(prefabPath, JSON.stringify(data, null, 2) + "\n", "utf8");
    console.log("大厅预制体已切换为云海底图 + 7 座独立建筑 + 透明热区与名称牌");
};

main();
