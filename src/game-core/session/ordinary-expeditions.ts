import type { D5Catalog } from "../contracts/d5";
import type { D5Projection } from "./d5-types";
import { hasManorPatrolAccess } from "./game-start";

type Campaign = Pick<D5Projection, "manor" | "airpDemoStart" | "tutorial" | "openingFlowVersion" | "chapterClaim" | "settlements" | "giftGrantId" | "chapterStory">;

/** Only settled runs count. The journal, daily director and route checks read the same evidence. */
export function chapterProgress(catalog: D5Catalog, campaign: Campaign) {
  if (catalog.contentVersion !== 31) return null;
  const reefClears = campaign.settlements.filter(t => t.routeId === "tide-reef.ordinary" && t.outcome === "cleared").length;
  const requiredClears = 2;
  const giftClaimed = !!campaign.giftGrantId;
  const sealed = hasManorPatrolAccess(campaign, catalog);
  const ready = !campaign.tutorial || ["completed", "exempt"].includes(campaign.tutorial.status);
  const first = reefClears > 0, second = reefClears >= requiredClears;
  const takeover = !!campaign.manor.takeover;
  const story = campaign.chapterStory;
  const rescued = !story || story.readings.some(row => row.beat === "rescue");
  const briefed = !story || story.readings.some(row => row.beat === "briefing");
  const banquet = !!story && campaign.manor.story?.status === "viewed";
  const showingSeal = story?.readings.some(row => row.beat === "council" && !row.skipped) &&
    !story.readings.some(row => row.beat === "seal");
  // Only actionable goals are projected. The gift and second clear can coexist.
  const beats = [
    {id: "chapter1.opening", stage: "opening", entry: "tutorial", prereq: true, completed: ready},
    {id: "chapter1.reef", stage: "reef", entry: "map", prereq: ready, completed: first},
    {id: "chapter1.gift", stage: "gift", entry: "mansion_anchor", prereq: first, completed: giftClaimed},
    {id: "chapter1.revisit", stage: "reef", entry: "map", prereq: first, completed: second},
    {id: "chapter1.rescue", stage: "rescue", entry: "post_expedition", prereq: second, completed: rescued},
    {id: "chapter1.briefing", stage: "briefing", entry: "mansion_anchor", prereq: second && rescued && giftClaimed, completed: briefed},
    {id: "chapter1.manor", stage: "manor", entry: "map", prereq: second && giftClaimed && briefed, completed: takeover},
    {id: "chapter1.banquet", stage: "return", entry: "post_expedition", prereq: takeover, completed: sealed || banquet},
    {id: "chapter1.council", stage: "council", entry: "post_expedition", prereq: banquet, completed: sealed},
    {id: "chapter1.seal", stage: "seal", entry: "post_expedition", prereq: !!story && sealed, completed: !showingSeal},
    {id: "chapter1.answer", stage: "sofa", entry: "sofa_core", prereq: !!story && sealed && !showingSeal, completed: !!story?.answer},
    {id: "chapter1.epilogue", stage: "epilogue", entry: "mansion_anchor", prereq: !!story?.answer, completed: !!story?.readings.some(r => r.beat === "epilogue")},
  ] as const;
  const goals = beats.filter(b => b.prereq && !b.completed).map(({id, stage, entry}) => ({id, stage, entry}));
  const stage = goals.at(0)?.stage ?? "patrol";
  return {
    stage, goals, reefClears, requiredClears, giftClaimed, sealLevel: sealed ? 1 : 0,
    requiredEventId: stage === "gift" ? catalog.progression.gift.eventId
      : stage === "return" ? campaign.manor.story?.storyId ?? null : stage === "sofa" ? "chapter1.answer" : null,
  };
}

export function requiredStoryIds(catalog: D5Catalog, campaign: D5Projection) {
  const id = campaign.activeStoryId ?? chapterProgress(catalog, campaign)?.requiredEventId;
  return id ? [id] : [];
}

export function isOrdinaryExpedition(catalog: D5Catalog, routeId: string) {
  return routeId === catalog.manor?.firstClearRouteId || routeId === catalog.manor?.maintenanceRouteId || !!catalog.expeditions?.[routeId];
}

/** Used by departure, fact replay and the runtime's read-only map projection. */
export function ordinaryExpeditionAvailable(catalog: D5Catalog, campaign: Campaign, routeId: string) {
  if (campaign.tutorial && !["completed", "exempt"].includes(campaign.tutorial.status)) return false;
  const chapter = chapterProgress(catalog, campaign);
  if (chapter && ["return", "rescue", "briefing", "council", "seal", "epilogue"].includes(chapter.stage)) return false;
  if (catalog.expeditions?.[routeId]) return true;
  if (chapter && routeId === catalog.manor?.firstClearRouteId) return chapter.stage === "manor";
  if (chapter) return routeId === catalog.manor?.maintenanceRouteId && chapter.sealLevel === 1;
  return routeId === (hasManorPatrolAccess(campaign, catalog) ? catalog.manor?.maintenanceRouteId : catalog.manor?.firstClearRouteId);
}

export function ordinaryReturnGrantsGrowth(catalog: D5Catalog, routeId: string) {
  return catalog.expeditions?.[routeId]?.grantsGrowth ?? (routeId === catalog.manor?.firstClearRouteId || routeId === catalog.manor?.maintenanceRouteId);
}
