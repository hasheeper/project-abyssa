# ABYSSA 文档索引与维护规范

更新：2026-12-27。当前主线为 Koma Stage 作品包。旧静态版正常起点统一使用内容 28，教学完成／跳过后接正式 AIRP；无 LLM 与商店初见调试使用 27。当前线上编号版本为 `v0.1.0-alpha.5`（源码 `6b52618`）。先读当前状态，再按专题查看合同与来源，历史记录只证明写作当时的范围。

## 项目入口

| 文档 | 维护什么 |
| --- | --- |
| [项目 README](../README.md) | 项目介绍、启动、目录与快速入口 |
| [当前状态与下一步](DESIGN_DECISIONS_AND_CURRENT_STATUS.md) | 唯一完成度、已知债务、限制和优先级 |
| [游戏机制总览](GAME_SYSTEMS_AND_CONTENT_SPEC.md) | 当前玩法、经济、掉落、设施、系统页与版本 |
| [运行与构建](../config/README.md) | 命令、端口、入口、产物与工程边界 |
| [发布台账](deployment/AIRP_STATIC_HTTPS.md) | 唯一线上运行源码、部署 ID、清单与验收记录（机器台账见 [game-releases.json](deployment/game-releases.json)） |

## 当前机制与设计合同

| 专题 | 文档 |
| --- | --- |
| 第一章／教学 | [剧情与分工](design/CHAPTER_ONE_AND_TUTORIAL.md) · [规则与恢复](architecture/TUTORIAL_RULES_AND_RECOVERY.md) · [首晨实现](design/FIRST_MORNING_IMPLEMENTATION.md) |
| 记忆 | [视觉与交互](design/MEMORY_PANEL_UI.md) · [事件／幕／切片、来源与回想](architecture/MEMORY_NARRATIVE_AND_REPLAY.md) · [三张原始参考](design/memory-journal-2026-09-30/README.md) |
| 图鉴 | [观察草图、布局与收录存档合同](design/CODEX_PANEL_UI.md) · [设计参考与 AI 线稿来源](design/codex-concept-2026-10-02/README.md)；正式入口与三阶段收录已接入 |
| 经济／商店 | [经济 B 定稿](design/ECONOMY_BASELINE_B.md) · [九件装备](design/SHOP_FIRST_WAVE_ITEMS.md) · [日期货架](design/SHOP_SCHEDULE.md) · [正式首访](archive/audits/2026-09-25-shop-first-visit-alignment.md) |
| 普通远征 | [溶洞路线与美术](design/TIDE_REEF_DUNGEON.md) · [正式掉落表](design/ORDINARY_DUNGEON_DROPS.md) · [庄园设计来源](design/OLD_MANOR_DESIGN.md) |
| 洋馆 | [设施与修缮](design/MANSION_FACILITIES_AND_UPKEEP.md) · [原材料与补给](design/MANSION_SUPPLY_PRODUCTION.md) · [材质处理](design/MANSION_MATERIAL_PASS.md) |
| AIRP | [运行链与权限](architecture/LLM_AND_AIRP.md) · [连接设置](architecture/AIRP_CONNECTION_SETTINGS.md) · [生成／侧栏／阅读恢复](architecture/AIRP_FLOW_AND_RECOVERY.md) |
| GM 架构 | [事件流设计](architecture/AIRP_DIRECTOR_AND_EVENT_FLOW.md) · [最小职责](architecture/AIRP_GM_DEMO_SCOPE.md) · [运行指导原文](../st/setting/airp_household_guidance.md)（历史接入记录见 [六人调度与双库](archive/plans/2026-09-25-airp-household-cast.md)） |
| AIRP 奇物 | 现行规则见 [机制总览](GAME_SYSTEMS_AND_CONTENT_SPEC.md#73-出售鉴定与首访) 与 [运行链](architecture/LLM_AND_AIRP.md#2-当前正式闭环)；历史实施与验证见 [奇物计划](archive/plans/2026-09-25-gm-special-appraisal.md) · [接入验证](archive/audits/2026-09-25-gm-special-appraisal.md) |
| 演出／美术 | [AVG JSON](design/AVG_JSON_AND_GENERATION_CONTRACT.md) · [情绪词](design/AVG_EMOTION_CUE_CONTRACT.md) · [战斗交接](design/BATTLE_AVG_SCENE_HANDOFF.md) · [敌方舞台](design/ENEMY_STAGE_INTEGRATION.md) · [素材命名](design/ART_ASSET_NAMING_CONTRACT.md) |
| 发布与审查 | [安全审计](audits/2026-09-25-release-security.md) · [静态发布台账](deployment/AIRP_STATIC_HTTPS.md) · [Alpha 1–5 发布审查汇编](audits/2026-10-alpha-releases.md) · [2026-10-03 封存审查](audits/2026-10-03-project-archive.md) |
| Koma Stage 迁移中 | [迁移规格](plans/KOMA_STAGE_MIGRATION_PLAN.md) · [架构评审](audits/2026-12-27-koma-stage-migration-review.md) · [Stage 0 / 1 验收记录](audits/2026-12-27-koma-stage-acceptance.md) · [Stage 2 / 3 执行交接](plans/KOMA_STAGE_REMAINING_HANDOFF.md) |
| 独立待实施方案 | [多人骰子事件](plans/MULTI_ACTOR_DICE_EVENT_RULES_AND_SAVE_CONTRACT.md) |

## 作者来源、运行输入与冻结资料

- [世界与角色](../st/setting)、[人物声音指南](design/DEMO_DIALOGUE_VOICE_GUIDE.md)、[玩家行为边界](design/NON_LLM_PLAYER_AGENCY_CONTRACT.md)。后两份由生成代码直接导入并校验摘要。
- 序幕：[中文原稿](design/PROLOGUE_SCREENPLAY_SOURCE_ZH.md)、[当前分屏](design/PROLOGUE_SCREENPLAY.md)、[CG 方向原文](design/PROLOGUE_CG_DIRECTION_SOURCE_V1.md)、[接线说明](design/PROLOGUE_CG_IMPLEMENTATION.md)。
- 首晨与章一：[09-12 首晨定稿](design/FIRST_MORNING_SCREENPLAY_SOURCE_2026_09_12.md)、[09-15 章一定稿](design/CHAPTER_ONE_SCREENPLAY_SOURCE_2026_09_15.md)由测试核对；[早期首晨](design/FIRST_MORNING_SCREENPLAY_SOURCE.md)和[出发原稿](design/FIRST_MORNING_DEPARTURE_SOURCE.md)保留跨仓来源。
- [r8 冻结基线](baselines/airp-style-r8/README.md)：预设、请求、响应、中文样本及失败原样保留，文风暂定认可不等于剧情／协议通过。
- [双语实验提示词](plans/2026-09-23-airp-bilingual-performance-prompt.md)仍由实验脚本读取，原字节保留供复现，不代表正式方案。
- [洋馆 AVG 背景批次清单](art/mansion-avg-batch-v1.json)由 `scripts/prepare-mansion-avg-art.py` 读取，用于核对 31 处地点背景来源。
- [素材库与授权](../src/assets/README.md)、[退潮黑礁](../src/assets/battle/tide-reef/README.md)、[旧庄园](../src/assets/battle/old-manor/README.md)及各图标授权说明。
- [Slice & Dice 道具研究](design/SLICE_AND_DICE_ITEM_DESIGN_REFERENCE.md)、[动效研究](design/UI_MOTION_INDUSTRY_REFERENCE.md)及根目录 `references/`（复古 RPG 界面 HTML 与图片视觉参考，不参与运行或打包）。

## 维护规则

1. **一项事实一个维护位置。** 完成度与待办写状态页，玩法写机制合同，视觉／交互写设计合同，部署写发布台账；其他入口保留摘要与链接。
2. **现行、提案、历史明确分开。** 当前合同按真实代码更新，保持正序结构（不在文首逆序堆叠多轮微调导致前后打架）；未实施方案注明提案；历史记录保留当时日期、内容版本、测试条件和失败，不追改成今天的结果。
3. **计划完成后收敛。** `plans/` 放实施中的分期计划、待实施提案或受脚本绑定的输入；完成的施工规则并入稳定专题后移入 `archive/plans/`。
4. **审计分层留存。** `audits/` 仅保留仍有未关闭问题、安全／封存基线、阶段汇编或受冻结文档引用的记录；已完成的历史施工日志下沉至 `archive/audits/`；咨询调用流水、原型代码、淘汰试生成图与逐帧截图放 `dist/reports/` 或仓外备份。
5. **参考图保留原件与来源。** 正式设计保留必要参考与脚本强校验原图，重复交付包、ZIP 和过程废稿不反复入库；不能用概念文字冒充作者原文或真实玩家事实。
6. **来源与消费者受保护。** 整理前检查代码／测试／脚本（含 `.py`）消费者及受保护文档的出链。运行输入、原稿、授权和冻结基线不因日期旧删除。
7. **移出前可追溯。** 移出活跃目录的原件先做仓外备份并记录逐文件 SHA-256 与去向；活跃目录不留第二份过时实现。
8. **验收按范围表达。** 文档变化检查 `node scripts/check-doc-links.mjs` 与受保护来源 SHA；运行输入变化另跑对应校验。构建、定向测试、真人体验、模型质量及线上部署各自记录。

## 历史与文档整治记录

- 活跃 [audits/](audits) 证据由 [状态页](DESIGN_DECISIONS_AND_CURRENT_STATUS.md#3-最近收口与证据) 索引；已完成的历史实施日志与旧仓验收位于 [archive/](archive/README.md)。
- 历史文档整治：2026-09-25（仓外备份 `abyssa-docs-20260925-q29uc52g`）、2026-10-02（仓外备份 `abyssa-docs-20261002-0hlyytk3`，见 [10-02 文档审计](audits/2026-10-02-documentation-audit.md)）、2026-12-27（仓外备份 `abyssa-docs-backup-20261227`，见 [12-27 文档审计](audits/2026-12-27-documentation-audit.md)）。外部备份与忽略报告不参与运行或发布。

## 工程维护入口

[core](../src/game-core/README.md) · [application](../src/game-application/README.md) · [runtime](../src/game-runtime/README.md) · [client](../src/game-client/README.md) · [battle](../src/apps/battle/DEVELOPMENT_GUIDE.md) · [共享 UI](../src/shared/README.md) · [Stage](../src/shared/stage/README.md) · [动效](../src/shared/ui/motion/README.md) · [加载／切场](../src/shared/loading/README.md)。

文档变更后运行 `node scripts/check-doc-links.mjs`。整理目录不改剧情、模型输入、存档或素材授权。
