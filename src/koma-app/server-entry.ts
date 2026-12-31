import { chapterLines, chapterTitles } from "../content/presentation/chapter-one";
import { chapterLengths, nextChapterReading } from "../game-core/session";
import { firstReefVictory, reefCursor, reefScene, terminalParty } from "./reef-return";
import { pack, unpack, type StoredGame } from "./checkpoint";
import { tableSchema, tableView } from "../apps/dice/hosted-game";
import { defineKomaApp, lensEntry, z, zoneRef, zoneState, type Json, type LoreCatalog, type Outcome, type TaskEvent } from "@koma/protocol";
import { activateLore, advanceZone, enterZone, leaveZone } from "@koma/protocol/zone";
import { HOUSEHOLD_RESIDENT_CAST } from "../content/gameplay/airp-director/residents";
import { currentGamePlan } from "../game-application/airp-game/projection";
import { chapterEffect, privateProfile, sofaOptions } from "../game-application/airp-director/chapter";
import { stageProgressProof } from "../game-application/airp-director/stage-progress";
import { canonicalJson, sha256, DataValidationError } from "../game-core/contracts";
import { airpPhaseIndex, directorDay } from "../game-core/session";
import { applicationError, type D5GameRecord, type D5Request } from "../game-application";
import { initialD5Record } from "../game-application/versions/d5-foundation";
import { createD5Reducer } from "../game-application/versions/d5-service";
import { parseD5Request } from "../game-application/versions/d5-parse";
import { createCatalogRegistry } from "../game-runtime/catalogs";
import { catalog } from "./catalog";
import { createVersionedQueries } from "../game-runtime/versioned-views";
import { savePresentation } from "../game-runtime/save-presentation";
import { directorCommissions } from "../game-runtime/airp-commission-view";
import {
  assertCanPlanToday,
  commitDayPlanSchema,
  dayPlanToolSchema,
  effectiveDirectorContext,
  planDayRequest,
  projectDailyContext,
  sharedGmContext,
  staticGmBaseline,
  validateDailyToolInput,
  validateStagePlan,
} from "./daily";
import {
  MAX_SCENE_TURNS,
  abyssaZone,
  assignment,
  deliverSceneTurnPayload,
  delivery,
  describeScenePlayer,
  direction,
  enterSceneRequest,
  leaveSceneRequest,
  offerSession,
  openSceneRequest,
  projectMansionView,
  projectOffer,
  projectPendingSettlementView,
  projectSceneView,
  publicAssignment,
  readSceneRequest,
  respondSceneRequest,
  sceneDecision,
  type AbyssaZone,
  type OfferSession,
} from "./offer";
import {
  buildEpisodeSteps,
  buildProgramOnlySettlement,
  buildRecap,
  buildSettlementContext,
  pendingSceneSettlementSchema,
  sceneDelivery,
  settleSceneToolSchema,
  settlementDecisionSchema,
  stagedSettlementSchema,
  toD5StageEpisodes,
  validateAndStageSettlement,
  type PendingSceneSettlement,
  type ReadSceneTurn,
} from "./settlement";
import { projectAbyssaVfs, sharedActiveTask, validTouchPaths, type ActiveSceneScope } from "./vfs";
import { sceneLore } from "./lore";
import { storyHorizon } from "./story-horizon";
import { resolveGroundTruth } from "./scene-truth";
import { displayReading, reading, sceneWriter, validatePerformance } from "./writer";
import skill from "./SKILL.md?raw";
export { inspector } from "./inspector";
import { homeGmSamples, homeWriterSamples } from "./home-samples";
import { modelSamples as mansionSamples } from "./offer";
import { expeditionSamples, encounterSamples } from "./expedition-samples";
import { acceptDeparture, bindDeparture, confirmDeparture, expeditionTool, freezeDeparture, pendingDeparture, planningContext, preparePlan, withAllowance } from "./expedition";
import { encounterActions, encounterDraft, encounterView, encounterWriter, requireEncounter, transitionEncounter } from "./encounter";

// Chapter commissions can close without a relationship grant (declined, deferred or capped).
const gmSamples = {...mansionSamples.gm, ...homeGmSamples, ...expeditionSamples};
const chapterSamples: typeof homeGmSamples = {};
for (const key of ["settle:2", "settle:3", "settle:4", "settle:result"]) {
  const {tool, input} = (gmSamples as typeof homeGmSamples)[key];
  const episodes = (input.episodes as Record<string, Json>[]).map(ep => ({...ep, deltas: []}));
  chapterSamples[key + ":chapter"] = {tool, input: {...input, affinity: [], episodes}};
}

export const modelSamples = {
  gm: {...gmSamples, ...chapterSamples},
  writer: {...mansionSamples.writer, ...homeWriterSamples, ...encounterSamples},
};

const researchTools = ["inspect_state", "query_memories", "read_episode", "read_record", "read_lore"];
const sceneTools = [...researchTools, "curate_scene_context", "add_zone_note", "activate_lore_entry", "run_writer"];

const registry = createCatalogRegistry([{ version: 4, catalog }]);
const saveSlots = Array.from({ length: 32 }, (_, index) => String(index + 1));
const queries = createVersionedQueries(registry);
const registered = registry.resolve(4, catalog.ref);
if (registered.version !== 4) throw Error("内容版本不匹配");
const reduce = createD5Reducer(registered.catalog, registry.readers);
const opening = z.strictObject({
  startAt: z.enum(["prologue", "first-morning", "tutorial", "hub"]),
  playerName: z.string().optional(),
});

const dayAttemptSchema = z.strictObject({day: z.int().positive(), id: z.string().min(1), skipped: z.boolean()});

export type State = {
  dayAttempt?: z.infer<typeof dayAttemptSchema>;
  encounter?: z.infer<typeof zoneState> | null;
  encounterDraft?: z.infer<typeof encounterDraft>;
  chapterCursor?: number;
  reefReturn?: z.infer<typeof reefCursor>;
  game: StoredGame | null;
  dice: z.infer<typeof tableSchema> | null;
  offer?: z.infer<typeof delivery>;
  offerSession?: OfferSession;
  zone?: AbyssaZone | null;
  settlement?: PendingSceneSettlement | null;
};
const wire = (value: unknown): Json => JSON.parse(JSON.stringify(value));

const FLOOR_ACTIONS = new Set([
  "enterEncounter", "deliverEncounter", "deliverReply", "finishEncounter", "skipEncounter",
  "enterScene", "enterSofa", "localSofaTurn",
  "deliverCommission",
  "deliverSceneTurn",
  "leaveScene",
  "submitSceneSettlement",
  "localSceneSettlement",
]);
const DIRECT_INTERNAL_BLOCKED = new Set([
  "commitExpedition", "deliverEncounter", "deliverReply",
  "commitDayPlan",
  "deliverSceneTurn",
  "focusScene",
  "noteScene",
  "lightLore",
]);

// Stage parses the same immutable checkpoint for validation, queries and saves.
// Reuse only byte-identical data. Forks may have the same D5 revision.
let previous: { bytes: string; pending: boolean; record: D5GameRecord } | undefined;
function read(game: StoredGame, settlement?: PendingSceneSettlement | null) {
  const bytes = JSON.stringify(game);
  const pending = !!settlement;
  if (previous && previous.bytes === bytes && previous.pending === pending) return previous.record;
  if (game.contentRef.digest !== catalog.ref.digest || game.originRef !== null) {
    throw Error("存档与当前作品不兼容");
  }
  const record = registry.read(unpack(game));
  if (record.schemaVersion !== 4) throw Error("未知存档格式");
  // Old checkpoints replay exactly as saved. The next write persists the same
  // deterministic progress facts that a new settlement would have produced.
  // A pending proposal is bound to the exact pre-join D5 head. Catch up after joining.
  previous = { bytes, pending, record: pending ? record : advanceArchived(record) };
  return previous.record;
}

function archivedSettlement(record: D5GameRecord, zoneId: string) {
  for (const fact of record.facts) {
    if (fact.kind !== "airp-director" || record.retractedFactIds.includes(fact.id)) continue;
    const command = fact.payload.command;
    if (command.type === "airp-director-stage-settle" && command.zoneId === zoneId) return command;
  }
}

function summaryFor(record: StoredGame) {
  const clock = record.snapshot.campaign.clock;
  const presentation = savePresentation(record);
  return {
    label: `${presentation.playerName ?? "旅程"} · 第 ${clock.day} 天`,
    meta: wire({ clock, presentation, head: record.head, contentRef: record.contentRef }),
  };
}

// Stage checks the hash of every immutable checkpoint, including all 32 slots
// on each folio operation. Check the storage envelope and directory fields
// here. A view, replay or gameplay command must pass full D5 replay via read().
const envelope = z.object({
  schemaVersion: z.literal(4),
  contentRef: z.strictObject({
    catalogId: z.literal(catalog.ref.catalogId), digest: z.literal(catalog.ref.digest),
    contentVersion: z.literal(catalog.ref.contentVersion), rulesVersion: z.literal(4),
  }),
  profileId: z.literal(catalog.data.journey!.defaultProfileId),
  head: z.strictObject({saveId: z.string().min(1), epoch: z.string().min(1), revision: z.int().nonnegative()}),
  originRef: z.null(), requests: z.array(z.string().min(1)), facts: z.array(z.unknown()).min(1),
  retractedFactIds: z.array(z.string()), undoAnchors: z.tuple([]),
  snapshot: z.object({
    run: z.object({kind: z.enum(["expedition", "memory"]), id: z.string().min(1)}).nullable(),
    campaign: z.object({
      playerName: z.string().optional(),
      clock: z.strictObject({day: z.int().positive(), phase: z.enum(["dawn", "day", "dusk", "night"])}),
      prologue: z.object({status: z.string()}), opening: z.object({status: z.string()}),
      tutorial: z.object({status: z.string()}), memory: z.object({node: z.string()}).nullable(),
      activeRunRef: z.object({kind: z.enum(["expedition", "memory"])}).nullable(),
    }),
  }),
}).refine(game => game.requests.length === game.head.revision + 1 && game.facts.length >= game.requests.length);

