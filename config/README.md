# 工程基线

环境固定为 Node 26.8.2、npm 11.19.1。先使用 `.nvmrc` 指定的 Node，再执行 `npm ci`。本目录只管理入口、构建与检查，不持有游戏规则或存档，也不导入相邻 rp-style-lab 仓库。

## 启动与产物

| 命令 | 页面／用途 | 输出 |
| --- | --- | --- |
| `npm run build:koma` | 默认试玩，内容 30 | `dist-koma/abyssa.koma-app` |
| `npm run build:koma -- --chapter` | 第一章机制验证，内容 31 | `dist-koma/chapter/abyssa.koma-app` |
| `npm run dev` | 组件目录，5173 | — |
| `npm run dev:game` | 单入口＋十个懒加载路由，5190 | `npm run build:game` → `dist/game` |
| `npm run dev:lab` | catalog／loading／novel／rp／new-shop／airp等实验页，5191 | `npm run build:lab` → `dist/lab` |
| `npm run dev:airp` | 独立AIRP试读，5195 | `npm run build:airp` → `dist/entries/airp` |
| `npm run dev:tools` | 五个制作工具，5192 | `npm run build:tools` → `dist/tools` |
| `npm run build` | UI 包及类型声明 | `dist/ui` |
| 旧 `dev:<name>`／`build:<name>`／`preview:<name>` | 对应页面／默认路由，保留已登记端口 | `dist/entries/<name>` |

`build:all` 构建 ui、game、lab、tools。目标只能清空自己的目录，UI 包 `files` 只包含 `dist/ui`；包导出键保持不变，旧 `dist/index.js` 物理路径已迁移。

### Koma Stage 作品与验收

`npm ci` 通过锁文件安装随仓的 `@koma/protocol` 0.6.0。用 `npm run build:koma` 打包，Vite 在 koma 模式下替换平台入口，服务端 SSR 内联依赖，清单只公开 web，按实际服务端字节写入 SHA-256。运行与验收依赖已安装依赖、已构建的 Koma Stage 0.6.0。验收脚本默认读取相邻的 `../koma-stage`，可通过 `KOMA_STAGE_ROOT` 指向其他检出目录。

```sh
node ../koma-stage/packages/server/dist/main.js --app dist-koma/abyssa.koma-app --data ../abyssa-stage-data
```

