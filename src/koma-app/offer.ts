import { z, zoneInjection, zoneState, type Json, type PlayerMessage } from "@koma/protocol";
import { airpPhaseIndex, directorActorLocation, directorDay, medicineReward } from "../game-core/session";
import type { D5GameRecord } from "../game-application";
import { airpEligible } from "../game-application/versions/airp-boundary";
import { registeredPatrol } from "../game-application/airp-director/commissions";
import type { DirectorEvent, DirectorPlanningContext } from "../game-application/airp-director/contracts";
import { finalQuestion, medicineCase, privateProfile } from "../game-application/airp-director/chapter";
import { canFinishStageScene, onSiteAction } from "../game-application/airp-director/stage-progress";
import { directorEntrance, directorEventSceneId, projectDirectorScene } from "../game-application/airp-director/context";
import { directorReplyBriefV20 } from "../game-application/airp-director/event-brief-v20";
import { journalLocation, phaseNames } from "../game-runtime/memory-journal/common";
import { directorActorNames } from "../game-application/airp-director/scene";
import { pendingHomeBoundary } from "../game-application/airp-game/home";
import { catalog } from "./catalog";
import { currentActorLocations, dailyWeather, canPlanToday, dailyModelSamples, effectiveDirectorContext, effectiveDirectorState } from "./daily";
import type { PendingSceneSettlement } from "./settlement";
import { sceneTruthSchema, sceneTruthUpdateSchema } from "./scene-truth";
import { performance, type Offer } from "./writer";
import { witnessedEncounters } from "./encounter";

export const offerRequest = z.strictObject({eventId: z.string().min(1), locationId: z.string().min(1)});
export const delivery = offerRequest.extend({value: performance}).strict();

/** Legacy 2C session shape retained optionally on stateSchema for backward checkpoint decoding. */
export const offerSession = z.strictObject({
  eventId: z.string().min(1),
  sceneId: z.string().min(1),
  floorId: z.string().min(1),
  locationId: z.string().min(1),
  actorIds: z.array(z.string().min(1)).min(1).max(6),
  cursor: z.int().nonnegative(),
  attitude: z.int().min(0).max(2).optional(),
  paused: z.boolean(),
});
export type OfferSession = z.infer<typeof offerSession>;

/** Per-turn record inside an active Stage zone. */
export const sceneTurnRecord = z.strictObject({
  turn: z.int().positive(),
  floorId: z.string().min(1),
  mode: z.enum(["offer", "continue", "free_text"]),
  lane: z.enum(["agent", "direct_writer"]),
  authored: z.literal(true).optional(),
  playerInput: z.string().optional(),
  playerOrigin: z.enum(["option", "free_text"]).optional(),
  value: performance,
  readCount: z.int().nonnegative(),
  readFactId: z.string().min(1).optional(),
  readRevision: z.int().nonnegative().optional(),
  suggestedClose: z.boolean(),
});
export type SceneTurnRecord = z.infer<typeof sceneTurnRecord>;

/** Single active scene zone backed by Koma Stage ZoneState (zoneId === entry floorId). */
export const abyssaZone = z.strictObject({
  ref: zoneState.extend({
    injections: z.array(zoneInjection.extend({ knownBy: z.array(z.string()).optional() })),
  }),
  kind: z.enum(["offer", "action", "feedback", "result", "followup"]),
  eventId: z.string().min(1),
  sceneId: z.string().min(1),
  cardId: z.string().min(1),
  locationId: z.string().min(1),
  actorIds: z.array(z.string().min(1)).min(1).max(6),
  playerName: z.string().min(1),
  paused: z.boolean(),
  truth: sceneTruthSchema.optional(),
  truthUpdates: z.array(sceneTruthUpdateSchema).optional(),
  turns: z.array(sceneTurnRecord),
});
export type AbyssaZone = z.infer<typeof abyssaZone>;

export const MAX_SCENE_TURNS = 12;

export const enterSceneRequest = offerRequest;
export const openSceneRequest = z.strictObject({ eventId: z.string().min(1) });
export const respondSceneRequest = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("option"),
    eventId: z.string().min(1),
    turn: z.int().positive(),
    index: z.int().min(0).max(2),
    check: z.boolean().optional(),
  }),
  z.strictObject({
    kind: z.literal("free_text"),
    eventId: z.string().min(1),
    turn: z.int().positive(),
    text: z.string().trim().min(1).max(300),
  }),
]);
export const readSceneRequest = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("advance"),
    eventId: z.string().min(1),
    turn: z.int().positive(),
    cursor: z.int().nonnegative(),
  }),
  z.strictObject({ type: z.literal("pause"), eventId: z.string().min(1) }),
  z.strictObject({ type: z.literal("resume"), eventId: z.string().min(1) }),
]);
export const leaveSceneRequest = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("finish"),
    eventId: z.string().min(1),
    authorizeSettlement: z.boolean().optional(),
  }),
  z.strictObject({
    decision: z.literal("accept"),
    eventId: z.string().min(1),
    choiceId: z.string().min(1),
    authorizeSettlement: z.boolean().optional(),
  }),
  z.strictObject({
    decision: z.literal("defer"),
    eventId: z.string().min(1),
    authorizeSettlement: z.boolean().optional(),
  }),
  z.strictObject({
    decision: z.literal("decline"),
    eventId: z.string().min(1),
    authorizeSettlement: z.boolean().optional(),
  }),
]);
export const deliverSceneTurnPayload = z.strictObject({
  eventId: z.string().min(1),
  locationId: z.string().min(1),
  turn: z.int().positive(),
  mode: z.enum(["offer", "continue", "free_text"]),
  lane: z.enum(["agent", "direct_writer"]),
  playerInput: z.string().optional(),
  playerOrigin: z.enum(["option", "free_text"]).optional(),
  truth: sceneTruthSchema.optional(),
  truthUpdate: z.string().trim().min(1).max(240).optional(),
  value: performance,
  suggestedClose: z.boolean(),
});

