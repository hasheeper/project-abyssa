# Apps 边界

`src/apps` 存放独立挂载的玩家页面和演示入口。正式页面已经经 game-client 共用存档与应用事务；“独立HTML入口”不等于各自拥有一套玩家进度。

- app 可以组合 game-client、shared、展示内容与素材；不得直接引用另一个 app 或制作工具。
- 页面负责交互、布局、动画及本地选择，不持有正式战斗／成长／经济规则。
- 正式规则属于 game-core，提交与持久化属于 game-application；页面不绕过这些边界修改权威状态。
- 仅实验使用的状态必须留在显式预览或独立实验中，不作为正式新档默认值。

## 当前入口

以下页面也用于预览和静态版对照。Koma 实际可用入口由[作品界面](../koma-app/surface.tsx)决定。Vite 的 10 个 game、7 个 lab 和 5 个 tool 入口由 [config/entries.mjs](../../config/entries.mjs) 登记。

| 目录 | 当前职责与边界 |
| --- | --- |
| `title` | 姓名与起点、续玩、档案管理。Koma 默认内容 30，第一章机制包 31。 |
| `prologue` | 正式序章与CG演出，完成后进入洋馆首晨。 |
| `menu` | 枢纽导航、真实资金／进度、32 槽存读档、设置、记忆手记与图鉴，不直接导入目标app。 |
| `map` | 真实名册、编队、库存整备、庄园／潮声溶洞出征与AIRP安排。 |
| `battle` | 教学、庄园、普通溶洞、事件、AVG、掉落与结算。独立回忆战只在历史版本出现。 |
| `mansion` | 洋馆、自动日程、人物会面、日常、委托与成长。手动生产与施工属旧版。 |
| `shop` | 购买、出售、鉴定、九件进度解锁的通用装备与固定首访。 |
| `character-status` | 角色、成长、记事、单槽装备与艾比希斯授印进度。 |
| `dice` | 旧版独立实验，Koma 已撤下入口。 |
| `settings` | 旧版系统设置。Koma 的供应商与模型绑定由宿主管理。 |
| `catalog`／`loading` | 组件目录与过场实验壳，不是正式冒险内容。 |
| `novel`／`rp` | AVG／NVL与跑团演出实验，独立于正式初章。 |
| `new-shop`／`airp`／`battle-loot` | 商店外观、独立试读、收获结算实验；正式页面只共用必要组件。 |

跨页使用统一导航传递 save／epoch 等身份，由目标页面自己挂载和读取；共享视觉过场位于 shared/transition。复用准入见[shared说明](../shared/README.md)，完整玩法边界见[机制总览](../../docs/GAME_SYSTEMS_AND_CONTENT_SPEC.md)。制作工具在 `src/tools`。
