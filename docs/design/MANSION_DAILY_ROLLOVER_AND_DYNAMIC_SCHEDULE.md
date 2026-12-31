# 洋馆「每过一日」日度闭环与动态作息设计方案

> **文档状态**　2G-B 接入内容 30，第一章内容 31 沿用。两包各有独立存档线，巡守委托随各自进度开放。
> **编写日期**：2026-12-30  
> **接入进展**　时钟先入账，每个分支每游戏日首次可自由行动时登记自动尝试。GM 落盘后按会面、空闲微调、默认表求站位。GM 主动留白算完成，跳过或失败可在日志补排。天气采用晴、多云、阴、雨，依据存档标识和游戏日复算。实际实现与验收见 [2G-B 交接](../plans/KOMA_STAGE_REMAINING_HANDOFF.md#第二批--日度编排与恢复)。
> **阅读范围**　第一节记录旧包 29 的问题。其余章节包含设计目标，当前执行和恢复以[作品运行链](../architecture/LLM_AND_AIRP.md)与上方交接为准。
>
> **Step 1 已接入**　新日程按 `scheduleVersion: 2` 分别判定当日发布预算、长期在手容量与同相位角色会面。跨日处理与头像优先级见[事件分层 §4.3](MAINLINE_SIDEQUEST_AND_EVENT_LAYERING.md#3-日度预算与入口仲裁)。
> **关联文档**：[项目最高宪法](../ABYSSA_CONSTITUTION.md) · [v2 机制减法定稿](V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md) · [旧事件流设计](../archive/architecture/AIRP_DIRECTOR_AND_EVENT_FLOW.md) · [演区与导演交付架构](../plans/KOMA_STAGE_ZONE_DELIVERY_ARCHITECTURE.md)

---

## 一、内容 29 的作息与排班问题

对照 2G-A 的 `demo-v29` 运行代码，玩家在洋馆日常环里遇到的别扭感并非单一 UI 缺陷，而是由 **5 个结构性死结**共同造成的：

1. **三处重复硬编码，把角色焊死在发条轨迹上并反过来卡死 GM**
   - 角色作息被重复写死在 [residents.ts](../../src/content/gameplay/airp-director/residents.ts)、[locations.ts](../../src/content/gameplay/airp-director/locations.ts) 与前端 [data.ts](../../src/apps/mansion/data.ts) 三处；
   - 核心解析函数 `directorActorLocation()`（[airp-director-rules.ts](../../src/game-core/session/airp-director-rules.ts)）只认 `phase % 4` 查静态表，且 `validateDirectorPlan()` 硬卡 `giverId` 必须在窗口内按静态表走到该房间：
     - **31 处洋馆美术房间报废 19 处**：静态表仅覆盖 12 个地点，导致**中庭壁炉客厅（`hall`）、厨房（`kitchen`）、浴池（`bath`）、武备库（`armory`）**等核心生活空间全数被 `director.location` / `director.window` 驳回，完全无法排戏；
     - **关系圈被静态表强行拆散**：玛丽埃塔（`maid → maid → dining → array`）与艾比希斯（`abyssa → abyssa → terrace → abyssa`）四个时段零重合；勇者小队四人在白昼全员四散隔离在 4 个不同房间，餐厅白昼 0 人。
2. **大地图站位与入场演员割裂（凭空瞬移穿帮）**
   - [offer.ts](../../src/koma-app/offer.ts) 为打破隔离允许 `actorIds` 串门入场，但洋馆大地图（[MansionPage.tsx](../../src/apps/mansion/MansionPage.tsx)）只渲染静态 `actorLocations`。
   - 结果玛丽埃塔大地图上明明站在地下室「女仆长室」，玩家点开二楼露台演戏时她瞬间凭空到场，散场后又瞬间瞬移回地下室，破坏「所见即所演」的空间实感。
3. **「手动进日志点排班」＋「盲刷相位找感叹号」的双重折磨**
   - 每天进入清晨时地图上没有任何事件；玩家必须手动打开日志面板，找到「今日安排」点击「安排今日日程」（[DirectorJournal.tsx](../../src/koma-app/DirectorJournal.tsx)）等待 LLM 完成 `planDay`。
   - 排完后，由于未到发布时段的计划不提前暴露，地图往往依然空空如也——玩家不知道今天有没有戏、在哪个时段，只能机械猛点右上角「推进相位」盲刷 `晨 → 昼 → 昏 → 夜` 碰运气。
   - 若玩家忘了清晨点排班，顺手点到黄昏或夜晚才想起来排，当天前面几个时段直接白费（`fromPhase >= w.phase`）。
4. **v29 减法后，`advance-phase` 退化为空转开关**
   - 砍掉施工读条、农场收菜与按日轮换商店后，点一下 `advance-phase`（[d5-progress.ts](../../src/game-core/session/d5-progress.ts)）在游戏核心几乎只做 `clock + 1`；出征结算自动 `+1` 相位，日常看戏却 `0` 相位，既没有行动点策略取舍，也没有「一天结束去休息」的生活节拍。
5. **盲点推进会在无提示下把未赴约的事件点过期**
   - 事件过期（`reserve / expired / missed`）挂在 [reducer.ts](../../src/game-application/airp-director/reducer.ts) 每次推进相位后的检查里；玩家连当日动静都没直觉感知，连续点几下推进键就可能悄悄点没刚发布的邀约。

---

## 二、核心设计原则（三条铁律）

1. **日度闭环取代手动按钮**：把现有藏在日志里的手动 `planDay` 收编进统一的**「每过一日（结束今日 → 迎来新的一天）」**跨日枢纽；玩家不再需要记得去点「安排今日日程」。
2. **GM 安排优先，程序默认兜底**：彻底反转「硬编码静态表卡死 GM」的从属关系——**有戏时，GM 指定的地点与参演角色直接覆写大地图站位；无戏或离线降级时，程序默认作息表自动兜底**，确保大地图所见与进场演出 100% 一致。
3. **零上班感，绝不回潮数值打卡**：日度强制闭合只做**叙事生命周期收尾、动线刷新与氛围切日**，不引入体力税、每日必做打卡清单、公款扣费或设施耐久损耗。

---

## 三、「每过一日」统一日度枢纽：双层处理清单

玩家在夜间点「结束今日」或夜间远征结算时，由原有命令先提交时钟、战果与生命周期。当天首次可自由行动时，Surface 另行登记一次自动编排。开局、教学返程和恢复使用实际游戏日及剩余相位。调用 GM 期间保留已提交的进度。

```text
玩家确认「结束今日（进入第 N+1 天）」
   │
   ▼
[A 层 · 程序确定性跨日结算 · 0 LLM · 必成功]
   1. 时钟翻转 -> 第 N+1 日 · 清晨 (dawn)
   2. 存量事件清理 (未发布 planned 取消 / 到期转 reserve 或 expired+aftermath)
   3. 主题冷却与 followup 资格刷新 + 商店日期同步
   4. 生成次日环境氛围 (天气) + 装载程序默认作息底表
   │
   ▼
[B 层 · GM 日度编排 · 每分支每天 1 次自动任务，可查证和改交]
   1. 结合昨日实演记忆、未了线索、当日天气、reserve/followup 与可选 patrolTargets
   2. 产出当日 0～2 场事件 (vignette / sortie)
   3. 产出当日动态作息覆盖 (参演角色强制对齐事件房间 + 可选空闲微调)
   4. 产出 1 句不剧透的晨间洋馆动静提示
   │
   ├─ 成功 ──▶ 原子写入次日计划与动态站位，亮出第 N+1 日清晨大地图
   └─ 离线/失败/跳过 ──▶ 保留 A 层结果，按程序默认作息继续，日志可补排
```

### A 层：程序确定性日度结算（0 LLM，同步原子完成）

| 处理项 | 具体动作 | 与现行代码关系 |
| --- | --- | --- |
| **1. 时钟与预算翻转** | `clock` 推进至 `{ day: N + 1, phase: "dawn" }`，当日 `DirectorDayBudget` 首次发布时写入，上限 `1 focus + 1 light`。 | 提案和发布共用 `canScheduleEvent`。待领主线礼物允许日常发布，已接委托次日仅占在手容量。 |
| **2. 前日事件生命周期收尾** | 新规下，过窗未发布的排期结束，普通未开日常跨日翻篇，精选未点开的委托可再排，已接委托保留。 | [日程结算](../../src/game-application/airp-director/reducer.ts)在次日清晨关闭未打开的普通邀约，未开的精选巡守转入 `reserve`。已读后主动暂缓的邀约沿用原发布起算的 4／8 相位。旧档按原规则重放。[复核分支](MAINLINE_SIDEQUEST_AND_EVENT_LAYERING.md#评审基线) |
| **3. 冷却、后续与委托资格刷新** | 依据新相位更新 64 日主题冷却窗口，刷新新达标的 `followup` 资格、`reserve` 可重发池与 `patrolTargets` 候选池。 | 复用 `projectDirectorContext` 现有不变量。 |
| **4. 商店报价日期同步** | 推进 `shop.day` 对齐新日期；严格维持 v29「按通关进度解锁常驻装备」，**不恢复**按日期随机抽货架。 | 复用 [shop-schedule.ts](../../src/game-core/session/shop-schedule.ts)。 |
| **5. 每日氛围底图（轻量天气）** | 基于 `saveId` 与 `day` 确定次日天气（`clear / cloudy / overcast / rain`），同时驱动洋馆大地图光影天气与 GM 排戏语境（消除 [MansionPage.tsx](../../src/apps/mansion/MansionPage.tsx) 中写死的本地 `clear` state）。 | 地图、GM 与 VFS 共用确定性投影，无需另存随机数。 |
| **6. 程序默认作息底表装载** | 装载每位常驻角色的 4 相位默认底图，确保即使当日留白或 LLM 离线，大地图上角色依然有合理去处、不会凭空消失。 | 原静态表降级为 **Fallback 底表**，不再充当硬校验锁。 |

### B 层：GM 日度编排（原手动 `planDay` 纳入跨日枢纽）

把原本藏在日志面板里的手动 `planDay` 合并为跨日过场的第 2 步，GM 通过一次日程任务提交以下结构化结果：

1. **当日事件安排（`entries`）**：`0～2` 场洋馆事件（沿用 v29 极简两形态：`vignette` 与可选 `sortie`，继续禁用 `liaison / household / wait`）。
2. **当日动态动线覆写（`scheduleOverrides`）**：
   - 凡被排入当日某事件的 `actorIds`，**在该事件生效时段内自动覆写站位至该事件 `locationId`**（无需 GM 重复手填）；
   - GM 还可针对无戏时段做轻量氛围微调（例如雨天把艾比希斯黄昏从露台移到壁炉客厅 `hall`，或把玛丽埃塔白昼移至二层主宅）；未填项全部由程序默认底表兜底。
3. **晨间洋馆风向提示（`morningNote`，可选 1 句、20～40 字）**：
   - 面向玩家展示一句**不剧透具体剧情**的生活氛围提示（如「今天海风偏大，主宅里比平时热闹些」「午后温室那头飘着淡淡草药香」），替冰冷的「已登记 2 项安排」提供自然切日感。

> **留白与补排**　GM 提交 `entries: []` 是有效日程，仍可包含空闲微调和晨间提示。无模型、超时、失败、跳过或重挂时仅有尝试记录的，可在日志中「补排今日日程」。跳过先写检查点，再释放等待。迟到结果不能覆盖当前分支的新进度。

---

## 四、动态作息架构：「GM 安排优先 ＋ 程序默认兜底」

### 4.1 站位解析三级优先级

服务端投影大地图 `mansion.actorLocations` 与进场校验 `directorActorLocation()` 统一改为按以下 3 级优先级求值（由高到低）：

| 优先级 | 来源 | 生效规则 |
| --- | --- | --- |
| **1（最高）** | **当日已发布／进行中事件** | 已发布邀约在有效会面时段内全员到场。旧邀约复见让位于已排定的下一场。已登记外出任务释放占位，反馈和交付仅在实际可会面时段占用对应角色。 |
| **2** | **GM 当日作息微调（`scheduleOverrides`）** | 若 GM 在当日编排中显式指定了 `{ actorId, slot, locationId }`，且该位置合法、不冲突，则使用 GM 指定的地点。 |
| **3（兜底）** | **程序默认常驻底表（Fallback）** | 可用演员在无覆盖时使用六人常驻底表，明确缺席的角色保留空位。 |

- **单一数据源**：前端 [MansionPage.tsx](../../src/apps/mansion/MansionPage.tsx) 彻底废除 `character.schedule[phase]` 的本地兜底分叉，大地图纸片人位置 100% 读取服务端按上述 3 级链算出的 `mansion.actorLocations`，彻底根治「人在地下室却凭空瞬移上露台演戏」的穿帮。

### 4.2 校验规则松绑与新边界

废弃旧 [airp-director-rules.ts](../../src/game-core/session/airp-director-rules.ts) 中「`giverId` 必须撞中硬编码作息表」的 `director.window` 死锁，替换为 **3 条贴合生活常识的新校验**：

1. **放开洋馆可演房间白名单**：从原本仅 12 处地点扩展到所有已完成 AVG 背景美术且合乎日常起居的洋馆房间——开放**中庭壁炉客厅（`hall`）、厨房（`kitchen`）、餐厅（`dining`）、浴池（`bath`）、武备库（`armory`）、会客厅（`salon`）、书库（`library`）**等核心空间（仅排除未定稿或非室内热区）。
2. **禁止物理分身**：同一角色（含 `giverId` 与 `actorIds`）在同一相位内不得同时出现在两处不同地点（事件之间、或事件与 `scheduleOverrides` 之间自动去重冲突检测）。
3. **领地边界与生活圈共识**：
   - **硬边界**：队员不得被排入 `abyssa`（魔王私人寝室）或 `array`（地下结界核心）；玛丽埃塔拥有主宅全区权限，随时可随侍 `abyssa` 与 `terrace`；
   - **软引导（延续现行 `SKILL.md`）**：尊重主宅起居圈（艾比希斯单人或搭玛丽埃塔）与勇者小队圈的常态搭配，公共区可自然撞脸，但无实在事由／硬事件联系时不强行把小队拉去围着魔王开趴。

---

## 五、玩家台前交互流（消灭盲刷相位）

配合日度强制闭合节点，洋馆顶部相位栏（[MansionPhaseBar.tsx](../../src/apps/mansion/MansionPhaseBar.tsx)）做三处极简但立竿见影的体验升级：

1. **相位栏「有动静」微光提示（不剧透）**
   - 当日编排落盘后，若白昼或黄昏排有待触发的事件，对应相位菱形上亮起一枚极克制的微光点（**仅表明该时段洋馆里有动静，绝不提前暴露事件标题、角色名或房间**）。
   - 玩家一眼就能看出今天哪几个时段值得逛，彻底结束「关掉日志后一脸茫然、盲刷四个相位」的折磨。
2. **日内无事时段快速推进**
   - 当前相位没有任何未读事件／待交付委托时，允许一键推进到下一个有动静的相位（或直接到「夜」）；若当前相位有已发布但尚未点开的事件，推进时给出温和的一句确认或轻提示，防止误点过期。
3. **「夜」相位收束为明确的「结束今日」日度按钮**
   - 在 `晨 / 昼 / 昏` 时，右侧推进键提示目标时段。已排日采用逐相位提交，每步检查新入口和待交付事项；未排日保留单步。
   - 到了 `夜` 相位，推进键文案与视觉明确变为**「结束今日 · 进入第 N+1 天」**；
   - 点击后先检查当日是否有尚未赴约的已发布事件（若有则弹窗温和提醒一次），确认后进入复用 [MansionTimeLoading.tsx](../../src/apps/mansion/MansionTimeLoading.tsx) 的夜色→晨光切日过场，完成 A 层程序结算 ＋ B 层 GM 次日编排，伴随一句 `morningNote` 直接落入次日清晨。
   - **开局衔接**　自由行动起点或教学完成、跳过之后，由首次可自由行动的实际时段触发。已跨过清晨时，仅编排剩余时段。

## 六、工程落点与验收

`demo-v30` 使用独立的 `abyssa-d5-30` 存档线。D5 日程新增可选 `scheduleOverrides` 和 `morningNote`，宿主检查点保存 `dayAttempt`。天气按存档与日期复算。旧 29 包和原存档线用于回放。

| 阶段 | 施工内容 | 主要触及文件 | 验收标准 |
| --- | --- | --- | --- |
| **Phase 1：日度闭合枢纽（先合流排班）** | 沿用 `advance-phase` 和远征结算提交跨日事实，`beginDayPlan` 登记尝试，`planDay` 提交日程，`skipDayPlan` 跳过。 | `src/koma-app/DailyArrival.tsx`、`src/game-core/session/d5-progress.ts`、`src/koma-app/server-entry.ts`、`src/koma-app/daily.ts`、`src/koma-app/DirectorJournal.tsx`、`src/apps/mansion/MansionPhaseBar.tsx` | 从第 1 日到第 3 日全程零手动点「安排今日日程」即可连贯游玩；无模型或失败时优雅降级留白不卡死。 |
| **Phase 2：动态作息（GM 优先 ＋ 程序兜底）** | 放开可演房间白名单（纳入客厅/厨房等）；废弃 `director.window` 静态表死锁，改用「非分身 + 领地边界」校验；落盘 `scheduleOverrides` 并实现 3 级站位覆写链；前端大地图统一只读服务端 `actorLocations`。 | `src/game-core/contracts/airp-director.ts`、`src/game-core/session/airp-director-rules.ts`、`src/game-application/airp-director/context.ts`、`src/koma-app/offer.ts`、`src/apps/mansion/MansionPage.tsx` | 参演角色大地图站位与进场房间 100% 一致、零瞬移；客厅/厨房等新增场景可正常排戏与渲染。 |
| **Phase 3：日内节奏与氛围补完** | 接入确定性每日天气（联动大地图光影与 GM 语境）、相位栏不剧透微光提示、未赴约跨日温和提醒与 `morningNote` 晨间浮层。 | `src/koma-app/offer.ts`、`src/apps/mansion/MansionPhaseBar.tsx`、`src/apps/mansion/MansionTimeLoading.tsx`、`src/apps/mansion/MansionPage.tsx` | 玩家无需盲点相位找事件；切日具明确生活节拍与自然氛围反馈。 |

---

## 七、明确不做的边界（防膨胀护栏）

为确保本方案严格贴合 [v2 机制减法定稿](V2_MECHANICS_SUBTRACTION_AND_SCOPE_CUT.md)，后续实施时明确**不做**：
- 不在「每过一日」里加回公款拨款、设施施工倒计时、草药收获或商店随机轮换；
- 不增加日内「行动点 / 体力值」惩罚或「一天只能看一场戏」的焦虑限制；
- 不把动态作息做成仿真模拟市民式的每分钟寻路 AI——只要「4 相位粒度下，有戏按 GM 走、无戏按程序兜底、大地图所见即所演」即足够清爽且低成本。
