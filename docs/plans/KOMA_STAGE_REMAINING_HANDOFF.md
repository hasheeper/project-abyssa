# Koma Stage 剩余实施交接 · Stage 2 / 3

2026-12-31 更新。**默认试玩为内容 30，第一章机制包为内容 31，两线均使用规则 4。** [双包复核](#第一章后续) · [2H 自动验收](#2h--验收与容量) · [第一章机制包](#第一章机制包--内容-31)。 [2G-B](#第二批--日度编排与恢复) 已接入自动日度编排、动态站位与 CUT-10 回忆战退役。内容 29 为 2G-A 的历史对照。2E、2F 和 GM 两步的原记录对应内容 28。[2G 执行清单](#2g--内容-29-与日度编排) · [当前状态](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md) · [实档复核](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#十内容-30-自然试玩与原稿回放)

[最高宪法](../ABYSSA_CONSTITUTION.md) · [迁移总纲](KOMA_STAGE_MIGRATION_PLAN.md) · [当前状态](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md) · [原评审](../audits/2026-12-27-koma-stage-migration-review.md) · [Stage 0 / 1 验收](../audits/2026-12-27-koma-stage-acceptance.md)

## 接手方法

1. **核对宿主版本**　从作品目录进入 `../koma-stage`，先读 `docs/kernel-0.6-plan.md`。确认工作树及 0.6.0 内核提交 `c5aea47`、协议 0.6.0、Node 26、pnpm 11.25.0 和相邻已构建的 Lutie 包。K0～K5 的实现、实际测试和未验项登记在宿主主文档。
2. **保留作品对照。** `project-abyssa` 已提交 Stage 0～2B `6d11def`、2C `31c78a6`、2D `255affa`、2E～2H 与 ISSUE-24 `e4b5ad8`、远征修复与角色规划 `2a776cf`。核对 `git status --short --untracked-files=all`、`src/koma-app/`、打包与验收脚本、`vendor/koma-protocol-0.6.0.tgz` 和锁文件。在作品根运行 `node ../abyssa-stage1-compat-20261227/compat.mjs` 复核 Stage 1 样本。在宿主根运行 `node ../koma-stage-k0-compat-20261228/verify.mjs`，用 K0 原包与一致性副本复核两部作品的场景中途、两种半结算、已汇合归档和旧槽分叉。
3. **版本配对**　按[工程配置](../../config/README.md)准备宿主和 Chromium。两包同为 `appId=abyssa`，按 `saveLine` 与服务端摘要识别。第一章用 [31 独立目录](#第一章机制包--内容-31)。默认试玩用 `abyssa-d5-30`，先在同一版本生成 04 返程槽，再派生 05～07。旧 2E、2F 和 Stage 1 库只配对应旧包做对照。内容 29 原包副本在 `../abyssa-29-return/abyssa.koma-app`，只配历史存档线。
4. 每轮在本页末尾填交接记录，注明实际动作名、改动文件、重现命令、通过及失败项、证据路径、下一步。任务编号用于交接，运行时代码按现有领域命名。只在暴露具体回归时增加用例。每次迭代先跑相关小范围验证，完整基线留给阶段验收。

**当前边界**　内容 30 沿用四起点与 `openingFlowVersion: 1`。完成或跳过教学直开巡守，首通、返馆收束授予玛丽埃塔战斗资格、Lv.3 用同版本历史入口独立验。无本趟目标时直出，已登记且匹配本路线的目标走 GM 规划和票据。Stage 保存全部业务事实并管理模型、供应商和恢复。Surface 只保留临时交互状态。[准入](../../src/game-core/session/game-start.ts) · [出征判定](../../src/game-application/airp-game/validation.ts)

## 闭环与基础能力清单

**2E～2F 原验收范围**　复用内容 28 的六人、两条普通路线和现有事件。无委托溶洞独立核对经济。庄园巡守从第 1 日接单出征，验至第 2 日反馈和第 3 日承接。两步共用返程检查点。

| 执行顺序 | 本步交付 | 玩家验收终点 |
| --- | --- | --- |
| [第一步 · 2E 正式出征与战果入账](#2e--正式出征战斗节点拾取) | 统一结算与准入依据，接通地图规划、实战节点、拾取、返程和鉴定 | 溶洞奇物可鉴定出售。庄园巡守带回空药箱，重启后仍持有且待交付 |
| [第二步 · 2F 回馆交付与次日承接](#2f--回馆交付结果次日) | 续接返程反馈、玩家决定、结案、固定事件与分角色记忆，补齐宿主已读证据 | 同档分叉，一支交付、一支暂缓。重启后各自可续，手记、次日排戏与当事人的记忆符合本支决定 |

**两步的交接点**　保存巡守撤离结算后、首次回馆反馈前的检查点，附包摘要、分支与检查点 ID、`runId`、`eventId`、返程事实和委托物凭据。2F 从这里恢复，再从标题完整复跑。剧情条件调整时复用同一套战果、阅读和决定凭据。

### 已验基线 · 日常结案与旧档续玩

- [x] **两日排戏**　在次日检查点 `949e482a` 复现 [ISSUE-18](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#七闭环复核)，同一副本修复后可同时发布新重点与新轻量。[场景回归](../../scripts/lib/check-koma-scene.mjs)另从新档开始，两件零行动小品分别通过 GM 汇合和仅记程序事实收束。重启后验证次日双名额、同题冷却及接受前分叉。
- [x] **结案依据**　[进度校验](../../src/game-application/airp-director/stage-progress.ts)核对事件、场景、本次首轮已读、玩家决定与有效归档。[D5](../../src/game-application/airp-director/reducer.ts)用 `airp-director-stage-progress` 消费一次归档依据，写入 `resolved / endedPhase` 或推进实际步骤。已发布数仍计入当天预算。单路径巡守保留已登记状态。
- [x] **旧档恢复**　[宿主适配](../../src/koma-app/server-entry.ts)重放旧检查点，在读取时推导应补进度，下次 D5 写入时持久化。半结算先保留原决定与提案对应的版本，确认、提交或程序收尾后再一并推进。源档只读。模拟两种汇合顺序并检查重挂、重复请求与分叉。
- [x] **入口与回放**　[阅读层](../../src/koma-app/MansionOfferOverlay.tsx)分开续谈和业务选择，显示自定义选项。收起时在时间和出征入口提示回场。[日志](../../src/koma-app/DirectorJournal.tsx)、地点、VFS 与日程按同一事件推进。手记按实际阶段回放。已读并结案的父事件可排一次轻量后续，发布后消耗资格。

### 已验基线 · 事件续玩与巡守登记

- [x] **目标准入**　[日程](../../src/koma-app/daily.ts)由内容 28 的目标、路线、房间、物件、角色、占用和冷却生成 `daily.patrolTargets`。工具和提交复用校验。三张原型稿供旧档回放，Mock 用自由卡绑定原有空药箱。隐藏卡、未知目标、错配物件或委托人均驳回。
- [x] **玩家确认**　同人同地的单次 `do` 可当场选做法。换人按现场 `talk` 选项推进，`wait` 依据实际时段到期，日志显示下一次会面。单路径巡守通过 [registeredPatrol](../../src/game-application/airp-director/commissions.ts)接到出征整备。已覆盖婉拒、暂缓、过期和结算失败重试。
- [x] **按地点开场**　[场景投影](../../src/koma-app/offer.ts)支持 `offer / action / feedback / result / followup`。每场沿用原有入场、演出、阅读和离场动作及 `immediate` 归档，按实际角色、地点和时段重查。结果与后续用 `airp-director-stage-finish` 确认。

### Koma Stage 能力与接入顺序

**2E** 在局部遭遇验证轻量任务。**2F** 用同一事件的两场戏验证换场与记忆，宿主已修复 [ISSUE-20](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#issue-20-gm-精读的来源边界)。**GM 第一步** 已在宿主验证主动查阅和召回去重。**GM 第二步** 已在作品按任务接入，完成实档 Mock 同场估算。延期结案、工作台扩展及长档容量按实际需求另排。

宿主路径相对 `../koma-stage/packages/`。K0～K5 基线见 `../koma-stage/docs/kernel-0.6-plan.md`。以下列出可复用范围与缺口。详细设计见[演区与导演交付方案](KOMA_STAGE_ZONE_DELIVERY_ARCHITECTURE.md)。

| 能力 | 0.6 开发树现状 | 最小交付与验收 |
| --- | --- | --- |
| 演区、交付与来源 | 已有 `link / inherit`、`current / zone / bundle`、`facts.thread`。作品消费 `perspective.facts` 和宿主授权的 `perspective.deck` | 已验传话换场、同席再见和分支隔离。本人重逢带回一份已读引文，换人重算共知与个人摘要 |
| 延期结案 | `server/src/scene-facts.ts` 在入场固定元数据，`bundle.ts` 冻结来源。作品当前 `settlement` 会阻塞玩法，D5 按单区从第 1 轮校验 | 预先确定的连续事件用 `defer + bundleKey`，离场释放活动位并保留可核对的 `readBlocks`。独立楼层冻结本支 `zoneId + closeId` 和里程碑。两区同名幕分别回锚，一份交付，重试只消费一次。临时起意换场可先结本场，再用 `link` 续接 |
| 模型和短任务 | 已有主位、轻量位、独立执行与计量。作品日常仍走主线，修复可用 Writer Lite | 战斗见闻已验 `isolated + lite` 和 `mainResult` 一次回流。需精读旧事的任务保留主 GM |
| 回查已读证据 | [ISSUE-20](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#issue-20-gm-精读的来源边界) 已修复 | `read_episode / read_record`、历史回填、增量和压缩使用作品阅读游标，原始演出在工作台可查 |
| 主动勘探 | 宿主 `server/src/gm-lookup.ts` 已支持 `inspect_state` 目录、历史分页、`query_memories` 和 `read_lore`，`memory.gmPaths` 仅供 GM 查证。分幕与编号可按 `part` 精读 | [作品调度](../../src/koma-app/server-entry.ts)已在日程、开场、自由回应和要求核查的选项开放查阅。审计名为“检索往事”“查阅世界书” |
| 世界书与上下文 | 20 份来源派生为主书 66 条、辅书 28 条。沿用 `contextDelta / directoryDelta` 和压缩 | 已验单人、多人和续谈原请求、禁用辅书、知情人、剧情进度与压缩后回查。[同档对照](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#gm-第二步同档回放) |
| 工作台 | 已有独立交付卡、跨幕定位、前后段跳转与调用审计。区间交付、整链筛选和副轨自动折叠仍属设计 | 先验一次有效交付、正确回放和可恢复失败。区间总结、动效、完整组件替换随真实需求后排 |

- **按需延期结案**　普通“暂缓”记录为玩家决定。启用跨区合并时，冻结前允许继续行动，冻结后只推进本次汇合。当前跨区程序收尾需在首个半提交之前选择，半提交后验证另一侧恢复，单场替代规则另测。
- **GM 第一步实档（2F 原包）**　只读打开 [2F 库](#2f--回馆交付结果次日)。以 `knownBy: ["elora"]`、`path: "/relations/elora"`、`query: "药箱"`、`limit: 2` 直接调用宿主工具。06 槽两页 4 幕，07 槽仅邀约与反馈，跨支游标失效。艾洛拉与诺玛共知 0 幕。06 槽按事件链命中 3 幕，2E 旧邀约缺少 `link.threadId`，以路径和关键词找回。关系历史 3、4、6 条共 13 条无重复。GM 私有目录 3 项，主书 `economy` 的 3,000 与 909 码点两段拼回原文。
- **GM 用量基线**　2F 原包 4 次 `openScene` 用同一档内的模型回执做 Mock 回放，`recentEpisodes` 与 `evidence` 按幕 ID 重复数从 2、1、2、1 降至全 0，均完成委派。06 槽 `Compactor.inspect` 估算原生工具声明 5,656 → 6,121 tokens，系统指令 4,493 → 4,507，基座 25,480。固定目录会产生声明开销。
- **GM 第二步已验**　[场景专项](../../scripts/lib/check-koma-scene.mjs)走日程三次查阅、首稿驳回和一次改交，共 5 步。开场用三次查阅、场记、点亮、调焦和委派走满 7 步。GM 续谈同预算，普通点选直交 Writer，结算限编号回查与提交。查阅回执留在 GM 线程，Writer 只消费当前授权的材料。
- **作品投影**　[分书](../../scripts/lib/koma-assets.mjs)保留 20 份原件摘要和条目来源。[原文核对](../../scripts/lib/check-koma-writer.mjs)逐行查回 18 份入书资料的 1,569 行非空文本，另两份规范映射到对白口径和输出协议。人物结算按现场卡、关系、来历、能力与例句五部分合算摘要。Step 1 起五人的私人往事仅供 GM 查阅，旧点亮和继承逐次按场景复核。实档 `b06d3e11` 的开场前检查点允许点亮玛丽埃塔的个人关系，拒绝其旧庄园往事和艾洛拉私事。内容 28 的直接巡守资格不提供此凭据。王庭密档和艾比希斯来历仅供 GM 查阅。[投影](../../src/koma-app/lore.ts) · [结算](../../src/koma-app/settlement.ts)
- **换场与压缩**　同一事件同席重逢重查已启用词条和实际场记，旧简报与候选在原场到期。传话从艾洛拉房间换到小广场，尤斯缇丝看不到前场场记和情境词条。前场原文与本场历史合计超出 800 tokens 时，宿主回退到获准摘要。2F 原库 06、07 槽分别查回 4 幕、2 幕，跨支游标失效，4 次开场回放去重后交集为零。另在 `06253a8e` 以 `native` 和 `text_compat` 各跑一次查幕、精读、查王庭密档与委派，均为 GM 4 次、Writer 1 次。密档原文仅见于 GM。旧锚点在新周目或压缩时刷新。
- **长档**　[2H](#2h--验收与容量) 已覆盖多趟长正文、跨支恢复、SQLite 与 WAL。后续按实际天数和检查点量级复测。

### 第一章机制包 · 内容 31

默认 `npm run build:koma` 继续构建内容 30。首章通过 `--chapter` 单独生成 `dist-koma/chapter/abyssa.koma-app`，`saveLine=abyssa-d5-31`，独立数据目录。两者共享规则 4、Stage 0.6.0、已有素材、四个起点和同一组作品动作。测试和运行入口见[工程配置](../../config/README.md)。[构建器](../../scripts/build-koma.mjs) · [内容目录](../../src/content/gameplay/demo-v31/content.ts)

**版本门槛**　内容 31 新开局同时写入 `bondVersion: 1` 与 `chapterVersion: 1`。只有前者时沿用 Step 2 的诺玛突破、两胜收礼开图和原家宴结算。更早的 31 档按返程资格成长。下表描述新版。[第一章验收](CHAPTER_ONE_POLISH_PLAN.md#step-3--第一章内容接入) · [大纲](../design/MAINLINE_STORY_AND_SUPPLEMENTAL_LORE.md)

| 真实凭据 | 作品动作与可见变化 |
| --- | --- |
| 完成或跳过教学 | 开放潮声溶洞和洋馆日常。教学、撤离与团灭均不计溶洞通关。默认包内容 30 仍直接开放巡守。 |
| 首次三层溶洞通关 | 结算后读《栈道上的铜丝》，可跳过或读档续读。日志优先列准备礼，新档参战同伴各得 1 点，旧档保留 Lv.2 片段。准备礼可暂缓，恢复时仍绑定原返程。领取只发一次，重复提交被拒。 |
| 第二次通关与收礼 | 第二胜接救援，结束后诺玛另得 2 点。救援与收礼齐备接交底。两段均可跳过，结束后开放庄园五层初战。收礼与第二胜顺序可换。撤离或团灭后可再战。 |
| 庄园初战通关 | 先落接管战果与接管奖励。收束待演时回到原远征《家宴落幕》，暂停出征、时钟和日程编排。 |
| 家宴、表态和授印 | 读完家宴后返馆三选一，表态后写入 `chapterClaim`。跳过家宴或表态也授印归队。授印段结束后可巡守。旧药箱在下次合法排期由 GM 择机发出，交付与结果归档后一次发 300 G（暂定）。 |
| 同伴满 7 点 | 诺玛、尤斯缇丝、艾洛拉、柯萝萝与玛丽埃塔共用一个当日重点位。已排重点优先，读完、实际回应并归档后升 Lv.2。 |
| 沙发独处 | 首胜后开放。客厅、修补、首笔采购共三次可选来源。授印后另有章末发问，玩家作答后接蕾诺尔序引。印记按来源去重，第二枚起为 Tier 1。 |

地图、日志与角色页按 `settlements / giftGrantId / manor.takeover / chapterClaim / chapterStory` 查询进度。固定戏按终局、段名、游标恢复。沙发使用 Stage 演区与独立的程序问答路径。VFS 的 `/party/growth` 供查询当前进度，`/relations/abyssa` 在艾比希斯独处时提供印记。构建 31 时若相邻 `../layer-rig` 的示例和播放器就绪，将半尺寸 Live 资源导出到 `web/live`。缺资源、减动效或渲染失败时显示静帧。[准入](../../src/game-core/session/ordinary-expeditions.ts) · [固定戏](../../src/game-core/session/chapter-one.ts) · [演区与凭据](../../src/game-application/airp-director/chapter.ts) · [VFS](../../src/koma-app/vfs.ts)

```sh
npm run build:koma -- --chapter
npm run check:koma -- --chapter --quick
npm run check:koma -- --chapter --tutorial
npm run check:koma -- --chapter
npm run check:koma:surface -- --chapter --reef
```

**验证范围**　`--quick` 走序幕、首晨与自由行动，`--tutorial` 走 114 步教学与首次进店。首章专项用打包后的 reducer 执行战斗操作，把完整战斗终局挂回临时 SQLite 后经正式命令结算。分别验溶洞和庄园的撤离、团灭与通关，再验返馆重启、读完与跳过分支、零突破巡守、诺玛 Lv.2、药箱交接和沙发 3＋1 分支。Chromium 从标题出征，通关后进日志打开准备礼并暂缓，重载后鉴定出售。[账本脚本](../../scripts/check-koma.mjs) · [实机操作脚本](../../scripts/lib/check-koma-battle-ui.mjs)

**首通现场复跑**　第一条命令使用新的空目录，保留首通已结算、家宴第一句待演的库。第二条从该库副本恢复，家宴中途刷新，完成五段，选择守家，检查授印、沙发自由输入与蕾诺尔序引。末尾核对一次归队及印记原文。[返馆恢复脚本](../../scripts/check-koma-surface.mjs)

```sh
ABYSSA_STAGE_HANDOFF=../abyssa-31-return npm run check:koma -- --chapter
ABYSSA_STAGE_SOURCE=../abyssa-31-return npm run check:koma:surface -- --chapter --return
```

**配对复核**　用内容 30 的同版委托库、内容 31 的首通待演库各取一份真实检查点，交叉送入两个作品包的状态解析器。各自同线通过，跨线均拒绝。两包使用相同的作品 ID 和发行号，核对时看 `manifest.json` 的 `saveLine` 与服务端摘要。

### 第一章后续

2026-12-31 · 1A～1E 与事件 Step 1～2 工作树基于作品 `2a776cf` 与宿主 `c5aea47`。按[工程配置](../../config/README.md)重建宿主服务端、内容 30 和 31，摘要见[状态页](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md)。

| 检查 | 结果 |
| --- | --- |
| 作品 | 四组类型检查、模块边界及远征／记忆手记 15 文件 79 项通过。双包校验 20 份打包来源，主书 66、辅书 28 条。 |
| 账本与模型替身 | 内容 30 的 `--writer`、`--daily`、`--scene`、`--expedition --direct`、`--expedition`、`--story` 与内容 31 的 `--chapter` 均通过。1A／1B 基线覆盖两场返程和旧成长规则。 |
| 宿主与实档 | 宿主类型检查、服务端构建及 32 文件 221 项通过。部分继承可补同幕缺句。原稿 5/6 通过，歧义稿可恢复。[ISSUE-25、26](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#十内容-30-自然试玩与原稿回放) |
| 历史 r8 | `node scripts/check-airp-style-baseline.mjs` 20 份载荷完整。`node scripts/check-airp-low-r8.mjs` 按 ID 使用冻结缺席简稿，消息逐字一致，34 项编译跟踪及采样通过。现行两包继续读取新版诺玛卡。[离线对照](../../scripts/check-airp-low-r8.mjs) · [冻结简稿](../baselines/airp-style-r8/context/absent-briefs.json) |
| 1B 巡守 | 账本验首房、目标战后和出口。Chromium `--patrol` 禁用浏览器业务存储，起势与战后均半读刷新后继续，第三层撤离成功。出征区间 3 次 Mock 调用，规划 1 次、见闻 2 次，回合内 0 次。[同房对照](CHAPTER_ONE_POLISH_PLAN.md#1b-药箱巡守战后样本) |
| 1B 返馆复核 | 苦战撤离后，艾洛拉可引用入场时听过的对白。她倒地时的目标房和出口内容均被隔离。旧流程按每场见闻各一笔、返馆反馈和交付各一笔计数。确认交付、暂缓、第三日后续和程序结算分支均通过。[返馆专项](../../scripts/lib/check-koma-story.mjs) |

**1C～1E 复跑通过**　四组类型检查、模块边界及 17 文件 89 项测试通过，其中两项并发超时后以原时限单独复跑通过。账本和 Chromium 使用临时 SQLite 和宿主 Mock。旧反馈用合并交接前生成的 04 槽复跑。多人声线、接话节奏与实际供应商等待留待[分段评读](CHAPTER_ONE_POLISH_PLAN.md#1c1e-分支与评读入口)。

| 入口 | 核对项 |
| --- | --- |
| `check:koma -- --expedition --patrol` | 预设点选不调用模型，选后重载、收尾半读、主动结束、自填失败重试或结束。收尾逐句入账，`finishEncounter` 只回流一次。 |
| `check:koma -- --story` | 新返程事实带 `handoverVersion: 1`，单路径实物巡守直接待交付，未带回可重出。确认后以 `home:return` 和 `home:delivery` 在结果场一并结案。旧档仍核对反馈归档。 |
| `check:koma:surface -- --story` | 起势与战后各点选一次，规划加两幕共 3 次调用。追加 `--custom` 把第二次点选换为自填，共 4 次。浏览器验证暂缓、交付、手记与次日跟进。 |
| `check:koma -- --chapter` | 31 首胜时诺玛在场或缺席、已售旧币、跳过见闻、第一趟收礼或暂缓后第二胜补领。按实际角色的原生空面对比短刃与药囊，续验庄园和巡守。 |
| `check:koma -- --chapter --tutorial` | 从教学 114 步到商店首访与交易，验证 32 个存档槽。 |
| `check:koma:surface -- --chapter --reef` | 主线直出，三层首胜、铜丝戏半读刷新、头像暂缓、归档回顾、日志续领和地图直达、鉴定与出售，共 0 次模型调用。 |

**事件 Step 3 复跑**　首通后从同一宿主检查点分叉。支线通过合法 GM 提案接下药箱，真实远征至撤离，交付核销后重挂，再读结果、归档并重试。独处覆盖选项、自由输入、隔日 Writer 回引、同源去重、群像与旧分支隔离。另用无模型账本提交一次完整回答，按 Step 2 旧档核对诺玛 4 点和巡守。全程使用临时 SQLite。[支线专项](../../scripts/lib/check-koma-bond.mjs) · [独处专项](../../scripts/lib/check-koma-sofa.mjs)

**事件 Step 2 复跑**　内容 31 的 `--chapter` 末尾运行[诺玛同档对照](../../scripts/lib/check-koma-bond.mjs)。临时宿主库分别验证普通返程、首通、四档计分、满分让位、跨日挂单、已读回应、半结算恢复、下一趟骰面和重复提交。另用旧包生成的 31 检查点冷读负分、半结算、成长暂缓和已领成长。Chromium 在洋馆分别从头像与日志进入独处，选项和自由输入均可完成。第二轮刷新后续读，归档核对骰面说明。[版本与计分口径](CHAPTER_ONE_POLISH_PLAN.md#step-2--诺玛突破样本)

**事件 Step 1 复跑**　沿用上表入口和[首通返馆副本](#第一章机制包--内容-31)。31 的 `--chapter` 在白昼同时安排玛丽埃塔和艾洛拉。另从首胜铜丝戏已读、准备礼待领的检查点起，在 Chromium 点金标、暂缓，经日志续读后再次暂缓，两个日常入口都可见，点击玛丽埃塔进入原约定。家宴半读刷新后可完成授印。30 的 `--daily` 验跨日名额，`--scene` 和 `--writer` 验往事授权与已读范围，浏览器 `--story` 验交付至次日跟进，`--recovery` 验补排和换支。旧档样本及新规则启用时点见[兼容边界](CHAPTER_ONE_POLISH_PLAN.md#第一批补充--事件与主线骨架)。

普通 `isolated` Writer 在 Stage 0.6 的 `Ledger.start` 中与玩家操作共用同分支队列，后台提交绑定场景结算。当前头像用真实终局、队伍和倒地状态直接取句。若后续宿主支持独立后台任务，再按归来事实、分支和相位验收生成回包。

## 作品接点与回馆交接

下表为内容 28 的接入记录。当前包的触发方式、测试入口和存档配对见 [2G](#2g--内容-29-与日度编排)。

| 当前证据 | 接下来要处理的内容 |
| --- | --- |
| [服务端](../../src/koma-app/server-entry.ts)提供 `start / play / dice / planDay / enterScene / openScene / respondScene / readScene / leaveScene / confirmSceneSettlement / localSceneSettlement`，内部 `commitDayPlan / deliverSceneTurn / focusScene / noteScene / lightLore / submitSceneSettlement` 接收模型与 Writer 交付；声明 `sceneFactsVersion: 1`、`activeZone`、`settlement: { submit, confirm, localSubmit }`、`entryAction` 与 `reroll`；[VFS](../../src/koma-app/vfs.ts)从唯一状态与 `stageSettlement` 派生 `gm_only / masked / ephemeral` 节点；`play` 拒绝所有 `airp-*` | [出征](../../src/koma-app/expedition.ts)与[战斗见闻](../../src/koma-app/encounter.ts)共用现有宿主。2F 通过 `deliverCommission` 核对已归档的返程与对应委托物，沿用 `saveLine=abyssa-d5-28` |
| [旧正式事务](../../src/game-application/airp-game/host.ts)已调用[同步提交函数](../../src/game-application/airp-game/commit.ts)生成 `airp-game` 证明。[导演 reducer](../../src/game-application/airp-director/reducer.ts)已新增原生 `airp-director-stage-{day,read,settle}`（复用 `gameSettlementPolicy / gameGrants / prepareAirpSettlement`）并同步修复 `residentActorOrder` 跨宿主键序确定性 | 2E 复用 `reduceAirpGameCommit` 覆盖 `prepare / gm / node`，节点选择通过 `prepareAirpSettlement` 记入 `stageSettlement`。2F 衔接 `pendingHomeBoundary` 回馆反馈与显式交付 |
| [洋馆](../../src/apps/mansion/MansionPage.tsx)、[日志](../../src/game-client/CampaignReport.tsx)与[地图](../../src/apps/map/MapPage.tsx)通过[构建器](../../scripts/build-koma.mjs)端口绑定接入[洋馆端口](../../src/koma-app/MansionPort.tsx)、[场景阅读与散场整理层](../../src/koma-app/MansionOfferOverlay.tsx)、[日程日志](../../src/koma-app/DirectorJournal.tsx)与[委托投影](../../src/koma-app/commissions.ts)；[远征端口](../../src/koma-app/ExpeditionPort.tsx)提供地图确认与战斗见闻 | 2F 核对反馈入口、已读条件和交付按钮 |
| [宿主脚本](../../scripts/check-koma.mjs)已覆盖默认账本、`--routes`、`--commission`、`--writer`、`--daily` 与 `--scene`（[2D 专项](../../scripts/lib/check-koma-scene.mjs)）；[浏览器脚本](../../scripts/check-koma-surface.mjs)已接入 2C/2D 多轮双串行与事后整理浏览器闭环 | `--expedition` 验两条正式路线。2F 补交付与暂缓分支及次日承接 |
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

- [x] **装配**　[构建器](../../scripts/build-koma.mjs)调用[资产转换](../../scripts/lib/koma-assets.mjs)，核对 19 份日度来源和缇比原件，按 SHA-256 逐项验证。2B 原包主书 `abyssa-core` 共 38 条，含 9 份世界设定、7 张人物卡、玩家身份、完整生活指导、6 个锚点和 14 个情境。五张人物卡附设定规范中的对白口径。原稿及备用资料保留在仓库。构建后看包外 `dist-koma/assembly.json` 的来源、条件、顺序和采样。清单仅公开 `web/`。
- [x] **作用域**　[sceneLore](../../src/koma-app/lore.ts) 使用宿主 `projectLore`，按任务、地点、在场者、本档姓名及当前可见文本装配。2B 原包的 7 份可选世界设定沿用原关键词，当前分书规则见[接入顺序](#koma-stage-能力与接入顺序)。F 仅邀约，R 按书和词条接收本场 lights。在场或鉴定加载缇比，`task: "daily"` 取完整生活指导。验过同名外挂、禁用、换场和缺主书。后续由 2D 的 `activeZone.activeLore` 接入 GM 主动点亮。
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

**复跑与实测指标**　`npm run build:koma`（本次服务端 SHA-256 为 `a94c18cf37cbc9c385bdc6ab5b23411b50db3ef95af202335a3df92ae3b8b110`）后通过 `npm run check:koma -- --scene`、`npm run check:koma:surface`（全量含 2C/2D 3 轮双串行、自由回应、拒绝收束建议后续谈、双向汇合归档、仅记程序事实回退与分叉回放，零错误）、`npm run check:koma`（32 槽 max save 42 ms / cold 35 ms / warm 33 ms / load 2,316 ms）、`--routes`、`--commission`、`--writer`、`--daily`、`compat.mjs`（4 会话 / 9 份手记）、四组 TS 类型检查、1,644 文件模块边界、22 页入口、584 项核心单测、137 项构建合同、5 次无头远征、17 份导演/游戏应用单测、29 项洋馆/日志/手记前端单测、两条 r8 基线及 99/99 受保护文件 SHA-256（0 失配）。**2D 多轮与分幕容量实测（`--scene`，47 个检查点含 3 轮对白与 2 幕结算）**：单检查点最大 `stateJson` **35,547 B**（远低于 8 MiB D5 pool 限制），累计 `stateJson` 910,600 B，SQLite 文件 6.62 MiB，独立新模块冷读 folio **4 ms** / 冷加载半结算槽分叉 **36 ms**（远低于 12 s 超时红线）。首次 Live 的问题已转入 2D-Fix，完整供应商矩阵与 31 分钟 `check:baseline` 留待 2H。

### 2D-Fix

**2026-12-28 功能复验**　作品服务端摘要前缀 `f32e3e68a78f`，宿主入口 `9c4401442f16`，SDK 包 `dbf86ca51a21`。以下勾选表示工程接入和功能验证。第六步的供应商实测、计费与真人评读留待玩家反馈。[逐项结果与旧稿定位](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#六2d-fix-复测记录)

**本轮目标**　从已有日程进入洋馆场景，玩家能点选、自由回应、收起与恢复、自主离场，完成授权整理或仅记程序事实。读档后能回看原文，换人后各自只记得有依据的经历。以艾洛拉邀约和柯萝萝《杯沿的一点热气》的旧样本对照委托与轻日常。问题编号、原始执行和验收反例见 [Live 问题账本](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md)。

**范围**　沿用内容 28、规则 4、现有六人洋馆名单、已有事件和单一 `activeZone`。玩家选择“暂缓”后照常走 `immediate` 单场结算。持久事实、游标和回执由宿主 SQLite 保存，浏览器仅在内存中保留交互状态。99 份作者原件和 r8 冻结基线只读。

宿主 K0～K5 的验收范围与原包回退证据见[交接记录](#已有命令与交接格式)。下方复选框记录 ABYSSA 作品的验收进度。先保存原包对照，每次改动代码后重建作品包再跑对应专项。

#### 1. 固定失败样本与配套版本

- [x] 先对照旧包和旧库副本。按 ISSUE-01、03、04、05、11 的执行标识固定五份成功稿、三份双语失败稿、一次取消和同一结算的三次工具提案，记录对应阅读位置与请求用量。保留复现需要的脱敏输入和预期结果，原始审计留在宿主。旧样本在修复前应能重现原问题。
- [x] 宿主与 SDK 本地版本从 0.5.0 / 0.5.22 统一到 0.6.0，已记录构建摘要并同步 `vendor/` 协议包、`package.json`、锁文件和[构建器](../../scripts/build-koma.mjs)的 `minStageVersion`。核对旧宿主拒绝依赖新协议的包，新宿主分别加载旧包和升级包。
- [x] 用接手方法中的两份兼容脚本校验原包与历史对照，再用升级包读取同线旧档副本。覆盖未开场、阅读中、双方各自先到的半结算、归档与分叉，核对游标、手记原文和回执。复跑默认账本、`--writer`、`--daily`、`--scene`，记录旧数据兼容结果。

#### 2. 修通进场、续谈与恢复（ISSUE-03、04、06）

- [x] [日志](../../src/koma-app/DirectorJournal.tsx)两处按钮与[洋馆](../../src/koma-app/MansionPort.tsx)共用入口。新场走 `enterAndOpenScene`，已入场零轮走 `openScene` 或撤回，已收起走 `readScene(resume)`。真实点击两个日志入口并与洋馆交叉恢复，验证重复点击、刷新、其他场景占位、既有游标和模型调用次数。
- [x] 在 [Writer 解码](../../src/koma-app/writer.ts) 处理无歧义的尾标点、括号与标签闭合，清理完整的非正文区块。三份失败稿应分别保留 3、4、3 行和各三个选项，逐项比对说话人、差分、译文和收束提示。缺翻译、歧义、错角色、截断和修复改写正文时拒绝发布。
- [x] `readScene` 提交无楼层检查点后复现失败、取消、重连和重试，工作台执行行归原区。重抽仅在授权成功楼层仍为 head 时生效，历史结果从分叉恢复。验收用 `--writer`、`--scene` 与浏览器 `--daily`，补上原来只从洋馆打开而遗漏的日志分支。

#### 3. 修复结算并展示真实交付（ISSUE-05、07、10）

- [x] 在 [settle_scene](../../src/koma-app/server-entry.ts) 生成变更前复用[结算规则](../../src/game-core/session/airp-settlement.ts)。每项变量变化须有单条记忆覆盖全部 `basisIds`，校验 `grantId`、知情范围、引文、分幕连续性和每人每事件好感绝对变化累计上限 2。用 `isEpisodeDigest` 预检每幕摘要，覆盖空白、25、26 字符和[仅记程序事实](../../src/koma-app/settlement.ts)的长标题。保留旧档解析能力。
- [x] 对可纠正的缺失依据、摘要越界返回 `rejected` 的字段路径、原因与改交提示。GM 在现有预算内改交一次，越权、陈旧决定和程序异常直接失败。原生工具与 `text_compat` 各回放三份提案，验证改交成功、再次拒绝、取消和重挂。未授权挂载和程序收尾均为零模型调用。离场决定当场生效，授权变化在汇合时应用一次，重复确认、重试和重启后核对同一份回执。
- [x] 日程含留白走 `facts.delivery.scope.kind = current`，单场提交走 `zone` 并引用真实 `zoneId` 和既有复盘。GM 先到时原楼层显示待确认，确认回执用 `sourceFloorId` 关联原楼层。反向顺序和程序收尾也分别验证。工作台只展示一份生效结果，分幕可跳转，变化来自实际差分，旧 `facts.recap` 仍可读。补齐 `inspector` 的角色、动作、工具和预设中文名。验收用 `--daily`、`--scene` 和工作台实看。

#### 4. 按已读证据过滤记忆与重复上下文（ISSUE-09、11、13）

- [x] 同步接入 `agent.audience`、`projectBrief`、`readBlocks` 和 `projectWriter`。开启视角后，宿主缺省把简报投影为 `null`，需同步处理[委派校验](../../src/koma-app/offer.ts)与直写空简报。NPC 名单取本轮实际在场者，凯尔单列。轮次、幕、场记、书目与 [VFS](../../src/koma-app/vfs.ts) 标明 `knownBy` 和来源，旧档仅按可证实的阅读事实恢复权限。
- [x] Writer 使用宿主已筛选的 `perspective.facts`、书目和回忆。场记与简报也逐项按名单过滤。保留 `/commissions/active` 概览，用 `/events/<eventId>` 定位当前事件。按来源去重本场 `chat_history`、关系节点和归档。对照 GM 请求检查静态地点表、完整卡片、工具说明和结算 `readTurns`、`evidence` 中的重复正文，保留规则校验与每条依据可追溯的原文。
- [x] 在 `--daily` 和 `--scene` 里查最终 `writer_request.messages`、求证和重写。覆盖甲私聊后切乙、甲乙同席、甲隔日再见、空名单、部分阅读及兄弟支。授权原文每个来源只出现一次，私密标记、未读尾句和 GM 工作稿零泄漏。区分在场共知和各人已知，验证有权角色能想起旧事。

#### 5. 校准导演与 Writer 的单场演出（ISSUE-01、02、11）

- [x] 更新[导演手册](../../src/koma-app/SKILL.md)、委派和[预设装配](../../scripts/lib/koma-assets.mjs)。沿用现有事件形态区分委托与小景。开场、自由输入和检定由 GM 委派，只向 Writer 传获准的现场事实、焦点与语气。独立构思 `writersRoom` 留在 GM 审计。普通点选按玩家原话与已读历史直写，去掉固定的 `focus: "request"`，该轮 GM 调用为零。
- [x] **玩家复测后修正**　初版仍带 r8 三段提示，柯萝萝连续两轮各 3 框且选项复读。当前[洋馆预设](../../src/koma-app/writer-preset.ts)直接移植 Lutie `4bfc0c4` 的主笔五层与 Hosted 顺序，单框 1～2 句，幕数随戏伸缩。续谈仅在本轮临时场记带未选候选避重，已选项只作实际输入，`chat_history`、`projectPerformance` 与归档证据只取已发生内容。开场、点选与自由输入各自带尾锚，之后是两步校准。[同档复测](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#六2d-fix-复测记录)已核对实际请求结构，生成效果待玩家续谈反馈。
- [x] 按[宪法第三篇](../ABYSSA_CONSTITUTION.md#第三篇--叙事总纲与角色灵魂宪法)检查已有对话。冲突或提案中，凯尔能反将或交易，也能直接拍板或拒绝。艾比希斯言简意准，日常避免强派差事。玩家可拒绝收束建议继续聊，正式决定仍由玩家操作。复跑两条 r8 基线和 `--writer`、`--scene`。

#### 6. 用同一作品包签收

- [x] **离线与浏览器**　重建后跑默认账本、`--writer`、`--daily`、`--scene`、完整 `check:koma:surface` 及兼容复测。`--commission`、`--routes` 仅回归既有规则。禁用浏览器业务存储，验证刷新、半结算重启、分叉、换人和手记，核对受保护来源摘要。
- [x] **模型与用量（ISSUE-11、12）**　验证主 GM、正式 Writer、Writer Lite、旧 Fast 映射、留空回落、显式绑定失败与受理后换绑。记录旧执行实报用量，另用同一批输入估算新旧上下文与预设开销。新包供应商实报随玩家复测补录。
- [ ] **玩家试玩与反馈**　用现有洋馆事件，从日志安排日程 → 入场 → 点选 → 自由输入 → 拒绝收束再续谈 → 收起并刷新 → 恢复 → 离场并授权 → 确认归档 → 手记 → 换人查记忆。用离场前分叉验证暂缓或拒绝、仅记程序事实。复测轻日常能自然收尾，委托只在明确选择后登记。记录实际使用的工具传输，双传输故障注入用离线对照。
- [x] **功能交接**　在[问题账本](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#六2d-fix-复测记录)记录包摘要、旧执行、用量、复现方法与验证范围。后续按玩家反馈复核演出效果。

**留给后续**　ISSUE-09 的跨区延期与 `facts.bundle`、ISSUE-12 的 `gm_lite` 实战随首个独立 GM 任务接入。ISSUE-08 的整体组件复用和双轨动效后排。本轮只修影响操作的界面问题。新角色、新剧情、五阶成长、黑泥技能与 Koma Live 专属舞台均在后续阶段规划。

### 2E · 正式出征、战斗节点、拾取

**已验至撤离入账，2026-12-29。** 宿主 0.6.0，内容 28，规则 4。使用正式“自由行动”起点、宿主 Mock 和 D5 实战。浏览器用例禁止网页业务存储与外网。Live 文风和独立轻量模型的实际供应商绑定留给人工复测。

- [x] **结算与准入**　[日常](../../src/game-application/versions/airp-boundary.ts)、[路线](../../src/game-core/session/ordinary-expeditions.ts)、[已登记巡守](../../src/game-application/airp-director/commissions.ts)和[成长](../../src/game-core/session/d5-progress.ts#L147)各自判定。教学完成或跳过后直接开放巡守。首通、玛丽埃塔回忆和 Lv.3 用历史入口独立回归。[出征上下文](../../src/game-application/airp-expedition-gm/d5-source.ts)读取 `airpDirector.stageSettlement`，战斗节点选择写回同一份结算记录。旧远征账本保留 D5 校验所需结构。交接档艾洛拉好感 +1 来自接单，战斗选择新增一张回执。
- [x] **地图与票据**　[地图](../../src/apps/map/MapPage.tsx)通过[远征端口](../../src/koma-app/ExpeditionPort.tsx)发起 `planExpedition`。[服务端](../../src/koma-app/expedition.ts)按当前进度冻结路线、同行者、补给、装备依据、种子、委托和奇物模板。主 GM 通过 `propose_expedition` 提交节点和鉴定文案。已发一轻量、一重点且巡守已登记时仍可安排，计划固定 `events: []`。玩家可取消、重排、刷新后确认。确认只传 `planId`，在同一宿主请求内签票、[复验](../../src/game-application/airp-game/validation.ts)、出发、扣补给和绑定出征事实。已验改队、换物、过期请求和重复确认拦截。
- [x] **战斗与回流**　[战斗页](../../src/apps/battle/ManorBattleBinding.tsx)依本趟槽位及存活者打开[见闻](../../src/koma-app/encounter.ts)。生成前可跳过。正文发布后逐句确认，半读刷新继续，提前选择、推进、改读和撤回均拦截。见闻走 `direct_writer / isolated / lite`，复用场景预设和世界书。只将已读内容与玩家实际选择用于[节点结算](../../src/game-application/airp-expedition-play/stage.ts)，主线仅收一次选择。GM Lite 独立任务仍待实际需求。
- [x] **战果与恢复**　溶洞三层通关后缇比鉴定、出售并核对资金，二层撤离、同模板跨趟保留与逐件交易单验。[奖励](../../src/game-application/airp-game/rewards.ts)依据实际路线、当趟和目标房清房事实，巡守第三层第一间拾取，安全撤离后持有，团灭支物品为零。重挂、读槽分叉和重复请求均用 Stage SQLite。已接纳计划仅在冻结帧保存原文，交接档该帧 documents 为 68,981 B，准备区 documents 为 2 B，material 为 73 B。175 个检查点，最大 388,654 B，累计 stateJson 为 38,332,889 B，关库后 SQLite 为 63,258,624 B。

**2E 返程档（2F 起点）**　项目同级 `../abyssa-stage-2e-20261229/stage.sqlite`。复制到独立目录后以该目录作为宿主 `--data`。已在 Chromium 从副本“继续最近观测”并分叉读取 04 槽。03 槽为出发后，04 槽为首次反馈前。重建命令为 `ABYSSA_STAGE_HANDOFF=新的空目录 npm run check:koma -- --expedition --patrol`。每次新建会话会生成新的凭据。

| 核对项 | 本次实测 |
| --- | --- |
| 服务端 SHA-256 | `1a11e3e2c03b074251d7061c7487a9ddd334a031e090330e4fa79ab6cdc0d164` |
| 存档线、会话、D5 进度 | `abyssa-d5-28` · `expedition` · revision 139 |
| 分支 / 检查点 | `1b171c2c-554e-4cfd-8675-f731af2b217e` / `4c3b5a8c-a49a-486e-bae9-9c2a403bb99b` |
| runId / eventId | `b27b1c8b-958b-4690-9cf1-297dd73b2fa6` / `director-event:e1a0731de241408148c755543d2ab08f` |
| 返程事实 | `fact:ebb195d1c413216aa4381c194c2b0bdbf2c696857dfecc339aed1b664f8f3cea` |
| 空药箱实例 | `quest-item:9be211edafc62eb2811eb863fc6fa50229fd2e2f0b3a06ecacc9f8bef6f81547` |
| 回馆起点 | 结算 12,046 G，小队 16,446 G。空药箱 `owned`，事件 `feedback`，`delivery.status=pending`，`confirmedFactId=null` |

### 2F · 回馆、交付、结果、次日

**2026-12-29，宿主 0.6.0 本地工作树，内容 28，规则 4，Mock。** [账本验收](../../scripts/lib/check-koma-story.mjs)复制 2E 库并分叉读取 04 槽。第 1 日夜晚返馆，第 2 日黄昏艾洛拉到小广场。按地点和时段打开反馈，阅读、确认并整理后，在日志选择「确认交付」或「稍后交付」。稍后交付会关闭日志，待办和药箱继续保存在宿主。

- [x] **反馈与交付**　无委托返程可继续自由行动，未取得目标沿用失败或重试路径。成功反馈仅引用实际同行、已读节点、目标及终局。兼容旧 `airp-director-read` 和当前 `airp-director-stage-read`，核对本次读完、归档与行动凭据。生成、半读、整理未完成均不能交付。按 `run` 处理反馈，玩家明确交付后才消耗委托物、写入 `delivery.status=confirmed`。结果读完并归档后按 `event` 结案，发放经授权的奖励并关闭到期待办。简单反馈和结果可共用界面，保留玩家决定和各自回执。重试、重启、程序收尾均只应用一次。
- [x] **换场与记忆**　用 0.6 的 `link / inherit` 续接两场同级演区，切换地点和角色时重算在场名单与知情范围。宿主修复 [ISSUE-20](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#issue-20-gm-精读的来源边界)，让模型的 `read_episode / read_record`、历史回填、增量与压缩只取已读正文和实际选择或输入，工作台保留原始审计。宿主回归覆盖 `sceneLens / prepareLens`。本档没有额外的场景记忆路径，`coveredScenePaths` 为空。作品按阶段过滤重复原文，反馈、结果和后续的最终 Writer 请求均只出现一次对应引文。原话保留来源与 `knownBy`，在场者可回忆，缺席者仅见获授权的转述。覆盖未选候选、未读尾句、私谈、换人和兄弟分支。
- [x] **固定事件承接**　用已有[准备礼](../../src/game-core/session/d5-progress.ts#L148)验证“返程满足条件 → 事件可进入 → 玩家完成 → 奖励生效一次”。合格的巡守返程提供资格，暂缓后可恢复，[完成事件](../../src/game-core/session/d5-progress.ts#L395)才写入赠物凭据并发放装备。委托交付和准备礼各用自己的条件。溶洞通关后核对准备礼和成长资格均未新增。首通、回忆、归队及 Lv.3 继续走同版本历史入口独立回归。

**次日排戏**　两支在第 3 日安排日程前直接检查 GM 输入。暂缓支在 `daily.existingTasks` 保留该重点，`daily.patrolTargets` 为空，原委托尚无后续资格。交付结案支释放重点，`daily.followups` 提供原委托 ID，发布后消费一次资格。

**归档与授权**　[程序凭据](../../src/game-application/airp-director/stage-progress.ts)和[场后整理](../../src/koma-app/settlement.ts)共用结算范围。新版 `stage-finish` 携带 `homeVersion: 1`，旧记录按原输入重放。反馈只登记 `home:return`，待交付时保留好感额度。玩家明确交付才记 `home:delivery`，结果归档按事件好感上限 2 复核。该委托的 Mock 结果授予艾洛拉 +1，小队资金保持 16,446 G。程序收尾只写事实并关闭到期待办。准备礼另验延后、重开、继续、完成和重复请求，共发 2 件装备。

**浏览器与重启**　[Chromium 专项](../../scripts/check-koma-surface.mjs)禁用浏览器存储和外网，从标题「自由行动」开局，经日程、三轮邀约、接单、地图确认、战斗见闻与刷新、第三层带回、反馈归档、稍后交付再确认、结果结案和手记「事情的结果」，走到第 3 日艾洛拉后续并归档。另用配套宿主冷启动交接库副本，在 Chromium 分叉读取 05、06、07 槽均通过。

**同一库的交接点**　`../abyssa-stage-2f-20261229/stage.sqlite`，会话 `expedition`，沿用上表的 runId、eventId 和药箱实例。服务端 SHA-256 为 `ab8460fdeac6b1db5803e0e579960b7deeb8713239c43aa54a6df2dfce090490`。关库后共 222 个检查点，单个 stateJson 最大 388,654 B。

| 槽 | 检查点 | D5 与分支核对 |
| --- | --- | --- |
| 05 | `baeec261-1692-45c3-b183-73e411eef568` | revision 146，第 2 日黄昏，反馈已归档，药箱仍在，好感 1，3 张回执，1 项待办 |
| 06 | `ce15bfc2-833f-477e-ab67-9de2bc61c136` | revision 160，第 3 日黄昏，已交付并完成一次后续，好感 2，5 张回执，待办 0 |
| 07 | `4e31a776-6be7-4ec0-a37e-7c67384f676c` | revision 151，第 3 日黄昏，仍可交付，好感 1，3 张回执，1 项待办，交付凭据为空 |

当前 `npm run check:koma -- --story` 默认使用当前包在临时目录生成 04 槽再复制。上表旧档须配对应的内容 28 包。可用 `ABYSSA_STAGE_SOURCE` 指向含 04 槽的新库目录，`ABYSSA_STAGE_HANDOFF` 指向新的空目录保留验收库。手动核验时先复制 SQLite 到独立目录，用宿主 `--data` 打开副本并分叉读槽。Live 生成效果由玩家复测。

## Stage 2 · 扩展与签收

### 2G · 内容 29 与日度编排

**2026-12-30 · 2G-A 已收口。** Stage / SDK 0.6.0，内容 29，规则 4，`abyssa-d5-29`，Node 26.8.2。使用宿主 SQLite、Mock 模型和真实 Chromium。现有六人、两条路线与空药箱已跑通。2G-B 沿用这些样本，按[日度提案](../design/MANSION_DAILY_ROLLOVER_AND_DYNAMIC_SCHEDULE.md)接自动编排与恢复。[设计边界](../design/V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md) · [打包身份](../../scripts/build-koma.mjs) · [内容目录](../../src/content/gameplay/demo-v29/content.ts)

#### 当前日度编排（内容 30）

- **触发与预算。** 每天首次自由行动自动请求 `planDay`，日志提供补排。按本日剩余相位排 0～2 场，重点、轻量各至多一场。未完事项优先占槽，候补和已读结案事件的单次后续按资格提供。首日鼓励纯日常，药箱是可选目标。Mock 首日固定药箱专供交付链复现。[日志](../../src/koma-app/DirectorJournal.tsx) · [GM 入口](../../src/koma-app/server-entry.ts)
- **防重与选角。** 新包把 `daily.playedLedger` 和 `blockedThemes` 一同交给 GM。先核近期题材、意象、人物和房间，再排除换皮草案，确定今日变化、双方动机、凯尔入场理由及节奏。常用一名角色与凯尔独处，主题有明确互动需要时再组多人。玛丽埃塔有独立事务。场景按单房间设计，缺灵感时可查 R01～R14。[编排约定](../../src/koma-app/SKILL.md) · [日程上下文](../../src/koma-app/daily.ts)
- **证据边界。** 台账按事件顺序取最近 24 条，排除取消、候补及终态已满 256 相位的记录。它包含计划、未赴约等状态，仅供导演选题。角色回忆仍须有已读和知情凭据。程序校验同键、同物件、冷却及自由卡复核结果，拒绝 `same / uncertain`。换名后的相似母题靠 GM 判断，长周目语义防重仍待实测。[主题校验](../../src/game-core/session/airp-director-rules.ts)
- **地点边界。** 24 处可用地点，按当前有效会面、GM 空闲微调、默认作息确定站位。魔王寝室与结界核心仅限艾比希斯和玛丽埃塔。[场景投影](../../src/koma-app/offer.ts) · [地图显示](../../src/apps/mansion/MansionPage.tsx)

#### 第一批 · 内容 29 玩法与验收

**2G-A 结果**　[账本脚本](../../scripts/check-koma.mjs)和[浏览器专项](../../scripts/check-koma-surface.mjs)覆盖正式玩家入口。前一轮的 `--quick`、`--tutorial`、`--commission`、`--story` 四个停点已通过。手动日程、静态站位和新档直开巡守沿用当前规则。

- [x] **出征依据**　[委托投影](../../src/game-runtime/airp-commission-view.ts)、[规划](../../src/game-application/airp-expedition-gm/d5-source.ts)与[票据校验](../../src/game-application/airp-game/validation.ts)共用 [departurePatrol](../../src/game-application/airp-director/commissions.ts)。[地图](../../src/apps/map/MapPage.tsx)只在本路线有已登记、未绑定的目标时触发规划。无委托、仅邀约、已接巡守去溶洞、待反馈或交付时可直出。匹配目标验缺票、取消重排、重复确认、团灭反馈再登记。直出从内容 29 启用，奖励按本趟 `runId` 隔离。
- [x] **补给与经济**　[服务端](../../src/koma-app/expedition.ts)在新规划或直出时补齐食物 4、药水 2，教学与已签票按原清单。`--expedition --direct` 清空免费项后只选护符，库存 4 → 2 → 4，通关重挂后普通奇物鉴定出售，模型调用 0。`--expedition --repeat` 验两趟同模板不同实例逐件交易。实际商店投影初始、溶洞通关、庄园巡守通关分别有 3、6、9 件装备。巡守通关未写入接管凭据。[核心减法](../../src/game-core/session/v2-subtraction.test.ts) 4/4。
- [x] **日程与记忆**　[工具与提交](../../src/koma-app/daily.ts)校验新排和候补。`vignette` 零行动，可占重点或轻量。`sortie` 占重点，仅一个合法巡守目标和一种执行方式。旧传话、等待、杂活按历史 D5 事实回放。[日程专项](../../scripts/lib/check-koma-daily.mjs)核对 31 个地点背景与预览、12 个可排地点、六人四相位、24 条上限、64 日边界、取消和候补排除、分支、未赴约与已读证据、同题及不确定复核。[场景专项](../../scripts/lib/check-koma-scene.mjs)验多轮、半读、双向汇合、程序收尾、失败恢复及后续资格。
- [x] **演出与散场**　沿用当前 Lutie 移植预设及主辅书。成对选项、标记连写、换行、短引语及艾洛拉 `>_<` 已有回归。实档原文 54/54 离线解码与 D5 阅读解析通过。[离场](../../src/koma-app/MansionOfferOverlay.tsx)统一自动确认，整理期间显示进度和仅记程序事实，时间与出征入口提示回场。Chromium 按决定 ID 验一次确认、一次提交，并核对小广场背景。[实档诊断](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#八2g-a-格式与离场)
- [x] **入口与兼容**　Koma 码头骰局按钮、直达路由和宿主 `dice` 动作均已撤下。`--menu`、`--starts` 覆盖四起点、教学恢复、工作台、日志、商店和地图。教学完成、跳过和商店首访通过，32 个不同槽位本次保存最大 20 ms，冷／热目录 56／26 ms，读槽 2,529 ms。`--routes` 从同版本历史开局独立验证首通、玛丽埃塔回忆归队和新返程 Lv.3。

**玩家路径与主动规划**　Chromium 禁用浏览器业务存储和外网，从标题开始。调用次数取地图点击出发至返馆之间的 `model_start`，日程与返馆后的场景另计。金额与掉落随种子变化。

| 复跑方式 | 验收结果 |
| --- | --- |
| Surface `--reef`、`--reef --extract`、`--reef --wipe`、`--reef --unplanned --wipe` | 无委托溶洞通关、撤离、团灭及无委托巡守团灭，四条路径各 0 次调用。通关支含重载、鉴定和出售。 |
| Surface `--story` | 邀约接单 → 巡守规划 → 战斗见闻半读刷新、回应 → 第三层撤离 → 回馆反馈 → 稍后交付 → 确认交付 → 结果 → 第三日后续。出征区间实测 2 次，规划 GM 和节点 Writer 各 1 次。 |
| 账本 [`--expedition`](../../scripts/lib/check-koma-expedition.mjs) | 显式请求两条路线的计划，溶洞与巡守各验通关、撤离、团灭。首个巡守撤离点在目标之后，撤离及通关均只有一个药箱，目标前战败无药箱。 |
| 账本 [`--story`](../../scripts/lib/check-koma-story.mjs) | 默认用当前包创建临时返程库。显式来源在挂载前核对存档线。分叉后复核待交付时再出征、交付与暂缓的回执和次日日程、独立准备礼、程序收尾、重启恢复。 |

**本机交接档**　`../abyssa-29-return/stage.sqlite` 为返程库，`../abyssa-29-story/stage.sqlite` 为其副本派生的交付库。会话 `expedition`。生成两库时服务端 SHA-256 为 `66a171041ea8be61e99c2cbce3c1d46908f16345296f35ed8b432d82a341029b`。交付库 427 个检查点，单个 `stateJson` 最大 578,526 B。人工核验用副本分叉读槽。

| 槽 | 检查点 | D5 与分支核对 |
| --- | --- | --- |
| 03 | `d7672aaa-4073-484b-a87c-b8d0b0c010ec` | revision 15，第 1 日黄昏，已接单出发，小队 4,400 G |
| 04 | `ce695852-971b-4d6b-9fed-cdc13868b215` | revision 134，第 1 日夜间，撤离入账 6,385 G，小队 10,785 G，药箱持有，待反馈 |
| 05 | `21d27b5d-36d1-4d50-930e-0e2ea71962a0` | revision 141，第 2 日黄昏，反馈已归档，待交付，好感 1，3 张回执，1 项待办 |
| 06 | `ab35b462-ec0c-41c3-baf8-f1c5983211c4` | revision 155，第 3 日黄昏，已交付并完成后续，好感 2，5 张回执，待办 0 |
| 07 | `7114f654-7be4-4003-a9cc-8bf5ad050e55` | revision 146，第 3 日黄昏，仍持有且可交付，好感 1，3 张回执，1 项待办 |

- 04 分支 `a9436a62-9ccd-444b-935d-04a1a496fed0`，05／06 分支 `8cf69d1c-1483-4f87-b376-5b82a0dcf300`，07 分支 `d770308d-2708-40cf-92ca-58e66df9c494`。
- 本趟 `a517db1a-7c23-4d70-ae89-f0088555da75`，事件 `director-event:66d6b27e39a65da9a8acadec0f43d302`。
- 返程 `fact:e7354b36ff9d821d847c499c3fb46e5a84d689f2918840c41ae5ea4e1aed5289`，药箱 `quest-item:d171cd3a6523a3f7fd6210b5d895345c958b6885d0b40bd6a523e4f2f2468c36`。

**复建**　在项目根目录用同一包与两个新空目录。第一条生成 03、04，第二条复制并派生 05～07。复跑时凭据重新生成。

```sh
ABYSSA_STAGE_HANDOFF=../abyssa-29-return-new npm run check:koma -- --expedition --patrol
ABYSSA_STAGE_SOURCE=../abyssa-29-return-new ABYSSA_STAGE_HANDOFF=../abyssa-29-story-new npm run check:koma -- --story
```

#### 第二批 · 日度编排与恢复

**2G-B · 2026-12-30**　Stage / SDK 0.6.0，规则 4，[内容 30](../../src/content/gameplay/demo-v30/content.ts)，`abyssa-d5-30`。原 29 的手动排班和独立回忆战由原包回放。服务端 SHA-256 为 `30885fa9b01746379b1ee31149792f894a30b877997f77e6d907a7cc4219f741`。[日度规则](../design/MANSION_DAILY_ROLLOVER_AND_DYNAMIC_SCHEDULE.md) · [CUT-10](../design/V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md)

1. **先保存时钟与生命周期。** 自由行动起点、完成或跳过教学、夜晚结束今日、夜间远征返馆共用同一资格投影。沿用已提交的日期与剩余时段。活动剧情、战斗、整备、暂离演区与待汇合结算结束后再检查。过期、候补、余波、登记、待交付和已读证据由 D5 处理。[时钟与返馆](../../src/game-core/session/d5-progress.ts) · [生命周期](../../src/game-application/airp-director/reducer.ts)
2. **每日一次自动编排。** Surface 离开标题后发送 `beginDayPlan`，宿主按当前分支、日期和检查点保存尝试。`planDay → propose_day_plan → commitDayPlan` 一次提交当天 0～2 场、可选 `scheduleOverrides` 和 `morningNote`。GM 留白 `entries: []` 算正常完成。无模型、超时或中断后可按默认表继续，日志补排剩余时段。跳过先用 `skipDayPlan` 移动宿主检查点，再结束本地等待。宿主校验尝试 ID 和检查点，重载以已保存的尝试和日程为准。[触发](../../src/koma-app/DailyArrival.tsx) · [服务端](../../src/koma-app/server-entry.ts) · [日程](../../src/koma-app/daily.ts)
3. **地图、会面与入场。** 发布候选按名单、房间、占用和证据核对，已发布邀约在窗口内全员到场。窗口外复见和返馆反馈按发起人原作息匹配，新增房间按原邀约时段复见。旧邀约的复见机会让位于已经排定的其他场次。已登记的外出任务释放站位。地图、日志、GM、演出与 VFS 同源。存档标识与游戏日决定晴、多云、阴、雨。[位置校验](../../src/game-core/session/airp-director-rules.ts) · [会面](../../src/game-application/airp-director/context.ts) · [投影](../../src/koma-app/offer.ts)
4. **玩家操作。** 已安排日程的空档可推进到下一处动静或夜晚，内部仍逐相位入账并检查中途出现的机会。未排日保留单步。相位栏只标时段，晨间提示也可在日志回看。错过会面、交付或带着未赴约事项结束今日前提示确认。[洋馆](../../src/apps/mansion/MansionPage.tsx) · [推进](../../src/koma-app/MansionPort.tsx)
5. **CUT-10 退役独立回忆战。** 角色记事与日志撤下入口及锁定预告，内容 30 拒绝新开及继承。真实首通战果先写接管，`manor-story` 最后一句或跳过以同一事实写 `chapterCompletion`、`chapterClaim`，一次授予玛丽埃塔亲征资格。私人往事按 Step 1 的剧情授权判断。战斗资格和洋馆常驻名单各自判断。普通新档仍直开巡守，巡守通关不会授予首通权益。`--routes` 用历史开局独立验完整阅读与跳过两支。本次验收针对内容 30。第一章新开局、授印与沙发私谈见上方内容 31，历史 `run.kind === "memory"` 在 Stage 3A 清理。[角色页](../../src/apps/character-status/App.tsx) · [准入](../../src/game-runtime/d5-views.ts) · [第一章后续](#第一章后续)

**复建交接档**　在项目根目录使用两个新的空目录。前者含巡守出发 03 和撤离返程 04，后者从 04 派生反馈、交付与暂缓分支。本机两份库由内容 30 同线包 `7a9755bbe9fc` 生成，后续修复了复见占用次场的冲突，现包已从 04 重新跑通两支。返程档为 `../abyssa-30-return-2gb/stage.sqlite`，04 检查点 `36819972-c9f4-438a-b384-46e265b47797`，运行 `c0319c80-a855-4ca5-bdd5-1e7dc8b250d6`，事件 `director-event:e4c3d5a530e46410ab3fb64b5ca31693`。复跑时凭据会变化。

```sh
ABYSSA_STAGE_HANDOFF=../abyssa-30-return-new npm run check:koma -- --expedition --patrol
ABYSSA_STAGE_SOURCE=../abyssa-30-return-new ABYSSA_STAGE_HANDOFF=../abyssa-30-story-new npm run check:koma -- --story
npm run check:koma:surface -- --recovery
npm run check:koma:surface -- --story
ABYSSA_STAGE_LEGACY_29=../abyssa-29-return/abyssa.koma-app npm run check:koma -- --routes
```

**恢复与验收**　账本用 [日程](../../scripts/lib/check-koma-daily.mjs)、[场景](../../scripts/lib/check-koma-scene.mjs)、[返馆](../../scripts/lib/check-koma-story.mjs) 与 [路线](../../scripts/check-koma.mjs) 专项。Chromium 使用独立临时宿主，禁浏览器业务存储与外网。[Surface 脚本](../../scripts/check-koma-surface.mjs)

- 宿主 Mock 通过 `--quick`、`--routes`、`--commission`、`--daily`、`--scene`、`--writer`、`--tutorial`、`--expedition --direct`、`--expedition --patrol` 和同线 `--story`。双人壁炉客厅与厨房、同一演员从温室到客厅的两场接续、占位冲突、私域、无模型、超时重试、空日锁定和跨支迟到请求均有断言。夜晚直出溶洞通关后，重挂为第 2 日清晨且具备自动编排资格。旧包 `--routes` 复核回忆战失败、重试、读槽分叉、撤回与成长。
- 本机 `../abyssa-30-story-2gb/stage.sqlite` 从返程槽派生，05 为反馈后待交付，06 为交付、结果和后续归档，07 为暂缓分支。已核对两支的未完重点、后续资格、药箱归属、已读正文和好感。资金 10,158 G。
- Chromium `--menu` 验存读、角色记事与交易，`--story` 从标题直至第 3 日后续，三日各一次自动任务。第 1 日直达黄昏并接药箱委托，第 2 日留白仍可在黄昏反馈与交付，第 3 日阅读后续。`--daily` 通过三轮续谈、暂离恢复、归档与分叉回放。`--recovery` 在宿主请求中注入延迟，验跳过、过时请求、刷新无重排、显式补排、提交后丢回包和推进中切支。工作台回到原支后仍是未排班的清晨。反向切支时挂起 GM 补排请求，验证旧请求失效，目标分支显示自身进度并解除等待。

四组类型检查、模块边界、导演与角色页及洋馆专项 118 项通过。Vitest 合跑发生进程通信超时，单独复跑 `closure.test.ts` 6 项与其余 112 项均正常退出。

**转入 2H**　自动化复核和人工待验记录见下节。

### 2H · 验收与容量

- [x] [账本脚本](../../scripts/check-koma.mjs)和[浏览器脚本](../../scripts/check-koma-surface.mjs)均已接入 `--story`。账本从 04 槽分叉，核对次日 GM 收到的未完重点与后续资格。浏览器从标题复跑到次日后续归档。复跑命令见下方。
- [x] `--capacity` 在临时 SQLite 上以三轮加长 Mock 正文、三趟实际溶洞通关生成 32 个不同进度。重开数据库并装载独立包，核对最早和最后槽位的头与完整快照。D5 池化上限 8 MiB，宿主槽位超时 12 秒。下表为单次样本，战斗回合、WAL 和耗时会随种子与机器负载浮动。
- [x] `--switch` 通过真实 SDK 解码器与受控端口，对本地 `play` 和托管命令注入跨支迟到进度、失败、后台错误，再用新分支同请求 ID 的有效消息验证接收。分支重置清理本地推进计数，重试与返回按挂载代次核对。Chromium `--recovery` 在真实临时宿主复核跳过、旧回包、重载和双向切支。[运行适配](../../src/koma-app/runtime.ts) · [协议回归](../../scripts/lib/check-koma-switch.mjs)
- [x] 相邻 Stage 的 `model-settings`、`model-routing`、`surface-activity` 共 22 项通过。本地 HTTP 替身和离线 Mock 核对绑定、回落和换绑下一轮生效。作品 `--writer` 覆盖旧 Fast、Writer Lite、原文与阅读块、格式修复和回放。

- [x] [ISSUE-24 同档查证](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#九gm-查阅与记忆复用)已验证摘要后的单次原句补回、窗外旧约、错误前提纠偏和换人隔离。首稿 `<ask_gm>` 由脚本触发。自然压缩后的 `read_record` 实连待长档观察。
- [x] 复测[部分继承与远征格式](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#十内容-30-自然试玩与原稿回放)，修正[旧 r8 请求的输入版本](#第一章后续)。
- [ ] 在配置好的 Live 环境人工复核 GM 原生工具和 `text_compat`、Writer 两种串行、GM Lite 和 Writer Lite 独立绑定与回落、旧 Fast 预设、换绑后下一轮生效。按现行[洋馆预设](../../src/koma-app/writer-preset.ts)评读纯简中、角色独立差分、玩家主权、续谈、引文与场景收束。r8 用于历史对照。记录模型角色、样例和判断，屏蔽密钥。缺可用 Live 环境时标记待验。
- [ ] 目标设备复测 1600×900、全屏、手机横屏、整备长帧和地图实际帧率。安排 G5 真人试玩、图鉴 10/14 项线稿和 10-03 留白签收。缺原始 GIF 时注明仅核验成品与静帧。把自动化结果、人工待验和素材缺口分别登记到状态页。

**内容 30 实测**　下表各容量列为字节。检查点计数、最大值和累计值按测量时的库统计，池化大小只取当前 D5 记录。完整委托用 04 返程库副本走到 06 后续归档。三轮正文为测试脚本在原始 Mock 上加长的输入。

| 样本 | 检查点数 | 最大 stateJson | 累计 stateJson | 当前 D5 池化 | SQLite | WAL |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 自由行动开局 | 2 | 5,173 | 5,198 | 4,882 | 4,096 | 502,672 |
| 三轮长正文离场 | 46 | 63,693 | 1,119,889 | 63,577 | 1,536,000 | 4,136,512 |
| 委托至第三日后续 | 408 | 587,305 | 147,714,052 | 396,147 | 205,135,872 | 2,752,192 |
| 三轮长正文与三趟溶洞 | 460 | 688,244 | 155,964,329 | 708,532 | 223,014,912 | 5,063,512 |

最后一行冷开包与数据库 480 ms，32 槽目录冷读 50 ms、热读 43 ms，重挂 5,060 ms。单次保存最慢 45 ms。01 与 32 槽分叉载入分别为 121 ms 和 5,311 ms。另两轮 456 与 532 检查点的最新槽为 4,929 和 6,339 ms。长档后续优先看累计占用和重放耗时，继续保留完整校验。样本覆盖三趟的量级。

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
npm run check:koma -- --capacity
npm run check:koma -- --switch
npm run check:koma:surface -- --recovery
npm run check:koma -- --routes
npm run check:koma -- --commission
npm run check:koma -- --writer
npm run check:koma -- --daily
npm run check:koma -- --scene
npm run check:koma -- --expedition
npm run check:koma -- --expedition --direct
npm run check:koma -- --expedition --repeat
npm run check:koma -- --story
npm run check:koma:surface -- --story
npm run check:koma:surface -- --reef
npm run check:koma:surface -- --reef --extract
npm run check:koma:surface -- --reef --wipe
npm run check:koma:surface -- --reef --unplanned --wipe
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

> 默认试玩与委托回归选内容 30，首章验证选[内容 31](#第一章机制包--内容-31)。[1A～1E](#第一章后续) 已接入。[事件骨架](CHAPTER_ONE_POLISH_PLAN.md#第一批补充--事件与主线骨架)已接入。[第一章 Step 3](CHAPTER_ONE_POLISH_PLAN.md#step-3--第一章内容接入)已接入，下一步分段评读。Live [同档对照](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#gm-第二步同档回放)与设备验收单独安排。

| 任务与日期 | 变更文件及接口 | 实测命令与证据 | 未通过或待验 | 下一步 |
| --- | --- | --- | --- | --- |
| 勘探 · 2026-12-27 | 对照工作树与宿主源码，整理执行计划 | 沿用 Stage 0 / 1 验收记录 | Stage 2 / 3 均待实施 | 2A |
| 2A · 2026-12-27 | 同步提交、检查点、内容 28 夹具、宿主专项 | 见上方 2A 复跑与本机样本 | 正式 GM 生成、战斗后交付和次日记忆待验 | 2B |
| 2B · 2026-12-27 | 主书、r8、`performOffer`、`deliverOffer`、离线专项 | 见上方 2B 复跑 | 正式日度、阅读与选择入口、多轮、分幕和 Live 待验 | 2C |
| 2C · 2026-12-27 | `airp-director-stage-{day,read}`、`planDay / propose_day_plan / commitDayPlan / readOffer / decideOffer`、`stateVfs`、洋馆/日志/委托端口绑定、`--daily` 账本与浏览器专项；固化基线提交 `6d11def` 与 `../abyssa-stage1-compat-20261227/` | `build:koma`、`check:koma`（含 `--daily / --routes / --commission / --writer`）、`check:koma:surface`（全量含 2C 浏览器流）、`compat.mjs`、77 项导演应用单测、29 项洋馆/日志/手记单测、137 项构建合同均通过；99/99 受保护文件零改动 | 多轮场景、`activeZone`、分幕结算、正式出征规划与 Live 供应商待验 | 2D |
| 2D · 2026-12-27 | `airp-director-stage-settle`、多轮 `airp-director-stage-read`、`residentActorOrder`、`enterScene / openScene / respondScene / readScene / leaveScene / confirmSceneSettlement / submitSceneSettlement / localSceneSettlement`、`add_zone_note / activate_lore_entry / curate_scene_context / settle_scene`、`src/koma-app/settlement.ts`、阅读层自由输入与散场整理面板、`--scene` 专项；2C 固化提交 `31c78a6` | `build:koma`（SHA-256 `a94c18cf...`）、`check:koma`（默认 / `--routes` / `--commission` / `--writer` / `--daily` / `--scene`）、`check:koma:surface` 全量、`compat.mjs`、四组 TS、1,644 文件边界、584 核心/137 构建/17 应用/29 前端单测、两条 r8 基线及 99/99 受保护文件全通过；多轮检查点最大 35.5 KiB，冷读 folio 4 ms / 加载 36 ms | 正式出征规划、战斗节点与委托拾取、回馆交付、次日记忆与 Live 供应商待验 | 原计划 2E，已由下行调整 |
| 0.6 评审 · 2026-12-28 | 作品 `255affa`、宿主 `4b2aeaf`，更新宿主内核计划、作品接入与问题账本 | 正式宿主套件 161/170，临时副本对齐两份 Lutie 夹具后相关文件 23/23 | 正式夹具、旧包恢复样本和 0.6 功能尚待验收 | 宿主 K0 → K1 |
| K0 · 2026-12-28 | 宿主 `4b2aeaf` 开发工作树，Lutie 0.5.1 联调夹具与原包回退样本 | 基线 170/170。两部作品共 8 份旧库，原宿主、K1 工作树和独立回退环境各通过 8/8。作品 `compat.mjs` 通过 4 个会话和 9 份回放 | 原包、旧库与脚本在接手方法所列本机同级目录 | K1 |
| K1 · 2026-12-28 | 宿主开发工作树，GM 终止工具 `rejected`、`isEpisodeDigest`、执行恢复和工作台审计 | 宿主构建、类型检查、`pnpm test` 189/189 和 `pnpm test:browser` 全流程通过。末次改交格式错误后重挂，两种传输均无额外调用。ABYSSA 原包 `--scene` 47 个检查点、双向汇合、仅记程序事实及完整 Chromium Surface 通过 | 本轮使用 Mock。新 SDK 待发布，作品 `settle_scene` 单条记忆依据和逐幕摘要预检待接入，再做 ISSUE-05 Live 复测 | 宿主 K2 |
| K2、K3 · 2026-12-28 | 宿主开发工作树，受理演区、在场投影与继承、一次性分幕升级、零区计划和单区导演交付 | 构建、类型检查、`pnpm test` 199/199，`pnpm test:browser` 完整重跑通过。旧库升级及原宿主回退各 8/8。ABYSSA 原包 `compat.mjs` 4 会话和 9 份回放、`--scene` 47 个检查点、完整 Chromium Surface 均通过。法庭浏览器双配置验证一条生效交付、真实差分与跳幕 | 新合同在宿主夹具验收，原包仍用 SDK 0.5.22。作品接入和供应商 Live 复测见 2D-Fix | 宿主 K4 |
| K4、K5 · 2026-12-28 | 宿主 `4b2aeaf` 开发工作树，延期跨区结案、`isolated` 执行与 GM / Writer 两个轻量位 | 构建、类型检查、`pnpm test:core` 161/161、`pnpm test:integration` 51/51、`pnpm test` 212/212、`pnpm test:browser` 通过。开发树与原宿主回退环境各 8/8。ABYSSA 原包 `compat.mjs` 4 会话与 9 份回放、`--writer`、`--daily`、`--scene` 47 个检查点和 Chromium Surface 全程通过 | Mock 与本地 HTTP 替身。当前作品 SDK 0.5.22，配套版本、作品新合同与供应商 Live 待验 | SDK 适配与 2D-Fix |
| 2D-Fix · 2026-12-28 | 作品 `255affa` 与宿主 `4b2aeaf` 之上的本地工作树，Stage / SDK 0.6.0 | 旧包和新包兼容回放各 8/8，4 会话 9 手记。Writer 旧稿 8/8，结算改交双传输 6/6。默认账本、Writer、日程、场景、委托、路线、Chromium 全流程及 r8 双基线通过。64 个场景检查点，最大 42,000 B | [复测记录](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#六2d-fix-复测记录) | 玩家试玩并反馈 |
| 闭环勘探 · 2026-12-29 | 作品现有包 `449e8e41c97c`，宿主入口 `9c4401442f16`，SDK 包 `dbf86ca51a21` | Node 26 下宿主 Vitest 全套 212/212，作品 `typecheck:app`、`--writer`、`--daily`、`--scene`、`--commission`、`--routes` 和 Chromium `--daily` 通过。另只读检查实档和离线调用工具 | [ISSUE-18～20](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#七闭环复核) 尚待实施 | 先修日常占槽 |
| 日常与事件入口（原清单第 1、2 步） · 2026-12-29 | 作品包 `25f0668d55d4`，D5 归档推进、日程与巡守准入、现场选择、回场和分段手记 | 构建、两组类型检查、模块边界、应用 101/101、日程、场景、Writer、委托、Chromium `--daily`、旧档 4 会话 9 回放通过。15 个实档会话及次日检查点离线复测见[问题账本](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#七闭环复核) | 本轮用 Mock，巡守验至整备，正式地图与返程待接入 | 2E 正式出征 |
| 2E · 2026-12-29 | 服务端 `1a11e3e2c03b`，出征规划、确认、战斗见闻、当趟拾取与返程 | 默认账本、`--daily`、`--scene`、`--writer`、`--commission`、`--routes`、[远征专项](../../scripts/lib/check-koma-expedition.mjs)、[浏览器实战](../../scripts/lib/check-koma-battle-ui.mjs)两条路线、兼容档 4 会话与 9 手记。四组类型检查、核心 584 项、远征应用 68 项、构建 137 项、22 页入口与模块边界通过 | Live 效果、独立 GM 和长档容量待验 | 从 [04 槽](#2e--正式出征战斗节点拾取)分叉接 2F |
| 2F · 2026-12-29 | 服务端 `ab8460fdeac6`，`deliverCommission`、反馈与结果归档、次日后续和宿主已读范围修复 | `--story` 账本双支、Chromium 从标题跑到第 3 日后续、冷启动分叉读 [05～07 槽](#2f--回馆交付结果次日)通过。`--quick`、`--daily`、`--scene`、`--writer`、`--commission`、`--expedition`、`--routes`、旧档 4 会话 9 手记通过。四组类型检查、22 页入口、模块边界、应用相关 91 项、构建 137 项、宿主 213 项通过 | Mock 功能验收。Live 效果与长档容量待验。内容 28 新档直开巡守，首通、回忆、归队与 Lv.3 由历史入口另验通过 | GM 第一步 |
| GM 第一步 · 2026-12-29 | 宿主 0.6.0 开发树，目录、记忆与静态书目查询、精读续页、GM 证据去重 | 服务端构建、类型检查、Vitest 218/218、Chromium 法庭双配置、旧包 8/8。作品 `--daily`、`--scene` 65 个检查点、`--story`、旧档 4 会话 9 回放通过。[实档基线](#koma-stage-能力与接入顺序) | 宿主夹具和 Mock。作品新工具准入、首锚与 Live 待验 | GM 第二步，再接 2G |
| GM 第二步 · 2026-12-29 | 服务端 `fda5db53687c`，定向查证、首锚精简、主辅书、授权继承与超预算摘要回退 | 宿主 219/219、法庭双配置、旧库 8/8。作品 `--quick`、`--writer`、`--daily`、`--scene`、`--expedition`、`--story`、`--routes`（历史首通、回忆、归队与新返程 Lv.3）、4 会话 9 回放、Chromium 日常和交付通过 | 供应商实报、文风体验待实测 | 2G |
| 2G 复核 · 2026-12-30 | 内容 29，服务端 `ef656014ca67`、日程更新 `4d5a63586d77`，本轮更新计划 | 减法 4/4、日程、Writer、场景、计划出征六格、同版返程交付与次日分叉通过 | 默认快速、教学、委托、交付的旧口径及当前入口差异见[第一批](#第一批--内容-29-玩法与验收) | 先收内容 29，再接自动编排 |
| 2G-A · 2026-12-30 | 内容 29，服务端 `66a171041ea8`，规划与直出、配给、两类日程、散场、骰局退役、Writer 格式与差分 | 四组类型检查、模块边界、专项单测 60/60，[本轮验收及同版 03～07 槽](#第一批--内容-29-玩法与验收)，[54 份原文复核](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#八2g-a-格式与离场) | Mock 功能通过，Live 生成与长档待验 | 2G-B |
| 2G-B · 2026-12-30 | 内容 30，服务端 `30885fa9b017`，日程、动态会面、跨日与 CUT-10 | [同版交接与三日复跑](#第二批--日度编排与恢复) | Live、容量和故障矩阵余项 | 2H |
| 2H · 2026-12-30 | 内容 30，服务端 `244b1ecf87ea`，切支与容量 | [自动验收](#2h--验收与容量) | Live、文风与设备 | 逐项人工复核 |
| 第一章机制 · 2026-12-30 | 内容 31，服务端 `bba737f0f3e5`，独立构建 | [首章资格与返馆](#第一章机制包--内容-31) | 剧本与阈值待定 | 确认首个内容节点 |
| 文档整治 · 2026-12-30 | 入口、玩法、AIRP、首章计划与分版本手册 | [文档审查与手册复核](../audits/2026-12-30-documentation-audit.md) | 双包教学 114 步、战前和战中各 13 节 | G5 真人试教与首趟溶洞 |
| ISSUE-24 查证与记忆复用 · 2026-12-30 | 宿主 `gm-lookup / causality / writer-perspective / working-memory / agent`（已重编 `dist/`），作品内容 30 `a55808f92bf2`、内容 31 `4641715f205a`（`server-entry / SKILL / writer / check-koma-scene`） | 宿主类型检查与 Vitest 220/220，作品 `typecheck:app` 与 `--writer / --daily / --scene / --story / --chapter` 全通过，99/99 受保护文件完好，4 组 Live 同档对照通过（见[问题账本](KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#九gm-查阅与记忆复用)） | 压缩后 `read_record` 实连及 2H 其余 Live / 设备项待验 | 2H 人工 Live 评读与设备验收 |
| 事件分层评审 · 2026-12-31 | [事件分层方案](../design/MAINLINE_SIDEQUEST_AND_EVENT_LAYERING.md)与[首章分计划](CHAPTER_ONE_POLISH_PLAN.md#第一批补充--事件与主线骨架) | 内容 31 `6180e37950ce` 离线分支复核。准备礼、日常跨日、首胜阅读、世界书点亮与首日速通见[评审基线](../design/MAINLINE_SIDEQUEST_AND_EVENT_LAYERING.md#评审基线) | 设计修订，功能待实施 | 第一步先接已有四处剧情，复跑 30／31 |
| 事件 Step 1 · 2026-12-31 | 内容 30 `e58c108d79f6`、31 `0d59ab18bbd0`。主线目标、阅读凭据、日程与头像、剧情授权、日志 | [账本与 Chromium](#第一章后续) 通过。旧版 30 的 04 槽可交付，31 半读分支按已读回放，旧暂缓档可补领一次 | 临时 SQLite 与模型替身。精选重排、诺玛倒地用夹具。真实模型文风与自然节奏待评读 | [Step 2 诺玛突破](../design/MAINLINE_SIDEQUEST_AND_EVENT_LAYERING.md#六分阶段落地顺序) |
| 事件 Step 2 · 2026-12-31 | 30 `07dd04b3f161`、31 `f6aebbcd7a95`。31 新开局使用 `bondVersion: 1` | [诺玛突破与旧档复跑](#第一章后续)，30 的日程、场景、Writer 和药箱交付回归 | 临时 SQLite 与离线模型，实模给分和人物节奏待评读 | Step 3 先接 P1.6～1.8 |
| 事件 Step 3 · 2026-12-31 | 30 `e6c34f0da025`、31 `efbe034899db`。31 新开局使用 `chapterVersion: 1` | [首章内容接入](CHAPTER_ONE_POLISH_PLAN.md#step-3--第一章内容接入)，五人突破、药箱和沙发私答 | 离线模型、宿主账本与 Chromium。声线、节奏和经济待评读 | 首章连续试玩 |

**内容 28 存档复跑说明**　账本专项以同一加载器注册宿主模块，冷读经 `loadApp` 重新装载作品包，确保和正式启动一致地识别 `abyssa-d5-28`。首次核对发现独立导入宿主模块会让内存中的存档线注册表分离，导出的库只能在同一测试环境重挂。已替换为通过正式宿主冷读的 04 槽副本。

**内容 28 浏览器复跑说明**　旧版单场复盘的差分投影曾多出 `zoneId`，宿主已限定为新交付，原样本哈希复核通过。Surface 在第二轮末句完成时，下一句按钮可能被输入框替换。[验收脚本](../../scripts/check-koma-surface.mjs)仅在点击超时且自由输入已经可见时继续，三轮对白、汇合、程序收尾、分叉与手记仍逐项断言。
