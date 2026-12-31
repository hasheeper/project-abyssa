import { z, type Json } from "@koma/protocol";
import { householdDirectorDocuments } from "../content/presentation/airp/household-documents";
import { tibbyAppraisalReference } from "../content/presentation/airp/appraisal-reference";
import { APPRAISAL_EMOTIONS, EXPEDITION_ENDINGS, canonicalJson, sha256 } from "../game-core/contracts";
import { airpPhaseIndex, createD5ExpeditionEngine, expeditionTaskId, ordinaryExpeditionAvailable, validateExpeditionPlan } from "../game-core/session";
import type { D5GameRecord } from "../game-application";
import { sameHead } from "../game-application/transaction";
import { parseD5Request } from "../game-application/versions/d5-parse";
import { freezeExpeditionFrame } from "../game-application/airp-expedition-gm/context";
import type { ExpeditionDocument, ExpeditionFrame, ExpeditionJob } from "../game-application/airp-expedition-gm/contracts";
import { reduceAirpGameCommit } from "../game-application/airp-game/commit";
import type { AirpGameState } from "../game-application/airp-game/contracts";
import { gameSettlementPolicy } from "../game-application/airp-game/policy";
import { currentGamePlan, projectGameGm } from "../game-application/airp-game/projection";
import { createSettlementLedger } from "../game-application/airp-settlement/service";
import { catalog } from "./catalog";

const selection = z.strictObject({
  routeId: z.string().min(1), partyIds: z.array(z.string()).min(2).max(5),
  itemIds: z.array(z.string()), supplyQuantities: z.record(z.string(), z.int().positive()).optional(),
});
const line = z.strictObject({ text: z.string().trim().min(1).max(240), emotion: z.enum(APPRAISAL_EMOTIONS) });
const copy = z.strictObject({
  unknownName: z.string().max(40), appearance: z.string().max(400),
  name: z.string().max(60), description: z.string().max(600),
  selectUnknown: line, selectKnown: line, appraisal: z.array(line).min(1).max(4), sold: line,
});
const companion = z.int().min(1).max(4);
export const expeditionTool = z.strictObject({
  focus: z.string().trim().min(1).max(400),
  nodes: z.array(z.strictObject({
    slotId: z.string().min(1), companion: z.union([companion, z.array(companion).min(1).max(2)]),
    intent: z.string().trim().min(1).max(400),
    objectiveId: z.string().nullable(), itemDescription: z.string().trim().min(1).max(400).nullable(),
  })).min(2).max(3),
  appraisalItems: z.array(copy).max(2),
});
export function pendingDeparture(record: D5GameRecord) {
  const job = currentGamePlan(record);
  if (job?.stageRequestId && job.status === "accepted") return job;
}

// Add the allowance before freezing a new trip. Replays keep their original manifest.
export function withAllowance(itemIds: string[]) {
  const missing = catalog.data.economy!.freeItemIds.filter(id => !itemIds.includes(id));
  return [...itemIds, ...missing];
}

export function freezeDeparture(record: D5GameRecord, payload: Json, requestId: string) {
  const picked = selection.parse(payload);
  picked.itemIds = withAllowance(picked.itemIds);
  const {campaign, run} = record.snapshot;
  if (run || !ordinaryExpeditionAvailable(catalog.data, campaign, picked.routeId) ||
      record.airpGame?.gm.jobs.some(j => !["started", "cancelled"].includes(j.status))) throw Error("当前路线不可出征，请先核对整备。");
  const seed = Number.parseInt(sha256(canonicalJson([record.head, requestId])).slice(0, 8), 16);
  const { supplyQuantities, ...basePicked } = picked;
  const departureInput = catalog.data.facilities ? { ...basePicked, ...(supplyQuantities ? { supplyQuantities } : {}) } : basePicked;
  const {command} = parseD5Request({protocolVersion: 4, saveId: record.head.saveId,
    expectedHead: record.head, clientRequestId: requestId,
    command: {type: "start-expedition", ...departureInput, runId: requestId, seed}});
  if (command.type !== "start-expedition") throw Error("无效的出征指令");
  const {type: _type, ...input} = command;
  const departure = {...input, itemIds: input.itemIds ?? []};
  createD5ExpeditionEngine(catalog).create(structuredClone(campaign), structuredClone(departure));
  const policy = gameSettlementPolicy(catalog, record.airpDirector?.residentCast, campaign.bondVersion);
  const documents: ExpeditionDocument[] = [];
  for (const source of householdDirectorDocuments) {
    if (source.id === "world" || source.kind === "player" ||
      source.kind === "character" && (picked.partyIds.includes(source.id) ||
        record.airpDirector?.events.some(e => e.card.actorIds.includes(source.id) && e.actionPhase !== null))) {
      documents.push({id: source.id, kind: source.kind === "character" ? "character" : source.kind === "player" ? "player" : "world",
        text: source.text, digest: source.sha256, triggerIds: [picked.routeId]});
    }
  }
  documents.push({...tibbyAppraisalReference, triggerIds: [picked.routeId]});
  // Stage supplies the live preset and worldbook. The D5 frame freezes its relevant originals once.
  const game: AirpGameState = {
    ...(record.airpGame ?? {
      version: 1, worldHead: record.head, gm: {version: 1, jobs: []}, nodes: {},
      material: {version: 1, preset: "abyssa-r8", sources: [], common: {}, specials: {}},
      settlement: createSettlementLedger(policy, {
        protocol: 1, policyId: policy.id, head: record.head, actors: [], affinity: [],
        phase: airpPhaseIndex(campaign.clock.day, campaign.clock.phase),
      }),
    }),
    preparation: {departure, intent: "沿选定路线探索，承接已登记的巡守目标。", documents,
      appraisalPlanVersion: 1, commissionRewardVersion: 1},
  };
  const packet = projectGameGm({...record, airpGame: game}, catalog);
  const frame = freezeExpeditionFrame(packet.context, packet.documents, departure);
  return {game, frame};
}

