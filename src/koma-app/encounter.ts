import { z, zoneRef, type Json, type LoreCatalog, type Outcome, type ZoneState } from "@koma/protocol";
import { advanceZone, enterZone, leaveZone } from "@koma/protocol/zone";
import { currentGamePlan, gameHash, projectGameNode } from "../game-application/airp-game/projection";
import { reduceAirpGameCommit } from "../game-application/airp-game/commit";
import { withPlanNodes } from "../game-application/airp-expedition-play/service";
import { nodeGate } from "../game-application/airp-expedition-play/context";
import { choiceReaders, nodeActors, type NodeJob } from "../game-application/airp-expedition-play/contracts";
import type { D5GameRecord } from "../game-application";
import { catalog } from "./catalog";
import { storyHorizon } from "./story-horizon";
import { pack } from "./checkpoint";
import { performance, replyLines, sceneWriter, validatePerformance } from "./writer";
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
  const {rules} = snapshot.plan.frames[0].context;
  const slot = rules.slots.find(s => s.id === job.node.slotId)!;
  const objective = rules.commissions.find(c => job.node.link?.kind === "commission" && job.node.link.eventId === c.eventId);
  const title = objective?.title ??
    (routeId === "tide-reef.ordinary" ? "潮声溶洞" : "旧庄园巡守");
  const commission = objective ?? rules.commissions[0];
  const giverId = record.airpDirector?.events.find(e => e.id === commission?.eventId)?.card.giverId;
  const opening = slot.layer === 1 && slot.roomIndex === 0 && slot.timing === "arrive";
  const alive = snapshot.program.actorIds.filter(id => id !== "kael");
  const preferred = giverId && (opening || objective) ? [giverId, ...job.node.actorIds] : job.node.actorIds;
  const leads = [...new Set(preferred.filter(id => alive.includes(id)))].slice(0, 2);
  if (!leads.length && alive.length) leads.push(alive[0]);
  const actorIds = job.stage ? nodeActors(job) : [...leads, ...alive.filter(id => !leads.includes(id))];
  return {snapshot, ledger, job, title, slot, actorIds, leads, giverId};
}

/** Only dialogue heard by everyone here can carry over. Old choices were private. */
export function witnessedEncounters(jobs: NodeJob[], actorIds: string[]) {
  return jobs.flatMap(job => {
    const participants = nodeActors(job);
    if (!job.text || !job.reads.length || !actorIds.every(id => participants.includes(id))) return [];
    const spoken = (start: number, end: number) => job.text!.lines.slice(start, end)
      .filter(line => line.speaker !== "narrator").map(({speaker, text}) => ({speaker, text}));
    const offset = job.stage?.answer?.offset ?? job.reads.length;
    const lines = spoken(0, offset);
    const response = spoken(offset, job.reads.length);
    const selected = job.selected && actorIds.every(id => choiceReaders(job).includes(id)) ? job.selected.text : undefined;
    return [{source: job.id, knownBy: ["kael", ...participants], lines, ...(selected && {selected}), ...(response.length && {response})}];
  });
}

export const encounterDraft = z.strictObject({
  branches: z.array(replyLines.max(2)).max(3),
  reply: replyLines.optional(),
});

export function encounterView(record: D5GameRecord, zone?: ZoneState | null, draft?: z.infer<typeof encounterDraft>) {
  const scene = encounter(record);
  if (!scene) return;
  const {job, title, snapshot} = scene;
  const answer = job.stage?.answer;
  const response = answer && {text: answer.text, offset: answer.offset, lines: draft?.reply,
    waiting: answer.index === -1 && !draft?.reply};
  return {id: job.id, title, entered: !!zone, routeId: snapshot.program.routeId, response,
    runId: snapshot.program.runId, readCount: job.reads.length, text: job.text};
}

const identity = z.strictObject({id: z.string()});
export function requireEncounter(record: D5GameRecord, id: string) {
  const scene = encounter(record);
  if (!scene || scene.job.id !== id) throw Error("战况已变化，请重新查看当前房间。");
  return scene;
}

export function encounterWriter(record: D5GameRecord, payload: Json, books: LoreCatalog) {
  const {job, snapshot, title, slot, actorIds, leads, giverId} = requireEncounter(record, identity.parse(payload).id);
  const answer = job.stage?.answer;
  if (job.text && answer?.index !== -1) throw Error("当前节点已有演出");
  const {program} = snapshot;
  const facts = JSON.parse(program.sources[0].text);
  const active = record.snapshot.run;
  if (active?.kind !== "expedition") throw Error("当前没有远征");
  const run = active.state.run;
  const roomId = run.roomIds[slot.layer - 1][slot.roomIndex];
  const carried = (facts.actualLoot ?? []).flatMap((item: {roomId: string; unknownName?: string; appearance?: string}) =>
    item.unknownName ? [{unknownName: item.unknownName, appearance: item.appearance, justFound: item.roomId === roomId}] : []);
  const previous = witnessedEncounters(snapshot.ledger.jobs.filter(prior =>
    prior.planId === job.planId && prior.status === "completed"), actorIds);
  const giver = giverId && {id: giverId, status: actorIds.includes(giverId) ? "同行" :
    run.party.some(member => member.id === giverId) ? "倒地" : "留守"};
  const scene = {
    cardId: job.node.id, eventId: job.id, sceneId: job.id, locationId: program.routeId,
    title, actorIds, playerName: snapshot.plan.frames[0].context.playerName,
    role: "action" as const, form: "expedition", choices: [], intent: job.node.intent,
    situation: JSON.stringify({
      layer: slot.layer, room: slot.roomIndex + 1, timing: slot.timing, scene: facts.sceneId,
      leads, supporting: actorIds.slice(leads.length), giver, party: facts.party, supplies: facts.supplies,
      battle: program.battle, carried,
      found: run.commissionRewards?.items.map(({label, description, roomId: source}) => ({label, description, justFound: source === roomId})),
      previous: previous.map(({lines, selected, response}) => ({lines: lines.slice(-4), selected, response})),
    }),
  };
  return sceneWriter({scene, catalog: books, mode: answer ? "free_text" : "offer", turn: answer ? 2 : 1, lane: "direct_writer",
    storyHorizon: storyHorizon(record, actorIds),
    ...(answer && {playerInput: answer.text, priorTurns: [{turn: 1, lines: job.text!.lines.slice(0, answer.offset)}]}),
    focus: "由 leads 主戏，supporting 可用动作或一句短话搭腔。谈到在场同伴时让本人有所回应，倒地或留守者不开口。" +
      "承接 previous 的已读对白和选中回应，按本房战况写出余力或伤势，避免报数。只演眼前一件事，写同行者能听见的话或看见的动作。" +
      "拾取、战斗、撤离和交付以程序为准，未鉴定物只写暂名与外观。"});
}

