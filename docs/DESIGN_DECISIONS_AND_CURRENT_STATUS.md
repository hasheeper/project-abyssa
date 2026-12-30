# ABYSSA 当前状态、有效决策与下一步

更新于 2026-12-30，工作树基于 `main @ 255affa`。本页维护已完成范围、限制和优先级。[文档索引](README.md) · [玩法规则](GAME_SYSTEMS_AND_CONTENT_SPEC.md) · [第一章计划](plans/CHAPTER_ONE_POLISH_PLAN.md)

## 1. 当前结论

Koma Stage 与 SDK 均为 0.6.0，规则 4。2H 已完成自动化基底验收，第一章机制已贯通。下一批从内容 31 第一趟溶洞与返馆开始。正式剧情、数值、真人体验与模型实连仍待分批验收。

| 作品包 | 已验证 | 适用范围 |
| --- | --- | --- |
| 默认试玩 `abyssa-d5-30` · 服务端 `244b1ecf87ea` | 2G-B 自动编排、动态站位、宿主 Mock 三日交付和暂缓双分支、Chromium 三日游玩 | 教学后直开巡守。首通接管、玛丽埃塔归队与 Lv.3 需同版历史入口独立验。04～07 槽配同版包。[2G 记录](plans/KOMA_STAGE_REMAINING_HANDOFF.md#第二批--日度编排与恢复) |
| 第一章机制 `abyssa-d5-31` · 服务端 `bba737f0f3e5` | 四起点、教学与进店、两地撤离／团灭／通关、准备礼暂缓、首通读完或跳过、中途恢复、巡守与成长 | 暂按溶洞两胜且收到准备礼开放庄园。沿用《家宴落幕》，正式剧情和成长节奏待定。[31 记录](plans/KOMA_STAGE_REMAINING_HANDOFF.md#第一章机制包--内容-31) |

两包使用独立数据目录。上表摘要为验收当时的本地服务端前缀。2G-A 对应内容 29，2E、2F 与 GM 两步的初次记录对应内容 28。旧静态版与五次 Alpha 发布另见[历史机制](archive/design/STATIC_GAMEPLAY_28.md)和[发布台账](deployment/AIRP_STATIC_HTTPS.md)。

## 2. 当前重要边界

| 工作线 | 可用范围与待验项 |
| --- | --- |
| 玩法 | 洋馆、远征、商店共用小队资金 G。免费配给、三种付费战备、九件进度装备、单装备槽已接入。第一格与归队取真实收束凭据。黑泥骰面、私谈与 Koma Live 待接。[机制总览](GAME_SYSTEMS_AND_CONTENT_SPEC.md) |
| 导演与日程 | 每日首次自由行动自动安排，可留白、跳过与补排。新排限零行动日常和单目标巡守。三张固定卡仍为草稿，已配置巡守目标为艾洛拉旧药箱。[日度编排](design/MANSION_DAILY_ROLLOVER_AND_DYNAMIC_SCHEDULE.md) |
| 模型与记忆 | Lutie 预设、主辅世界书、知情隔离、双串行与自动散场确认已接。格式误拦截历史返回 54/54 通过离线解码。供应商实连、文风、时延和跨章私答待验。[运行链](architecture/LLM_AND_AIRP.md) · [实档复核](plans/KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md#八2g-a-格式与离场) |
| 2H 容量与恢复 | 临时 SQLite 通过短档、完整委托、三轮长正文加三趟溶洞、32 个不同进度及跨支迟到消息。模型绑定使用本地替身。更长档案和目标设备需另测。[2H 数据](plans/KOMA_STAGE_REMAINING_HANDOFF.md#2h--验收与容量) |

## 3. 最近收口与证据

证据保留当时的版本和范围，专项通过不累加成整包验收。已完成的历史施工日志（9 月至 10-02）统一归档在 [archive/audits/](archive/README.md)。

| 范围 | 有效入口与边界 |
| --- | --- |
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

1. **第一批**　从内容 31 的首趟溶洞到第二次出发前，确认准备礼、成长门槛、诺玛缺席和旧币已卖的处理。细化顺序与后续七批统一维护在[第一章与 DEMO 打磨计划](plans/CHAPTER_ONE_POLISH_PLAN.md)。
2. **分段人工复核**　按片段反馈定文风、难度、资产与界面。真实模型、G5 教学、地图帧率、整备首开和手机横屏分别登记。[Live 问题单](plans/KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md)
3. **工程交付**　独立包、CI、旧平台引用清理及回退演练按 [Stage 3](plans/KOMA_STAGE_REMAINING_HANDOFF.md#stage-3--退役与交付) 执行。功能取舍以 [v2 机制减法](design/V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md) 为准。