// Keys intentionally sort alphabetically (angle -> dynamics -> guard) and `blueprint`
// sorts before `direction`/`focus`/`tone`, ensuring models think BEFORE writing the brief.
export const sceneBlueprint = z.strictObject({
  angle: z.string().trim().min(1).max(450).describe(
    "锁住本场打破例行的具体小事与凯尔此刻的客观入场处境（已在场共事、自带事由上门或赴约等，避免无钩子过场或空手路过）",
  ),
  dynamics: z.string().trim().min(1).max(450).describe(
    "仅内部构思：在场角色此刻真正在意什么、凯尔的自然切入点在哪；核心钩子留给互动展开，不把心理或台词抄进公开 direction",
  ),
  guard: z.string().trim().min(1).max(400).describe(
    "点出本场要避开的常识坑、角色位次越界或跨地点转场风险",
  ),
});

const publicBrief = z.strictObject({
  direction: z.string().trim().min(1).max(260).optional().describe(
    "2～3 句直白现场事实（约 80～120 字）：交代凯尔为何在场、站位、眼前这一件具体小事与起手动作（首轮顺手融入 visibleTell 明面线索）；不写心理、情绪副词、台词或写作元指令",
  ),
  focus: z.string().trim().min(1).max(160).describe("眼前正在发生的那一件具体小事（1 句直白事实）"),
  suggestClose: z.boolean().optional().describe("仅在本轮已抵达自然停顿点、适合亮起非侵入离场提示时为 true"),
  tone: z.string().trim().min(1).max(80).optional().describe("一两个直白短词标出此刻气氛，随具体情景自然变化"),
  truth: sceneTruthSchema.optional().describe(
    "首轮（offer）必设的单场微真相与明线索（玩家永久不可见，持久供本场后续所有轮次 Writer 与散场结算作客观准绳）；续轮无需重复填写",
  ),
  truthUpdate: z.string().trim().min(1).max(240).optional().describe(
    "仅在自由输入或检定轮出现客观新演进（底牌揭开、局势转折或达成新实情）时追加一句，供后续轮次继续沿用",
  ),
});

export const assignment = z.strictObject({
  presetId: z.literal("abyssa-r8"),
  mode: z.enum(["offer", "continue", "free_text"]),
  decision: z.enum(["await-player", "suggest-close"]),
  brief: z.strictObject({
    blueprint: sceneBlueprint.describe(
      "先填此导演构思蓝图（仅后台与审计可见，系统自动剥离绝不发给 Writer），再填公开现场简报",
    ),
    ...publicBrief.shape,
  }),
});

/** Writer-facing projected assignment after `projectBrief` physically strips `blueprint`. */
export const publicAssignment = z.strictObject({
  presetId: z.literal("abyssa-r8"),
  mode: z.enum(["offer", "continue", "free_text"]),
  decision: z.enum(["await-player", "suggest-close"]),
  brief: publicBrief,
});

export const direction: Record<string, string> = {
  situation: "从眼前的物件或动作自然引出人物的难处。",
  request: "把当事人的具体请求说清楚，停在玩家表态前。",
  motivation: "通过当事人的言行带出她提出请求的缘由。",
};

function sceneForm(event: DirectorEvent) {
  return event.origin === "bond" || event.origin === "cognition" ? event.origin : event.card.form;
}

function playable(event: DirectorEvent) {
  return (event.status === "offered" && event.role === "offer") ||
    (event.status === "waiting-action" && event.role === "action" && event.actionPhase === null) ||
    canFinishStageScene(event);
}

function sceneChoices(event: DirectorEvent) {
  if (event.role === "action") return event.card.actions[event.actionIndex].choices;
  if (event.role === "offer") return onSiteAction(event)?.choices ?? event.card.choices;
  return [];
}

function finishLabel(event: DirectorEvent) {
  if (event.origin === "cognition") return "记下这次回答";
  if (event.origin === "bond") return "完成羁绊突破";
  if (event.role === "feedback") return "确认反馈";
  if (event.role === "result") return "确认结果";
  return "结束这段日常";
}

