import { z, zoneState, type Json, type PlayerMessage } from "@koma/protocol";
import { HOUSEHOLD_RESIDENT_CAST } from "../content/gameplay/airp-director/residents";
import { airpPhaseIndex, directorActorLocation, directorDay } from "../game-core/session";
import type { D5GameRecord } from "../game-application";
import { airpEligible } from "../game-application/versions/airp-boundary";
import { registeredPatrol } from "../game-application/airp-director/commissions";
import { directorEntrance, directorEventSceneId, projectDirectorScene } from "../game-application/airp-director/context";
import { directorReplyBriefV20 } from "../game-application/airp-director/event-brief-v20";
import { directorCurrentHandoff } from "../game-application/airp-director/handoff";
import { directorActorNames } from "../game-application/airp-director/scene";
import { withResidentCapabilities } from "../game-application/airp-director/residents";
import { pendingHomeBoundary } from "../game-application/airp-game/home";
import { ESTATE_AIRP_CATALOG } from "../game-runtime/estate-context";
import { canPlanToday, dailyModelSamples, effectiveDirectorContext, effectiveDirectorState } from "./daily";
import type { PendingSceneSettlement } from "./settlement";
import { performance, type Offer } from "./writer";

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
  ref: zoneState,
  kind: z.literal("offer"),
  eventId: z.string().min(1),
  sceneId: z.string().min(1),
  cardId: z.string().min(1),
  locationId: z.string().min(1),
  actorIds: z.array(z.string().min(1)).min(1).max(6),
  playerName: z.string().min(1),
  paused: z.boolean(),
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
  value: performance,
  suggestedClose: z.boolean(),
});

export const assignment = z.strictObject({
  presetId: z.literal("abyssa-r8"),
  mode: z.enum(["offer", "continue", "free_text"]),
  decision: z.enum(["await-player", "suggest-close"]),
  brief: z.strictObject({
    focus: z.enum(["situation", "request", "motivation"]),
    suggestClose: z.boolean().optional(),
  }),
});

export const direction = {
  situation: "从眼前的物件或动作自然引出人物的难处。",
  request: "把当事人的具体请求说清楚，停在玩家表态前。",
  motivation: "通过当事人的言行带出她提出请求的缘由。",
};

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
  if (!state || !event || event.role !== "offer" || event.status !== "offered" || state.reading ||
      event.dialogueTurn || (!options.allowRead && event.readSceneIds.includes(sceneId)) ||
      record.snapshot.run || pendingHomeBoundary(record)) throw Error("当前没有可演出的邀约");
  const campaign = record.snapshot.campaign;
  const input = {head: record.head, before: campaign, after: campaign, facts: record.facts,
    retracted: record.retractedFactIds, group: [], run: null};
  const context = effectiveDirectorContext(record)!;
  if (directorEntrance(event, context)?.locationId !== locationId) throw Error("邀约地点或时段已变更");
  const scene = projectDirectorScene(ESTATE_AIRP_CATALOG, state, event, input);
  const {eventBrief} = directorReplyBriefV20(scene);
  const situation = {synopsis: eventBrief.synopsis, motivation: eventBrief.motivation,
    ...("request" in eventBrief && {request: eventBrief.request, constraints: eventBrief.constraints})};
  const intent = directorCurrentHandoff(scene, directorActorNames, scene.intent);
  return {
    eventId, sceneId, locationId, actorIds: scene.actorIds, playerName: scene.playerName,
    cardId: scene.card.id, title: scene.card.title, intent, situation: JSON.stringify(situation),
    choices: event.card.choices.map(c => ({id: c.id, label: c.label})),
  };
}

