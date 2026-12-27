# 图鉴面板：观察图与资料页方案

更新：2026-12-27（同步 2026-10-02/10-03 最终实现，消除旧阶段残留矛盾）。正式 Menu 图鉴入口、14 项 AI 单色线稿与三阶段存档收录均已接入上线；新档默认目录为 13 项（旧版玛丽埃塔仅在可证明的历史记录中收录）。当前 10/14 项 AI 线稿与 10-03 留白微调仍待用户视觉验收。

## 1. 定位、参考与视觉基准

图鉴按对象组织已收录资料，记忆按时间组织经历。图鉴沿用 Menu 的洋馆背景、切角外壳、暖白标题、灰绿边界与通透内容；手册感来自索引、观察图、信息层级和记录文字。

| 参考 | 采用内容 |
| --- | --- |
| [第二张：整体布局](codex-concept-2026-10-02/reference-02-layout.png) | 左目录、中插图、右资料；底部记录横向连接目录与插图区，掉落归入右侧资料 |
| [第一张：淡线轮廓](codex-concept-2026-10-02/reference-01-contour.png) | 低对比轮廓画处理语言，提升为主图观察草图 |
| [第三张：轮盘与微光](codex-concept-2026-10-02/reference-03-observation-dial.png) | 主体背后的低对比同心刻度、轴向节点和灰绿微光 |
| [现有史莱姆原画](../../src/assets/battle/tide-reef/enemy.slime.mire.png) | 首轮形态与线条疏密标定样本 |

三张用户参考原件保留原始字节，选中版本与校验记录见 [图鉴设计参考与来源](codex-concept-2026-10-02/README.md)。参考图中的示例文字、分类与掉落仅作视觉启发，不能自动转为游戏内容。

## 2. 现行页面组织与排版规格（2026-10-03 留白微调）

保留三栏骨架、观察图、轮盘、微光与既有交互，不改共用菜单外壳。

- **舞台尺寸与间距（1600×900）**：内容内边距上 28／右 36／下 20／左 20px；目录／观察／正文栏宽为 248／514／382px，左右栏间隔 28／86px；底部记录在资料栏前保留同一条 86px 空隙，不压缩正文宽度。
- **纵向节奏与记录区**：行间距 22px，记录区高 132px；短简介预留两行，长资料内部滚动。轮盘直径 440px，避免贴近底部记录；掉落区位于情报表后固定 28px 间距（不使用 `margin-top: auto` 贴底）。目录滚动区底部增加 40px 透明渐隐与 48px 底部留白，条目计数不参与遮罩。
- **线框与色彩层级**：常规结构线透明度降至 0.18，长分隔线两端渐隐；仅选中框保持高辨识度，普通目录、掉落格与记录框减淡重复描边。仅图鉴内 `CODEX` 标题降低亮度，不影响其他菜单栏目。
- **字重与字体**：中文采用 Noto Serif SC（WOFF2 支持 `wght` 200–900）：主标题 38px／600、小标题 18px／500、正文 16px／400、图注 14px／400；简介／情报／记录共用 `.04em` 字距，文字保留强调／正文／辅助三档灰绿色。英文保留 Cinzel。
- **信息去冗余**：移除目录上方重复分类、右上「生物图鉴」、观察区重复编号与「形态观察」、标题下分类胶囊与状态小字、页脚「生物 · 分类」。分类与出没信息只在已知情报保留；顶部保留「生物／地点／器物／世界知识」四分类，首期仅激活生物，其余为不可切换占位。
- **未收录占位**：主观察区未收录时使用 160px 问号对齐轮盘中心，并向下补偿 10px 字体视觉重心；独立于线稿外扩裁切层，继续参与主图淡入、失焦与切换。掉落区保持四格同基线，已配置掉落用现有物品图标，空位以问号标示「尚未记录」（仅为占位，不代表掉落表的无掉落，也不写入收录进度）。无底部记录时不绘制空框。

## 3. 观察图美术规格（AI 单色线稿）

2026-10-02 停用程序抽线方向，全部 14 项（潮礁 7 项、洋馆 7 项，移除裂隙爪兽、畸变魔物、术式陷阱）已接入 AI 提炼的单色线稿成品，运行时不回退算法稿。完整来源、生成参数、选中版本及产物哈希见 [src/assets/codex/ai-observations/README.md](../../src/assets/codex/ai-observations/README.md) 与 [图鉴来源目录](codex-concept-2026-10-02/README.md)。