export function sceneDecision(event: DirectorEvent, input: z.infer<typeof leaveSceneRequest>) {
  const eventId = event.id;
  if (input.decision === "finish" && canFinishStageScene(event)) {
    return { label: finishLabel(event), command: { type: "airp-director-stage-finish", homeVersion: 1, eventId, sceneId: directorEventSceneId(event) } };
  }
  if (input.decision === "defer" && event.status === "offered") {
    return { label: "暂缓此事", command: { type: "airp-director-defer", eventId } };
  }
  if (input.decision === "decline" && event.role === "offer") {
    return { label: "这次不接", command: { type: "airp-director-decline", eventId } };
  }
  if (input.decision === "accept") {
    const choice = sceneChoices(event).find(c => c.id === input.choiceId);
    if (!choice) throw Error("没有这个可执行选项");
    const inline = onSiteAction(event);
    const choiceId = inline && event.card.choices.length === 1 ? event.card.choices[0].id : choice.id;
    const prefix = inline || event.role === "action" ? "确认行动" :
      event.card.form === "sortie" ? "接下委托" : event.card.actions.length ? "接受邀约" : "结束日常";
    return {
      label: `${prefix}：${choice.label}`,
      command: { type: "airp-director-choose", eventId, choiceId, ...(inline && { actionChoiceId: choice.id }) },
    };
  }
  throw Error("当前步骤不支持这个决定");
}

/** Only participants in a read encounter may quote it. The client supplies no run or item data. */
function homeSituation(record: D5GameRecord, event: DirectorEvent, actorIds: string[]) {
  const binding = event.binding;
  const confirmed = event.role === "result" && event.delivery?.status === "confirmed";
  const runId = confirmed ? event.delivery?.runId : event.role === "feedback" ? binding?.runId : undefined;
  if (!runId) return;
  const item = record.airpDirector?.questItems?.find(row => row.item.instanceId === event.delivery?.itemInstanceId);
  const terminal = record.snapshot.campaign.settlements.find(t => t.runId === runId);
  if (!terminal) throw Error("本次巡守尚未结算");
  const plan = record.airpGame?.gm.jobs.find(j => j.frames[0].departure.runId === runId);
  const jobs = plan && record.airpGame?.nodes[plan.id]?.jobs;
  const witnessed = jobs && witnessedEncounters(jobs, actorIds);
  const cleared = !!item || !!binding && record.facts.some(f => f.kind === "journey" && f.runRef?.id === runId &&
    event.evidenceIds.includes(f.id) && !record.retractedFactIds.includes(f.id) &&
    f.payload.events.some(row => row.type === "room-completed" && (row.payload as {roomId?: string}).roomId === binding.roomId));
  return {
    route: terminal.routeId, party: terminal.partyIds, outcome: terminal.outcome, deepestLayer: terminal.deepestLayer,
    targetCleared: cleared, witnessed,
    perspective: actorIds.map(id => ({id, role: terminal.partyIds.includes(id) ? "随队，只回引亲历对白" : "留守，只知返程结果与当面交接"})),
    ...(item && {item: item.item.label}),
    delivery: confirmed ? "已由玩家交付，同场承接这趟返程和收件反应。" :
      event.delivery ? "目标在玩家手中，等待玩家另行交付" : "未带回目标，仍可重试",
  };
}

/** Use one real shared experience. The current scene already has its own history. */
function bondSituation(record: D5GameRecord, event: DirectorEvent) {
  const {giverId, synopsis, motivation} = event.card;
  let memory;
  for (const fact of [...record.facts].reverse()) {
    if (record.retractedFactIds.includes(fact.id)) continue;
    if (fact.kind === "progression" && fact.payload.type === "expedition-settled") {
      const {terminal} = fact.payload;
      if (terminal.routeId === catalog.data.tutorial?.routeId || !terminal.partyIds.includes(giverId)) continue;
      const route = terminal.routeId === "tide-reef.ordinary" ? "潮声溶洞"
        : terminal.routeId === catalog.data.manor?.firstClearRouteId ? "旧庄园首战" : "旧庄园巡守";
      memory = {day: fact.worldTime.day, route, outcome: terminal.outcome};
      break;
    }
    if (fact.kind !== "airp-director") continue;
    const command = fact.payload.command;
    if (command.type === "airp-director-stage-read" && command.eventId !== event.id && command.actorIds.includes(giverId)) {
      memory = {day: fact.worldTime.day, lines: command.lines.slice(-2)};
      break;
    }
  }
  if (giverId === "marietta" && !memory && record.snapshot.campaign.giftGrantId) memory = {shared: "亲手交过整备赠礼"};
  if (giverId !== "norma") return {synopsis, motivation, memory,
    anchor: "两人独处。取确有其事的一件小事作引，首轮停在玩家可以点破的地方。回应后顺着实际选择推进，不替玩家表态。只演眼前的破例，私史留白。"};
  return {
    synopsis, motivation, memory,
    anchor: "诺玛和凯尔独处。从共同经历挑一件小事作引子，垫钱的细节在本场揭开。首轮给玩家留出点破漏账、连糖一起批、多推过银币的机会。按实际回应演，不代玩家作决定。让诺玛发现自己的照应也有人惦记。她兜帽铁环轻响，咬碎糖，顺势把大小姐和小神官搞不定的麻烦划进自己地盘，下次进城的棒棒糖得 BOSS 去挑。保留兜帽，不揭私史。银币只入戏。",
  };
}

