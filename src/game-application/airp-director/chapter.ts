import { invalid, type DirectorCard } from "../../game-core/contracts";
import { directorDay } from "../../game-core/session";
import type { AirpReplayInput } from "../versions/airp-boundary";
import type { DirectorEvent, DirectorState } from "./contracts";
import { privateEvent } from "./bond";
import { stageProgressProof } from "./stage-progress";

export const medicineObjective = "ripple.elora.old-medicine-case";
export const finalQuestion = "sofa.rules";

export function medicineCase(e: DirectorEvent) {
  const [action] = e.card.actions;
  return e.card.giverId === "elora" && e.card.actions.length === 1 && action.kind === "patrol" &&
    action.objectiveId === medicineObjective;
}

export function chapterEffect(event: DirectorEvent) {
  if (event.origin === "cognition" && event.card.id === finalQuestion) return "answer";
  if (event.role === "result" && medicineCase(event)) return "medicine";
}

export function privateProfile(event: DirectorEvent) {
  if (event.origin === "cognition") return event.card.id;
  if (event.origin === "bond") return event.card.giverId === "norma" ? "bond" : event.card.id;
}

function question(id: string, title: string, synopsis: string, prompt: string): DirectorCard {
  return {
    version: 1, id, title, tier: "ripple", form: "vignette", load: "light", giverId: "abyssa",
    actorIds: ["abyssa"], locationId: "abyssa", themeKey: id, themeDescription: title, objectIds: [],
    synopsis, motivation: prompt, volatility: "inert", offerPhases: 4, repeat: "once",
    choices: [], actions: [], aftermath: null,
    scenes: {offer: "", acceptance: "", declined: "", result: prompt},
  };
}

export const sofaOptions: Record<string, [string, string]> = {
  "sofa.noise": ["吵归吵，背后交给她们我放心", "我想给她们留半张沙发"],
  "sofa.repair": ["用顺手的东西，缝缝还能接着用", "那是她舍不得换的东西"],
  "sofa.shell": ["好看就够了", "光斑能逗你开心，这钱花得值"],
  "sofa.rules": ["规矩是为了让人好好回家的", "她比起守住旧屋，更想接住人"],
};

export const sofaQuestions = {
  noise: question("sofa.noise", "大家都很麻烦", "首胜归馆，客厅里尤斯缇丝在讲规矩，诺玛在分账，柯萝萝趁机抢抱枕。黑泥捂住半边耳朵。",
    "……凑在一起好吵。勇者为什么不把她们都赶去隔壁？"),
  repair: question("sofa.repair", "破东西为什么不扔", "救人回来，诺玛坐在廊下，擦净了旧护腕上的海盐，把磨开的边又缝了一遍。",
    "……坏掉了。找薇薇安换新的不是更快吗？缝起来，又麻烦又丑。"),
  shell: question("sofa.shell", "亮闪闪的废品", "从缇比店里买回东西，包裹里搭了一枚亮闪闪的小海贝。黑泥正拨着它玩。",
    "……没有魔力，也不能吃。那只龙骗了你的钱。……可是它晃起来，光斑很好看。"),
  rules: question(finalQuestion, "规矩与旧物", "授印后，随队的黑泥从腰包流回沙发。它记得玛丽埃塔撞开门时指尖的裂纹。",
    "……玛丽埃塔把她最在意的旧规矩拆掉了。明明守着不动的旧房子更省事，为什么她宁愿裂开，也要帮你们把门撞开？"),
};

export function collectQuestion(state: DirectorState, input: AirpReplayInput, phase: number) {
  const fact = input.group[0];
  let card;
  if (fact.kind === "airp-director" && fact.payload.command.type === "airp-director-stage-reef") card = sofaQuestions.noise;
  if (fact.kind === "progression") {
    if (fact.payload.type === "chapter-read" && fact.payload.beat === "rescue") card = sofaQuestions.repair;
    if (fact.payload.type === "product-purchased") card = sofaQuestions.shell;
    if (input.after.chapterClaim && !input.before.chapterClaim) card = sofaQuestions.rules;
  }
  if (!card || state.events.some(e => e.card.id === card.id)) return;
  state.events.push(privateEvent("cognition", card, fact.id, phase));
}

export function recordImprint(state: DirectorState, event: DirectorEvent, input: AirpReplayInput, decisionId: string) {
  const episode = state.stageSettlement?.sceneEpisodes.find(ep => ep.decisionId === decisionId && ep.eventId === event.id);
  const fact = input.facts.find(f => f.id === event.evidenceIds.at(-1));
  const archive = fact?.kind === "airp-director" ? fact.payload.command : undefined;
  if (!episode || archive?.type !== "airp-director-stage-settle" || archive.decisionId !== decisionId)
    invalid("chapter", "Missing private archive");
  const evidence = archive.evidence.find(ev => ev.id === "turn:2:read" && ev.role === "current");
  const reply = evidence?.kind === "program-fact" && input.facts.find(f => f.id === evidence.factId && !input.retracted.includes(f.id));
  const command = reply && reply.kind === "airp-director" ? reply.payload.command : undefined;
  if (!reply || command?.type !== "airp-director-stage-read" || command.eventId !== event.id || command.turn !== 2 ||
      !command.playerInput || (command.playerOrigin !== "free_text" && command.playerOrigin !== "option") ||
      command.sceneId !== episode.sceneId || state.imprints?.some(i => i.eventId === event.id))
    invalid("chapter", "Missing or duplicate private answer");
  (state.imprints ??= []).push({
    eventId: event.id, sceneId: episode.sceneId, decisionId, sourceId: event.evidenceIds[0],
    sourceDay: directorDay(event.fromPhase), day: reply.worldTime.day, replyId: reply.id,
    title: event.card.title, question: event.card.motivation, answer: command.playerInput, origin: command.playerOrigin,
    insight: episode.mode === "model" ? episode.overview ?? episode.title : command.playerInput,
    knownBy: ["kael", "abyssa"],
  });
}

export function settleChapter(state: DirectorState, input: AirpReplayInput, phase: number) {
  const fact = input.group[0];
  if (fact.kind !== "progression" || fact.payload.type !== "chapter-effect") return;
  const {effect, eventId, decisionId} = fact.payload;
  const event = state.events.find(e => e.id === eventId);
  if (!event || chapterEffect(event) !== effect) invalid("chapter", "Missing chapter event");
  const proof = stageProgressProof(state, event, input.facts, input.retracted);
  if (proof?.decisionId !== decisionId || proof.phase !== phase) invalid("chapter", "Missing chapter receipt");
  if (effect === "answer") recordImprint(state, event, input, decisionId);
  else {
    const delivery = event.delivery;
    const owned = state.questItems?.find(q => q.item.instanceId === delivery?.itemInstanceId);
    if (!delivery || delivery.status !== "confirmed" || !delivery.confirmedFactId || owned?.status !== "delivered" ||
        owned.item.eventId !== eventId || owned.item.runId !== delivery.runId ||
        owned.receivedFactId !== delivery.returnFactId || owned.deliveredFactId !== delivery.confirmedFactId)
      invalid("chapter", "Missing medicine case handover");
  }
  event.status = "resolved";
  event.endedPhase = phase;
  event.evidenceIds.push(fact.id);
}
