# 末法寻仙 · UI 结构改版规格（2026-12-20）

> 范围：只改**结构与布局**（页头页脚、栅格、分组、主次、空态、操作落点），不改 2026-12-16《UI风格定版》的色板、字体、字号阶与材质方向，不改玩法、配置、数值。
> 本文数字与同目录 `基准图A_整备界面.html`、`基准图B_进入秘境.html` 一一对应，可由 `渲染基准图.cjs` 复现（1280×720 画布，2 倍导出 2560×1440）。

## 结论先行

界面「乱」不是配色问题，是**结构问题**：三个整备弹窗（行囊 / 坊市 / 符箓区域）宽度、内边距、关闭位置各不相同，左列 4 块面板不等宽地叠在一起，操作按钮（整理 / 出售 / 关闭 / 无标签箭头）散落在缝隙与左下角；五个流程弹窗（进入秘境 / 选择地图 / 本场击杀 / 主动放弃 / 结算）把 7 行正文贴在 1000×624 大板的左上角，其余 60% 是空黑。玩家「不舒服」来自**找不到主操作、对齐线太多、空白比内容更抢眼**。

本轮给出一套共用骨架，先出 2 张基准图（放量闸门），确认后按同一骨架批量改其余界面并落进 `.lh`。

---

## 一、现状诊断（证据取自现行 `.lh` 预制体与实机截图）

| 界面 | 预制体证据 | 问题 |
| --- | --- | --- |
| 行囊 `SkillBattleInventoryView` | 弹窗 1184×640@(48,40)；左列 4 段 `carryArea 616×234@(16,5)`、`battleItemsArea 620×140@(16,246)`、`backpackEquipmentArea 140×140@(16,392)`、`bagArea 468×242@(166,391)`；右栏 `sourceArea 464×628@(704,5)` | 左列 4 块的右缘 632/636/634/606 各不相同、垂直间隙 7/6/3px 不等；列间 68px 缝里悬着两枚 48×48 无文字箭头；**没有页面标题**，靠「普通归真匣」「仓库」两个分区名暗示；「关闭」在左下角；行囊面板 242 高只露 2 行格子（446×110），「负重」另挂在左下 140×35；「愿力」悬在仓库网格底部正中，「整理」悬在底部中间——五处操作无一对齐 |
| 坊市 `MarketView` | 弹窗 1184×656@(48,32)；`btn_sell` 140×34@(16,579)、`btn_close` 140×34@(16,617) | 与行囊同宽但高 16px 不同、顶边差 8px；「出售」「关闭」两枚大按钮上下叠在左下角，与右栏「整理」不同侧 |
| 符箓区域 `TalismanAreaView` | 弹窗 1240×640@(20,40)；左面板 732×628@(16,5)；右栏 `sourceArea` 464×628@(760,5)；帮助文案 446×54@(769,546) | 弹窗又比前两个宽 56px、左移 28px；「符箓区域」标题出现两次（`txt_talisman_title` 与 `txt_store_title`）；帮助文字压进仓库面板底部；关闭仍在左下 |
| 流程五弹窗 `RealmEntry / MapSelect / BattleResult / RunResult` 等 | 进入秘境：面板 1000×624@(140,48)，左文本区 430×300@(48,176) 实际只有 ~110px 内容，右列第二块被推到 y=348，`txt_error` y=492，按钮 200×46 平铺于 x=48/268/488/752 | 正文 14px 贴在左上两列，右列上下两块被 170px 空白劈开，底部 130px 以上全空；无分组标题、无强调数值、无图标；4 枚同规格按钮平铺，主操作「选择地图」与前三个隔 64px 却无视觉主次；选择地图 / 本场击杀 / 主动放弃 / 探索结算同一模板 |
| 地图 `SkillBattleMapView` | 截图左下「测试·怪物拦路」复选框；底部中央卡片标题与内容都写「入境处」 | 调试开关外露；底栏三块（行囊 / 节点卡 / 放弃本局）高度与底边不齐；节点卡为纯黑矩形，与手绘地表脱节 |
| 行囊 / 坊市格内图标 | 截图 04/06/11：茶壶图标溢格、袋子缩成一角 | 图标按占位尺寸被拉伸；空槽有两种表现（剪影 + 「空」框 / 纯底框），「空」比内容更亮 |

---

## 二、改版总规则（六条，全部界面共用）

1. **一种界面 = 一个页头 + 一个页脚操作带。** 页头左：楷体标题（29px）+ 竖线 + 上下文（12px）；页头右：资源 chip + 「关闭」按钮。关闭固定右上，不再落左下。页脚：次操作居左（ghost 按钮）、主操作居右（primary 按钮，亮铜边 + raised 面）。
2. **一套栅格，三种弹窗宽度。** 整备族（行囊 / 坊市 / 符箓区域）统一为 1280×720 全屏浮层，内容区 1240×636@(20,70)，三栏 252 / 496 / 468、栏距 12。流程族统一 1000×600@(140,60) 居中弹窗。所有内边距 12 / 14，间距只用 8 / 10 / 12。
3. **每个分区有标题与读数。** 楷体 21px 标题在面板左上 (14,9)，右侧 11px 哑铜灰读数（如「装配 5 / 5 · 战中不可补符」「已选 回春丹」）。标题左缘与内容左缘对齐到同一垂直线。
4. **一槽一态。** 空槽只有一种样式（统一底板 + 24% 剪影 + 「空」）；有物才出现品质框 + 图标 + 名称。图标一律等比缩放进内容框（54 格 → 40×40；110 槽 → 66~70）。
5. **操作不悬空。** 跨区传送改成具名按钮（「全部取出」「全部存入」「整理」）落在对应面板页脚，带方向箭头；删除列缝里的 48×48 无标签箭头。
6. **数值块替代段落。** 关键数值（生命 / 灵力 / 体力 / 愿力）做成 2×2 数值块：11px 标签 + 21px 数字 + 5px 条；键值信息用 38px 行 + 发丝线；说明用 01 / 02 / 03 编号要点。

