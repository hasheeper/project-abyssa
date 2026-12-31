import { reefReturnLines } from "../content/presentation/reef-return";
import { reefWitnesses } from "../game-application/airp-director/reef-witnesses";
import { z } from "@koma/protocol";
import type { D5GameRecord } from "../game-application";

export const reefCursor = z.strictObject({terminalId: z.string(), cursor: z.int().nonnegative()});

export function terminalParty(record: D5GameRecord, terminalId: string) {
  const fact = record.facts.find(f => f.kind === "progression" && f.payload.type === "expedition-settled" &&
    f.payload.terminal.id === terminalId && !record.retractedFactIds.includes(f.id));
  if (fact?.kind !== "progression" || fact.payload.type !== "expedition-settled") throw Error("缺少本段战果");
  return fact.payload.finalRun.run.party;
}

/** Start only on the settlement that earned the first clear. Loading an old victory never starts a scene. */
export function firstReefVictory(record: D5GameRecord) {
  if (record.contentRef.contentVersion !== 31) return;
  const {settlements} = record.snapshot.campaign;
  const first = settlements.find(t => t.routeId === "tide-reef.ordinary" && t.outcome === "cleared");
  if (first && first.deepestLayer === 3 && first === settlements.at(-1)) return {terminalId: first.id, cursor: 0};
}

export function reefScene(record: D5GameRecord, progress: z.infer<typeof reefCursor>) {
  if (firstReefVictory(record)?.terminalId !== progress.terminalId) throw Error("首胜记录已变化");
  const {onSite} = reefWitnesses(terminalParty(record, progress.terminalId));
  const lines = reefReturnLines(onSite);
  if (progress.cursor >= lines.length) throw Error("首胜阅读位置已变化");
  return {...progress, onSite, lines};
}
