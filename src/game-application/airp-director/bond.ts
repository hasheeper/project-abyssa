import { invalid, type DirectorCard, type ValidatedD5Catalog } from "../../game-core/contracts";
import { directorDay } from "../../game-core/session";
import { BOND_POLICY, BOND_THRESHOLD, bondActors, emptyStageSettlement } from "../airp-game/policy";
import type { AirpReplayInput } from "../versions/airp-boundary";
import type { DirectorEvent, DirectorState } from "./contracts";
import { stageProgressProof } from "./stage-progress";

const norma: DirectorCard = {
  version: 1, id: "growth.norma.lv2", title: "报销单漏了账", tier: "ripple",
  form: "vignette", load: "focus", giverId: "norma", actorIds: ["norma"], locationId: "norma",
  themeKey: "norma.expenses", themeDescription: "诺玛替同伴垫付的开销", objectIds: [],
  synopsis: "诺玛把一沓手写报销单拍上桌，棒棒糖夹在公费里，替同伴垫的几笔却没写。",
  motivation: "她习惯拿报销包住照应。有人连那些没写的也看见了，她的账就算不下去了。",
  volatility: "inert", offerPhases: 4, repeat: "once", choices: [], actions: [], aftermath: null,
  scenes: {offer: "", acceptance: "", declined: "", result: "从报销单上漏掉的开销谈起。"},
};

function breakthrough(actor: string, title: string, synopsis: string, motivation: string): DirectorCard {
  return {...norma, id: "growth." + actor + ".lv2", title, giverId: actor, actorIds: [actor],
    locationId: actor === "marietta" ? "maid" : actor, themeKey: actor + ".breakthrough",
    themeDescription: title, synopsis, motivation, scenes: {...norma.scenes, result: synopsis}};
}

export const breakthroughCards = [
  norma,
  breakthrough("eustice", "没有战术价值的红茶",
    "尤斯缇丝拿军校教条挑刺，手上的安排却早已照着这群怪胎的习惯改过了。",
    "给凯尔留出点破她偏心的机会。她清嗓压住嘴角，昂起下巴，头一次撇开战术借口，理直气壮讨一段两人的红茶时间。"),
  breakthrough("elora", "账本上的甜浆果",
    "清点药囊时，艾洛拉提笔要划掉账上留给自己的那份甜浆果。",
    "让凯尔有机会顺着她的算法算一笔把神官省垮的亏空。她破功自称艾洛拉，堂堂正正写回自己的甜头，反将一军，约他不许隐瞒暗伤。"),
  breakthrough("kororo", "最低成本的投资",
    "柯萝萝压着大帽子喊魔力只剩百分之二，最费力的善后活却已被她用星盘重力悄悄做完。",
    "留出抓包、拿省力哲学逗她的机会。她用维护安逸生活的投资论接住，推开帽檐拍拍身边空位，讨毯子靠肩暖手。"),
  breakthrough("marietta", "巡检表里的一条例外",
    "一件用得顺手、边角起毛的旧物放在刚擦净的台面上，玛丽埃塔按旧例提议换新。",
    "让凯尔有机会讲讲活人怎么用这间屋子。红线悬停，她闭眼两秒，拂灰垫上亚麻布，平静为这一隅的失礼单列例外。守住非人礼法。"),
];

export function privateEvent(origin: "bond" | "cognition", card: DirectorCard, sourceId: string, phase: number): DirectorEvent {
  const sofa = origin === "cognition";
  return {
    fromPhase: phase, throughPhase: directorDay(phase) * 4 - 1,
    id: origin + ":" + card.id, origin, parentId: null, card: structuredClone(card),
    basisIds: [], evidenceIds: [sourceId], status: sofa ? "offered" : "planned", role: "followup",
    publishedPhase: sofa ? phase : null, expiresPhase: null, endedPhase: null, exposed: false, deferredUntil: 0,
    actionIndex: 0, occurrence: 0, selected: [], readSceneIds: [], actionPhase: null,
    actionOutcome: null, binding: null, closeReason: null, followupConsumed: true,
  };
}

/** Exactly one source per return. D5 has already checked the departure, party and unique terminal. */
export function applyBondProgress(catalog: ValidatedD5Catalog, state: DirectorState, input: AirpReplayInput, phase: number) {
  const fact = input.group[0];
  if (fact.kind !== "progression") return;
  const command = fact.payload;
  function award(actorId: string, points: number) {
    if (input.after.progress.appliedGrowthIds.includes(`growth.${actorId}.lv2`)) return;
    const ledger = state.stageSettlement ??= emptyStageSettlement(BOND_POLICY);
    const row = ledger.affinity.find(a => a.actorId === actorId);
    if (row) row.value = Math.min(BOND_THRESHOLD, row.value + points);
    else ledger.affinity.push({actorId, value: points});
  }
  if (command.type === "chapter-read" && command.beat === "rescue") {
    award("norma", 2);
  } else if (command.type === "expedition-settled") {
    const t = command.terminal;
    if (t.routeId === catalog.data.tutorial?.routeId || t.outcome === "wipe") return;
    const firstClear = input.after.manor.takeover?.terminalId === t.id;
    for (const actorId of bondActors) {
      const host = firstClear && actorId === "marietta";
      if (!host && !t.partyIds.includes(actorId)) continue;
      award(actorId, host ? 4 : firstClear ? 2 : 1);
    }
  } else if (command.type === "bond-completed") {
    const event = state.events.find(e => e.id === command.eventId);
    if (event?.origin !== "bond" || event.card.id !== command.growthId) invalid("bond", "Missing breakthrough");
    const proof = stageProgressProof(state, event, input.facts, input.retracted);
    const score = state.stageSettlement?.affinity.find(a => a.actorId === event.card.giverId);
    if (score?.value !== BOND_THRESHOLD || proof?.decisionId !== command.decisionId || proof.phase !== phase)
      invalid("bond", "Missing joined breakthrough settlement");
    score.value = 0;
    event.status = "resolved";
    event.endedPhase = phase;
    event.evidenceIds.push(fact.id);
  }
}

/** Reuse the normal publication checks and budget. A missed day retains one outstanding anchor. */
export function scheduleBond(state: DirectorState, input: AirpReplayInput, phase: number) {
  const day = directorDay(phase);
  const pending = state.events.filter(e => e.status === "planned");
  if (pending.some(e => e.card.load === "focus") || state.budgets.some(b => b.day === day && b.focusIds.length)) return;
  const ready = state.stageSettlement?.affinity.filter(a => a.value === BOND_THRESHOLD) ?? [];
  // First invitations precede missed ones. Cycle missed appointments by their last day.
  const candidates = ready.flatMap(({actorId}) => {
    if (!input.after.chapterStory && actorId !== "norma") return [];
    const card = breakthroughCards.find(c => c.giverId === actorId);
    if (!card || input.after.progress.appliedGrowthIds.includes(card.id) || pending.some(e => e.card.actorIds.includes(actorId))) return [];
    const existing = state.events.find(e => e.origin === "bond" && e.card.id === card.id);
    if (existing && existing.status !== "cancelled") return [];
    return [{card, existing, last: existing?.fromPhase ?? -1}];
  });
  const next = candidates.sort((a,b) => a.last - b.last)[0];
  if (!next) return;
  if (next.existing) {
    Object.assign(next.existing, {fromPhase: phase, throughPhase: day * 4 - 1, status: "planned", publishedPhase: null, expiresPhase: null});
  } else {
    state.events.push(privateEvent("bond", next.card, input.group[0].id, phase));
  }
}