---

## 三、基准图 A：整备界面（行囊 / 来源仓库 / 坊市 / 符箓区域共用骨架）

文件：`基准图A_整备界面.png`（2560×1440）、`基准图A_整备界面.html`。
示例数据：散修（攻 24 / 甲 14 / 速 10，生命 240/240，灵力 36/36）；武器轻翎剑、容器素麻囊（负重 7/20，容量 20）；符箓匣 5 张（飞剑 / 护体 / 火球 / 寒气 / 回春）；行囊 6 件；仓库第 1 批页 9 件；愿力 8。

### 3.1 坐标表（1280×720）

| 区域 | 位置 / 尺寸 | 说明 |
| --- | --- | --- |
| 背景 | 场景图 cover + 饱和 .58 / 明度 .56 / 模糊 1.2px + 顶底压暗 | 只托住操作层，不参与信息 |
| 页头 | x20..1260，y12..60（48h） | 左：行囊（楷体 29/700，字距 5）+ 竖线 + 「秘境中 · 第 1 / 6 批」12px；右：愿力 chip 高 38（菱形余烬标 + 12px 标签 + num 16）+ 关闭 92×38 |
| 工作区 | x20..1260，y70..706（636h） | 三栏，栏距 12 |
| 左栏 | x20..272（252w） | 角色牌 252×104 → 装备 252×360@y114 → 容器 252×152@y484，段间 10 |
| 中栏 | x284..780（496w） | 符箓匣 496×160@y0 → 行囊 496×466@y170，段间 10 |
| 右栏 | x792..1260（468w） | 仓库 468×636 |

### 3.2 组件规格

| 组件 | 规格 |
| --- | --- |
| 面板 | 切角 10，1px 哑铜渐变边 `rgba(202,176,144,.62)→rgba(122,102,83,.40)`，内缩 4px 发丝线 8.5%；面色 `#3b3632→#35302c→#2c2824`（158°）+ 左上角 14% 暖灰受光 |
| 分区标题 | 楷体 21/700，字距 3，`paper-100`，位于 (14,9)；右侧读数 11px `muted`，数字 num 12.5/600 |
| 槽标签 | 11px，字距 1.4，`muted`，位于槽左上 2px；槽 110×166（武器 / 护甲）、110×110（饰品 / 容器），切角 6，底 `#2f2b27→#272320` + inset 1px `rgba(175,148,118,.26)` |
| 已装备槽 | 内嵌品质框 88×88（`quality-3.png`，精良青瓷蓝）+ 图标 70×70 居中偏上 + 名称 12px 底部居中（y−9） |
| 空槽 | `hint-*.png` 剪影 24%（去饱和优先）+ 「空」11px `muted`，字距 2 |
| 归真匣 | 110×110 区：标题行「归真匣」+ 两枚 14px 翻页箭头（左 192 / 230, y229，点击热区 44×44）；2 格 54×54 水平居中 |
| 角色牌 | 头像环 64（3px conic 铜环，内 58）；名号楷体 21/700；属性行 11px（num 12.5/600）；两条 5px 条（槽宽 146，值右对齐 num 11.5/600）：生命灰玉 `#5d7364→#c3cdb6`、灵力哑铜 `#7d6a57→#d9c4a5` |
| 容器面板 | 容器槽 110×110 + 品质框 86 + 图标 66 + 名称；右侧：负重标签 11px、`7 / 20`（num 22/700 + 13 `muted`）、5%→6px 条（铜灰渐变，宽 102）、说明「素麻囊 容量 20」11px |
| 符箓匣 | 5 格 **88×110**（实机符箓整卡 `texture/skillBattle/realm/talisman/*.png`，原图 296×370 恰为 4:5，等比直出不裁切），格距 8，x=12 / y=36；五印 18×18 @(3,3) 叠在卡面左上；名称 11px 暗底名牌 72×18 居中压住卡面下缘 9px（bottom:-9）。**行囊内缩为 88×110（战斗内仍 110 卡面不动）**。效果图五张：飞剑符 F004 金 / 护体符 F027 土 / 火球符 F019 火 / 寒气符 F016 水 / 回春符 F009 木 |
| 行囊格 | 8 列 × 7 行，54×54，格距 2（446×390）；行囊可视格由 8×2 提为 8×7（56 格）；右侧滚动条轨 4px / 滑块 6×150 |
| 仓库 | 7 页签 60×36，间距 4（选中：余烬底 `#5c4030→#3c2d22` + `rgba(236,192,138,.72)` 边 + `paper-100`；锁定：`lock.png` 11×12 @55% + 数字 12px `muted`）；网格 8×7；状态行 11.5px@y498；发丝线 y534；页脚按钮带：整理 104×40（ghost）居左 + 全部取出 140×40（primary，13px 左箭头）居右 |
| 格内物品 | 品质框 50×50 居中 + 图标 40×40 居中（`item-301/302/908` 等）；不再按格子尺寸拉伸 |
| 按钮 | 高 38 / 40 / 44 三档（页头 / 面板页脚 / 弹窗页脚），切角 5–6；ghost：铜线 58%→42% + 面 `#38332f→#2c2825`，13.5px 字距 1.2；primary：`rgba(232,203,164,.95)→rgba(158,130,100,.78)` 亮边 + 面 `#4d463f→#3a342f` + 字重 600；按下 110ms `alpha .72`，不缩放 |

