import type { D5Catalog } from "../contracts/d5";
import type { D5Projection } from "./d5-types";
import { hasManorPatrolAccess } from "./game-start";

type Campaign = Pick<D5Projection, "manor" | "airpDemoStart" | "tutorial" | "openingFlowVersion" | "chapterClaim" | "settlements" | "giftGrantId">;

/** Only settled runs count. The journal, daily director and route checks read the same evidence. */
export function chapterProgress(catalog: D5Catalog, campaign: Campaign) {
  if (catalog.contentVersion !== 31) return null;
  const reefClears = campaign.settlements.filter(t => t.routeId === "tide-reef.ordinary" && t.outcome === "cleared").length;
  const requiredClears = 2;
  const giftClaimed = !!campaign.giftGrantId;
  const sealed = hasManorPatrolAccess(campaign, catalog);
  const stage = sealed ? "patrol"
    : campaign.manor.takeover ? "return"
    : campaign.tutorial && !["completed", "exempt"].includes(campaign.tutorial.status) ? "opening"
    : reefClears > 0 && !giftClaimed ? "gift"
    : reefClears < requiredClears ? "reef" : "manor";
  return {
    stage, reefClears, requiredClears, giftClaimed, sealLevel: sealed ? 1 : 0,
    requiredEventId: stage === "gift" ? catalog.progression.gift.eventId
      : stage === "return" ? campaign.manor.story?.storyId ?? null : null,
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
  if (chapter?.stage === "return") return false;
  if (catalog.expeditions?.[routeId]) return true;
  if (chapter && routeId === catalog.manor?.firstClearRouteId) return chapter.stage === "manor";
  if (chapter) return routeId === catalog.manor?.maintenanceRouteId && chapter.stage === "patrol";
  return routeId === (hasManorPatrolAccess(campaign, catalog) ? catalog.manor?.maintenanceRouteId : catalog.manor?.firstClearRouteId);
}

export function ordinaryReturnGrantsGrowth(catalog: D5Catalog, routeId: string) {
  return catalog.expeditions?.[routeId]?.grantsGrowth ?? (routeId === catalog.manor?.firstClearRouteId || routeId === catalog.manor?.maintenanceRouteId);
}
