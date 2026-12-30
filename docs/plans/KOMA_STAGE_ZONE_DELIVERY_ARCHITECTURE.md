# Koma Stage 演区联系、导演交付与前端白盒方案（0.6 作品接入评审）

> **2026-12-29 · 版本交接。** 参照相邻仓库的 `../koma-stage/docs/kernel-0.6-plan.md`，通用字段、数据迁移和验收顺序以该文为准。本文维护 ABYSSA 的接入需求和工作台体验目标。宿主与作品 SDK 已在开发树同步到 0.6.0。日程与单场结算已接入导演交付。当前能力对照见[Koma Stage 能力与接入顺序](KOMA_STAGE_REMAINING_HANDOFF.md#koma-stage-能力与接入顺序)。
>
> **兼容目标**　先用原宿主和原包建立对照，再由新版宿主读取副本，最后升级依赖新能力的作品包。旧绑定、旧档和中断恢复分别验收，回退使用旧宿主、旧包和升级前数据库副本。
>
> [迁移总纲](KOMA_STAGE_MIGRATION_PLAN.md) · [Live 实测问题清单](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md) · [剩余实施交接](KOMA_STAGE_REMAINING_HANDOFF.md)

---

## 一、四条顶层宪章（反退化红线）

1. **能力与展示彻底剥离**：引擎只定义通用契约与物理验收边界，绝不硬编码“日度 / 季末 / 远征 / 跨组”等作品业务概念；前端仅消费声明式展示载荷，支持自定义排版与风格，零业务硬编码。
2. **永远两层平坦拓扑，绝不嵌套子区**：全局导航严格限定为「Level 0 主区时间流 ↔ Level 1 平坦真子区」+「叶子只读调试弹窗」，禁止任何子区套子区或第三层时间流。
3. **控制反转（Agent 主动契约）**：非对白宏观推进沿用 `勘探收集 → 指导/笔记/计划 → 总结算`。作品校验业务提案，宿主检查工具准入、来源、提交身份和事务。K1 已支持显式拒绝后在剩余步数内改交一次。
4. **主区 100% 所见即所得**：主区实线轨必须与主 GM 持久上下文、顶部 Context Meter 及 Compaction 边界保持 1:1 严格同构。

---

## 二、新契约层（Contracts & Protocol）

### 2.1 两层协议分工

| 层次 | 归属 | 职责 |
| --- | --- | --- |
| **基础协议层（作品私有通讯契约）** | 作品自身（如 ABYSSA） | 自定 GM 业务字段与匹配标识（`eventId`、`stage`、`handoffKey`、`carryClues`），驱动后续子区触发与额外上下文装配；在 State VFS 中采用**一事一路径 `/events/<eventId>`**（配 `hook: 'open' \| 'settled' \| 'expired'` 与 `touched` 命中），替代挤爆单路径 2 幕召回上限的集合大路径（`/commissions/active` 仅保留作 LOD 0 索引）。 |
| **框架通用契约层（引擎原语）** | Koma Stage（`@koma/protocol`） | 提供以下 **2 大核心对象 + 2 项横向声明**，零作品业务硬编码。 |

### 2.2 对象 A：统一演区契约（Unified Zone）

将 Lutie 低语/气泡、ABYSSA 轻量小品/副本短遭遇与重点长场景统一为同一种演区抽象，在 `zoneRef` / `ZoneState` 上扩展可选声明：

- **视觉权重与切屏档位（`weight`）**：
  - `'bubble'`：内联气泡微区（如观察窗低语、一句话寒暄、副本 1–2 句短遭遇）；
  - `'compact'`：小卡片真子区（如轻量小品、大事件中间衔接段、暂缓过渡段）；
  - `'featured'`：大卡片真子区（如重点事件、主线高潮、终局大戏）。
- **横向联系（`link`）**：
  ```ts
  type ZoneLink = {
    threadId: string                               // 同一大事件或流程链稳定标识
    threadTitle?: string                            // 链展示名
    relation?: 'continues' | 'stage_of' | 'follows' // 同场续接 / 同事件阶段 / 跨事件衍生
    stage?: string
    stageLabel?: string                            // 如 "邀约" / "馆内行动" / "归馆结算"
    continuesZoneId?: string                       // 显式续接的前序子区 ID
    parentThreadId?: string                        // follows 指向的父事件链 ID
    statePath?: `/${string}`                       // 关联的 VFS 权威实体路径，如 "/events/..."
  }
  ```
- **在场视角（`audience`）** 由作品从当前演出名单推导，玩家凯尔、GM 和旁观者另行处理。独立单场和跨区继承都要应用。
- **上下文与装配继承（`inherit`）**：
  - `mode: 'none' | 'deck_only' | 'summary_plus_tail' | 'full_history'`
  - 选择 `none` 可省略来源，其余三档均须传 `fromZoneId: string`。`summary_plus_tail` 最多取最后两轮，`full_history` 同样按已读与总预算裁剪。
  - 同时出现 `fromZoneId` 和 `continuesZoneId` 时须指向同一可达来源。
- **结算模式（`settlementMode`）**：
  - `'immediate'`（默认，离场即结）
  - `'defer'`（附 `bundleKey`：关闭子区立即释放 `activeZoneId`，本支保留已读范围与离场凭据）
  - `'none'`（纯过场/微互动，免 AI 总结，只留回放与程序事实）

### 2.3 对象 B：统一「导演交付」契约（`DirectorDelivery`）

**K3 实装**　作品在独立提交楼层返回 `facts.delivery`。洋馆日度安排用 `scope: {kind:'current'}`，单场结案用 `scope: {kind:'zone',zoneId}`。需要回顾时声明 `retrospect:true` 并复用 `facts.recap`。展示字段为 `presentation: {title,summary?,items?}`，条目用 `{label,value,episodeId?}`，引用本次复盘内的幕。宿主从回执和差分派生锚点与生效状态。只有 `stateOnlyActions` 的提交若需展示交付，应将可展示结果安排到真实提交楼层。确认仍可仅建检查点。

以下五块描述作品的一次业务交付。宿主只保存作用域、可选回顾、展示和已提交结果引用。`settlement` 与 `guidance` 通过作品专属工具和 D5 事务解释。待确认提案与已生效变化分别展示。

| 块 | 语义 | 说明 |
| --- | --- | --- |
| **`scope`** | 作用域挂载 | 可绑定 `0 个子区`（锚定当前检查点：日度/出征计划）、`1 个子区`（单场总结）、`N 个子区 + 里程碑`（按 `bundleKey` 冻结具体来源，`threadId` 用于导航）、或 `检查点区间 [from, head]`（多日/季末宏观总结，后续扩展）。K3 先做零区与单区，K4 增加多区。 |
| **`retrospect`** | 后向回顾（可选） | 总述 + 分幕切分（每幕回锚真实 `(zoneId, startTurn..endTurn)`，并附可选知情者集合 `knownBy?: string[] \| "*"`）+ 证据归因。 |
| **`settlement`** | 结算提案（可选） | 变量、关系、物品、日程、实体状态等变更提案，交作品守门器严格核验。 |
| **`guidance`** | 前向引导（可选） | 下一步日程、节点编排、伏笔种子（`directorSeeds`）、GM 软便签更新，或预挂给后续关联子区的初始场记与世界书（“总结同时指导下一步”）。 |
| **`presentation`** | 纯展示描述（与能力解耦） | 标题、视觉权重、一句话折叠摘要、通用结构化条目（分幕/日程/节点）、跳幕锚点与生效变化芯片。 |

- **典型组合示例**：
  - 洋馆日度安排 = `scope(0)` + `guidance` + `settlement(日程)` + `presentation`
  - 单场日常结算 = `scope(1 zone)` + `retrospect` + `settlement` + `presentation`
  - 跨组大事件结案 = `scope(bundle)` + `retrospect(跨子区)` + `settlement` + `guidance(衍生余波)` + `presentation`
  - 季末/多日宏观总结 = `scope(区间)` + `retrospect` + `settlement` + `guidance(下阶段种子)` + `presentation`

### 2.4 横向原语：非对话里程碑与执行作用域

- **非对话程序里程碑（`facts.thread`）**：无 Writer 的程序 `commit`（接单、出征、清房拾取、确认交付）可附带 `threadId` 与简短里程碑标签，自然接入事件链并作为跨组「导演交付」的程序事实证据。
- **执行作用域（`executionScope`）**：每次模型执行显式区分：
  - `'main'`：进入主 GM 持久追加上下文线；
  - `'isolated'`：脱离主线的独立短上下文副轨（可带 `trackId` 标识同一趟临时作用域，如单趟远征），`trackId` 只供审计归组，各次独立生成使用受限投影，主线只接收获准的结果一次。

### 2.5 单子区定镜边界与「跨地点转场 = 子区委托」模型

跨地点外出或换场演出（例如在温室谈妥“同去码头验货”、在餐厅约好“转去露台或酒窖细谈”）**并非不可实现，而是不能在单个房间子区内部强行切景——本质上它是一种「子区委托（下一跳平坦子区）」**：

1. **当前阶段边界（单场独立子区）**：
   - 每个激活子区严格对应**单一地点定镜连续演出**（背景图、在场 `actorIds` 与知情视角 `audience` 固定）。
   - 当前子区的正文与 `<choice/>` 须能就在当前房间原地接演；若玩家在对话中提议外出或换场，本场只负责达成口头约定并自然收尾，绝不在旧背景上脑补跨地点转场。
2. **未来跨区模型（子区委托 / 下一跳平坦子区，严守两层平坦拓扑）**：
   - **入场时决定归档方式**。宿主 `scene-facts.ts` 核对入场、各轮和离场的元数据一致。临场提议换地点时，已按 `immediate` 开启的场景先独立结算，再用合法 `link / inherit` 续接。预先确定需要合并归档的两段，在各自入场时指定 `settlementMode: 'defer'` 和相同 `bundleKey`，按以下步骤接续。
     - **Zone A（发起子区）**：在原房间敲定外出/换场约定后离场，由作品提交确定性委托/下一跳入口（登记同一 `threadId`、`relation: 'stage_of' | 'follows'`、目标地点 `locationId`、新同行名单 `actorIds`、`continuesZoneId` 与 `inherit` 继承档位，并可经 `guidance` 预挂下一场初始场记）；
     - **主区切换（Level 0）**：该下一跳以「子区委托」入口呈现在目标地点／日程／地图（或在确定性切场后显式进入），由宿主切换目标背景与同行立绘，不破坏当前子区与检查点边界；
     - **Zone B（目的地子区）**：按新地点、新 `audience` 认知隔离边界与合法继承的前序已读摘录独立开演；结案时通过同一 `threadId` / `bundleKey` 合并为一次跨子区「导演交付」。
3. **与叙事轴 / 机制轴的分工协同**：
   - **自由涌现子区**主攻**叙事轴**（人与关系、生活反差、冷和平质感、魔王存在感），设施等级/资金余额/库存等机制数据仅作防穿帮底图；
   - **固定事件与子区委托**除承载主线推进外，也是 **LLM 承担机制介绍、设施风味与跨地点外出小品**的主阵地（如设施竣工、首次鉴宝/出征引路、约定同行外勤等）。

---

## 三、新框架能力层（Kernel & Runtime）

### 3.1 2 必填 + 2 可选模型角色

| 主位 | 可选轻量位 | 任务边界 |
| --- | --- | --- |
| `gm` | `gm_lite` 回落 `gm` | 主线固定 `gm`，独立短任务可用轻量位。当前原生尾部与独立压缩均使用主 GM |
| `writer` | `writer_lite` 回落 `writer` | 正式演出默认主笔。短题词和微互动按任务档位选用轻量位，修复优先走轻量位，视觉权重只控制展示 |

作品在 `agent.dispatch` 声明 `executionScope` 与可选 `tier`，GM Lite 仅用于 `isolated + lite`。旧 `slots.fast` 迁到 `writer_lite`，旧配置导入按 `writer_lite → profiles.fast → repair` 选择。新槽显式清空后跟随主位。已绑定的调用失败按原故障策略处理。供应商、密钥与模型绑定归宿主。

独立 GM 输入使用 `agent.projectIsolated(state,event)`，缺省为 `null`。作品在 `Outcome.mainResult` 显式提供允许主线读取的结果。省略或返回 `null` 表示仅留审计。作品还需检查简报、工具返回、`projectContext`、`projectAnchor`、`projectWriter` 和 `stateVfs`，避免将私有过程写入公共投影。

### 3.2 跨区继承与在场视角

- 继承默认为 `none`。从当前 head 沿 parent 回到 runStart，在本支选择已关闭的来源。原文按楼层与已读边界读取，去除未读尾句、未选候选、GM 私稿。旧票据无法证明已读时，只取有授权的摘要或留空。
- 换人时按新名单重建场记、世界书和可见状态。`deck_only` 也逐项复核。原文尾段与 `full_history` 仅限同批在场且证据授权覆盖的内容。分叉、重抽、旧分支和前周目分别验证。

### 3.3 结算、跨区归档与生命周期

- `immediate` 沿用本场双向汇合。`none` 只留程序事实与回放。`defer` 延后叙事归档，在本支登记关闭凭据、真实楼层与已读范围，活动位立即释放。现行 `state.settlement` 会阻塞普通行动，延期事项须与正在等待确认的决定分开。
- 接单、消耗、拾取和确认交付即时提交。K4 由作品在当前分支明确结案，冻结来源集合。一次决定只汇合一次，汇总仅处理新增授权。过期或放弃可在冻结后直接用 `settlement.localSubmit` 做程序收尾，同一 `scope` 保留回放，省略复盘和分幕。切支仅改变可达范围。压缩保留来源。重复请求、换请求 ID 重交、迟到回包和复用已消费来源均要验收。
- 结案前提交独立楼层 `facts.bundle = {decisionId, scope}`，由 `agent.decision` 读回该决定。`scope = {kind:'bundle', bundleKey, sources:[{zoneId,closeId}], milestones?:string[]}`。按本周目离场顺序列出真实入场和离场楼层 ID。无对白里程碑使用带同组 `facts.thread.bundleKey` 的检查点 ID。归档时 `facts.delivery.scope` 与冻结值一致，`retrospect:true` 引用复盘，每幕及其条目明确 `zoneId`。延期场的 `agent.readBlocks` 需在离场后仍能核对每页已读前缀。
- K2 已一次迁移 `episodes` 的知情字段与两项区内唯一键。K4 按 `(checkpointId, zoneId, startTurn)` 和 `(checkpointId, zoneId, sourceEpisodeId)` 定位，逐区校验分幕、引文与回锚。D5 守门器仍有单区假设，见 [D5 场景守门器](../../src/game-application/airp-director/reducer.ts#L221)。作品按来源核验跨区证据，按确定性顺序归因本次新增变化。
- 跨区结案与单区一样，在一个短事务内写检查点、回执、分幕、变更与 head。两区均从第 1 轮起、都用同名 `ep-1`、中间插入无关场与压缩，仍能逐区定位。写入第二幕失败时整笔回滚。

### 3.4 主副线与上下文预算

第二会话前三个 GM 请求累计输入 37,013 tokens，其中缓存命中 16,094。首次结算请求估算 15,538，实收输入 16,813。统计与复现见 [ISSUE-11](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md)。

1. 以玩家选择和确定性动作划分事件。邀约与承接、反馈与结果可合并演出，保留决定、实物扣用及结算凭据。按完整事件实测调用次数。
2. 独立任务检查 `timeline.sources` 无 GM 楼层回填、`read_record` 和压缩输入。主线只接收一次授权结果。优先移出重复地点表、完整固定卡及静态枚举，结合 `contextDelta / directoryDelta` 验证每次追加量。
3. 按模型容量和实际请求预算决定压缩时机。35K～50K tokens 为待测区间。

### 3.5 群像记忆与认知隔离

1. **授权**　作品在 `agent.audience` 返回本次演出 NPC ID，`Outcome.knownBy` 标记源轮次，`EpisodeStep.knownBy` 标记归档幕，二者由宿主取交集。`readBlocks` 只从已提交的阅读游标返回目标页已读块数。`projectBrief` 投影简报，`projectWriter` 使用最后一个参数的 `facts / deck`，`searchMemory` 给出可核验的 `episodeId` 或 `path`。`knownBy` 由证据和作品授权确定。`"*"` 仅指明确公开。未启用隔离的旧作品沿用旧逻辑。ABYSSA 启用后，旧条目能从已读来源恢复知情者才发送，否则仅供 GM 查证。`audience` 取在场 NPC，空名单只取公开信息。凯尔与艾洛拉的私聊无法仅凭凯尔在场进入柯萝萝单人戏。
2. **召回**　先限本支本周目和知情范围，再排近期、路径与 Lens 命中，最后去重、限额。检查 `searchMemory`、Writer 求证、重写、装配台与继承。多人戏按「在场共知 / 各人已知」投影。需要所有人都有权限的原句只在授权覆盖全场时发送。
3. **来源**　本场已读原文只入 `chat_history`，归档往事由 Episodes 选入。VFS 复用 `/relations/<actorId>` 提供角色概况及获准的补充事实，`/events/<eventId>` 提供精准索引。按来源去重、限制总量，旧检查点保留原路径证据。验证最终 Writer 请求。
4. **留白**　GM 的私有构思在现行工具中名为 `blueprint`（原设计称 `writersRoom`），作品按白名单生成公开简报。二手转述以自然语言和合法知情者落账。镜头外零后台演算。

### 3.6 通用主动增量勘探层与前缀缓存契约

**实装进度（12-29）**　GM 两步功能已验。[作品调度](../../src/koma-app/server-entry.ts)对日程、开场、自由续谈与主动检定开放状态、分幕、编号、`query_memories` 和 `read_lore`。日程 5 步，可先查 3 步再提交和改交。场景 7 步，末步委派。普通点选直交 Writer，战斗见闻沿用独立轻量位，单场结算仅开放编号回查与提交。[同档对照](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#gm-第二步同档回放)

主 GM 线程采用 **Append-Only Prefix Cache（只追加、永不改写历史）** 范式，摒弃酒馆式“每轮全量重注入”与“事后改写旧 `tool-result` 存根”做法，将勘探能力沉淀为宿主通用只读原语与作品侧增量纪律：

1. **首锚点冻结 + 跨动作统一顶层键（保 `contextDelta` 与 KV Cache）**
   - `projectAnchor` 仅在周目起点与每次 Compaction 重置时冻结写入一次，承载当前剧情大阶段与极简全局态势基座，不将大体量全量世界观与全员完整人设卡常驻硬灌。
   - 同一作品下所有主线 GM 动作（如 `planDay` / `openScene` / `respondScene` / `submitSceneSettlement`）须在 `projectContext` 保持**统一顶层命名空间**（共享持久态放稳定顶层键，动作专属临时载荷放专用槽位），防止切换动作时互相触发 `contextRemoved` 导致后续整坨重发。
   - 可调焦路径、GM 私有路径、辅助书和可点亮目录走内核 `directoryDelta`。完整静态典籍目录按需用 `read_lore` 浏览。
2. **四组正交只读勘探原语（宿主通用，零作品硬编码）**
   - **`inspect_state`**　传 `prefix` 浏览[作品 VFS](../../src/koma-app/vfs.ts)，例如 `/events/` 和 `/gm/`。传 `paths` 精读 1～16 条路径，`includeHistory` 附本支本周目的变化。历史先取最近一页，按单路径续查。GM 私有目录在 `memory.gmPaths`，Lens 候选路径在 `memory.paths`。
   - **`query_memories({ knownBy?, includePublic?, excludeKnownBy?, path?, threadId?, query?, limit?, cursor? })`**　按新到旧返回本支本周目主线分幕的 `episodeId`、演区、轮次、标题、知情范围、短摘要、路径与可选事件链。`knownBy` 要求全员知情，默认含公开。`includePublic: false` 排除公开和未知，`excludeKnownBy` 用于核对信息差。旧档按 `legacyKnownBy` 还原，未知时仅可由 GM 无知情条件检索。`threadId` 取首轮 `facts.zone.link.threadId`，旧邀约缺该字段时可按路径与关键词回查。
   - **`read_episode({ episodeId, includeRawTurns?, part? }) / read_record({ number, part? })`**　按幕 ID 或压缩交接编号回查。原始轮次按已读范围投影，精读长结果以 `nextPart` 续取，按序拼接 `jsonPart`。
   - **`read_lore({ bookId?, entryIds?, category?, query?, limit?, cursor? })`**　浏览启用书的静态目录，`category` 匹配文件夹名。按书与 1～3 个词条 ID 或关键词读原文，排除动态模板。每页最多 3 段，每段最多 3,000 码点。Writer 点亮走 `activate_lore_entry`。
   - **分页**　目录和路径历史默认 10 条、最高 20 条，按约 4,096 tokens 提前分页。用原查询和 `cursor: nextCursor` 续读，切支、切换筛选或书目修订后重查首页。超长目录项用 `part / parts` 和 `jsonPart` 逐页还原。
3. **勘探结果缓存复用与自然生命周期**
   - GM 查阅回执追加到当前线程，含演出的精读在回放时按已读范围重投影。定向证据与自动召回按 `episodeId` 去重，保留目录中的命中理由。供应商缓存命中以实报为准。
   - 待总上下文自然接近预算阈值时，由 Compactor 统一压入带 `[编号]` 的 `<memo>` 并刷新锚点，旧大段只读回执随旧历史自然退场。仅明确不入主线的临时副轨才走 `executionScope: 'isolated'`。
4. **作品侧配套：世界书原子化拆分与多书架分层**
   - [构建器](../../scripts/lib/koma-assets.mjs)从受保护原件按标题切段，`assembly.json` 记录来源、摘要、书目、条件和顺序。主书 `abyssa-core` 共 66 条，辅书 `abyssa-reference` 共 28 条。冷锚取知识边界、驻地、玩家、双账原文、地点、六人小传与日程等。[共享基底](../../src/koma-app/daily.ts)
   - [世界书](../../src/koma-app/lore.ts)按当前可见话题、在场者和启用状态重算。货币与两本账分开，玛丽埃塔姓名单独出现时只触发人物相关内容。关系与身世按本人知情单独点亮，玛丽埃塔身世再核对回忆归队凭据。密档等 `knownBy: []` 资料只供 GM 查证。
   - [Writer](../../src/koma-app/writer.ts)按来源场景核对名单，同席复用上一场直接写入的场记和获准词条引用。词条重新套用本场条件。焦点、选项与表情按场更新。换人时只接收宿主授权的回忆，部分知情仅带标注摘要。两场原文合计超预算时，宿主在请求前以获准摘要重建前场记忆。

---

## 四、新前端方案（Workbench 白盒呈现与交互）

### 4.1 两层导航 + 叶子弹窗（零套娃）

- **Level 0（主区时间流）**：唯一全局时间轴；
- **Level 1（平坦真子区）**：顶栏永远只有 `< 主区`，专注连续多轮对白与本场装配台（`StageDeck`，附只读「本事件前序链路」索引），内部永不嵌套子区；
- **叶子只读弹窗（`StageDebugDialog`）**：任意节点（含主 GM 导演交付、`gm_lite` 独立执行、气泡微区）一键掀盖查 Prompt、工具往返、模型原文、Token 与守门差分，看完即关，绝非第三层时间流。

### 4.2 三类节点的切屏硬边界

| 节点类型 | 主区形态 | 切屏行为 |
| --- | --- | --- |
| **非子区**（导演交付 / `gm_lite` 独立节点 / 里程碑 / 压缩条） | 独立折叠气泡 / 极简行 | **永不切屏**（留在主区） |
| **内联微区（`bubble`）**（低语 / 副本 1–2 句短遭遇） | 原地内联气泡 | **永不切屏**（留在主区，防反复跳屏） |
| **真子区（`compact` 小卡 / `featured` 大卡）** | 小卡（紧凑 1–2 行，去笨重预览与计数条） / 大卡（高光预览锚点） | 切入 Level 1 现场，离场回主区。多轮内联气泡同样受单激活约束 |

### 4.3 「导演交付」独立气泡（从子区卡片解耦）

- 子区卡片回归纯粹（只呈现演出状态、进入/回放入口、事件链徽标与轻角标如 `待汇总 / 已汇总`）；
- 一切「导演交付」（单场总结、跨组结案、日度安排、出征编排、阶段宏观总结）均为主区时间轴上的**独立折叠交付气泡**，彻底消除 `已propose_day_plan >` 与肿胀的卡内复盘体；展开按通用积木显示总述、条目/跨子区跳幕锚点与变化芯片，点 `[</>]` 查原始交付审计。

### 4.4 「最多双轨 + 事后赋权折叠 + Discord 占位条」

主区左侧保留 ~18px 极窄双轨槽，**同一时刻至多 2 条轨**（绝不成多线蜘蛛网）：
- **左实线轨 `┃`**：主 GM 持久上下文（1:1 同构于 Context Meter 与 Compaction）；
- **右细虚线轨 `┆`**：单次临时独立副轨（如一趟退潮岩窟远征，入本分出 `╭┄`、归馆合拢 `╰┄`，绝不跨日拉长竖线）；
- **进行中展开 → 事后赋权折叠**：副轨执行期间保持可见便于实时盯盘；归馆或对应「导演交付」落盘后，副轨细碎过程自动收拢为极轻的 **Discord 式占位条**（`── 已折叠 N 条副轨记录（点击展开） ──`），点击单段原地展开，点副轨头一键展开全部；
- **中途主 GM 介入无缝贯通**：中途主 GM 介入节点落回左实线轨打实心点 `●` 清清楚楚亮出，右细虚线轨 `┆` 连贯贯穿而过不中断，表示前后独立任务属于同一趟行程，模型历史按各任务独立装配：

```text
  ┃     📅 [导演交付] 第 1 日洋馆日程 · 重点《旧药箱》+ 轻量《杯沿热气》 ›
  ┃     ┌ [小卡 · 链:旧药箱] 邀约 (4轮 · 待汇总 · 回放 ›) ┐
  ┃     └───────────────────────────────────────────────┘
  ┃  ╭┄ 退潮岩窟远征（独立副轨 · 已完成）[展开全部 4 条]
  ┃  ┆  ── 已折叠 2 条副轨记录（点击展开） ──               ← Discord 占位条（原地展开，零套娃）
  ●  ┆  ⚡ [主 GM 介入] 岩窟 2 层 · 发现异常徽记            ← 实线主轨打点 ●；右虚轨 ┆ 连贯不断！
  ┃  ┆     ┌ [大卡] 异常发现 (5轮 · 回放 ›) ┐
  ┃  ┆     └───────────────────────────────┘
  ┃  ┆  ── 已折叠 2 条副轨记录（点击展开） ──               ← 与上段共用同一副轨
  ┃  ╰┄ 远征归馆 · 战果回流主线
  ●     ╔ [大卡 · 链:旧药箱] 归馆结果 (6轮 · 回放 ›) ════╗
  ┃     ║ 艾洛拉：「……这个搭扣居然真的完好带回来了。」     ║
  ┃     ╚═══════════════════════════════════════════════╝
  ●     ✦ [导演交付] 事件结案 · 旧药箱的搭扣（涵盖邀约与远征 · 4 幕） ›
```

### 4.5 「时间连续折叠」与「跨日不连续因果聚合」分离

- **原地折叠**严格只作用于连续相邻的轻量项，遇主 GM 介入、压缩线或切换事件绝不挪动时间顺序，保障分叉与检查点 100% 诚实；
- 跨天穿插日常、暂缓再续、撤退二次远征等**不连续事件链**，通过主区原地**事件链筛选（`全部时间流 | 只看：某事件链`）**与卡片上的 **`← 上一段 / 下一段 →` 锚点跳转**实现全景追踪（全程停留在 Level 0，零嵌套）。

---

## 五、实施顺序与交接

`../koma-stage/docs/kernel-0.6-plan.md` 已登记 K0～K5 的实现、旧包兼容和回退实测。配套版本与 2D 单场适配见[功能复测](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#六2d-fix-复测记录)。作品按[两步执行清单](KOMA_STAGE_REMAINING_HANDOFF.md#闭环与基础能力清单)接入。

1. **2E 已验**　真实出征节点已验证演区、轻量独立任务和一次性回流，返程检查点保存在 [04 槽](KOMA_STAGE_REMAINING_HANDOFF.md#2e--正式出征战斗节点拾取)。
2. **2F 已验**　反馈、结果和次日后续按场归档，用 `link / inherit` 续接。宿主依阅读游标限制模型精读，半读、压缩和分叉回查通过。待交付、结案和跨日暂缓见 [05～07 槽](KOMA_STAGE_REMAINING_HANDOFF.md#2f--回馆交付结果次日)。需要共同结案的连续场景才启用延期。
3. **GM 两步已验**　查阅、分书与跨场装配见第 3.6 节。下一步按 2G 补既有玩法覆盖。[实档与交接](KOMA_STAGE_REMAINING_HANDOFF.md#koma-stage-能力与接入顺序)

双轨动效、整链筛选与 ISSUE-08 组件复用后排。第一阶主线按[宪法](../ABYSSA_CONSTITUTION.md)使用平坦演区，Koma Live 由作品 Surface 挂载。
