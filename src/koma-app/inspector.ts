import { directorActorNames } from "../game-application/airp-director/scene";

const actions = {
  planExpedition: { label: "安排出征", featured: true },
  departExpedition: { label: "确认出发" },
  cancelExpedition: { label: "返回整备" },
  enterEncounter: { label: "进入远征见闻" },
  performEncounter: { label: "同行者对白" },
  respondEncounter: { label: "同行者回应" },
  finishEncounter: { label: "继续探索" },
  chooseEncounter: { label: "回应同行者" },
  skipEncounter: { label: "跳过见闻" },
  beginDayPlan: { label: "开始今日编排" },
  skipDayPlan: { label: "跳过今日编排" },
  planDay: { label: "安排日程", featured: true },
  deliverCommission: { label: "交付委托" },
  enterScene: { label: "进入洋馆场景", featured: true },
  openScene: { label: "场景开场" },
  respondScene: { label: "场内回应" },
  leaveScene: { label: "离场决定" },
  submitSceneSettlement: { label: "场后整理", summary: true },
  confirmSceneSettlement: { label: "确认归档" },
  localSceneSettlement: { label: "仅记程序事实", summary: true },
};

export const inspector = {
  title: "守望者之崖",
  stream: { actions: Object.keys(actions) },
  actions,
  speakers: { ...directorActorNames, kael: "凯尔", narrator: "旁白" },
  tools: {
    propose_expedition: "提交出征安排",
    propose_day_plan: "提交日程", inspect_state: "查阅现况", read_episode: "回看分幕",
    query_memories: "检索往事", read_lore: "查阅世界书",
    read_record: "核对原文", curate_scene_context: "调整本场记忆", add_zone_note: "追加场记",
    activate_lore_entry: "点亮世界书", run_writer: "委派演出", settle_scene: "提交场后整理",
  },
  presets: {
    "abyssa-r8": { label: "场景演出", uiDensity: "stage" },
    offer: { label: "邀约开场", uiDensity: "stage" },
    continue: { label: "点选续谈", uiDensity: "stage" },
    free_text: { label: "自由回应", uiDensity: "stage" },
  },
};