export const encounterActions = new Set(["enterEncounter", "deliverEncounter", "readEncounter", "chooseEncounter", "deliverReply", "finishEncounter", "skipEncounter"]);
const read = identity.extend({cursor: z.int().nonnegative()});
const choice = z.union([identity.extend({index: z.int().nonnegative()}),
  identity.extend({text: z.string().trim().min(1).max(300)})]);
const delivery = identity.extend({value: performance, branches: encounterDraft.shape.branches.default([])});

export function transitionEncounter(state: State, record: D5GameRecord, action: string, payload: Json,
  floorId?: string): Outcome<State> {
  const {id} = z.object({id: z.string()}).parse(payload);
  const {ledger, job, title, snapshot, actorIds} = requireEncounter(record, id);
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
    const {value, branches} = delivery.parse(payload);
    const text = validatePerformance(value, actorIds);
    if (branches.length && branches.length !== text.choices.length) throw Error("选项与回应不符");
    const ref = advanceZone(zone);
    job.stage = {floorId, zoneId: ref.zoneId, textHash: gameHash(text), actorIds};
    job.status = "open";
    job.frozenWorld = snapshot.worldHead;
    job.triggerSources = snapshot.program.sources;
    job.shown = true;
    job.text = text;
    return {state: {...state, game: commit("metadata"), encounter: ref, encounterDraft: {branches}}, kind: "commit",
      facts: {zone: {...zoneRef.parse(ref), phase: "turn"}}, knownBy: ["kael", ...actorIds],
      display: {label: title}, result: {ok: true}};
  }
  const head = {...record.head, revision: record.head.revision + 1};
  const answer = job.stage?.answer;
  if (action === "chooseEncounter") {
    const picked = choice.parse(payload);
    if (!job.stage || !job.text || job.reads.length !== job.text.lines.length || answer) throw Error("请读完后选择回应");
    const index = "index" in picked ? picked.index : -1;
    const text = "text" in picked ? picked.text : job.text.choices[index];
    if (!text) throw Error("请选择当前回应");
    job.stage.answer = {index, text, head, offset: job.reads.length};
    const reply = state.encounterDraft?.branches[index];
    return {state: {...state, game: commit("observation"), encounterDraft: {branches: [], ...(reply && {reply})}},
      kind: "commit", result: {ok: true}};
  }
  if (action === "deliverReply") {
    if (!floorId || answer?.index !== -1 || state.encounterDraft?.reply || zone.zoneTurn !== 1) throw Error("当前没有待续写的回应");
    const {lines} = identity.extend({lines: replyLines.min(2)}).parse(payload);
    const ref = advanceZone(zone);
    answer.replyFloorId = floorId;
    return {state: {...state, game: commit("metadata"), encounter: ref, encounterDraft: {branches: [], reply: lines}}, kind: "commit",
      facts: {zone: {...zoneRef.parse(ref), phase: "turn"}}, knownBy: ["kael", ...actorIds],
      display: {label: title}, result: {ok: true}};
  }
  if (action === "readEncounter") {
    const {cursor} = read.parse(payload);
    if (!job.text || !job.stage || cursor !== job.reads.length) throw Error("阅读位置已变化");
    if (answer) {
      const line = state.encounterDraft?.reply?.[cursor - answer.offset];
      if (!line) throw Error("阅读位置已变化");
      // Only acknowledged reply lines become D5 evidence. The rest stays in this checkpoint.
      job.text.lines.push(line);
      job.stage.textHash = gameHash(job.text);
    } else if (cursor >= job.text.lines.length) throw Error("阅读位置已变化");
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
    identity.parse(payload);
    if (!answer) throw Error("请先选择回应");
    job.selected = {index: answer.index, text: answer.text, head};
    job.status = "completed";
  }
  const {encounterDraft: _draft, ...rest} = state;
  return {state: {...rest, game: commit("observation"), encounter: null}, kind: "commit",
    facts: {zone: leaveZone(advanceZone(zone)).reference, closes: floorId},
    ...(job.selected && {mainResult: {runId: snapshot.program.runId, nodeId: job.id, response: job.selected.text, knownBy: choiceReaders(job)}}),
    display: {label: job.selected ? "回应同行者" : "继续探索"}, result: {ok: true}};
}
