# Koma Stage 剩余实施交接 · Stage 2 / 3

2026-12-27 更新。**2A 同步事务、2B 单轮邀约基底、2C 日度安排／视角／委托入口与 2D 单激活子区／多轮双串行／双向汇合事后分幕均已通过。下一项为 2E 正式出征、战斗节点与拾取。** [迁移总纲](KOMA_STAGE_MIGRATION_PLAN.md)规定行为与范围，[当前状态](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md)记录完成度，[Stage 0 / 1 验收记录](../audits/2026-12-27-koma-stage-acceptance.md)提供回归基准。接口依据见[架构评审](../audits/2026-12-27-koma-stage-migration-review.md)。

## 接手方法

1. 工作目录为 `project-abyssa`。Stage 0 / 1 / 2A / 2B 已固化为 `6d11def`，2C 已固化为 `31c78a6`，2D 变更在本轮工作树或后续提交中。先查 `git status --short --untracked-files=all`，确认 `src/koma-app/`（含 `settlement.ts`）、三条 Koma 入口脚本、`scripts/lib/{koma-assets,check-koma-writer,check-koma-daily,check-koma-scene}.mjs`、`vendor/koma-protocol-0.5.22.tgz`、锁文件与本计划齐全。Stage 1 兼容样本已从系统临时目录持久化至相邻目录 `../abyssa-stage1-compat-20261227/`（从项目根运行 `node ../abyssa-stage1-compat-20261227/compat.mjs`）。
2. 相邻 `../koma-stage` 基线为 `4b2aeaf`、宿主 0.5.0、协议 0.5.22。宿主源码仅作对照。按[工程配置](../../config/README.md)准备 Node 26、npm 11、已构建的宿主和 Chromium。协议变动先重核下表与宿主测试。作品继续使用 `appId=abyssa`、`saveLine=abyssa-d5-28`。
3. 每轮只接一个满足依赖的任务。默认顺序 **2A → 2B → 2C → 2D → 2E → 2F → 2G → 2H → 3A → 3B**。先用一条真实委托验证交付，再扩展六人和两条路线。由当前任务执行者统一修改 `server-entry.ts`、构建器和入口脚本，避免多人同时改协议。
4. 每轮在本页末尾填交接记录，注明实际动作名、改动文件、重现命令、通过及失败项、证据路径、下一步。任务编号用于交接，运行时代码按现有领域命名。只在暴露具体回归时增加用例。每次迭代先跑相关小范围验证，完整基线留给阶段验收。

**已确认的内容边界**　四个正式起点均使用内容 28、`openingFlowVersion: 1`。教学完成或跳过后直接开放巡守。首通、玛丽埃塔回忆及归队、Lv.3 沿用同版本历史入口独立回归。普通远征继续要求有效计划。禁止增加第五起点、伪造接管凭据或导入旧浏览器档案。所有可恢复业务由 Stage 保存，草稿和显示偏好驻内存，供应商、密钥、调用与恢复调度交给宿主。

## 已定位的接点