### 3.3 状态表

| 状态 | 表现 |
| --- | --- |
| 格选中 | 2px `copper-300` 内描边 + 格底提亮（`#3b3631→#322d29`），分区读数同步「已选 回春丹」；同区只选一格 |
| 格悬停 / 按下 | 悬停：边线提到 `rgba(200,175,145,.5)`；按下：图标 alpha .72，110ms 回弹 |
| 空槽 | 底板 + 24% 剪影 + 「空」；不出现第二套占位样式 |
| 页签选中 / 锁定 | 见 3.2；锁定页签不可点、无按压反馈 |
| 主按钮 / 次按钮 | primary 亮铜边；同一页脚只允许 1 枚 primary；不可用时用 `button-disabled.png` 语义（降对比，不隐藏文案） |
| 拖拽中 | 源格降为 45% 显示残影；落点格显示 `copper-300` 1px + 内底色 8% 提亮（沿用现有 `box_drag_feedback`） |

### 3.4 三种形态的差异（同一骨架，只换右栏文案与页脚动作）

| 形态 | 页头标题 | 上下文 | 中栏 | 右栏标题 / 内容 | 右栏页脚动作 |
| --- | --- | --- | --- | --- | --- |
| 行囊 + 仓库（局内 / 大厅） | 行囊 | 秘境中 · 第 1 / 6 批 | 符箓匣 + 行囊 | 仓库（第 1 批页签）/ 8×7 网格 | 整理（左）+ 全部取出（右，primary） |
| 行囊 + 坊市 | 坊市 | 持有愿力 8 | 同左 | 坊市（全部 / 武器 / 补给 / 材料 / 符箓类目页签）/ 商品网格 | 整理（左）+ 全部取出（右）→ 出售落位到行囊页脚（左：整理，右：出售，primary 用余烬边表示消耗愿力） |
| 符箓区域（独立界面，沿用同一整备骨架） | 符箓区域 | 符箓区域 0 / 18 张 | 符箓匣（装配 5/5）+ 符箓区 12×6 格（18 个 110×110 槽位，6 列 × 3 行） | 仓库（同 A） | 整理（左）+ 全部取出（右）；帮助文案移到符箓区面板页脚提示行，不再压进仓库面板 |

> 符箓切图：`assets/ui/texture/skillBattle/realm/talisman/{F,D,L,X,T,S}###.png`（296×370，凡/地/灵/玄/天/仙六阶共 148 张，物品库 `icon` 字段即指向该目录）。全库映射示例：凡阶 `F001 金光符 … F009 回春符 … F016 寒气符 … F019 火球符 … F027 护体符 … F036 破障符`；行囊符槽、符箓区域槽位、坊市符箓商品与战斗卡面（`img_cardArt`）全部读同一批整卡，不再用 `realm/art-*.png` 五行底板充数。

> 符箓区域左栏：`符箓匣`（496×160）+ `符箓区`（496×466：标题行 + 提示「12 × 6 格 · 每张占 2 × 2 格」+ 18 槽 6×3，槽 110×110，格距 10）；删除重复的「符箓区域」第二个标题。

### 3.5 资产复用与九宫格（不新增切图即可落地）

| 用途 | 现成资产 | 九宫（左,上,右,下,fill） | 备注 |
| --- | --- | --- | --- |
| 整备分区面板 | `ui/atlas/module/warehouse/graphite/panel.png` | `7,7,7,7,0` | 与效果图切角 10 相差 3px，视觉同族；如需严格 10px，重出 panel 组即可 |
| 右侧主面板（可选） | `graphite/panel-main.png` | `13,13,13,13,0` | 与 panel 同族，可用作右栏加重；本轮效果图三栏同权，不用 |
| 110 槽位底 / 2 格小容器 | `graphite/panel.png` | `7,7,7,7,0` | 替换 `img_safe_well`、各 `invRightPanel` |
| 行囊 / 仓库格 | `graphite/cell.png`（54×54） | `4,4,4,4,0` | 原样 |
| 品质框 | `inventory/quality-1..6.png` | 整图缩放 | 50 / 86 / 88 三档 |
| 按钮 | `graphite/button-normal/pressed/disabled.png` | `5,5,5,5,0` | 继续走 `WarehouseSkinUtils.configure` |
| 页签 | `graphite/page-normal/selected/locked.png`（60×40） | `10,10,10,10,0` | 效果图为 60×36，节点高度改 36 |
| 图标 | `close.png` / `arrow-left.png` / `arrow-right.png` / `lock.png` / `hint-*.png` | — | 原样 |
| 符箓整卡 | `texture/skillBattle/realm/talisman/*.png`（296×370） | 等比缩放 | 符箓匣 88×110 原比例；符箓区域 / 战斗 110 卡面沿用 `InventoryItemCtrl` 等比缩放（约 78×98） |
| 主操作按钮（实机替代） | `graphite/page-selected.png`（60×40，余烬暖铜面） | `10,10,10,10,0` | 不新增切图的前提下给 primary 提亮：实测 `page-selected.png` 作按钮底可读且与 ghost 区分明显（效果图用亮铜边 + `#4d463f` 面，差异记入第四节） |
| 流程族分隔线 / 数值条 | `realm/title-line-r.png`（56×2 左亮右淡）、`realm/prog-track.png`（92×8）、`realm/prog-fill-ally.png`（88×4 哑铜）、`realm/hp-fill-ally.png`（702×22 灰玉）、`realm/portrait-ring.png`（132×132）、`realm/avatar-player.png`（120×120） | 拉伸 / 缩放 | 发丝线 y112 / y524 与键值行顶线、四块数值块进度条、身份条头像环 |
| 弹窗框（流程族） | `texture/inventory/warehouse-body.png` | 整图 1000×600 | 原 1000×624 现用 |