const stateSchema = z.strictObject({
  dayAttempt: dayAttemptSchema.optional(),
  encounter: zoneState.nullable().optional(),
  encounterDraft: encounterDraft.optional(),
  chapterCursor: z.int().nonnegative().optional(),
  reefReturn: reefCursor.optional(),
  dice: tableSchema.nullable().default(null),
  offer: delivery.optional(),
  offerSession: offerSession.optional(),
  zone: abyssaZone.nullable().optional(),
  settlement: pendingSceneSettlementSchema.nullable().optional(),
  game: z.custom<StoredGame>(value => envelope.safeParse(value).success,
    { message: "存档格式或内容版本与本作品不匹配" }).nullable(),
});

function destination(record: D5GameRecord): "menu" | "battle" | "prologue" | "mansion" | "shop" {
  const { campaign, run } = record.snapshot;
  if (campaign.prologue?.status === "playing") return "prologue";
  if (campaign.opening?.status === "playing") return "mansion";
  if (catalog.ref.contentVersion === 31 && campaign.manor.story?.status === "pending") return "battle";
  if (run || campaign.tutorial?.status === "pending") return "battle";
  if (campaign.shopVisit?.status === "active") return "shop";
  if (campaign.activeStoryId || campaign.manor.story?.status === "pending") return "mansion";
  return "menu";
}

function reduceDirector(current: D5GameRecord, command: unknown, id: string) {
  const request: D5Request = parseD5Request({
    protocolVersion: 4, saveId: current.head.saveId, expectedHead: current.head,
    clientRequestId: id, command,
  }, false, false, false, false, true);
  return reduce(current, request, sha256(canonicalJson(request)));
}

function advanceArchived(record: D5GameRecord) {
  const state = record.airpDirector;
  if (!state?.stageSettlement) return record;
  for (const event of state.events) {
    const proof = stageProgressProof(state, event, record.facts, record.retractedFactIds);
    if (!proof) continue;
    const receipt = {eventId: event.id, decisionId: proof.decisionId};
    const effect = record.snapshot.campaign.chapterStory && chapterEffect(event);
    record = reduceDirector(record, effect
      ? {type: "chapter-effect", effect, ...receipt}
      : {type: event.origin === "bond" ? "complete-bond" : "airp-director-stage-progress", ...receipt},
    "progress:" + sha256(proof.decisionId)).candidate;
  }
  return record;
}

function activeSceneScope(state: State, event?: TaskEvent): ActiveSceneScope | null {
  if (!state.game) return null;
  if (state.zone && !state.zone.paused) {
    return {
      eventId: state.zone.eventId,
      locationId: state.zone.locationId,
      actorIds: state.zone.actorIds,
    };
  }
  if (event?.action === "enterScene" || event?.action === "enterSofa") {
    try {
      const scene = projectOffer(read(state.game), event.payload, { allowRead: true });
      return { eventId: scene.eventId, locationId: scene.locationId, actorIds: scene.actorIds };
    } catch {
      return null;
    }
  }
  return null;
}

function requireActiveZone(state: State, eventId?: string): { record: D5GameRecord; zone: AbyssaZone } {
  if (!state.game) throw Error("尚未开始旅程");
  const record = read(state.game);
  if (destination(record) !== "menu") throw Error("请先完成当前旅程");
  if (state.settlement) throw Error("请先完成当前散场整理");
  const zone = state.zone;
  if (!zone) throw Error("当前没有激活的场景子区");
  if (eventId && zone.eventId !== eventId) throw Error("场景事件标识不匹配");
  return { record, zone };
}

function requireOpenTurn(state: State, payload: Json) {
  const input = openSceneRequest.parse(payload);
  const { record, zone } = requireActiveZone(state, input.eventId);
  if (zone.paused) throw Error("请先回到场景再开始首轮演出");
  if (zone.ref.zoneTurn !== 0 || zone.turns.length > 0) throw Error("本场首轮已经开启");
  const scene = projectOffer(record, { eventId: zone.eventId, locationId: zone.locationId }, { allowRead: true });
  return { record, zone, scene };
}

function requireRespondTurn(state: State, payload: Json) {
  const input = respondSceneRequest.parse(payload);
  const { record, zone } = requireActiveZone(state, input.eventId);
  if (zone.paused) throw Error("请先回到场景再继续交谈");
  if (zone.ref.zoneTurn < 1 || !zone.turns.length) throw Error("请先完成首轮演出");
  if (zone.turns.length >= MAX_SCENE_TURNS) throw Error("本场交谈已达轮数上限，请做出决定离场");
  const last = zone.turns.at(-1)!;
  if (input.turn !== last.turn) throw Error("续谈选项已过期，请基于当前轮次回应");
  if (last.readCount < last.value.lines.length) throw Error("请先读完本轮对白再继续交谈");
  const scene = projectOffer(record, { eventId: zone.eventId, locationId: zone.locationId }, { allowRead: true });
  const playerInput = input.kind === "free_text" ? input.text : last.value.choices[input.index];
  if (!playerInput) throw Error("未知的回应选项");
  const playerOrigin = input.kind === "free_text" ? "free_text" as const : "option" as const;
  return { record, zone, scene, input, playerInput, playerOrigin, nextTurn: zone.ref.zoneTurn + 1 };
}

function sceneRelatedContext(record: D5GameRecord, actorIds: readonly string[], currentEventId: string) {
  const ctx = effectiveDirectorContext(record);
  const director = record.airpDirector;
  const knownByPresent = (knownBy: readonly string[]) =>
    actorIds.length > 0 && actorIds.every(id => knownBy.includes(id));
  const mergedMemories = new Map<string, { id: string; phase: number; knownBy: readonly string[]; text: string }>();
  for (const m of ctx?.memories ?? []) mergedMemories.set(m.id, m);
  for (const m of director?.memories ?? []) {
    if (!mergedMemories.has(m.id)) mergedMemories.set(m.id, m);
  }
  const knownMemories = [...mergedMemories.values()]
    .filter(m => knownByPresent(m.knownBy) && !/^(?:(?:memory|player):.*:t\d+$|settled:)/u.test(m.id))
    .slice(-8)
    .map(m => ({ id: m.id, phase: m.phase, text: m.text }));
  const openThreads = (director?.stageSettlement?.openThreads ?? [])
    .filter(t => knownByPresent(t.knownBy))
    .slice(-6)
    .map(t => ({ id: t.id, text: t.text }));
  const activeCommissions = (director?.events ?? [])
    .filter(e => e.id !== currentEventId && sharedActiveTask(record, e, actorIds))
    .map(e => ({ path: `/events/${e.id}`, title: e.card.title, status: e.status, form: e.card.form, synopsis: e.card.synopsis }));
  const parentId = director?.events.find(e => e.id === currentEventId)?.parentId;
  return { knownMemories, openThreads, activeCommissions, ...(parentId && {parentId}) };
}

function chapterScene(record: D5GameRecord, cursor = 0) {
  const next = nextChapterReading(record.snapshot.campaign);
  if (!next) return;
  const party = terminalParty(record, next.terminalId).filter(m => m.hp > 0).map(m => m.id);
  const lines = chapterLines(next.beat, party);
  if (lines.length !== chapterLengths[next.beat] || cursor >= lines.length) throw Error("章节位置已变化");
  const homeAt = !party.includes("norma") ? 3 : party.includes("eustice") ? lines.length : 4;
  return {...next, cursor, title: chapterTitles[next.beat], lines, onSite: next.beat === "rescue" && cursor < homeAt};
}

function view({ game, dice, zone, settlement, encounter, encounterDraft, reefReturn, chapterCursor, dayAttempt }: State) {
  if (!game) return { record: null, dice: null, route: "title" as const };
  const record = read(game, settlement);
  if (zone) {
    for (const turn of zone.turns) validatePerformance(turn.value, zone.actorIds);
  }
  const { head, contentRef, schemaVersion, profileId, snapshot } = record;
  const journal = queries.memoryJournal(record);
  const chapter = chapterScene(record, chapterCursor);
  const chapterScenes = new Set([snapshot.campaign.manor.story?.terminalId,
    ...(snapshot.campaign.chapterStory?.readings ?? []).map(row => "chapter1:" + row.beat),
    record.airpDirector?.reefReading && `reef-return:${record.airpDirector.reefReading.terminalId}`]);
  const chapterArchive = journal.status === "ready" ? journal.entries.filter(entry => {
    const source = entry.blocks[0]?.source;
    return source?.kind === "authored" && chapterScenes.has(source.sceneId);
  }).map(({id, title, location}) => ({id, title, location})) : [];
  const memoryJournal = journal.status !== "ready" ? journal : {
    ...journal, entries: journal.entries.map(({blocks, narrative, replay, ...summary}) => ({...summary, blocks: []})),
  };
  const mansion = projectMansionView(record, zone, settlement);
  const commissions = directorCommissions(record);
  const job = pendingDeparture(record);
  const departure = job && {
    planId: job.id, routeId: job.frames[0].departure.routeId, partyIds: job.frames[0].departure.partyIds,
    supplies: job.frames[0].departure.supplyQuantities ?? Object.fromEntries(
      job.frames[0].departure.itemIds.map(id => {
        const def = catalog.data.journey!.items[id];
        const free = catalog.data.economy!.freeItemIds.includes(id);
        const stored = snapshot.campaign.supplies.find(s => s.definitionId === id)?.charges ?? 0;
        return [id, free ? def.capacity : Math.min(def.capacity, stored)];
      }),
    ),
    objectives: job.frames[0].context.rules.commissions.map(c => c.title),
  };
  const activeEncounter = encounterView(record, encounter, encounterDraft);
  const canPlanDay = mansion.canPlanDay && !chapter && !reefReturn && !departure && !encounter && destination(record) === "menu";
  const journey = queries.journey(record);
  if (journey?.battle && snapshot.run?.kind === "expedition" && currentGamePlan(record)?.stageRequestId) {
    journey.battle.canUndo = false;
  }
  const scene = zone ? projectSceneView(record, zone) : undefined;
  const pendingSettlement = settlement ? projectPendingSettlementView(settlement) : undefined;
  const progression = queries.progression(record);
  if (progression && (zone || settlement || chapter || reefReturn)) progression.canBegin = false;
  const latestTurn = zone?.turns.at(-1);
  // Keep `offer` mirror on active first/current turn for reading tools & inspector compatibility.
  const offer = zone && latestTurn
    ? { eventId: zone.eventId, locationId: zone.locationId, value: latestTurn.value }
    : undefined;
  // UI consumers receive read models and the current gameplay snapshot only.
  return {
    departure, encounter: activeEncounter, chapter, reefReturn: reefReturn && reefScene(record, reefReturn),
    route: departure ? "map" as const : chapter || reefReturn || settlement || (zone && !zone.paused) ? "mansion" as const : destination(record), dice: dice ? tableView(dice) : null,
    ...(offer && { offer }),
    ...(scene && { scene }),
    ...(pendingSettlement && { pendingSettlement }),
    mansion: {
      ...mansion,
      chapterArchive,
      canPlanDay,
      autoPlanDay: canPlanDay && dayAttempt?.day !== mansion.day,
    },
    commissions,
    record: { head, contentRef, schemaVersion, profileId, snapshot,
      facts: record.facts.filter(fact => fact.kind === "progression" && ["story-started", "story-advanced"].includes(fact.payload.type)) },
    queries: {
      mansionTime: queries.mansionTime(record), archive: queries.archive(record),
      tutorial: queries.tutorial(record), startReward: queries.startReward(record),
      shop: queries.shop(record), memory: queries.memory(record),
      progression, journey,
      codex: queries.codex(record), memoryJournal,
      continuation: activeEncounter ? null : queries.continuation(record),
    },
  };
}
export type AbyssaView = ReturnType<typeof view>;