| 当前证据 | 接下来要处理的内容 |
| --- | --- |
| [服务端](../../src/koma-app/server-entry.ts)提供 `start / play / dice / planDay / enterScene / openScene / respondScene / readScene / leaveScene / confirmSceneSettlement / localSceneSettlement`，内部 `commitDayPlan / deliverSceneTurn / focusScene / noteScene / lightLore / submitSceneSettlement` 接收模型与 Writer 交付；声明 `sceneFactsVersion: 1`、`activeZone`、`settlement: { submit, confirm, localSubmit }`、`entryAction` 与 `reroll`；[VFS](../../src/koma-app/vfs.ts)从唯一状态与 `stageSettlement` 派生 `gm_only / masked / ephemeral` 节点；`play` 拒绝所有 `airp-*` | 2E 复用同一 `activeZone` 路径接入正式出征规划（替换地图拦停）、战斗节点触发/拾取与跨趟奇物冻结，保持 `saveLine=abyssa-d5-28` 兼容 |
| [旧正式事务](../../src/game-application/airp-game/host.ts)已调用[同步提交函数](../../src/game-application/airp-game/commit.ts)生成 `airp-game` 证明。[导演 reducer](../../src/game-application/airp-director/reducer.ts)已新增原生 `airp-director-stage-{day,read,settle}`（复用 `gameSettlementPolicy / gameGrants / prepareAirpSettlement`）并同步修复 `residentActorOrder` 跨宿主键序确定性 | 2E 复用 `reduceAirpGameCommit` 覆盖 `prepare / gm / node / settlement`，2F 衔接 `pendingHomeBoundary` 回馆反馈与显式交付 |
| [洋馆](../../src/apps/mansion/MansionPage.tsx)、[日志](../../src/game-client/CampaignReport.tsx)与[地图](../../src/apps/map/MapPage.tsx)通过[构建器](../../scripts/build-koma.mjs)端口绑定接入[洋馆端口](../../src/koma-app/MansionPort.tsx)、[场景阅读与散场整理层](../../src/koma-app/MansionOfferOverlay.tsx)、[日程日志](../../src/koma-app/DirectorJournal.tsx)与[委托投影](../../src/koma-app/commissions.ts)；地图普通出征仍在 Koma 模式拦停 | 2E 替换地图拦停并接入出征规划、战斗节点（`ManorBattleBinding.tsx`）和第三层委托拾取 |
| [宿主脚本](../../scripts/check-koma.mjs)已覆盖默认账本、`--routes`、`--commission`、`--writer`、`--daily` 与 `--scene`（[2D 专项](../../scripts/lib/check-koma-scene.mjs)）；[浏览器脚本](../../scripts/check-koma-surface.mjs)已接入 2C/2D 多轮双串行与事后整理浏览器闭环 | 2E 新增地图出征规划、节点生成/阅读/结算、委托物拾取与奇物实例对照；保留所有既有对照用例 |
| [回馆用例](../../src/game-application/airp-game/home-return.test.ts)默认内容 22，[委托夹具](../../src/game-application/testing/airp-commission-fixture.ts)默认 24，可显式传 28，[正式夹具](../../src/game-application/testing/airp-game-fixture.ts)起点默认 `airp-director` | 新对照显式指定 28、正式起点、按量补给与当前委托登记版本。直接复跑历史用例只说明旧合同仍成立 |

宿主核对路径均相对 `../koma-stage`。重点阅读 `packages/protocol/src/{index,zone,state-vfs,preset,lore-project}.ts`、`packages/server/src/{app-package,agent,ledger,mock-models,model-settings}.ts` 和 `tests/{zone-fixture,recovery.test,working-memory.test}.ts`。用已锁定协议的类型和真实装载结果裁决接口差异。

## Stage 2 · 第一条可玩闭环

### 2A · 内容 28 对照和 D5 同步事务（基底通过）

- [x] **兼容样本**　相邻持久目录 `../abyssa-stage1-compat-20261227/`（已从系统 `$TMPDIR` 迁出防重启丢失）保留 Stage 1 包、关库后的 `stage.sqlite`、`summary.json` 和副本复测脚本。从项目根运行 `node ../abyssa-stage1-compat-20261227/compat.mjs`。本次复核四个会话的分支、进度和余额，教学及自由行动第 32 槽分叉，9 份手记逐字段相同。对象键顺序会影响直接 JSON 序列化的摘要，旧包的原始摘要只用于校对旧包。跨机交接需另带该目录副本。
- [x] **内容 28 对照**　[委托夹具](../../src/game-application/testing/airp-commission-fixture.ts)显式传 28，走统一自由行动、六人材料、读法 6 和 context21。第一日黄昏在广场承接艾洛拉《旧药箱的搭扣》，登记时段 2，目标 `slot:3:0:cleared`，票据发放后 D5 序号 37。提取前后的票据状态、事实和出发快照摘要一致。此处用旧规则和离线生成替身，原生模型及返程验收接 2B–2F。
- [x] **共用函数**　[reduceAirpGameCommit](../../src/game-application/airp-game/commit.ts) 接受已验证的 before、catalog、`{kind, command}` 及可选 readers，返回 candidate、receipt 和原存储提交字段。prepare 接受服务端准备的 next 和 expectedHead，其余分别复用 ExpeditionGMCommit、NodeCommit、SettlementHostCommit。行为包括过期拒绝、受限推进 worldHead、生成已读及结算证明、整档与回执校验。每步由 expectedHead 和 proof 派生请求身份。旧异步适配器负责读写，Stage 后续用 `pack(proposal.candidate)` 接入。仅从受信服务生成 change，严禁从客户端透传 next。
- [x] **真实重读**　宿主规范化键序曾改变旧导演的表情清单、来源 head 和 GM 交接原文，导致输入摘要不一致。[检查点](../../src/koma-app/checkpoint.ts)将两类顺序敏感事实保存为 JSON 文本，读时恢复来源字段顺序，兼容已有对象事实，继续走完整 D5 校验。后续消费事实先调用 `unpack`。原生 Writer 直接冻结演出与实际选择，长档阶段复测字节增长。

