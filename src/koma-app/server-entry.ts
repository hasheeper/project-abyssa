import { pack, unpack, type StoredGame } from "./checkpoint";
import { playDice, tableSchema, tableView } from "../apps/dice/hosted-game";
import { defineKomaApp, z, type Json, type Outcome } from "@koma/protocol";
import { currentGamePlan } from "../game-application/airp-game/projection";
import { canonicalJson, sha256, DataValidationError } from "../game-core/contracts";
import { applicationError, type D5GameRecord, type D5Request } from "../game-application";
import { initialD5Record } from "../game-application/versions/d5-foundation";
import { createD5Reducer } from "../game-application/versions/d5-service";
import { parseD5Request } from "../game-application/versions/d5-parse";
import { createCatalogRegistry } from "../game-runtime/catalogs";
import { ESTATE_AIRP_CATALOG as catalog } from "../game-runtime/estate-context";
import { createVersionedQueries } from "../game-runtime/versioned-views";
import { savePresentation } from "../game-runtime/save-presentation";
import { assignment, delivery, direction, projectOffer } from "./offer";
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

function eligibleOffer(state: State, payload: Json) {
  if (!state.game || state.offer) throw Error("邀约不可用或已生成");
  const record = read(state.game);
  if (destination(record) !== "menu") throw Error("请先完成当前旅程");
  return projectOffer(record, payload);
}

function view({ game, dice, offer }: State) {
  if (!game) return { record: null, dice: null, route: "title" as const };
  const record = read(game);
  if (offer) {
    const scene = projectOffer(record, {eventId: offer.eventId, locationId: offer.locationId});
    validatePerformance(offer.value, scene.actorIds);
  }
  const { head, contentRef, schemaVersion, profileId, snapshot } = record;
  const journal = queries.memoryJournal(record);
  const memoryJournal = journal.status !== "ready" ? journal : {
    ...journal, entries: journal.entries.map(({blocks, narrative, replay, ...summary}) => ({...summary, blocks: []})),
  };
  // UI consumers receive read models and the current gameplay snapshot only.
  return {
    route: destination(record), dice: dice ? tableView(dice) : null, ...(offer && {offer}),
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

function transition(state: State, action: string, payload: Json, id: string): Outcome<State> {
  if (action === "deliverOffer") {
    const offer = delivery.parse(payload);
    const scene = eligibleOffer(state, {eventId: offer.eventId, locationId: offer.locationId});
    validatePerformance(offer.value, scene.actorIds);
    // Delivery is a Stage floor. Reading, accepting and rewards are separate D5 facts.
    return {state: {...state, offer}, kind: "commit", display: {label: scene.title}, result: {ok: true}};
  }
  if (state.offer && action !== "start") throw Error("当前邀约正在等待玩家回应");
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
  return {
    state: { game: pack(candidate), dice: starting ? null : state.dice }, result: wire({ ok: true, receipt }),
    kind: starting && state.game ? "reset" : "commit",
    display: { label: starting ? "新旅程" : command.type },
  };
}

export const extension = defineKomaApp<State>({
  appId: "abyssa", state: stateSchema, initial: () => ({ game: null, dice: null }),
  saveSlots,
  stateOnlyActions: ["play", "dice"],
  requiresModels: ["performOffer"],
  internalActions: ["deliverOffer"],
  agent: {
    skill,
    tools: {},
    writerSchema: assignment,
    dispatch(state, event) {
      if (event.action === "deliverOffer") throw Error("演出只能由 Writer 交付");
      if (event.action !== "performOffer") return {lane: "reducer"};
      const scene = eligibleOffer(state, event.payload);
      return {lane: "agent", task: "演出当前洋馆邀约，等待玩家回应", tools: ["run_writer"],
        sampleId: scene.cardId, stopAfter: "run_writer", maxSteps: 1};
    },
    projectContext(state, event) {
      return wire(eligibleOffer(state, event.payload));
    },
    projectWriter(state, event, call, catalog) {
      const {brief} = assignment.parse(call);
      return offerWriter(eligibleOffer(state, event.payload), direction[brief.focus], catalog ?? []);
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
  apply(state, action, payload, _floor, _prepared, id) {
    if (!id) throw Error("缺少请求标识");
    try { return transition(state, action, payload, id); }
    catch (error) {
      if (!(error instanceof DataValidationError)) throw error;
      const problem = applicationError(error);
      return { state, kind: "read", result: wire({ ok: false, error: problem }) };
    }
  },
});