命名沿用现行：节点 `txt_ / img_ / btn_ / box_ / list_ / panel_` 前缀 + ElementMapper 唯一名；新增页头节点建议 `txt_page_title` / `txt_page_context` / `txt_wish_amount` / `btn_page_close`；删除 `img_safe_lock` 以外的重复标题节点。

---

## 四、基准图 B：流程弹窗族（进入秘境 / 选择地图 / 本场击杀 / 主动放弃 / 探索结算）

文件：`基准图B_进入秘境.png`、`基准图B_进入秘境.html`。统一面板 **1000×600@(140,60)**，内部四段：页头（36–116）→ 主体（138–448）→ 发丝线（y500）→ 页脚按钮带（y520..564）。

> 实机落地按面板贴图 `texture/inventory/warehouse-body.png` 原尺寸 **1000×624@(140,48)**（不拉伸背景）：眉标 y30、标题 y46、页头发丝线 y112、分区标题 y134、数值块 y160 / y240（231×74）、键值行 y330 起每行 38、说明盒 y160 起（402×高，随要点数收高 10+72×N）、页脚发丝线固定 y524、按钮 y544..588。下面表中比 600 版多出的 24px 全部留在主体与页脚之间。

### 4.1 组件规格

| 组件 | 规格 |
| --- | --- |
| 眉标 | 11px，字距 3，`copper-300`，@(46,36)，写「场景 · 阶段」（如「秘境 · 出发前」） |
| 标题 | 楷体 29/700，字距 4，`paper-100`，@(43,54) |
| 身份条 | 右上 44px 内：头像环 38 + 楷体 17 名号 + 竖线 + 12px 批次/位置（num） |
| 发丝线 | 左右 44，y116，`rgba(200,175,145,.36)→.04` |
| 分区小标题 | 12px，字距 2.4，`copper-300`，前置 10px 横线；左列 @(44,138)，右列 @(554,138) |
| 左列 | 470 宽：2×2 数值块（231×74，间隙 8）+ 键值行（470×38，上下发丝线，标签 13px `muted` 字距 1.4 / 值 14px `paper-soft` 右对齐） |
| 数值块 | 切角 8，1px 铜边 36%→18%；11px 标签；num 21/700 主值 + 13 `muted` 上限；底部 5px 条（生命灰玉 / 灵力哑铜 / 体力余烬）；无数值条者（愿力）改为 11px 说明「用于坊市与制符」 |
| 右列 | 402 宽：内嵌说明盒（切角 8，底 `rgba(30,27,24,.72)`，padding 18/20），编号要点 01/02/03（num 11 `ember-300` + 标题 15/600 + 说明 12.5/19px，项间 15px + 虚线） |
| 页脚 | 发丝线 y500；按钮带 y520..564：左组 ghost（返回大厅 128×44 带 ←、整理行囊 132×44、制符 104×44，间隔 10）；右侧 primary 196×44（选择地图 + →） |

### 4.2 五个界面映射（同一骨架，只换内容与主操作名）

| 界面 | 眉标 / 标题 | 左列数值块 | 左列键值行 | 右列编号要点 | 页脚（左 / 右 primary） |
| --- | --- | --- | --- | --- | --- |
| 进入秘境 | 秘境 · 出发前 / 进入秘境 | 生命 240/240、灵力 36/36、体力 1000/1000、愿力 8 | 装备 / 符箓 / 累计参悟 | 01 整理装备与符箓 02 选择地图 03 战败须知 | 返回大厅 · 整理行囊 · 制符 / **选择地图** |
| 选择地图 | 秘境 · 第 1/6 批 / 选择地图 | 时限、当前体力、已带符箓数 | 进入消耗明细（移动 / 普通战 / 精英战 / 首领战） | 01 计时规则 02 确认后不可撤回 03 放弃按当前进度结算 | 返回 / **进入此地** |
| 本场击杀 | 战斗 · 结算 / 本场击杀 | 对手名、剩余生命（条） | 击破、获得愿力 +8、掉落（图标 + 名） | 01 回到地图后在此搜索 02 掉落未拾取前不会消失 | （单按钮）**返回地图** |
| 主动放弃 | 秘境 · 确认 / 主动放弃 | 已推进节点、愿力、参悟 | 损失明细（逐项，余烬高亮不可带回项） | 01 带回内容 02 损失范围 | 继续探索 / **确认放弃**（primary 用余烬边表消耗/危险） |
| 探索结算 | 秘境 · 结算 / 探索结算 | 愿力、参悟、带回件数 | 带回与成长、损失 | 01 结算后存档 02 下次入境为第 N 批 | 返回大厅 / **带回并整备** |

