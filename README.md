# ABYSSA

幻想 JRPG 的前端与规则仓库：洋馆生活、角色 AVG、骰子远征、商店与配装共享一条旅程进度；同时提供 `@abyssa/ui` 组件库、独立演出预览和制作工具。

本地使用 **Koma Stage 0.6.0**。玩法、剧情和演出由作品包提供，宿主管理存档、模型、记忆与恢复。两条存档线各用独立数据目录。

| 用途 | 构建命令 | 存档线 | 教学后入口 |
| --- | --- | --- | --- |
| 默认试玩 | `npm run build:koma` | `abyssa-d5-30` | 潮声溶洞与旧庄园巡守 |
| 第一章机制验证 | `npm run build:koma -- --chapter` | `abyssa-d5-31` | 两趟溶洞与交底 → 庄园五层 → 返馆授印、巡守 → 沙发私答与序引 |

## 从这里开始

| 需要了解 | 文档 |
| --- | --- |
| 完成度、待验项目和下一步 | [当前状态](docs/DESIGN_DECISIONS_AND_CURRENT_STATUS.md) · [第一章与 DEMO 打磨计划](docs/plans/CHAPTER_ONE_POLISH_PLAN.md) |
| 设计方向与作者原稿 | [项目宪法](docs/ABYSSA_CONSTITUTION.md) · [文档索引](docs/README.md) |
| 玩法、战斗、经济和成长 | [游戏机制总览](docs/GAME_SYSTEMS_AND_CONTENT_SPEC.md) |
| GM、Writer、知情范围和恢复 | [AIRP 运行链](docs/architecture/LLM_AND_AIRP.md) |
| 启动、构建和复跑 | [工程配置](config/README.md) · [迁移与验收交接](docs/plans/KOMA_STAGE_REMAINING_HANDOFF.md) |

[旧静态试玩站](https://abyssa-airp-alpha.pages.dev/) 对应 Alpha 发布线。内容 28 的浏览器直连、生产库存与日期货架按旧版本查阅。[静态版机制](docs/archive/design/STATIC_GAMEPLAY_28.md) · [发布台账](docs/deployment/AIRP_STATIC_HTTPS.md) · [源码仓库](https://github.com/hasheeper/project-abyssa)

## 本地运行

使用 [.nvmrc](.nvmrc) 指定的 Node 26.8.2，npm 11.19.1。

```sh
npm ci
npm run build:koma
node ../koma-stage/packages/server/dist/main.js --app dist-koma/abyssa.koma-app --data ../abyssa-stage-data
```

以上示例启动默认试玩。第一章包使用 `dist-koma/chapter/abyssa.koma-app`，启动与复跑命令见[工程配置](config/README.md)。两包的运行都依赖已构建的宿主。

原版对照、演出与制作工具沿用 Vite。

```sh
npm run dev:game   # 旧静态版对照，http://127.0.0.1:5190/
npm run dev:lab    # 组件与演出实验，5191
npm run dev:tools  # 制作工具，5192
```

`npm run dev` 单独打开组件目录；`dev:new-shop`、`dev:battle-loot`、`dev:airp` 提供隔离调试入口。预览假数据不代表正式档案状态。完整入口和端口以 [config/entries.mjs](config/entries.mjs) 为准，目前登记22项：10个 game、7个 lab、5个 tool。

## 构建与检查

```sh
npm run typecheck:core
npm run typecheck:application
npm run typecheck:app
npm run boundaries:check
npm run test:core
npm run test:application
npm run test:app
npm run build:game
npm run check:output -- game
node scripts/check-doc-links.mjs
```

`npm run build` 仅构建 UI 组件库到 `dist/ui/`；`build:game` 输出 `dist/game/`，`build:lab`／`build:tools` 分别输出实验和工具。全量检查使用 `npm run check:baseline`，其中包含工具层检查；已知限制见状态页，不把专项通过写成全仓通过。

浏览器验收、真实模型生成和静态发布是独立工作，不由以上命令自动代表完成。旧静态版发布记录见 [Cloudflare Pages](docs/deployment/AIRP_STATIC_HTTPS.md)。

## 源码职责

```text
src/koma-app/            Koma 作品入口、宿主适配、日程、场景与素材投影
src/game-core/            纯规则、内容合同、战斗与远征状态
src/game-application/     命令、事务、回执、事实与存储接口
src/game-infrastructure/  IndexedDB、模型 HTTP 与其他外部适配
src/game-runtime/         内容装配、查询、模型驱动
src/game-client/          会话、导航、共享业务界面
src/game-shell/           单入口路由、页面加载与样式隔离
src/apps/                正式页面及独立预览
src/content/             版本化玩法与剧情表现数据
src/shared/              UI、AVG／NVL、固定舞台、动效与工具
src/assets/              正式美术和授权说明
src/tools/               美术与内容制作工具
```

游戏规则经应用命令提交；UI 根据已提交状态演出。模型在受限协议内规划剧情和奇物文案，不能自行改写钱包、战斗或发放物品。应用间不直接互相导入，`shared` 不反向依赖游戏业务。详见 [application](src/game-application/README.md)、[client](src/game-client/README.md) 和 [shared](src/shared/README.md)。

固定场景在1600×900 Stage 内制作并统一等比适配，避免画布内部用视口单位重复缩放。组件和类型从 [src/index.ts](src/index.ts) 导出；图标授权、角色标定、素材来源在各资产目录保留。

## 素材与文案维护

```sh
npm run icons:sync
npm run icons:check
npm run emotes:build
npm run emotes:check
npm run pack:setting
```

手册编辑源为 [handbook.json](src/content/presentation/tutorial/handbook.json)，剧情在 [scenes](src/content/presentation/scenes)。作者原稿、冻结 r8 文风样本与素材授权不能当作过时工程日志删除；具体入口见文档索引。