**复跑**　`npm run build:koma` 后执行 `npm run check:koma -- --commission` 和 `npm run check:koma -- --quick`。前者对照同步回执与候选状态，检查重试、错误 head、篡改、关库重启、分叉、错误出征、第三层绑定与原分支隔离。其入口是测试脚本，正式地图仍待 2E。相关应用层用例为 `npm run test:application -- src/game-application/airp-game/home-return.test.ts src/game-application/airp-game/game.test.ts src/game-application/testing/airp-commission-inspection.test.ts`，本轮 10/10。

### 2B · 世界书、原生预设与单轮邀约（离线基底通过）

- [x] **装配**　[构建器](../../scripts/build-koma.mjs)调用[资产转换](../../scripts/lib/koma-assets.mjs)，核对 19 份日度来源和缇比原件，按 SHA-256 逐项验证。主书 `abyssa-core` 共 38 条，含 9 份世界设定、7 张人物卡、玩家身份、完整生活指导、6 个锚点和 14 个情境。五张人物卡附设定规范中的对白口径。原稿及备用资料保留在仓库。构建后看包外 `dist-koma/assembly.json` 的来源、条件、顺序和采样。清单仅公开 `web/`。
- [x] **作用域**　[sceneLore](../../src/koma-app/lore.ts) 使用宿主 `projectLore`，按任务、地点、在场者、本档姓名及当前可见文本装配。7 份可选世界设定沿用原关键词，匹配时限定主书。F 仅邀约，R 按书和词条接收本场 lights。在场或鉴定加载缇比，`task: "daily"` 取完整生活指导。验过同名外挂、禁用、换场和缺主书。后续由 2D 的 `activeZone.activeLore` 接入 GM 主动点亮。
- [x] **预设与正文**　r8 顺序 `100001` 的 59 个模块、34 个启用项逐项记录去向。派生 `abyssa-r8` 共 14 节点，六个 marker，空预填，输出协议置尾。保留文风宏、context21 弹性篇幅和人物表现。原件中的外部示例、旧助手回复与内部推演提示仅存档。采样交宿主绑定，旧请求的字节一致性只由旧基线检验。[Writer](../../src/koma-app/writer.ts) 按 `abyssa-cues-v1` 校验在场者和差分，宿主保留双语原稿，`displayReading` 投影中文块。三项候选仅供选择，`projectPerformance` 只取正文。
- [x] **模型边界**　[作品 GM 规则](../../src/koma-app/SKILL.md)随服务端加载。[邀约](../../src/koma-app/offer.ts)只收 `performOffer({eventId, locationId})`。服务端核对 D5 在场者、可达性、时段、事件和阅读状态。GM 只选 `focus`，经一次 `run_writer` 委派。内置 Mock 以卡片 ID `ripple.elora.old-medicine-case` 取 GM 样本，按 `abyssa-r8` 取 Writer 样本。缺模型、错地点、伪造角色、直接提交内部动作、缺样本、空稿、截断、非法说话人或差分均拒绝。只有完整稿缺 cue 自闭合斜线才进入修复，改正文或候选均拒绝。使用临时宿主设置检查 Fast 独立绑定及留空回落 Writer。真实供应商、文风与多轮列入后续验收。
- [x] **恢复**　[专项](../../scripts/check-koma.mjs)从 `commissionOffer(28)` 取得第一天黄昏小广场的未打开邀约。日度由旧夹具准备，之后由宿主执行并检查实际消息、原稿、阅读块、工具结果和回执。成功新增一个宿主楼层，检查点可选字段 `offer = {eventId, locationId, value: {lines, choices}}` 进入 View。D5 事实、余额、委托状态与已读手记逐字段相同。重放同一请求命中原回执，关库后第 32 槽分叉恢复待选，第 1 槽回到生成前。失败时保持原检查点。

**复跑**　`npm run build:koma` 后执行 `npm run check:koma -- --writer`。本次服务端 SHA-256 为 `8bdceea21e8d91a60f6bcfd5dc8fd28729e935729d1df1ccec8b5506e5d67f7e`。同时复核 `--quick`、`--commission`、`check:koma:surface`（四起点及确定性界面）、四组类型检查、模块边界、两条旧 r8 基线和 2A 兼容样本（4 会话、9 份手记）。

### 2C · 日度、视角与委托入口（离线与浏览器闭环通过）

依赖 2A、2B。对照 [导演 reducer](../../src/game-application/airp-director/reducer.ts)、[居民](../../src/game-application/airp-director/residents.ts)、[委托投影](../../src/game-runtime/airp-commission-view.ts)。