function handleEnterScene(state: State, payload: Json, floorId: string | undefined): Outcome<State> {
  if (!state.game) throw Error("尚未开始旅程");
  if (state.zone) throw Error("当前已有进行中的场景，请先结束当前场景");
  if (state.settlement) throw Error("当前场景正在等待散场整理");
  if (!floorId) throw Error("入场缺少预分配楼层标识");
  const record = read(state.game);
  if (destination(record) !== "menu") throw Error("请先完成当前旅程");
  const input = enterSceneRequest.parse(payload);
  const scene = projectOffer(record, input, { allowRead: true });
  const director = record.airpDirector!;
  const event = director.events.find(e => e.id === scene.eventId)!;
  const threadId = event.parentId ?? event.id;
  const previous = director.stageSettlement?.sceneEpisodes.slice().reverse().find(ep => ep.eventId === event.id || ep.eventId === threadId);
  const ref = enterZone(floorId, scene.title, {
    settlementMode: "immediate",
    link: { threadId, stage: scene.role, threadTitle: event.card.title,
      ...(previous && {relation: "continues", continuesZoneId: previous.zoneId}) },
    ...(previous && {inherit: {mode: "summary_plus_tail", fromZoneId: previous.zoneId}}),
  });
  const zone: AbyssaZone = {
    ref,
    kind: abyssaZone.shape.kind.parse(scene.role),
    eventId: scene.eventId,
    sceneId: scene.sceneId,
    cardId: scene.cardId,
    locationId: scene.locationId,
    actorIds: scene.actorIds,
    playerName: scene.playerName,
    paused: false,
    turns: [],
  };
  return {
    state: { ...state, zone },
    kind: "commit",
    facts: { zone: { ...zoneRef.parse(ref), phase: "enter" } },
    display: { label: `进入场景 · ${scene.title}` },
    result: wire({ ok: true, zoneId: ref.zoneId, eventId: scene.eventId }),
  };
}

function localSofaTurn(state: State, payload: Json, floorId: string | undefined) {
  const reply = state.zone?.turns.length ? requireRespondTurn(state, payload) : undefined;
  const {record, scene} = reply ?? requireOpenTurn(state, payload);
  const event = record.airpDirector?.events.find(e => e.id === scene.eventId);
  if (event?.origin !== "cognition" || (reply && reply.nextTurn !== 2)) throw Error("本场没有待回答的独处问题");
  const lines = reply
    ? [{speaker: "abyssa", emotion: "neutral", text: "「……嗯。勇者说的，我记下了。」"}]
    : [{speaker: "narrator", emotion: "neutral", text: event.card.synopsis},
       {speaker: "abyssa", emotion: "neutral", text: "「" + event.card.motivation + "」"}];
  return handleDeliverSceneTurn(state, {
    eventId: event.id, locationId: scene.locationId, turn: reply?.nextTurn ?? 1,
    mode: !reply ? "offer" : reply.playerOrigin === "option" ? "continue" : "free_text",
    ...(reply && {playerOrigin: reply.playerOrigin, playerInput: reply.playerInput}),
    lane: "direct_writer", value: {lines, choices: sofaOptions[event.card.id]}, suggestedClose: !!reply,
  }, floorId, true);
}

function handleDeliverSceneTurn(state: State, payload: Json, floorId: string | undefined, authored = false): Outcome<State> {
  const delivered = deliverSceneTurnPayload.parse(payload);
  const { record, zone } = requireActiveZone(state, delivered.eventId);
  if (zone.paused) throw Error("场景已暂离，无法交付演出");
  if (!floorId) throw Error("演出交付缺少楼层标识");
  if (delivered.locationId !== zone.locationId) throw Error("演出地点与当前子区不符");
  if (delivered.turn !== zone.ref.zoneTurn + 1 || delivered.turn > MAX_SCENE_TURNS) {
    throw Error("演出轮次与当前子区不符");
  }
  if (delivered.turn === 1 && delivered.mode !== "offer") throw Error("首轮模式错误");
  if (delivered.turn > 1) {
    const prev = zone.turns.at(-1);
    if (!prev || prev.readCount < prev.value.lines.length) throw Error("上一轮尚未读完，禁止自动续轮");
  }
  projectOffer(record, { eventId: zone.eventId, locationId: zone.locationId }, { allowRead: true });
  validatePerformance(delivered.value, zone.actorIds);
  const nextRef = advanceZone(zone.ref);
  const nextGroundTruth = zone.groundTruth ?? delivered.groundTruth;
  const nextTruthUpdates = delivered.truthUpdate
    ? [...(zone.truthUpdates ?? []), { turn: nextRef.zoneTurn, text: delivered.truthUpdate }]
    : zone.truthUpdates;
  const nextZone: AbyssaZone = {
    ...zone,
    ref: nextRef,
    ...(nextGroundTruth ? { groundTruth: nextGroundTruth } : {}),
    ...(nextTruthUpdates?.length ? { truthUpdates: nextTruthUpdates } : {}),
    turns: [
      ...zone.turns,
      {
        turn: nextRef.zoneTurn,
        floorId,
        mode: delivered.mode,
        lane: delivered.lane,
        ...(authored && {authored: true as const}),
        ...(delivered.playerInput !== undefined ? { playerInput: delivered.playerInput } : {}),
        ...(delivered.playerOrigin !== undefined ? { playerOrigin: delivered.playerOrigin } : {}),
        value: delivered.value,
        readCount: 0,
        suggestedClose: delivered.suggestedClose,
      },
    ],
  };
  return {
    state: { ...state, zone: nextZone },
    kind: "commit",
    facts: { zone: { ...zoneRef.parse(nextRef), phase: "turn" } },
    display: { label: `${zone.ref.title} · 第 ${nextRef.zoneTurn} 轮` },
    result: wire({ ok: true, turn: nextRef.zoneTurn, suggestedClose: delivered.suggestedClose }),
  };
}

function readStep(record: D5GameRecord, zone: AbyssaZone) {
  if (zone.kind === "offer") return {};
  const event = record.airpDirector?.events.find(e => e.id === zone.eventId);
  if (!event) throw Error("场景对应的事件不存在");
  return { step: { role: zone.kind, actionIndex: event.actionIndex, occurrence: event.occurrence } };
}

function handleReadScene(state: State, payload: Json, id: string): Outcome<State> {
  const input = readSceneRequest.parse(payload);
  const { record, zone } = requireActiveZone(state, input.eventId);

  if (input.type === "pause") {
    if (zone.paused) return { state, kind: "read", result: wire({ ok: true, paused: true }) };
    return {
      state: { ...state, zone: { ...zone, paused: true } },
      kind: "commit",
      display: { label: "暂离场景" },
      result: wire({ ok: true, paused: true }),
    };
  }
  if (input.type === "resume") {
    projectOffer(record, { eventId: zone.eventId, locationId: zone.locationId }, { allowRead: true });
    return {
      state: { ...state, zone: { ...zone, paused: false } },
      kind: "commit",
      display: { label: "回到场景" },
      result: wire({ ok: true, paused: false }),
    };
  }

  if (zone.paused) throw Error("请先回到当前场景再继续阅读");
  projectOffer(record, { eventId: zone.eventId, locationId: zone.locationId }, { allowRead: true });
  const current = zone.turns.at(-1);
  if (!current || input.turn !== current.turn) throw Error("阅读轮次与当前轮不符");
  if (input.cursor !== current.readCount || input.cursor >= current.value.lines.length) {
    throw Error("阅读游标无效或已读完");
  }
  const nextCount = current.readCount + 1;
  if (nextCount < current.value.lines.length) {
    const turns = [...zone.turns.slice(0, -1), { ...current, readCount: nextCount }];
    return {
      state: { ...state, zone: { ...zone, turns } },
      kind: "commit",
      display: { label: "阅读对白" },
      result: wire({ ok: true, turn: current.turn, cursor: nextCount, readComplete: false }),
    };
  }

  // Last line of this turn reached -> commit D5 stage-read proof for this turn.
  const { candidate, receipt } = reduceDirector(record, {
    type: "airp-director-stage-read",
    ...readStep(record, zone),
    eventId: zone.eventId,
    sceneId: zone.sceneId,
    floorId: current.floorId,
    locationId: zone.locationId,
    actorIds: zone.actorIds,
    lines: current.value.lines,
    turn: current.turn,
    ...(current.playerInput ? { playerInput: current.playerInput } : {}),
    ...(current.playerOrigin ? { playerOrigin: current.playerOrigin } : {}),
  }, id);
  const completedTurn = {
    ...current,
    readCount: nextCount,
    readFactId: receipt.factIds[0],
    readRevision: candidate.head.revision,
  };
  const turns = [...zone.turns.slice(0, -1), completedTurn];
  return {
    state: { ...state, game: pack(candidate), zone: { ...zone, turns } },
    kind: "commit",
    display: { label: `读完第 ${current.turn} 轮` },
    result: wire({ ok: true, turn: current.turn, cursor: nextCount, readComplete: true, receipt }),
  };
}

