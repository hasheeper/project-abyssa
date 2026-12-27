import { z, type Json } from "@koma/protocol";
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
import { performance, type Offer } from "./writer";

export const offerRequest = z.strictObject({eventId: z.string().min(1), locationId: z.string().min(1)});
export const delivery = offerRequest.extend({value: performance}).strict();

/** Server-owned reading & decision progress for a delivered Stage offer. Aligns with 2D activeZone. */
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

export const readOfferAction = z.discriminatedUnion("type", [
  z.strictObject({type: z.literal("advance"), eventId: z.string().min(1), cursor: z.int().nonnegative()}),
  z.strictObject({type: z.literal("attitude"), eventId: z.string().min(1), index: z.int().min(0).max(2)}),
  z.strictObject({type: z.literal("pause"), eventId: z.string().min(1)}),
  z.strictObject({type: z.literal("resume"), eventId: z.string().min(1)}),
]);

export const decideOfferAction = z.discriminatedUnion("decision", [
  z.strictObject({decision: z.literal("accept"), eventId: z.string().min(1), choiceId: z.string().min(1)}),
  z.strictObject({decision: z.literal("defer"), eventId: z.string().min(1)}),
  z.strictObject({decision: z.literal("decline"), eventId: z.string().min(1)}),
]);

export const assignment = z.strictObject({
  presetId: z.literal("abyssa-r8"),
  mode: z.literal("offer"),
  decision: z.literal("await-player"),
  brief: z.strictObject({focus: z.enum(["situation", "request", "motivation"])}),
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

/** Public, player-visible mansion overview for Surface. Never exposes unpublished plans or GM secrets. */
export function projectMansionView(
  record: D5GameRecord,
  savedOffer: z.infer<typeof delivery> | undefined,
  session: OfferSession | undefined,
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
    // In 2C only expose open offers and public non-blocking status; unpublished/planned/reserve never enter.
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
      hasSavedOffer: savedOffer?.eventId === event.id,
      canOpenOffer: event.status === "offered" && event.role === "offer",
    }];
  }) : [];
  const dayPlanned = !!(record.airpDirector?.days.some(d => d.day === day));
  const hasUnpausedOffer = !!savedOffer && !session?.paused;
  return {
    eligible,
    day,
    phase: campaign.clock.phase,
    phaseIndex,
    dayPlanned,
    canPlanDay: canPlanToday(record, hasUnpausedOffer),
    availableActorIds,
    actorLocations,
    entrances,
  };
}

/** Public reading/decision state for a delivered Stage offer. Strips internal floorId. */
export function projectOfferState(
  record: D5GameRecord,
  savedOffer: z.infer<typeof delivery>,
  session: OfferSession,
) {
  const state = effectiveDirectorState(record);
  const event = state?.events.find(e => e.id === savedOffer.eventId);
  if (!state || !event) return undefined;
  const context = effectiveDirectorContext(record);
  const reachable = !!context && directorEntrance(event, context)?.locationId === savedOffer.locationId;
  const readComplete = event.readSceneIds.includes(session.sceneId);
  const phaseIndex = airpPhaseIndex(record.snapshot.campaign.clock.day, record.snapshot.campaign.clock.phase);
  return {
    eventId: savedOffer.eventId,
    title: event.card.title,
    form: event.card.form,
    locationId: savedOffer.locationId,
    phase: phaseIndex,
    actorIds: session.actorIds,
    cursor: Math.min(session.cursor, savedOffer.value.lines.length),
    attitude: session.attitude ?? null,
    readComplete,
    paused: session.paused,
    reachable,
    choices: readComplete ? event.card.choices.map(c => ({id: c.id, label: c.label})) : [],
    canDefer: event.status === "offered" && reachable,
    canDecline: event.status === "offered" && event.role === "offer" && reachable && readComplete,
  };
}

export const modelSamples = {
  gm: {
    ...dailyModelSamples,
    "ripple.elora.old-medicine-case": {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode: "offer", decision: "await-player", brief: {focus: "situation"},
    }},
  },
  writer: {
    "abyssa-r8": [
      '<cue speaker="narrator" emotion="neutral"/>艾洛拉把最后一卷绷带塞进布袋。袋口一松，另一卷又滚了出来。',
      '<cue speaker="elora" emotion="smile"/>「今度の見回りで、空の薬箱を探してもらえませんか？（下次巡守时，能帮我找找那只空药箱吗？）」',
      '<cue speaker="elora" emotion="serious"/>「中の薬は置いてきてくださいね。（里面的药请留在原地。）」',
      '<cue speaker="narrator" emotion="neutral"/>她接住滚到鞋边的绷带，拇指压住了散开的布头。',
      '<choice/>问问药箱的模样', '<choice/>先听她说完', '<choice/>说说自己的顾虑', '<end/>',
    ].join("\n"),
  },
};