第一章机制包使用单独的存档线 `abyssa-d5-31`。以下命令从作品根目录执行。[机制与复跑](../docs/plans/KOMA_STAGE_REMAINING_HANDOFF.md#第一章机制包--内容-31)

```sh
npm run build:koma -- --chapter
npm run check:koma -- --chapter
node ../koma-stage/packages/server/dist/main.js --app dist-koma/chapter/abyssa.koma-app --data ../abyssa-stage-chapter-31
```

打开终端打印的大厅地址。专项测试各用独立临时目录，退出时清理。修改生产代码后先重新构建，以下命令都读取磁盘上的作品包。

```sh
npm run check:koma
npm run check:koma -- --routes
npm run check:koma:surface
npm run check:koma -- --commission
npm run check:koma -- --writer
npm run check:koma -- --daily
npm run check:koma -- --scene
npm run check:koma -- --capacity
npm run check:koma -- --switch
```

第一条验证宿主账本、存读和 32 个不同进度下的目录响应。第二条用正式规则接纳测试计划，对照统一开局的两条路线与历史开局的首通、返馆归队和成长。第三条启动真实大厅和 Chromium（含 2C/2D 浏览器流，可单跑 `--daily`、`--story` 与 `--recovery`），端口默认 45771、45772，`ABYSSA_STAGE_TEST_PORT` 可调整首个端口。浏览器可用 `npx playwright install --only-shell chromium` 安装，或用 `ABYSSA_BROWSER_EXECUTABLE` 指向现有可执行文件。当前包和账本夹具使用内容 30、`abyssa-d5-30`。旧 29 库用原包回放。`--expedition --direct` 验无委托直出，`--expedition` 显式请求规划并验两条路线各三种终局。`--story` 默认临时生成同版 04 槽，也可用 `ABYSSA_STAGE_SOURCE` 指向同存档线返程库目录。交接档和浏览器复跑命令见 [2G 第二批](../docs/plans/KOMA_STAGE_REMAINING_HANDOFF.md#第二批--日度编排与恢复)。

`--writer` 在临时目录装载独立包，用已开放的内容 30 邀约验证宿主离线 GM → Writer、原稿与阅读块、错误回滚、修复和读档。`--daily` 从正式自由行动新档验证每日自动安排、跳过与补排、双人站位、留白与 64 日冷却、`agent.stateVfs` 六人/五人区分与缺席者私密视角隔离、邀约可恢复阅读／暂缓／拒绝／明确承接分叉及 SQLite 重启。`--scene` 验证宿主单激活子区 `activeZone`、零轮撤回与未开场恢复、多轮双串行（自由输入走 `agent` / 确定续轮走 `direct_writer`）、GM 工具（`add_zone_note` / `activate_lore_entry` / `curate_scene_context`）、部分阅读防泄漏、双向汇合分幕结算（含跨幕事件好感上限 2、失败重试、仅记程序事实回退与半结算分叉）及多轮容量冷读实测。另用临时设置检查旧 Fast 到 Writer Lite 的映射、空位回落、显式绑定错误和换绑。GM Lite 可单独绑定，核验命令见宿主 `docs/kernel-0.6-plan.md` 第 7～8 节。核对主书来源和预设顺序可查看构建生成的 `dist-koma/assembly.json`。0.6 内核与 2D-Fix 的先后顺序见[执行交接](../docs/plans/KOMA_STAGE_REMAINING_HANDOFF.md) · [验收记录](../docs/audits/2026-12-27-koma-stage-acceptance.md)

### 静态版对照与工具

所有目标默认关闭远程骰局接口。`--ai` 仅显式开启仍待迁移的旧实验适配器，不是当前 rp-style-lab 的正式接入方案。启动与构建不会自动执行 setup 或创建外部应用。

AIRP试读使用玩家自己的兼容端点，不需要 `--ai`。本地测试配置是开发机上的可选例外，按[配置说明](AIRP_TEST_CONFIG.md)填写被Git忽略的 `airp-test.local.json`，由页面手动选择文件后读取；不打包、不经HTTP提供、不自动发请求。分享模板不含密钥。

Cloudflare Pages本地准备：`npm run prepare:pages`构建game并添加真实404与安全响应头；`npm run check:pages`复核上传清单与已知私密值，`npm run check:pages:browser`执行零模型调用的本机CSP冒烟。三条命令均不登录、不上传。只允许发布`dist/game`，细节见[静态HTTPS发布说明](../docs/deployment/AIRP_STATIC_HTTPS.md)；正式HTTPS／跨域／回退另行验收。

## 新增与修改入口

1. 在 `entries.mjs` 登记 ID、HTML、用途、开发端口、下游页面和动态资源需求。
2. 游戏只有根 `index.html`，指向 `src/game-shell/main.tsx`。页面源码在 `src/apps/<id>`；`route.tsx` 导出页面组件、导入原样式，并在 `src/game-shell/routes.ts` 与共享 route 表登记懒加载入口。实验／工具 HTML 位于 `entries/lab`／`entries/tools`，用 `sourceHtml` 登记源码路径，仍以原扁平 URL 发行。依附既有应用的独立实验可用 `sourceModule` 指向应用内部的 `main.tsx`，例如战利品测试保留在 `battle/loot-lab`，避免跨应用导入。
3. 只有新增一种实际构建策略时才修改 `targets.mjs`／Vite 工厂，不复制整份配置。普通入口可通过运行器直接访问，无需增加配置文件。
4. 执行 `npm run check:entries`、对应目标构建与 `check:output`，补充有必要的浏览器操作检查。

```bash
node scripts/run-target.mjs dev entry:battle --port 5200 --no-open
node scripts/run-target.mjs build entry:title
node scripts/check-build-output.mjs entry:title
```

游戏入口命令均构建同一完整路由壳，区别是默认落点。实验和工具仍按入口依赖构建；往返链接合法，未知页面失败。group 归属表示发行用途，不意味着页面已经拥有完整玩法。Battle 纯规则已在 S1 迁出，统一存档与场景结算已经接入；当前功能边界见项目状态页。

## 输出与资源

`paths.mjs` 限制清理范围，运行器不依赖当前 shell 工作目录。`--outDir` 允许目标自己的目录或显式外部临时目录；不允许覆盖其他目标、仓库根或源码。资源插件读取最终 outDir，骰局首页不会覆盖 game 标题首页。

洋馆动态层图片、十名角色纸娃娃和 studio 漫符参与完整性检查。`paper-dolls`／`emotes` 资源策略按入口复制素材；应用构建向共享组件注入相对素材根路径，组件 props 与 UI 包原有默认值保持兼容。novel／rp 背景通过静态 import 打包；Storybook 也提供相同的素材目录。Vite manifest 用于核对 chunk、CSS 与导入资产。游戏启动插件另外生成完整资源清单与内容缓存Worker，字体已本地化；部署与缓存契约见[资源启动说明](../src/shared/loading/README.md)。实验和工具页保留各自的素材策略。

每次目标构建生成 `dist/reports/<target>.json`，包含排序后的文件、字节数、SHA-256、Node、包管理器和 Git 来源。源码压缩包缺少 Git 时来源标为 null，仍允许构建。

## 验证

```bash
npm run check:baseline
npm run build:all
node scripts/check-package-release.mjs
npm run check:output -- game
npm run check:output -- lab
npm run check:output -- tools
npx playwright install --only-shell chromium
npm run test:smoke
npm run build:entries
npm run check:auxiliary
npm run build-storybook
```

测试位于 `src`：`config/vitest/core.config.ts` 运行无 DOM 的 Node 内核项目，`application.config.ts`运行应用事务，`app.config.ts`运行jsdom前端项目，根配置统一发现并限制并发。`npm test`运行已登记项目；`test:core`／`test:application`／`test:app`可定向执行。构建/边界测试位于 `tests/build`，浏览器检查位于 `tests/smoke`。浏览器服务器没有源码兜底或 SPA fallback，缺失页面／脚本返回 404；端口默认 5199，可用 `ABYSSA_SMOKE_PORT` 调整。已有浏览器二进制可通过 `ABYSSA_BROWSER_EXECUTABLE` 显式指定；CI 默认使用 Playwright 安装的版本。

`npm run check:core` 覆盖无 DOM 类型、AST 依赖边界、Node 测试和独立 ESM 导入；这些检查同时纳入 `check:baseline`。S1 报告写入 `dist/reports/s1`，不会进入 UI 包。使用两种测试环境不代表存在两份规则实现。

`check:auxiliary` 只在临时目录验证静态预览，并核对原分享文件未被改写。主动执行 `build:preview` 仍会更新 `static-preview`。CI 与本地命令相同，不自动部署或发布。

TypeScript 7 不再提供旧的 JavaScript compiler API，静态导航检查使用独立 Babel parser 解析 TS／TSX；Babel 仅属于构建工具依赖，不进入游戏运行包。

开发服务按目标隔离 Vite 依赖缓存：`node_modules/.vite/game`、`node_modules/.vite/entry-new-shop` 等。可同时运行正式游戏与独立测试页；启用 AI 的配置使用独立后缀。避免一个入口优化依赖后覆盖另一个入口的 Three.js / GSAP 文件并引发 `504 Outdated Optimize Dep`。更改此配置后需重启开发服务。