function sceneSlots({slots, commissions}: ExpeditionFrame["context"]["rules"]) {
  return slots.filter(slot => {
    if (slot.timing === "arrive") return slot.layer === 1 && slot.roomIndex === 0;
    if (slot.timing === "exit") return true;
    return commissions.length ? commissions.some(c => c.slotId === slot.id)
      : catalog.data.journey!.rooms[slot.roomDefinitionId].kind === "battle";
  });
}

export function planningContext(frame: ExpeditionFrame, record: D5GameRecord) {
  const {rules, actors, affinity, openThreads, tasks} = frame.context;
  const equipment = record.snapshot.campaign.progress.equipment.filter(e => rules.departure.partyIds.includes(e.ownerId));
  return {
    route: rules.departure.routeId, companions: rules.departure.partyIds.slice(1).map((id, index) => ({id, companion: index + 1})),
    supplies: frame.departure.supplyQuantities ?? Object.fromEntries(frame.departure.itemIds.map(id => [id, catalog.data.journey!.items[id]?.capacity ?? 1])), equipment,
    slots: sceneSlots(rules).map(({id, timing, roomDefinitionId, objectiveIds}) => ({slotId: id, timing, roomDefinitionId, objectiveIds})),
    commissions: rules.commissions.map(({eventId, title, objectiveId, slotId, itemTemplateId}) => ({
      title, objectiveId, slotId, giverId: record.airpDirector?.events.find(e => e.id === eventId)?.card.giverId,
      item: rules.itemTemplates.find(t => t.id === itemTemplateId)!.fields.find(f => f.key === "label")!.values![0],
    })),
    appraisalItems: rules.appraisalSlots!.map(({roomDefinitionId, baseDefinitionId, rarity}) => ({roomDefinitionId, baseDefinitionId, rarity})),
    tibby: tibbyAppraisalReference.text, actors, affinity, openThreads, tasks, budget: rules.schedule.budget,
  };
}

