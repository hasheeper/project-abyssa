import { pack, unpack, type StoredGame } from "./checkpoint";
import { playDice, tableSchema, tableView } from "../apps/dice/hosted-game";
import { defineKomaApp, z, type Json, type Outcome, type TaskEvent } from "@koma/protocol";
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
  assignment,
  decideOfferAction,
  delivery,
  direction,
  offerSession,
  projectMansionView,
  projectOffer,
  projectOfferState,
  readOfferAction,
  type OfferSession,
} from "./offer";
import { projectAbyssaVfs, type ActiveSceneScope } from "./vfs";
import { displayReading, offerWriter, validatePerformance } from "./writer";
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
};
const wire = (value: unknown): Json => JSON.parse(JSON.stringify(value));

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

function eligibleOffer(state: State, payload: Json) {
  if (!state.game || state.offer) throw Error("邀约不可用或已生成");
  const record = read(state.game);
  if (destination(record) !== "menu") throw Error("请先完成当前旅程");
  return projectOffer(record, payload);
}

function activeSceneScope(state: State, event?: TaskEvent): ActiveSceneScope | null {
  if (!state.game) return null;
  if (event?.action === "performOffer") {
    try {
      const scene = projectOffer(read(state.game), event.payload, { allowRead: true });
      return { eventId: scene.eventId, locationId: scene.locationId, actorIds: scene.actorIds };
    } catch {
      return null;
    }
  }
  if (state.offerSession && !state.offerSession.paused) {
    return {
      eventId: state.offerSession.eventId,
      locationId: state.offerSession.locationId,
      actorIds: state.offerSession.actorIds,
    };
  }
  return null;
}