- **生成与线宽**：Image 2.5 / `high` 按原画与礁蟹 v2 笔触参考逐张生成；11 项类人形／洋馆素材按「加强主轮廓、减少细碎花边」修订。程序仅将白底转为透明，统一线色为暖灰 `RGB(190,190,175)` 并保留抗锯齿；亡命徒采用用户确认的 B 方案（保留 AI 原线宽，40% 混合轻调细线对比）。
- **尺寸与适配**：主图上限 1100×800（6px 留白）、缩略图 164×124（2px 留白），无损 WebP。UI 以 550×400 为基准按形体放大：普通类人形 1.18×、千金 1.32×、玛丽埃塔 1.28×、海蛭 1.18×、其余非类人形 1.04×。按横向视觉重心居中，千金略向下偏移；遮罩采用四角柔化与外围长距离渐淡，微光与轮盘由 UI 独立绘制，不烘入图中。

> **历史对照（已废弃的离线抽线算法）**：此前 v5 离线算法（`scripts/prepare-codex-observation.py` 与 [observations/catalog.json](../../src/assets/codex/observations/catalog.json)）保留作资产目录对照与离线参考，运行时不再回退加载。

## 4. 交互与动效

图鉴采用同页选中阅读：目录始终可见，选中条目只更新主图和资料；目录保留滚动位置，分类恢复各自选中项；不可用时区分未收录、无此资料与加载失败。实际切条录帧见 [动效预览](codex-concept-2026-10-02/ui-motion-expand-focus.webp)。

### 动作语言（扩散 · 旋转 · 聚焦）

轮盘最多扩张约 6.5%，伴随轻微失焦减淡，再旋转 90° 收回聚焦、停稳时四个轴向节点重新对齐；主图最多扩张约 2.5%，旧内容扩散淡出后再由新线稿聚焦淡入；大名称最多约 0.8px 模糊，主图切入最多 1.5px、内部切换最多 2.2px；正文、标签、编号与细边界只改透明度，无位移、缩放或逐笔描线。

| 编排 | 总时长 | 关键节奏 |
| --- | --- | --- |
| **整页切入** | 约 1000ms | 0–320ms 顶部分类与边界 → 80–480ms 目录整组 → 120–800ms 轮盘聚焦与底光 → 180–1000ms 主图显形（760ms 模糊归零）→ 200–820ms 名称／简介／情报／记录与掉落依次交错；初始条目不叠加内部切条动画 |
| **整页切出** | 约 620ms | 0–360ms 文字与掉落淡出 → 140–560ms 主图扩散失焦淡出 → 180–600ms 轮盘与底光淡出 → 220–620ms 边界与结构淡出，归零后由 Menu 卸载 |
| **内部切换** | 约 680ms | 0ms 目录即时响应 → 0–180ms 旧主图与旧内容扩散淡出、轮盘扩张 → 45–680ms 轮盘按方向旋转 90° → 180ms 一次性提交新条目并无感回顶 → 180–680ms 新主图与轮盘聚焦淡入（530ms 模糊归零），210–680ms 名称／简介／情报／记录与掉落依次显现 |

### 连续输入、预加载与降级

- 目录目标与实际展示条目分离：淡出期间仅覆盖最新目标，淡入被打断时从当前可见度退出，归零后统一提交；整页退出优先于条目切换。
- 复用 Menu 生命周期（`SystemSceneMotion` 与 `useMenuView`），`MenuSystemBackdrop` 同步图鉴时长；减少动态效果或页面隐藏沿用 `skip` 即时稳定，并保留键盘焦点与 Escape 层级。
- 14 张主图约 2.26 MiB，优先加载当前图、其余后台解码；图像未就绪时先展示新文字并保留观察台，旧请求不覆盖最新选择。

## 5. 正式收录规则与存档合同

正式收录由只读查询从当前存档的有效游戏事实推导，不设独立全局收集库，采用三次阶段演进：**首次遇见收录基础观察，首次击败补全已配置资料**。重复遭遇或重复击败不重播更新提示。

| 状态 | 触发条件 | 页面展示 |
| --- | --- | --- |
| 未遇见 `unknown` | 当前存档无有效遭遇依据 | 稳定编号、160px 问号与未收录占位，锁定数据直接从查询结果排除 |
| 已遇见 `seen` | 敌人首次进入已提交遭遇或在战中被召唤 | 名称、缩略图、观察图、外观简介、形态特征与遇见地点；行动／出没／掉落／深入记录保持未解锁 |
| 已击败 `defeated` | 首次满足有效击败条件 | 开放该条目已配置的全部资料（含可能掉落，无需先掉出每件物品；未配置项仍显空状态，不编造文案） |

