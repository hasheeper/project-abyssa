# 玩法手册局部图与截图来源

战前「玩法总览」与战中「玩法手册」共用[读页组件](../../apps/battle/presentation/GameHandbook.tsx)。存档的 `contentVersion` 决定正文和图片。内容 29 起读取[现行手册](../../content/presentation/tutorial/handbook.json)，早期版本另取[规则差异](../../content/presentation/tutorial/handbook-legacy.json)。阅读和翻页只影响当前界面。

## 内容 30／31

2026-12-30 截自内容 31 的 Koma Stage 0.6.0 战斗界面，画布 1600×900。内容 30 的教学编队、事件与本轮读数相同。坐标依次为左、上、宽、高，单位为像素。

| 素材 | 教学位置 | 画面与读数 |
| --- | --- | --- |
| [v2/intents.jpg](v2/intents.jpg) | `T2.R2.guard-bow` | 第二层第二轮，弩手攻击 2，倍率 ×1.25，已入袋 304 G。六区位置和操作栏均取自这张图。 |
| [v2/event-detail.png](v2/event-detail.png) | `E1.attempt` | 点选诺玛后、投骰前，成功面 4/6。裁切 `864 199 145 167`。 |
| [v2/factor-detail.png](v2/factor-detail.png) | `T3.R1.end` | 第三层首轮结算前总倍率 ×1.50。裁切 `1128 184 181 73`。 |
| [hand-detail.png](hand-detail.png) | `T3.R1.end` | 两包都复用原图中的两对、沉眠空面和金铭。四个清醒命数依次为 2、2、5、5。 |
| [hand-preview.png](hand-preview.png) | 同上 | 两对与金铭合计 +0.30。回合结束后的总倍率 ×1.95 见[算例](../../../docs/architecture/TUTORIAL_RULES_AND_RECOVERY.md#5-结算与隔离)。 |

首页用 SVG `viewBox` 放大攻击意图与生命 `672 130 248 280`、队员卡和骰子 `300 430 282 348`、底部操作栏 `325 784 680 68`。敌人的意图在上方，生命在脚下。编号和引线由组件绘制，复核时检查标记与读数的相对位置。

复拍时在临时 Stage 数据目录启动教学，按[回放驱动](../../game-core/session/testing/tide-guided-g2.ts)推进到表中的操作前。通过正常恢复入口打开战斗，收起操作指引，等待字体、图片及战斗动画就绪。拍摄时隐藏教学浮层和宿主工作台把手。更新素材后重新构建两包，检查战前、战中入口和图注。构建及复跑见[运行说明](../../../config/README.md)。

## 旧版来源

2026-09-13 的内容 11 使用 `tide.guide.v1`。根目录四张 1600×900 JPEG 及其裁片来自隔离浏览器中的正式战斗。旧版首页的生命与意图均在敌人头顶，放大区域为 `811 137 111 63`。

| 原图与位置 | 裁片及区域 | 用途 |
| --- | --- | --- |
| dice.jpg · T1.R1.kael.fix | 全图留存 | 骰面操作来源 |
| intents.jpg · T2.R2.guard-bow | intent-detail.png · `405 135 510 445` | 旧版首页使用全图，局部仅作来源留存 |
| event.jpg · E1.attempt | event-detail.png · `866 188 145 167` | 艾洛拉已选中，尚未判定 |
| rewards.jpg · T3.R1.end | hand-detail.png · `310 650 710 132` | 两对、沉眠及金铭 |
| 同上 | hand-preview.png · `640 795 132 46` | 两对预览 +0.30 |
| 同上 | factor-detail.png · `1128 184 181 73` | 内容 11 单层教学结算前总倍率 ×2.97 |

旧版复拍入口为 `npm run build:game` 和 [capture-tutorial-overview.mjs](../../../scripts/capture-tutorial-overview.mjs)。脚本写入本目录根部，更新两张共用裁片时还要用现行 T3 核对骰面、顺序和读数。

骰面结构、六种战面、花色、品质与力度 1～5 使用 `ExpeditionFlatDieFrame`。命数与花色取左上角 96×96，品质取右上角 76×76。空面使用 `blank-cross.svg`，命数沉眠单独显示。补给图标复用 `supplyArt`，按表格逐行对齐，现行五种、旧版七种。
