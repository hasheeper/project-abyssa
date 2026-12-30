# 文档整治与现状对齐审计（2026-12-27）

日期：2026-12-27（Asia/Shanghai）。基线：`main @ eaeeac9`（线上 `v0.1.0-alpha.5`，当日解除 GitHub 归档恢复维护）。本轮承接 [2026-10-02 文档审计](2026-10-02-documentation-audit.md)，解决 10-02 之后连续发布图鉴与 `alpha.1`～`alpha.5` 累积的事实漂移、失效链接、过程文件膨胀与目录分层问题。

## 1. 整治前后对照

| 指标 | 整治前（`eaeeac9`） | 整治后 | 变化 |
| --- | ---: | ---: | --- |
| 全仓 Markdown（不含忽略目录） | 167 份 | 154 份 | −13 份（含新增汇编与本报告） |
| `docs/` Markdown | 99 份 | 87 份 | −12 份 |
| `docs/` 全部文件与体积 | 303 文件 / 75.88 MiB | 162 文件 / 29.47 MiB | **−141 文件 / −46.41 MiB（−61.2%）** |
| `codex-concept-2026-10-02/` | 173 文件 / 68.58 MiB | 41 文件 / 22.21 MiB | 仅保留脚本校验 28 份终稿＋用户原图／截图／母本 |
| `docs/plans/` | 10 份 | 2 份 | 仅留未实施提案与脚本消费提示词 |
| `docs/audits/` | 35 份 | 12 份 | 5 份 Alpha 短审查合并为 1 份，20 份历史日志归入 `archive/audits/` |
| 本地文档链接报错 | 54 处（且脚本缺 `rg` 崩溃） | **0 处** | 清零并改为纯 Node 扫描 |
| Markdown 残留 `/Users/` 本机路径 | 20 个文件 | **0 处** | 仓内路径改相对路径，其余脱敏 |

## 2. 执行清单

1. **工具链修复**：
   - [check-doc-links.mjs](../../scripts/check-doc-links.mjs) 改用原生 Node `fs` 递归扫描（按 `.gitignore` 规则排除忽略目录），不再硬依赖外部 `rg`。
   - [check-codex-ai-lineart.py](../../scripts/check-codex-ai-lineart.py) 将审核拼图 `review-*.jpg` 与 `review.json` 输出目录由文档区改为忽略目录 `dist/reports/codex-review/`。
2. **核心入口与合同对齐**：
   - [README.md](../../README.md) 与 [docs/README.md](../README.md)：收口 10-03 封存／12-27 解封维护状态，登记 `docs/art/mansion-avg-batch-v1.json` 与根目录 `references/`。
   - [DESIGN_DECISIONS_AND_CURRENT_STATUS.md](../DESIGN_DECISIONS_AND_CURRENT_STATUS.md)：从滞后的 `alpha.1` 同步至 `v0.1.0-alpha.5`（含地图文书改版、记忆精修、32 槽与正式 AIRP 快照副本、原生全屏／手机横屏门禁、侧栏移除 TITLE 改设置返回菜单），并显式汇总已知测试债务与 10/14 项图鉴视觉待验收项。
   - [GAME_SYSTEMS_AND_CONTENT_SPEC.md](../archive/design/STATIC_GAMEPLAY_28.md)：修正 L326 漏列 `CODEX` 与 L337「正式 AIRP 跨身份复制未开放」的自相矛盾，补充图鉴与显示／返回菜单规则。
   - [AIRP_STATIC_HTTPS.md](../deployment/AIRP_STATIC_HTTPS.md)：补全此前漏记的 `v0.1.0-alpha.3` 章节，并将顶部摘要表由 `alpha.2` 更新至 `v0.1.0-alpha.5`。
   - [CODEX_PANEL_UI.md](../design/CODEX_PANEL_UI.md)：改为正序现行规范，清除「正式入口仍为占位」「简介三行 vs 两行」等逆序堆叠矛盾。