function view({ game, dice, offer, offerSession: session }: State) {
  if (!game) return { record: null, dice: null, route: "title" as const };
  const record = read(game);
  if (offer) {
    const event = record.airpDirector?.events.find(e => e.id === offer.eventId);
    if (!session?.paused) {
      const scene = projectOffer(record, { eventId: offer.eventId, locationId: offer.locationId }, { allowRead: true });
      validatePerformance(offer.value, scene.actorIds);
    } else if (event) {
      validatePerformance(offer.value, session.actorIds);
    }
  }
  const { head, contentRef, schemaVersion, profileId, snapshot } = record;
  const journal = queries.memoryJournal(record);
  const memoryJournal = journal.status !== "ready" ? journal : {
    ...journal, entries: journal.entries.map(({blocks, narrative, replay, ...summary}) => ({...summary, blocks: []})),
  };
  const mansion = projectMansionView(record, offer, session);
  const commissions = directorCommissions(record);
  const offerState = offer && session ? projectOfferState(record, offer, session) : undefined;
  // UI consumers receive read models and the current gameplay snapshot only.
  return {
    route: destination(record), dice: dice ? tableView(dice) : null,
    ...(offer && { offer }),
    ...(offerState && { offerState }),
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

function handleReadOffer(state: State, payload: Json, id: string): Outcome<State> {
  if (!state.game || !state.offer || !state.offerSession) throw Error("当前没有可阅读的邀约");
  const input = readOfferAction.parse(payload);
  if (input.eventId !== state.offer.eventId || input.eventId !== state.offerSession.eventId) {
    throw Error("邀约标识不匹配");
  }
  const record = read(state.game);
  const session = state.offerSession;
  const lines = state.offer.value.lines;
  const choices = state.offer.value.choices;

  if (input.type === "pause") {
    if (session.paused) return { state, kind: "read", result: wire({ ok: true, paused: true }) };
    return {
      state: { ...state, offerSession: { ...session, paused: true } },
      kind: "commit",
      display: { label: "暂离邀约" },
      result: wire({ ok: true, paused: true }),
    };
  }
  if (input.type === "resume") {
    projectOffer(record, { eventId: state.offer.eventId, locationId: state.offer.locationId }, { allowRead: true });
    return {
      state: { ...state, offerSession: { ...session, paused: false } },
      kind: "commit",
      display: { label: "继续邀约" },
      result: wire({ ok: true, paused: false }),
    };
  }
  if (session.paused) throw Error("请先回到当前邀约再继续阅读");
  // Verify the offer is still reachable at the current clock and location.
  projectOffer(record, { eventId: state.offer.eventId, locationId: state.offer.locationId }, { allowRead: true });
  const event = record.airpDirector!.events.find(e => e.id === session.eventId)!;
  const alreadyRead = event.readSceneIds.includes(session.sceneId);

  if (input.type === "attitude") {
    if (alreadyRead || session.cursor !== lines.length - 1 || session.attitude !== undefined) {
      throw Error("当前不在回应态度选择阶段");
    }
    const text = choices[input.index];
    if (!text) throw Error("未知的回应态度");
    return {
      state: { ...state, offerSession: { ...session, attitude: input.index } },
      kind: "commit",
      display: { label: "回应态度" },
      result: wire({ ok: true, attitude: input.index, text }),
    };
  }

  // input.type === "advance"
  if (alreadyRead || input.cursor !== session.cursor || input.cursor >= lines.length) {
    throw Error("阅读游标无效或已读完");
  }
  const nextCursor = session.cursor + 1;
  if (nextCursor < lines.length) {
    return {
      state: { ...state, offerSession: { ...session, cursor: nextCursor } },
      kind: "commit",
      display: { label: "阅读对白" },
      result: wire({ ok: true, cursor: nextCursor, readComplete: false }),
    };
  }

  // Final line completion requires an explicit non-binding attitude pick first, then commits D5 stage-read proof.
  if (choices.length && session.attitude === undefined) {
    throw Error("请先选择回应态度再完成本段阅读");
  }
  const attitude = session.attitude === undefined ? undefined : { index: session.attitude, text: choices[session.attitude] };
  const { candidate, receipt } = reduceDirector(record, {
    type: "airp-director-stage-read",
    eventId: session.eventId,
    sceneId: session.sceneId,
    floorId: session.floorId,
    locationId: session.locationId,
    actorIds: session.actorIds,
    lines,
    ...(attitude ? { attitude } : {}),
  }, id);
  return {
    state: { ...state, game: pack(candidate), offerSession: { ...session, cursor: lines.length } },
    kind: "commit",
    display: { label: "完成邀约阅读" },
    result: wire({ ok: true, receipt, readComplete: true }),
  };
}

function handleDecideOffer(state: State, payload: Json, id: string): Outcome<State> {
  if (!state.game) throw Error("尚未开始旅程");
  const input = decideOfferAction.parse(payload);
  const record = read(state.game);
  if (destination(record) !== "menu") throw Error("请先完成当前旅程");
  if (!state.offer || state.offer.eventId !== input.eventId) throw Error("当前没有等待表态的该邀约");
  if (state.offerSession?.paused) throw Error("请先回到邀约界面再做出决定");

  // Validate reachability (and for accept/decline, D5 requireRead independently enforces readSceneIds!).
  const scene = projectOffer(record, { eventId: state.offer.eventId, locationId: state.offer.locationId }, { allowRead: true });
  const command = input.decision === "accept"
    ? { type: "airp-director-choose", eventId: input.eventId, choiceId: input.choiceId }
    : input.decision === "defer"
      ? { type: "airp-director-defer", eventId: input.eventId }
      : { type: "airp-director-decline", eventId: input.eventId };
  const { candidate, receipt } = reduceDirector(record, command, id);
  const label = input.decision === "accept" ? `接受邀约 · ${scene.title}`
    : input.decision === "defer" ? `暂缓邀约 · ${scene.title}`
    : `婉拒邀约 · ${scene.title}`;
  // Atomically clear pending offer & session in the same commit as the D5 decision.
  return {
    state: { game: pack(candidate), dice: state.dice },
    kind: "commit",
    display: { label },
    result: wire({ ok: true, receipt, decision: input.decision }),
  };
}

function transition(state: State, action: string, payload: Json, floorId: string | undefined, id: string): Outcome<State> {
  if (action === "commitDayPlan") {
    if (!state.game || (state.offer && !state.offerSession?.paused)) throw Error("当前无法提交日度安排");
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
  if (action === "deliverOffer") {
    const offer = delivery.parse(payload);
    const scene = eligibleOffer(state, { eventId: offer.eventId, locationId: offer.locationId });
    validatePerformance(offer.value, scene.actorIds);
    const session: OfferSession = {
      eventId: offer.eventId,
      sceneId: scene.sceneId,
      floorId: floorId ?? `floor:${id}`,
      locationId: offer.locationId,
      actorIds: scene.actorIds,
      cursor: 0,
      paused: false,
    };
    // Delivery is a Stage floor. Reading, accepting and rewards are separate D5 facts.
    return {
      state: { ...state, offer, offerSession: session },
      kind: "commit",
      display: { label: scene.title },
      result: { ok: true },
    };
  }
  if (action === "readOffer") return handleReadOffer(state, payload, id);
  if (action === "decideOffer") return handleDecideOffer(state, payload, id);

  // An unpaused pending offer blocks ordinary play/dice until paused or decided.
  if (state.offer && !state.offerSession?.paused && action !== "start") {
    throw Error("当前邀约正在等待玩家回应");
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
  // Keep a paused offer only if the underlying event is still offered; drop if expired/reset.
  const keepPausedOffer = !starting && state.offer && state.offerSession?.paused
    && candidate.airpDirector?.events.some(e => e.id === state.offer!.eventId && e.status === "offered");
  return {
    state: {
      game: pack(candidate),
      dice: starting ? null : state.dice,
      ...(keepPausedOffer ? { offer: state.offer, offerSession: state.offerSession } : {}),
    },
    result: wire({ ok: true, receipt }),
    kind: starting && state.game ? "reset" : "commit",
    display: { label: starting ? "新旅程" : command.type },
  };
}

export const extension = defineKomaApp<State>({
  appId: "abyssa", state: stateSchema, initial: () => ({ game: null, dice: null }),
  saveSlots,
  floorActions: ["deliverOffer"],
  stateOnlyActions: ["play", "dice", "readOffer"],
  requiresModels: ["planDay", "performOffer"],
  internalActions: ["commitDayPlan", "deliverOffer"],
  publicActivity: {
    actions: ["planDay", "performOffer"],
    agent: "director",
    tools: { inspect_state: "inspecting", propose_day_plan: "planning", run_writer: "writing" },
  },
  agent: {
    skill,
    tools: {
      propose_day_plan: {
        description: "提交当日洋馆日程结构化提案，经规则校验后原子写入今日安排。",
        schema: dayPlanToolSchema,
        execute(state, input, event) {
          if (!state.game) throw Error("尚未开始旅程");
          const record = read(state.game);
          if (destination(record) !== "menu") throw Error("请先完成当前旅程");
          if (state.offer && !state.offerSession?.paused) throw Error("当前邀约正在等待玩家回应");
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
    },
    writerSchema: assignment,
    stateVfs(state, event) {
      if (!state.game) return [];
      const record = read(state.game);
      return projectAbyssaVfs(record, activeSceneScope(state, event));
    },
    dispatch(state, event) {
      if (event.action === "deliverOffer" || event.action === "commitDayPlan") {
        throw Error("内部动作不可由客户端直接提交");
      }
      if (event.action === "planDay") {
        planDayRequest.parse(event.payload);
        if (!state.game) throw Error("尚未开始旅程");
        const record = read(state.game);
        if (destination(record) !== "menu") throw Error("请先完成当前旅程");
        assertCanPlanToday(record, !!state.offer && !state.offerSession?.paused);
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
      if (event.action !== "performOffer") return {lane: "reducer"};
      const scene = eligibleOffer(state, event.payload);
      return {lane: "agent", task: "演出当前洋馆邀约，等待玩家回应", tools: ["run_writer"],
        sampleId: scene.cardId, stopAfter: "run_writer", maxSteps: 1};
    },
    projectContext(state, event) {
      if (event.action === "planDay") {
        if (!state.game) throw Error("尚未开始旅程");
        return wire(projectDailyContext(read(state.game)));
      }
      return wire(eligibleOffer(state, event.payload));
    },
    projectWriter(state, event, call, catalog) {
      const {brief} = assignment.parse(call);
      const scene = eligibleOffer(state, event.payload);
      const vfs = state.game
        ? projectAbyssaVfs(read(state.game), { eventId: scene.eventId, locationId: scene.locationId, actorIds: scene.actorIds })
        : [];
      return offerWriter(scene, direction[brief.focus], catalog ?? [], vfs);
    },
    displayReading,
    projectPerformance(value) {
      return {lines: delivery.shape.value.parse(value).lines};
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
  apply(state, action, payload, floor, _prepared, id) {
    if (!id) throw Error("缺少请求标识");
    try { return transition(state, action, payload, floor, id); }
    catch (error) {
      if (!(error instanceof DataValidationError)) throw error;
      const problem = applicationError(error);
      return { state, kind: "read", result: wire({ ok: false, error: problem }) };
    }
  },
});
