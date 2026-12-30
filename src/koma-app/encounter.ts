import { z, zoneRef, type Json, type LoreCatalog, type Outcome, type ZoneState } from "@koma/protocol";
import { advanceZone, enterZone, leaveZone } from "@koma/protocol/zone";
import { currentGamePlan, gameHash, projectGameNode } from "../game-application/airp-game/projection";
import { reduceAirpGameCommit } from "../game-application/airp-game/commit";
import { withPlanNodes } from "../game-application/airp-expedition-play/service";
import { nodeGate } from "../game-application/airp-expedition-play/context";
import type { D5GameRecord } from "../game-application";
import { catalog } from "./catalog";
import { pack } from "./checkpoint";
import { performance, sceneWriter, validatePerformance } from "./writer";
import type { State } from "./server-entry";

export function encounter(record: D5GameRecord) {
  const run = record.snapshot.run;
  if (run?.kind !== "expedition" || run.state.tutorial || !currentGamePlan(record)?.stageRequestId) return;
  const snapshot = projectGameNode(record, catalog);
  const ledger = withPlanNodes(snapshot);
  const job = ledger.jobs.find(j => j.status === "open") ??
    ledger.jobs.find(j => nodeGate({...snapshot, ledger}, j) === "ready");
  if (!job) return;
  const {routeId} = snapshot.program;
  const title = snapshot.plan.frames[0].context.rules.commissions.find(c =>
    job.node.link?.kind === "commission" && job.node.link.eventId === c.eventId)?.title ??
    (routeId === "tide-reef.ordinary" ? "潮声溶洞" : "旧庄园巡守");
  return {snapshot, ledger, job, title};
}

export function encounterView(record: D5GameRecord, zone?: ZoneState | null) {
  const scene = encounter(record);
  if (!scene) return;
  const {job, title, snapshot} = scene;
  return {id: job.id, title, entered: !!zone, routeId: snapshot.program.routeId,
    runId: snapshot.program.runId, readCount: job.reads.length, text: job.text};
}

const identity = z.strictObject({id: z.string()});
export function requireEncounter(record: D5GameRecord, id: string) {
  const scene = encounter(record);
  if (!scene || scene.job.id !== id) throw Error("战况已变化，请重新查看当前房间。");
  return scene;
}

export function encounterWriter(record: D5GameRecord, payload: Json, books: LoreCatalog) {
  const {job, snapshot, title} = requireEncounter(record, identity.parse(payload).id);
  if (job.text) throw Error("当前节点已有演出");
  const {program} = snapshot;
  const facts = JSON.parse(program.sources[0].text);
  const slot = snapshot.plan.frames[0].context.rules.slots.find(s => s.id === job.node.slotId)!;
  const scene = {
    cardId: job.node.id, eventId: job.id, sceneId: job.id, locationId: program.routeId,
    title, actorIds: job.node.actorIds, playerName: snapshot.plan.frames[0].context.playerName,
    role: "action" as const, form: "expedition", choices: [], intent: job.node.intent,
    situation: JSON.stringify({
      layer: slot.layer, room: slot.roomIndex + 1, timing: slot.timing, scene: facts.sceneId,
      party: facts.party, supplies: facts.supplies, carried: facts.actualLoot?.map((item: {unknownName?: string}) => item.unknownName).filter(Boolean),
      found: facts.questItems?.map((item: {label: string}) => item.label),
    }),
  };
  return sceneWriter({scene, catalog: books, mode: "offer", turn: 1, lane: "direct_writer",
    focus: "只演出眼前的一次短互动，选项仅表达态度。实际拾取、战斗、撤离、交付均以程序为准。禁止预演下一房间或猜测未鉴定物的真名。"});
}

export const encounterActions = new Set(["enterEncounter", "deliverEncounter", "readEncounter", "chooseEncounter", "skipEncounter"]);
const read = identity.extend({cursor: z.int().nonnegative()});
const choice = identity.extend({index: z.int().nonnegative()});
const delivery = identity.extend({value: performance});

export function transitionEncounter(state: State, record: D5GameRecord, action: string, payload: Json,
  floorId?: string): Outcome<State> {
  const {id} = z.object({id: z.string()}).parse(payload);
  const {ledger, job, title, snapshot} = requireEncounter(record, id);
  const zone = state.encounter;
  if (state.zone || state.settlement) throw Error("请先结束当前场景");
  if (action === "enterEncounter") {
    identity.parse(payload);
    if (zone || !floorId || job.status !== "waiting") throw Error("当前节点已入场");
    const ref = enterZone(floorId, title, {settlementMode: "immediate"});
    return {state: {...state, encounter: ref}, kind: "commit", facts: {zone: {...zoneRef.parse(ref), phase: "enter"}},
      display: {label: title}, result: {ok: true}};
  }
  if (!zone) throw Error("请先进入当前节点");
  const commit = (kind: "metadata" | "observation") => pack(reduceAirpGameCommit(record, catalog, {
    kind: "node", command: {kind, next: ledger, expectedHead: record.head, expectedWorldHead: snapshot.worldHead},
  }).candidate);
  if (action === "deliverEncounter") {
    if (!floorId || job.status !== "waiting" || zone.zoneTurn !== 0) throw Error("当前节点已有演出");
    const text = validatePerformance(delivery.parse(payload).value, job.node.actorIds);
    const ref = advanceZone(zone);
    job.stage = {floorId, zoneId: ref.zoneId, textHash: gameHash(text)};
    job.status = "open";
    job.frozenWorld = snapshot.worldHead;
    job.triggerSources = snapshot.program.sources;
    job.shown = true;
    job.text = text;
    return {state: {...state, game: commit("metadata"), encounter: ref}, kind: "commit",
      facts: {zone: {...zoneRef.parse(ref), phase: "turn"}}, knownBy: ["kael", ...job.node.actorIds],
      display: {label: title}, result: {ok: true}};
  }
  const head = {...record.head, revision: record.head.revision + 1};
  if (action === "readEncounter") {
    const {cursor} = read.parse(payload);
    if (!job.text || cursor !== job.reads.length || cursor >= job.text.lines.length) throw Error("阅读位置已变化");
    job.reads.push(head);
    return {state: {...state, game: commit("observation")}, kind: "commit", result: {ok: true}};
  }
  if (!floorId) throw Error("节点缺少离场凭据");
  if (action === "skipEncounter") {
    identity.parse(payload);
    if (job.shown || job.reads.length) throw Error("已演出的节点需要读完并选择回应");
    job.status = "skipped";
    job.skipReason = "player";
  } else {
    const {index} = choice.parse(payload);
    if (!job.text || job.reads.length !== job.text.lines.length || !job.text.choices[index]) throw Error("请读完后选择回应");
    job.selected = {index, text: job.text.choices[index], head};
    job.status = "completed";
  }
  return {state: {...state, game: commit("observation"), encounter: null}, kind: "commit",
    facts: {zone: leaveZone(advanceZone(zone)).reference, closes: floorId},
    ...(job.selected && {mainResult: {runId: snapshot.program.runId, nodeId: job.id, response: job.selected.text, knownBy: ["kael"]}}),
    display: {label: job.selected ? "回应同行者" : "继续探索"}, result: {ok: true}};
}