- [x] **原生 D5 重演事实**　[导演合同](../../src/game-application/airp-director/contracts.ts)、[解析](../../src/game-application/airp-director/parse.ts)与[reducer](../../src/game-application/airp-director/reducer.ts)提取共用 `commitPlannedEntries`，新增 `airp-director-stage-day` 与 `airp-director-stage-read`。首次接纳与整档重演共用 `validateDirectorPlan`、事件 ID 派生、按时发布与预算登记；零 Mock `jobs`、零 `materials`、零 `lowMaterial` 入档。[手记投影](../../src/game-runtime/memory-journal/generated.ts)同步支持 `airp-director-stage-read` 与后续 `airp-director-choose`，零告警生成可按需回放条目。
- [x] **显式日度请求与校验**　[日度模块](../../src/koma-app/daily.ts)与[服务端](../../src/koma-app/server-entry.ts)新增公开动作 `planDay`（`requiresModels`）、GM 工具 `propose_day_plan` 与内部动作 `commitDayPlan`。按游戏日期、相位、六人常驻表、未完事件和预算构造只读输入；验证重放幂等、同日重复点击 0 模型调用拒绝、错日／超预算／虚构卡／缺复核自由卡均拒绝、次日留白（`entries: []`）通过、同题预占及终态后 64 日冷却生效。
- [x] **唯一状态派生 VFS 与视角隔离**　[VFS 模块](../../src/koma-app/vfs.ts)从 `D5GameRecord` 派生 `/world/calendar`、`/mansion/facilities`、`/party/roster`（明确区分五人战斗资格与六人剧情名单）、`/party/growth`、`/mansion/inventory`、`/expedition/active`、`/commissions/active`、六人 `/relations/{actorId}`（`masked.writer`）、`/gm/{daily_budget,blacklist,appraisal_slots}`（`gm_only`）和 `/scene/{current_place,present_actors}`（`ephemeral`），所有持久节点提供 `persist` 与 `read[0/1/2]` 并写入 SQLite `episode_mutations`。以真实 D5 玛丽埃塔未公开后续与 GM 主题私密标记实测：GM `inspect_state` 可见，Writer VFS、真实 `writer_request.messages`、公开 `view` 与手记回放均为零泄漏。
- [x] **洋馆入口、可恢复阅读与独立决策**　[邀约](../../src/koma-app/offer.ts)新增 `offerSession`（为 2D `activeZone` 预留 `floorId / sceneId / cursor / attitude / paused` 接点），[服务端](../../src/koma-app/server-entry.ts)将 `deliverOffer` 列入 `floorActions`，新增 `readOffer`（`advance / attitude / pause / resume`，`stateOnlyActions`）与 `decideOffer`（`accept / defer / decline`）。未读完拒绝 `accept / decline`，选回应态度不触发接单，读完最后一句才提交 `airp-director-stage-read` 产生 `readSceneIds`，确认决定在同一事务中清除 `offer / offerSession`。前端经[构建器](../../scripts/build-koma.mjs)四条端口绑定接入[洋馆端口](../../src/koma-app/MansionPort.tsx)、[阅读层](../../src/koma-app/MansionOfferOverlay.tsx)、[日程日志](../../src/koma-app/DirectorJournal.tsx)与[委托投影](../../src/koma-app/commissions.ts)（零新增 `MODE === "koma"` 分支）。

**复跑与 2D 接点**　`npm run build:koma`（本次服务端 SHA-256 为 `cb46c5aa7935de42b4f175942c441554650c8a8f2d7c04d5fe5e5cce355c5409`）后通过 `npm run check:koma -- --daily`、`npm run check:koma:surface`（含 `--daily` 完整浏览器闭环：六人洋馆 → 日志安排日程 → 刷新幂等 → 推进至黄昏小广场 → 邀约收起／刷新恢复 → 读完选态度 → 第 31 槽分叉验证接单与拒绝分支 → 手记回放）、`npm run check:koma`（32 槽冷读 33 ms / 读槽 2,362 ms）、`--routes`、`--commission`、`--writer`、`compat.mjs`、16 份导演应用单测（77/77）、洋馆/日志/手记前端单测（29/29）、137 项构建合同、5 次无头远征与 99/99 受保护文件 SHA-256。2D 接点：将 `state.offerSession` 升级为宿主 `activeZone`（`zoneId = floorId`），`performOffer` 拆出 `enterZone` + 首轮 `entryAction`，接入续轮 `direct_writer`、自由输入、`leaveZone` 与 `settlement: { submit, confirm }` 事后分幕结算。

### 2D · 单场景、阅读与事后分幕（离线与浏览器闭环通过）

