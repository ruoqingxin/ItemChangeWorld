# 界面处理进度

更新：2026-12-31 · 18 个独立界面，16 个组件。

**当前：01 存档页、02 游戏大厅和 15 通用消息框待用户确认。下一项：03 游戏设置。**

已定稿 0 ｜ 待确认 3 ｜ 待专项处理 13 ｜ 待核实用途 2

本表记录逐页处理进度。已接入背景或统一风格的页面仍需单独验收。每次处理后更新对应行和验收记录，用户确认后标为「已定稿」。开发规则见[整合开发入口](../09_整合开发/README.md)。

[01 标准弹窗样板（待确认）](../09_整合开发/08_界面交互与资源要求.md#标准弹窗样板01-存档页待确认) · 01 和 15 共用 C16，03 设置待专项处理。

## 独立界面

| 编号 | 界面 | 预制体 | 状态 | 已完成 / 下一步 |
|---|---|---|---|---|
| 01 | 存档 / 登录 | [LobbySaveView](../../assets/ui/prefab/module/lobby/LobbySaveView.lh) | 待确认 | 已优化并通过浏览器回归，见下方验收记录 |
| 02 | 游戏大厅 | [LobbyView](../../assets/ui/prefab/module/lobby/LobbyView.lh) | 待确认 | 已优化入口、顶栏和修理确认，七种浏览器视口回归通过 |
| 03 | 游戏设置 | [LobbySettingsView](../../assets/ui/prefab/module/lobby/LobbySettingsView.lh) | 待专项处理 | 检查开关反馈、关闭与设置保存 |
| 04 | 行囊 / 仓库 / 装备 | [SkillBattleInventoryView](../../assets/ui/prefab/module/inventory/SkillBattleInventoryView.lh) | 待专项处理 | 已接入库房背景；复核拖放、装备与仓库翻页 |
| 05 | 坊市 | [MarketView](../../assets/ui/prefab/module/market/MarketView.lh) | 待专项处理 | 已接入街市背景；复核商品翻页、买卖反馈 |
| 06 | 符箓区 | [TalismanAreaView](../../assets/ui/prefab/module/inventory/TalismanAreaView.lh) | 待专项处理 | 已接入书房背景；复核装配、卸下与返回 |
| 07 | 制符 | [TalismanCraftView](../../assets/ui/prefab/module/inventory/TalismanCraftView.lh) | 待专项处理 | 已有桌面预览、筛选定位与禁用原因；复核加载与制作反馈 |
| 08 | 物品详情 | [ItemDetailView](../../assets/ui/prefab/module/inventory/ItemDetailView.lh) | 待专项处理 | 检查不同入口的操作与长文本适配 |
| 09 | 秘境入口 / 出发准备 | [RealmEntryView](../../assets/ui/prefab/module/expedition/RealmEntryView.lh) | 待专项处理 | 已跟随选区；复核入境条件与提示 |
| 10 | 地图选择 | [RealmMapSelectView](../../assets/ui/prefab/module/expedition/RealmMapSelectView.lh) | 待专项处理 | 已接入三幅区域图；复核选中反馈和预载 |
| 11 | 秘境探索地图 | [SkillBattleMapView](../../assets/ui/prefab/module/expedition/SkillBattleMapView.lh) | 待专项处理 | 已跟随选区；复核节点点击与移动反馈 |
| 12 | 秘境实时战斗 | [RealmCombatTestView](../../assets/ui/prefab/module/skillBattle/RealmCombatTestView.lh) | 待专项处理 | 实际秘境战斗入口；已接入演武场背景 |
| 13 | 单场战斗结算 | [RealmBattleResultView](../../assets/ui/prefab/module/expedition/RealmBattleResultView.lh) | 待专项处理 | 已收紧面板并跟随选区；复核掉落与返回 |
| 14 | 探索总结算 | [RealmRunResultView](../../assets/ui/prefab/module/expedition/RealmRunResultView.lh) | 待专项处理 | 已跟随选区；复核结算信息与返回大厅 |
| 15 | 通用消息与确认弹窗 | [UIMessageBoxView](../../assets/ui/prefab/module/tips/UIMessageBoxView.lh) | 待确认 | 共用 C16，支持单按钮提示、双按钮确认和失败重试 |
| 16 | 消息飘字提示 | [UIMessageTipView](../../assets/ui/prefab/module/tips/UIMessageTipView.lh) | 待专项处理 | 检查连续提示、停留时间与遮挡 |
| 17 | 另一套战斗界面 | [SkillBattleCombatView](../../assets/ui/prefab/module/skillBattle/SkillBattleCombatView.lh) | 待核实用途 | 导航中有战斗分支，先确认与 12 的使用范围 |
| 18 | 大厅皮肤预览 | [LobbySkinPreviewView](../../assets/ui/prefab/module/lobby/LobbySkinPreviewView.lh) | 待核实用途 | 尚未发现常规玩家入口 |

## 验收记录

### 01 存档 / 登录 · 2026-12-31

- 视觉：保留山桥构图，居中面板 560×360。双按钮统一 200×60，单独创建按钮 220×60，按钮文字均为 20。
- 字体：全项目使用寒蝉端黑宋 Bold 补字版（Yunhai Song，补齐 24 字），统一从 PlayerSettings 继承，不分页面添加字体。游戏名 22、标题 34、正文 21、状态 18、错误提示 17。
- 交互：显示阶段、愿力、生命、体力。回车仅继续有效存档，创建与重置需点击，重置保留二次确认。
- 加载：1920×1080 背景由 3.26 MB 降至 300 KB；确认框依赖从 190 项减至 5 项。接入字体前本地浏览器各测 3 次，首次打开中位数由 377 ms 降至 318 ms。
- 验证：桌面、手机、小屏、平板、超宽屏浏览器测试通过，覆盖创建、继续、取消重置、写入失败、异常档及跨页更新。未验证 IDE 内嵌窗口与真机。

### 02 游戏大厅 · 2026-12-31

- 视觉：保留云海庭院原画，七块名牌统一为 152×40、字号 21，底排对齐。境界字号 16、愿力标签 17，设置热区 64×64。
- 交互：建筑和名牌同步反馈按压；炼丹、图鉴加锁并保留提示。炼器显示费用与修理前后愿力，确认后才扣费。
- 资源：背景与七座建筑转为 WebP，保留尺寸和透明度，合计约 3.15 MB → 426 KB。此处记录文件体积，未测加载耗时。
- 验证：七种浏览器视口通过点击、触摸、入口往返与布局检查；修理取消、确认扣费、余额刷新和满耐久保护通过。未验证 IDE 内嵌窗口与真机。

### 15 通用消息与确认弹窗 · 待确认

- 与 01 共用 C16，独立管理遮罩、确认、取消与关闭回调。存档重置、秘境放弃与撤离、试炼确认通过同一入口打开。
- 浏览器验证：五种视口的重置确认、取消及失败重试；桌面单按钮提示与双按钮重用；秘境放弃取消保留进度，确认进入结算。

## 组件清单

组件随所属界面检查，不重复计入上方进度。

| 编号 | 组件 | 预制体 | 状态 |
|---|---|---|---|
| C01 | 选项槽 | [ChoiceSlots](../../assets/ui/prefab/common/choice/ChoiceSlots.lh) | 待随页面检查 |
| C02 | 分页报告面板 | [PagedReportPanel](../../assets/ui/prefab/common/dialog/PagedReportPanel.lh) | 待随页面检查 |
| C03 | 背包 | [InventoryBag](../../assets/ui/prefab/common/inventory/InventoryBag.lh) | 待随页面检查 |
| C04 | 随身物品 | [InventoryCarry](../../assets/ui/prefab/common/inventory/InventoryCarry.lh) | 待随页面检查 |
| C05 | 物品格 | [InventoryGridCell](../../assets/ui/prefab/common/inventory/InventoryGridCell.lh) | 待随页面检查 |
| C06 | 物品单元 | [InventoryItem](../../assets/ui/prefab/common/inventory/InventoryItem.lh) | 待随页面检查 |
| C07 | 物品容器面板 | [InventoryPanel](../../assets/ui/prefab/common/inventory/InventoryPanel.lh) | 待随页面检查 |
| C08 | 物品来源区 | [InventorySource](../../assets/ui/prefab/common/inventory/InventorySource.lh) | 待随页面检查 |
| C09 | 制符配方行 | [TalismanRecipeItem](../../assets/ui/prefab/module/inventory/TalismanRecipeItem.lh) | 待随页面检查 |
| C10 | 大厅皮肤项 | [LobbySkinItem](../../assets/ui/prefab/module/lobby/LobbySkinItem.lh) | 待随页面检查 |
| C11 | 战斗卡牌 | [BattleCardItem](../../assets/ui/prefab/common/skillBattle/BattleCardItem.lh) | 待随页面检查 |
| C12 | 行动顺序头像 | [OrderAvatarItem](../../assets/ui/prefab/common/skillBattle/OrderAvatarItem.lh) | 待随页面检查 |
| C13 | 丹药槽 | [PotionSlotItem](../../assets/ui/prefab/common/skillBattle/PotionSlotItem.lh) | 待随页面检查 |
| C14 | 主技能按钮 | [SkillMainButtonItem](../../assets/ui/prefab/common/skillBattle/SkillMainButtonItem.lh) | 待随页面检查 |
| C15 | 小技能按钮 | [SkillMiniButtonItem](../../assets/ui/prefab/common/skillBattle/SkillMiniButtonItem.lh) | 待随页面检查 |
| C16 | 标准弹窗面板 | [MessageBoxPanel](../../assets/ui/prefab/common/dialog/MessageBoxPanel.lh) | 01、15 已接入，待确认 |
