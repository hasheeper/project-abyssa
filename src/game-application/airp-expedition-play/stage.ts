import { canonicalJson, invalid, sha256, type SettlementInput, type ValidatedD5Catalog } from "../../game-core/contracts";
import { airpPhaseIndex, prepareAirpSettlement, settlementTaskIdentity, type D5ExpeditionState } from "../../game-core/session";
import type { DirectorState } from "../airp-director/contracts";
import { emptyStageSettlement, gameSettlementPolicy } from "../airp-game/policy";
import { sameHead } from "../transaction";
import type { D5GameRecord } from "../versions/d5-contracts";
import type { HeadRef } from "../contracts";
import { choiceReaders, nodeActors } from "./contracts";

/** Replay the choice at its original revision. Node dialogue has no authority over rewards or affinity. */
export function settleStageNode(
  catalog: ValidatedD5Catalog, record: D5GameRecord, director: DirectorState, run: D5ExpeditionState,
  head: HeadRef, factId: string, clock: D5GameRecord["snapshot"]["campaign"]["clock"],
) {
  const plan = record.airpGame?.gm.jobs.find(job => job.stageRequestId && job.frames[0].departure.runId === run.run.id);
  if (!plan) return;
  const jobs = record.airpGame!.nodes[plan.id]?.jobs ?? [];
  const job = jobs.find(j => j.stage && j.selected && sameHead(j.selected.head, head));
  if (!job) return;
  const slot = plan.frames[0].context.rules.slots.find(s => s.id === job.node.slotId);
  const timing = run.node === "exit" ? "exit" : run.node === "room-complete" ? "cleared" : "arrive";
  const participants = nodeActors(job);
  const alive = run.run.party.filter(member => member.hp > 0 && member.id !== "kael");
  const validCast = job.stage?.actorIds
    ? participants.length === alive.length && alive.every(member => participants.includes(member.id))
    : participants.every(id => run.run.party.some(member => member.id === id && member.hp > 0));
  if (!slot || slot.layer !== run.run.layer || slot.roomIndex !== run.run.room || slot.timing !== timing ||
    !validCast ||
    job.status !== "completed" || !job.text || !job.selected || job.reads.length !== job.text.lines.length)
    invalid("stage.node", "远征节点与当前实战或阅读进度不符");
  const policy = gameSettlementPolicy(catalog, director.residentCast, record.snapshot.campaign.bondVersion);
  const shared = director.stageSettlement ??= emptyStageSettlement(policy.id);
  const phase = airpPhaseIndex(clock.day, clock.phase);
  const scope = {
    kind: "action" as const, boundaryId: job.id, actionId: job.node.id, runId: run.run.id,
    eventId: job.node.link?.kind === "commission" ? job.node.link.eventId : null,
  };
  const common = { phase, role: "current" as const, eventId: scope.eventId, actionId: scope.actionId, runId: scope.runId };
  const evidence: SettlementInput["evidence"] = job.text.lines.map((line, i) => ({
    ...common, kind: "read-paragraph", id: "read:" + job.id + ":" + i,
    head: job.reads[i], readAtRevision: job.reads[i].revision,
    archive: {sceneId: job.id, paragraphId: "paragraph:" + i, digest: sha256(line.speaker + "：" + line.text)},
    authority: line.speaker === "narrator" ? "fact" : "claim",
    speakerId: line.speaker === "narrator" ? null : line.speaker,
    knownBy: line.speaker === "narrator" ? ["kael"] : ["kael", ...participants],
  }));
  const choice = "choice:" + job.id;
  evidence.push({...common, id: choice, kind: "program-fact", factId,
    head, authority: "fact", speakerId: null, knownBy: choiceReaders(job)});
  const input: SettlementInput = {
    state: {protocol: 1, policyId: shared.policyId, head, phase, actors: shared.actors, affinity: shared.affinity},
    scope, policy, evidence, grants: [], fullActorCards: [], actorLocks: [],
    openThreads: shared.openThreads, priorReceipts: shared.receipts,
  };
  const task = settlementTaskIdentity(input);
  const prepared = prepareAirpSettlement(input, {
    protocol: 1, ...task, actors: [], affinity: [], items: [],
    memory: {points: [{ kind: "fact", text: "远征中的回应：" + job.selected.text,
      speakerId: null, knownBy: choiceReaders(job), basisIds: [choice] }], open: [], close: [], priorReceiptIds: []},
  }, {head, receipts: shared.receipts, appliedItemOperations: []});
  if (prepared.status !== "prepared") invalid("stage.node", "节点选择已结算");
  const {batch} = prepared;
  shared.memories.push(structuredClone(batch.memory));
  shared.receipts.push({
    id: "settled:" + sha256(canonicalJson([batch.taskId, batch.inputHash])),
    taskId: batch.taskId, inputHash: batch.inputHash, committedHead: head, effects: [], memoryId: batch.memory.id,
  });
  return { job, taskId: batch.taskId };
}