依赖 2C。先跑邀约场景，返程与战斗节点沿用同一条场景路径。下表是职责，动作名由实现统一确定。

| 操作 | 协议与业务条件 | 必验反例 |
| --- | --- | --- |
| 入场 | `enterScene` 进 `floorActions` 与 `requiresModels`，预分配 floorId 作为 zoneId，`enterZone` 置第 0 轮。声明 `activeZone`、`sceneFactsVersion: 1`、`openScene.entryAction = "enterScene"` | 第二场、无模型扣费、零轮退出（`returnBeforeEntry`）和未开场 SQLite 恢复 |
| 首轮与续轮 | `openScene` 与 `respondScene(free_text / check)` 走 `agent`（支持 `add_zone_note` / `activate_lore_entry` / `curate_scene_context` + `run_writer`），确定日常续轮 `respondScene(option)` 走 `direct_writer`。有效交付经 `deliverSceneTurn` `advanceZone` 并写 `facts.zone`。`describePlayer` 只描述实际输入，`projectPerformance` 排除未选建议 | Writer 失败、`reroll` vs `readScene` 后拒绝 `reroll`、自动续轮、重复读游标、选项过期 |
| 离场 | `suggestClose` 仅提示。`leaveScene` 按真实离场动作先递增再 `leaveZone`，给 `facts.zone` 与 `facts.closes`，保留 decisionId、仅切已读句证据、实际选择和可授权变更 | 拒绝建议后续谈、离场后未授权挂载（0 模型调用）、未读内容进入回忆 |
| 结算 | `submitSceneSettlement` 列入 `floorActions` + `internalActions`，`localSceneSettlement` 列入 `floorActions`（仅记程序事实），`confirmSceneSettlement` 列入 `stateOnlyActions`。实现 `agent.pending / decision / joinedActions` 与 `settlementKey`，两侧按 decisionId 写 `facts.settlement` | 玩家先到、GM 先到、重复确认、失败重试、仅记程序事实、半结算 SQLite 重启与分叉 |
| 汇合 | 后到者 `sceneJoined: true`，只应用一次。`partitionEpisodes` 无重叠、无缺口覆盖实际轮次（1..`totalZoneTurns`），每幕给 `after`、至多两条合法非 `gm_only` `touch`。提交 `episodes`、`source: 'scene'`、`facts.recap` | 错引原文、遗漏/重叠轮次、越权路径、重领、错误分支、超事件好感上限 2 |

- [x] 用[授权策略](../../src/game-application/airp-game/policy.ts)和[结算校验](../../src/game-core/session/airp-settlement.ts)核对 `grantId`、`basisIds`、`knownBy`、事实和转述。在[结算模块](../../src/koma-app/settlement.ts)与原生 `airp-director-stage-settle` 中共享同一套规则校验：跨幕共享事件好感预算，每次结算每人最多评估一次好感，每人每事件绝对变化累计上限 2（实测 3 场连续同一事件 +1 / +1 / 第 3 次 +1 拒绝对照）。同步修复 `residentActorOrder`（[居民表](../../src/game-application/airp-director/residents.ts)）以消除 Koma Stage 键序重排导致的 `policy` 哈希漂移。将实际已读轮次、权威证据与合法路径显式交给 `projectContext`。
- [x] 仅在玩家明确授权整理后（`authorized === true`）暴露可调度的 `pending`；实测未授权离场后挂载 0 次模型调用，半结算 SQLite 重启挂载 0 次重复调用。等待汇合期间阻止 `play / planDay / enterScene / dice` 等冲突操作。实测 `openScene` 在当前头可 `reroll`、`readScene` 推进游标后 `reroll` 被拒并需通过 `fork` 保留原结果。同步修复暂缓邀约后跨时段重开与多轮楼层唯一 `turnKey`。
- [x] [手记查询](../../src/game-runtime/memory-journal-view.ts)与[导演手记投影](../../src/game-runtime/memory-journal/generated.ts)目录随 View，详情经 `surface.readReplay` 读取当前分支（零业务提交、零模型调用）。宿主分幕与作品回想共用已读 D5 证据，以本场实例（`zoneId / decisionId`）和 `sourceEpisodeId` 挂接 `sceneEpisodes` 元数据，保留重放所需舞台、每轮玩家真实输入与来源，不把宿主随机生成的 `episodeId` 当作唯一正文来源。