3. **结构收敛与备份**：
   - 全部 144 个待移出／合并文件（46.41 MiB）先逐字节复制并校验 SHA-256 至仓外备份 `abyssa-docs-backup-20261227`（含 `originals/` 与 `cleanup-manifest.json`）。
   - 移出 `codex-concept-2026-10-02/` 中 132 个淘汰试生成图、重复副本、复制参考图与原型文件，以及 `docs/design/consultations/` 两份 Opus 原始对话；保留 `src/assets/codex/ai-observations/sources.json` 校验所需的全部 28 个文件、3 张用户原图、4 张终版截图及两份提示词母本／B 版线宽参考。
   - 将 `2026-09-23-airp-director-and-event-flow.md` 与 `2026-09-24-airp-gm-demo-scope.md` 升入 `docs/architecture/`；将 2 份已完成计划移入 `docs/archive/plans/`；删除 4 份旧 `rp-style-lab` 重定向薄壳；将 `alpha.1`～`alpha.5` 五份短审查合并为 [2026-10-alpha-releases.md](2026-10-alpha-releases.md)；将 20 份已完成的历史实施与旧仓验收审计下沉至 `docs/archive/audits/`（保留受冻结 `DEMO_DIALOGUE_VOICE_GUIDE.md` 直接链接的 `2026-09-07` 与 `2026-09-13` 两份原路径不变）。
4. **链接修复与路径脱敏**：
   - 25 处硬编码旧仓库路径改为相对路径；20 处忽略报告 `dist/reports/...` 与 7 处历史外仓 `rp-style-lab/...` 链接改为反引号纯路径标注；其余个人本机下载／备份路径全部去除用户名绝对前缀。
5. **第二波工程文档复查收口**：
   - 复扫全部 `src/`、`config/` 与 `docs/architecture/` 文档，补齐 4 处残留口径漂移：[src/apps/README.md](../../src/apps/README.md)（Menu 补列图鉴、Settings 补全屏／返回菜单）、[src/game-client/README.md](../../src/game-client/README.md)（内容边界补图鉴与显示门禁）、[src/game-runtime/README.md](../../src/game-runtime/README.md) 与 [config/AIRP_TEST_CONFIG.md](../../config/AIRP_TEST_CONFIG.md)（对齐 `alpha.3` 正式 AIRP 32 槽手动快照副本能力）。其余模块 README、架构合同与旧版本兼容说明核对无自相矛盾。

## 3. 校验范围与结果

- **受保护文件 SHA-256 核对**：99 个受保护文件（含 `DEMO_DIALOGUE_VOICE_GUIDE.md`、`NON_LLM_PLAYER_AGENCY_CONTRACT.md`、首晨／章一／序幕作者定稿、`st/setting/**`、`docs/baselines/airp-style-r8/**`、`docs/plans/2026-09-23-airp-bilingual-performance-prompt.md`、`docs/deployment/game-releases.json`、`docs/art/mansion-avg-batch-v1.json`、`docs/archive/exports/**`、记忆与图鉴用户原图、`sources.json` 校验的 28 个 AI 原图与记录、各 `ATTRIBUTION.md`）逐字节一致，0 变更。
- **文档链接与基线校验**：`node scripts/check-doc-links.mjs` 通过（154 份 Markdown、919 条本地链接、0 错误，活跃 `docs/` 0 孤儿文档）；`node scripts/check-airp-style-baseline.mjs` 通过（20 个 payload 完整，`networkCalls: 0`）；图鉴 14 项素材的 `source`／`aiOriginal`／`generationRecord`／WebP 输出逐字节 SHA-256 核对通过；`git diff --check` 通过。
- **范围边界与未执行项**：本轮仅整理文档、设计过程附件与两个文档／素材校验脚本，未修改游戏运行代码、剧情原稿、模型输入、存档协议或素材授权。由于当前本地克隆尚未执行 `npm ci`，依赖 `node_modules`（`@babel/parser`、`vite`）的 `scripts/documentation.test.mjs`、`scripts/check-airp-low-r8.mjs` 及全量构建／单测尚未运行，待按 `.nvmrc` 安装依赖后复检。