function handleLeaveScene(state: State, payload: Json, floorId: string | undefined, id: string): Outcome<State> {
  const input = leaveSceneRequest.parse(payload);
  const { record: initialRecord, zone } = requireActiveZone(state, input.eventId);
  if (zone.paused) throw Error("请先回到场景再做出离场决定");
  if (zone.ref.zoneTurn < 1 || !zone.turns.length) {
    throw Error("首轮尚未开始，请使用撤回入场退出");
  }
  if (!floorId) throw Error("离场缺少楼层标识");

  const scene = projectOffer(initialRecord, { eventId: zone.eventId, locationId: zone.locationId }, { allowRead: true });
  const lastTurn = zone.turns.at(-1)!;
  if (input.decision === "finish" && (scene.form === "bond" || scene.form === "cognition") && zone.turns.length < 2) throw Error("请先回应对方。");
  if (input.decision === "finish" && lastTurn.readCount !== lastTurn.value.lines.length) throw Error("请读完当前轮再确认");
  const firstTurnDone = zone.turns[0].readCount >= zone.turns[0].value.lines.length;
  if (input.decision !== "defer" && !firstTurnDone) {
    throw Error("请先读完首轮对白再决定接受或婉拒");
  }

  // Commit partial read ONLY for already-read lines of the last turn (unread lines NEVER enter D5 or settlement!).
  let workingRecord = initialRecord;
  const readTurns: ReadSceneTurn[] = [];
  for (const turn of zone.turns) {
    if (turn.readCount <= 0) continue;
    const readLines = turn.value.lines.slice(0, turn.readCount);
    let readFactId = turn.readFactId;
    let readRevision = turn.readRevision;
    if (!readFactId) {
      const partial = reduceDirector(workingRecord, {
        type: "airp-director-stage-read",
        ...readStep(workingRecord, zone),
        eventId: zone.eventId,
        sceneId: zone.sceneId,
        floorId: turn.floorId,
        locationId: zone.locationId,
        actorIds: zone.actorIds,
        lines: readLines,
        turn: turn.turn,
        ...(turn.playerInput ? { playerInput: turn.playerInput } : {}),
        ...(turn.playerOrigin ? { playerOrigin: turn.playerOrigin } : {}),
      }, `${id}:partial:${turn.turn}`);
      workingRecord = partial.candidate;
      readFactId = partial.receipt.factIds[0];
      readRevision = partial.candidate.head.revision;
    }
    readTurns.push({
      turn: turn.turn,
      floorId: turn.floorId,
      mode: turn.mode,
      ...(turn.playerInput ? { playerInput: turn.playerInput } : {}),
      ...(turn.playerOrigin ? { playerOrigin: turn.playerOrigin } : {}),
      lines: readLines,
      ...(readFactId ? { readFactId } : {}),
      readRevision: readRevision ?? workingRecord.head.revision,
    });
  }

  const event = workingRecord.airpDirector!.events.find(e => e.id === zone.eventId)!;
  const { command, label: decisionLabel } = sceneDecision(event, input);
  const { candidate, receipt } = reduceDirector(workingRecord, command, id);

  const advanced = advanceZone(zone.ref);
  const exit = leaveZone(advanced);
  const decisionId = `scene:${zone.ref.zoneId}:${id}`;
  const groundTruth = resolveGroundTruth(zone.groundTruth, zone.truth);
  const pending: PendingSceneSettlement = {
    decisionId,
    zoneId: zone.ref.zoneId,
    eventId: zone.eventId,
    sceneId: zone.sceneId,
    cardId: zone.cardId,
    title: scene.title,
    locationId: zone.locationId,
    actorIds: zone.actorIds,
    decision: input.decision,
    ...(input.decision === "accept" ? { choiceId: input.choiceId } : {}),
    decisionLabel,
    totalZoneTurns: exit.reference.zoneTurn,
    readTurns,
    decisionFactId: receipt.factIds[0],
    decisionRevision: candidate.head.revision,
    authorized: input.authorizeSettlement === true,
    gmSubmitted: false,
    playerConfirmed: false,
    ...(groundTruth ? { groundTruth } : {}),
    ...(zone.truthUpdates?.length ? { truthUpdates: zone.truthUpdates } : {}),
  };

  return {
    state: { ...state, game: pack(candidate), zone: exit.state, settlement: pending },
    kind: "commit",
    facts: { zone: exit.reference, closes: decisionId },
    display: { label: `${decisionLabel} · ${scene.title}` },
    result: wire({ ok: true, receipt, decision: input.decision, decisionId }),
  };
}

function applyJoinedSettlement(
  state: State,
  record: D5GameRecord,
  pending: PendingSceneSettlement,
  staged: NonNullable<PendingSceneSettlement["staged"]>,
  gmFloorId: string,
  side: "submit" | "confirm" | "local",
  id: string,
): Outcome<State> {
  const { candidate, receipt } = reduceDirector(record, {
    type: "airp-director-stage-settle",
    decisionId: pending.decisionId,
    zoneId: pending.zoneId,
    eventId: pending.eventId,
    sceneId: pending.sceneId,
    floorId: gmFloorId,
    mode: staged.mode,
    actorIds: pending.actorIds,
    actorCardDigests: staged.actorCardDigests,
    evidence: staged.evidence,
    proposal: staged.proposal,
    episodes: toD5StageEpisodes(staged),
    title: staged.title,
    overview: staged.overview,
  }, id);
  const finalState: State = { ...state, game: pack(advanceArchived(candidate)), zone: null, settlement: null };
  const episodes = buildEpisodeSteps(state, finalState, staged, pending.actorIds);
  const recap = buildRecap(staged);
  const labelPrefix = side === "local" ? "仅记程序事实" : side === "confirm" ? "确认归档" : "场后归档";
  return {
    state: finalState,
    kind: "commit",
    sceneJoined: true,
    source: "scene",
    episodes,
    facts: {
      settlement: { decisionId: pending.decisionId, side, pending: false },
      recap,
      ...(side !== "confirm" && { delivery: sceneDelivery(pending.zoneId, staged) }),
    },
    display: { label: `${labelPrefix} · ${staged.title}` },
    result: wire({ ok: true, decisionId: pending.decisionId, joined: true, mode: staged.mode, episodeCount: episodes.length, receipt }),
  };
}

function handleConfirmSettlement(state: State, payload: Json, id: string): Outcome<State> {
  if (!state.game || !state.settlement) throw Error("当前没有待确认的场景结算");
  const { decisionId } = settlementDecisionSchema.parse(payload);
  const pending = state.settlement;
  if (pending.decisionId !== decisionId) throw Error("结算标识不匹配");
  if (pending.playerConfirmed) throw Error("玩家已经确认过该场景结算");
  const record = read(state.game, pending);

  // Player arrived first: mark authorized + confirmed, let host schedule GM submit.
  if (!pending.gmSubmitted || !pending.staged || !pending.gmFloorId) {
    const nextPending: PendingSceneSettlement = { ...pending, authorized: true, playerConfirmed: true };
    return {
      state: { ...state, settlement: nextPending },
      kind: "commit",
      sceneJoined: false,
      source: "action",
      facts: { settlement: { decisionId, side: "confirm", pending: true } },
      display: { label: `授权整理 · ${pending.title}` },
      result: wire({ ok: true, decisionId, joined: false, pending: true }),
    };
  }

  // GM arrived first: player confirmation joins and applies once.
  return applyJoinedSettlement(state, record, pending, pending.staged, pending.gmFloorId, "confirm", id);
}

function handleSubmitSettlement(state: State, payload: Json, floorId: string | undefined, prepared: Json | undefined, id: string): Outcome<State> {
  if (!state.game || !state.settlement) throw Error("当前没有待提交的场景结算");
  const { decisionId } = settlementDecisionSchema.parse(payload);
  const pending = state.settlement;
  if (pending.decisionId !== decisionId) throw Error("结算标识不匹配");
  if (!pending.authorized) throw Error("玩家尚未授权整理该场景");
  if (pending.gmSubmitted) throw Error("导演已经提交过该场景结算");
  if (!floorId) throw Error("场景结算提交缺少楼层标识");
  const staged = stagedSettlementSchema.parse(prepared);
  const record = read(state.game, pending);

  // GM arrived first: stage validated proposal & wait for player confirmation.
  if (!pending.playerConfirmed) {
    const nextPending: PendingSceneSettlement = {
      ...pending,
      gmSubmitted: true,
      gmFloorId: floorId,
      staged,
    };
    return {
      state: { ...state, settlement: nextPending },
      kind: "commit",
      sceneJoined: false,
      source: "action",
      episodes: [],
      facts: {
        settlement: { decisionId, side: "submit", pending: true },
        recap: buildRecap(staged),
        delivery: sceneDelivery(pending.zoneId, staged),
      },
      display: { label: `整理草稿 · ${staged.title}` },
      result: wire({ ok: true, decisionId, joined: false, pending: true }),
    };
  }

  // Player arrived first: GM submission joins and applies once.
  return applyJoinedSettlement(state, record, pending, staged, floorId, "submit", id);
}