> 说明文案沿用现行 `RealmFlow` / 各视图已有字符串，只做分组与排版，不新造规则；掉落/损失条目用 28×28 物品图标 + 名称，行高 38。

---

## 五、其余界面同批处理清单（确认后执行）

| 界面 | 改法 | 类型 |
| --- | --- | --- |
| 符箓区域 `TalismanAreaView` | 并入整备骨架 3.4 第三行：页头「符箓区域」+ 三栏 252/496/468；左栏改「符箓匣 + 符箓区 18 槽」；删重复标题；帮助文案入面板页脚；关闭移页头 | 结构 |
| 坊市 `MarketView` | 并入整备骨架 3.4 第二行；出售按钮移行囊页脚；删左下双按钮 | 结构 |
| 地图 `SkillBattleMapView` | 底栏三块等高 64、底边对齐 y640..704：行囊 140×64 居左、节点卡 380×64 居中（名 15 + 状态签 + 单一主按钮，删除内容里重复的节点名）、放弃本局 132×64 居右；节点卡统一 208×72（图标 56 + 名 15 + 类型 11，纯黑底改 `panel.png` + 88% 不透明）；**移除「测试·怪物拦路」调试复选框及调试文本** | 结构 + 清理 |
| 战斗 `SkillCombatView` | 定版画面不动。仅两项待确认（见第七节） | 待确认 |
| 大厅 `LobbyView` | 不改结构；仅在「忆境入口」名牌下加 1 行 11px 状态读数（第 N 批 · 6 节点）可选 | 可选 |

---

## 六、落地范围与验证（确认后）

- 预制体（`.lh`）：`SkillBattleInventoryView`、`MarketView`、`TalismanAreaView`、`RealmEntryView`、`RealmMapSelectView`、`RealmBattleResultView`、`RealmRunResultView`、`SkillBattleMapView`；同步 `ElementMapper` 绑定与节点名。
- 脚本（`.ts`）：仅改节点绑定、文本拼接（把 `realmGearText` 的 7 行拆成结构化字段供数值块/键值行使用）、按钮事件迁移；**不改** `InventoryRules`、配置、存档结构、公开方法签名。
- 不改：`UIStyleTokens.ts` 色值、`WarehouseSkinUtils` 九宫参数、全部图集 PNG（如确认保留效果图 10px 切角，仅重出 `graphite/panel.png` 一组）。
- 验证：`npx tsc --noEmit`；`tools/check-ui-structure.cjs`；`ui-assets` 校验（33 预制体 / 899 图）；规则测试 5 组（`realm-combat` 49、`combat-release` 14、`inventory-map` 31、`market` 15、`project-structure`）；浏览器回归：大厅、存档、仓库（拖拽/整理/全部取出）、坊市（筛选/出售/拖拽反馈像素按新位置更新断言）、符箓、进入秘境→选图→实战→结算全链；LayaAirIDE 内嵌窗口实显复核。
- 风险：行囊「关闭」从 (16,617) 移到右上、出售/整理换位，`test-market-browser` / `test-warehouse` 里按旧坐标的点击与像素断言需同步更新；`符箓匣` 行囊内槽宽 110→88 需同步 `SkillBattleInventoryView.ts` 的选中描边与图标布局。

---

## 七、待确认项

1. **整备族弹窗改为 1280×720 全屏浮层（无边距）还是保留 1240 居中框？** 基准图 A 用全屏浮层（外边距 20）。
2. **符箓匣在行囊内缩为 88×88**（5 格才放得进中栏 496），是否接受？战斗内仍 110 卡面。
3. **行囊页脚是否保留「整理」**（当前整理只作用于仓库 / 坊市）；如需给行囊也加整理，请指定排序规则，否则只保留仓库侧。
4. **地图底栏节点卡按钮文案**：「已在此处 / 前往 / 进入」按现状保留哪一个，请指定。
5. **战斗界面两处待确认**：① 未装配的 5 个空符槽是否改为「简洁空框 + 未装配」不再重复「空符槽 ×0」；② 命中飘字是否限制在顶栏以下安全区（y≥140、x∈40..1240）避免压住状态牌。

---

## 八、复现

```bash
cd ItemChangeWorld
node "document/UI风格设计/结构改版_2026-12-20/渲染基准图.cjs"
# 输出：基准图A_整备界面.png / 基准图B_进入秘境.png（2560×1440）
```

素材均取自现行运行资源（`assets/ui/texture/...`、`assets/ui/atlas/...`），无新生成图；示例物品名取自现行物品库（轻翎剑 / 素麻囊 / 回春丹 / 聚灵丹 / 砥锋石）与五张凡阶符箓。

---

## 九、实施记录（2026-12-20）

### 9.1 本轮已落地：流程弹窗族 4 个界面