**复跑与实测指标**　`npm run build:koma`（本次服务端 SHA-256 为 `a94c18cf37cbc9c385bdc6ab5b23411b50db3ef95af202335a3df92ae3b8b110`）后通过 `npm run check:koma -- --scene`、`npm run check:koma:surface`（全量含 2C/2D 3 轮双串行、自由回应、拒绝收束建议后续谈、双向汇合归档、仅记程序事实回退与分叉回放，零错误）、`npm run check:koma`（32 槽 max save 42 ms / cold 35 ms / warm 33 ms / load 2,316 ms）、`--routes`、`--commission`、`--writer`、`--daily`、`compat.mjs`（4 会话 / 9 份手记）、四组 TS 类型检查、1,644 文件模块边界、22 页入口、584 项核心单测、137 项构建合同、5 次无头远征、17 份导演/游戏应用单测、29 项洋馆/日志/手记前端单测、两条 r8 基线及 99/99 受保护文件 SHA-256（0 失配）。**2D 多轮与分幕容量实测（`--scene`，47 个检查点含 3 轮对白与 2 幕结算）**：单检查点最大 `stateJson` **35,547 B**（远低于 8 MiB D5 pool 限制），累计 `stateJson` 910,600 B，SQLite 文件 6.62 MiB，独立新模块冷读 folio **4 ms** / 冷加载半结算槽分叉 **36 ms**（远低于 12 s 超时红线）。Live 供应商与完整 31 分钟 `check:baseline` 留待 2H。

### 2E · 正式出征、战斗节点、拾取

依赖 2D。核心对照为[准入守卫](../../src/game-application/airp-game/validation.ts)、[规划](../../src/game-application/airp-expedition-gm/service.ts)、[节点](../../src/game-application/airp-expedition-play/service.ts)和[奖励](../../src/game-application/airp-game/rewards.ts)。

- [ ] 将地图 Koma 提示分支替换为正式准备动作。服务端冻结 runId、种子、路线、队员、按量补给、装备依据、已登记目标和奇物经济模板。GM 只在允许的槽位填节点与文案。重查整备或委托变更，取消及模型失败可恢复且不扣用。
- [ ] 接纳后由服务端读取 departureTicket，核验 expectedHead、commandHash、eventId / stepId / objectiveId / slotId 与 commissionRewardVersion。用原 `start-expedition` 扣用一次。改队伍、换物品、过期票据、未登记任务、跨支重放分别拒绝，保留教学例外。
- [ ] 在[战斗绑定](../../src/apps/battle/ManorBattleBinding.tsx)接入节点投影。抵达、清房和实际结果触发，事件未处理时阻止推进。至少完成一个真实节点的生成、展示、阅读和结算。守住已读经历撤回限制。清房实物按任务目标进委托背包，校验第三层实际槽位、同趟身份及唯一性。
- [ ] 巡守第三层撤离，检查携带、撤离与结算是不同事实。分叉复测提前撤离、团灭、重试和无委托出征。奇物另按[鉴定规则](../../src/game-application/airp-game/appraisals.ts)核对同模板不同实例、跨趟保留、逐件出售、价格和资金。

**通过条件**　从普通地图操作真实发起 GM 规划并完成出发至返程。正式 Mock 路径禁止装入 `formalAirpFixture` 状态、直接注入票据或跳过所有节点。记录出发前后补给、实物、货币与检查点。

### 2F · 回馆、交付、结果、次日

依赖 2E。用 [pendingHomeBoundary](../../src/game-application/airp-game/home.ts) 和回馆用例作为对照。现有边界查询依赖旧导演阅读事实，接入新阅读证据时要同时覆盖历史重演和当前分支。

- [ ] 从合格返程进入 `feedback`，`delivery=pending`。反馈只引用实际同行者、已读节点、目标及终局。未取得目标时进入原失败或重试路径。检查未返程、反馈前、整理前均不能交付。
- [ ] 反馈读完按 run 依据结算。明确交付后 `delivery=confirmed`，逐项核对委托物、普通战利品和授权奖励。读取结果场景后按 event 依据结案，关闭到期的待办。每次读档后重复交付、重复确认都只生效一次。
- [ ] 次日用 `sceneLens / prepareLens`、`coveredScenePaths` 和宿主记忆工具查证往事。验证已知者记得交付，缺席者只见获授权的转述，旧委托不再待交付，后续事件按原条件开放。同一经历只注入一次。分叉到交付前再次读取与重新规划，检查记忆隔离。

**通过条件**　真实浏览器从标题点进自由行动，日度 → 广场接单 → 地图规划 → 清房取得 → 撤离 → 反馈 → 整理 → 主动交付 → 结果 → 手记 → 次日。另从交付前分叉选择暂缓。两支关库重开后状态和原文各自一致。

## Stage 2 · 扩展与签收

