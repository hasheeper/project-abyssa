# ABYSSA 迁移至 Koma Stage：架构总纲与分期实施规格（v1.4 内核优先）

2026-12-31 更新。**本地 Stage 0.6.0 默认试玩为内容 30，第一章机制包为内容 31，均使用规则 4。** 2G-A 已完成现有玩法与同版回馆交接的功能验收。2G-B 接入自动日程、动态站位与恢复，同时按 CUT-10 撤下独立回忆战。[2G 执行清单](KOMA_STAGE_REMAINING_HANDOFF.md#2g--内容-29-与日度编排)

- **作品与设计**　`project-abyssa` 的 `main` 已到 `255affa`，线上旧静态版为 `v0.1.0-alpha.5`。玩法、叙事与演出按[项目最高宪法](../ABYSSA_CONSTITUTION.md)执行。
- **当前实装**　宿主 `hasheeper/koma-stage` 基于 `4b2aeaf` 的开发树，Stage `0.6.0`、`@koma/protocol` `0.6.0`、Node 26、SQLite WAL。[原架构评审](../audits/2026-12-27-koma-stage-migration-review.md) · [当前状态](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md) · [Stage 0 / 1 验收](../audits/2026-12-27-koma-stage-acceptance.md)
- **目标宿主**　Stage 0.6 的通用契约、迁移与验收以相邻仓库 `../koma-stage/docs/kernel-0.6-plan.md` 为准。K0～K5 已在宿主开发工作树实现，作品接入条件见第 3.6 节。

> **三项已拍板总边界（2026-12-27 用户确认）**
> 1. **彻底转向 Koma Stage 单一宿主**：不再并行维护 Cloudflare Pages 静态试玩站、浏览器 IndexedDB 存档与前端 BYOK 密钥库；顺势清理退役的历史浏览器适配层与旧版本兼容包。
> 2. **AIRP 按 Koma Stage 宪章彻底重构**：废除旧浏览器后台异步收起生成、场景 GM 强制关门与独立小模型中文封装；统一采用「三层物理隔离（Engine / GM / Writer）＋双串行模式＋单激活子区＋事后赋权分幕结算」。
> 3. **旧浏览器存档不做跨引擎迁移**：Koma Stage 作品包以干净的新存档线（`saveLine`）起步，不背负旧内容 `demo-v1`～`demo-v26` 与 `legacy-v1` 的浏览器 IndexedDB 迁移包袱（但保留被现行玩法复用的内容定义数据与全部作者原稿）。

---

## 1. 为什么要迁移 & 现有资产哪些能直接复用

**当前范围**　Stage 0 / 1 已完成基线与确定性玩法验收。2A～2D 已接入同步事务、主世界书、原生 Writer 预设、模型中心、日度安排、单激活演区、多轮双串行与单场事后分幕。已接入 `start / play / planDay` 和 `enterScene / openScene / respondScene / readScene / leaveScene`。授权后由宿主调度 `submitSceneSettlement`，内容 29 起由界面自动发出 `confirmSceneSettlement`，可走 `localSceneSettlement` 仅记程序事实。每日首次自由行动自动登记 `beginDayPlan`，允许 `skipDayPlan`。未成单时日志可补排。无匹配目标时直出，已登记、本趟匹配且尚未绑定的委托走规划。D5 事项终态、次日名额、分支交付及 GM 按需查证已通过专项。[作品入口](../../src/koma-app/server-entry.ts) · [实档复核](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#七闭环复核) · [宿主源码基线](https://github.com/hasheeper/koma-stage/tree/4b2aeaf61ce88d93d601df1fef17911f8c746023)

**准入决策（2026-12-27）**　默认试玩 30 沿用内容 28 的规则。独立包 31 另走[首章顺序](KOMA_STAGE_REMAINING_HANDOFF.md#第一章机制包--内容-31)。以下说明默认包。统一新档完成或跳过教学后直接开放巡守，同时关闭庄园首通。巡守符合条件的返程仍可给予准备礼和普通队员 Lv.2。实际接管凭据是玛丽埃塔归队和 Lv.3 成长的前置条件。真实首通返馆剧情收束时通过 `chapterClaim` 授予归队资格。[事件 Step 1](CHAPTER_ONE_POLISH_PLAN.md#第一批补充--事件与主线骨架) 起，五人私人往事仅供 GM 查阅，后章按阶段与场合另判。Lv.3 还要求领取 Lv.2 后重新出征，并让该成员完成合格返程。验收使用同版本历史开局命令独立跑首通链，正式包只提供四个统一起点。详见[准入](../../src/game-core/session/ordinary-expeditions.ts)、[开局](../../src/game-core/session/game-start.ts)和[成长](../../src/game-core/session/d5-progress.ts)。

ABYSSA 当前架构早已完成了最难的「规则与界面解耦」，但在浏览器单机架构下，被迫自己维护了一整套 IndexedDB 事务、池化压缩（8 MiB 限制）、浏览器 AES-GCM 密钥库、前端直连模型重试与后台任务宿主。迁移到 Koma Stage 后，**底层设施全部交由宿主统一承担，ABYSSA 只聚焦「玩法规则 + 1600×900 视觉表面 + 世界设定与演出」**。

| ABYSSA 现有层 | 规模 | 迁移去向 | 复用结论 |
| --- | ---: | --- | --- |
| `src/game-core/`（battle / session / contracts） | 195 文件 / 22.4K LOC | 打包进 `.koma-app/server/index.mjs`（`reducer` 车道与守门器） | **直接复用**（零 DOM、零网络，已通过纯 Node ESM 无头闭环校验） |
| `src/game-application/versions/d5-*` | D5 规则事务模块 | 适配为 `KomaApp.apply()` 内部纯状态演进函数 | **核心复用**（剥离 `IndexedDbGameStore` 与旧 v1–v3 兼容分支） |
| `src/game-runtime/*-view.ts` | 战斗／洋馆／设施／配装／图鉴／记忆只读查询 | 适配为 `KomaApp.projectView()` 与 `KomaApp.projectReplay()` | **改造来源**。保留有效证据与查询语义，图鉴和手记按当前分支投影 |
| `src/apps/` + `src/game-client/` + `src/shared/` | ~1000 文件 / 117K LOC（React 19 + 1600×900 固定 Stage） | 打包进 `.koma-app` 静态表面目录（`entries.publicDirs`），运行在 Stage `100vw × 100vh` 受控 `iframe` | 复用视觉层。替换所有读写会话、路由、存储、模型入口，内容 29 撤下码头骰局 |
| `st/setting/` + `docs/baselines/airp-style-r8/` | 22 个设定文件 + r8 预设 | 转换为 `.koma-app/lorebooks/` 与 Koma 原生 `sequence[]` Writer 预设 | **结构化转换**（原件在迁移验收完成前保持只读保护） |
| `src/game-infrastructure/`（IndexedDB / `connection-vault` / `airp-direct` / `rp-http-client`） | 26 文件 / 1.9K LOC | **退役移除** | 由 Stage Server SQLite WAL、系统钥匙串/DPAPI 密钥库与全局供应商中心替代 |
| `src/game-application/airp-*` + `src/game-client/airp-generation/background-tasks.ts` | 仅旧浏览器编排与后台宿主，保留奖励、准入、阅读和结算规则 | **按 Koma Stage 宪章重构并退役旧实现** | 替换为 `KomaApp.agent`（`SKILL.md` + 授权工具箱 + 单激活子区 + 事后分幕结算） |

---

## 2. 目标拓扑：ABYSSA 作为 `.koma-app` 作品包

参照 `@koma/protocol` `0.6.0` 的 `manifest` 契约与 `project-lutie` 的实际打包模式，ABYSSA 产出独立作品包 `dist-koma/abyssa.koma-app/`：

```text
dist-koma/abyssa.koma-app/
├── manifest.json                 # appId: "abyssa", release, saveLine, minStageVersion: "0.6.0", protocolVersion / viewSchemaVersion 均为 1，entries.lorebooks: "lorebooks"，server / shared 带 SHA-256
├── server/
│   └── index.mjs                 # Vite SSR 自包含 Node 26 ESM，命名导出 extension 和 modelSamples
├── runtime/                      # entries.shared（若拆分受 SHA-256 校验的共享模块）
├── lorebooks/
│   └── abyssa-core/
│       ├── book.json             # { bookId: "abyssa-core", name: "守望者之崖", scope: "primary" }
│       ├── world/                # 由 st/setting/*.txt 转换的带 YAML frontmatter 的 Markdown 词条
│       ├── character/            # 六名常驻角色 + 缇比
│       ├── player/               # 玩家身份与本档姓名
│       └── household/            # 日度完整生活指导、6 锚点和 14 情境词条
└── web/                          # entries.publicDirs: ["web"]；Vite 构建的 React 表面与运行态资产（不含 sources/ 与工具）
    ├── index.html                # entries.surface: "web/index.html"
    └── assets/                   # 编译后的 JS/CSS、WebP 场景、立绘差分、字体与图标
```

### 宿主与表面运行关系

```mermaid
flowchart LR
  subgraph StageServer["Koma Stage Server (127.0.0.1 · Node 26 · 唯一权威)"]
    Ledger["SQLite WAL 账本\nsessions / branches / checkpoints / floors / episodes / save_slots"]
    AbyssaServer["abyssa.koma-app/server/index.mjs\ndefineKomaApp<AbyssaState>\nD5 确定性内核 + Agent 工具箱 + VFS + 预设编译器"]
    Runner["GM ToolLoopAgent & Writer 子区\n全局模型供应商 + OS 钥匙串加密"]
  end

  subgraph StageShell["Koma Stage 主窗 (Vue 3)"]
    Drawer["右侧黑曜石白盒抽屉 (448px 覆盖层)\n主区导演流 ⇄ 单激活小酒馆子区 ⇄ 本场装配台"]
    subgraph Surface["受控 iframe (100vw × 100vh)"]
      Bridge["@koma/protocol/surface\nconnectSurface<AbyssaView>()"]
      UI["ABYSSA React 19 + 1600×900 固定 Stage\nTitle / Prologue / Mansion / Map / Battle / Shop / Menu / Character / Dice / Settings"]
    end
  end

  UI <-->|"幂等 Command 上行 / 只读 View Snapshot 下行"| Bridge
  Bridge <-->|"MessagePort (init / commit / replace / ui.folio / ui.replay)"| Ledger
  Ledger <-->|"dispatch() / apply() / projectView()"| AbyssaServer
  AbyssaServer <-->|"工具掩码 / stateVfs / projectWriter"| Runner
  Ledger <-->|"白盒观测 / 分叉 / 检查点回溯"| Drawer
```

---

## 3. 核心协议映射

第 3.1～3.5 节以 SDK `0.5.22` 为基准，包含已验收路径和后续作品目标。第 3.6 节记录 0.6 的单场接入与后续边界。

### 3.1 权威状态 `AbyssaState`（存入 `checkpoints.stateJson`）

**Stage 1 实现**　作品状态为 `{game, dice}`，初始均为 null。服务端以 `initialD5Record` 和 `createD5Reducer` 共用原交易校验。game 保留 D5 的 head、内容身份、snapshot、facts、撤回依据、必要叙事证据及有序请求 ID。宿主读取存档目录时检查每份快照的哈希，作品检查版本、身份、序号与目录所需结构。激活存档、继续游戏或回放时从事实组重建提交链并运行原校验器，拒绝旧存档来源、错误摘要和伪造余额。宿主负责检查点、分支、回执与槽位。当前仍执行 D5 池化体积校验（8 MiB），宿主检查点以 JSON 写入并随证据增长。[服务端入口](../../src/koma-app/server-entry.ts) · [共用规则](../../src/game-application/versions/d5-service.ts)

**2D 状态**　在 `game / dice` 之外，`zone` 保存唯一活动演区，`settlement` 保存正在汇合的决定。`activeZone(state)` 从 `zone.ref` 投影。延期归档需要独立的待办凭据，见第 3.6 节。

**后续收敛目标**　下表描述职责。优先在现有快照里复用同一事实来源。长档测量后，先用对照验证证明等价，再按需要缩减证据与旧预算限制。跨版本保持旧检查点的可读性。

| 字段域 | 职责 | 说明 |
| --- | --- | --- |
| `meta` | 规则进度序号、内容身份，姓名和开局版本由 campaign 持有 | 结合 `init.entryIntent` 与业务状态推导落点，禁止用宿主 revision 当 D5 序号 |
| `campaign` | 游戏日与相位、小队资金 `G`、免费配给与战术库存、装备、角色成长与赠物、按进度常驻的货架与首访、首通返馆授印和归队凭据 | 内容 30 复用 `game-core/session` 类型与纯规则 |
| `run` | 复用 D5RunSnapshot，覆盖历史回忆战的 attempt、重试、撤回及活动远征（路线、队伍、带入补给、清层散金与入袋战利品、委托背包、房间推进、当前 `encounter` 与 RNG 状态、待结算终局候选 `pendingSettlement`） | 保留出征顺序和补给证据、RNG 与合法撤回栈。已绑定叙事的副本禁止撤回已读经历 |
| `codex` | 敌人有效遭遇与击败事实索引（`entryId -> { stage, firstSeen, firstDefeated }`） | 由 `apply()` 在有效战斗/核心解除/撤销时同步维护，不再每次重放全量历史 |
| `authoredLog` | 序章、首晨、四层教学、商店初见、成长事件等固定剧情的已读游标、真实选择与交易回执 | 用于投射「记忆手记」中的固定剧情条目（`tutorial-skip` 标记保持原合同） |
| `narrative` | Koma Stage 叙事运行态：`activeZone: ZoneState \| null`、待汇合散场结算键 `pendingDecision`、64 日主题黑名单、洋馆当日重点与在场状态、当前委托卡与实物条件、当前出征冻结的奇物槽位与经济模板（`appraisalPlan`）、六人关系与待办状态 | `activeZone` 严格遵守「全局单激活铁律」，并随不可变检查点天然实现分支隔离 |

权威状态保留当前 D5 快照、进度证据、撤回依据和已读来源。出征次序用于判定成长，内容 30 通过首通返馆收束一次写入 `chapterCompletion` 和 `chapterClaim`。历史回忆战按原包保留独立尝试号。教学跳过仅给两条参考记忆，核心解除只补全符合条件的 Boss。带委托出征先冻结服务端种子、整备、实物目标和奇物槽位，计划接纳后再核验与扣用。奇物稿跟随物品实例跨趟保存。撤离、失败、反馈、交付、结案逐项核对。内容 29 已撤下码头骰局入口、直达路由和宿主 `dice` 动作，保留历史状态读取。

### 3.2 三条车道分流设计（`dispatch(state, event)`）

| 车道 | 对应 ABYSSA 动作 | `stateOnlyActions` / `floorActions` | 模型调用 |
| --- | --- | --- | --- |
| **`reducer`（纯确定性）** | 建档选起点、序章/首晨/教学/成长/商店初见推进、战斗全动作（`roll-dice` / `toggle-lock` / `use-face` / `use-item` / `end-turn` / `next-round` / `undo` / `advance-room` / `leave-expedition` / `settle-expedition`）、商店买卖与鉴定、无委托直出、装备装卸、整备与出征准备 | 战斗微操作、商店交易、装备与菜单内部操作列入 **`stateOnlyActions`**（只推进检查点，不制造海量无意义叙事楼层）；重要节点（入场、离场、远征结算、固定章回完成）可按需落楼层 | **0 次** |
| **`agent`（GM `ToolLoopAgent`）** | ① **洋馆日度调度**：首次自由行动自动触发，GM 查证未完委托、选题台账与人物状态，提议零行动日常或单目标巡守，主动留白也会锁定当天计划。② **出征前副本规划**：本趟有匹配的已登记委托时，程序先冻结掉落与奇物经济模板（`gm_only`），GM 调用工具挂接副本节点与奇物文案；③ **首轮与自由输入**：入场 reducer 已通过 `enterZone` 创建子区，GM 查证记忆、点亮世界书（`activate_lore_entry`）、注入场记（`add_zone_note`）、按需标记 `gmSuggestClose` 后放行 `run_writer`；④ **散场事后赋权分幕结算**：玩家离场后，GM 依据作品投影的实际轮次和已读证据调用 `settle_scene` 提交 1～N 个 `EpisodeStep` | 入场 reducer 列入 `floorActions`（预分配楼层 ID 绑定为 `zoneId`），首轮单独派发；结算采用 `settlement: { submit, confirm }` 两步汇合 + `sceneFactsVersion: 1`；内部状态工具列入 `internalActions` | 按需调用 GM + Writer |
| **`direct_writer`（弹性串行快车道）** | 场景内确定意图的续轮互动（如固定点选继续、纯日常对白推进且无规则检定或委托变更），复用当前 `activeZone` 的预设、世界书与场记，由 Writer 直接生成下一段演出 | `actionPolicies` 声明 `{ reroll: true }` 支持当前头重抽，保留旧结果需先分叉 | 仅 Writer |

> **关键行为变更（严格遵守 Koma Stage 反退化红线）**
> - **取消「收起生成面板后台继续跑」**：所有需要模型的动作均通过 `connectSurface().prepareCommand()` 在实际发出时绑定检查点，单飞提交。超时后先核对回执，同请求重试，切支清队列，借助 `publicActivity` + `ui.surface.activity` 在界面显示轻量非侵入式进度，彻底移除 `background-tasks.ts`。
> - **取消「场景 GM 强行关门」**：场内 AI 仅通过 `suggestClose(lane, writer, gm)` 下发非侵入式「可结束场景」微光提示，玩家随时握有继续交谈或点击离场的主权。
> - **取消「小模型中文封装」**：Writer 通过原生 `NativePreset`（含 `assistantPrefill` 与 `Prompt-Only` / `Display-Only` 规则）输出带 `<cue .../>` 的正文，由 WriterPreset 的 `decode(raw)` 产生带 mutation 的交付，配合 `publication.scope=scene` 与 `agent.displayReading()` 直接转为 `ReadingBlock[]` 驱动 ABYSSA AVG/NVL 阅读器；格式异常时走 Stage 内置的 `Fast` 修复与 `repairSource` 兜底。

**单场交付合同**。reducer 预分配入场楼层，enter 为第 0 轮。首轮独立派发并设置 entryAction，首轮及续轮成功后 advanceZone。离场按真实动作先递增再 leaveZone，提交 facts.zone 和 facts.closes，零轮撤回入场。不得提前生成结尾。reroll 仅在当前头有效，保留另一线使用 fork。

GM 自动提交进 floorActions 和 internalActions，玩家确认进 stateOnlyActions。声明 activeZone、sceneFactsVersion、agent.pending / decision / joinedActions，按 decisionId 匹配 facts.settlement。先到 pending，后到 sceneJoined，后者仅一次应用授权变更，source 为 scene。提交 facts.recap 和覆盖所有真实轮次的分幕，每幕给 after、最多两项 touch，共用事件好感预算。挂载待处理决定会触发宿主调度，恢复前明确授权，双向顺序、失败、仅记事实和半结算分叉都要测试。

### 3.3 状态虚拟文件系统 `stateVfs(state)` 与视角物理隔离

通过 `@koma/protocol/state-vfs` 的 `visibility: 'public' | 'gm_only' | 'masked'` 投影状态。下表为目标路径。跨幕召回、继承和 Writer 求证还须分别检查在场者权限，见第 3.6 节。

| VFS 路径 | `tier` | `visibility` | 说明 |
| --- | --- | --- | --- |
| `/world/calendar`、`/mansion/facilities` | `persistent` | `public` | 游戏日、相位、被动配给与库存规则 |
| `/mansion/inventory` | `persistent` | `masked` | 程序持有数量与资金，Writer 按在场者的知情范围读取 |
| `/party/roster`、`/party/growth`、`/expedition/active` | `persistent` | `masked` | 区分五人编队与六人剧情名单，按视角给出成长、远征位置与已知战果 |
| `/commissions/active`、`/relations/{actorId}` | `persistent` | `masked` | GM 见完整数值、隐含条件与跨日因果；Writer 仅见当前在场角色视角允许知晓的公开摘要 |
| `/gm/blacklist`、`/gm/daily_budget`、`/gm/appraisal_slots` | `persistent` | `gm_only` | 64 日主题黑名单、当日重点/轻量预算、程序预演冻结的奇物经济模板（`projectState` 在 `perspective: 'writer'` 下物理剔除） |
| `/scene/current_place`、`/scene/present_actors` | `ephemeral` | `public` | 当前洋馆地点（31 处映射 ID）与在场人物，不进入长期路径 diff |

持久节点必须提供 persist，按稳定实体 ID 建路径，read 分级，masked 单独给 writer。按实际在场裁剪库存与战果。projectContext 显式提供结算证据，projectPerformance 过滤未选建议。用 sceneLens / prepareLens 和宿主记忆工具查证，coveredScenePaths 去重。以缺席角色私密标记检查最终发给 Writer 的历史、场记、brief、召回、世界书及公开回放。

### 3.4 世界书 `lorebooks/` 与 `r8` 原生预设

**当前用法**　保留 `abyssa-r8` 绑定 ID 和冻结资产映射。实际洋馆 [Writer 预设](../../src/koma-app/writer-preset.ts)沿用 Lutie 移植层，按单房间、纯简中、多人独立差分与旁白无差分演出。旧稿按兼容格式回读。GM 第二步按 20 份来源生成 `abyssa-core` 主书 66 条和 `abyssa-reference` 辅书 28 条。日程、开场与 GM 续谈按需查阅，Writer 依据在场名单、剧情凭据和点亮条件取原文。[查阅与分书](KOMA_STAGE_ZONE_DELIVERY_ARCHITECTURE.md#36-通用主动增量勘探层与前缀缓存契约)

以下节点数、词条分类和单轮动作对应 2B 历史版本。

**2B 实装范围**　[资产转换](../../scripts/lib/koma-assets.mjs)生成 38 条主书与 14 节点预设，包外 `dist-koma/assembly.json` 记录 20 份来源及 r8 顺序、采样和各模块去向。[单轮邀约](../../src/koma-app/offer.ts)复用旧规则确认目前可达的地点和人物，`run_writer` 仅接收列举的演出重点。[交付校验](../../src/koma-app/writer.ts)生成中文阅读块与三项候选，内部 `deliverOffer` 只提交宿主待选状态。已读、接单与结算各自需要后续业务凭据。可选世界条目先按当前可见材料的原关键词匹配，GM 主动选词接入 2D。实际调用采样由宿主供应商设置决定。

1. **世界书拆分（`lorebooks/abyssa-core/`）**：
   - `constant`（常驻）：`world_setting_bible`、`current_situation`、核心世界规则与玩家身份 `0-kael`。
   - `conditional`（按地点/在场人物 `match` 条件触发）：六名常驻角色卡（`0-abyssa`、`1-marietta`、`2-eustice`、`2-elora`、`2-kororo`、`2-norma`）+ 商店老板 `3-tibby`（在场或出征规划奇物时激活）、生活双库中的 6 条固定世界/人物锚点。
   - `gm`（由 GM 通过 `activate_lore_entry` 按需点亮，带 `when` 触发说明）：`Light & Shadow Dice`、`world_history`、`prequel_chronicle`、`economic_lore`、`institutional_lore`、`human_realms_overview`、`abyssal_court_overview`、生活双库 14 个可变情境种子。
2. **原生 `sequence[]` 预设**：
   - 将 [docs/baselines/airp-style-r8/preset.json](../baselines/airp-style-r8/preset.json) 与 [DEMO_DIALOGUE_VOICE_GUIDE.md](../design/DEMO_DIALOGUE_VOICE_GUIDE.md)、[NON_LLM_PLAYER_AGENCY_CONTRACT.md](../design/NON_LLM_PLAYER_AGENCY_CONTRACT.md) 的有效条款映射为 Koma Stage `NativePreset`（`schemaVersion: 1`，含 `world_lore_before`、`character_and_scene`、`world_lore_after`、`gm_notes`、`chat_history`、`output_protocol` 标尺），供工作台「本场装配台（Stage Deck）」白盒检查与调试。
   - **保护要求**：在 Stage 2 文风复核完成前，`docs/baselines/airp-style-r8/`、`st/setting/` 及两份受保护设计规范原件保持原字节不动，仅读取或生成派生 `lorebooks/` 副本。

3. 用 `projectLore` 投影在场者和可见词条。核对原件摘要、主书、点亮、真实 Writer 请求与逐人差分。GM 规划的共享基底见[日程投影](../../src/koma-app/daily.ts#L409)。三张原型卡保留历史回放。正式巡守自由卡和 Mock 共用 `daily.patrolTargets`，提案与提交都校验委托人、目标及物件。固定和自由事件共享日预算、64 日同题排斥与未完事项优先。
4. 使用 Stage 的 `gm / writer` 与可选 `gm_lite / writer_lite`。轻量位留空回落对应主位。旧 Fast 绑定映射到 `writer_lite`。验证双传输工具、保真修复与受理后换绑。Mock 提供 `modelSamples.gm` 与 `modelSamples.writer`，按 action/sampleId 及 profile/presetId 取样。

### 3.5 前端 Surface 桥接（10 个 React 页面无缝适配）

| ABYSSA 现有前端能力 | Koma Stage 单一宿主下的改造方式 |
| --- | --- |
| `GameProvider` / `GameSession` | 保留原页面和会话接口，由构建绑定 [Stage 运行适配器](../../src/koma-app/runtime.ts)，启动时调用 `connectSurface<AbyssaView>({ appId: 'abyssa', decode })`；所有写操作走 `surface.command()` / `prepareCommand()`，订阅 `surface.subscribe(view, prev, continuous, completed)` 驱动演出队列与 `replace` 切支重置 |
| `GameShell` 路由与缓存 | 保留单文档 hash 路由（`#/title`、`#/mansion`、`#/battle` 等）与 `SceneTransition` 切幕，但去掉 URL 上的 `save`/`epoch` 权威寻址；保留 hostOrigin / hosted / release 等外层查询参数，只改 hash。移除 `game-cache.js` Service Worker（由 Stage 本地静态服务直接托管 `web/`） |
| `Title` 启动与新建 | 响应 `init.entryIntent`：`title` 展示标题页（选姓名＋四起点：序章／首晨／教学／自由行动，提交初始化命令后进游戏）；`resume` 恢复到 `view.route`（序幕、首晨、待出发教学、活动战斗、首访商店、待办剧情优先，其他进入菜单，Stage 2 再加入活跃场景）；调用 `surface.setTitleVisible(bool)` 通知宿主 |
| `Menu` 32 槽 `SaveSlotsPanel` | **保留 ABYSSA 原视觉面板**！在 `KomaApp` 声明 32 槽 `saveSlots` 与 `projectSaveSummary()`，底层读写直接委托 `surface.hostedFolio('list' \| 'save' \| 'load' \| 'note' \| 'delete', ...)`（首写传 null，其他操作传列表 version，过期刷新。读取历史槽支持「原地回退」或「保留原进度并分叉 `fork: true`」）；移除旧 `TitleArchive` JSON 文件导入导出与坏档诊断工具 |
| `设置 → Model` | 移除旧 IndexedDB `connection-vault` 与前端 `/models` 拉取表单；0.5.0 依照 `capabilities.inspector` 控制入口可用性，提供「打开 Koma Stage 模型中心」按钮，点击调用 `surface.openModelSettings(signal)` 唤起宿主全局供应商与角色绑定面板 |
| `设置` 底部「返回菜单」 | 保留「返回标题菜单」，另可提供「返回作品大厅」（调用 `surface.openLauncher()`） |
| `记忆手记` + `MemoryReplay` | 固定剧情（序章/首晨/教学/商店初见）当前从 D5 有效阅读事实投影；同一份已读证据生成玩家回放和 Stage 分幕。projectReplay(state,id) 只读当前状态，固定剧情按版本和游标重建，动态保留已读台词、选择、必要舞台和来源。按出征和阅读序号重建历史，避免依赖 JSON 对象键序。目录与详情分离 |
| `DisplayEnvironment`（`alpha.4`） | 核对按键拦截顺序：确保不阻止 `connectSurface` 注册的 `Ctrl+\` / `⌘+\`（`inspectorKey`）抽屉开关快捷键；桌面 `iframe` 下按 Stage 容器合理处理全屏与横竖屏判断 |

### 3.6 版本 0.6 · 宿主与作品接入

宿主实施顺序见 `../koma-stage/docs/kernel-0.6-plan.md`。以下是 ABYSSA 的验收需求。具体投影、界面设计和 Live 证据见[演区与导演交付方案](KOMA_STAGE_ZONE_DELIVERY_ARCHITECTURE.md)与[问题账本](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md)。

| 宿主切片 | 作品接入条件与回归点 |
| --- | --- |
| K0 联调基线 | 已固定原包、Mock 模型绑定与回退副本。Stage 1 旧槽、2D 场景中途、双向半结算及已汇合回读已通过 |
| K1 可纠正交付 | 宿主已支持显式 `rejected`，作品由 `settle_scene` 在变更前指出单条记忆缺失的依据与越界摘要。`digest` 按宿主 1～25 字符校验，包含仅记程序事实。原生与文本工具均需验证纠正、拒绝和恢复 |
| K2 演区归属与认知 | 宿主已验证阅读后执行归属、实际 head 重抽约束与受限继承。作品已接 `agent.audience`、证据 `knownBy`、已读前缀和简报投影，以实发历史验收去重 |
| K3 导演交付 | 宿主已验证 `facts.delivery` 的 `current / zone` 两种作用域。作品日程与单场结案已投影标题与条目，复用原复盘和真实汇合差分 |
| K4 延迟归档 | 2D 沿用单场即时结算，核对 `/events/<eventId>` 索引、真实楼层与已读凭据。后续跨区业务再接 `settlementMode: 'defer'` 和 `facts.bundle`，按 `zoneId + closeId` 与里程碑冻结来源 |
| K5 局部执行与模型 | 2D 核对主 GM、Writer、格式修复、旧 Fast 映射与实发用量。后续独立任务再接 `executionScope: 'isolated'`、`projectIsolated` 和 `mainResult`，按需验证 `gm_lite` |

宿主与原版回退环境已分别通过 8 份旧库副本。作品 SDK、锁文件与最低 Stage 版本已同步到 0.6.0。旧版验收使用 `saveLine=abyssa-d5-28` 核验旧检查点、手记、半结算、重连与分叉。内容 29、30、31 各使用独立存档线，同版交接方法见 [2G](KOMA_STAGE_REMAINING_HANDOFF.md#2g--内容-29-与日度编排)。作品负责角色、经济、事件准入、确定性结算及文风。宿主负责通用协议、供应商、记忆查询、账本与恢复。

---

## 4. 构建与清理边界

- Node 26、npm 11、锁定协议 0.6.0。使用 Vite 的 web 和 SSR 两个构建，服务端脱离 node_modules 加载，Surface 仅公开 web。打包检查页面、字体许可、地图图层、表情清单及内容摘要。同一 saveLine 的更新须能恢复已发布的 Stage 检查点和手记。
- 默认包使用内容 30，基于内容 29 的目录派生。独立首章包 31 继承内容 30 的资产与日程。按引用保留底层原件。开发工具和旧基线只用于对照。Stage 1 切断生产入口，Stage 3 再按引用删除 IndexedDB、BYOK、Pages 与旧模型驱动，并同步迁移 CI、脚本和测试。保留规则和现行作者输入。
- 正式 Surface 禁止使用 localStorage、sessionStorage、IndexedDB、Cache Storage、SW、直连模型和浏览器密钥。待恢复事实入宿主，其余仅驻内存。测试覆盖标题、只读页、菜单、装备、整备、奖励提示、阅读、动效及切幕。宿主自身布局偏好和 HTTP 缓存另属 Stage 范围。

## 5. 分期实施与验收

**当前顺序**　[2H](KOMA_STAGE_REMAINING_HANDOFF.md#2h--验收与容量) 已完成基底自动验收，供应商实连、文风与设备体验留给人工评读。默认包 `abyssa-d5-30` 沿用教学后直开巡守。独立构建的 [第一章机制包](KOMA_STAGE_REMAINING_HANDOFF.md#第一章机制包--内容-31) 用 `abyssa-d5-31` 验证溶洞整备、庄园首通、收束与巡守。正式内容依据[主线大纲](../design/MAINLINE_STORY_AND_SUPPLEMENTAL_LORE.md)，按[打磨计划](CHAPTER_ONE_POLISH_PLAN.md)逐段接入。

### Stage 0 · 基线封口

**通过。** 完整基线中 Vitest 3,313 项通过，7 项依赖外部样本而跳过。构建合同 137 项、无头远征 5 次、地图专项 5 项全部通过。本机缺少表情源 GIF，已单独核验随包的 15 项 APNG 及对应静帧。

- 对齐 Node 26、npm ci，锁定 Catalog、设定和 r8 输入。按评审表核对入口、资产和职责。修正入口检查、槽位分页、matchMedia 替身、图鉴提示、地图动效与耗时用例。
- 退出条件为 npm run check:baseline、文档链接与文档测试、r8 完整性及请求一致性、地图专项通过。单列未通过的用例与实际环境。

实际运行顺序及每项结果见[验收记录](../audits/2026-12-27-koma-stage-acceptance.md)。历史断言保留对原版本的显式开档与恢复，另查当时默认创建为 28。地图在受控时间轴采样中间值，冷启动实际帧率单独测量。

### Stage 1 · 确定性玩法与宿主验证

**本阶段范围通过。** 在 Koma Stage 0.5.0 上验证了真实 SQLite、32 个不同进度槽位、独立首通链与禁用浏览器业务存储的 Surface。正式四起点的准入限制、测试计划来源及恢复耗时见[验收记录](../audits/2026-12-27-koma-stage-acceptance.md)。

1. 独立打包并通过真实 Stage 加载。单一连接，标题和恢复、四起点、姓名、教学完成与跳过、固定剧情、洋馆设施、交易、装备、战斗、成长、回忆战、码头骰局、图鉴和手记走服务端规则与只读投影。
2. 32 槽覆盖保存、覆盖、注记、删除、原位和分叉读档。用 32 个不同进度测量保存、冷读目录、重复读目录与指定槽恢复，分别检查宿主 12 秒超时。验证刷新、重启、失效命令与分支切换。验证模型中心入口、抽屉热键、禁用存储和全新上下文恢复。
3. 内容 28 普通出征始终要求合法计划。Stage 1 用已校验夹具验证两条路线、撤离、失败、结算与收录。Stage 2 已从正式起点接入日程和出征 GM，使用宿主 Mock 与 Chromium 复跑。测试夹具不得出现在生产包。
4. 统一新档与历史首通分开验收。两者均核对内容 28 的目录摘要。历史起点限于测试构造，用真实指令推进，检查回忆战、归队、赠物与成长，拒绝用同一次返程连续领取两个等级。回忆战尝试次数、战斗撤回和分支恢复须能复核。
5. 退出须分别列出服务端对照、真实 Surface 闭环和未验收项。检查长档增长、重复提交、切支恢复和资源可达性。运行命令见[工程配置](../../config/README.md)。

### Stage 2 · AIRP 叙事层迁入 Koma Stage 原生微内核

- **动作**：
  1. 将 `st/setting/` 转换为 `lorebooks/abyssa-core/`（校验 `readLoreBooks()` 通过）；将 `r8` 预设与声音及玩家边界合同映射到 `NativePreset.sequence`，由 `WriterPreset.decode` 交付正文和变更，`agent.displayReading` 生成阅读块；
  2. 实现 `agent.stateVfs`（含 `gm_only` 黑名单／预算／奇物经济模板与 `masked` 角色关系），编写洋馆日度、出征规划、场景互动、散场分幕的 `SKILL.md` 与强类型 `GameTool` 工具箱；
  3. 接入单激活子区（`enterZone` / `advanceZone` / `leaveZone` / `addNote` / `activateLore` / `suggestClose`）与 `settlement: { submit, confirm }` 事后分幕结算（`partitionEpisodes`），把 `episodes` 投影到 ABYSSA 记忆手记与 `projectReplay`；
  4. 提供完整的离线 `modelSamples` 与直写 `demoRaw` 样本供无 Key 端到端测试。
- **退出标准**：
  - Stage Mock 模式下跑通「洋馆日度安排 → 进场多轮对话 → 玩家主动离场 → 事后分幕结算落账并进入记忆手记 → 出征规划含奇物预设 → 战斗取得回店鉴定」全闭环；
  - 工作台白盒抽屉可完整查验本场装配台（预设序列、激活世界书、GM 场记）、`rawText` 原文、分幕曲目单与从任意检查点分叉；
  - 人工 Live 试玩确认文风不低于 `r8` 基线、无后台偷跑、无强行寸止。

### Stage 3 · 单一宿主收口与退役清理

- **动作**：删除退役的浏览器 IndexedDB、BYOK 密钥库、旧 `airp-*` 流水线、Cloudflare Pages 发布脚本与不再使用的历史内容兼容包；更新 [README.md](../../README.md)、[docs/README.md](../README.md)、[DESIGN_DECISIONS_AND_CURRENT_STATUS.md](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md) 与 `docs/architecture/` 下受影响架构文档；将本文的最终落地规则升入 `docs/architecture/`。
- **退出标准**：`koma-stage` 发布边界检查通过（无原生二进制/Addon、SHA-256 校验通过、作品包体积可控）；全量单测、打包验证、Mock 浏览器验收与 `node scripts/check-doc-links.mjs` 全部通过。

---

## 6. 资产保留与 Stage 2 待确认项

1. **图鉴视觉验收时机**：`src/assets/codex/ai-observations/sources.json` 中 10/14 项 AI 线稿与 10-03 留白微调仍在等待用户视觉验收；Stage 1 沿用现有资产，视觉签收后可单独替换 WebP。
2. **场内串行模式**　2D 洋馆已采用弹性串行，开场、自由输入与检定走 `agent`，明确点选续轮走 `direct_writer`。2E 出征由主 GM 安排，战斗见闻用 `isolated + lite` 的 `direct_writer`，玩家回应一次回流。2F 反馈、结果与后续使用馆内同一套派发。玩家交付由宿主动作 `deliverCommission` 提交，归档后用 `link / inherit` 续接下一场。
3. **非正式入口保留策略**：`src/tools/`（5 个本地美术/立绘/洋馆制作工具）与 `src/apps/catalog`（`@abyssa/ui` 组件目录）不打入 `.koma-app`，继续保留作为开发期本地 Vite 工具。