function handleLocalSettlement(state: State, payload: Json, floorId: string | undefined, id: string): Outcome<State> {
  if (!state.game || !state.settlement) throw Error("当前没有待处理的场景结算");
  const { decisionId } = settlementDecisionSchema.parse(payload);
  const pending = state.settlement;
  if (pending.decisionId !== decisionId) throw Error("结算标识不匹配");
  if (!floorId) throw Error("程序事实结算缺少楼层标识");
  const record = read(state.game, pending);
  const validPaths = validTouchPaths(projectAbyssaVfs(record, null));
  const staged = buildProgramOnlySettlement(record, pending, validPaths);
  return applyJoinedSettlement(state, record, pending, staged, floorId, "local", id);
}

function planningRecord(state: State) {
  if (!state.game || state.zone || state.reefReturn || state.encounter || state.settlement) throw Error("请先结束当前场景。");
  const record = read(state.game);
  if (destination(record) !== "menu" || pendingDeparture(record)) throw Error("请先完成当前旅程或整备。");
  return record;
}

function transition(state: State, action: string, payload: Json, floorId: string | undefined, prepared: Json | undefined, id: string): Outcome<State> {
  if (state.game?.snapshot.campaign.chapterStory && action !== "start") {
    const active = nextChapterReading(state.game.snapshot.campaign);
    if (active && action !== "readChapter") throw Error("请先完成或跳过当前章节对话");
    if (action === "readChapter") {
      const input = reefCursor.extend({beat: z.string(), skip: z.boolean().optional(),
        stance: z.enum(["guard", "report", "track"]).optional()}).parse(payload);
      if (!active || active.beat !== input.beat || active.terminalId !== input.terminalId ||
          input.cursor !== (state.chapterCursor ?? 0)) throw Error("当前章节已变化");
      const record = read(state.game);
      const {lines} = chapterScene(record, input.cursor)!;
      if (!input.skip && input.cursor + 1 < lines.length) {
        if (input.stance) throw Error("尚未到表态时刻");
        return {state: {...state, chapterCursor: input.cursor + 1}, kind: "commit", result: {ok: true}};
      }
      const {candidate} = reduceDirector(record, {type: "chapter-read", ...active, skipped: !!input.skip,
        readCount: input.skip ? input.cursor : lines.length, stance: input.stance ?? null}, id);
      const {chapterCursor, ...rest} = state;
      return {state: {...rest, game: pack(candidate)}, kind: "commit", result: {ok: true}};
    }
  }
  if (action === "readReefReturn") {
    const {terminalId, cursor, skip} = reefCursor.extend({skip: z.boolean().optional()}).parse(payload);
    if (!state.game || !state.reefReturn || state.reefReturn.terminalId !== terminalId || state.reefReturn.cursor !== cursor)
      throw Error("首胜阅读位置已变化");
    const {reefReturn, ...rest} = state;
    const record = read(state.game);
    const {lines} = reefScene(record, reefReturn);
    if (!skip && cursor + 1 < lines.length) {
      return {state: {...rest, reefReturn: {terminalId, cursor: cursor + 1}}, kind: "commit", result: {ok: true}};
    }
    const {candidate} = reduceDirector(record, {
      ...(record.snapshot.campaign.chapterStory && !record.airpDirector?.residentCast && {residentCast: HOUSEHOLD_RESIDENT_CAST}),
      type: "airp-director-stage-reef", terminalId, edition: 1, readCount: skip ? cursor : cursor + 1, skipped: !!skip,
    }, id);
    return {state: {...rest, game: pack(candidate)}, kind: "commit", result: {ok: true}};
  }
  if (state.reefReturn && action !== "start") throw Error("请先读完或跳过栈道见闻");
  if (state.game && encounterActions.has(action)) {
    return transitionEncounter(state, read(state.game, state.settlement), action, payload, floorId);
  }
  if (state.encounter && action !== "start") throw Error("请先完成当前远征节点");
  const currentPlan = state.game && pendingDeparture(read(state.game, state.settlement));
  if (currentPlan && action !== "start" && action !== "departExpedition" && action !== "cancelExpedition") throw Error("请先确认出征或返回整备。");
  if (action === "commitExpedition") {
    const record = planningRecord(state);
    const next = acceptDeparture(record, payload, prepared, id);
    const plan = pendingDeparture(next)!;
    const title = "出征安排";
    const summary = plan.frames[0].context.rules.commissions.length ? "本趟将沿途处理已登记的巡守委托。" : "本趟以自由探索为主。";
    return {state: {...state, game: pack(next)}, kind: "commit", result: {ok: true},
      facts: {delivery: {scope: {kind: "current"}, presentation: {title, summary, items: []}}}, display: {label: title}};
  }
  if (action === "departExpedition" || action === "cancelExpedition") {
    if (!state.game || !currentPlan || state.zone || state.settlement) throw Error("没有可用的出征安排");
    const cancel = action === "cancelExpedition";
    const record = confirmDeparture(read(state.game), payload, cancel);
    if (cancel) return {state: {...state, game: pack(record)}, kind: "commit", result: {ok: true}, display: {label: "取消出征"}};
    const {candidate} = reduceDirector(record, {type: "start-expedition", ...currentPlan.frames[0].departure}, id);
    return {state: {...state, game: pack(bindDeparture(candidate))}, kind: "commit",
      result: {ok: true, runId: currentPlan.frames[0].departure.runId}, display: {label: "整备完毕，出发"}};
  }
  // Checkpoint the automatic attempt before asking the GM. Reloads after an
  // interruption offer explicit retry. A skip moves the head past any late reply.
  if (action === "beginDayPlan" || action === "skipDayPlan") {
    const record = planningRecord(state);
    assertCanPlanToday(record, false);
    const day = record.snapshot.campaign.clock.day;
    let dayAttempt;
    if (action === "beginDayPlan") {
      const request = z.strictObject({day: z.int().positive(), retry: z.boolean().optional()}).parse(payload);
      if (request.day !== day || (state.dayAttempt?.day === day) !== !!request.retry) throw Error("今日编排状态已变化");
      dayAttempt = {day, id, skipped: false};
    } else {
      const {attemptId} = planDayRequest.parse(payload);
      if (!attemptId || state.dayAttempt?.day !== day || state.dayAttempt.id !== attemptId || state.dayAttempt.skipped)
        throw Error("本次编排已结束");
      dayAttempt = {...state.dayAttempt, skipped: true};
    }
    return {state: {...state, dayAttempt}, kind: "commit", result: {ok: true, attemptId: dayAttempt.id}};
  }
  if (action === "commitDayPlan") {
    const record = planningRecord(state);
    const parsed = commitDayPlanSchema.parse(payload);
    validateStagePlan(record, parsed.proposal, parsed.review);
    const { candidate, receipt } = reduceDirector(record, {
      type: "airp-director-stage-day",
      scheduleVersion: 2,
      planId: parsed.planId,
      proposal: parsed.proposal,
      ...(parsed.review ? { review: parsed.review } : {}),
      ...(record.airpDirector?.residentCast ? {} : { residentCast: HOUSEHOLD_RESIDENT_CAST }),
    }, id);
    const day = directorDay(airpPhaseIndex(candidate.snapshot.campaign.clock.day, candidate.snapshot.campaign.clock.phase));
    const director = candidate.airpDirector;
    const committed = director?.days.find(item => item.jobId === parsed.planId);
    if (!director || !committed) throw Error("未找到本次日程的提交记录");
    const phases = ["清晨", "白昼", "黄昏", "夜晚"];
    const items = director.events.filter(item => committed.entryIds.includes(item.id)).map(item => ({
      label: "洋馆动静", value: item.fromPhase === item.throughPhase ? phases[item.fromPhase % 4]
        : `${phases[item.fromPhase % 4]}至${phases[item.throughPhase % 4]}`,
    }));
    const title = `第 ${day} 日日程安排`;
    return {
      state: { ...state, game: pack(candidate) },
      kind: "commit",
      facts: { delivery: {
        scope: { kind: "current" },
        presentation: { title, summary: items.length ? `已登记 ${items.length} 项安排` : "今日留白，延续已有事项。", items },
      } },
      display: { label: title },
      result: wire({ ok: true, receipt, day, entryCount: parsed.proposal.entries.length }),
    };
  }

  if (action === "deliverCommission") {
    if (!state.game || state.zone || state.settlement) throw Error("请先完成反馈与整理");
    const record = read(state.game);
    const {eventId} = openSceneRequest.parse(payload);
    const event = record.airpDirector?.events.find(e => e.id === eventId);
    if (destination(record) !== "menu" || event?.delivery?.status !== "pending") throw Error("没有待交付的委托");
    const {candidate, receipt} = reduceDirector(record, {
      type: "airp-director-stage-deliver", eventId, returnFactId: event.delivery.returnFactId,
    }, id);
    return {state: {...state, game: pack(candidate)}, kind: "commit",
      display: {label: `交付 · ${event.card.title}`}, result: wire({ok: true, receipt})};
  }
  if (action === "enterSofa") {
    const {eventId} = enterSceneRequest.parse(payload);
    if (!state.game || !read(state.game).airpDirector?.events.some(e => e.id === eventId && e.origin === "cognition"))
      throw Error("没有这次独处");
    return handleEnterScene(state, payload, floorId);
  }
  if (action === "localSofaTurn") return localSofaTurn(state, payload, floorId);
  if (action === "enterScene") return handleEnterScene(state, payload, floorId);
  if (action === "deliverSceneTurn") return handleDeliverSceneTurn(state, payload, floorId);
  if (action === "readScene") return handleReadScene(state, payload, id);
  if (action === "leaveScene") return handleLeaveScene(state, payload, floorId, id);
  if (action === "confirmSceneSettlement") return handleConfirmSettlement(state, payload, id);
  if (action === "submitSceneSettlement") return handleSubmitSettlement(state, payload, floorId, prepared, id);
  if (action === "localSceneSettlement") return handleLocalSettlement(state, payload, floorId, id);

  if (action === "focusScene") {
    const { zone } = requireActiveZone(state);
    const lens = lensEntry.array().parse(prepared);
    return {
      state: { ...state, zone: { ...zone, ref: { ...zone.ref, lens } } },
      kind: "commit",
      display: { label: "调焦场景上下文" },
      result: { ok: true },
    };
  }
  if (action === "noteScene") {
    const { zone } = requireActiveZone(state);
    const text = z.string().trim().min(1).max(400).parse(prepared);
    const note = { turn: zone.ref.zoneTurn + 1, text, knownBy: zone.actorIds };
    const ref = { ...zone.ref, injections: [...zone.ref.injections, note] };
    return {
      state: { ...state, zone: { ...zone, ref } },
      kind: "commit",
      display: { label: "记录场记" },
      result: { ok: true },
    };
  }
  if (action === "lightLore") {
    const { zone } = requireActiveZone(state);
    const ref = z.strictObject({ bookId: z.string().min(1), entryId: z.string().min(1) }).parse(prepared);
    return {
      state: { ...state, zone: { ...zone, ref: activateLore(zone.ref, ref) } },
      kind: "commit",
      display: { label: "点亮世界书" },
      result: { ok: true },
    };
  }

  // Pending scene settlement blocks conflicting gameplay actions until joined or locally finalized.
  if (state.settlement && action !== "start") {
    throw Error(
      state.settlement.playerConfirmed
        ? "后台记忆整理即将完成，请稍候片刻再继续"
        : "当前场景正在等待散场整理，请先完成确认或选择仅记程序事实",
    );
  }
  // An unpaused active zone blocks ordinary play until paused or left.
  if (state.zone && !state.zone.paused && action !== "start") {
    throw Error("当前场景正在进行中，请先暂离或结束当前场景");
  }

  const starting = action === "start";
  if (!starting && (!state.game || action !== "play")) throw Error("无效的游戏操作");
  const current = starting
    ? read(pack(initialD5Record(catalog, id, id, "create:" + id)))
    : read(state.game!);
  const input = starting
    ? { type: "select-game-start", ...opening.parse(payload), openingFlowVersion: 1, ...(catalog.ref.contentVersion === 31 && {bondVersion: 1, chapterVersion: 1}) }
    : z.looseObject({ type: z.string() }).parse(payload);
  if (!starting && (input.type === "select-game-start" || input.type.startsWith("airp-"))) throw Error("非法指令");
  // Keep a paused activeZone intact: never advance clock or depart while a zone is still open.
  if (!starting && state.zone && ["advance-phase", "start-expedition", "begin-story"].includes(input.type)) {
    throw Error("场景暂离期间不可推进时间、出征或开新场，请先回到场景并离场");
  }
  const command = input.type === "start-expedition"
    ? { ...input, seed: (currentGamePlan(current)?.status === "accepted" ? currentGamePlan(current)?.frames.at(-1)?.departure.seed : undefined)
      ?? Number.parseInt(sha256(canonicalJson([current.head, id])).slice(0, 8), 16) }
    : input;
  const request: D5Request = parseD5Request({
    protocolVersion: 4, saveId: current.head.saveId, expectedHead: current.head,
    clientRequestId: id, command,
  }, command.type === "resume-run");
  const parsed = request.command;
  if (parsed.type === "start-expedition" && parsed.routeId !== catalog.data.tutorial?.routeId &&
      currentGamePlan(current)?.status !== "accepted") {
    parsed.itemIds = withAllowance(parsed.itemIds ?? []);
  }
  if (command.type === "resume-run" && canonicalJson(queries.continuation(current)?.command ?? null) !== canonicalJson(request.command)) {
    throw Error("当前没有待处理的战斗步骤");
  }
  const { candidate, receipt } = reduce(current, request, sha256(canonicalJson(request)));
  const reefReturn = parsed.type === "settle-expedition" && firstReefVictory(candidate);
  return {
    state: {
      game: pack(candidate),
      ...(reefReturn && {reefReturn}),
      dice: starting ? null : state.dice,
      ...(!starting && state.dayAttempt?.day === candidate.snapshot.campaign.clock.day && {dayAttempt: state.dayAttempt}),
      ...(starting ? {} : state.zone ? { zone: state.zone } : {}),
    },
    result: wire({ ok: true, receipt }),
    kind: starting && state.game ? "reset" : "commit",
    display: { label: starting ? "新旅程" : command.type },
  };
}