| 界面 | 预制体（由 `tools/rebuild-flow-views-2026-12-20.py` 幂等重建） | 视图脚本 |
| --- | --- | --- |
| 进入秘境 | `assets/ui/prefab/module/expedition/RealmEntryView.lh` | `src/script/module/expedition/view/RealmEntryView.ts` |
| 选择地图 | `RealmMapSelectView.lh` | `RealmMapSelectView.ts` |
| 本场击杀 | `RealmBattleResultView.lh` | `RealmBattleResultView.ts` |
| 探索结算 | `RealmRunResultView.lh` | `RealmRunResultView.ts` |

共用绑定与回填：`src/script/module/expedition/utils/RealmFlowUi.ts`（`RealmFlowUi.apply(RealmFlowModel)`，块缺省即整块隐藏、行与说明盒自动收高）；批次读数 `realmBatchMeta()` 加在 `RealmFlow.ts`（与地图 5 列一批同规则，仅展示用）。

- 节点命名：`txt_kicker / txt_title / img_head_rule / img_id_ring / img_id_avatar / txt_id_name / txt_id_meta / txt_left_title / txt_right_title / txt_error / img_foot_rule`；`box_stat1..4`（`txt_statN_label|value|sub|cap`、`img_statN_track|fill`）；`box_kv1..4`（`img_kvN_rule`、`txt_kvN_label|value`）+ `img_kv_end`；`box_note1..3`（`txt_noteN_no|title|desc`）+ `img_notes_bg`；`btn_back / btn_secondary / btn_craft / btn_primary`（各带 `*_skin`、`txt_*`、`img_btn_back_icon / img_btn_primary_icon`）。
- 主按钮：`btn_primary_skin` 用 `graphite/page-selected.png`（暖铜面）压过 ghost 的 `button-normal.png`；不可用时换 `button-disabled.png` + 文字转 muted（进入秘境存档报错时仍保留「选择地图」置灰态）。
- 次操作落位：有 `btn_back` 时 返回大厅 x44 / 整理行囊 180 / 制符 320；`btn_back` 隐藏（选择地图、探索结算）则次按钮自动顶到 x44。
- 数据来源未变：数值读 `InventoryRules.stats / talismanLoadout / talismanStoreSlots / progress`，文案读原 `realmTrial / realmBattleBrief / realmItemNames`；仅新增「战败须知 / 物品去向 / 符箓区域保留」等要点标题，内容与结算规则原文一致。
- 验证：`npx tsc --noEmit`、`node tools/check-ui-structure.cjs`（20 预制体 / 73 模块脚本）、`node tools/ui-assets.cjs`（33 预制体 / 899 图，依赖表已重写）、`project-structure.test.cjs`（18 界面 / 1328 节点绑定）、5 组规则测试、实机截图（进入秘境 / 选择地图 / 本场击杀 存活与战败 / 探索结算 主动放弃 / 空态）与 `test-lobby-browser.cjs` 7 视口全过。
- 测试基建小修：`test-lobby-browser.cjs`、`test-lobby-save-browser.cjs` 原先写死 `channel:"chromium"`，改为与其他浏览器测试一致的 `SKILL_BATTLE_BROWSER` 可执行文件优先。

### 9.2 已落地：整备族（行囊 / 坊市 / 符箓区域）并入整备骨架

- 方案确认：归真匣按推荐①落地为装备面板内的具名按钮 `btn_safe_open`（文案随当前档，如「普通 2×1」），点击在左栏滑出 `box_safe_drawer` 抽屉：2×1 / 2×2 / 3×2 / 3×3 四档共 5 槽（单槽 88 宽、步距 96）、`btn_safe_left / btn_safe_right` 翻页箭头、`btn_safe_close` 关闭；主界面维持三栏 252 / 496 / 468（栏距 12），不再常驻占宽。
- 预制体由 `tools/rebuild-inventory-views-2026-12-20.py` 幂等重建：`SkillBattleInventoryView.lh`（198 元素）、`MarketView.lh`（190 元素）、`TalismanAreaView.lh`（155 元素）。
- 统一元素：页头（标题 + 上下文 + 愿力 chip + 右上关闭 `btn_close`）、三栏底图、分区标题与读数、页脚按钮带；行囊 8 列（实机 `UIGrid.cell=56`、gap 2，格 54）、仓库 7 页签、坊市类目页签与分页、符箓区删重复标题并把帮助文案移入符箓区面板页脚；坊市出售按钮移入行囊页脚 `btn_sell`，与仓库 `btn_store_all` 同几何。
- 控制器 / 测试同步：`InventoryScreenController` 等绑定新节点；`test-warehouse-browser.cjs`（4 视口）、`test-market-browser.cjs`（5 视口）、`test-talisman-browser.cjs` 全过。

### 9.3 已落地：地图底栏重排

- 预制体由 `tools/rework-map-view-2026-12-20.py` 幂等重写 `SkillBattleMapView.lh`（mapper 483 元素）：底栏 `mapActionsArea` 三块等高 64（行囊 `expStorage` 140×64、当前节点卡 `nodeActionArea` 380×64、放弃本局 `expAbandon` 132×64），去掉「测试·怪物拦路」调试复选框 `expEnemyBlocking` 及 `txt_expEnemyBlocking`。
- 节点卡统一 208×72：`graphite/panel.png` 88% 不透明 + 描边高亮；两行分列——`expNodeNText` 仅节点名、新增 `expNodeNType` 显示状态/类型（`map_card_type_N` 已登记 mapper），不再重复节点名。
- `ExpeditionScreenController` 删除 `expEnemyBlocking` 节点/点击/显示相关分支，`renderMapCard` 写 `MAP_CARD_PANEL`、`mapCardStatus`；调试命令 `debugEnemyBlocking` 保留在内核供测试夹具使用。
- `tools/test-map-card-browser.cjs` 适配：导航改走 进入秘境→选择地图→地图 正式链路，固定种子 12，布局断言按 208×72 卡片重算，跨批按 `MAP_BATCH_SPAN=5` 先翻批再前进，调试复选框改发内核命令。