export function describeScenePlayer(zone: AbyssaZone | null | undefined, record: D5GameRecord | null, action: string, payload: Json): PlayerMessage | undefined {
  if (!zone || !record) return undefined;
  if (action === "respondScene") {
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
    const data = parsed.data;
    const event = effectiveDirectorState(record)?.events.find(e => e.id === zone.eventId);
    if (data.decision === "accept") {
      const choiceId = data.choiceId;
      const choice = event?.card.choices.find(c => c.id === choiceId);
      const label = choice ? (choice.id === "participate" && event?.card.form !== "vignette" ? `接下委托：${choice.label}` : choice.label) : "接下委托";
      return { text: label, playerOrigin: { method: "action" } };
    }
    return {
      text: data.decision === "defer" ? "暂缓此事" : "这次不接",
      playerOrigin: { method: "action" },
    };
  }
  return undefined;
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
  const eligible = airpEligible(campaign, ESTATE_AIRP_CATALOG);
  const state = effectiveDirectorState(record);
  const context = effectiveDirectorContext(record);
  const capabilities = withResidentCapabilities(
    ESTATE_AIRP_CATALOG.data.airpDirector!.capabilities,
    state?.residentCast ?? (eligible ? HOUSEHOLD_RESIDENT_CAST : undefined),
  );
  const availableActorIds = context ? [...context.world.availableActorIds] : [...campaign.availableCharacterIds];
  const actorLocations = Object.fromEntries(
    capabilities.actorIds.map(id => [
      id,
      context ? directorActorLocation(capabilities, context.world, id, phaseIndex) : null,
    ]),
  );
  const entrances = state && context ? state.events.flatMap(event => {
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
      form: event.card.form,
      status: event.status,
      role: event.role,
      actionPhase: event.actionPhase,
      registered,
      hasSavedOffer: zone?.eventId === event.id,
      canOpenOffer: event.status === "offered" && event.role === "offer" && !pendingSettlement,
    }];
  }) : [];
  const dayPlanned = !!(record.airpDirector?.days.some(d => d.day === day));
  const blocked = (!!zone && !zone.paused) || !!pendingSettlement;
  return {
    eligible,
    day,
    phase: campaign.clock.phase,
    phaseIndex,
    dayPlanned,
    canPlanDay: canPlanToday(record, blocked),
    availableActorIds,
    actorLocations,
    entrances,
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
  const anyTurnReadComplete = zone.turns.some(t => t.readCount >= t.value.lines.length) || event.readSceneIds.includes(zone.sceneId);
  return {
    zoneId: zone.ref.zoneId,
    zoneTurn: zone.ref.zoneTurn,
    eventId: zone.eventId,
    title: event.card.title,
    form: event.card.form,
    locationId: zone.locationId,
    phase: phaseIndex,
    actorIds: zone.actorIds,
    paused: zone.paused,
    reachable,
    awaitingOpening: zone.ref.zoneTurn === 0,
    canContinue: !zone.paused && reachable && turnReadComplete && zone.turns.length < MAX_SCENE_TURNS,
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
    choices: anyTurnReadComplete ? event.card.choices.map(c => ({id: c.id, label: c.label})) : [],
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
  '<cue speaker="narrator" emotion="neutral"/>艾洛拉把最后一卷绷带塞进布袋。袋口一松，另一卷又滚了出来。',
  '<cue speaker="elora" emotion="smile"/>「今度の見回りで、空の薬箱を探してもらえませんか？（下次巡守时，能帮我找找那只空药箱吗？）」',
  '<cue speaker="elora" emotion="serious"/>「中の薬は置いてきてくださいね。（里面的药请留在原地。）」',
  '<cue speaker="narrator" emotion="neutral"/>她接住滚到鞋边的绷带，拇指压住了散开的布头。',
  '<choice/>问问药箱的模样', '<choice/>先听她说完', '<choice/>说说自己的顾虑', '<end/>',
].join("\n");

const eloraFreeTextRaw = [
  '<cue speaker="narrator" emotion="neutral"/>艾洛拉顺着你的话停下手里的绷带，指腹在布袋边缘摩挲了一下。',
  '<cue speaker="elora" emotion="serious"/>「蓋の角に、くすんだ真鍮の留め金が二つ付いていて、すぐ分かります。（箱盖边角有两枚发暗的黄铜搭扣，很好认的。）」',
  '<cue speaker="elora" emotion="smile"/>「無理をしてまで寄る必要はありませんから。（要是巡守时不便绕进去，就别勉强。）」',
  '<cue speaker="narrator" emotion="neutral"/>她把袋口系紧，安静地等你拿主意。',
  '<choice/>记下黄铜搭扣的特征', '<choice/>问问为什么不要里面的药', '<choice/>再确认一下位置',
  '<suggest_close/>', '<end/>',
].join("\n");

const eloraContinueRaw = [
  '<cue speaker="narrator" emotion="neutral"/>艾洛拉微微颔首，眼底的紧绷松开了几分。',
  '<cue speaker="elora" emotion="smile"/>「それなら、真鍮の留め金のついた空の薬箱をよろしくお願いしますね。（那就拜托你留意那只黄铜搭扣的空药箱了。）」',
  '<cue speaker="narrator" emotion="neutral"/>暮色落在广场石阶上，她把药布袋拎在身侧，没有催促你立刻回答。',
  '<choice/>点头表示记下了', '<choice/>再多聊几句近况', '<choice/>先收拢思路',
  '<suggest_close/>', '<end/>',
].join("\n");

export const modelSamples = {
  gm: {
    ...dailyModelSamples,
    "ripple.elora.old-medicine-case": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "offer", decision: "await-player", brief: {focus: "situation"},
    }},
    "ripple.elora.old-medicine-case:free_text": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "free_text", decision: "suggest-close", brief: {focus: "request", suggestClose: true},
    }},
    "ripple.elora.old-medicine-case:check": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "continue", decision: "suggest-close", brief: {focus: "motivation", suggestClose: true},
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
