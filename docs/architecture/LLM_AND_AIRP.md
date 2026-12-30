# Koma Stage 0.6 · AIRP 运行链与权限

适用内容 30 和 31。作品负责玩法、在场授权和叙事素材。宿主管理供应商、模型路由、执行、SQLite 账本、记忆和恢复。作品界面持有临时交互状态。[作品入口](../../src/koma-app/server-entry.ts) · [宿主适配](../../src/koma-app/runtime.ts) · [工程配置](../../config/README.md)

## 1. 模型与资料

- **程序**根据当前存档决定时钟、出征资格、物品、报价、战斗、成长和授印。GM 的提议须通过对应的规则校验后才入账。
- **GM**编排日程，按需查证人物、记忆、世界书与玩法状态，定下场景在场者和可用事实，交给 Writer 演绎。日常职责以[作品导演手册](../../src/koma-app/SKILL.md)为准。
- **Writer**按获准材料与 Lutie 移植预设输出正文、差分和候选。解析层兼容成对和自闭合选择标签，保留原文与候选顺序。角色在场、专属差分和实际已读位置仍需校验。[预设](../../src/koma-app/writer-preset.ts) · [解析](../../src/koma-app/writer.ts)
- **模型中心**在宿主设置 GM、Writer 与各自 Lite。GM Lite 和 Writer Lite 可独立绑定，空位按宿主规则回落。战斗见闻使用隔离的轻量写手任务，结果按对应节点一次回流。宿主支持的能力与作品已启用的任务见[能力对照](../plans/KOMA_STAGE_REMAINING_HANDOFF.md#koma-stage-能力与接入顺序)。
- **素材**由作品构建器从作者资料派生主辅世界书、预设与来源摘要。`r8` 保留历史对照，当前在场投影与点亮条件由作品控制。[构建输入](../../scripts/lib/koma-assets.mjs) · [世界书](../../src/koma-app/lore.ts) · [状态查询](../../src/koma-app/vfs.ts)

## 2. 当前正式闭环

| 玩家操作 | 调用与提交边界 |
| --- | --- |
| 每日第一次自由行动 | 通过 `beginDayPlan` 登记当日尝试，`planDay` 安排剩余时段。每天 0～2 场，重点和轻量各至多一场。GM 接收最近 24 条排戏记录和 64 日主题冷却。主动留白算完成，失败或跳过时可从日志补排。会面优先于空闲微调与默认站位。 |
| 接触人物 | `enterScene` 建立单一激活子区，`openScene` 由 GM 查证、补场记和点亮世界书后委派 Writer。 |
| 选择或自由输入 | `respondScene` 对确定的普通点选走 `direct_writer`，需查证的选择与自由输入走 `agent`。`readScene` 提交实际已读进度。 |
| 离场 | `leaveScene` 后由宿主调度 `submitSceneSettlement` 分幕整理，界面自动确认。整理期间显示进度并暂停时间与出征。恢复时可回场或选择 `localSceneSettlement` 仅记程序事实。 |
| 出征 | 无本趟目标时直接进入确定性玩法。匹配已登记目标时，作品冻结队伍、补给、种子与目标，GM 在授权槽位规划见闻与奇物。确认计划后出发。 |
| 返馆 | 程序核对终局、持有实例和交付资格。商店用实例既有身份与报价鉴定。明确交付或暂缓各自留痕，后续按下次合法日程处理。 |

新排与候补支持零行动日常或单目标巡守委托。固定导演卡须经作者审定。内容 31 的准备礼、参战者成长和庄园收束属于确定性剧情。巡守委托须在实际获得资格后进入编排，已排当天按原日程走。[日程](../../src/koma-app/daily.ts) · [出征](../../src/koma-app/expedition.ts) · [结算](../../src/koma-app/settlement.ts) · [路线和成长](../GAME_SYSTEMS_AND_CONTENT_SPEC.md)

## 3. 知情与恢复

GM 可通过 `inspect_state`、`query_memories`、`read_lore` 等按需查证。Writer 使用当前演区的在场者、授权场记、已启用词条与已读范围。换场后重新投影。玛丽埃塔的旧庄园往事要求真实 `chapterClaim` 与本人独处。历史精读按来源、知情人与阅读游标裁切。章末沙发私答的跨章原文回引列入[打磨计划](../plans/CHAPTER_ONE_POLISH_PLAN.md)。

宿主通过检查点恢复活动场景、阅读进度和待结算状态。切支后只接纳当前分支有效的进度和回包。仅记程序事实时保留已读证据和已发生的操作。记忆页按事件、幕、切片提供只读回想。[记忆投影](MEMORY_NARRATIVE_AND_REPLAY.md) · [2H 恢复专项](../plans/KOMA_STAGE_REMAINING_HANDOFF.md#2h--验收与容量)

## 4. 验证与历史

构建和专项命令见[工程配置](../../config/README.md)。功能、Mock 和离线回放证据见[执行交接](../plans/KOMA_STAGE_REMAINING_HANDOFF.md)。实连时核对工具协议、模型角色、用量、缓存、时延、失败类型及文学体验，记录到[Live 问题单](../plans/KOMA_STAGE_LIVE_PLAYTEST_ISSUES.md)。

内容 28 的浏览器连接、三槽调用、中文封装和后台任务见[旧静态版运行链](../archive/architecture/LLM_AND_AIRP.md)。
