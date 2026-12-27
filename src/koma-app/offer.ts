import { z, type Json } from "@koma/protocol";
import type { D5GameRecord } from "../game-application";
import { directorEntrance, directorEventSceneId, projectDirectorContext, projectDirectorScene } from "../game-application/airp-director/context";
import { directorReplyBriefV20 } from "../game-application/airp-director/event-brief-v20";
import { directorCurrentHandoff } from "../game-application/airp-director/handoff";
import { directorActorNames } from "../game-application/airp-director/scene";
import { pendingHomeBoundary } from "../game-application/airp-game/home";
import { ESTATE_AIRP_CATALOG } from "../game-runtime/estate-context";
import { performance, type Offer } from "./writer";

export const offerRequest = z.strictObject({eventId: z.string().min(1), locationId: z.string().min(1)});
export const delivery = offerRequest.extend({value: performance}).strict();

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
export function projectOffer(record: D5GameRecord, payload: Json): Offer {
  const {eventId, locationId} = offerRequest.parse(payload);
  const state = record.airpDirector;
  const event = state?.events.find(item => item.id === eventId);
  if (!state || !event || event.role !== "offer" || event.status !== "offered" || state.reading ||
      event.dialogueTurn || event.readSceneIds.includes(directorEventSceneId(event)) ||
      record.snapshot.run || pendingHomeBoundary(record)) throw Error("当前没有可演出的邀约");
  const campaign = record.snapshot.campaign;
  const input = {head: record.head, before: campaign, after: campaign, facts: record.facts,
    retracted: record.retractedFactIds, group: [], run: null};
  const context = projectDirectorContext(ESTATE_AIRP_CATALOG, state, input);
  if (directorEntrance(event, context)?.locationId !== locationId) throw Error("邀约地点或时段已变更");
  const scene = projectDirectorScene(ESTATE_AIRP_CATALOG, state, event, input);
  const {eventBrief} = directorReplyBriefV20(scene);
  const situation = {synopsis: eventBrief.synopsis, motivation: eventBrief.motivation,
    ...("request" in eventBrief && {request: eventBrief.request, constraints: eventBrief.constraints})};
  const intent = directorCurrentHandoff(scene, directorActorNames, scene.intent);
  return {eventId, locationId, actorIds: scene.actorIds, playerName: scene.playerName,
    cardId: scene.card.id, title: scene.card.title, intent, situation: JSON.stringify(situation)};
}

export const modelSamples = {
  gm: {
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