### 2G · 覆盖其余玩法与资产

- [ ] 六人名单、31 处地点映射、固定三张工作稿、自由事件和生活双库逐项对照。增加联络、日常、推迟、拒绝、过期、未完优先与同题排斥案例。工作稿沿用现有审定状态。
- [ ] 庄园巡守、潮声溶洞均跑普通计划，按各自规则覆盖胜利、撤离和失败。验证空计划拒绝、合法无委托、跨日反馈、商店首访和缇比鉴定。历史首通链继续单测。
- [ ] 在真实 Surface 补齐恢复目的地、阅读锁、等待进度、明确重试、断线重连和分支替换。`prepareCommand` 在发送时冻结请求，超时先核对宿主快照及回执，重试沿用原请求。切支清掉旧动画、输入和迟到响应。测试禁用浏览器存储和外网，核查宿主抽屉可见装配、原文、调用与分幕。

### 2H · 验收与容量

- [ ] 在[账本脚本](../../scripts/check-koma.mjs)和[浏览器脚本](../../scripts/check-koma-surface.mjs)增加可复跑的原生 Mock 路径。建议两个脚本都用 `--story`，实现后再登记命令。本轮现有命令见下方。检查脚本确实进入新分支并输出次日交付断言，避免未知参数回落旧用例。
- [ ] 测短档、完整委托和多趟长正文。记录单检查点最大字节、累计 stateJson、SQLite 与 WAL、启动、列 32 个不同进度、实际载入最旧和最新槽位耗时。复核 D5 8 MiB 池化限制、宿主 folio 12 秒超时。旧测恢复最慢 9,412 ms。先定位重复正文、上下文或重演开销，保留证明、完整规则校验与同线兼容。
- [ ] 在配置好的 Live 环境人工复核 GM 原生工具和 `text_compat`、Writer 两种串行、Fast 独立及回落、换绑后下一轮生效。按 r8 评读角色差分、玩家主权、续谈、外语混入、引文与场景收束。记录模型角色、样例和判断，屏蔽密钥。缺可用 Live 环境时标记待验，禁止把 Mock 文稿计作 Live 通过。
- [ ] 目标设备复测 1600×900、全屏、手机横屏、整备长帧和地图实际帧率。安排 G5 真人试玩、图鉴 10/14 项线稿和 10-03 留白签收。缺原始 GIF 时注明仅核验成品与静帧。把自动化结果、人工待验和素材缺口分别登记到状态页。

## Stage 3 · 退役与交付

### 3A · 用已通过的新路径替换旧依赖

1. 在 2H 取得行为对照后，先记录每个候选删除项的生产引用、测试引用、替代检查与保留原因。检查 `scripts/build-koma.mjs` 的 alias 和静态导入、`config/entries.mjs`、[CI](../../.github/workflows/ci.yml)、[npm 脚本](../../package.json)、`tests/build` 和 `tests/smoke`。当前 CI 仍准备 Pages 并运行旧浏览器存储测试。
2. 先迁移正式入口和 CI，使用锁定版本的已构建宿主运行 Koma 账本、路线、Mock 及浏览器验收。保留组件目录、五个制作工具和独立 UI 发布检查。核对开发与生产构建的依赖闭包后再分批移除旧 alias、模式分支、浏览器存档、BYOK、模型直连、后台任务、SW 和 Pages 发布链。
3. 逐引用拆除旧生成编排。保留 D5 规则、作者源、当前叙事证据、授权、结算及有效回放。内容 28 静态依赖跨 26 个 demo 目录，每批清理后核对 Catalog 摘要、固定种子、入口、设定摘要与媒体清单。替换依赖旧测试设施的 `--routes` 对照后再删相关夹具。旧线上资源和用户档案由旧版管理。
4. 将有效机制写入 `docs/architecture/`，同步 README、文档索引、工程配置、状态页与部署记录。更新失效命令与回退方式，说明宿主布局偏好和普通 HTTP 缓存的归属。

### 3B · 独立包与回退演练

- [ ] 在干净目录装载，核对 manifest、服务端与共享摘要、唯一公开目录、资产许可、核心场景及十页资源。检查生产包无测试夹具、旧存储入口、模型直连或私有材料外泄。在相邻宿主执行 `pnpm exec tsx tests/release.ts ../project-abyssa/dist-koma/abyssa.koma-app`。
- [ ] 使用 2A 留下的 Stage 1 数据副本升级，读旧槽、手记、续玩和分叉，再从本次场景中途及半结算重启。回退时使用配套旧包与升级前数据库副本，保留新数据。记录支持的读写方向、版本号和实际验证结果。线上发布另按用户安排执行。
- [ ] 收口证据包含打包摘要、基线命令退出码、Mock 与 Live 结果、真人签收情况、已知限制、回退记录。确认生产路径只依赖 Stage。按用户要求的范围交付，未实测项目保留待验状态。