// Both GM and Writer get a projection of the same eligible event. No caller
// supplies the cast, prose, private planner state or the outcome of a choice.
export function projectOffer(
  record: D5GameRecord,
  payload: Json,
  options: { allowRead?: boolean } = {},
): Offer {
  const {eventId, locationId} = offerRequest.parse(payload);
  const state = effectiveDirectorState(record);
  const event = state?.events.find(item => item.id === eventId);
  const sceneId = event ? directorEventSceneId(event) : "";
  if (event?.origin === "cognition" && !record.airpDirector?.reefReading) throw Error("先完成首趟返馆");
  if (!state || !event || !playable(event) || state.reading ||
      event.dialogueTurn || (!options.allowRead && event.readSceneIds.includes(sceneId)) ||
      record.snapshot.run || pendingHomeBoundary(record)) throw Error("当前没有可演出的邀约");
  const campaign = record.snapshot.campaign;
  const input = {head: record.head, before: campaign, after: campaign, facts: record.facts,
    retracted: record.retractedFactIds, group: [], run: null};
  const context = effectiveDirectorContext(record)!;
  if (directorEntrance(event, context)?.locationId !== locationId) throw Error("邀约地点或时段已变更");
  const scene = projectDirectorScene(catalog, state, event, input);
  const {actorIds} = scene;
  const {eventBrief} = directorReplyBriefV20(scene);
  const action = event.card.actions[event.actionIndex];
  const situation = event.origin === "cognition" ? {
    observed: event.card.synopsis, question: event.card.motivation,
    when: directorDay(event.fromPhase) === campaign.clock.day ? "今天的见闻" : "第" + directorDay(event.fromPhase) + "日看到的事，今天想起来才问。",
    anchor: "沙发独处。首轮让艾比希斯把这个问题问出口，给玩家不同的真实答法。回应轮接住他的原话，把理解试用在眼前的小事上。别替他答，别给答案评好坏。",
  } : event.origin === "bond" ? bondSituation(record, event) : event.role === "offer" ? {
    synopsis: eventBrief.synopsis, motivation: eventBrief.motivation,
    ...("request" in eventBrief && {request: eventBrief.request, constraints: eventBrief.constraints}),
  } : {
    role: event.role, intent: scene.intent, home: homeSituation(record, event, actorIds),
    ...((event.role === "action" || event.role === "feedback") && { action: action.intent, outcome: event.actionOutcome }),
    ...(event.role === "result" && { reportedChoice: event.selected.at(-1)?.label }),
  };
  const { day, phase } = campaign.clock;
  const cast = [scene.playerName, ...actorIds.map(id => directorActorNames[id])];
  const place = event.origin === "cognition" ? "客厅沙发" : journalLocation(locationId) ?? locationId;
  const intent = `第${day}日${phaseNames[phase]}，${place}。${cast.join("、")}在场。`;
  return {
    eventId, sceneId, locationId, actorIds, playerName: scene.playerName,
    cardId: scene.card.id, role: scene.role, form: sceneForm(event), title: scene.card.title, intent, situation: JSON.stringify(campaign.chapterStory && medicineCase(event)
      ? {...situation, reward: "交还空药箱并结案后小队领取 " + medicineReward + " G。"} : situation),
    ...(canFinishStageScene(event) && {homeStep: privateProfile(event) ?? (event.actionOutcome === "failed" ? "failed" : event.role)}),
    ...(action?.kind === "patrol" && { objectiveId: action.objectiveId }),
    choices: sceneChoices(event).map(c => ({id: c.id, label: c.label})),
  };
}

export function describeScenePlayer(zone: AbyssaZone | null | undefined, record: D5GameRecord | null, action: string, payload: Json): PlayerMessage | undefined {
  if (!zone || !record) return undefined;
  if (action === "respondScene" || action === "localSofaTurn") {
    const parsed = respondSceneRequest.safeParse(payload);
    if (!parsed.success || parsed.data.eventId !== zone.eventId) return undefined;
    if (parsed.data.kind === "free_text") {
      return { text: parsed.data.text, playerOrigin: { method: "free_text" } };
    }
    const last = zone.turns.at(-1);
    if (!last || last.turn !== parsed.data.turn) return undefined;
    const text = last.value.choices[parsed.data.index];
    if (!text) return undefined;
    return { text, playerOrigin: { method: "option" } };
  }
  if (action === "leaveScene") {
    const parsed = leaveSceneRequest.safeParse(payload);
    if (!parsed.success || parsed.data.eventId !== zone.eventId) return undefined;
    const event = effectiveDirectorState(record)?.events.find(e => e.id === zone.eventId);
    if (event) return { text: sceneDecision(event, parsed.data).label, playerOrigin: { method: "action" } };
  }
  return undefined;
}

function nextMeeting(event: DirectorEvent, context: DirectorPlanningContext) {
  const step = event.role === "action" || event.role === "feedback" ? event.card.actions[event.actionIndex] : null;
  const actorId = step?.actorId ?? event.card.giverId;
  const locationId = step?.locationId ?? event.card.locationId;
  const { phase } = context.world;
  const waitUntil = step?.kind === "wait" && event.actionPhase !== null ? event.actionPhase + step.phases : phase;
  const earliest = Math.max(phase, event.deferredUntil, waitUntil);
  const time = [earliest, earliest + 1, earliest + 2, earliest + 3].find(at =>
    (context.world.schedule && (event.card.form === "vignette" || event.card.form === "sortie")
      ? context.world.schedule.meetings.some(m => m.eventId === event.id && m.phase === at)
      : directorActorLocation(context.capabilities, context.world, actorId, at) === locationId) &&
    (event.status !== "offered" || event.expiresPhase === null || at < event.expiresPhase));
  const place = journalLocation(locationId) ?? locationId;
  const when = time === undefined ? null : `第 ${directorDay(time)} 日${Object.values(phaseNames)[time % 4]}`;
  const hint = when ? `${when}，到${place}找${directorActorNames[actorId]}。` : "当前没有可会面的时段。";
  return { actorId, place, hint, waiting: waitUntil > phase, deferred: event.deferredUntil > phase };
}

