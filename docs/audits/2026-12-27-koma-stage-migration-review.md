# ABYSSA 迁入 Koma Stage 评审

2026-12-27 · 评审对象为 [v1.0 迁移提案](../plans/KOMA_STAGE_MIGRATION_PLAN.md)，行号按本次 207 行工作稿。核对基线为 ABYSSA `4e19e08` 的工作树、[Koma Stage 4b2aeaf](https://github.com/hasheeper/koma-stage/tree/4b2aeaf61ce88d93d601df1fef17911f8c746023)（0.5.0、协议包 0.5.22）及本机 Lutie 的接入实例。以下是建议和现状验证，实施状态以[项目状态页](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md)为准。

**建议保留单宿主、新存档线、原生双串行三项决策。可以开始最小接入验证，正式迁移和删旧代码前先解决下列 P0。** 验收基准是内容 28 的可观察行为、玩家已读经历与作者资产。新旧实现用同一批固定输入离线核对，发布时只有 Stage 一条运行路径。

## 一、现有范围和迁移责任

| 范围 | 必须带走的内容 | 新位置 |
| --- | --- | --- |
| 固定剧情 | 四起点、15 张序幕 CG、首晨 120 节点和五组选项、四层五房教学、一次奖励、成长与商店首访 | 脚本和表演资源随作品发布。命令、游标、实际选择与回执进服务端 |
| 战斗与成长 | 五人战斗、骰面与铭约、Lv.1–3、九件商店装备、潮声溶洞三层五战、旧庄园五层初战／维护、玛丽埃塔回忆战 | 复用规则 4 和内容 28，保留 RNG、战斗撤回范围、终局与结算分离 |
| 洋馆与经济 | 31 地点映射、周一公款、五设施、工程、生产、按量整备、日期货单、12 类常规战利品、4 类鉴定模板 | 由 D5 校验时钟、库存、价格、实例与唯一发放。画面消费回执 |
| AIRP | 六人剧情调度、固定与自由事件、生活双库、委托与实物、远征节点、回馆反馈、交付、次日承接 | GM 提案，Writer 演出，Fast 可选。程序保留准入、预算、结算和纠错规则 |
| 手记和图鉴 | 事件→幕→切片、原文与舞台、三阶段图鉴、14 项观察图 | 作品投影玩家可见内容，宿主保留执行、分幕因果与分支 |
| 端侧 | 10 个正式路由含码头骰局，1600×900 React 舞台、AVG/NVL、图标、字体、立绘、表情、场景、授权 | 正式 Surface 仅交互和演出。7 个实验入口、5 个制作工具及作者源文件留在开发仓库 |

码头骰局目前独立于完整队伍经济。多人骰子事件提案、设施事件损坏、更多地牢和待验收美术按现状登记，迁移范围以已实现行为为准。[玩法总览](../archive/design/STATIC_GAMEPLAY_28.md) · [入口登记](../../config/entries.mjs) · [AIRP 运行链](../archive/architecture/LLM_AND_AIRP.md)

## 二、实施前需修订的 P0

### 1. 第 21–27、89–101、155–156 行 · 保住证据和规则才能去掉旧档结构

`D5Snapshot.run` 同时支持 `expedition` 与 `memory`。原稿只给远征保留活动战斗，读档会丢回忆战的尝试次数、战斗和撤回。`validateD5Snapshot` 用进度证据重建投影，成长判断还比较出征与上次领奖的先后。图鉴和手记查询依赖 `facts`、撤销和来源链。仅把 `campaign` 放进 Zod 无法保留这些判断。[快照类型](../../src/game-core/session/d5-types.ts) · [校验](../../src/game-core/session/d5-snapshot.ts) · [成长与进度](../../src/game-core/session/d5-progress.ts) · [图鉴](../../src/game-runtime/codex-view.ts)

- 直接沿用 `{campaign, run}`，另存规则进度序号、仍需核对的出征凭据、有效敌人证据、叙事状态及阅读记录。姓名、开局版本、时钟、当前业务阶段各有一个来源。`recommendedRoute` 从这些事实派生。`initial()` 是待选起点，第一条开局进度必须是 revision 1。宿主挂载和切支也会改变 revision，不能拿它代替 D5 进度序号。
- 复用 `projectD5Progress` 的 baseline 能力和旧命令处理中的纯规则。保留出征的 `runId`、顺序、队伍、补给实例和对应结算依据，按旧校验需要保留有效历史。用旧实现对照开局、返程、成长、赠物和回忆重试。先证明等价再缩减证据。每次点击复制整份旧 `GameRecord` 会放大所有检查点。
- 拆出 `airp-game`、`airp-director`、`airp-expedition-play`、`airp-settlement`、`airp-memory` 中仍有效的守卫、授权、奖励、节点与已读筛选。逐个替换旧驱动与存储调用。按 `airp-*` 目录整删会一起删除玩法。[命令入口](../../src/game-application/versions/d5-service.ts) · [结算授权](../../src/game-application/airp-game/policy.ts) · [敌人证据](../../src/game-application/versions/enemy-evidence.ts)

### 2. 第 100–102、176–194 行 · 正式出征依赖已接纳计划

内容 28 只给教学放行。普通出征要求匹配当前进度与整备内容的计划，核对路线、已登记委托和目标位置。绑定叙事的副本还限制撤回，节点未处理、回馆待反馈或结算未完成都会影响可用动作。当前 Stage 1 的零模型全流程与该门槛冲突。[原守卫](../../src/game-application/airp-game/validation.ts) · [已有用例](../../src/game-application/testing/game-start.test.ts)

1. Stage 1 无模型走完四起点、教学、洋馆、交易及存读。普通副本用测试夹具喂入一份通过同一校验器的计划，或把正式全链验收移至 Stage 2 Mock。正式包只开放内容 28 的四个起点。
2. 出发前由服务端生成并冻结本趟身份、种子、队伍、装备、补给数量、委托目标和预演奇物位。GM 回填合法节点与文案，玩家确认时再核验当前条件并一次扣用。改队伍、数量、路线、委托或读入另一分支后拒绝过期安排。避免把原 `expectedHead` 直接绑定到生成前的 checkpoint，接纳计划本身也会推进检查点。
3. 规则按实际清房／入袋发物。普通未入袋全失，团灭保留已入袋实例的一半，委托物团灭全失，剩余自带补给返还。带回、回馆反馈、明确交付、结案分别落事实。任务失败也要能继续游戏。
4. **奇物跟随物品实例。** 下一趟准备会替换当前计划，尚未鉴定的上一趟物品仍须找到原身份、报价和缇比台词。取得时绑定原 `runId/instanceId/grantId` 与冻结稿，鉴定前只投影未知外观，成交留回执。跨两次出征后逐件鉴定、出售、回看和分叉验证，SHOP 零模型调用。[奇物来源](../../src/game-application/airp-game/appraisals.ts) · [实物](../../src/game-application/airp-game/rewards.ts) · [回馆验收](../../src/game-application/airp-game/home-return.test.ts)

### 3. 第 101、105、189 行 · 明确入场、最后一轮和两份回执

宿主逐次核对 `facts` 与活跃子区。建议照随仓法庭示例先实现一场，所有场景复用这套约定。下表是作品动作示例。[场景校验](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/scene-facts.ts) · [示例](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/tests/hearing/server.ts) · [分幕落账](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/causality.ts)

| 动作 | 派发和落账 |
| --- | --- |
| `enterScene` | reducer，`floorActions` 预留楼层，`zoneId = floorId`、`zoneTurn = 0`、`facts.zone.phase = enter`。需要模型才能完成的收费入场列入 `requiresModels` |
| `openScene` / `respond` | 首轮由 GM 委派 Writer，成功交付后 `advanceZone` 到 1，后续每次有效轮次加一并给 `facts.zone`。入场和首轮分开可用 `entryAction` 撤回未开场的入场。场记、点书、调焦是内部变更 |
| 玩家离场 | 以真实离场行动或最后一次表演作为下一轮，先 `advanceZone` 再 `leaveZone`，交 `phase = leave`、`facts.closes = decisionId`，清空活跃区。保留结算所需实际选择、已读内容与轮次。第 0 轮取消走撤回入场 |
| GM 提交 / 玩家确认 | 声明 `sceneFactsVersion: 1`、`activeZone`、`settlement`。submit 必须在 `floorActions`，自动提交列入 `internalActions`，confirm 必须在 `stateOnlyActions`。配置 `agent.pending / decision / joinedActions`，两侧共用 `decisionId`，自定义载荷另配 `settlementKey` 和 `pending.payload` |
| 汇合 | 两侧分别给 `facts.settlement`，先到者 pending，后到者 `sceneJoined: true`。只在汇合时应用一次变更，`source: 'scene'`，提交 `episodes`，用 `facts.recap` 给工作台展示。等待时阻止冲突操作与开启第二场 |

GM 只提分幕范围、摘要、引文与授权范围内的变更。程序按实际轮次调用 `partitionEpisodes`，核对引文和对象，逐幕产生 `after`，`touch` 每幕至多两条有效持久路径。必须完整覆盖 1 到最后一轮，避免凭空补台词。当前每人每次结算最多评估一次好感，每人每事件绝对变化累计上限 2。分幕共享预算，保留证据的 `knownBy`、事实与转述的区别、授权 ID 及幂等校验。[既有结算规则](../../src/game-core/session/airp-settlement.ts)

把结算所需的已读轮次与证据显式交给 `projectContext` 或受限工具。宿主给作品的上下文参数没有整场楼层列表。写手交付也需要 `decode` 返回含 `mutation` 的结果，经 `apply` 校验后推进轮次。只有展示值时，宿主不会自动把正文写进作品状态。把真实输入通过 `describePlayer` 标为选项或自由输入，自动续轮不合成玩家发言。

宿主可根据 `agent.pending` 在挂载、读档后调度结算。若要保持现有“恢复后显式继续”体验，待确认时先保存决定，由玩家明确发起整理后再使其可调度。验收覆盖双方两种到达顺序、失败重试、仅记程序事实、半结算存档分叉，以及恢复时的实际模型调用次数。[调度与重试](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/ledger.ts) · [故障恢复用例](../../src/game-application/airp-game/recovery-exits.test.ts)

### 4. 第 83、93、141 行 · 玩家回想需要作品自己的只读数据

`projectView(state)`、`projectReplay(state, replayId)` 只收到当前检查点的作品状态和相应参数。`surface.readReplay` 调用后者，宿主内部的 `readEpisode` 属于另一条读取路径。宿主还会自行生成 `episodeId`。仅存目录 ID 会导致手记有标题却打不开正文。[SDK](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/protocol/src/index.ts) · [手记合同](../architecture/MEMORY_NARRATIVE_AND_REPLAY.md) · [原查询](../../src/game-runtime/memory-journal-view.ts)

- 第一版在同一次提交生成玩家手记和宿主分幕。固定剧本存内容版本、节点、游标、真实选择与交易回执，按版本重放。动态演出保留已读文本、必要舞台起始快照、差分、真实回应和来源。用作品的场景实例 ID 加 `sourceEpisodeId` 关联，目录随 View 下发，详情按需读取，校验当前分支可达。
- 分清生成成功、实际阅读、做出选择、业务生效。未读部分仅用于恢复现场。`tutorial-skip` 保留两个参考事件，缺舞台依据降为文字。回想零命令、零新奖励。已读游标提交也会推进 head，若要重抽，须验收首个游标提交前后的可用性。宿主 `reroll` 要求原执行仍在当前头，成功后替换该轮。保留双线用显式 fork。
- `stateOnlyActions` 仍写完整检查点。只在一处保存正文，避免再存请求、原始模型日志、整套背景数据。用长场景和战斗连续操作测状态字节、库增长、读槽及恢复耗时。若历史正文随检查点复制成为瓶颈，再评估宿主增加受分支约束的公开回放读取能力。

### 5. 第 24、135–142、155 行 · 逐入口消除浏览器权威

- 在 `GameShell` 外层只建立一次连接。现有 [GameShell](../../src/game-shell/GameShell.tsx) 第 90 行拼接 `pathname + hash` 会丢 `hostOrigin` 等查询参数，导致 iframe 刷新握手失败。只改 URL hash，保留宿主参数。`title` / `resume` 与当前投影共同决定首页，切支或 `continuous=false` 时丢弃旧动画、弹窗、待发输入和延迟结果。
- 替换 [写会话](../../src/game-client/react.tsx)、[读会话](../../src/game-client/read-react.tsx)、[装备](../../src/game-client/use-equipment-session.ts)、[系统菜单](../../src/game-client/GameSystemMenu.tsx)、[标题列表](../../src/game-client/title-save-list.ts) 和旧存档扫描。32 槽按会话提供，传稳定槽 ID，首写传 `null`，后续操作传列表最新 `version`。冲突刷新，读档处理 `replace`。默认建议分叉保留进度，明确提示原地回退会移动分支头。
- [码头骰局](../../src/apps/dice/useDiceRound.ts) 单独维护 React 局面，[判定](../../src/apps/dice/game.ts) 使用 `Math.random`，旧 HTTP 入口由构建开关控制。将掷点、锁骰、对手策略、下注和结算迁成规则命令，使用可恢复随机流。视觉旋转、演出计时留在 React。维持原有独立筹码关系。地图和教学出发也改由服务端持有种子。
- 正式包移除 IndexedDB、密钥库、直连、SW 与 Cache Storage，检查 [整备](../../src/game-client/useDepartureLoadout.ts)、[最近存档](../../src/game-client/navigation.ts)、[阅读位置](../../src/game-client/scene-reading-progress.ts)、[奖励提示](../../src/apps/menu/StartingRewards.tsx)、[动效](../../src/shared/preferences/ui-motion.ts)、[加载](../../src/shared/loading/resources.ts) 及跨页切幕。需跨刷新恢复的值进 Stage，草稿和纯显示偏好仅驻内存。用干净浏览器上下文记录写操作和网络，再禁用存储重跑，换上下文恢复同一检查点。
- 若“不留浏览器本地”覆盖整个宿主，目前工作台 `SessionSidebar.vue` 与 `PanelDivider.vue` 仍写折叠和尺寸偏好，静态服务 `no-cache` 也允许浏览器缓存后重验证。整机零持久化需宿主同步调整偏好与缓存策略。作品可独立做到业务、密钥和 UI 记录零浏览器持久化。[Surface 协议](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/protocol/src/surface.ts) · [宿主资源服务](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/site.ts)

## 三、Stage 原生能力如何接入

| 关注点 | 建议与通过条件 |
| --- | --- |
| 供应商与角色 | Stage 全局绑定 GM、Writer 和可选 Fast，支持 OpenAI、兼容接口、Google、Anthropic。作品只打开模型中心，按 `capabilities` 控制入口。Live 测 GM 的 `native` 和 `text_compat`、Fast 独立／留空回落 Writer、换绑从下一次执行生效。业务状态和公开回执不含连接或密钥 |
| 模型职责 | 日度和副本规划走 GM 限定工具，指定 `stopAfter`、步骤预算与严格输入校验。洋馆日常采用弹性串行，开场／自由输入经 GM，确定续轮直达 Writer。委托谈判和检定每轮经 GM。固定剧情和数值操作均走 reducer。`suggestClose` 在直写时取 Writer，在 GM 轮要求双方同意，玩家随时决定离场 |
| 小模型 | 默认用于保真格式修复。确有轻任务才配 `generationProfileRef: 'fast'`，避免让常规正文也切到 Fast。旧辅助槽的中文封装由 Writer 编解码承接，结算权限由 GM 结构化提案和程序校验承接。格式修复改句、空稿、截断、无效说话人或越权选项均不得推进 |
| 日度与事件 | 六人剧情名单独立于五人战斗解锁。日度按游戏时钟和玩家动作触发，固定／自由共享一天最多一个重点和一个轻量，允许留白。保留未完成事件优先、同题预占与终态后 64 日排斥、地点时段复核、跨日待办和有限纠错。整份提案校验后提交 |
| 变量与权限 | `stateVfs` 从唯一状态派生。持久节点实现 `persist()` 提供稳定值，`read[0/1/2]` 分别给目录、上下文和 GM 查证。关系、委托用稳定 ID 路径及 `masked.writer`，黑名单、奇物底价和未揭示内容用 `gm_only`，临时舞台用 `ephemeral`。库存、钱和远征情报只按在场者可知范围投影 |
| 记忆与调焦 | 按事件和当轮设置 `touched`，按需接入 `sceneLens/prepareLens`、`inspect_state`、`read_episode`、`curate_scene_context`。GM 压缩和召回复用宿主。`projectPerformance` 剔除未选建议，`coveredScenePaths` 避免同一经历重复注入。`searchMemory` 的结果可进入 Writer，连同 brief、场记、世界书、历史对白及引文一起做视角核验。给缺席者私密信息打独特测试标记，检查实际发送给 Writer 的消息、公开 View 和回放 |
| 失败与重试 | `prepareCommand` 在创建时冻结检查点和请求 ID，默认等待 30 秒。先禁重复提交，确有连续输入才用内存队列，在队首准备请求。超时或取消等待后宿主仍可能提交，先核对新快照和回执。复用同一请求处理丢回执，区分恢复推演、重试写作和主动重抽。使用宿主的活动事件和恢复点 |

参考 [供应商绑定](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/model-settings.ts) · [变量契约](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/protocol/src/state-vfs.ts) · [记忆与工具](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/working-memory.ts) · [运行调度](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/agent.ts) · [原事件合同](../archive/architecture/AIRP_DIRECTOR_AND_EVENT_FLOW.md)

## 四、核心资产和作品包

1. **版本目录先保留。** 从 [demo-v28](../../src/content/gameplay/demo-v28/content.ts) 沿非类型相对导入追踪，`gameplay` 下涉及 35 个 TS 文件，跨 26 个 `demo-v*` 目录及 `airp-director/airp-v1/airp-v2`。可以先只注册 28，打包其实际依赖。清理前核对 Catalog 摘要、ID、交叉引用和固定种子结果，单独检查工具、测试和展示层引用。避免复制出第二份长期维护的 Catalog。
2. **原件与派生词条分开核算。** `st/setting` 共 22 文件。当前正式来源覆盖 9 份世界资料（第 126 行漏了 `Light & Shadow Dice.txt`）、六人卡、玩家卡、生活指导和出征鉴定专用缇比卡。另有 Alvitr、Lenore、Vivienne 三份原卡及汇总包保留归档，汇总包重复注入会吃掉上下文。两份设计规范也在运行输入内。记录源路径、哈希、词条 ID、用途和加载条件，生活指导拆 6 个锚点和 14 个情境，GM 规划仍须获取完整指导。玩家显示名按实际开局投影。[通用清单](../../src/content/presentation/airp/generation-documents.ts) · [六人扩展](../../src/content/presentation/airp/household-documents.ts) · [缇比](../../src/content/presentation/airp/appraisal-reference.ts)
3. **世界书需要实际投影。** 声明 `entries.lorebooks`，断言主书和预期 ID 齐全，`readLoreBooks()` 可合法返回空数组。用 `projectLore` 传本场地点、人物、任务、可见字段和激活记录，另给规划 GM 需要的资料。`match` 多键取交集，“缇比在场或奇物规划”应预计算一个条件或分开投影。`when` 是 GM 触发说明。按旧 [关键词规则](../../src/content/presentation/airp/source-activation.ts) 做经济、历史、骰局等触发对照，验收换场熄灭、分叉、禁用外挂书和同名 ID 隔离。[投影实现](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/protocol/src/lore-project.ts)
4. **文风与协议分别验证。** [r8](../baselines/airp-style-r8/README.md) 59 项中启用 34 项，原样保留基线。逐条标注迁入 `sequence`、动态槽、宿主接管或退役的理由，核对宏、角色顺序、历史深度、尾锚、预填和采样差异。保留 [context21](../../src/game-application/airp-low/prose-v1.ts) 人物表现与篇幅修订、读法 6 的续谈、玩家主权、选项、表情白名单与舞台变化。`NativePreset` 描述序列，`WriterPreset` 承载 `decode/repairSource`，`agent.displayReading` 配合 `publication.scope='scene'`。校验真正的发送消息、原稿、展示和修复逐句一致性。r8 仅文风暂定认可，原样本有两处双语错误。
5. **先做可挂载产物。** 明确命名导出 `extension = defineKomaApp(...)`、`modelSamples` 和可选 `inspector`。`protocolVersion` 与 `viewSchemaVersion` 都填 1。`saveLine` 只定义兼容范围，同线升级需实际读取旧 Stage 检查点与回放。优先沿用现有 esbuild 和协议导出的 `z`，打包服务端依赖与原始文本，脱离仓库的 `node_modules` 验证装载。明确 `web/` 为唯一公开目录，保留相对资源路径、洋馆地图图层、表情清单、字体和许可。宿主核对 server 和声明的 shared 摘要，另查页面资产缺失、重复以及误打入的原稿或私有配置。[加载器](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/app-package.ts)
6. **Mock 与演示模式分别处理。** 默认 Mock 需要 `modelSamples.gm[action 或 sampleId]` 与 `modelSamples.writer[generationProfileRef 或 presetId]`，静态 GM 样本每次只给固定工具调用。多步查证用测试模型夹具补齐。`--demo` 没有 GM runner，单靠 `demoRaw` 无法跑完计划中的 GM 闭环。[Mock 实现](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/mock-models.ts)

## 五、建议执行顺序与退出条件

| 阶段 | 最小交付 | 必须验证 |
| --- | --- | --- |
| 0 | 锁定 Node 26、协议与内容基线。建立一张“现有入口／规则或资产／目标／验证用例”表 | 在 CI 复现现有失败，修复仍适用的断言。把即将退役的浏览器合同关联到等效 Stage 用例 |
| 1 | 可独立加载的包、一次 Surface 连接、四起点、教学、商店、一次真实战斗、手记、32 槽 | 新上下文恢复、同请求重放、旧版本拒绝、重启读槽、切支不重复领奖。另用有效计划跑远征、回忆战重试、图鉴撤回及码头骰局 |
| 2 | 优先做一条完整委托，再推广至六人和两条路线 | 日度→明确接单→规划→清房→带回→反馈→交付→分幕→次日。再跑拒绝、团灭、撤离、跨趟鉴定、分支改选、格式失败与断线。用 Mock 验证规则，用 Live 验证两种串行、文风和视角 |
| 3 | 生产包零浏览器业务存储，逐项清掉旧入口及 CI 依赖 | 正式包在干净目录挂载，十页资源可达，宿主抽屉与快捷键正常，分支隔离，无直连、无旧 SW。核对新旧规则输出、资产覆盖、完整测试和授权 |

Stage 1 即切断旧实现进入生产包的路径，Stage 3 再按引用清理。同步改 [CI](../../.github/workflows/ci.yml)、npm 脚本、模块边界、入口检查和 smoke，否则仍会调用已删的 Pages、IndexedDB 及 r8 编译器。宿主发布检查显式传入 ABYSSA 包路径，避免默认检查 Lutie。一个作品入口、一个 Surface 桥、复用现有规则和宿主工具即可。增加专用存储、第二套模型路由、通用插件框架或自建记忆库都缺少当前需求依据。

## 六、实施前验证范围

以下保留 v1.0 评审时的失败样本与临时包结果。修复后的完整基线和正式作品包实测见 [Stage 0 / 1 验收记录](2026-12-27-koma-stage-acceptance.md)。

- Node 26.8.2 隔离副本中，四组类型检查、模块边界、5 次无头远征、137 项构建测试、7 项文档测试、r8 完整性与 34 个启用条目的旧编译请求一致性通过。对照了 19 项来源清单摘要及缇比单独摘要。现有静态游戏构建为 1,041 文件、168.04 MiB，可作新产物对照。
- Koma Stage `core` 18 文件、119 项通过。临时包用内容 28 的 `projectD5Progress` 接真实 `loadApp + Ledger` 和内存 SQLite，通过四起点、同 ID 重放、写满 32 槽、旧槽版本及过期命令拒绝、从第 9 天分叉读回第 1 天。自由行动初始小队 4,400 G、公款 500,000 G。32 次时段推进均只写检查点，连同初始和开局共 34 个检查点。另确认错误汇合策略、未递增轮次的离场会被宿主拒绝。
- `check:baseline` 在 `check:entries` 中断。`airp` 实验入口的依赖闭包经共享路由引用 `index.html`，与 [入口检查](../../scripts/check-entries.mjs) 当前允许范围冲突。定向 UI 三文件 48 项中 42 通过、6 失败。单进程放宽超时后，两个菜单超时和保存反馈三项单独复跑通过。其余为旧分页断言（第二页应为 9–16）、`matchMedia` 测试替身和教程掉落提示。地图 smoke 4/5，失败样本仅 2 帧，断言要求超过 20 帧。建议记录单独运行耗时，先核对动画和图鉴的实际行为，再更新断言。
- 临时包只覆盖服务端开局、时段和存档协议。实际 ABYSSA Surface、完整远征接入、跨场景记忆、长档开销、零浏览器持久化和真实供应商 Live 表现均待实施验收。全仓测试未取得完整通过结果。