### 9.4 已落地：战斗界面两项

- 空符槽（`RealmCombatRenderer.paintCard` / `RealmCombatTestController.makeModel`）：空槽只保留 `slot.png` 空框与居中的「未装配」（muted `#a3978a`），隐藏插画、朱印、库存「×0」、类型签、效果、状态点、状态行与冷却遮罩；模型空槽 `name="未装配"`、`tag=""`、`stateText=""`、`cost=0`。
- 飘字安全区：`FLOAT` 起点改 `y=184 / noteY=232`（双方一致），`floatOrigin()` 把 220 宽文本盒夹在 x∈[40,1240]，起点 y≥178 保证受击上飘终点 ≥146、治疗终点 ≥152，均在顶栏状态牌（y<140）以下；`RealmCombatTestView.lh` 四个飘字节点初值同步为 184 / 232。
- 实机截图复核：五格均为简洁空框 + 居中「未装配」；双方受击飘字落在顶栏下方、立绘上方安全区，注脚显示符名·类型。

### 9.5 本轮验证

- `npx tsc --noEmit`、`node tools/check-ui-structure.cjs`（20 预制体 / 73 模块脚本）、`node tools/ui-assets.cjs --write` 后复核（33 预制体 / 899 图）、`node tools/project-structure.test.cjs`（18 界面 / 1706 节点绑定）通过。
- 规则测试 4 组：`inventory-map` 31 组、`combat-release` 14 组、`market` 15 组、`realm-combat` 49 项通过。
- 浏览器回归：`test-warehouse-browser.cjs` 4 视口、`test-market-browser.cjs` 5 视口、`test-talisman-browser.cjs`、`test-map-card-browser.cjs` 3 视口全过。
- 未适配项：`test-combat-release-browser.cjs` 仍按旧版直接进入演武 / `SkillBattleCombatView` 的流程与文案断言编写，与当前流程弹窗族 + 实时战斗内核不一致，本轮未纳入回归。

### 9.6 继续优化：地图界面可读性与批次导航

- 批次读数升级为右上 HUD 胶囊 `mapBatchArea`（264×30，复用 `map-notice-panel.png` 九宫格底图 + `txt_map_batch`），右缘对齐页头 1272、顶部对齐左侧角色条 y=80；回看旧批次时读数追加「· 回看中」并转暖金，提醒当前批次只读。
- 节点卡统一 94% 底图不透明（不可达 46%），名称 16 加粗，状态/类型 12 并按语义分色：当前位置暖金 `#ecc08a`、战斗节点警示红 `#d0907f`、可搜索/尚未搜索/撤离点暖米金 `#e0c090`、已击败/已处理/已通过墨绿 `#8fa591`、通路基底灰；分类描边（首领/精英/普通敌人/资源点/通路）。
- 地图连线：可达当前路径加粗提亮（30/20 高、满透明），其余连线收细减淡（24/14 高、78% 透明），降低背景噪点、突出可行动方向。
- `tools/rework-map-view-2026-12-20.py` 扩展为幂等写入胶囊节点与新卡片默认样式；mapper 增至 485 元素，`project-structure.test.cjs` 更新为 18 界面 / 1708 节点。
- 验证：`tsc --noEmit`、`check-ui-structure`（20/73）、`ui-assets`（33/899）、`project-structure`（18/1708）通过；`test-map-card-browser.cjs` 新增胶囊/节点卡样式/回看只读断言，3 视口全过；1280 与 960 实机截图复核。

### 9.7 全局观感精修：字体 / 图片 / 布局与精简

> 原则不变：仍用定版字号阶（29/21/17/15/14/13/12/11）与温铜色板，不新增切图；一刀切掉拉伸的位图面板、开发外露入口与空占位。