// Ordinary isolated Writer calls occupy the branch queue. Derive greetings from this return
// so changing the phase, departing again or switching branches cannot publish a stale reply.
function returnGreetings(record: D5GameRecord, residents: string[], phase: number) {
  const greetings: Record<string, string> = {};
  if (record.snapshot.run) return greetings;
  const last = record.snapshot.campaign.settlements.at(-1);
  if (!last) return greetings;
  const fact = record.facts.find(f => f.kind === "progression" && f.payload.type === "expedition-settled" &&
    f.payload.terminal.id === last.id && !record.retractedFactIds.includes(f.id));
  if (fact?.kind !== "progression" || fact.payload.type !== "expedition-settled" ||
      airpPhaseIndex(fact.worldTime.day, fact.worldTime.phase) + 1 !== phase) return greetings;
  const {terminal} = fact.payload;
  if (terminal.routeId === catalog.data.tutorial?.routeId) return greetings;
  const atHome: Record<string, string> = {
    abyssa: terminal.outcome === "wipe" ? "你身上都是泥。坐这边，这张椅子已经脏了。" : "你回来了。坐这里，我刚才把你的位子占了。",
    marietta: terminal.outcome === "extracted" ? "比预计的早些。茶还在炉上，请稍候。" : "欢迎回来。外衣给我，靴子就放在门边吧。",
    norma: "回来啦？快给我讲讲，路上碰着什么好玩的了？",
    eustice: "人都到齐了？好，我去把门闩上。",
    elora: "回来啦，先让我看看你的手，有没有擦破？",
    kororo: "唔……我还以为是风把门吹开了呢。",
    tibby: "哎呀，熟客回来了，肯让我先瞧一眼你的行囊吗？",
  };
  const together: Record<string, [string, string, string]> = {
    norma: ["走到底了！我得找个地方把靴子里的沙倒出来。", "剩下那段路，下回换我带头！", "嘶……今天这跟头，我可记住了。"],
    eustice: ["这趟走完了，我去把剑擦干净。", "收队的时机正好，趁现在把装备整一整。", "下回我守前面，别再跟丢了。"],
    elora: ["总算走到底了，坐一会儿再拆行囊吧。", "早点回来也好，我还想再检查一遍药囊。", "你先坐下，我去拿干净的绷带。"],
    kororo: ["一口气走到头……现在可以睡了吧。", "今天就走到这儿，剩下的路又不会跑。", "唔……让我在这儿缓一会儿。"],
    marietta: ["一路辛苦了。请把行囊交给我。", "余下的路，下次再一道走吧。", "先休息，东西等明天再收拾。"],
  };
  const hurt: Record<string, string> = {
    norma: "先别碰我那条腿……嘶，搭把手。",
    eustice: "我自己能走。慢些就好。",
    elora: "我先给自己包一下，药囊递给我好吗？",
    kororo: "扶我一下……今天的楼梯怎么这么长。",
    marietta: "能借一下您的手臂吗？到门口就好。",
  };
  const outcome = terminal.outcome === "cleared" ? 0 : terminal.outcome === "extracted" ? 1 : 2;
  const {party} = fact.payload.finalRun.run;
  for (const id of residents) {
    const member = party.find(actor => actor.id === id);
    const line = !member ? atHome[id] : member.hp === 0 && terminal.outcome !== "wipe" ? hurt[id] : together[id]?.[outcome];
    if (line) greetings[id] = line;
  }
  return greetings;
}