## 已有命令与交接格式

在项目根目录执行。代码变更后先重建再跑作品专项。仅改文档时运行最后三条即可。Stage 0 / 1 完整基线上次 Vitest 耗时约 31 分钟，7 项依赖外部样本，详见验收记录。

```sh
npm run build:koma
npm run check:koma
npm run check:koma -- --routes
npm run check:koma -- --commission
npm run check:koma -- --writer
npm run check:koma -- --daily
npm run check:koma -- --scene
npm run check:koma:surface
npm run check:koma:surface -- --daily
node scripts/check-airp-style-baseline.mjs
node scripts/check-airp-low-r8.mjs
npm run check:baseline
node scripts/check-doc-links.mjs
node --test scripts/documentation.test.mjs
git diff --check
```

**下一轮可直接交给执行模型的指令**

> 阅读本页和迁移总纲第 3 节。核实完整工作树，执行 2E。基于 2A 同步事务（`reduceAirpGameCommit`）、2C 委托登记与 2D 统一 `activeZone` 场景路径，将地图 Koma 拦停分支替换为服务端冻结的正式出征规划与 `departureTicket` 核验出发，接入 `ManorBattleBinding.tsx` 节点投影、第三层目标清房拾取进委托背包、撤离/团灭/重试/无委托分叉以及奇物跨趟实例与逐件出售（商店 0 次 LLM 调用）。保持 `saveLine=abyssa-d5-28` 与 `../abyssa-stage1-compat-20261227/compat.mjs`、`--scene`、`--daily`、`--writer`、`--commission` 兼容，严禁在正式 Mock 路径装入 `formalAirpFixture` 或跳过所有节点。

| 任务与日期 | 变更文件及接口 | 实测命令与证据 | 未通过或待验 | 下一步 |
| --- | --- | --- | --- | --- |
| 勘探 · 2026-12-27 | 对照工作树与宿主源码，整理执行计划 | 沿用 Stage 0 / 1 验收记录 | Stage 2 / 3 均待实施 | 2A |
| 2A · 2026-12-27 | 同步提交、检查点、内容 28 夹具、宿主专项 | 见上方 2A 复跑与本机样本 | 正式 GM 生成、战斗后交付和次日记忆待验 | 2B |
| 2B · 2026-12-27 | 主书、r8、`performOffer`、`deliverOffer`、离线专项 | 见上方 2B 复跑 | 正式日度、阅读与选择入口、多轮、分幕和 Live 待验 | 2C |
| 2C · 2026-12-27 | `airp-director-stage-{day,read}`、`planDay / propose_day_plan / commitDayPlan / readOffer / decideOffer`、`stateVfs`、洋馆/日志/委托端口绑定、`--daily` 账本与浏览器专项；固化基线提交 `6d11def` 与 `../abyssa-stage1-compat-20261227/` | `build:koma`、`check:koma`（含 `--daily / --routes / --commission / --writer`）、`check:koma:surface`（全量含 2C 浏览器流）、`compat.mjs`、77 项导演应用单测、29 项洋馆/日志/手记单测、137 项构建合同均通过；99/99 受保护文件零改动 | 多轮场景、`activeZone`、分幕结算、正式出征规划与 Live 供应商待验 | 2D |
| 2D · 2026-12-27 | `airp-director-stage-settle`、多轮 `airp-director-stage-read`、`residentActorOrder`、`enterScene / openScene / respondScene / readScene / leaveScene / confirmSceneSettlement / submitSceneSettlement / localSceneSettlement`、`add_zone_note / activate_lore_entry / curate_scene_context / settle_scene`、`src/koma-app/settlement.ts`、阅读层自由输入与散场整理面板、`--scene` 专项；2C 固化提交 `31c78a6` | `build:koma`（SHA-256 `a94c18cf...`）、`check:koma`（默认 / `--routes` / `--commission` / `--writer` / `--daily` / `--scene`）、`check:koma:surface` 全量、`compat.mjs`、四组 TS、1,644 文件边界、584 核心/137 构建/17 应用/29 前端单测、两条 r8 基线及 99/99 受保护文件全通过；多轮检查点最大 35.5 KiB，冷读 folio 4 ms / 加载 36 ms | 正式出征规划、战斗节点与委托拾取、回馆交付、次日记忆与 Live 供应商待验 | 2E |
