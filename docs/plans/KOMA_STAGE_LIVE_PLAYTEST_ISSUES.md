# Koma Stage 迁移 Live 实测问题与复核记录

第一至五节保留首次实测与当时方案，第六至八节记录修复和复核。[第九节](#九gm-查阅与记忆复用)记录记忆查证对照，[第十节](#十内容-30-自然试玩与原稿回放)记录后续真实使用与未覆盖的失败。待实连项按[2H 交接](KOMA_STAGE_REMAINING_HANDOFF.md#2h--验收与容量)核对，文学样本按[打磨计划](CHAPTER_ONE_POLISH_PLAN.md)逐场评读。

> **2026-12-28 复核**　首次 Live 使用 Stage 0.5.0、SDK 0.5.22、ABYSSA 2D 包（服务端 SHA-256 前缀 `a94c18cf`）。以 `../abyssa-stage-data/stage.sqlite` 的执行、尝试、工具事件和模型请求为证。重放诊断使用副本。
>
> **2026-12-29 复核**　首次 Live 的原始口径见下文。单场修正与后续试玩见[第六节](#六2d-fix-复测记录)，跨日阻塞、回查与用量见[闭环复核](#七闭环复核)。施工顺序见[闭环与基础能力清单](KOMA_STAGE_REMAINING_HANDOFF.md#闭环与基础能力清单)。

> **2026-12-30 复核**　[第八节](#八2g-a-格式与离场)记录 16 次格式误拦截、整理中推进与 54 份实档原文的离线复核。

> **本轮范围**　宿主 `../koma-stage/docs/kernel-0.6-plan.md` 已登记 K0～K5 的开发树验收。作品按 [2D-Fix 六步计划](KOMA_STAGE_REMAINING_HANDOFF.md#2d-fix) 复测已有洋馆场景。以下保留首次 Live 证据，复测在第六节追加。99 份作者原件与冻结基线只读。

---

## 一、优先级总览

| 编号 | 优先级 | 类别 | 问题摘要 | 当前状态 |
| --- | --- | --- | --- | --- |
| `ISSUE-01` | **P0** | 文风与篇幅 | Writer 预设被削平，回复极短（3–4 行 / 96–228 字），出现选项复读与 AI 套话 | 首次修订后仍复现，现已移入 Lutie 原文并验证实发结构，待玩家复测 |
| `ISSUE-02` | **P0** | GM 导演质量 | `SKILL.md` 过薄、简报仅 3 个写死枚举，`direct_writer` 写死 `{ focus: "request" }` 强扭日常戏 | 简报与直写分流已验，待玩家评读 |
| `ISSUE-03` | **P0** | 双语解析 | 7 次直写续谈中 3 次成功、3 次双语尾标点误判、1 次取消 | 三份旧失败稿均解码通过 |
| `ISSUE-04` | **P0** | 执行归属 | 无楼层阅读提交后，运行中、失败和取消行可能出现在主流。重抽另受 head 约束 | 阅读后重试、取消、重连与重抽权限通过 |
| `ISSUE-05` | **P0** | 事后结算 | 同一执行三次尝试均缺记忆依据，前两份提案另有摘要超限 | 双传输改交、再次拒绝、取消及分支验证通过 |
| `ISSUE-06` | **P0** | 入口断链 | 日志面板“前往邀约 / 继续邀约”仍调用已移除的 2C 旧命令 `performOffer` / `readOffer` | 两类日志入口及恢复通过 |
| `ISSUE-07` | **P1** | 工作台可观测性 | 缺失 Koma Stage Workbench `inspector` 中文词表导出 | 词表、实际差分与跳幕通过 |
| `ISSUE-08` | **P2（后排序）** | 前端复用欠债 | Koma 覆盖层多处手写内联样式块与简陋控件，未复用原 ABYSSA 的成熟 ADV / 引导 / 日志组件 | 后排序专项返工 |
| `ISSUE-09` | **P0** | 来源定位 | 多事件共用路径，单场需保留正确的来源和已读范围 | 事件索引与单场回锚已验，跨区留后续 |
| `ISSUE-10` | **P0** | 导演交付 | 日程缺展示摘要，结算展示与单张卡片绑定 | 日程、留白、单场与程序收尾通过 |
| `ISSUE-11` | **P0** | 上下文 | 第二会话前三个 GM 请求输入合计 37,013 tokens，7 次续谈均重复注入历史 | [同档回放](#gm-第二步同档回放)已验精简与去重，新增供应商用量待补 |
| `ISSUE-12` | **P0** | 模型与工作台 | 旧 Fast 兼容、实际角色与用量核对 | [实档](#十内容-30-自然试玩与原稿回放)已见独立 Writer Lite，空绑回落与 GM Lite 仍需实连 |
| `ISSUE-13` | **P0** | 群像认知 | 全局近期候选存在跨角色风险，实际 Writer 请求需按来源复核 | 换人、同席、再见与未读隔离通过 |
| `ISSUE-14～16` | 单场修正 | 演出与日程 | 旁白、纯简中、多人差分、自由卡、导演构思与增量装配 | 详见第六节，当前作品包 `449e8e41c97c` |
| `ISSUE-17` | 体验 | 多人日常 | 冲突总落在让凯尔评理，长椅场出现争宠 | 随外部事实与第一章切片复测 |
| `ISSUE-18` | **P0** | 跨日 | 已归档小品继续占用轻量与重点名额 | 已修复，实档副本与新档两日回归通过 |
| `ISSUE-19` | **P0** | 委托 | 正式候选、工具准入、Mock 样本与地图入口错位 | 已验主动交付、暂缓与次日后续 |
| `ISSUE-20` | **P1** | 勘探 | GM 精读可取回整份演出值 | 本地 0.6.0 已按阅读游标修复，半读、压缩、分叉通过 |
| `ISSUE-21` | **P0** | 续谈 | 成对选项被判缺少回应 | [2G-A](#八2g-a-格式与离场) 兼容两种写法，核对选项原文 |
| `ISSUE-22` | **P0** | 离场 | 艾洛拉专属差分 `>_<` 在 D5 阅读入账时报错 | 当前包半读离场、落盘、重挂通过 |
| `ISSUE-23` | **P1** | 散场 | 后台整理期间还能点推进 | 整理提示保持可见，时间与出征入口联动 |
| `ISSUE-24` | **P1** | 旧事求证 | 已收摘要后，求证漏掉同幕已读原句 | 摘要路径已修复，[同档实连](#九gm-查阅与记忆复用)通过。继承部分原文另见 ISSUE-25 |
| `ISSUE-25` | **P1** | 换场继承 | 继承一轮原文会把同幕其余轮次从求证候选中一并移除 | 1A 已修复，[真实检查点离线复核](#issue-25-部分继承后的同幕求证)通过 |
| `ISSUE-26` | **P1** | 远征见闻 | 凯尔对白、单个选项头与畸形角色标记 | 1A [六稿复跑](#issue-26-远征原稿回放)通过五稿，歧义稿可重试或跳过 |

---

## 二、单场 P0 问题明细

### `ISSUE-01` Writer 预设被削平：回复极短、文风平淡、选项复读与 AI 套话

- **Live 实测证据**（`abyssa-stage-data/stage.sqlite` 全部 5 次成功 Writer 输出）：
  - `e8060bec`（艾洛拉首轮）：4 行，合计 **228 字**；
  - `2b7798b0`（艾洛拉续谈）：3 行，合计 **96 字**；
  - `1b503933`（柯萝萝《杯沿的一点热气》首轮）：3 行，合计 **188 字**；
  - `3ef3cab2`（柯萝萝第 2 轮）：3 行，合计 **148 字**；
  - `91419047`（柯萝萝第 3 轮）：3 行，合计 **139 字**。
  - **选项复读与套话**：柯萝萝第 1 轮已有 `问她杯子里喝的是什么`，第 2 轮重复给出完全相同的 `问她杯子里喝的是什么`；且艾洛拉与柯萝萝两场都反复出现典型 AI 套话选项（`提醒她天快黑了早点回去` / `叮嘱她天黑前早点回屋` / `提醒她天快黑了，别吹太久凉风`）。
- **代码根因**：
  1. [koma-assets.mjs](../../scripts/lib/koma-assets.mjs#L103-L149) 将 `r8` 转为 `abyssa-r8` 时，把 `main`、`jailbreak`、`enhanceDefinitions` 和三段节奏模块转交其他环节处理。构建器仍传入 `data.assistant_prefill`，复测需检查展开后的实际消息、开场节奏和尾锚。
  2. [prose-v1.ts](../../src/game-application/airp-low/prose-v1.ts#L31-L36) 的 `elasticProseLength()` 写着“不设固定字数或自然段数；仅需承接态度、简短补充或收尾时简短完成”，未给最低演出饱满度、分幕节奏与尾锚约束；
  3. [writer.ts](../../src/koma-app/writer.ts#L118-L212) 未携带“上一轮已给选项避重”与“上轮表情状态提醒（只写变化）”，也无 `placement: { kind: 'user_suffix' }` 末尾强锚定与两步思维链。
- **整改方向（从 `../project-lutie` 本地化搬运）**：
  - 参照 `../project-lutie/src/llm/preset.ts` 与 `../project-lutie/src/koma-app/text-pipeline.ts`，在 `src/koma-app/` 为 ABYSSA 重建分层 Writer 预设：
    - `identity`（互动视觉小说主笔，非 AI 助手）
    - `<core_features>`（面向玩家融于叙事、松紧随戏、人物主动取舍留给玩家、扎根事实边界、护栏归护栏创作归创作）
    - `<fiction_style>` + `<Writing_style>`（单框 1–2 句清透，但每轮按戏拆成饱满多幕——例如开场 6–10 幕、续谈 5–8 幕——将环境、动作、停顿、神情变化与对白来回演足，杜绝 2–3 行草率收场）
    - `<anti_cliche>`（合并 Lutie 去 AI 腔守则与 ABYSSA 既有的角色连贯、不刻板化、前现代知识边界、玩家主权红线）
    - `expRule` + 六人表情差分准则 + 上轮表情状态提醒 + `上一轮已给出的选项` 避重
    - 置于 `user_suffix` 的分模式 `<depth_anchor>` 与两步思维链（法语 `<think>` + 中文 `<planning>` 废案排除 / 本轮推进 / 选项与双语校准）。

---

### `ISSUE-02` GM 导演手册过薄、简报信息量不足，且 `direct_writer` 写死 `{ focus: "request" }`

- **Live 实测证据**：
  - 柯萝萝日常小品《杯沿的一点热气》本身没有任何委托请求，但在第 2、3 轮点击续谈选项时，发给 Writer 的 `gm_notes` 全部只有 21 个字：`把当事人的具体请求说清楚，停在玩家表态前。`
  - 开场轮 GM 调用 `run_writer` 时，也只能传递 `{ focus: "situation" }` 这种空泛枚举，无法给出具体起手画面、现场站位或排掉平庸废案。
- **代码根因**：
  1. [SKILL.md](../../src/koma-app/SKILL.md)（共 26 行）仅有机械流程，缺乏导演审美底线、防复读规则与场中诊断策略；
  2. [offer.ts](../../src/koma-app/offer.ts#L121-L135) 将 `assignment.brief` 写死为 `{ focus: "situation" | "request" | "motivation" }` 三选一枚举；
  3. [server-entry.ts](../../src/koma-app/server-entry.ts#L942-L957) 在 `respondScene` 走 `direct_writer` 通道时硬编码了 `brief: { focus: "request" }`。
- **整改方向（从 `../project-lutie` 本地化搬运）**：
  - 参照 `../project-lutie/src/koma-app/SKILL.md` 与 `../project-lutie/src/koma-app/director.ts`，重写 [SKILL.md](../../src/koma-app/SKILL.md) 为《守望者之崖 · 洋馆导演运行手册》（开场不复读底线、抓眼前具体小事、双轨分工、`Observe → Critique → Brief`、`Diagnose → Intervene or Pass`、事后实证结算）；
  - 升级 `assignment.brief` 为结构化简报：
    - `writersRoom` 仅供 GM 构思与宿主审计。作品通过 `agent.projectBrief` 白名单投影公开内容，核查最终 Writer 请求与修复请求。
    - `focus`（1 句眼前具体起手小事）；
    - `direction`（80–120 字直白现场事实：站位、眼前小事、在场角色起手动作，不替 Writer 写心理或编排脚本）；
    - `tone`（1–2 个气氛短词）与可选 `gmSuggestClose`。
  - `direct_writer` 用 `brief: null` 顺承已读历史与玩家选择。同步适配 `assignment` 和 `projectWriter` 对空简报的处理，旧工具调用仍能恢复。

---

### `ISSUE-03` 双语台词校验过死误杀正常输出 + 缺失思维链清洗与修复兜底

- **Live 实测证据**：
  - 共 7 次 `direct_writer` 续谈，3 次成功，1 次取消（`bc0242b5`），**3 次因双语校验失败**（`bf48e737`、`1bd3689f`、`f3214e7f`），错误均为 `台词须包含日文和同一引号内的中文译文。`
  - 实际查看这 3 轮模型原文，内容和双语结构完全完整，唯一“违规”只是句末标点落在了右括号外部、右引号内部，例如：
    - `「ホットミルクに、蜂蜜とシナモンをたっぷり入れてもらったやつだよ。ほら、いい匂いでしょ（是加了满满蜂蜜和肉桂的热牛奶哦。呐，闻起来很香吧）。」`
    - `「ありがとうございます、yota。……（谢谢你，yota。……）。」`
- **代码根因**：
  1. [creative-output.ts](../../src/game-application/airp-generation/creative-output.ts#L26-L27) 严格判断 `text.endsWith("）」")`，只要 `）` 与 `」` 之间多了一个 `。/！/？/……` 就直接判错；
  2. [writer.ts](../../src/koma-app/writer.ts#L78-L97) 未对这类无害双语标点偏差或半角括号 `()` 做规范化处理，也尚未具备剥离 `<think>` / `<planning>` 的清洗逻辑（搬入两步思维链后必须支持）；
  3. [writer.ts](../../src/koma-app/writer.ts#L172-L185) 的 `repairSource` 仅处理 `<cue ...>` 漏闭合斜杠，遇到这类可安全归整的排版微差时返回 `[]`，直接把整轮生成杀掉。
- **离线复核**　以上三份失败稿仅将 `）。」` 归整为 `。）」` 后，正式解码器均通过，分别得到 3、4、3 行和各 3 个选项。
- **整改方向**
  - 固定原始稿及预期说话人、差分、选项做回归。缺译文、错角色、越权选项和歧义括号仍拒绝。
  - 在 [writer.ts](../../src/koma-app/writer.ts) 中移植 `../project-lutie/src/koma-app/text-pipeline.ts` 的 `clean()` 逻辑，干净剥离 `<think>` / `<planning>`（完整原文保留在 Stage 审计中）；
  - 在 Koma Writer 解码层宽容接住 `「日文（中文）。」`、`「日文（中文）！」`、`「日文（中文）？」` 及半角括号 `()` 等常见排版滑点，把尾标点妥善并入译文引号内，同时不改动受保护/历史核心契约的严苛语义边界；
  - 补强 `repairSource` 对缺失换行/轻度闭合错误的受控修复覆盖。

---

### `ISSUE-04` 阅读后执行行脱离演区，重抽受当前 head 限制

- **现象**　在活跃演区读完后点续谈，执行先出现在主 GM 流。失败或取消时该行留在区外（`bf48e737 / bc0242b5 / 1bd3689f / f3214e7f`）。上个已读楼层的重抽按钮同时不可用。
- **归属**　[readScene](../../src/koma-app/server-entry.ts#L764) 是 `stateOnlyActions`，可产生无楼层检查点。0.5 由楼层索引推断阅读后的演区，易丢失归属。K2 已在 `running.data.zone` 记录源检查点的活动区，成功后以 `facts.zone` 为准。法庭夹具通过失败、取消、重连、旧行补读、分叉与重抽权限测试，仍需在 ABYSSA 实际阅读流程内复测。
- **重抽**　同文件第 206 行要求动作允许、执行成功、楼层仍为 head。[现有用例](../../scripts/lib/check-koma-scene.mjs#L218)覆盖开场成功后可重抽、阅读提交后拒绝。历史结果从分叉查看。保留真实阅读、暂停和离场的宿主凭据，断线恢复不得把未读尾句算入记忆。句内动画可驻内存。

---

### `ISSUE-05` 事后结算缺记忆依据，摘要另有数据库上限

**原始失败**　柯萝萝《杯沿的一点热气》散场结算 `df7f0858` 是同一执行的三次尝试。`seq=5/12/19` 分别对应三次 `settle_scene`，每次首次调用即因 `Variable change is missing its matching memory record` 终止。`maxSteps: 2` 是每次尝试的生成预算。

1. **记忆覆盖**　好感变更引用 `turn:2:line:0`、`turn:2:line:1`、`turn:3:line:2` 与 `decision:leave`。两条记忆合并仍缺 `turn:2:line:1`。[守门器](../../src/game-core/session/airp-settlement.ts#L247)要求每项变更至少有一条记忆完整覆盖全部依据。仅在诊断副本补足单条覆盖后，三份提案均通过作品校验。正式提案须由 GM 根据真实证据改交，程序不得补造依据。
2. **落库边界**　[工具 Schema](../../src/koma-app/settlement.ts#L56)与 [D5 解析](../../src/game-application/airp-director/parse.ts#L116)接受 300 字，宿主 `packages/server/src/database.ts` 第 106 行要求 `length(trim(digest)) BETWEEN 1 AND 25`。三份提案各两幕，长度分别为 31/32、31/31、21/23。同结构内存 SQLite 复核，前两份会被拒。此处是通过作品校验后才会触发的第二个问题。[仅记程序事实](../../src/koma-app/settlement.ts#L520)拼接标题与决定，也要保证上限。
3. **反馈路径**　宿主 `agent.ts` 与 `text-tools.ts` 对执行异常直接失败。K1 已用法庭作品验收 `GameTool.execute` 返回 `{ rejected: { code, path, message } }` 后的有限改交。ABYSSA 原包仍按旧合同抛错。升级 SDK 后在 `settle_scene` 内将可纠正的记忆依据缺失和摘要越界转成字段反馈，用 `@koma/protocol/state-vfs` 的 `isEpisodeDigest` 预检每幕。授权失败、陈旧请求与程序异常继续失败。ISSUE-05 待作品适配和 Live 复测。

**验收**　[导演手册](../../src/koma-app/SKILL.md)、工具说明和作品预检同时给出单条覆盖、`grantId`、缺失依据与摘要限制。共用现行规则校验，历史记录仍按原合同读取。原生与文本工具均覆盖拒绝后改交、再次拒绝、预算用尽、反馈后恢复。摘要复测空白、25 和 26 字符及仅记程序事实。双向汇合只发放一次，失败和取消无部分入账。

---

### `ISSUE-06` 日志面板邀约入口仍调用已删除的 2C 旧动作名

- **代码证据**：
  - [DirectorJournal.tsx](../../src/koma-app/DirectorJournal.tsx#L109-L116) 与 [DirectorJournal.tsx](../../src/koma-app/DirectorJournal.tsx#L138-L145) 中，点击日志里的“前往邀约”或“继续邀约”仍派发 `sendHostedCommand("performOffer", ...)` 和 `sendHostedCommand("readOffer", ...)`；
  - 这两个 2C 动作名已在 Stage 2D 从 [server-entry.ts](../../src/koma-app/server-entry.ts) 移除并替换为 `enterScene` + `openScene`（`enterAndOpenScene`）与 `readScene`。
- **实际后果**：玩家从日志（Journal）点击打开或恢复邀约会直接失败。
- **整改方向**：统一复用 `enterAndOpenScene` 与 `readScene`（或与 [MansionPort.tsx](../../src/koma-app/MansionPort.tsx#L63-L79) 的 `openCharacterEvent` 共用同一套入口逻辑）。

---

## 三、P1 问题明细（随 P0 同批收口）

### `ISSUE-07` 缺失 Koma Stage Workbench `inspector` 词表导出

- **现状**：[server-entry.ts](../../src/koma-app/server-entry.ts) 尚未导出 `inspector` 配置，Workbench 中标题、说话人、工具名、预设名、动作过滤均处于降级默认状态。
- **整改方向**：参照 `../project-lutie/src/koma-app/inspector.ts` 新增 `src/koma-app/inspector.ts` 并从 `server-entry.ts` 导出，补齐《守望者之崖》标题、6 名常驻角色 + 旁白说话人名称、全部 GM 工具与动作中文标签、以及 `uiDensity` / 流事件过滤清单。

---

## 四、P2 问题明细（非紧急，后排序专项返工）

### `ISSUE-08` 前端覆盖层“糊弄”：未复用原 ABYSSA 成熟 UI 组件

- **核心问题**：Stage 2C / 2D 为求跑通，在 `src/koma-app/` 中手写了多处硬编码暗色内联样式块和简陋浮层，没有复用 ABYSSA 原有已打磨好的 ADV 过渡层、引导页与日志组件，视觉割裂、布局挡画面、交互不统一。
- **具体欠债清单（逐文件对照）**：
  1. **事后结算弹窗 / 加载遮罩 / Turn-0 待开场弹窗**（[MansionOfferOverlay.tsx](../../src/koma-app/MansionOfferOverlay.tsx#L31-L128)）：
     - 现状：三处全都是硬编码 `style={{ border: "1px solid #537b7b", background: "#142024", ... }}` 的简陋纯色黑框；
     - 应复用：原 [DirectGenerationScene.tsx](../../src/game-client/airp-generation/DirectGenerationScene.tsx)、[GenerationFlow.tsx](../../src/game-client/airp-generation/GenerationFlow.tsx)、[FlowGuide.tsx](../../src/shared/ui/patterns/flow/FlowGuide.tsx) 与 [FlowReadingSurface.tsx](../../src/game-client/airp-generation/FlowReadingSurface.tsx)（保留洋馆房间底图、溶解入场动效、焦点锁与既有视觉规范）。
  2. **自由输入框与 `suggestClose` 提示条**（[MansionOfferOverlay.tsx](../../src/koma-app/MansionOfferOverlay.tsx#L275-L353)）：
     - 现状：`position: fixed; top: 16px` 生硬悬在 `AirpReading` 最上方，用原生 `<input>` + 内联 `<button>` 压挡标题/画面区域；
     - 应复用：融入 `AirpReading` / `StoryReading` 既有的底部交互区或专用样式层，采用统一 CSS tokens 与 `RpgHexButton` / 既有表单组件，不遮挡舞台。
  3. **正式决定按钮（接下委托 / 暂缓 / 这次不接）**（[MansionOfferOverlay.tsx](../../src/koma-app/MansionOfferOverlay.tsx#L227-L269)）：
     - 现状：四个操作（`收起`、`接下委托`、`暂缓`、`这次不接`）全部挤进右上角 `ReadingTool` 工具栏，且**四个按钮共用同一个快进图标 `forwardIcon`**（`fast-forward-button.svg`）；
     - 应复用：对照原 [DirectorScene.tsx](../../src/game-client/airp-director/DirectorScene.tsx#L53-L99) 的信息层级，清晰区分“阅读控制工具”与“任务决定入口 / 阶段反馈页”。
  4. **日志中的“今日安排”面板**（[DirectorJournal.tsx](../../src/koma-app/DirectorJournal.tsx#L39-L54)）：
     - 现状：手写 `<section className="hosted-day-schedule">` + 裸 `<p>` + `RpgHexButton`；
     - 应复用：原 [DirectorDayLauncher.tsx](../../src/game-client/airp-director/DirectorDayLauncher.tsx#L1-L26) 使用的 `JournalStatus`、`JournalDock`、`JournalButton`（`src/game-client/JournalPrimitives.tsx`）。

---

## 五、0.6 提案与验收依据

通用能力按宿主计划分步验证。接入字段、两层导航、折叠和事件链检索的体验目标见[演区与导演交付方案](KOMA_STAGE_ZONE_DELIVERY_ARCHITECTURE.md)。

### `ISSUE-09` 同一事件跨区时的来源与归档

- **现状**　邀约、接单、战斗拾取、回馆、确认交付可能跨天穿插日常。[当前集合路径](../../src/koma-app/vfs.ts#L288)与每路径最多两幕召回配合时，多事件会争用相同额度。宿主 `causality.ts` 的 `sceneFloors` 只定位最近一区。`episodes` 现有 `UNIQUE(checkpointId,startTurn)` 与 `UNIQUE(checkpointId,sourceEpisodeId)` 在同次归档里遇到两个区都从第 1 轮或使用同名幕时发生冲突，已在内存库复现。
- **K2 / K4**　演区保持平坦单激活，`weight` 控制展示，`threadId` 导航。K2 已迁移知情字段并为两个唯一键增加 `zoneId`，保留全局 `episodeId`。K4 已按冻结的 `facts.bundle.scope` 逐区回锚、归因和归档。使用同名幕、穿插无关事件、压缩、第二幕写入失败、重复结案、分叉及旧库重启验证原子性和兼容。
- **作品**　`/events/<eventId>` 负责精准索引，`/commissions/active` 保留概览。接单、消耗、拾取与确认即时提交。`defer` 释放活动位，`bundleKey` 选择待结来源，结案冻结明确的关闭凭据。过期或放弃由本支显式收尾。跨区汇合仅应用新增授权。

### `ISSUE-10` 日程与总结缺少独立展示

- **现状**　`planDay` 成功后只见 `已propose_day_plan >`。[日程提交](../../src/koma-app/server-entry.ts#L656-L661)缺可读摘要，旧 `zones.ts` 将单场结算归入子区卡。
- **K3 / K4**　宿主已用零区计划与法庭单区结案验证 `facts.delivery`。ABYSSA 须给日度计划和 `settle_scene` 接入 `DirectorDelivery`。作品从已提交事实给出标题、条目和跳转来源。宿主核对引用并在汇合后只发布一次生效结果。确认先到、GM 先到、重启、分叉和旧 `facts.recap` 均须可读。跨区使用 `facts.delivery.scope.kind = bundle`，跳转项明确 `zoneId + episodeId`。

### `ISSUE-11` GM 输入计量与 Writer 重复注入

- **GM 请求**　第二会话前 3 个 GM 请求 `planDay → openScene → submitSceneSettlement` 实际输入分别为 8,397、11,803、16,813 tokens，累计 37,013，其中缓存命中 16,094。15,538 是首次结算上下文的估算值。后续逐请求记录实发估算、供应商用量和缓存。35K～50K 压缩水位与节省 60% 的设想待长档测量。
- **Writer 请求**　7 次续谈中，每句历史都至少注入两次。[正文历史](../../src/koma-app/writer.ts#L116)与 [VFS 角色关系](../../src/koma-app/vfs.ts)同时包含本场已读句。按来源区分本场原文、关系概况和归档往事。对最终 `writer_request.messages` 做逐句计数，并复核未选建议与未读原文。
- **作品与 K5**　[旧阶段合同](../../src/game-application/airp-director/contracts.ts#L103)、[应用规则](../../src/game-application/airp-director/reducer.ts#L36-L50)和[上下文](../../src/game-application/airp-director/context.ts#L44-L82)按真实玩法边界合并演出，保留独立决定与奖励凭据。先量静态字典和重复证据，再核实短任务 `executionScope: 'isolated'` 的最终投影。宿主双传输夹具已验证 `gm_turns`、`timeline.sources` 无 GM 楼层回填、`read_record`、压缩和重放。作品仍须核对 `projectIsolated`、`mainResult` 与作者预设的实发内容。

### `ISSUE-12` 模型角色与副线工作台

- **旧版对照**　首次 Live 对应 `gm / writer / fast` 三槽配置。0.6 开发树的四槽路由已由宿主验证。
- **K5**　主线固定 `gm`，独立短任务可用 `gm_lite`，轻写作与格式修复可用 `writer_lite`。轻量位留空回落对应主位，保留旧 `slots.fast`、`profiles.fast` 与预设引用。本地已验证新旧绑定并存、换绑、Mock、故障与恢复。作品 Live 需按实际请求核对角色、输入、输出与缓存。
- **2E 专项**　真实战斗中的见闻通过 `direct_writer / isolated / lite` 生成，核对派发记录、Writer 调用和节点 `isolatedResult`。在请求重放后，主线只收到一次已选回应，跳过分支保留零条回应。独立 GM 和 Live 用量待验。[账本断言](../../scripts/lib/check-koma-expedition.mjs)
- **展示**　主区与单层演区提供回溯，副轨按 `trackId` 归组。先核验主线只获得一次授权结果和独立任务审计可见，双轨动效、连续折叠与跨日筛选后排。

### `ISSUE-13` 群像的跨角色召回风险

- **风险与证据**　宿主 0.5 的 `episodes` 缺少知情者，`recallEpisodes` 的近期候选按全局 `recency <= 2` 产生，可能误取缺席者私聊或遗漏隔日再见角色。当前 [projectWriter](../../src/koma-app/server-entry.ts#L1032) 未使用 `recent`，9 次 `writer_request` 的 `historyRecall` 均为 0。本批样本未证实跨角色泄漏。
- **K2**　宿主已核对实发请求、查证重写、场记、世界书、跨支隔离和已读原文。作品仍须实现 `agent.audience / projectBrief / readBlocks` 和来源标记。`knownBy` 依据来源授权，`"*"` 仅表示明确公开。`audience` 取 Writer 当前扮演的 NPC，凯尔单列。先过滤本支、本周目与授权，再算近期、路径和 Lens 命中。覆盖换人后的 `deck_only`、场记、世界书、求证与重写。启用隔离的旧档无法还原知情者时，仅供 GM 审计。
- **作品**　沿用扁平自然语言与「在场共知 / 各人已知」。以凯尔与甲私聊后切乙、甲乙同场、甲隔日回归、无名单和兄弟支为例，检查实际请求。对多人保密的原文须获全场授权。镜头外保留叙事留白。

---

## 六、2D-Fix 复测记录

按[六步计划](KOMA_STAGE_REMAINING_HANDOFF.md#2d-fix)逐项追加证据。每条写明问题编号、版本与包摘要、复现动作、模型角色及工具传输、执行标识、预期与实测、证据位置和结论。区分离线回放、浏览器 Mock、供应商 Live 与真人评读。涉及调用时附请求输入、输出、缓存和重试次数。

### 2026-12-28 玩家复测后修正 · ISSUE-01、02

玩家反馈文风仍像旧版。首版 `f32e3e68a78f` 的《杯沿的一点热气》开场 `64c92ec4`、点选续谈 `848e59a8` 分别为 3 框 176 字、3 框 170 字，均出现「问她杯子里喝的是什么」。开场 GM 走 `text_compat`，输入 / 输出 / 缓存读取为 12714 / 654 / 6805，两次 Writer 分别为 12118 / 253 / 0、11980 / 254 / 0。查 `model_start.messages` 发现 r8 的「原三段结构保留」仍排在当轮输入后，续谈避重提示缺少候选原文。

按玩家要求直接移植 `project-lutie@4bfc0c4` 的 `src/llm/preset.ts` 与 `src/koma-app/text-pipeline.ts` 普通场景写法。对照[洋馆预设](../../src/koma-app/writer-preset.ts)，主笔身份和白描逐字一致，创作宪章、视觉小说节奏和防八股合计 6 处局部替换。按原版「幕数随戏伸缩」执行，前文举例的框数仅供观察。沿用 `abyssa-r8` 绑定与旧档，原 59 项来源映射留在装配清单。当前 15 节点按静态文风与协议、现场、历史、当轮输入、临时场记、尾锚、两步校准的顺序编译。

作品服务端 `7723be6041c0`。在临时 SQLite 副本用上述两份 `running.expectedCheckpointId` 分叉，回填原 GM 委派与 Writer 原稿，核对新 `model_start.messages`。旧三段约束已移除，续谈携带上轮神情和两条未选候选，各一次。未选项仅作当轮避重，求证时随 `writerView` 可见，排除在已读历史及结算证据外。两次原稿的发布值一致，新增供应商调用 0 次。新稿表现由玩家评读。

### 2026-12-28 首版本地功能复验

作品基于 `255affa`，宿主基于 `4b2aeaf`。同一作品包使用内容 28、规则 4、`appId=abyssa`、`saveLine=abyssa-d5-28`。最低宿主、配套 Stage 和 SDK 均为 0.6.0。功能复测使用本地 Mock、临时 SQLite 和只读的旧执行数据。真实供应商复测、用量和演出效果由玩家试玩后反馈。

| 构建对象 | SHA-256 |
| --- | --- |
| 宿主 `packages/server/dist/main.js` | `9c4401442f1666229b9dc8ab6e8af406358c2b37bb8316e409116871cb6131e6` |
| SDK `vendor/koma-protocol-0.6.0.tgz` | `dbf86ca51a215bef0d27ce420d8a186401ae3ba1d8d340d0f6f94fc4e41b8d13` |
| 作品 `dist-koma/abyssa.koma-app/server/index.mjs` | `f32e3e68a78f61a9343d0ea67f31ad7eb978db60d4fca411b0629ccdcbfcc0a0` |

| 验收范围 | 问题编号 | 功能结果及证据 |
| --- | --- | --- |
| 入场、解码与恢复 | 03、04、06 | [浏览器](../../scripts/check-koma-surface.mjs)重复点日志开场、洋馆与日志交叉恢复、刷新后读到同一轮。另以现有绷带清点轻事件在临时宿主点击非委托日志入口，安排与开场合计 2 次 GM、1 次 Writer，恢复零调用。[解码](../../scripts/check-koma.mjs)拒绝缺译、歧义、缺结束、越权差分和改写正文。无楼层阅读之后失败、重挂、取消、重试、重抽限制与分叉均通过 |
| 结算与交付 | 05、07、10 | [场景专项](../../scripts/lib/check-koma-scene.mjs)验证单条依据、空白及 25/26 码点、长标题程序收尾、好感上限、分幕引文、两种先后顺序、重启与分支。GM 草稿确认沿用原楼层，改选程序收尾只展示本支生效交付。工作台点开日程和复盘、核对真实关系差分并跳回对应场景 |
| 认知与来源 | 09、11、13 | [日程专项](../../scripts/lib/check-koma-daily.mjs)和场景专项检查最终消息。换柯萝萝后艾洛拉私聊零命中，同席仅有标注知情人的摘要，隔日单独再见恢复一份引文。逐轮已读句、玩家输入各一份，未选建议、未读尾句、导演私稿、缺席者秘密均排除。求证和重写沿用同一授权。旧档按场次、楼层与已读证据复核 |
| 演出委派 | 01、02 | [导演手册](../../src/koma-app/SKILL.md)、[预设](../../scripts/lib/koma-assets.mjs)和[写手](../../src/koma-app/writer.ts)已分开委托与轻日常，点选空简报且零 GM，自由输入和检定经 GM。原 59 个模块与 34 个启用来源可追溯，作品派生序列 16 项。声线、长短、选项避重和收束体验待玩家反馈 |
| 模型角色 | 12 | [绑定专项](../../scripts/lib/check-koma-writer.mjs)验证主 GM、Writer、修复走 Writer Lite、旧 Fast 映射、空位回落、无效显式绑定报错及换绑只影响下次受理。宿主 32 个测试文件、212 项通过 |

### 旧执行与用量基线

原件在 `../abyssa-stage-data/stage.sqlite`。按执行 ID 前缀读 `execution_events`，用 `running.expectedCheckpointId` 对应检查点和原 `run_writer` 调用解码 `writer_response.fullRaw`。下表用量为旧 `model_response.usage` 实报，依次为输入、输出、缓存读取。GM 是 `google/gemini-4-neon [perplexity]`，Writer 是 `google/gemini-4-argon [perplexity]`。游标为请求前上一轮已读句数。

| 执行 | 场合 / 游标 | 旧稿 SHA-256 前缀 | 旧用量 | 本次回放 |
| --- | --- | --- | --- | --- |
| `e8060bec` | 艾洛拉开场 | `5b0169ded096` | GM 13254 / 441 / 0，Writer 14603 / 359 / 0 | 与原发布值一致 |
| `bf48e737` | 续谈 / 4 | `eee1b283047d` | Writer 14883 / 193 / 0 | 原尾标点失败，现 3 行 3 选项 |
| `2b7798b0` | 续谈 / 4 | `f38355b17b69` | Writer 14883 / 205 / 12834 | 与原发布值一致 |
| `bc0242b5` | 续谈 / 3 | 取消 | 缺报 | 保留取消前的阅读位置 |
| `81287e18` | 第二会话日程 | — | GM 8397 / 3107 / 0 | 同检查点投影 |
| `1b503933` | 柯萝萝开场 | `4b896491e19a` | GM 11803 / 487 / 6340，Writer 11761 / 289 / 518 | 与原发布值一致 |
| `3ef3cab2` | 续谈 / 3 | `c23eada82d4e` | Writer 11980 / 233 / 0 | 与原发布值一致 |
| `1bd3689f` | 续谈 / 3 | `4492dfad8ebd` | Writer 12290 / 260 / 6241 | 原尾标点失败，现 4 行 3 选项 |
| `f3214e7f` | 续谈 / 3 | `644e6cb77483` | Writer 12290 / 226 / 10241 | 原尾标点失败，现 3 行 3 选项 |
| `91419047` | 续谈 / 3 | `fa0352088791` | Writer 12290 / 271 / 10241 | 与原发布值一致 |
| `df7f0858` | 场后整理，初次加两次重试 | 工具序号 5 / 12 / 19 | GM 16813 / 2219 / 9754，16813 / 3095 / 14764，16813 / 3289 / 14764 | 原生及文本工具各三次改交通过 |

**重放方法**　旧包复现三份尾标点误判，新包对比仅把 `）。」` 归整为 `。）」` 的对照值，含说话人、差分、译文、选项和收束。三份结算提案均缺单条依据覆盖，摘要长度分别为 31/32、31/31、21/23。逐份交给宿主 `runAgent`，用 `mockModels` 分别模拟 `native`、`text_compat`。第一步收到包含 `turn:2:line:1` 的反馈，前两份同时提示两个越界摘要。第二步由测试替身提交覆盖原引用且摘要合规的完整提案。六组均为两次 GM 调用、一份变更。再次拒绝或取消时均无提交。正式运行由 GM 改交，程序只校验。

**估算口径**　第二会话三次 GM 首次请求输入合计 37,013，缓存读取 16,094。用 SDK `estimateTokens` 对原检查点的新旧 `projectContext` JSON 单独估算，日程 1053 → 1023，开场 418 → 423，结算 2019 → 1498。导演手册 809 → 1303。柯萝萝三次 Writer 旧消息与新预设离线装配估算为 14006 → 14252、14215 → 14259、14550 → 14427。开场增加了演出要求，续谈移除了已读原文的重复副本。完整工具声明、宿主历史、缓存与计费以新一轮供应商实报为准。

**回归**　`npm run build:koma` 后执行默认账本、`--writer`、`--daily`、`--scene`、`--commission`、`--routes` 及完整 Chromium Surface。浏览器禁用业务存储。场景专项 64 个检查点，最大 42,000 字节。原包及升级包各通过 8 份 K0 旧库副本，Stage 1 对照通过 4 个历史会话和 9 份手记。版本检查在 0.5.0 拒绝新包，在 0.6.0 允许新旧包。两条 r8 冻结基线通过，作品核心结算 49 项通过。对比 `255affa` 的 134 个受保护文件，字节差异为零。

后续分别签收 ISSUE-08 的组件复用、ISSUE-09 的跨区结案和 ISSUE-12 的独立短任务与副轨展示。新增问题从以下编号继续。

- `ISSUE-14`　2026-12-28 柯萝萝开场 `4a5d3980`，全程 81.12 秒。前两次 Writer 请求受限（429），随后模型返回 #24、#33 的第 7 框旁白分别沿用了前一框的 `wry`、`smile`，导致整稿拒收。作品服务端 `17be8198ef7c` 在[解码](../../src/koma-app/writer.ts)时将旁白差分固定为 `neutral`。原稿保留在审计中，角色越权与旁白夹带对白仍拒收。临时库回放两份原稿，分别发布 7 框、8 框，各 3 项选择，格式修复调用 0 次。另用原执行核验「重新生成第一幕」，通过 `--writer`、`--scene` 和应用类型检查。实档停在原检查点。
- `ISSUE-15`　2026-12-28 Live 实测暴露五类核心体验与工程问题并集中收口（最新服务端包 `7be24a96dbc5`）：
  1. **纯简体中文 + 多人独立差分 + 旁白无差分**：移除强制日汉双语校验与双语模板，拒绝未译假名；明确旁白 `<cue speaker="narrator"/>` 不带 `emotion` 属性（工作台 cues 无旁白差分），多人同场各角色独立维持与延续自身差分且专属差分按人隔离；修复含 `>` 差分（如 `>_<`）的正则解析，并注入真实 `playerName` 消除称呼漂移。离线回放 6 份历史失败稿 6/6 通过。
  2. **防人设机械播报与经济词条误触发**：[洋馆预设](../../src/koma-app/writer-preset.ts)融合轻小说活气与反人设标签词播报/反说明文汇报腔规则；[世界书作用域](../../src/koma-app/lore.ts)将 `economy` 单字触发词收窄为多字实词，消除“黄铜搭扣”误触 3.9k 宏观经济词条。
  3. **自由日程打通与反工具人导向**：[日度模块](../../src/koma-app/daily.ts)允许自由卡省略 LLM 不可算的 SHA-256 `planHash`（服务端自算，显式篡改仍拒），统一对齐 D5 `aftermath ↔ volatility ↔ offerPhases` 耦合，并支持 K1 `{ rejected }` 改交；[导演手册](../../src/koma-app/SKILL.md)重写 §1 为泛化、平衡原则（演活场景、拒绝玩家工具人化、解耦 `load` 与 `form`），并给 `planDay`（`rejectedDraft / dayConcept`）与 `openScene / respondScene`（`rejectedDraft / sceneHook / dynamics`）接入结构化两步构思 `writersRoom`（发给 Writer 与 D5 前物理剥离）。
  4. **GM 工具准入与增量缓存对齐**：[服务端](../../src/koma-app/server-entry.ts)在 4 类 GM 任务补齐 `read_record`（`planDay` 另补 `read_episode`）；`projectAnchor` 与全部 `projectContext` 统一顶层骨架 `world / cast / guide` + 动作槽 `daily / scene / settlement`，实测跨 `planDay → openScene → submitSceneSettlement → 次日 planDay` 静态 `cast` 与 `guide`（含 `householdGuidance`）保持 0 字节增量不重发。
  5. **结算 K1 自修扩展**：[结算模块](../../src/koma-app/settlement.ts)将可纠正的引文偏差、分幕轮次缺口/重叠、超限或非 `/gm/` 未知 `touch` 路径并入 K1 `{ rejected }` 单次自修反馈；硬权限/隔离越界（`/gm/*`、缺席角色授权、扩宽 `knownBy`、超事件好感上限 2）仍立即抛错拦截。
  - *注*：近期 Live 失败执行 `502–506` 与 `035b4218` 经核对 `stage.sqlite` 均为上游供应商 HTTP 429 限流，非代码缺陷。
- `ISSUE-16`　2026-12-28 第二轮 Live 实测深挖与收口（服务端包 `449e8e41c97c`）：
  1. **GM 静态原稿基线与 `blueprint` 字母序修复**：将原版 `world / current / economy / prequel / player` 与六人完整 `personality / relationships / background / abilities` 冻结进启动前 `projectAnchor`（0 字节增量复用，实测开场缓存命中 81%～94%）；发现 Gemini 会按字母序把 `writersRoom` 排在 `proposal / direction` 之后写成事后总结，更名为 `blueprint`（`audit → cut → dynamics → pacing` 与 `angle → dynamics → guard`）确保先盘点、先毙废案再落提案；移除旧 D5 `householdGuidance` 与 3 张废弃原型固定卡；补齐活动共演「串门」与私人/公共房间边界；修掉 `extractYamlSection` 截断与 `- name` 泄漏。
  2. **Writer 声线还原与防顺滑/防捧踩/防转场超纲**：还原 `Kemini 3.72` 逐人 `[LOOP: 角色名]`（废案 → 本音矫正 → 定稿），融合反刻板印象、反大嘴巴倾倒、反顺滑老好人（非主角性/允许打脸阻力）、严禁降智乱编与捧一踩一，以及单房间定镜边界（禁止场内给出跨地点转场选项，如「去码头当场验货」；跨地点转场正式归入未来「子区委托」，见 [架构文档](KOMA_STAGE_ZONE_DELIVERY_ARCHITECTURE.md#25-单子区定镜边界与跨地点转场--子区委托模型)）；修复 `<suggest_close/>` 位于 `<choice/>` 前触发解析报错的缺陷；确立 GM「叙事轴为本、机制轴作底」分工。
- `ISSUE-17`　**【挂起 · 待主线与外部冲突事件链接入后统筹解决】** 多人自由日常高度收敛于「俩冤家互掐 → 凯尔推门当裁判」单一模板、POV 男主普遍「端水原罪」，以及《夕阳角的新长椅》滑向廉价修罗场与艾比希斯争宠 OOC：
  - **实测证据**：连续 4 场多人戏（靴子暗扣、餐桌账本 `4640791f`、草药尾单 `36ee4e3d`、夕阳长椅 `d1-terrace-sunseat`）均为“A 与 B 先在屋里掐起来 → 凯尔空手推门 → 齐齐扭头要他评理/挑一边”；其中长椅戏在玩家点击「直接坐进长椅正中间当分界线」后，柯萝萝搭腿索喂、艾比希斯贴肩说出「她占了你的腿。……那抱枕归我，或者勇者转过来抱我」，直接跌入无意义廉价修罗场并违背[宪法 §3.2](../ABYSSA_CONSTITUTION.md#32-艾比希斯演绎四条死红线直接写入导演手册与-writer-预设)的孤高非人红线。
  - **结构根因**：当前实测处于**无主线事件链、无外部冲突/传闻/威胁压迫、无固定机制引导事件**的和平真空状态，硬让 GM 在安全静态的屋檐下天天生造戏剧，必然靠内部吵架硬凑；叠加“男主空手推门撞见争执”的被动结构，逼出“冤家组合快速耗尽 + POV 男主被迫端水”的死循环。
  - **暂不硬修与后续方向**：不再在真空日常期继续叠加负向禁令。待 1→5 阶主线暗流、外部传闻/压力与固定事件骨架接入后，同步重构日常多骨架模板（① **一致对外/共谋同伙**，矛头指向外部传闻/怪事/折腾；② **凯尔自带议程进场**，打破被动推门调解位；③ **不设二选一裁决的脑回路错位切片**；④ **选项去端水化与守住艾比希斯非人孤高红线**）。

## 七、闭环复核

2026-12-29 只读检查 `../abyssa-stage-data/stage.sqlite`，末条记录为 12-28 23:31。库内跨多个作品构建。下列复算使用本地服务端包 `449e8e41c97c`、Stage 0.6.0 和 SDK 0.6.0，模型工具直接离线执行，新增供应商请求 0 次。执行和检查点仅列 ID 前缀。

### ISSUE-18 已归档日常继续占槽

按 `sessions.branchId → branches.head → checkpoints.stateJson` 取 15 个会话各自当前分支头。按同一 `eventId` 联查 `game.airpDirector.events` 与 `stageSettlement.sceneEpisodes`，8 个会话共 10 件已归档事项仍为 `accepted / acceptance`。其中 9 件是零行动 `vignette`，另 1 件为含行动的 `household`，后者须先核实行动是否完成。

1. 会话 `258b10a4` 的次日日程执行 `0f45df19` 首次提了 2 件，改交后为 0 件、沿用旧重点。读取该执行的 `running.expectedCheckpointId`（`949e482a`），当天新预算为空，前一天两件已归档小品分别占用轻量和重点。
2. 在该检查点分别用不同新主题调用 `agent.tools.propose_day_plan.execute`，轻量与重点均收到 `director.load`。改交机制正确拒绝冲突，玩家却没有入口结束旧事项。另有两次暂停期间的推进请求 `136ffa94 / 5ba82f43` 被正确拦截，界面应就地提示回场。
3. [离场](../../src/koma-app/server-entry.ts#L461)把接受交给 `airp-director-choose`。[D5 选择](../../src/game-application/airp-director/reducer.ts#L446)转入承接，[Stage 归档](../../src/game-application/airp-director/reducer.ts#L221)写记忆、效果和分幕。[日程](../../src/game-application/airp-director/context.ts#L32)仍将其计入进行中，[规则](../../src/game-core/session/airp-director-rules.ts#L75)据此阻止新卡。[洋馆](../../src/koma-app/offer.ts#L298)只开放 `offered / offer`。旧 `--scene` 覆盖结算与跨日暂缓，需补“接受小品后次日两槽均能发布”。

**第 1 步复测 · 服务端包 `25f0668d55d4`**　保留上述修复前证据。已确认的离场与归档通过[同次已读和决定凭据](../../src/game-application/airp-director/stage-progress.ts)推进。旧档重放时推导进度，后续写入随 D5 一并保存。原 SQLite 以只读方式打开，变更只在内存副本中执行。

- 复核 15 个会话头。含半结算恢复在内，共 9 件小品补为 `resolved`，1 件有行动的馆内事项转为 `waiting-action`。在 `949e482a` 用不同主题同次提交，成功发布 1 重点、1 轻量，原两场结案时段分别为 0、2，另有两个可排后续。
- 会话 `9ae04efd` 的传话已由玩家确认。用程序收尾后，日志显示第 1 日白昼到小广场找尤斯缇丝。在同一会话的 `e3eafeed` 副本中模拟授权后 GM 先交稿，保存并重读草稿，玩家确认前 D5 版本保持 11，汇合后为 14，包含本场归档和两件事项的进度。
- [场景专项](../../scripts/lib/check-koma-scene.mjs)从新档验证两日双名额、程序与 GM 两种收尾、重复确认、重启、分叉、同题冷却和单次后续。Chromium 实测曾发现天气按钮遮住“回到场景”，修正后已通过收起、禁用推进和原位回场。

### ISSUE-19 生产日程与委托样本不一致

- 在 `5a4dc616` 的日程请求前，用当前包读取 `guide.fixedCards` 得到 0 项。把 `samples.gm['plan-day:1']` 的旧药箱样本送给同一检查点的日程工具，返回 `accepted: true`。目录已隐藏三张旧稿，提案校验仍能从 D5 全量目录命中。自由卡需要有效 `objectiveId` 和 `objectIds`，日程也缺对应的可执行目标清单。[日程目录与样本](../../src/koma-app/daily.ts#L435) · [目标约束](../../src/game-core/session/airp-director-rules.ts#L15)
- 复核时[地图](../../src/apps/map/MapPage.tsx#L80)直接返回教学提示。`--commission` 从已备好的提案挂载，`--routes` 借助 `formalAirpFixture` 和旧节点服务启动，浏览器日程样本使用旧药箱。三者可回归规则，正式入口还需一次从标题到次日的连续验证。[账本对照](../../scripts/check-koma.mjs#L393) · [浏览器](../../scripts/check-koma-surface.mjs)

**第 2 步复测 · 服务端包 `25f0668d55d4`**　[日程专项](../../scripts/lib/check-koma-daily.mjs)已改用自由卡绑定真实巡守目标，校验第三层第一间和空药箱。隐藏稿、未知目标、错配物件及行动人均被拒绝。确认后可见委托目标并前往整备，暂缓可再入，过期后地点入口关闭。浏览器已走接单与拒绝分支。正式地图规划、拾取和返程交付分别接 2E、2F。

[场景专项](../../scripts/lib/check-koma-scene.mjs)另从第二天分叉，验证同场选做法、换人到小广场、等待、反馈及回原房间确认。手记按邀约、两步行动与结果分段，保留玩家选中的原文。日程与演出使用本地 Mock，新增供应商请求 0 次。

**2E 复测 · 服务端包 `1a11e3e2c03b`**　Chromium 从自由行动开局，日志接单后进入地图确认，巡守第三层第一间触发见闻，读取、刷新、回应后撤离。Stage 重启及 04 槽分叉已验。空药箱为 `owned`，事件为 `feedback`，交付为 `pending`。2F 从该档续接。[交接凭据](KOMA_STAGE_REMAINING_HANDOFF.md#2e--正式出征战斗节点拾取)

**2F 复测 · 服务端包 `ab8460fdeac6`**　从 04 槽继续。反馈整理后主动交付，手记记录交付和结果，次日可排艾洛拉后续。暂缓支重开仍持有空药箱并可交付。团灭支确认反馈后可再次巡守。[验收记录](KOMA_STAGE_REMAINING_HANDOFF.md#2f--回馆交付结果次日)

### ISSUE-20 GM 精读的来源边界

以各会话当前 head 调用宿主 `packages/server/src/causality.ts` 的 `readEpisode(db, head, episodeId, true)`，按宿主幕 ID 去重得到 15 幕、29 份演出值，29 份均带 `choices`。与作品 `agent.readBlocks` 对照，这批正文全部读完，部分阅读风险待用专门样本验证。当前库 `tool_call` 未出现 `read_episode / read_record / inspect_state`，现有记录只能证明工具可返回这些字段。

**2F 修复**　配套宿主 `packages/server/src/causality.ts`、`timeline.ts`、`working-memory.ts` 与 `compaction.ts` 对提供 `readBlocks` 的作品按当前分支、演区、楼层、轮次和页面取已读前缀。缺失或无效游标按零处理。玩家输入取实际选择与输入。工作台精读继续保留原始演出。旧作品仍沿用自身的 `projectPerformance` 合同。

[场景专项](../../scripts/lib/check-koma-scene.mjs)在第三轮只读首句后离场，核对模型精读、GM 回填、增量、手动压缩后编号回查和兄弟分支。工作台可见原候选和尾句，模型取得已读首句与实际点选。宿主 `tests/perspective.test.ts` 另验缺失游标、换人、私谈、Lens、独立任务和压缩。

### ISSUE-11 补测用量与容量

会话 `17352906` 的 `model_response.usage.inputTokens` 实报如下。一次执行的多次返回各列一次。缓存读取随请求变化，静态字段在增量中省略时仍要计算整次输入。

| 执行 | 调用 | 输入 / 缓存读取 tokens |
| --- | --- | --- |
| `5a4dc616` | 日程 GM | 31,479 / 0 |
| `36ee4e3d` | 开场 GM 两次、Writer | 37,124 / 29,422，37,229 / 35,075，20,333 / 0 |
| `add785c7` | 开场 GM、Writer | 44,212 / 0，26,481 / 0 |
| `a27b8fa1` | 点选 Writer | 26,757 / 518 |

末轮 `writer_request.loreBooks` 同时激活整篇经济 3,909 字、王庭 3,573 字，以及世界、现状、玩家、三张人物卡和六条生活锚点。同场命中词与主动点亮见下方对照。全库 52 条 `model_error` 中 48 条为 `rate_limit`、4 条为 `network`，统计单位为错误事件，同一执行可多次命中。

全库 1,030 个检查点，最大 `stateJson` 416,632 B。SQLite `dbstat` 中 `checkpoints` 79.33 MiB、`execution_events` 60.80 MiB、`executions` 20.85 MiB。库内 `gm_compactions` 与 `isolatedResult IS NOT NULL` 均为 0。长档压缩和独立任务另用连续试玩样本验收。

### GM 第二步同档回放

2026-12-29，以 `../abyssa-stage-data/stage.sqlite` 只读实档和同一份宿主代码，比较 2F 服务端 `ab8460fdeac6` 与分书后 `fda5db53687c`。按开场楼层的父检查点重放原 GM 工具序列，用留档正文模拟 Writer 返回。点选续谈取 `9d991a7e` 第 1 轮第 0 项。下表为协议 `estimateTokens` 估算，Writer 取 `JSON.stringify(writer_request.messages)`，GM 冷锚取空档 `baseline` 串。五次演出各交付一页。

| 检查点或场景 | Mock 调用 GM / Writer | 2F | 第二步 |
| --- | --- | ---: | ---: |
| GM 冷启动锚点 | 0 / 0 | 24,998 | 3,227 |
| `67ba4126` 艾比希斯 | 1 / 1 | 19,486 | 10,668 |
| `2bcd6892` 艾洛拉、诺玛 | 2 / 1 | 24,291 | 11,973 |
| `9ab0dbd4` 玛丽埃塔、艾洛拉、诺玛 | 2 / 1 | 30,299 | 13,935 |
| `70457f76` 艾比希斯、柯萝萝、玛丽埃塔 | 1 / 1 | 31,741 | 14,532 |
| `9d991a7e` 同席直接点选 | 0 / 1 | 32,070 | 14,860 |

`70457f76` 的世界与现状原文估算分别从 3,442、2,565 降至 357、770。经济从 2,811 降至 364，王庭从 2,552 降至 0。两人场的显式 `abyssa-core/economy` 仍点亮两本账，币值另取 `abyssa-reference/coins`。角色现场卡保留原声线与对白口径，单人和多人使用同一套在场判定。[资产转换](../../scripts/lib/koma-assets.mjs) · [投影](../../src/koma-app/lore.ts)

**存档与计费**　2F 的 06 槽按 `Compactor.inspect` 含消息封装计 25,480。另在该槽的 SQLite 一致性副本上手动压缩，以表中 `baseline` 串口径估算，旧锚 24,998，新锚含 Mock 备忘 3,439，生成 41 条编号引用，再查艾洛拉的药箱仍命中 4 幕。宿主在新周目或压缩后冻结新锚，历史回执按所属检查点恢复。当前系统指令估算 4,747，工具声明 6,121，另计动作、目录与历史。上表只测装配，真实模型是否主动多查、供应商用量、缓存、延迟和限流待 Live 复测。旧实报可按同一执行的首次事件至结束计时，重试也计入。

| 旧执行 | 模型启动 / 成功响应 | 耗时 | 限流事件 |
| --- | --- | ---: | ---: |
| `5a4dc616` | 1 / 1 | 85.35 秒 | 0 |
| `36ee4e3d` | 7 / 3 | 113.63 秒 | 4 |
| `add785c7` | 2 / 2 | 77.76 秒 | 0 |
| `a27b8fa1` | 1 / 1 | 44.59 秒 | 0 |

## 八、2G-A 格式与离场

2026-12-30 本地时间 01～04 时，`../abyssa-stage-data/stage.sqlite` 共 22 条 `failed` 事件。16 条来自两种误拦截，另有 4 条供应商限流、1 条 `HEAD_STALE`、1 条整理期间推进。按执行事件计数，重复点击和重试都会计入。16:09 再次出现整理中推进。

| 问题 | 实档原因 | 处理及验证 |
| --- | --- | --- |
| ISSUE-21 | 8 条“缺少可选回应”涉及 7 次执行。模型已写 `<choice>原文</choice>`，解码器只收 `<choice/>原文`。 | [Writer](../../src/koma-app/writer.ts) 在解码入口兼容两者、连写、标签后换行及选项前后的收束标记。允许旁白句首短引语，忽略旁白和玩家多带的差分。只归一格式，保留候选原文和顺序。 |
| ISSUE-22 | 内容 28 同一轮 8 次离场均报 `lines.3.emotion: Invalid ID`。艾洛拉的 `>_<` 是有效差分。 | [D5 阅读指令](../../src/game-application/airp-director/parse.ts)按有界文本接收展示差分。角色在场、专属差分授权仍由作品核对。当前内容 29 用同样返回走首轮、部分阅读、离场、仅记程序事实、SQLite 重开，已读两句保留 `neutral` 和 `>_<`。 |
| ISSUE-23 | 玩家离场后，整理提示随场景卸载，点推进时才收到宿主拦截。 | [洋馆](../../src/koma-app/MansionPort.tsx)在待整理时保留提示，暂停时间与出征入口，提供回场和仅记程序事实。新离场与恢复共用一次确认。[浏览器](../../scripts/check-koma-surface.mjs)按决定 ID 核实一次确认和一次提交。 |

**离线复核**　按 `writer_response` 的执行 ID 找到 `running.expectedCheckpointId` 对应的在场角色，取 `fullRaw` 交给当前解码器，再将正文逐行送入 `parseDirectorCommand` 的 `airp-director-stage-read`。截至 16:19:41 共 **54/54** 份通过，其中 15 份成对选项逐条与原文相同，1 份含 `>_<`。此项核对解码与阅读指令。完整保存、重挂与失败回滚用 `npm run check:koma -- --writer` 验证，包含冲突说话者、越权差分、截断和修复改写等拒绝样本。实档只读，内容 28 仍配原存档线。Live 生成质量和供应商限流另按 2H 复测。

## 九、GM 查阅与记忆复用

**2026-12-30 16:37:35 实档截点**　只读核对 `../abyssa-stage-data/stage.sqlite`。26 个会话，内容 28 有 16 个，29 有 10 个。实连 GM 为 `google/gemini-4-neon [perplexity]`，均走 `text_compat`。123 次启动对应 92 次执行，其中 7 次执行使用了查书、场记、调焦或点亮。内容 30、31 的自主选择和原生工具传输待实连验证。

### 实际调用与可查范围

按 `executionId` 归组，在首次实连 GM 请求里取最后一项任务的 `allowed`。同一执行的重试、翻页和改交只计一次准入，调用次数按 `tool_call` 另计。排除 Mock。系统声明中出现新工具的 46 次请求里，8 次属于结算，另 38 次对应下表两项新工具共同获准的 31 次执行。其间 28 次完成、2 次失败、1 次取消，按检查点去重为 28 个起点。

| 工具 | 获准执行 | 实际使用的执行 / 调用次数 | 观察 |
| --- | ---: | ---: | --- |
| `read_lore` | 31 | 2 / 4 | 同一会话的日程 3 次、开场 1 次，均有回执 |
| `query_memories` | 31 | 0 / 0 | 10 次日程、19 次开场、2 次续谈 |
| `read_episode` | 73 | 0 / 0 | 包含新增检索前的版本，13 次有旧幕，最多 2 幕 |
| `inspect_state` | 80 | 0 / 0 | 适合按路径核实状态变化或查作品侧关系记忆 |
| `read_record` | 71 | 0 / 0 | 实档压缩 0 次，缺少备忘编号回查场合 |
| `curate_scene_context`、`add_zone_note`、`activate_lore_entry` | 各 52 | 1 / 1、3 / 3、2 / 2 | 调焦一次移出两幕缺席者旧事，两次点亮都选了经济条目 |

`run_writer` 的 154 条调用中，95 条由普通选项直写触发，59 条来自 GM 路径，含恢复与重试。现行日程最多 5 步，开场、自由输入及需检定的选项最多 7 步。普通点选直接交 Writer，出征规划只提交提案，战斗见闻走隔离轻量演出，结算限编号回查与提交。[任务准入](../../src/koma-app/server-entry.ts) · [导演手册](../../src/koma-app/SKILL.md)

### 零次检索如何解释

以下至「下一轮同档实连」为修复前诊断和当时的验证设计。修复结果见本节末，后续自然试玩见第十节。

按首次请求前的 `running.expectedCheckpointId` 沿父链追至本周目 `runStart`，排除独立结果。逐幕按 ID 对照当前任务的 `context.recentEpisodes` 与 `evidence`，目录里的 ID 单独出现时不算正文覆盖。

- 31 次中 **26 次无已结算分幕**，包括 9 次首日日程、15 次开场、2 次续谈。另 1 次日程和 4 次开场共计 9 幕次，按执行累计，摘要和引文均已送达，近期召回 6、主题命中 3。4 次开场的在场者与旧幕知情人交集均为空。
- 同库 154 份 `writer_request` 中，115 份无旧幕，另 39 份的在场者也均与旧幕知情人无交集。`historyRecall.episodes` 与 `memorySources` 都为空。126 份带 `ask_gm` 提示，未见 `verify_memory`。缺少同人重逢、远期旧约与已读原句追问样本。
- 现行 GM 已收到世界与现状、六人短卡、站位与日程。日程另有近 24 场、冷却、任务、最多 8 条事实和 12 条记忆。场景另有全员共知的近 8 条作品记忆、6 条线索与挂起委托。未压缩时还有历史线程。作品记忆、任务和本场未结算对白各有来源，`query_memories` 只查本支本周目已结算分幕。[日程投影](../../src/koma-app/daily.ts) · [关系与可见性](../../src/koma-app/vfs.ts)

宿主鼓励资料充分时直接交付。上述样本足以解释低调用率，判断规则是否导致跳过必要核查还需要一个确实缺证的任务。10 次可查书的日程中，只有 1 次实发指令已包含 `household-guidance` 提示。该次系统消息已提到它 2 次，任务再提 1 次。下一轮优先检验缺证时的具体判断条件。

### 查书和查幕各补什么

**静态原设。** 日程 `6db06778` 先读主书目录，再指定三张角色卡。单页只返回柯萝萝和玛丽埃塔，第三步沿用了目录游标，艾比希斯原文留到开场 `d1f57f1e` 才读到。三次本地查书各耗时约 3 毫秒，该日程共 4 次 GM 往返、158.9 秒，末次模型响应约占 128 秒。已知条目优先直取，续页沿用原筛选和对应游标。内容 30 直取 `abyssa-core/household-guidance` 一页两片覆盖 R01～R14，单取 `R01` 仅 74 字。查书只给 GM 阅读。开场 Writer 已按在场规则收到相同的 3,066 字角色卡一次，场记只需补本场事实。[分书](../../scripts/lib/koma-assets.mjs) · [按场激活](../../src/koma-app/lore.ts)

**已发生的旧事。** 内容 30 的 `../abyssa-30-story-2gb` 为 Mock 剧情库。取检查点 `e784bba3`，本支可查 4 幕，日程自动召回最近 2 幕。按艾洛拉、关系路径或“药箱”均能查回 4 幕，按艾洛拉与柯萝萝共知查回 0 幕。宿主按标题、短摘要、详述和引文做连续子串匹配，查“找药箱”得 0。作品自动搜索按不重叠的中文双字计分，查“找药箱”也得 0，改成“要找药箱”得 2。自然问句宜先抽实体短词，或直接按人物、路径、事件链找幕。[作品搜索](../../src/koma-app/server-entry.ts)

**ISSUE-24 · 摘要已到，原句仍缺。** 取同库开场 `4e08a2b6` 前的 `8c86a6db`。实际编译的 Writer 消息含前场已读 1 轮和另外 2 幕，每段代表引文各 1 份。两种细节都能暴露缺口。

1. 搜“黄铜”命中《巡守反馈》的详述，列表和自动摘录均未显示命中词。`read_episode` 可核对详述，该幕对白只提到搭扣。逐字引用须以已读轮次为据。
2. “里面的药请留在原地”只在《空药箱的托付》的已读台词中。按原句搜索为 0，按“药箱”定位后用 `read_episode(includeRawTurns: true)` 取回。该句在未压缩的 GM 历史中，Writer 默认请求中缺失。对这一幕调焦 `emphasize` 并用 `hint` 补入核实过的短句，最终请求出现 1 次，移出该幕后引文与提示都消失。[样例原句](../../src/koma-app/offer.ts) · [Writer 装配](../../src/koma-app/writer.ts)

Writer 反问由宿主用当前视角重新搜索，再交 GM 从候选中核验。此时已用幕按 ID 排除，两次模拟搜索都返回 0。即使放开排除，作品搜索目前也只返回短摘要和引文。保留普通轮次的去重，优先用现有精读和调焦交付必要细节。若实连仍漏答，再限定在反问路径，允许同幕补一条已读、获准且有新增信息的原句。继续核对在场全员、阅读游标、分支、压制与预算。宿主复核位置为 `packages/server/src/` 下的 `gm-lookup.ts`、`working-memory.ts`、`writer-perspective.ts` 与 `agent.ts`。

### 下一轮同档实连

先用现行手册跑一遍，再只改查证提示做同档对照。已有幕 ID 直接精读，缺 ID 先查短词或关系路径。换人、原话承诺和证据冲突时核实知情人与已读原文。GM 自动摘要和主题摘录本身未标知情人，可从查幕回执核对。Writer 的旧事用调焦，临时现场事实用场记，缺少适用的静态词条才点亮。每次检查实际交付的 `writer_request.messages`。

| 对照 | 通过条件 |
| --- | --- |
| 首日与资料充分的普通场景 | 直接交付可通过。缺原设时定向查书，核对实际选用的资料 |
| 同人重逢，追问窗口外的旧约 | 对照未压缩、压缩后和普通点选直写。能从历史、已读精读或编号找回依据，Writer 只收必要原句一次 |
| 换人、未读、兄弟支、错误前提 | 私谈与未读原句不外流，缺证时保留疑问，错误前提不写入事实 |

记录每次准入、已有证据、查询命中、新增事实、实际交付与模型往返耗时。按缺证任务的答对率、无依据断言、重复注入和额外耗时评估。

**离线复跑**　内容 30、31 包内 GM 手册一致。作品 `npm run check:koma --` 分别带 `--daily`、`--scene`、`--story`、`--chapter` 均通过。宿主 `perspective / recall / compaction` 共 37 项通过。[场景脚本](../../scripts/lib/check-koma-scene.mjs)用预定工具顺序核对调用链，模型自主选择另按上述同档样本复测。

### ISSUE-24 修复与实连验收（2026-12-30）

**代码修复（宿主与作品两侧）**

- **Koma Stage 宿主**（`packages/server/src/{gm-lookup,causality,writer-perspective,working-memory,agent}.ts` 与 `tests/perspective.test.ts`，服务端 `dist/` 已重编）：新增 `memoryMatcher`（完整短语优先 + 中文滑动双字兜底），`queryMemories` 补扫已读原句并在回执附 `match` 命中字段与摘录；新增 `sameAudience`、`episodeLines`、`readableEpisodes` 与 `verifyLines`，在普通轮次维持按幕去重的前提下，允许 Writer `<ask_gm>` 核验路径单次补回同幕缺失的已读原句（排除玩家自身提问引述、已送达文本、私密、`suppress`、`deck_only` 来源与未读尾句，并受剩余历史预算约束）。
- **Abyssa 作品**（[服务端入口](../../src/koma-app/server-entry.ts)、[导演手册](../../src/koma-app/SKILL.md)、[Writer 装配](../../src/koma-app/writer.ts)、[场景脚本](../../scripts/lib/check-koma-scene.mjs)）：`searchMemory` 改用中文滑动双字分词；补明主动查证触发条件、`knownBy` 共知核对与 `curate_scene_context` 单次交付规则；收紧 `可用往事` 追问约束（只复述有据部分，区分当时嘱托与后续行为，禁止脑补原因或替玩家确认履约）；补充 `<ask_gm>` 触发 `verify_memory` 的回归断言。重编后内容 30 服务端 `a55808f92bf2`、内容 31 服务端 `4641715f205a`。

**离线与自动化验收**

- 宿主 `pnpm typecheck`、服务端构建与全量 Vitest **32 文件 / 220 项**全部通过（含新增 ISSUE-24 同幕补回、预算、换人、`suppress` 与未读隔离单测）。
- 作品 `npm run typecheck:app` 与 `check:koma` 的 `--writer`、`--daily`、`--scene`、`--story`、`--chapter` 五组全部通过；受保护 `st/setting/` 校验 `99/99` 完好。
- 基于只读 `../abyssa-30-story-2gb` 实测 7 组离线检索（`找药箱`、`药箱`、`黄铜`、`里面的药请留在原地`、`箱里的药`、`全都带回来`、`无关字词`），均按预期命中或排空，原句直接定位到《空药箱的托付》第 1 轮艾洛拉台词。

**Live 同档实连对照**　实连 GM 为 `google/gemini-4-neon [perplexity]`，Writer 为 `google/gemini-4-argon [perplexity]`（仅核验接口与生成结果，屏蔽密钥；不改写原库）。

| 对照样本 | 链路与调用 | 结果与关键核查 | 耗时 |
| --- | --- | --- | ---: |
| `direct_writer` 注入 `<ask_gm>` 核验（`95a001ea`） | Writer 反问 → `verifyLines` 命中同幕已读原句 → GM `verify_memory` → Writer 重写 | 原句「里面的药请留在原地」在 Writer 请求中从 `0` 补至 `1` 次，无重复注入，正常重写落盘 | 34.3 s |
| 窗外旧约追问原话（`95a001ea` 自由输入） | 首轮无旧幕 ID 与原句；GM 自主 `query_memories(elora, 药箱)` → `read_episode(includeRawTurns: true)` → `curate_scene_context(emphasize)` → `run_writer` | 原句仅送达 Writer 1 次；艾洛拉准确复述「里面的药请留在原地」，未脑补变质或替玩家确认履约 | 96.9 s |
| 窗外错误前提纠偏（`95a001ea` 自由输入） | 玩家误问是否曾嘱咐“把箱里的药全都一起带回来”；GM 自主 `query_memories(elora)` 核实最初托付本是空药箱后 `run_writer` | 简报显式禁编原话与药材；艾洛拉自然澄清当初找的本就是空药箱，零附和、零脑补 | 169.4 s |
| 换人非知情人隔离（临时副本第 4 日柯萝萝单人场） | 预检 `recallEps=0`、`qKororo=0`、`verifyKororo=0`、`qAll=4`；玩家追问艾洛拉旧药箱原话，GM 调 `read_episode` 查见仅 `["elora"]` 知情后拦截下传 | Writer 请求 `clauseCount=0`、`recallEpisodes=0`；柯萝萝如实表示当时不在场不知原话，零泄露 | 91.1 s |

实连期间上游 Perplexity 偶发分钟级 `429` 限流，冷却后重跑均 0 错误通过。压缩后 `read_record` 实连留待自然触发压缩的长档样本继续观察。

## 十、内容 30 自然试玩与原稿回放

2026-12-31 只读复查 `../abyssa-stage-data/stage.sqlite`。筛选 `abyssa-d5-30`，两个会话的事件发生于 12-30 19:58:59～21:26:15，覆盖当晚修补前后。以下自然样本与第九节的定向实连分别计数。本次用作品 `2a776cf`、宿主 `c5aea47` 离线重放。

### GM 实际选择

- 按执行的首次 GM 请求读取任务 `allowed`，重试合并。11 次允许查幕（日程 3、开场 8）对应 **6 个起点**。5 次执行未取得 GM 响应。完成的 6 次中，2 次没有旧幕，另 4 次的「自动收到 / 本支已有」分别为 2/2、4/4、2/4、5/6 幕。自动材料取 `recentEpisodes` 与 `evidence` 的幕 ID 并集，未计历史线程。
- 这批实际使用 `curate_scene_context` 1 次，`query_memories / read_episode / read_lore` 各 0 次。12 次续谈执行全是点选，未见自由追问、Writer 反问或压缩。两份带历史召回的 Writer 请求中，获准摘要与代表引文各出现 1 次。第九节已实测缺幕号和原话时 GM 会主动查证，Writer 反问由脚本注入首稿。自然缺证时的自主反问率仍缺样本。
- 全段共 25 条 `failed` 事件（含重试，21 个执行 ID），19 条限流、2 条连接失败、4 条见闻输出失败。独立 `writer_lite` 收到 DeepSeek Flash 和 Gemini Hydrogen 的返回，两次最终成功的见闻模型耗时约 29.0 s、42.8 s。后续分别记录首稿等待、点选等待和自由输入追加耗时。

### ISSUE-25 部分继承后的同幕求证

开场 `cbbd156b`，艾洛拉单人。GM 对 `dae6494a` 调焦成功。该幕覆盖第 3～4 轮，`summary_plus_tail` 只继承了第 3 轮正文。原请求中该幕代表引文已随正文出现一次，相关药粉与木架信息可见。第 4 轮为玩家离场决定，原句未进入这次 Writer 请求。

**复现**　取 `running.expectedCheckpointId`，载入当时的 `openScene`、调焦和 `run_writer` 参数。用第 4 轮玩家原句作离线探针，GM `query_memories` 精确命中已读记录，`read_episode` 可读，换柯萝萝无权命中。Writer 的 `readableEpisodes()` 丢掉整幕，`verifyLines` 无此候选。仅关闭原文继承做对照即可找回。另一幕 `7ac1a962` 只收摘要时，缺失原句可补回。这里验证的是候选缺失，实玩未发生这次追问。

**1A 验收**　宿主 `packages/server/src/writer-perspective.ts` 在原文继承去重前保留已授权的求证范围。`working-memory.ts` 继续排除已送达原文。实档重放仍只继承第 3 轮，普通召回仅有 `7ac1a962`。第 4 轮的 25 字离场决定在开关原文继承时均能求证，换柯萝萝无命中。宿主 `tests/perspective.test.ts` 新增三轮同幕测试，核对重写时缺句与原文各出现一次、出处轮次正确，换人、未读、`suppress` 和 `deck_only` 均隔离。宿主类型检查、服务端构建与全部 32 文件 221 项通过。自然追问频率另待实玩观察。

### ISSUE-26 远征原稿回放

实档 `46db8a13` 五人出征，首层规划诺玛、第三层目标房规划艾洛拉。两个成功节点各只有该同伴、凯尔与旁白。取六份 `writer_response.fullRaw` 及其原检查点，经 `projectWriter → decode → deliverEncounter → state.parse → projectView` 内存复跑，1A 修复前原样 4/6 可读，修复后 **5/6** 可读。[解析](../../src/koma-app/writer.ts) · [节点复核](../../src/game-application/airp-expedition-play/service.ts)

| 样本 | 当前结果 | 验收边界 |
| --- | --- | --- |
| `451603d9`、`bf254ffe` | 原报 `Invalid Stage encounter performance`，现允许凯尔对白，8 / 11 框各 3 个选项 | 保留角色越权拦截 |
| `9f485982`、`25f5bd95` | 两次成功稿仍可读，9 / 10 框各 3 个选项 | 点选后接话与重载随第一批验证 |
| `818a4d84` | 末行 `<cue speaker name="norma" …/>` 已按单一说话者属性读取，原稿发布 11 框、3 个选项 | 冲突标记、单独 `name`、未在场角色仍拒绝 |
| `a460325d` | 裸旁白和无说话者引语继续报缺少标记，拒绝后检查点相同 | 从同一检查点分两次内存回放。重试使用上行原稿，发布 11 框。另一条跳过后可掷骰进入行动，两条的携带物与原档一致 |