/** Public, player-visible mansion overview for Surface. Never exposes unpublished plans or GM secrets. */
export function projectMansionView(
  record: D5GameRecord,
  zone: AbyssaZone | null | undefined,
  pendingSettlement: PendingSceneSettlement | null | undefined,
) {
  const campaign = record.snapshot.campaign;
  const phaseIndex = airpPhaseIndex(campaign.clock.day, campaign.clock.phase);
  const day = directorDay(phaseIndex);
  const eligible = airpEligible(campaign, catalog);
  const state = effectiveDirectorState(record);
  const context = effectiveDirectorContext(record);
  const availableActorIds = context ? [...context.world.availableActorIds] : [...campaign.availableCharacterIds];
  const actorLocations = currentActorLocations(context);
  const available = state && context ? state.events.flatMap(event => {
    const entrance = directorEntrance(event, context);
    if (!entrance) return [];
    const registered = registeredPatrol(event);
    if (event.status !== "offered" && event.status !== "accepted" && event.status !== "waiting-action"
      && event.status !== "feedback" && event.status !== "ready") return [];
    return [{
      eventId: event.id,
      actorId: entrance.actorId,
      locationId: entrance.locationId,
      title: event.card.title,
      form: sceneForm(event),
      status: event.status,
      role: event.role,
      actionPhase: event.actionPhase,
      registered,
      canDeliver: event.status === "ready" && event.role === "result" && event.delivery?.status === "pending" &&
        !zone && !pendingSettlement && !record.snapshot.run && !campaign.activeStoryId,
      hasSavedOffer: zone?.eventId === event.id,
      canOpenOffer: playable(event) && !pendingSettlement && (!zone || zone.eventId === event.id),
    }];
  }) : [];
  const entrances = available.filter(e => e.form !== "cognition");
  const sofa = record.airpDirector?.reefReading ? available.filter(e => e.form === "cognition").map(e => ({
    ...e, required: e.eventId === "cognition:" + finalQuestion,
  })).sort((a, b) => Number(b.required) - Number(a.required)) : [];
  const imprints = state?.imprints ?? [];
  const today = state?.days.find(d => d.day === day);
  const morningNote = state?.events.some(e => e.status === "planned" && today?.morningNote?.includes(e.card.title))
    ? undefined : today?.morningNote;
  const activityPhases = new Set<number>();
  for (const e of state?.events ?? []) {
    if (e.status === "planned" && e.fromPhase >= phaseIndex) activityPhases.add(e.fromPhase);
  }
  for (const meeting of context?.world.schedule?.meetings ?? []) {
    if (directorDay(meeting.phase) === day) activityPhases.add(meeting.phase);
  }
  const tasks = state && context ? state.events
    .filter(e => e.origin !== "cognition" && e.publishedPhase !== null && e.status !== "reserve" && e.status !== "cancelled")
    .map(e => ({
      eventId: e.id, title: e.card.title, status: e.status, role: e.role, closeReason: e.closeReason,
      giverId: e.card.giverId, form: sceneForm(e),
      reward: campaign.chapterStory && medicineCase(e) ? medicineReward : undefined,
      meeting: e.endedPhase === null && !registeredPatrol(e) ? nextMeeting(e, context) : null,
    })) : [];
  const blocked = !!zone || !!pendingSettlement;
  return {
    eligible,
    day,
    phase: campaign.clock.phase,
    phaseIndex,
    dayPlanned: !!today,
    morningNote,
    weather: dailyWeather(record),
    activityPhases: [...activityPhases].sort((a, b) => a - b),
    hasMeeting: entrances.some(e => e.canOpenOffer || e.canDeliver),
    hasRequiredStory: !!context?.world.requiredStoryIds.length,
    canPlanDay: canPlanToday(record, blocked),
    availableActorIds,
    greetings: returnGreetings(record, availableActorIds, phaseIndex),
    actorLocations,
    entrances, sofa, imprints, tier: imprints.length >= 2 ? 1 : 0,
    tasks,
  };
}

/** Public active-zone reading & continuation view for Surface. Strips internal floorId & GM state. */
export function projectSceneView(record: D5GameRecord, zone: AbyssaZone) {
  const state = effectiveDirectorState(record);
  const event = state?.events.find(e => e.id === zone.eventId);
  if (!state || !event) return undefined;
  const context = effectiveDirectorContext(record);
  const reachable = !!context && directorEntrance(event, context)?.locationId === zone.locationId;
  const phaseIndex = airpPhaseIndex(record.snapshot.campaign.clock.day, record.snapshot.campaign.clock.phase);
  const current = zone.turns.at(-1);
  const turnReadComplete = current ? current.readCount >= current.value.lines.length : false;
  const anyTurnReadComplete = zone.turns.some(t => t.readCount >= t.value.lines.length);
  return {
    zoneId: zone.ref.zoneId,
    zoneTurn: zone.ref.zoneTurn,
    eventId: zone.eventId,
    title: event.card.title,
    form: sceneForm(event),
    role: event.role,
    onSite: !!onSiteAction(event),
    canFinish: turnReadComplete && canFinishStageScene(event) && (!privateProfile(event) || zone.turns.length >= 2),
    finishLabel: finishLabel(event),
    locationId: zone.locationId,
    phase: phaseIndex,
    actorIds: zone.actorIds,
    paused: zone.paused,
    reachable,
    awaitingOpening: zone.ref.zoneTurn === 0,
    authored: !!current?.authored,
    canContinue: !(current?.authored && current.turn >= 2) && !zone.paused && reachable && turnReadComplete && zone.turns.length < MAX_SCENE_TURNS,
    suggestedClose: current?.suggestedClose ?? false,
    currentTurn: current ? {
      turn: current.turn,
      mode: current.mode,
      lane: current.lane,
      playerInput: current.playerInput ?? null,
      lines: current.value.lines,
      choices: current.value.choices,
      cursor: Math.min(current.readCount, current.value.lines.length),
      readComplete: turnReadComplete,
    } : null,
    historyTurns: zone.turns.slice(0, -1).map(t => ({
      turn: t.turn,
      playerInput: t.playerInput ?? null,
      lines: t.value.lines.slice(0, t.readCount),
      readCount: t.readCount,
    })),
    readComplete: anyTurnReadComplete,
    choices: anyTurnReadComplete ? sceneChoices(event).map(c => ({id: c.id, label: c.label})) : [],
    canDefer: !zone.paused && zone.ref.zoneTurn >= 1 && event.status === "offered" && reachable,
    canDecline: !zone.paused && zone.ref.zoneTurn >= 1 && event.status === "offered" && event.role === "offer" && reachable && anyTurnReadComplete,
  };
}