export const extension = defineKomaApp<State>({
  appId: "abyssa",
  state: stateSchema,
  initial: () => ({ game: null, dice: null }),
  saveSlots,
  sceneFactsVersion: 1,
  activeZone: state => state.encounter ? zoneRef.parse(state.encounter) : state.zone ? zoneRef.parse(state.zone.ref) : null,
  floorActions: [...FLOOR_ACTIONS],
  stateOnlyActions: ["play", "readChapter", "readReefReturn", "beginDayPlan", "skipDayPlan", "chooseEncounter", "readEncounter", "readScene", "focusScene", "noteScene", "lightLore", "confirmSceneSettlement"],
  internalActions: ["commitExpedition", "deliverEncounter", "deliverReply", "commitDayPlan", "deliverSceneTurn", "focusScene", "noteScene", "lightLore", "submitSceneSettlement"],
  requiresModels: ["planExpedition", "performEncounter", "respondEncounter", "planDay", "enterScene", "openScene", "respondScene"],
  settlement: {
    submit: "submitSceneSettlement",
    confirm: "confirmSceneSettlement",
    localSubmit: "localSceneSettlement",
  },
  settlementKey(_action, payload) {
    if (payload && typeof payload === "object" && !Array.isArray(payload) && typeof payload.decisionId === "string") {
      return payload.decisionId;
    }
    return undefined;
  },
  actionPolicies: {
    openScene: { entryAction: "enterScene", reroll: true },
    respondScene: { reroll: true },
    submitSceneSettlement: { recapTool: "settle_scene" },
  },
  publicActivity: {
    actions: ["planExpedition", "performEncounter", "respondEncounter", "planDay", "openScene", "respondScene", "submitSceneSettlement"],
    agent: "director",
    tools: {
      inspect_state: "inspecting",
      query_memories: "recalling",
      read_lore: "recalling",
      read_episode: "recalling",
      read_record: "recalling",
      propose_day_plan: "planning",
      propose_expedition: "expedition",
      curate_scene_context: "curating",
      add_zone_note: "directing",
      activate_lore_entry: "recalling",
      run_writer: "writing",
      settle_scene: "settling",
    },
  },
  describePlayer(state, event) {
    if (!state.game) return undefined;
    if (event.action === "deliverCommission") {
      const {eventId} = openSceneRequest.parse(event.payload);
      const task = read(state.game).airpDirector?.events.find(e => e.id === eventId);
      if (task) return {text: `确认交付「${task.card.title}」`, playerOrigin: {method: "action"}};
    }
    return describeScenePlayer(state.zone, read(state.game), event.action, event.payload);
  },
  agent: {
    skill,
    audience(state, event) {
      if ((event.action === "performEncounter" || event.action === "respondEncounter") && state.game) return requireEncounter(read(state.game), z.object({id:z.string()}).parse(event.payload).id).actorIds;
      return activeSceneScope(state, event)?.actorIds.filter(id => id !== "kael") ?? [];
    },
    projectBrief(_state, _event, call, audience) {
      if (!audience.length || call.brief === null) return null;
      const { focus, direction, tone, suggestClose, groundTruth, truthUpdate } = assignment.parse(call).brief;
      return wire({
        focus,
        direction,
        tone,
        suggestClose,
        ...(groundTruth ? { groundTruth } : {}),
        ...(truthUpdate ? { truthUpdate } : {}),
      });
    },
    readBlocks(state, { zoneId, floorId, turn }) {
      if (state.zone?.ref.zoneId === zoneId) {
        return state.zone.turns.find(row => row.turn === turn && row.floorId === floorId)?.readCount;
      }
      if (state.settlement?.zoneId === zoneId) {
        return state.settlement.readTurns.find(row => row.turn === turn && row.floorId === floorId)?.lines.length;
      }
      if (!state.game) return;
      const record = read(state.game);
      if (record.airpGame) {
        for (const ledger of Object.values(record.airpGame.nodes)) {
          const job = ledger.jobs.find(j => j.stage?.zoneId === zoneId);
          if (!job?.stage) continue;
          const {answer} = job.stage;
          if (turn === 1 && job.stage.floorId === floorId) return answer?.offset ?? job.reads.length;
          if (turn === 2 && answer?.replyFloorId === floorId) return job.reads.length - answer.offset;
        }
      }
      const archived = archivedSettlement(record, zoneId);
      const evidence = archived?.evidence.find(ev => ev.id === `turn:${turn}:read`);
      if (!archived || evidence?.kind !== "program-fact") return;
      const fact = record.facts.find(row => row.id === evidence.factId);
      if (fact?.kind !== "airp-director") return;
      const command = fact.payload.command;
      if (command.type === "airp-director-stage-read" && command.sceneId === archived.sceneId &&
        command.floorId === floorId && command.turn === turn) return command.lines.length;
    },
    legacyKnownBy(state, source) {
      if (!state.game) return;
      const command = archivedSettlement(read(state.game), source.zoneId);
      if (!command?.episodes.some(ep => ep.startTurn === source.startTurn && ep.endTurn === source.endTurn)) return;
      const reads = command.evidence.filter(ev => {
        const turn = Number(ev.id.split(":")[1]);
        return ev.kind === "read-paragraph" && turn >= source.startTurn && turn <= source.endTurn;
      });
      if (reads.length) return command.actorIds.filter(id => reads.every(ev => ev.knownBy.includes(id)));
    },
    searchMemory(state, event, archive, _catalog, question) {
      // Only search the host-supplied reachable corpus. No replay or global VFS fallback.
      let queryText = question ?? "";
      if (!queryText && state.game && state.zone && (event.action === "openScene" || event.action === "respondScene")) {
        try {
          const record = read(state.game);
          const scene = projectOffer(record, { eventId: state.zone.eventId, locationId: state.zone.locationId }, { allowRead: true });
          const playerInput = event.action === "respondScene"
            ? describeScenePlayer(state.zone, record, event.action, event.payload)?.text ?? ""
            : "";
          queryText = [scene.title, scene.situation, playerInput].filter(Boolean).join("\n");
        } catch {
          queryText = "";
        }
      }
      if (!queryText) return [];
      // Slide one character at a time so "找药箱" and "药箱" share the same noun.
      const matches = queryText.toLowerCase().matchAll(/(?=(\p{Script=Han}{2}))|[a-z0-9]{2,}/gu);
      const terms = [...new Set(Array.from(matches, match => match[1] ?? match[0]))];
      if (!terms.length) return [];
      const reason = question ? "question" : "topic";
      return archive
        .map(ep => {
          const hay = [ep.title, ep.digest, ep.summary, ep.quote].filter(Boolean).join(" ").toLowerCase();
          const score = terms.reduce((n, term) => n + (hay.includes(term) ? 1 : 0), 0);
          return { ep, score };
        })
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map(({ ep: { episodeId, checkpointId, startTurn, endTurn, digest, quote } }) => ({
          id: episodeId, episodeId, checkpointId, startTurn, endTurn, reasons: [reason],
          text: [digest, quote !== digest && quote].filter(Boolean).join(" · "),
        }));
    },
    joinedActions: ["confirmSceneSettlement", "submitSceneSettlement", "localSceneSettlement"],
    decision: state => state.settlement?.decisionId,
    pending: state => state.settlement && state.settlement.authorized && !state.settlement.gmSubmitted
      ? {
        action: "submitSceneSettlement",
        decisionId: state.settlement.decisionId,
        payload: { decisionId: state.settlement.decisionId },
      }
      : undefined,
    sceneLens: state => state.zone ? (state.zone.ref.lens ?? []) : undefined,
    prepareLens: lens => ({ action: "focusScene", payload: null, prepared: lens }),
    projectAnchor(state, loreCatalog = []) {
      if (!state.game) return wire(staticGmBaseline(null, loreCatalog));
      return wire(sharedGmContext(read(state.game, state.settlement), loreCatalog));
    },
    tools: {
      propose_expedition: {
        description: "按 slots 顺序提交起势、目标房战后、可选出口。companion 填 1～2 个主戏同行编号组成的数组。普通节点的 objectiveId 和 itemDescription 都为 null，已登记目标在原房间各绑定一次。appraisalItems 严格按给定顺序与数量填写。",
        schema: expeditionTool,
        execute(state, input, event) {
          if (event.action !== "planExpedition") throw Error("当前没有出征请求");
          const {frame} = freezeDeparture(planningRecord(state), event.payload, event.clientRequestId);
          try {
            const plan = preparePlan(frame, input);
            return {value: {accepted: true, nodes: plan.proposal.nodes.length},
              mutation: {action: "commitExpedition", payload: event.payload, prepared: wire(input)}};
          } catch (error) {
            return {rejected: {code: "invalid-plan", path: "nodes", message: String(error).slice(0, 500)}};
          }
        },
      },
      propose_day_plan: {
        description: "提交当日洋馆日程结构化提案（日常 vignette 零行动，重点 sortie 仅一个 patrol 行动及一种执行方式，自由卡 review 无需填 planHash），经规则校验后原子写入今日安排。",
        schema: dayPlanToolSchema,
        execute(state, input, event) {
          if (!state.game) throw Error("尚未开始旅程");
          const record = read(state.game);
          if (destination(record) !== "menu") throw Error("请先完成当前旅程");
          if (state.zone || state.settlement || pendingDeparture(record)) throw Error("当前场景尚未结束");
          const validated = validateDailyToolInput(record, input);
          if ("rejected" in validated) return validated;
          const planId = `stage-day:${validated.proposal.day}:${event.clientRequestId}`;
          return {
            value: wire({ accepted: true, day: validated.proposal.day, planId, entryCount: validated.entryCount }),
            mutation: {
              action: "commitDayPlan",
              payload: wire({
                planId,
                proposal: validated.proposal,
                ...(validated.review ? { review: validated.review } : {}),
              }),
            },
          };
        },
      },
      add_zone_note: {
        description: "为当前激活场景写入一条场记，供本轮及后续 Writer 参考。",
        schema: z.strictObject({ text: z.string().trim().min(1).max(400) }),
        execute(state, input) {
          requireActiveZone(state);
          const text = z.string().trim().min(1).max(400).parse(input.text);
          return {
            value: wire({ accepted: true, text }),
            mutation: { action: "noteScene", payload: null, prepared: text },
          };
        },
      },
      activate_lore_entry: {
        description: "按 bookId 与 entryId 点亮本场相关的 GM 世界书词条。",
        schema: z.strictObject({ bookId: z.string().min(1), entryId: z.string().min(1) }),
        execute(state, input, _event, loreCatalog: LoreCatalog = []) {
          const { zone } = requireActiveZone(state);
          const { bookId, entryId } = z.strictObject({ bookId: z.string().min(1), entryId: z.string().min(1) }).parse(input);
          const books = sceneLore(loreCatalog, {
            task: "offer", locationId: zone.locationId, actorIds: zone.actorIds, playerName: zone.playerName,
            context: "", lights: [{bookId, entryId, turn: zone.ref.zoneTurn + 1}],
          });
          const book = books.find(b => b.bookId === bookId);
          const entry = book?.entries.find(e => e.id === entryId && e.activation === "gm" && e.active);
          if (!entry || zone.ref.lens?.some(e => e.target === "book" && e.id === bookId && e.mode === "suppress")) {
            return {value: wire({accepted: false, bookId, entryId, reason: "本场不可点亮，按在场共知事实继续"})};
          }
          return {
            value: wire({ accepted: true, bookId, entryId, title: entry.title }),
            mutation: { action: "lightLore", payload: null, prepared: { bookId, entryId } },
          };
        },
      },
      settle_scene: {
        description: "依据本场已读轮次与离场程序事实，提交无重叠无缺口的事后分幕、记忆与授权结算。",
        schema: settleSceneToolSchema,
        execute(state, input, event, loreCatalog: LoreCatalog = []) {
          if (!state.game || !state.settlement) throw Error("当前没有待结算的场景");
          const { decisionId } = settlementDecisionSchema.parse(event.payload);
          if (state.settlement.decisionId !== decisionId || !state.settlement.authorized || state.settlement.gmSubmitted) {
            throw Error("该场景未授权结算或已提交");
          }
          const record = read(state.game, state.settlement);
          const validPaths = validTouchPaths(projectAbyssaVfs(record, null));
          const staged = validateAndStageSettlement(record, state.settlement, input, loreCatalog, validPaths);
          if ("rejected" in staged) return staged;
          return {
            value: wire({
              accepted: true,
              decisionId,
              episodeCount: staged.episodes.length,
              title: staged.title,
            }),
            mutation: {
              action: "submitSceneSettlement",
              payload: { decisionId },
              prepared: wire(staged),
            },
          };
        },
      },
    },
    writerSchema: assignment,
    stateVfs(state, event) {
      if (!state.game) return [];
      const record = read(state.game, state.settlement);
      return projectAbyssaVfs(record, activeSceneScope(state, event));
    },
    dispatch(state, event) {
      if (DIRECT_INTERNAL_BLOCKED.has(event.action)) {
        throw Error("内部动作不可由客户端直接提交");
      }
      if (event.action === "planExpedition") {
        const {frame} = freezeDeparture(planningRecord(state), event.payload, event.clientRequestId);
        const {commissions, appraisalSlots} = frame.context.rules;
        return {
          lane: "agent", tools: ["propose_expedition"], maxSteps: 2, stopAfter: "propose_expedition",
          sampleId: "expedition:" + (commissions.length ? "patrol" : "explore") + ":" + appraisalSlots!.length,
          task: "依据整备和委托调用 propose_expedition。安排首房起势、目标战后，按需加一处出口，共 2～3 幕。委托人随队时领起势和目标房。每件委托按原 objectiveId 和 slotId 填一次。另填缇比鉴定文案。不得增设任务、断言未来战果、改写经济模板或向队员透露未鉴定物真相。",
        };
      }
      if (event.action === "performEncounter" || event.action === "respondEncounter") {
        const reply = event.action === "respondEncounter";
        if (!state.game || state.encounter?.zoneTurn !== (reply ? 1 : 0)) throw Error("当前没有待演出的战斗节点");
        const {job} = requireEncounter(read(state.game), z.strictObject({id: z.string()}).parse(event.payload).id);
        if (reply && (job.stage?.answer?.index !== -1 || state.encounterDraft?.reply)) throw Error("当前没有待续写的回应");
        return {lane: "direct_writer", executionScope: "isolated", tier: "lite", trackId: job.id,
          writer: {presetId: "abyssa-r8", mode: reply ? "free_text" : "offer", decision: "await-player", brief: null}};
      }
      if (event.action === "readChapter" || event.action === "readReefReturn" || encounterActions.has(event.action)) return {lane: "reducer", executionScope: "isolated"};
      if (event.action === "planDay") {
        const {attemptId} = planDayRequest.parse(event.payload);
        const record = planningRecord(state);
        assertCanPlanToday(record, false);
        const day = record.snapshot.campaign.clock.day;
        if (attemptId && (state.dayAttempt?.id !== attemptId || state.dayAttempt.day !== day || state.dayAttempt.skipped))
          throw Error("本次日程安排已失效");
        return {
          lane: "agent",
          task: `安排第 ${day} 日洋馆日程：先查 daily.playedLedger 与 blockedThemes 避重，按当下气氛自然轮转单人独处、双人搭档/跨圈互动或 3～4 人群像；仅排 vignette 或 sortie，先填 blueprint 再调用 propose_day_plan。`,
          tools: [...researchTools, "propose_day_plan"],
          sampleId: day === 3 && effectiveDirectorContext(record)?.world.followups.some(f =>
            f.eligible && !f.consumed && f.card.giverId === "elora") ? "plan-day:3:followup" : `plan-day:${day}`,
          stopAfter: "propose_day_plan",
          maxSteps: 5, // Three lookups, first submission and one correction.
        };
      }
      if (event.action === "openScene") {
        const { scene } = requireOpenTurn(state, event.payload);
        return {
          lane: "agent",
          task: "演出当前洋馆场景首轮：先填简短 brief.blueprint，再以 2～3 句直白现场画面（约 80～120 字）调用 run_writer 委派演出；仅当本场确有客观信息差时才可选填 brief.groundTruth，普通日常直接省略。",
          tools: sceneTools,
          sampleId: scene.homeStep ? "home:" + scene.homeStep : scene.objectiveId ?? scene.cardId,
          stopAfter: "run_writer",
          maxSteps: 7,
        };
      }
      if (event.action === "respondScene") {
        const { scene, input } = requireRespondTurn(state, event.payload);
        // Elastic serial: deterministic daily option continuation uses direct_writer;
        // free_text or explicit rule/commission check routes through GM agent.
        if (input.kind === "option" && !input.check) {
          return {
            lane: "direct_writer",
            writer: {
              presetId: "abyssa-r8",
              mode: "continue",
              decision: "await-player",
              brief: null,
            },
          };
        }
        return {
          lane: "agent",
          task: input.kind === "free_text"
            ? "承接玩家的自由回应。如本场有 scene.groundTruth 则对照其与在场状态裁定走向；涉及未确认的旧约或原话先查证，若格局产生新客观演进可用 brief.truthUpdate 追加一句，再委派 Writer 续演。"
            : "核对委托条件与当前状态后委派 Writer 续演。",
          tools: sceneTools,
          sampleId: `${scene.objectiveId ?? scene.cardId}:${input.kind === "free_text" ? "free_text" : "check"}`,
          stopAfter: "run_writer",
          maxSteps: 7,
        };
      }
      if (event.action === "submitSceneSettlement") {
        const { decisionId } = settlementDecisionSchema.parse(event.payload);
        if (!state.game || !state.settlement || state.settlement.decisionId !== decisionId) {
          throw Error("当前没有匹配的待结算场景");
        }
        if (!state.settlement.authorized || state.settlement.gmSubmitted) {
          throw Error("当前场景未授权整理或已提交");
        }
        const turns = state.settlement.totalZoneTurns;
        const record = read(state.game, state.settlement);
        const step = record.airpDirector?.events.find(e => e.id === state.settlement!.eventId);
        const home = step?.actionOutcome === "failed" ? "failed" : step?.role;
        const profile = step && privateProfile(step);
        const sampleId = profile ? "settle:" + profile + ":" + turns
          : state.settlement.decision === "finish" ? "settle:" + home
          : turns >= 2 && turns <= 4 ? `settle:${turns}` : "submitSceneSettlement";
        return {
          lane: "agent",
          task: "依据本场实际已读轮次与离场程序事实调用 settle_scene 提交事后分幕与结算。" +
            (step?.origin === "cognition" && state.settlement.decision === "finish" ? "在 overview 里从玩家第一次回应提炼一句艾比希斯记住的事，保持两人私密。" : ""),
          tools: ["read_record", "settle_scene"],
          sampleId: record.snapshot.campaign.bondVersion && step?.card.form === "sortie" && chapterSamples[sampleId + ":chapter"]
            ? sampleId + ":chapter" : sampleId,
          stopAfter: "settle_scene",
          maxSteps: 3,
        };
      }
      return { lane: "reducer" };
    },
    projectContext(state, event, loreCatalog = [], recent, _covered, incremental) {
      if (event.action === "planExpedition") {
        const record = planningRecord(state);
        const {frame} = freezeDeparture(record, event.payload, event.clientRequestId);
        return wire({...sharedGmContext(record, loreCatalog, frame.departure.partyIds), expedition: planningContext(frame, record)});
      }
      if (event.action === "planDay") {
        if (!state.game) throw Error("尚未开始旅程");
        return wire({
          ...projectDailyContext(read(state.game), loreCatalog),
          ...(recent?.length ? { recentEpisodes: recent } : {}),
        });
      }
      if (event.action === "openScene") {
        const { record, scene, zone } = requireOpenTurn(state, event.payload);
        return wire({
          ...sharedGmContext(record, loreCatalog, scene.actorIds),
          scene: {
            ...scene,
            zoneId: zone.ref.zoneId,
            zoneTurn: zone.ref.zoneTurn,
            relatedContext: sceneRelatedContext(record, scene.actorIds, scene.eventId),
          },
          ...(recent?.length ? { recentEpisodes: recent } : {}),
        });
      }
      if (event.action === "respondScene") {
        const { record, scene, zone, input, playerInput, playerOrigin, nextTurn } = requireRespondTurn(state, event.payload);
        const groundTruth = resolveGroundTruth(zone.groundTruth, zone.truth);
        return wire({
          ...sharedGmContext(record, loreCatalog, scene.actorIds),
          scene: {
            ...scene,
            zoneId: zone.ref.zoneId,
            zoneTurn: zone.ref.zoneTurn,
            nextTurn,
            playerInput,
            playerOrigin,
            checkRequested: input.kind === "option" && !!input.check,
            ...(groundTruth ? { groundTruth } : {}),
            ...(zone.truthUpdates?.length ? { truthUpdates: zone.truthUpdates } : {}),
            relatedContext: sceneRelatedContext(record, scene.actorIds, scene.eventId),
            ...(!incremental && { priorTurns: zone.turns.map(t => ({
              turn: t.turn,
              playerInput: t.playerInput,
              lines: t.value.lines.slice(0, t.readCount),
            })) }),
          },
          ...(recent?.length ? { recentEpisodes: recent } : {}),
        });
      }
      if (event.action === "submitSceneSettlement") {
        if (!state.game || !state.settlement) throw Error("当前没有待结算场景");
        const record = read(state.game, state.settlement);
        const validPaths = validTouchPaths(projectAbyssaVfs(record, null));
        return wire({
          ...sharedGmContext(record, loreCatalog),
          settlement: buildSettlementContext(record, state.settlement, loreCatalog, validPaths),
        });
      }
      return wire({});
    },
    projectWriter(state, event, call, loreCatalog = [], recent = [], _covered, perspective) {
      if ((event.action === "performEncounter" || event.action === "respondEncounter") && state.game && state.encounter) {
        return encounterWriter(read(state.game), event.payload, loreCatalog);
      }
      const response = event.action === "respondScene" ? requireRespondTurn(state, event.payload) : undefined;
      if (!response && event.action !== "openScene") throw Error("不支持的演出动作");
      const { record, scene, zone } = response ?? requireOpenTurn(state, event.payload);
      const deck = perspective?.deck;
      const previous = deck && archivedSettlement(record, deck.zoneId);
      const sameCast = previous && previous.actorIds.length === scene.actorIds.length &&
        previous.actorIds.every(id => scene.actorIds.includes(id));
      const direct = response?.input.kind === "option" && !response.input.check;
      const mode = !response ? "offer" : response.input.kind === "free_text" ? "free_text" : "continue";
      if (call.mode !== mode || call.presetId !== "abyssa-r8") throw Error("委派模式与当前轮次不符");
      const parsedBrief = direct ? null : publicAssignment.or(assignment).parse(call).brief;
      const brief = parsedBrief
        ? {
          focus: parsedBrief.focus,
          direction: parsedBrief.direction,
          tone: parsedBrief.tone,
          suggestClose: parsedBrief.suggestClose,
          groundTruth: parsedBrief.groundTruth,
          truthUpdate: parsedBrief.truthUpdate,
        }
        : null;
      let focus = brief?.focus;
      if (focus && Object.hasOwn(direction, focus)) {
        focus = scene.form === "vignette" || scene.form === "bond" || scene.form === "cognition" ? undefined : direction[focus];
      }
      const currentGroundTruth = resolveGroundTruth(zone.groundTruth, zone.truth);
      return sceneWriter({
        scene,
        focus: [focus, brief?.direction, brief?.tone].filter(Boolean).join("\n"),
        lane: direct ? "direct_writer" : "agent",
        mode,
        turn: response?.nextTurn ?? 1,
        gmSuggestClose: call.decision === "suggest-close" && brief?.suggestClose,
        playerInput: response?.playerInput,
        playerOrigin: response?.playerOrigin,
        priorTurns: zone.turns.map(t => ({
          turn: t.turn,
          playerInput: t.playerInput,
          lines: t.value.lines.slice(0, t.readCount),
        })),
        groundTruth: currentGroundTruth,
        truthUpdates: zone.truthUpdates,
        newGroundTruth: !currentGroundTruth ? brief?.groundTruth : undefined,
        newTruthUpdate: brief?.truthUpdate,
        injections: zone.ref.injections,
        activeLore: zone.ref.activeLore,
        lens: zone.ref.lens,
        catalog: loreCatalog,
        facts: perspective?.facts,
        deck: sameCast ? deck : undefined,
        storyHorizon: storyHorizon(record, scene.actorIds),
        recent,
      });
    },
    displayReading,
    projectPerformance(value) {
      // Strictly exclude unchosen choices so they never pollute GM history.
      return { lines: reading.parse(value).lines };
    },
  },
  projectView: state => wire(view(state)),
  projectReplay({ game, settlement }, id) {
    if (!game) return;
    const journal = queries.memoryJournal(read(game, settlement));
    if (journal.status !== "ready") return;
    const entry = journal.entries.find(item => item.id === id);
    if (entry) return wire(entry);
  },
  projectSaveSummary({ game }) {
    return game ? summaryFor(game) : { label: "尚未开始" };
  },
  apply(state, action, payload, floor, prepared, id) {
    if (!id) throw Error("缺少请求标识");
    try {
      return transition(state, action, payload, floor, prepared, id);
    } catch (error) {
      if (!(error instanceof DataValidationError) || FLOOR_ACTIONS.has(action)) throw error;
      const problem = applicationError(error);
      return { state, kind: "read", result: wire({ ok: false, error: problem }) };
    }
  },
});