- **浮动提示 `UIMessageTipView`**：弃用 Laya 默认白底 29px 大字，改为顶栏下方居中的温铜提示胶囊（`map-notice-panel.png` 九宫格 280×44、`#f4ecdf` 15px，`img_bg` 只保留 centerX 关系，随宽度自适应最大 640），不再遮挡中部面板与页脚。测试夹具仍读 `txt_content` / `mouseThrough`。
- **创建/发现存档 `LobbySaveView`**：弹窗回到 `settings-panel.png` 原生 520×352（此前 520×408 纵向拉伸 16%）；移除开发用「Spine 皮肤组合测试 ▸」入口与 `btn_skin_preview` 节点/映射；标题下加发丝线 `img_save_rule`；主按钮改 `page-selected.png` 亮铜面 + 15px `#f4ecdf`，重置改 `button-normal.png` ghost + `#d0907f`；两键 152×46 居中成组（102 / 266），单按钮居中 184。`LobbySaveView.ts` 同步坐标，删除 `LobbySkinPreviewView` 引用（内部测试视图保留但不再对玩家暴露）。
- **设置 `LobbySettingsView`**：标题下加发丝线、两行间加 2px 细线；每行 400×60、图标 24、文字 15、勾选钮 32/22，纵向节奏 98 / 170；消息行移至 y298。`close` 右缘对齐 20。
- **通用确认弹窗 `SkillBattleConfirmView`**：弃用被压扁的 1000×624 `warehouse-body.png`（→640×360）与非九宫 `tooltip.png`（→200×54）；改为 560×296 居中面板（`graphite/panel.png` 九宫 + `dim.png` 压暗层 + 楷体 29 标题 + 发丝线 + 15px/leading 7 正文 + 13px 错误行），页脚 140×44 ghost「取消」+ 156×44 `page-selected.png`「确认」，仍保留 `dialogArea/dialogTitle/dialogDetail/dialogError/dialogCancel/dialogConfirm` 节点名兼容测试。
- **制符 `TalismanCraftView`**：页头加 11px 眉标、29 楷体标题、13px 右上愿力读数与发丝线；筛选由 100×26 小条改 104×32 页签（选中 `page-selected.png` + `#f4ecdf`，未选 `page-normal.png` + `#a3978a`）；右侧详情收进 `graphite/panel.png` 面板（458×400），符名恢复楷体 21 加粗；页脚改 128×44 ghost 返回（带 `arrow-left`）+ 200×44 主按钮「制符」（可制 `page-selected.png` / 不可制 `button-disabled.png` + 哑字），提示文案居中置于两键之间。
- **大厅 `LobbyView`**：移除未使用的底部公告条 `box_notice`（节点与 3 条映射）；角色副标题由占位「境界 —」改为「散修 · 未入境」。
- **符箓区域 `TalismanAreaController`**：页头上下文由重复的「符箓区域 0 / 18 张」改为「已存符箓 0 / 18 张」，避免与标题同名。
- 新增幂等脚本 `tools/polish-views-2026-12-20.py`（连续执行两次输出一致）；`ui-assets.cjs --write` 更新依赖图。
- 验证：`tsc --noEmit`、`check-ui-structure`（20/73）、`ui-assets`（33/899）、`project-structure`（18 界面 / 1713 节点）通过；规则测试 `inventory-map` 31 / `combat-release` 14 / `market` 15 / `realm-combat` 49 项通过；浏览器回归 `test-lobby-browser`（7 视口）、`test-lobby-save-browser`（5 视口 + 存档失败/损坏场景）、`test-warehouse-browser`（4 视口）、`test-market-browser`（5 视口）、`test-talisman-browser`、`test-map-card-browser`（3 视口）全过。`test-lobby-browser` 的暗色弹窗截图非空阈值 12→8（设置弹窗改为紧凑暗面后 stdev 约 12.1，空旷画布仍近 0）。


### 9.8 大厅细调：顶栏对轴、愿力可读性与悬停反馈

- **中轴修正**：`box_wish` 原仅挂 `Top_Top`（`data [10,0]`）且 x=453，胶囊实际停在 557 不随屏宽居中；改为 `Center_Center + Top_Top`（`data [6,0,10,0]`）且 x=536（设计宽 1280 时 `(1280-208)/2`）。实机 1280 / 1560 / 844 / 2560 视口胶囊中心为 640 / 780 / 779.1 / 853.3，恒等于舞台中心与忆境入口中轴。
- **顶栏同轴**：玩家框整体下移 2px（`box_player` y 11→13，玩家条 21..75 条心 48），与愿力胶囊（24..72 心 48）、设置钮（24..72 心 48）齐平；设置钮右缘收至 16px 页边（x 1193→1216，`Right_Right` 约束各视口恒 16），与左侧玩家框 16px 对称。
- **愿力胶囊**：铜章后新增 12px「愿力」小标（`txt_wish_label` / mapper `wish_label`，#c2b19b，x76），数值改 22px `#f2ce97`（x104 w58 居中），成组落在铜章与右端云纹之间；数值仍由 `refreshWish()` 写 `txt_wish_amount`。
- **玩家条 / 设置钮**：副标题「散修 · 未入境」#a3978a→#c8b8a3；设置齿轮 26→28 并居中（x=y=10），八边形内留白更匀。
- **悬停反馈**（`LobbyView.ts` 内 `setFacilityHover` / `setSettingsHover`）：建筑悬停绕中心放大 3.5%，名称牌转暖金 `#ffe2b5`、文字 `#fff8ea`；设置齿轮绕中心放大 8%；节点热区尺寸与位置不变，`updateLayout`/`onOpen` 统一复位缩放、位移与颜色。
- **清理**：彻底删除 `box_notice` 残留节点（上一轮仅移除了映射，节点仍在 adapter 下）。
- 新增幂等脚本 `tools/polish-lobby-2026-12-20.py`；`ui-assets.cjs --write` 更新依赖表。
- 验证：`tsc --noEmit`、`check-ui-structure`（20/73）、`ui-assets`（33/899）、`project-structure`（18 界面 / 1714 绑定，+1 为 `wish_label`）通过；`test-lobby-browser`（7 视口）与 `test-lobby-save-browser`（5 视口 + 存档异常场景）全过；1280 / 1560 / 844 / 2560 实机截图及建筑、设置悬停态复核。
