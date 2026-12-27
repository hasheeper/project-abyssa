# Koma Stage 迁移 · Stage 0 / 1 验收记录

2026-12-27，ABYSSA 工作树基于 `4e19e08`。对照 [v1.2 计划](../plans/KOMA_STAGE_MIGRATION_PLAN.md)、[架构评审](2026-12-27-koma-stage-migration-review.md)和 [Koma Stage 0.5.0 / 4b2aeaf](https://github.com/hasheeper/koma-stage/tree/4b2aeaf61ce88d93d601df1fef17911f8c746023)。本页记录本次复核条件和证据，优先级见[状态页](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md)。

**Stage 0 按计划退出条件通过，Stage 1 确定性玩法与真实宿主专项通过。** 内容 28 的四个正式起点沿用巡守准入。首通至 Lv.3 由同版本历史起点独立验证。普通远征以通过校验的测试计划验收，玩家从正式入口生成计划依赖 Stage 2。

## Stage 0 · 工程与输入基线

| 检查 | 结果与解释 |
| --- | --- |
| 工具链与依赖 | Node 26.8.2、npm 11.19.1，`npm ci` 成功。随仓协议包 `@koma/protocol` 0.5.22 由锁文件校验 |
| `npm run check:baseline` | 修复弹窗焦点后完整复跑，退出码 0。四组类型、22 个入口和 1,632 个源文件的模块边界通过。Vitest 467 个文件通过、2 个跳过，3,313 项通过、7 项因缺外部样本跳过、0 失败 |
| `npm run test:build`、`npm run check:core:import` | 单独运行及完整基线均通过 137 项构建合同、124 个兼容导出和 5 次无头远征 |
| `node scripts/check-airp-style-baseline.mjs`、`node scripts/check-airp-low-r8.mjs` | r8 源文件完整，59 项中启用 34 项，旧编译器消息逐字节一致，模型调用为零。原样本两处双语错误仍保留 |
| `npm run check:koma` 的输入核验 | 校验 19 个日度设定来源及缇比独立材料的 SHA-256，内容 28 Catalog 摘要为 `0da4d991f84bd129d6bf12cc254caaa4790d73e8a715ef4046bb64ca2a584e25` |
| `npm run test:smoke -- --project=game tests/smoke/map-motion.spec.ts` | 5/5。冷启动软件渲染曾只采到 2–3 帧，改为在实际 CSS 动画上按 60 Hz 寻址，断言中间值、时序、遮罩与先后关系，另查两档尺寸、系统及手动减弱动效。实际绘制帧率仍须在目标设备测量 |
| `npm run emotes:check` | 本机缺少 `~/Downloads/emo` 原始 GIF 目录，重生成比对未通过。打包时单独核对 15 个运行态 APNG 的清单字节数和每个对应静帧 |
| 文档链接与文档导出测试 | `node scripts/check-doc-links.mjs` 通过，`node --test scripts/documentation.test.mjs` 通过 7/7 |

原始入口检查把单文档壳误计为实验页依赖。现由共享路由识别壳文件名，保留原有入口边界。菜单恢复为每页 8 槽的断言，读档切到存档时保留玩家已选的空槽。补足 reduced motion 的媒体查询替身，允许结算后合法的图鉴反馈。历史内容 10、11、16、19 的测试保留原版本显式恢复路径，同时检查默认新档为 28。内容 5 延续至 6 时，存档目录同时确认来源、时钟与首晨场景。跨日检查同时确认商店日历、余额与库存。小队资金的交易另验初始 500,000 G 公款全额保留。

Node 26 的 Web Storage 全局变量遮蔽 jsdom 的每窗口存储，造成旧版标题和槽位测试在初始化时出错。Vitest 子进程使用 `--no-experimental-webstorage`，让 jsdom 提供隔离的测试存储。标题、档案、槽位和菜单两组专项复跑 49/49、34/34。作品包的无存储约束由真实宿主浏览器专项独立验证。

修复过程中，首轮完整 Vitest 执行覆盖 469 个文件，22 个文件中共 91 项失败，另有一次工作进程的 `onTaskUpdate` 超时。多数发生在 Node 26 的存储初始化，另有旧版断言、菜单切换选槽和重演耗时。逐项复核时还更新了设置页三个页脚控件、地图内边框的伪元素、海报立牌与人物肖像的资产引用检查。外部样本条件控制的 7 项包括旧 AIRP 内容 8 与池化远征实档 5 项，以及旧浏览器付费记录和私有归档恢复 2 项。

再次完整复核时，上述 22 个文件均已通过。剩余 1 项确认弹窗偶发失败。旧弹窗的下一帧焦点恢复可能把新弹窗已选中的确认键重置到取消键。补充连续卸载、挂载的回归测试，先复现失焦，再限制旧回调仅在焦点落到新弹窗外时执行兜底。确认与通用弹窗专项 16/16 通过，重新构建后的真实 Surface 通过。[焦点处理](../../src/shared/ui/primitives/useModalPresentation.ts) · [回归用例](../../src/shared/ui/patterns/ConfirmationDialog.test.tsx)

开局和交易测试一度超时。注册表现在仅复用验证器自身深冻结的内容，D5 完整读档先做结构和容量校验。复用历史前缀须校对请求、事实、身份与规则，宿主对对象键排序时还会核对完整规范化值。同一序号的不同分支各自校验。[目录验证](../../src/game-core/contracts/d5-validation.ts) · [注册表](../../src/game-runtime/catalogs.ts) · [D5 证据校验](../../src/game-application/versions/d5-validate.ts)

## Stage 1 · 作品包与确定性验收

`npm run build:koma` 输出 `dist-koma/abyssa.koma-app/`。清单使用 `appId=abyssa`、`saveLine=abyssa-d5-28`、`release=0.1.0-alpha.5`、协议与视图版本 1。版本号取自仓库作品元数据。本次为本地验收构建。启动环境和浏览器可执行文件参数见[工程配置](../../config/README.md)。

- Vite 构建 React 表面与单文件 Node ESM，公开目录为 `web`。编译检查禁用旧存储、Service Worker、后台任务与模型直连接口，打包字体授权、角色、表情、24 张可见洋馆图层、合成底图与图层清单。仅加载内容 28 注册表，保留它引用的作者材料和共用定义。[构建器](../../scripts/build-koma.mjs)
- `start` 创建干净档案，`play` 复用原 D5 校验器和同步 reducer，`dice` 使用独立筹码、服务端随机数和暗骰遮罩。`projectView` 给出当前业务快照、展示所需的成长事实及查询结果，手记详情按当前检查点和条目 ID 读取。[规则入口](../../src/koma-app/server-entry.ts) · [Surface](../../src/koma-app/surface.tsx)
- 宿主独占业务状态。整备草稿、奖励提示、切幕和显示偏好仅驻内存。刷新由宿主恢复，读槽切支重新挂载。32 槽按宿主会话分配，首写传 null，后续携带最新 version，默认分叉，原地读取需再次确认。[连接](../../src/koma-app/runtime.ts) · [槽位](../../src/koma-app/Slots.tsx)
- 当前保留 D5 快照、事实、撤回依据和有序请求 ID，按事实分组重建 commits。旧的 8 MiB 池化上限仍参与校验。每个状态动作都会写入完整检查点，长档需同时观察单个状态和累计占用。

### 宿主加载与 SQLite

产物含 1,078 个文件，按文件字节合计 152.49 MiB。服务端 SHA-256 为 `e5fa33bac4b4b7a13affa76a3b5ecfcc8ef7c2b2c7b5d44fe95bf9be034aadb5`。在相邻宿主执行 `pnpm exec tsx tests/release.ts ../project-abyssa/dist-koma/abyssa.koma-app`，生产依赖、宿主三包和 ABYSSA 共 5,039 个文件通过原生二进制检查。宿主自身 18 个文件、119 项测试通过。

`npm run check:koma` 调用真实 Stage 加载器和 Ledger，使用独立临时 SQLite。序幕 17 个镜头标识、首晨 120 节点、完整教学、跳过奖励与商店首访分别按正式起点执行。覆盖姓名、手记目录与原文分离、无计划拒绝、32 槽首写、覆盖、注记、删除、版本过期、同请求重放、切支拒绝旧请求、原位读档和关库重开。交易检查资金增减，工程覆盖厨房升级及收取，另验装备装卸、跨周至第 9 日、骰局两轮下注、锁骰、结算与弃牌。[账本脚本](../../scripts/check-koma.mjs)

**本轮账本验收通过。** 教学在第 114 步结算，单个检查点 166,697 字节。进入商店首访后存档分叉，选择 A，鉴定与出售合计净增 2,202 G，再读鉴定前存档还原余额与首访状态。同一 D5 序号伪造余额会在投影视图与执行命令时被拒绝。缺失请求 ID 的存档在结构检查时即被拒绝。

| 同一次本机采样 | 实测 |
| --- | ---: |
| 教学至商店首访的检查点数 | 185 |
| 上述检查点的 stateJson 合计 | 26,574,652 字节 |
| 单个 stateJson 最大值 | 271,272 字节 |
| 首访开场同点分叉 | 120 ms |
| 售出后重新载入鉴定前分支 | 3,143 ms |
| 32 个不同教学进度，最慢一次保存 | 25 ms |
| 新模块首次列目录 / 再次列目录 | 27 ms / 26 ms |
| 新模块实际分叉读取第 32 槽，核对 head 和完整快照 | 2,628 ms |

**32 槽的性能回归**　同一检查点占满 32 槽时检查通过。换成不同进度，旧实现每次列目录都重演所有存档，第 20 槽写入用时 14.44 秒，列目录 15.63 秒。缓存只能改善热读，首次读取仍耗时 24.70 秒。宿主的 `ui.folio` 超时为 12 秒。

每次列目录由宿主核对不可变检查点的 SHA-256，作品校验存档结构、内容身份、请求与序号、时钟和场景摘要。实际切入存档、执行玩法和读取手记时调用原 D5 校验器，重新核对业务事实。[检查点转换](../../src/koma-app/checkpoint.ts) · [宿主 Ledger](https://github.com/hasheeper/koma-stage/blob/4b2aeaf/packages/server/src/ledger.ts)

脚本从真实教学每三步取一份检查点，逐槽写入，核对 32 个不同的检查点 ID 与 D5 序号。冷读在同一进程重新加载服务端模块，SQLite 连接保持打开。关库重开另测。本次各项均低于超时阈值。此前两轮同流程的售出后恢复分别用时 7,035 和 9,412 ms，最慢保存分别为 99 和 182 ms，冷读目录分别为 100 和 59 ms。各项计时均有同机并发测试。Stage 2 应优先复测长篇动态正文的冷读与累计容量，尤其是已接近 12 秒的历史分支恢复。

### 普通路线与首通的独立对照

按用户 2026-12-27 的决定，本轮保留内容 28 的准入。`npm run check:koma -- --routes` 使用同一套正式校验器接纳测试生成的计划。前段以相同请求 ID 比较原 D5 和产物的 head、snapshot，模型节点由测试夹具完成生成、阅读和结算，剩余操作走打包后的服务端。正式表面仍要求合法计划。

| 起点 | 核验路径 | 边界 |
| --- | --- | --- |
| 统一开局，内容 28 | 庄园巡守团灭（44 步）、潮声溶洞撤离（103 步）、入账与图鉴 | 完成或跳过教学后可巡守，首通关闭，庄园接管凭据为空，回忆战入口关闭 |
| 历史开局，内容 28 | 庄园五层首通（226 步），结算后挂入真实 Ledger，验证回忆战失败、同种子重试、旧尝试号拒绝、锁骰存档、分叉读档、战斗撤回、胜利归队、准备礼和尤斯缇丝 Lv.2。再次巡守第三层撤离（104 步）后实际领取 Lv.3 | 测试用同版本早期开局命令，省略 `openingFlowVersion`。仅用规则产生接管凭据，作品未提供第五起点或旧档导入 |

**两次出征的已读记录**　第二次巡守后，宿主把对象键按字典序写回，原逻辑按节点表的键遍历，导致领取成长时已读正文的顺序与历史交接证据不符。现按原有 GM 任务数组的出征顺序查找节点，逐段验证来源、原文、知情范围及阅读进度。反转节点表键序后，两趟的已读投影仍逐项一致。领取 Lv.2 后复用同一首通结果申请 Lv.3 被拒绝，宿主检查点未前进。新一趟合格巡守返程的凭据获准，实际发放 Lv.3。[已读证据校验](../../src/game-application/airp-game/gm-share.ts) · [旅程对照与回归](../../scripts/check-koma.mjs)

合格巡守返程可触发普通队员 Lv.2 和准备礼。实际接管是玛丽埃塔回忆及 Lv.3 的前置，玛丽埃塔亲征还要求完成回忆归队。若后续恢复新档首通，需要单独处理规则版本、计划入口和既有检查点的重放。[开局条件](../../src/game-core/session/game-start.ts) · [路线判断](../../src/game-core/session/ordinary-expeditions.ts) · [成长与回忆](../../src/game-core/session/d5-progress.ts)

### 真实 Surface

`npm run check:koma:surface` 启动宿主大厅及作品服务，使用 Playwright Chromium 检查 iframe。测试对作品禁用 localStorage、sessionStorage、IndexedDB、Cache Storage、Service Worker，记录页面异常、资源错误及外部请求。宿主自身的布局偏好和 HTTP 缓存属于宿主管理范围。本机使用已有 Chromium headless shell 1234，通过 `ABYSSA_BROWSER_EXECUTABLE` 指定。[浏览器脚本](../../scripts/check-koma-surface.mjs)

四起点与姓名均从标题点击进入。菜单验证首槽创建、覆盖和删除，切到第 4 页保存第 32 槽，写入注记，分叉读取并展开手记原文。刷新及全新上下文继续同一会话，菜单轮盘进入府邸、角色、商店、地图，键盘选择小码头后进入骰局并验证弃牌重进。在商店购买药水后小队资金从 4,400 G 降为 4,140 G，刷新后再次核对余额，原地读取第 32 槽后恢复为 4,400 G。部分返回和独立设置页通过 hash 定位。教学恢复核对战斗版本与正文。设置实际唤起供应商面板，Stage 0.5.0 的 `openModelSettings` 依赖 `capabilities.inspector`，抽屉快捷键另验。

## 后续边界

- Stage 2 负责 GM 日度与出征、Writer/Fast、变量视角、世界书、r8 原生预设、单激活场景与分幕。模型中心入口和离线计划夹具仅覆盖当前接缝。后续需验证 Mock 全链与 Live 文风。
- Stage 3 处理浏览器旧实现和静态发布工具的物理退役。旧静态版本仍供对照，用户的旧浏览器档案继续归原版本管理。
- 目标设备的性能、真人逐屏试玩、图鉴视觉签收和长篇动态正文下的存档增长均需另验。