/** Public pending settlement view for Surface. Strips internal hashes/floorIds. */
export function projectPendingSettlementView(pending: PendingSceneSettlement) {
  return {
    decisionId: pending.decisionId,
    eventId: pending.eventId,
    title: pending.title,
    decision: pending.decision,
    decisionLabel: pending.decisionLabel,
    totalZoneTurns: pending.totalZoneTurns,
    readTurnCount: pending.readTurns.length,
    authorized: pending.authorized,
    gmSubmitted: pending.gmSubmitted,
    playerConfirmed: pending.playerConfirmed,
    preview: pending.staged ? {
      title: pending.staged.title,
      overview: pending.staged.overview,
      episodes: pending.staged.episodes.map(ep => ({
        id: ep.sourceEpisodeId,
        title: ep.title,
        startTurn: ep.startTurn,
        endTurn: ep.endTurn,
        summary: ep.summary,
        quote: ep.quote,
        deltas: ep.deltas,
      })),
    } : null,
  };
}

const eloraOpeningRaw = [
  '<cue speaker="narrator"/>艾洛拉把最后一卷绷带塞进布袋。袋口一松，另一卷又滚了出来。',
  '<cue speaker="elora" emotion="smile"/>「下次巡守时，能帮我找找那只空药箱吗？」',
  '<cue speaker="elora" emotion="serious"/>「里面的药请留在原地。」',
  '<cue speaker="narrator"/>她接住滚到鞋边的绷带，拇指压住了散开的布头。',
  '<choice/>问问药箱的模样', '<choice/>先听她说完', '<choice/>说说自己的顾虑', '<end/>',
].join("\n");

const eloraFreeTextRaw = [
  '<cue speaker="narrator"/>艾洛拉顺着你的话停下手里的绷带，指腹在布袋边缘摩挲了一下。',
  '<cue speaker="elora" emotion="serious"/>「箱盖边角有两枚发暗的黄铜搭扣，很好认的。」',
  '<cue speaker="elora" emotion="smile"/>「要是巡守时不便绕进去，就别勉强。」',
  '<cue speaker="narrator"/>她把袋口系紧，安静地等你拿主意。',
  '<choice/>记下黄铜搭扣的特征', '<choice/>问问为什么不要里面的药', '<choice/>再确认一下位置',
  '<suggest_close/>', '<end/>',
].join("\n");

const eloraContinueRaw = [
  '<cue speaker="narrator"/>艾洛拉微微颔首，眼底的紧绷松开了几分。',
  '<cue speaker="elora" emotion="smile"/>「那就拜托你留意那只黄铜搭扣的空药箱了。」',
  '<cue speaker="narrator"/>暮色落在广场石阶上，她把药布袋拎在身侧，没有催促你立刻回答。',
  '<choice/>点头表示记下了', '<choice/>再多聊几句近况', '<choice/>先收拢思路',
  '<suggest_close/>', '<end/>',
].join("\n");

