# 保留的历史来源与归档记录

以下文件中的「当前」「待实施」均按落款日期与原包理解。Koma 0.6 的实施情况见[状态页](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md)，规则见[机制总览](../GAME_SYSTEMS_AND_CONTENT_SPEC.md)与[AIRP 运行链](../architecture/LLM_AND_AIRP.md)。

- [战斗长期设计参考](battle/DESIGN_REFERENCE_LOG.md)：保留体验目标和讨论依据，代码注释仍有引用。数值与未实现形态只属于原设计，当前规则以 [机制总览](../GAME_SYSTEMS_AND_CONTENT_SPEC.md) 为准。
- [「炉边裁席」思路、框架与实机演进归档](design/HEARTH_COUNCIL_ARCHIVE.md)：2026-12-30 正式搁置并归档的独立章末议事玩法探索、原型演进记录（v1 → v2 → 方案 A）与沉淀出的 AI 演区正遗产；现阶段明确不做独立裁席系统，改采纯 AVG 自然对话流。
- [旧 D5 故事稿](design/DEMO_D5_A_STORY_SCRIPT.md)：独特创作原稿，不作为今日完成度或最新角色规则。
- [未决文案副本](exports/README.md)：历史编辑 JSON 仍保留，未自动覆盖正式台词（`scripts/export-tutorial-copy.mjs` 仍使用此目录）。
- [多人骰子解谜](plans/MULTI_ACTOR_DICE_EVENT_RULES_AND_SAVE_CONTRACT.md)按 [CUT-04](../design/V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md) 退出本版范围。早期[六人调度](plans/2026-09-25-airp-household-cast.md)与[奇物接入](plans/2026-09-25-gm-special-appraisal.md)保留实施依据。

## 静态版与旧 AIRP

- [内容 28 机制快照](design/STATIC_GAMEPLAY_28.md) · [公款与设施](design/MANSION_FACILITIES_AND_UPKEEP.md) · [手动生产与补给](design/MANSION_SUPPLY_PRODUCTION.md) · [日期货架](design/SHOP_SCHEDULE.md)
- [旧运行链](architecture/LLM_AND_AIRP.md) · [浏览器连接](architecture/AIRP_CONNECTION_SETTINGS.md) · [后台生成与恢复](architecture/AIRP_FLOW_AND_RECOVERY.md) · [调度设计](architecture/AIRP_DIRECTOR_AND_EVENT_FLOW.md) · [GM 职责](architecture/AIRP_GM_DEMO_SCOPE.md)
- [context21 调整](audits/2026-09-25-airp-dialogue-v21.md) · [GM-S4 联调](audits/2026-09-25-airp-gm-s4.md)。原记录的文学问题保留，当前复评由[打磨计划](../plans/CHAPTER_ONE_POLISH_PLAN.md)跟踪。
- [历史施工记录](audits)还包括退役 `rp-style-lab` 验收与旧发布清理。当前静态发布身份以[台账](../deployment/AIRP_STATIC_HTTPS.md)为准。

历次仓外备份包括 `abyssa-docs-20260925-q29uc52g`、`abyssa-docs-20261002-0hlyytk3`、`abyssa-docs-backup-20261227` 与 `abyssa-docs-20261230-axr_fxtw`。最近一轮的去向与复核见[整治记录](../audits/2026-12-30-documentation-audit.md)。
