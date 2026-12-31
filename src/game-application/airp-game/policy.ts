import type { SettlementGrant, SettlementPolicy, ValidatedD5Catalog, DirectorResidentCast } from "../../game-core/contracts";
import { residentActorOrder, withResidentCapabilities } from "../airp-director/residents";
import type { NodeJob } from "../airp-expedition-play/contracts";
import type { DirectorEvent, StageSettlementState } from "../airp-director/contracts";
import type { SettlementLedger } from "../airp-settlement/contracts";

export const BOND_THRESHOLD = 7;
export const BOND_POLICY = "airp-bond-1";
export const bondActors = ["elora", "eustice", "norma", "kororo", "marietta"];

export function emptyStageSettlement(policyId: string): StageSettlementState {
  return {version: 1, policyId, affinity: [], actors: [], receipts: [], memories: [], openThreads: [], sceneEpisodes: []};
}

/** Only a versioned start changes policy. Old tasks include the entire policy in their input hash. */
export function gameSettlementPolicy(catalog: ValidatedD5Catalog, residents?: DirectorResidentCast, bondVersion?: 1): SettlementPolicy {
  const capabilities = withResidentCapabilities(catalog.data.airpDirector!.capabilities, residents);
  const residentIds = residentActorOrder(residents);
  if (bondVersion && !residentIds.includes("marietta")) residentIds.push("marietta");
  return { id: bondVersion ? BOND_POLICY : "airp-game-demo-2", actorIds: ["elora", "eustice", "norma", "kororo", ...residentIds], observerIds: ["kael", "elora", "eustice", "norma", "kororo", ...residentIds],
    locationIds: [...new Set([...Object.keys(catalog.data.routes), ...capabilities.locationIds])], endConditionIds: [],
    affinity: bondVersion ? {
      initial: 0, min: 0, max: BOND_THRESHOLD, eventAbsLimit: 4,
      grades: [{id: "none", delta: 0}, {id: "ripple", delta: 1}, {id: "meaningful", delta: 2}, {id: "spark", delta: 4}],
    } : { initial: 0, min: -100, max: 100, eventAbsLimit: 2, grades: [{ id: "none", delta: 0 }, { id: "closer", delta: 1 }, { id: "strained", delta: -1 }] },
    activities: [{ id: "resting", busy: true, maxPhases: 1 }, { id: "occupied", busy: true, maxPhases: 1 }],
    conditions: [{ id: "tired", maxPhases: 2 }, { id: "unsettled", maxPhases: 1 }] };
}
export function gameGrants(ledger: Pick<SettlementLedger, "policy" | "receipts">, actorIds: string[], boundaryId: string, eventId: string | null, finalEvent = false, atHome = false): SettlementGrant[] {
  if (ledger.policy.id !== "airp-game-demo-2" && ledger.policy.id !== BOND_POLICY) return [];
  return actorIds.filter(id => ledger.policy.actorIds.includes(id)).flatMap(actorId => {
    const grants: SettlementGrant[] = [{ id: `actor:${boundaryId}:${actorId}`, kind: "actor", actorId, changeId: boundaryId, fields: atHome ? ["location", "activity", "conditions"] : ["activity", "conditions"] }];
    const used = ledger.receipts.flatMap(r => r.effects).filter(e => e.kind === "affinity" && e.actorId === actorId && e.eventId === eventId).reduce((n, e) => n + (e.kind === "affinity" ? Math.abs(e.delta) : 0), 0);
    if (eventId && used < ledger.policy.affinity.eventAbsLimit) grants.push({ id: `affinity:${boundaryId}:${actorId}`, kind: "affinity", actorId, eventId, accountId: finalEvent ? "event" : boundaryId });
    return grants;
  });
}
/** A pending physical handover reserves the remaining event affinity for the result. */
export function stageSceneGrants(ledger: Pick<SettlementLedger, "policy" | "receipts"> & Pick<StageSettlementState, "affinity">, actorIds: string[],
  scope: import("../../game-core/contracts").SettlementScope, event: DirectorEvent, applied: readonly string[]) {
  const grants = gameGrants(ledger, actorIds, scope.boundaryId, scope.eventId, scope.kind === "event", true);
  return grants.filter(grant => {
    if (grant.kind !== "affinity") return true;
    if (scope.kind === "run" && event.delivery?.status === "pending") return false;
    if (ledger.policy.id !== BOND_POLICY) return true;
    if (event.origin === "bond" || event.origin === "cognition" || event.status === "closed" || (event.role === "offer" && event.status === "offered")) return false;
    if (!bondActors.includes(grant.actorId) || applied.includes(`growth.${grant.actorId}.lv2`)) return false;
    return !ledger.affinity.some(row => row.actorId === grant.actorId && row.value >= BOND_THRESHOLD);
  });
}

export function gameNodeGrants(ledger: SettlementLedger, job: NodeJob) {
  return gameGrants(ledger, job.node.actorIds, job.id, job.node.link?.kind === "commission" ? job.node.link.eventId : null);
}