export const modelSamples = {
  gm: {
    ...dailyModelSamples,
    "ripple.elora.old-medicine-case": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "offer", decision: "await-player", brief: {
        blueprint: {
          angle: "艾洛拉收拢药布袋时滚落的一卷绷带，顺势引出对旧药箱的托付。",
          dynamics: "艾洛拉在意旧药箱却不愿强人所难；玩家掌握是否接手与怎么谈条件的决定权。",
          guard: "避开空泛叮嘱保重或生硬派发清单。",
        },
        focus: "situation",
      },
    }},
    "ripple.elora.old-medicine-case:free_text": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "free_text", decision: "suggest-close", brief: {
        blueprint: {
          angle: "直接回应玩家对箱体辨认特征的追问，给出黄铜搭扣的实景线索。",
          dynamics: "艾洛拉补充细节并留出不勉强的余地，等玩家自己拿主意。",
          guard: "避开忽略玩家追问而重复催促接单。",
        },
        focus: "request", suggestClose: true,
      },
    }},
    "ripple.elora.old-medicine-case:check": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "continue", decision: "suggest-close", brief: {
        blueprint: {
          angle: "在暮色石阶边确认黄铜搭扣与药箱托付后自然收气。",
          dynamics: "艾洛拉见玩家记下特征而松了口气，不催促，静候玩家正式决定。",
          guard: "避开机械复读任务说明。",
        },
        focus: "motivation", suggestClose: true,
      },
    }},
    "settle:2": {tool: "settle_scene", input: {
      title: "旧药箱的搭扣 · 小广场的托付",
      overview: "艾洛拉在小广场托付你下次巡守时留意一只空药箱，并嘱咐把里面的药留在原地。",
      episodes: [{
        id: "offer-talk",
        title: "空药箱的托付",
        startTurn: 1,
        endTurn: 2,
        summary: "艾洛拉收拢绷带时提出寻找空药箱的请求，并得到你的明确表态。",
        digest: "艾洛拉在小广场托付寻找空药箱",
        quote: "「下次巡守时，能帮我找找那只空药箱吗？」",
        touch: ["/commissions/active", "/relations/elora"],
        deltas: [{ label: "艾洛拉好感", value: "+1" }],
      }],
      affinity: [{
        grantId: "affinity:elora",
        gradeId: "closer",
        reason: "认真听完艾洛拉在小广场的托付并给出明确回应。",
        basisIds: ["turn:1:line:1", "decision:leave"],
      }],
      actors: [],
      memoryPoints: [
        {
          kind: "claim",
          text: "艾洛拉托付你在下次巡守时找一只空药箱，并叮嘱把里面的药留在原地。",
          speakerId: "elora",
          knownBy: ["kael", "elora"],
          basisIds: ["turn:1:line:1", "decision:leave"],
        },
        {
          kind: "fact",
          text: "玩家在小广场针对艾洛拉的旧药箱托付作出了明确决定。",
          speakerId: null,
          knownBy: ["kael", "elora"],
          basisIds: ["decision:leave"],
        },
      ],
      openThreads: [],
      closeThreads: [],
    }},
    "settle:3": {tool: "settle_scene", input: {
      title: "旧药箱的搭扣 · 详谈与决断",
      overview: "艾洛拉在小广场托付寻找空药箱，并在追问中补充了黄铜搭扣的特征。",
      episodes: [
        {
          id: "offer-opening",
          title: "小广场的请求",
          startTurn: 1,
          endTurn: 1,
          summary: "艾洛拉整理绷带时请求你在巡守途中留意那只空药箱。",
          digest: "艾洛拉提出寻找空药箱的请求",
          quote: "「下次巡守时，能帮我找找那只空药箱吗？」",
          touch: ["/commissions/active"],
          deltas: [],
        },
        {
          id: "offer-detail-and-decision",
          title: "黄铜搭扣与答复",
          startTurn: 2,
          endTurn: 3,
          summary: "艾洛拉说明箱盖边角有两枚发暗的黄铜搭扣，你随后作出正式决定。",
          digest: "确认黄铜搭扣特征并正式表态",
          quote: "「箱盖边角有两枚发暗的黄铜搭扣，很好认的。」",
          touch: ["/relations/elora"],
          deltas: [{ label: "艾洛拉好感", value: "+1" }],
        },
      ],
      affinity: [{
        grantId: "affinity:elora",
        gradeId: "closer",
        reason: "细心追问旧药箱细节并给出明确回应，令艾洛拉安心。",
        basisIds: ["turn:2:line:1", "decision:leave"],
      }],
      actors: [],
      memoryPoints: [
        {
          kind: "claim",
          text: "艾洛拉说明旧药箱盖边角有两枚发暗的黄铜搭扣。",
          speakerId: "elora",
          knownBy: ["kael", "elora"],
          basisIds: ["turn:2:line:1", "decision:leave"],
        },
      ],
      openThreads: [],
      closeThreads: [],
    }},
    "settle:4": {tool: "settle_scene", input: {
      title: "旧药箱的搭扣 · 细谈与约定",
      overview: "艾洛拉在小广场托付寻找空药箱，你先自由追问箱体特征，又顺着她的话进一步确认，最终做出决定。",
      episodes: [
        {
          id: "offer-inquiry",
          title: "药箱与黄铜搭扣",
          startTurn: 1,
          endTurn: 2,
          summary: "艾洛拉提出空药箱请求后，应你的追问说明了两枚发暗黄铜搭扣的特征。",
          digest: "艾洛拉说明空药箱的黄铜搭扣特征",
          quote: "「箱盖边角有两枚发暗的黄铜搭扣，很好认的。」",
          touch: ["/commissions/active"],
          deltas: [],
        },
        {
          id: "offer-close",
          title: "确认与表态",
          startTurn: 3,
          endTurn: 4,
          summary: "艾洛拉再次叮嘱无需勉强，并在暮色中听取你的最终表态。",
          digest: "确认托付并在小广场表态离场",
          quote: "「那就拜托你留意那只黄铜搭扣的空药箱了。」",
          touch: ["/relations/elora"],
          deltas: [{ label: "艾洛拉好感", value: "+1" }],
        },
      ],
      affinity: [{
        grantId: "affinity:elora",
        gradeId: "closer",
        reason: "耐心确认了旧药箱的细节并在暮色下认真作出答复。",
        basisIds: ["turn:3:line:1", "decision:leave"],
      }],
      actors: [],
      memoryPoints: [
        {
          kind: "claim",
          text: "艾洛拉托付留意带两枚黄铜搭扣的空药箱，并嘱咐不要勉强。",
          speakerId: "elora",
          knownBy: ["kael", "elora"],
          basisIds: ["turn:3:line:1", "decision:leave"],
        },
      ],
      openThreads: [],
      closeThreads: [],
    }},
    submitSceneSettlement: {tool: "settle_scene", input: {
      title: "旧药箱的搭扣 · 场后记录",
      overview: "围绕旧药箱的搭扣完成交谈并作出决定。",
      episodes: [{
        id: "offer-summary",
        title: "小广场交谈",
        startTurn: 1,
        endTurn: 2,
        summary: "艾洛拉托付寻找空药箱，你听完后作出明确表态。",
        digest: "小广场围绕旧药箱的托付交谈",
        quote: "「下次巡守时，能帮我找找那只空药箱吗？」",
        touch: ["/commissions/active"],
        deltas: [],
      }],
      affinity: [],
      actors: [],
      memoryPoints: [{
        kind: "fact",
        text: "玩家在小广场听完托付并作出明确表态。",
        speakerId: null,
        knownBy: ["kael", "elora"],
        basisIds: ["decision:leave"],
      }],
      openThreads: [],
      closeThreads: [],
    }},
  },
  writer: {
    "abyssa-r8": eloraOpeningRaw,
    "abyssa-r8:free_text": eloraFreeTextRaw,
    "abyssa-r8:continue": eloraContinueRaw,
  },
};
