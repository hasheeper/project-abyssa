import { airpPhaseIndex, directorSceneId } from "../../game-core/session";
import type { SettlementInput, SettlementScope } from "../../game-core/contracts";
import type { D5Fact } from "../versions/d5-contracts";
import { registeredPatrol } from "./commissions";
import type { DirectorEvent, DirectorState } from "./contracts";

/** Only explicit, on-site choices can cover both the invitation and the act. */
export function onSiteAction(event: DirectorEvent) {
  const { card } = event;
  const [action] = card.actions;
  if (event.role !== "offer" || card.actions.length !== 1 || action.kind !== "do" ||
      action.actorId !== card.giverId || action.locationId !== card.locationId) return;
  const defaultOffer = card.choices.length === 1 && card.choices[0].id === "participate";
  const sameChoices = card.choices.length === action.choices.length && card.choices.every(choice =>
    action.choices.some(option => option.id === choice.id && option.label === choice.label));
  if (defaultOffer || sameChoices) return action;
}

export function canFinishStageScene(event: DirectorEvent) {
  return (event.role === "followup" && event.status === "offered") ||
    (event.role === "feedback" && event.status === "feedback" && event.actionOutcome !== null) ||
    (event.role === "result" && event.status === "ready" && event.delivery?.status !== "pending");
}

export function pendingStageFinish(event: DirectorEvent, facts: readonly D5Fact[], retracted: readonly string[]) {
  const last = facts.find(f => f.id === event.evidenceIds.at(-1) && !retracted.includes(f.id));
  if (last?.kind !== "airp-director") return;
  const command = last.payload.command;
  if (command.type === "airp-director-stage-finish" && command.homeVersion && command.eventId === event.id) return last;
}

/** The D5 replay and the GM proposal must hash the same boundary, including old action-only archives. */
export function stageBoundary(event: DirectorEvent, decisionId: string, facts: readonly D5Fact[], retracted: readonly string[]) {
  const scope: SettlementScope = {
    kind: "action", boundaryId: decisionId, eventId: event.id, actionId: decisionId, runId: null,
  };
  const last = pendingStageFinish(event, facts, retracted);
  if (!last) return {scope};
  const lifecycle: NonNullable<SettlementInput["lifecycle"]> = [];
  const runId = event.role === "feedback" ? event.binding?.runId : event.delivery?.runId;
  const source = facts.find(f => f.kind === "progression" && f.payload.type === "expedition-settled" &&
    f.payload.terminal.runId === runId && event.evidenceIds.includes(f.id) && !retracted.includes(f.id));
  if (runId && !source) throw Error("缺少本次返程凭据");
  scope.runId = runId ?? null;
  if (runId) lifecycle.push({kind: "run", id: runId, basisIds: ["home:return"]});
  if (event.role === "feedback" && runId) {
    scope.kind = "run";
  } else if (event.role === "result" || event.role === "followup") {
    scope.kind = "event";
    lifecycle.push({kind: "event", id: event.id, basisIds: ["decision:leave"]});
  }
  return {scope, lifecycle, finish: last, source, deliveryId: event.delivery?.confirmedFactId};
}

/** A joined archive must attest to this decision and its own first read, even after a defer/re-entry. */
export function stageProgressProof(state: DirectorState, event: DirectorEvent, facts: readonly D5Fact[], retracted: readonly string[]) {
  const accepted = event.status === "accepted" && event.role === "acceptance";
  if ((!accepted && !canFinishStageScene(event)) || registeredPatrol(event)) return;
  const effective = (id: string | undefined) => facts.find(f => f.id === id && !retracted.includes(f.id));
  const archive = effective(event.evidenceIds.at(-1));
  if (archive?.kind !== "airp-director") return;
  const settlement = archive.payload.command;
  if (settlement.type !== "airp-director-stage-settle" || settlement.eventId !== event.id ||
      !event.readSceneIds.includes(settlement.sceneId) ||
      !state.stageSettlement?.sceneEpisodes.some(ep => ep.decisionId === settlement.decisionId &&
        ep.eventId === event.id && ep.zoneId === settlement.zoneId && ep.sceneId === settlement.sceneId)) return;
  const source = (key: string) => {
    const evidence = settlement.evidence.find(ev => ev.id === key && ev.role === "current");
    if (evidence?.kind !== "program-fact" || !event.evidenceIds.includes(evidence.factId)) return;
    const fact = effective(evidence.factId);
    return fact?.kind === "airp-director" ? fact : undefined;
  };
  const first = source("turn:1:read")?.payload.command;
  const leave = source("decision:leave");
  const decision = leave?.payload.command;
  if (first?.type !== "airp-director-stage-read" || first.eventId !== event.id ||
      first.sceneId !== settlement.sceneId || first.turn !== 1 || !decision) return;
  const choice = decision.type === "airp-director-choose";
  if (choice) {
    if ((!accepted && event.role !== "feedback") || decision.eventId !== event.id ||
        event.selected.at(-1)?.sourceId !== leave?.id) return;
  } else if (decision.type !== "airp-director-stage-finish" || decision.eventId !== event.id ||
      decision.sceneId !== settlement.sceneId || accepted) return;
  const role = accepted ? "offer" : choice ? "action" : event.role;
  if (settlement.sceneId !== directorSceneId(event.id, role, event.actionIndex, event.occurrence)) return;
  return {
    decisionId: settlement.decisionId,
    phase: airpPhaseIndex(archive.worldTime.day, archive.worldTime.phase),
    onSite: choice && !!decision.actionChoiceId,
  };
}