### 5.1 遭遇、击败与撤销依据

- **遭遇**：来自已验证遭遇状态与实际出现的 `definitionId`（含召唤物），不扫描未访问地图或整个内容目录。
- **普通敌人**：有效 `enemy-defeated` 解析至 `definitionId`；先击败后撤退或团灭，该次击败仍生效。
- **洋馆 Boss**：核心归零并触发有效 `enemy-released` 时仅补全 Boss；仍存活随终结退场的候席客保持已遇见。
- **可结算历史战斗**：属于正式玩法（与菜单回想分开）；`memory-endurance-depleted` 且 `memory-ended` 胜利终结补全 Boss，存活退场的侍偶只算遇见。
- **撤销**：撤销唯一击败操作时回退至已遇见；另处已有有效击败则保持完整；遭遇开始未撤销时不丢失基础收录。
- **AIRP 文字**：对白提及某生物不构成遇见或击败。

依据：[d5-service](../../src/game-application/versions/d5-service.ts) · [d5-journey-evidence](../../src/game-application/versions/d5-journey-evidence.ts) · [d5-combat-evidence](../../src/game-application/versions/d5-combat-evidence.ts) · [d5-validate](../../src/game-application/versions/d5-validate.ts)。

### 5.2 存档关系、身份与隔离

- **随档独立**：自动保存、刷新、手动 32 槽副本（含正式 AIRP 快照副本）、导入导出与切档均各自保留当时点的可证进度；`copy`／`upgrade` 继承有效来源历史，`cycle` 新周目重新收录；schema 1 无可靠敌人依据，明确提示并允许返回。
- **稳定身份**：显式维护 **敌人 `definitionId` → 图鉴 `entryId` → 展示素材** 映射（如普通刻仪兽与历史刻仪兽映射同一条目；共享原画的侍偶与候席客不自动合并）。纯旧版美术不因存在观察图就进入新档默认目录。
- **教程、回想与调试隔离**：实际游玩教程按真实遭遇收录；跳过教程只给教程记忆，不补造图鉴进度；菜单回想与开发预览（`#/menu?codex-preview=slime | backend-empty | backend-seen | backend`）严格只读。

依据：[manual-save](../../src/game-client/manual-save.ts) · [d5-lineage](../../src/game-application/versions/d5-lineage.ts) · [d5-restore](../../src/game-application/versions/d5-restore.ts)。

## 6. 维护入口与验证记录

- **内容与素材配置**：[codex-definitions.ts](../../src/content/presentation/codex-definitions.ts) · [codex-art.ts](../../src/content/presentation/codex-art.ts) · [src/assets/codex/ai-observations/](../../src/assets/codex/ai-observations/README.md)
- **查询、UI 与提示**：[enemy-evidence.ts](../../src/game-application/versions/enemy-evidence.ts) · [codex-view.ts](../../src/game-runtime/codex-view.ts) · [CodexPanel.tsx](../../src/game-client/codex/CodexPanel.tsx) · [codex-panel.css](../../src/game-client/codex/codex-panel.css) · [CodexFeedback.tsx](../../src/game-client/codex/CodexFeedback.tsx)
- **开发预览**：[codex-preview.ts（美术）](../../src/game-client/codex/codex-preview.ts) · [codex-preview.ts（后端）](../../src/game-runtime/codex-preview.ts) · [MenuPreview.tsx](../../src/apps/menu/dev/MenuPreview.tsx)
- **离线整理与校验**：[prepare-codex-ai-lineart.py](../../scripts/prepare-codex-ai-lineart.py) · [check-codex-ai-lineart.py](../../scripts/check-codex-ai-lineart.py)（视觉核对图输出至忽略目录 `dist/reports/codex-review/`）

三阶段接线截图：[未收录](codex-concept-2026-10-02/ui-backend-unknown.png) · [已遇见](codex-concept-2026-10-02/ui-backend-seen.png) · [已击败](codex-concept-2026-10-02/ui-backend-defeated.png)。

10-02 正式图鉴随 `3bffd28` 与问号修正 `5f93902` 上线 Pages，10-03 留白微调随 `818f3a2` 入库并在 `alpha.4`／`alpha.5` 中一同部署；历次线上验证与部署登记见 [发布台账](../deployment/AIRP_STATIC_HTTPS.md)。多轮 Opus 咨询原答、旧原型与淘汰试生成图已外存归档（`abyssa-docs-backup-20261227`），后续视觉调整直接更新本规范与正式组件。
