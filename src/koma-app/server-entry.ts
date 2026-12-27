import { pack, unpack, type StoredGame } from "./checkpoint";
import { playDice, tableSchema, tableView } from "../apps/dice/hosted-game";
import { defineKomaApp, lensEntry, z, zoneRef, type Json, type LoreCatalog, type Outcome, type TaskEvent } from "@koma/protocol";
import { activateLore, addNote, advanceZone, enterZone, leaveZone } from "@koma/protocol/zone";
import { HOUSEHOLD_RESIDENT_CAST } from "../content/gameplay/airp-director/residents";
import { currentGamePlan } from "../game-application/airp-game/projection";
import { canonicalJson, sha256, DataValidationError } from "../game-core/contracts";
import { airpPhaseIndex, directorDay } from "../game-core/session";
import { applicationError, type D5GameRecord, type D5Request } from "../game-application";
import { initialD5Record } from "../game-application/versions/d5-foundation";
import { createD5Reducer } from "../game-application/versions/d5-service";
import { parseD5Request } from "../game-application/versions/d5-parse";
import { createCatalogRegistry } from "../game-runtime/catalogs";
import { ESTATE_AIRP_CATALOG as catalog } from "../game-runtime/estate-context";
import { createVersionedQueries } from "../game-runtime/versioned-views";
import { savePresentation } from "../game-runtime/save-presentation";
import { directorCommissions } from "../game-runtime/airp-commission-view";
import {
  assertCanPlanToday,
  commitDayPlanSchema,
  dayPlanToolSchema,
  planDayRequest,
  projectDailyContext,
  validateDailyToolInput,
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
  readSceneRequest,
  respondSceneRequest,
  type AbyssaZone,
  type OfferSession,
} from "./offer";
import {
  buildEpisodeSteps,
  buildProgramOnlySettlement,
  buildRecap,
  buildSettlementContext,
  pendingSceneSettlementSchema,
  settleSceneToolSchema,
  settlementDecisionSchema,
  stagedSettlementSchema,
  toD5StageEpisodes,
  validateAndStageSettlement,
  type PendingSceneSettlement,
  type ReadSceneTurn,
} from "./settlement";
import { projectAbyssaVfs, validTouchPaths, type ActiveSceneScope } from "./vfs";
import { displayReading, performance, sceneWriter, validatePerformance } from "./writer";
import skill from "./SKILL.md?raw";
export { modelSamples } from "./offer";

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

type State = {
  game: StoredGame | null;
  dice: z.infer<typeof tableSchema> | null;
  offer?: z.infer<typeof delivery>;
  offerSession?: OfferSession;
  zone?: AbyssaZone | null;
  settlement?: PendingSceneSettlement | null;
};
const wire = (value: unknown): Json => JSON.parse(JSON.stringify(value));

const FLOOR_ACTIONS = new Set([
  "enterScene",
  "deliverSceneTurn",
  "leaveScene",
  "submitSceneSettlement",
  "localSceneSettlement",
]);
const DIRECT_INTERNAL_BLOCKED = new Set([
  "commitDayPlan",
  "deliverSceneTurn",
  "focusScene",
  "noteScene",
  "lightLore",
]);

