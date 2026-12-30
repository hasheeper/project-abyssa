import type { DirectorEvent } from "./contracts";
import type { DirectorContent } from "../../game-core/contracts";

/** A generated event has its own definition ID. Its quest item belongs to the authored target. */
export function patrolItemLabel(content: DirectorContent, objectiveId: string) {
  const sourceId = content.fixed.find(f => f.card.actions.some(a =>
    a.kind === "patrol" && a.objectiveId === objectiveId))?.sourceId;
  const source = content.authorSources.find(s => s.id === sourceId);
  const label = (source?.body as {card?: {objective?: {itemLabel?: unknown}}})?.card?.objective?.itemLabel;
  return typeof label === "string" ? label : undefined;
}

/** Only a single-path patrol is fully determined by accepting the offer. */
export function singlePathPatrol(e: DirectorEvent) {
  const action = e.card.actions[e.actionIndex];
  return e.card.actions.length === 1 && e.actionIndex === 0 && action?.kind === "patrol" && action.choices.length === 1;
}

/** Reading role and executable registration are independent after the explicit upgrade. */
export function registeredPatrol(e: DirectorEvent) {
  return e.actionPhase !== null && e.card.actions[e.actionIndex]?.kind === "patrol" &&
    (e.status === "waiting-action" && e.role === "action" || e.status === "accepted" && e.role === "acceptance" && singlePathPatrol(e));
}

/** A visible invitation or a previous trip's feedback cannot reserve another departure. */
export function departurePatrol(e: DirectorEvent, content: DirectorContent | undefined, routeId: string) {
  const action = e.card.actions[e.actionIndex];
  if (!registeredPatrol(e) || e.binding || action?.kind !== "patrol") return;
  const target = content?.capabilities.objectives[action.objectiveId];
  if (target?.routeId === routeId) return { action, target };
}
