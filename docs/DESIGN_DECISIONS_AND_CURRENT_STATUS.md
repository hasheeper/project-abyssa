# ABYSSA 当前状态、有效决策与下一步

2026-12-31 · 1A～1E 与事件 Step 1～3 工作树，基于作品 `2a776cf` 和宿主 `c5aea47`。本页维护已完成范围、限制和优先级。[文档索引](README.md) · [玩法规则](GAME_SYSTEMS_AND_CONTENT_SPEC.md) · [第一章计划](plans/CHAPTER_ONE_POLISH_PLAN.md)

## 1. 当前结论

Koma Stage 与 SDK 均为 0.6.0，规则 4。2H 自动化基底和内容 31 的首通流程已贯通。1A 已修复换场继承与见闻格式，1B 已在内容 30 验证巡守群像授权、战况和前文。1C～1E 已接入选后回应、返馆头像单句、药箱一次结案和首胜铜丝戏。[事件分层方案](design/MAINLINE_SIDEQUEST_AND_EVENT_LAYERING.md)的 Step 1～3 已接入。内容 31 新档可走到幽蓝藏书室，五人有各自的 Lv.2 突破，沙发提供三个可选问题和一次章末发问。

| 作品包 | 已验证 | 适用范围 |
| --- | --- | --- |
| 默认试玩 `abyssa-d5-30` · 服务端 `5d22bbeddedb` | 日程、Writer、场景、无委托直出、带规划出征、返馆交付与暂缓。浏览器已验见闻和收尾半读刷新、交付与次日跟进 | 教学后直开巡守。首通接管、玛丽埃塔归队与 Lv.3 需同版历史入口独立验。04～07 槽配同版包。[2G 记录](plans/KOMA_STAGE_REMAINING_HANDOFF.md#第二批--日度编排与恢复) |
| 第一章机制 `abyssa-d5-31` · 服务端 `9a16dd6d037d` | 两地撤离、团灭、通关，准备礼与第二胜两种顺序，家宴重载、表态、授印、巡守、同伴突破、药箱交接和沙发私答 | 新档两胜并收礼后结束救援、交底开放庄园。授印后可巡守，章末作答后接蕾诺尔序引。[31 记录](plans/KOMA_STAGE_REMAINING_HANDOFF.md#第一章机制包--内容-31) |

两包使用独立数据目录。上表摘要为验收当时的本地服务端前缀。2G-A 对应内容 29，2E、2F 与 GM 两步的初次记录对应内容 28。旧静态版与五次 Alpha 发布另见[历史机制](archive/design/STATIC_GAMEPLAY_28.md)和[发布台账](deployment/AIRP_STATIC_HTTPS.md)。

## 2. 当前重要边界

| 工作线 | 可用范围与待验项 |
| --- | --- |
| 玩法 | 洋馆、远征、商店共用小队资金 G。免费配给、三种付费战备、九件进度装备、单装备槽已接入。第一格与归队取真实收束凭据。31 新档已接沙发私答、授印与独处 Live。黑泥战斗技能待制作。[机制总览](GAME_SYSTEMS_AND_CONTENT_SPEC.md) |
| 导演与日程 | 每日首次自由行动自动安排，可留白、跳过与补排。新排限零行动日常和单目标巡守。待领准备礼可与日常同日出现，跨日已接委托只占在手名额。三张固定卡仍为草稿，艾洛拉旧药箱已作为第一份支线，31 新档归还并归档后另得 300 G（暂定）。[日度编排](design/MANSION_DAILY_ROLLOVER_AND_DYNAMIC_SCHEDULE.md) |
| 模型与记忆 | GM 能按缺证情况检索、精读并调焦。Writer 在摘要召回或部分继承时均可求证同幕缺失的已读原句。自然试玩已见 Writer Lite 独立绑定，长档压缩实连、原生工具和跨章私答待验。[实档复核](plans/KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#十内容-30-自然试玩与原稿回放) |
| 远征叙事 | 巡守起势、目标房战后和可选出口按存活队伍配戏。写手可见本房战况、暂名与外观、同趟共知的已读对白和选择。点选预配回应，自填用隔离 Writer Lite。返馆按本档战果取短句。新档药箱一次交付结案，旧反馈可续读。[战后样本](plans/CHAPTER_ONE_POLISH_PLAN.md#1b-药箱巡守战后样本) |
| 成长与认知 | 31 新档五人满 7 点可突破 Lv.2，每日最多一场。艾比希斯的印记独立保存，第二枚起 Tier 1。仅有 `bondVersion` 的旧 31 档沿用诺玛样本，更早的 31 和内容 30 按返程资格成长。[角色规划](design/CHARACTER_PROGRESSION_AND_ABYSSA_COGNITION.md) |
| 2H 容量与恢复 | 临时 SQLite 通过短档、完整委托、三轮长正文加三趟溶洞、32 个不同进度及跨支迟到消息。模型绑定使用本地替身。更长档案和目标设备需另测。[2H 数据](plans/KOMA_STAGE_REMAINING_HANDOFF.md#2h--验收与容量) |

## 3. 最近收口与证据

证据保留当时的版本和范围，专项通过不累加成整包验收。已完成的历史施工日志（9 月至 10-02）统一归档在 [archive/audits/](archive/README.md)。

| 范围 | 有效入口与边界 |
| --- | --- |
| 12-31 事件 Step 3 | 第二胜救援与交底、庄园后半、表态、授印与序引已接入。复核五人突破、药箱实物与回报、无模型作答、隔日回引和旧档兼容。[首章验收](plans/CHAPTER_ONE_POLISH_PLAN.md#step-3--第一章内容接入) |
| 12-31 事件 Step 2 | 《报销单漏了账》按重点位排期。已验本支经历、跨日挂单、回应后归档、半读重载与重复确认。剧情节奏和给分分布待实机评读。[诺玛样本](plans/CHAPTER_ONE_POLISH_PLAN.md#step-2--诺玛突破样本) |
| 12-31 事件 Step 1 | 主线目标、铜丝阅读证据、日程预算、头像和日志已接入。五人的私史在当前两包仅供 GM 查阅。旧档缺失铜丝阅读凭据时只引用战果。[验收清单](plans/CHAPTER_ONE_POLISH_PLAN.md#第一批补充--事件与主线骨架) |
| 12-31 双包复核 | 首晨、教学、商店对白及诺玛声线已更新，重建两包并核对 20 份打包来源。r8 历史请求逐字一致。旧见闻六稿中五稿原样发布，一稿可重试或跳过。[ISSUE-26](plans/KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#issue-26-远征原稿回放) · [专项结果](plans/KOMA_STAGE_REMAINING_HANDOFF.md#第一章后续) |
| 12-30 第一章与文档 | [打磨顺序](plans/CHAPTER_ONE_POLISH_PLAN.md) · [文档整治](audits/2026-12-30-documentation-audit.md) |
| 12-27 Koma Stage | [架构评审](audits/2026-12-27-koma-stage-migration-review.md) · [阶段验收](audits/2026-12-27-koma-stage-acceptance.md) · [运行与复核](../config/README.md) |
| 12-27 文档整治与解封 | [12-27 文档审计](audits/2026-12-27-documentation-audit.md)：解封复查、修通无 `rg` 链接检查脚本、清零 54 处失效链接、对齐 `alpha.1`–`alpha.5` 状态与台账、图鉴过程目录外存瘦身 |
| 10-03～10-10 Alpha 1–5 发布 | [Alpha 发布审查汇编](audits/2026-10-alpha-releases.md)、[发布台账](deployment/AIRP_STATIC_HTTPS.md)：覆盖版本身份、地图文书改版、记忆与 32 槽 AIRP 副本、原生全屏／手机横屏、设置返回菜单，并明确登记遗留测试失败项 |
| 10-03 项目封存快照 | [封存审查](audits/2026-10-03-project-archive.md)：`archive-2026-10-03` 源码标签、三版静态发布包校验件与零密钥扫描证据 |
| 10-02 图鉴与文档／代码清理 | [图鉴规则与 UI](design/CODEX_PANEL_UI.md)、[10-02 文档审计](audits/2026-10-02-documentation-audit.md)、[冗余审计](archive/audits/code-redundancy-4f6b126.md)、[设置与 RP 样式审计](archive/audits/2026-10-02-settings-rp-style-audit.md) |
| 10-01 洋馆 UI、结算与记忆 | [洋馆 UI](archive/audits/2026-10-01-mansion-ui-pages-release.md)、[结算恢复](archive/audits/2026-10-01-airp-settlement-recovery.md)、[记忆与统一开局](archive/audits/2026-10-01-airp-memory-release.md)、[叙事合同](architecture/MEMORY_NARRATIVE_AND_REPLAY.md)、[记忆 UI](design/MEMORY_PANEL_UI.md) |
| 09-25 安全、文本、GM 与池化 | [安全审计](audits/2026-09-25-release-security.md)、[context21](archive/audits/2026-09-25-airp-dialogue-v21.md)、[GM-S4 联调](archive/audits/2026-09-25-airp-gm-s4.md)、[单次生成审查](audits/2026-09-23-airp-single-generation-logic.md)、[池化恢复](archive/audits/2026-09-25-airp-save-pooling.md) |
| 09-17 性能与动效基线 | [开窗长帧](audits/2026-09-17-mansion-window-performance-followup.md)、[UI 动效 M4](audits/2026-09-17-ui-motion-m4.md) |

### 已知未解决工程／测试债务

- **工程基线**　当前 Stage 与 SDK 均为本地 0.6.0，使用 Node 26。原 Stage 1 验收使用协议 0.5.22。地图专项按动画时间轴检查中间态。全仓结果及重测条件见[验收记录](audits/2026-12-27-koma-stage-acceptance.md)。
- **教学与庄园**　[玩家手册复核](audits/2026-12-30-documentation-audit.md#玩家手册复核)已覆盖两包的战前和战中入口。G5 真人试教待做。旧宅遗物册复用迎宾簿的按钮、演出与日志，需在庄园批次核对。[第一章计划](plans/CHAPTER_ONE_POLISH_PLAN.md#p1-后半与-p2--两趟溶洞到章末)
- **存档与资源**　新包按请求顺序、事实和快照核对进度，仍受 D5 证据增长和 8 MiB 池化校验限制。打包校验运行表情及静帧，本机缺少重生成所需原始 GIF 目录。
- **视觉与运行时待确认**：
  - 图鉴 [sources.json](../src/assets/codex/ai-observations/sources.json) 中 10/14 项 AI 线稿及 10-03 留白微调仍待用户视觉验收；
  - 旧静态版「正文缺少正常结束标记」响应仍需对应调用日志定位；整备首次开窗长帧缺同条件复测；构建有大分块体积提示。

## 4. 下一步顺序

1. **第一章连续试玩**　先看第二胜与交底，再看家宴、表态、授印和章末独处。记录零突破与自然局的日数、触发频率、回引质量及药箱收益。黑泥战斗技能另验。[Step 3 范围](plans/CHAPTER_ONE_POLISH_PLAN.md#step-3--第一章内容接入)
2. **分段人工复核**　按片段反馈定文风、难度、资产与界面。真实模型、G5 教学、地图帧率、整备首开和手机横屏分别登记。[Live 问题单](plans/KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md)
3. **工程交付**　独立包、CI、旧平台引用清理及回退演练按 [Stage 3](plans/KOMA_STAGE_REMAINING_HANDOFF.md#stage-3--退役与交付) 执行。功能取舍以 [v2 机制减法](design/V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md) 为准。