// Stage parses the same immutable checkpoint for validation, queries and saves.
// Reuse only byte-identical data. Forks may have the same D5 revision.
let previous: { bytes: string; record: D5GameRecord } | undefined;
function read(game: StoredGame) {
  const bytes = JSON.stringify(game);
  if (previous && previous.bytes === bytes) return previous.record;
  if (game.contentRef.digest !== catalog.ref.digest || game.originRef !== null) {
    throw Error("存档与当前作品不兼容");
  }
  const record = registry.read(unpack(game));
  if (record.schemaVersion !== 4) throw Error("未知存档格式");
  previous = { bytes, record };
  return record;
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
    contentVersion: z.literal(28), rulesVersion: z.literal(4),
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

function activeSceneScope(state: State, event?: TaskEvent): ActiveSceneScope | null {
  if (!state.game) return null;
  if (state.zone && !state.zone.paused) {
    return {
      eventId: state.zone.eventId,
      locationId: state.zone.locationId,
      actorIds: state.zone.actorIds,
    };
  }
  if (event?.action === "enterScene") {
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

function view({ game, dice, zone, settlement }: State) {
  if (!game) return { record: null, dice: null, route: "title" as const };
  const record = read(game);
  if (zone) {
    for (const turn of zone.turns) validatePerformance(turn.value, zone.actorIds);
  }
  const { head, contentRef, schemaVersion, profileId, snapshot } = record;
  const journal = queries.memoryJournal(record);
  const memoryJournal = journal.status !== "ready" ? journal : {
    ...journal, entries: journal.entries.map(({blocks, narrative, replay, ...summary}) => ({...summary, blocks: []})),
  };
  const mansion = projectMansionView(record, zone, settlement);
  const commissions = directorCommissions(record);
  const scene = zone ? projectSceneView(record, zone) : undefined;
  const pendingSettlement = settlement ? projectPendingSettlementView(settlement) : undefined;
  const latestTurn = zone?.turns.at(-1);
  // Keep `offer` mirror on active first/current turn for reading tools & inspector compatibility.
  const offer = zone && latestTurn
    ? { eventId: zone.eventId, locationId: zone.locationId, value: latestTurn.value }
    : undefined;
  // UI consumers receive read models and the current gameplay snapshot only.
  return {
    route: destination(record), dice: dice ? tableView(dice) : null,
    ...(offer && { offer }),
    ...(scene && { scene }),
    ...(pendingSettlement && { pendingSettlement }),
    mansion,
    commissions,
    record: { head, contentRef, schemaVersion, profileId, snapshot,
      facts: record.facts.filter(fact => fact.kind === "progression" && ["story-started", "story-advanced"].includes(fact.payload.type)) },
    queries: {
      mansionTime: queries.mansionTime(record), archive: queries.archive(record),
      tutorial: queries.tutorial(record), startReward: queries.startReward(record),
      shop: queries.shop(record), memory: queries.memory(record),
      progression: queries.progression(record), journey: queries.journey(record),
      codex: queries.codex(record), memoryJournal,
      continuation: queries.continuation(record),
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
  const ref = enterZone(floorId, scene.title);
  const zone: AbyssaZone = {
    ref,
    kind: "offer",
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

function handleDeliverSceneTurn(state: State, payload: Json, floorId: string | undefined): Outcome<State> {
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
  const nextZone: AbyssaZone = {
    ...zone,
    ref: nextRef,
    turns: [
      ...zone.turns,
      {
        turn: nextRef.zoneTurn,
        floorId,
        mode: delivered.mode,
        lane: delivered.lane,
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

  const command = input.decision === "accept"
    ? { type: "airp-director-choose", eventId: input.eventId, choiceId: input.choiceId }
    : input.decision === "defer"
      ? { type: "airp-director-defer", eventId: input.eventId }
      : { type: "airp-director-decline", eventId: input.eventId };
  const { candidate, receipt } = reduceDirector(workingRecord, command, id);

  const chosen = input.decision === "accept"
    ? scene.choices.find(c => c.id === input.choiceId)
    : undefined;
  const decisionLabel = input.decision === "accept"
    ? (chosen ? `接受邀约：${chosen.label}` : "接受邀约")
    : input.decision === "defer"
      ? "暂缓邀约"
      : "婉拒邀约";

  const advanced = advanceZone(zone.ref);
  const exit = leaveZone(advanced);
  const decisionId = `scene:${zone.ref.zoneId}:${id}`;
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
  };

  return {
    state: { game: pack(candidate), dice: state.dice, zone: exit.state, settlement: pending },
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
  const finalState: State = { game: pack(candidate), dice: state.dice, zone: null, settlement: null };
  const episodes = buildEpisodeSteps(state, finalState, staged);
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
  const record = read(state.game);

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
  const record = read(state.game);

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
  const record = read(state.game);
  const validPaths = validTouchPaths(projectAbyssaVfs(record, null));
  const staged = buildProgramOnlySettlement(record, pending, validPaths);
  return applyJoinedSettlement(state, record, pending, staged, floorId, "local", id);
}

function transition(state: State, action: string, payload: Json, floorId: string | undefined, prepared: Json | undefined, id: string): Outcome<State> {
  if (action === "commitDayPlan") {
    if (!state.game || (state.zone && !state.zone.paused) || state.settlement) throw Error("当前无法提交日度安排");
    const record = read(state.game);
    if (destination(record) !== "menu") throw Error("请先完成当前旅程");
    const parsed = commitDayPlanSchema.parse(payload);
    const { candidate, receipt } = reduceDirector(record, {
      type: "airp-director-stage-day",
      planId: parsed.planId,
      proposal: parsed.proposal,
      ...(parsed.review ? { review: parsed.review } : {}),
      ...(record.airpDirector?.residentCast ? {} : { residentCast: HOUSEHOLD_RESIDENT_CAST }),
    }, id);
    const day = directorDay(airpPhaseIndex(candidate.snapshot.campaign.clock.day, candidate.snapshot.campaign.clock.phase));
    return {
      state: { ...state, game: pack(candidate) },
      kind: "commit",
      display: { label: `第 ${day} 日日程安排` },
      result: wire({ ok: true, receipt, day, entryCount: parsed.proposal.entries.length }),
    };
  }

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
    return {
      state: { ...state, zone: { ...zone, ref: addNote(zone.ref, text) } },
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
    throw Error("当前场景正在等待散场整理，请先完成确认或选择仅记程序事实");
  }
  // An unpaused active zone blocks ordinary play/dice until paused or left.
  if (state.zone && !state.zone.paused && action !== "start") {
    throw Error("当前场景正在进行中，请先暂离或结束当前场景");
  }
  if (action === "dice" && state.game) {
    if (destination(read(state.game)) !== "menu") throw Error("请先完成当前旅程");
    let index = 0;
    const random = () => Number.parseInt(sha256(id + ":" + index++).slice(0, 8), 16) / 0x100000000;
    const dice = playDice(state.dice, payload, random);
    return {state: {...state, dice}, kind: "commit", display: {label: "码头骰局"}, result: {ok: true}};
  }

  const starting = action === "start";
  if (!starting && (!state.game || action !== "play")) throw Error("无效的游戏操作");
  const current = starting
    ? read(pack(initialD5Record(catalog, id, id, "create:" + id)))
    : read(state.game!);
  const input = starting
    ? { type: "select-game-start", ...opening.parse(payload), openingFlowVersion: 1 }
    : z.looseObject({ type: z.string() }).parse(payload);
  if (!starting && (input.type === "select-game-start" || input.type.startsWith("airp-"))) throw Error("非法指令");
  // Keep a paused activeZone intact: never advance clock or depart while a zone is still open.
  if (!starting && state.zone && (input.type === "advance-phase" || input.type === "start-expedition")) {
    throw Error("场景暂离期间不可推进时间或出征，请先回到场景并离场");
  }
  const command = input.type === "start-expedition"
    ? { ...input, seed: currentGamePlan(current)?.frames.at(-1)?.departure.seed
      ?? Number.parseInt(sha256(canonicalJson([current.head, id])).slice(0, 8), 16) }
    : input;
  const request: D5Request = parseD5Request({
    protocolVersion: 4, saveId: current.head.saveId, expectedHead: current.head,
    clientRequestId: id, command,
  }, command.type === "resume-run");
  if (command.type === "resume-run" && canonicalJson(queries.continuation(current)?.command ?? null) !== canonicalJson(request.command)) {
    throw Error("当前没有待处理的战斗步骤");
  }
  const { candidate, receipt } = reduce(current, request, sha256(canonicalJson(request)));
  return {
    state: {
      game: pack(candidate),
      dice: starting ? null : state.dice,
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
  activeZone: state => state.zone ? zoneRef.parse(state.zone.ref) : null,
  floorActions: [...FLOOR_ACTIONS],
  stateOnlyActions: ["play", "dice", "readScene", "focusScene", "noteScene", "lightLore", "confirmSceneSettlement"],
  internalActions: ["commitDayPlan", "deliverSceneTurn", "focusScene", "noteScene", "lightLore", "submitSceneSettlement"],
  requiresModels: ["planDay", "enterScene", "openScene", "respondScene"],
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
    actions: ["planDay", "openScene", "respondScene", "submitSceneSettlement"],
    agent: "director",
    tools: {
      inspect_state: "inspecting",
      read_episode: "recalling",
      read_record: "recalling",
      propose_day_plan: "planning",
      curate_scene_context: "curating",
      add_zone_note: "directing",
      activate_lore_entry: "recalling",
      run_writer: "writing",
      settle_scene: "settling",
    },
  },
  describePlayer(state, event) {
    if (!state.game) return undefined;
    return describeScenePlayer(state.zone, read(state.game), event.action, event.payload);
  },
  agent: {
    skill,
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
    projectAnchor(state) {
      if (!state.game) return null;
      const record = read(state.game);
      const clock = record.snapshot.campaign.clock;
      return wire({
        playerName: record.snapshot.campaign.playerName ?? "凯尔",
        day: clock.day,
        phase: clock.phase,
        combatActorIds: record.snapshot.campaign.availableCharacterIds,
      });
    },
    tools: {
      propose_day_plan: {
        description: "提交当日洋馆日程结构化提案，经规则校验后原子写入今日安排。",
        schema: dayPlanToolSchema,
        execute(state, input, event) {
          if (!state.game) throw Error("尚未开始旅程");
          const record = read(state.game);
          if (destination(record) !== "menu") throw Error("请先完成当前旅程");
          if ((state.zone && !state.zone.paused) || state.settlement) throw Error("当前场景尚未结束");
          const validated = validateDailyToolInput(record, input);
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
          requireActiveZone(state);
          const { bookId, entryId } = z.strictObject({ bookId: z.string().min(1), entryId: z.string().min(1) }).parse(input);
          const book = loreCatalog.find(b => b.bookId === bookId && b.enabled !== false);
          const entry = book?.entries.find(e => e.id === entryId && e.activation === "gm");
          if (!entry) throw Error(`世界书词条不可点亮：${bookId}/${entryId}`);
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
          const record = read(state.game);
          const validPaths = validTouchPaths(projectAbyssaVfs(record, null));
          const staged = validateAndStageSettlement(record, state.settlement, input, loreCatalog, validPaths);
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
      const record = read(state.game);
      return projectAbyssaVfs(record, activeSceneScope(state, event));
    },
    dispatch(state, event) {
      if (DIRECT_INTERNAL_BLOCKED.has(event.action)) {
        throw Error("内部动作不可由客户端直接提交");
      }
      if (event.action === "planDay") {
        planDayRequest.parse(event.payload);
        if (!state.game) throw Error("尚未开始旅程");
        const record = read(state.game);
        if (destination(record) !== "menu") throw Error("请先完成当前旅程");
        assertCanPlanToday(record, (!!state.zone && !state.zone.paused) || !!state.settlement);
        const day = directorDay(airpPhaseIndex(record.snapshot.campaign.clock.day, record.snapshot.campaign.clock.phase));
        return {
          lane: "agent",
          task: `安排第 ${day} 日洋馆日程，可先查证当前状态再调用 propose_day_plan 提交。`,
          tools: ["inspect_state", "propose_day_plan"],
          sampleId: `plan-day:${day}`,
          stopAfter: "propose_day_plan",
          maxSteps: 3,
        };
      }
      if (event.action === "openScene") {
        const { scene } = requireOpenTurn(state, event.payload);
        return {
          lane: "agent",
          task: "演出当前洋馆邀约首轮，等待玩家阅读与回应。",
          tools: ["inspect_state", "read_episode", "curate_scene_context", "add_zone_note", "activate_lore_entry", "run_writer"],
          sampleId: scene.cardId,
          stopAfter: "run_writer",
          maxSteps: 5,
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
              brief: { focus: "request" },
            },
          };
        }
        return {
          lane: "agent",
          task: input.kind === "free_text"
            ? "承接玩家的自由回应，核对已知事实与世界书后委派 Writer 续演。"
            : "核对委托条件与当前状态后委派 Writer 续演。",
          tools: ["inspect_state", "read_episode", "curate_scene_context", "add_zone_note", "activate_lore_entry", "run_writer"],
          sampleId: input.kind === "free_text" ? `${scene.cardId}:free_text` : `${scene.cardId}:check`,
          stopAfter: "run_writer",
          maxSteps: 5,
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
        const sampleId = turns >= 2 && turns <= 4 ? `settle:${turns}` : "submitSceneSettlement";
        return {
          lane: "agent",
          task: "依据本场实际已读轮次与离场程序事实调用 settle_scene 提交事后分幕与结算。",
          tools: ["settle_scene"],
          sampleId,
          stopAfter: "settle_scene",
          maxSteps: 2,
        };
      }
      return { lane: "reducer" };
    },
    projectContext(state, event, loreCatalog = [], recent) {
      if (event.action === "planDay") {
        if (!state.game) throw Error("尚未开始旅程");
        return wire({
          ...projectDailyContext(read(state.game)),
          ...(recent?.length ? { recentEpisodes: recent } : {}),
        });
      }
      if (event.action === "openScene") {
        const { scene, zone } = requireOpenTurn(state, event.payload);
        return wire({
          ...scene,
          zoneId: zone.ref.zoneId,
          zoneTurn: zone.ref.zoneTurn,
          ...(recent?.length ? { recentEpisodes: recent } : {}),
        });
      }
      if (event.action === "respondScene") {
        const { scene, zone, input, playerInput, playerOrigin, nextTurn } = requireRespondTurn(state, event.payload);
        return wire({
          ...scene,
          zoneId: zone.ref.zoneId,
          zoneTurn: zone.ref.zoneTurn,
          nextTurn,
          playerInput,
          playerOrigin,
          checkRequested: input.kind === "option" && !!input.check,
          priorTurns: zone.turns.map(t => ({
            turn: t.turn,
            ...(t.playerInput ? { playerInput: t.playerInput } : {}),
            lines: t.value.lines.slice(0, t.readCount),
          })),
          ...(recent?.length ? { recentEpisodes: recent } : {}),
        });
      }
      if (event.action === "submitSceneSettlement") {
        if (!state.game || !state.settlement) throw Error("当前没有待结算场景");
        const record = read(state.game);
        const validPaths = validTouchPaths(projectAbyssaVfs(record, null));
        return wire(buildSettlementContext(record, state.settlement, loreCatalog, validPaths));
      }
      return wire({});
    },
    projectWriter(state, event, call, loreCatalog = []) {
      const parsed = assignment.parse(call);
      if (event.action === "openScene") {
        const { record, zone, scene } = requireOpenTurn(state, event.payload);
        const vfs = projectAbyssaVfs(record, { eventId: scene.eventId, locationId: scene.locationId, actorIds: scene.actorIds });
        return sceneWriter({
          scene,
          focus: direction[parsed.brief.focus],
          lane: "agent",
          mode: "offer",
          turn: 1,
          gmSuggestClose: parsed.brief.suggestClose,
          priorTurns: [],
          injections: zone.ref.injections,
          activeLore: zone.ref.activeLore,
          catalog: loreCatalog,
          vfsNodes: vfs,
        });
      }
      if (event.action === "respondScene") {
        const { record, zone, scene, input, playerInput, playerOrigin, nextTurn } = requireRespondTurn(state, event.payload);
        const lane = input.kind === "option" && !input.check ? "direct_writer" as const : "agent" as const;
        const mode = input.kind === "free_text" ? "free_text" as const : "continue" as const;
        const vfs = projectAbyssaVfs(record, { eventId: scene.eventId, locationId: scene.locationId, actorIds: scene.actorIds });
        return sceneWriter({
          scene,
          focus: direction[parsed.brief.focus],
          lane,
          mode,
          turn: nextTurn,
          gmSuggestClose: parsed.brief.suggestClose,
          playerInput,
          playerOrigin,
          priorTurns: zone.turns.map(t => ({
            turn: t.turn,
            ...(t.playerInput ? { playerInput: t.playerInput } : {}),
            lines: t.value.lines.slice(0, t.readCount),
          })),
          injections: zone.ref.injections,
          activeLore: zone.ref.activeLore,
          catalog: loreCatalog,
          vfsNodes: vfs,
        });
      }
      throw Error(`不支持的 Writer 委派动作：${event.action}`);
    },
    displayReading,
    projectPerformance(value) {
      // Strictly exclude unchosen choices so they never pollute GM history.
      return { lines: performance.parse(value).lines };
    },
  },
  projectView: state => wire(view(state)),
  projectReplay({ game }, id) {
    if (!game) return;
    const journal = queries.memoryJournal(read(game));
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
