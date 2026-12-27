# 图鉴：设计参考与 AI 线稿来源

现行 UI、动效与收录规则统一维护在 [观察图与资料页方案](../CODEX_PANEL_UI.md)。本目录仅保留用户原始参考图、现行成品截图，以及 [sources.json](../../../src/assets/codex/ai-observations/sources.json) 与 [check-codex-ai-lineart.py](../../../scripts/check-codex-ai-lineart.py) 校验所必需的 14 项终版 AI 原图与生成记录。

## 保留的原图与截图

- **用户参考原件**（原字节保留，详见 [sources.json](sources.json)）：
  - [第一张：淡线轮廓](reference-01-contour.png)
  - [第二张：整体布局](reference-02-layout.png)
  - [第三张：轮盘与微光](reference-03-observation-dial.png)
- **正式接入后的界面截图与动效预览**：
  - [未收录](ui-backend-unknown.png) · [已遇见](ui-backend-seen.png) · [已击败](ui-backend-defeated.png) · [切条动效预览](ui-motion-expand-focus.webp)
- **批次提示词母本与线条确认基准**：
  - [初批提示词](ai-lineart-batch-2026-10-02/prompt.txt) · [类人形修订提示词](ai-lineart-batch-2026-10-02/prompt-humanoid-revision.txt) · [亡命徒 B 版线宽参考](ai-lineart-batch-2026-10-02/line-B-confirmed-reference.webp)（参数与产物摘要见 [line-B-confirmed.json](ai-lineart-batch-2026-10-02/line-B-confirmed.json)）

## 14 项终版 AI 线稿选中版本

全部 14 项（潮礁 7 项、洋馆 7 项，含旧版玛丽埃塔）使用 Image 2.5 / `high` 生成；原始白底 PNG 与同名 `.attempt.json` 保留在 `ai-lineart-sample/` 与 `ai-lineart-batch-2026-10-02/` 中，透明暖灰 WebP 成品位于 [src/assets/codex/ai-observations](../../../src/assets/codex/ai-observations/README.md)。

| 素材 | 选中版本 | 模型 | 所在子目录 |
| --- | --- | --- | --- |
| 礁蟹 | v2 | Sunburst | `ai-lineart-sample/` |
| 史莱姆、海蛭 | v1 | Sunburst | `ai-lineart-batch-2026-10-02/` |
| 刀手、弩手、扛夫 | v2（B 版线宽） | Sunburst | `ai-lineart-batch-2026-10-02/` |
| 亡命头目 | v3（B 版线宽） | Flare | `ai-lineart-batch-2026-10-02/` |
| 刻仪兽 | v5 | Flare | `ai-lineart-batch-2026-10-02/` |
| 候席客、执盘侍者、落幕管家、提线千金、玛丽埃塔 | v2 | Sunburst | `ai-lineart-batch-2026-10-02/` |
| 缝补女佣 | v3 | Flare | `ai-lineart-batch-2026-10-02/` |

## 过程文件归档说明

被淘汰的早期 `ai-v1`～`ai-v4` 试生成图、`.transparent.png` 中间图、重复提示词副本、复制的输入原画 `references/`、HTML/SVG 生图原型与 Opus 原始咨询记录（咨询编号 `c-92d50eac-867e-454d-acc5-26ff02e2790b`、`c-ecacd4f7-eff2-4963-8e69-460295f8d1f0`、`c-4c371542-a245-4725-a538-0b2c6f21ebd1`）已在 2026-12-27 文档整治中备份至仓外备份（`abyssa-docs-backup-20261227`）并移出活跃目录。审核拼图由 `scripts/check-codex-ai-lineart.py` 输出至忽略目录 `dist/reports/codex-review/`，不再提交进文档目录。