// Only the host binds instance IDs, economic prototypes, actor IDs and existing obligations.
export function preparePlan(frame: ExpeditionFrame, raw: unknown) {
  const draft = expeditionTool.parse(raw);
  const {rules} = frame.context;
  const obligations = rules.commissions;
  const slots = sceneSlots(rules);
  const positions = draft.nodes.map(node => slots.findIndex(slot => slot.id === node.slotId));
  const battles = Math.max(1, obligations.length);
  if (draft.nodes.length < 1 + battles || positions.some((pos, i) => {
    const timing = i === 0 ? "arrive" : i <= battles ? "cleared" : "exit";
    return slots[pos]?.timing !== timing || (i > 0 && pos <= positions[i - 1]);
  })) throw Error("按路线顺序安排首房起势、目标房战后，最后可选一个出口。");
  const basisIds = obligations.length ? obligations.flatMap(c => c.basisIds) : [rules.sourceIds[0]];
  const itemDefinitions: {key: string; templateId: string; fields: Record<string, string>}[] = [];
  const nodes = draft.nodes.map((node, index) => {
    const numbers = Array.isArray(node.companion) ? node.companion : [node.companion];
    const actorIds = [...new Set(numbers.map(n => rules.departure.partyIds[n]))];
    if (actorIds.some(id => !id)) throw Error("同行者编号超出当前队伍");
    const objective = obligations.find(c => c.objectiveId === node.objectiveId);
    const itemKeys: string[] = [];
    if (objective) {
      if (objective.slotId !== node.slotId || !node.itemDescription) throw Error("委托物必须绑定原目标房并给出外观");
      const template = rules.itemTemplates.find(t => t.id === objective.itemTemplateId)!;
      const key = "quest:" + index;
      itemKeys.push(key);
      itemDefinitions.push({key, templateId: template.id, fields: {
        label: template.fields.find(f => f.key === "label")!.values![0],
        description: node.itemDescription, awardWhen: "room-cleared",
      }});
    } else if (node.objectiveId !== null || node.itemDescription !== null) throw Error("该目标未在本趟登记");
    return {
      id: "node:" + index, slotId: node.slotId, actorIds, intent: node.intent,
      basisIds: objective?.basisIds ?? [rules.sourceIds[0]], prerequisites: [], actionIds: [], itemKeys,
      link: objective ? {kind: "commission", role: "objective", eventId: objective.eventId, stepId: objective.stepId} : null,
      stop: "scene-end",
    };
  });
  if (draft.appraisalItems.length !== rules.appraisalSlots!.length) throw Error("请逐件提供本趟鉴定物文案，数量须与槽位一致");
  const appraisalItems = draft.appraisalItems.map((item, i) => ({...item, slotKey: rules.appraisalSlots![i].key}));
  const intent = ["按实际战果返程", "记录已完成的部分", "按撤离时携带的物品返程", "如实记录失利", "保留未见目标"];
  return validateExpeditionPlan(rules, {
    protocol: 1, taskId: expeditionTaskId(rules), inputHash: frame.inputHash,
    focus: {kind: obligations.length ? "commission" : "exploration", id: obligations[0]?.eventId ?? null, intent: draft.focus, basisIds},
    nodes, itemDefinitions, events: [], appraisalItems,
    endings: EXPEDITION_ENDINGS.map((outcome, i) => ({outcome, intent: intent[i], basisIds, returnEventIds: obligations.map(c => c.eventId)})),
  }, frame.inputHash);
}

function commitJob(record: D5GameRecord, job: ExpeditionJob) {
  const next = structuredClone(record.airpGame!.gm);
  const index = next.jobs.findIndex(j => j.id === job.id);
  if (index === -1) next.jobs.push(job);
  else next.jobs[index] = job;
  const change = index === -1 ? {kind: "accept" as const, plan: job.prepared!} : null;
  return reduceAirpGameCommit(record, catalog, {kind: "gm", command: {expectedHead: record.head, next, change}}).candidate;
}

export function acceptDeparture(record: D5GameRecord, payload: Json, raw: unknown, requestId: string) {
  const {game, frame} = freezeDeparture(record, payload, requestId);
  const prepared = preparePlan(frame, raw);
  const initial = reduceAirpGameCommit(record, catalog, {kind: "prepare", command: {expectedHead: record.head, next: game}}).candidate;
  return commitJob(initial, {
    id: prepared.id, stageRequestId: requestId, frames: [frame], prepared, attempts: [], status: "accepted",
    acceptedAt: {...initial.head, revision: initial.head.revision + 1}, departureTicket: null, problem: null, startFactId: null,
  });
}

export function confirmDeparture(record: D5GameRecord, payload: Json, cancel: boolean) {
  const {planId} = z.strictObject({planId: z.string()}).parse(payload);
  const job = pendingDeparture(record);
  if (!job || job.id !== planId) throw Error("当前出征安排已变更");
  if (cancel) return commitJob(record, {...job, status: "cancelled"});
  if (!job.acceptedAt || !sameHead(job.acceptedAt, record.head)) throw Error("整备已变动，请取消后重新安排出征。");
  const frame = job.frames[0];
  const plan = validateExpeditionPlan(frame.context.rules, job.prepared!.proposal, frame.inputHash);
  return commitJob(record, {...job, departureTicket: {
    expectedHead: {...record.head, revision: record.head.revision + 1},
    commandHash: frame.context.rules.departure.commandHash, proposalHash: plan.proposalHash,
  }});
}

export function bindDeparture(record: D5GameRecord) {
  const job = currentGamePlan(record);
  const start = record.facts.find(fact => fact.kind === "journey" && sameHead(fact.source, record.head));
  if (!job?.stageRequestId || !job.departureTicket || start?.kind !== "journey" || start.payload.operation.type !== "start" ||
      job.departureTicket.expectedHead.revision + 1 !== start.source.revision || start.payload.operation.input.runId !== job.stageRequestId)
    throw Error("未找到本趟出征凭据");
  return commitJob(record, {...job, status: "started", startFactId: start.id});
}
