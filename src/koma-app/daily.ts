import { z, type Json, type LoreCatalog, type ToolRejection } from "@koma/protocol";
import { additionalMeetingRooms } from "../content/gameplay/airp-director/meeting-rooms";
import { medicineObjective } from "../game-application/airp-director/chapter";
import { medicineReward } from "../game-core/session";
import { HOUSEHOLD_RESIDENT_CAST } from "../content/gameplay/airp-director/residents";
import {
  DataValidationError,
  demoRoom,
  invalid,
  type DirectorCard,
  type DirectorPlanProposal,
  type DirectorThemeReview,
  DIRECTOR_LIMITS,
} from "../game-core/contracts";
import {
  airpPhaseIndex,
  canScheduleEvent,
  directorActorLocation,
  directorDay,
  directorHash,
  validateDirectorPlan,
} from "../game-core/session";
import type { D5GameRecord } from "../game-application";
import { chapterProgress, ordinaryExpeditionAvailable } from "../game-core/session/ordinary-expeditions";
import { patrolItemLabel } from "../game-application/airp-director/commissions";
import type { DirectorPlanningContext } from "../game-application/airp-director/contracts";
import { airpEligible } from "../game-application/versions/airp-boundary";
import { projectDirectorContext } from "../game-application/airp-director/context";
import { directorActorNames } from "../game-application/airp-director/scene";
import { storyHorizon } from "./story-horizon";
import { withResidentCapabilities } from "../game-application/airp-director/residents";
import { pendingHomeBoundary } from "../game-application/airp-game/home";
import { catalog } from "./catalog";
import { primaryBook } from "./lore";

const choiceSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1).max(300),
  intent: z.string().min(1).max(2000),
});

const patrolSchema = z.strictObject({
  kind: z.literal("patrol"),
  objectiveId: z.string().min(1),
  id: z.string().min(1),
  actorId: z.string().min(1),
  locationId: z.string().min(1),
  intent: z.string().min(1).max(8000),
  choices: z.array(choiceSchema).length(1),
});

const cardSchema = z.strictObject({
  version: z.literal(1),
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  tier: z.literal("ripple"),
  form: z.enum(["sortie", "vignette"]),
  giverId: z.string().min(1),
  actorIds: z.array(z.string().min(1)).min(1).max(DIRECTOR_LIMITS.actors),
  locationId: z.string().min(1),
  themeKey: z.string().min(1),
  themeDescription: z.string().min(1).max(8000),
  objectIds: z.array(z.string().min(1)).max(16),
  synopsis: z.string().min(1).max(8000),
  motivation: z.string().min(1).max(8000),
  load: z.enum(["focus", "light"]),
  volatility: z.enum(["inert", "consequential"]),
  offerPhases: z.union([z.literal(4), z.literal(8)]),
  repeat: z.enum(["once", "after-cooldown"]),
  choices: z.array(choiceSchema).min(1).max(DIRECTOR_LIMITS.choices),
  actions: z.array(patrolSchema).max(1),
  scenes: z.strictObject({
    offer: z.string().min(1).max(8000),
    acceptance: z.string().min(1).max(8000),
    result: z.string().min(1).max(8000),
    declined: z.string().min(1).max(8000),
  }),
  aftermath: z.strictObject({
    intent: z.string().min(1).max(8000),
    actorIds: z.array(z.string().min(1)).min(1).max(DIRECTOR_LIMITS.actors),
  }).nullable(),
});

// Ergonomic tool schema for GM-authored free cards: boilerplate fields default server-side
// before canonical validation and D5 commit.
const freeCardInputSchema = z.strictObject({
  version: z.literal(1).optional(),
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  tier: z.literal("ripple").optional(),
  form: z.enum(["sortie", "vignette"]),
  giverId: z.string().min(1),
  actorIds: z.array(z.string().min(1)).min(1).max(DIRECTOR_LIMITS.actors),
  locationId: z.string().min(1),
  themeKey: z.string().min(1),
  themeDescription: z.string().min(1).max(8000),
  objectIds: z.array(z.string().min(1)).max(16).optional(),
  synopsis: z.string().min(1).max(8000),
  motivation: z.string().min(1).max(8000),
  load: z.enum(["focus", "light"]),
  volatility: z.enum(["inert", "consequential"]).optional(),
  offerPhases: z.union([z.literal(4), z.literal(8)]).optional(),
  repeat: z.enum(["once", "after-cooldown"]).optional(),
  choices: z.array(choiceSchema).min(1).max(DIRECTOR_LIMITS.choices).optional(),
  actions: z.array(patrolSchema).max(1).optional(),
  scenes: z.strictObject({
    offer: z.string().min(1).max(8000).optional(),
    acceptance: z.string().min(1).max(8000).optional(),
    result: z.string().min(1).max(8000).optional(),
    declined: z.string().min(1).max(8000).optional(),
  }).optional(),
  aftermath: z.strictObject({
    intent: z.string().min(1).max(8000),
    actorIds: z.array(z.string().min(1)).min(1).max(DIRECTOR_LIMITS.actors),
  }).nullable().optional(),
});

const entrySchema = z.strictObject({
  id: z.string().min(1),
  fromPhase: z.int().nonnegative(),
  throughPhase: z.int().nonnegative(),
  basisIds: z.array(z.string().min(1)).min(1).max(64),
  source: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("fixed"), definitionId: z.string().min(1) }),
    z.strictObject({ kind: z.literal("free"), card: cardSchema }),
    z.strictObject({ kind: z.literal("followup"), parentId: z.string().min(1) }),
    z.strictObject({ kind: z.literal("reserve"), eventId: z.string().min(1) }),
  ]),
});

const toolEntrySchema = z.strictObject({
  id: z.string().min(1),
  fromPhase: z.int().nonnegative(),
  throughPhase: z.int().nonnegative(),
  basisIds: z.array(z.string().min(1)).min(1).max(64),
  source: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("fixed"), definitionId: z.string().min(1) }),
    z.strictObject({ kind: z.literal("free"), card: freeCardInputSchema }),
    z.strictObject({ kind: z.literal("followup"), parentId: z.string().min(1) }),
    z.strictObject({ kind: z.literal("reserve"), eventId: z.string().min(1) }),
  ]),
});

const dayAtmosphere = {
  scheduleOverrides: z.array(z.strictObject({
    actorId: z.string().min(1),
    slot: z.enum(["dawn", "day", "dusk", "night"]),
    locationId: z.string().min(1),
  })).max(24).optional().describe("仅微调空闲角色的剩余时段。参演者自动到场，无需重复填。"),
  morningNote: z.string().trim().min(1).max(80).optional().describe("可公开的一句今日氛围，约 20～40 字，不透露未发布的角色、地点、剧情或后台信息"),
};

export const dayPlanProposalSchema = z.strictObject({
  version: z.literal(1),
  ...dayAtmosphere,
  day: z.int().positive(),
  reason: z.string().min(1).max(8000),
  focus: z.strictObject({
    kind: z.enum(["existing", "story", "new"]),
    id: z.string().min(1),
  }).nullable(),
  entries: z.array(entrySchema).max(DIRECTOR_LIMITS.dailyNew),
});

const dayPlanToolProposalSchema = z.strictObject({
  version: z.literal(1).optional(),
  ...dayAtmosphere,
  day: z.int().positive(),
  reason: z.string().min(1).max(8000),
  focus: z.strictObject({
    kind: z.enum(["existing", "story", "new"]),
    id: z.string().min(1),
  }).nullable(),
  entries: z.array(toolEntrySchema).max(DIRECTOR_LIMITS.dailyNew),
});

export const dayThemeReviewSchema = z.strictObject({
  version: z.literal(1),
  planHash: z.string().regex(/^[a-f0-9]{64}$/),
  decisions: z.array(z.strictObject({
    entryId: z.string().min(1),
    verdict: z.enum(["new", "same", "uncertain"]),
    matchedSourceIds: z.array(z.string().min(1)).max(64),
    reason: z.string().min(1).max(8000),
  })).max(DIRECTOR_LIMITS.dailyNew),
});

const dayThemeReviewToolSchema = z.strictObject({
  version: z.literal(1).optional(),
  // Optional for live LLM calls: server derives directorHash(normalizedProposal) when omitted.
  planHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  decisions: z.array(z.strictObject({
    entryId: z.string().min(1),
    verdict: z.enum(["new", "same", "uncertain"]).describe(
      "对照 daily.playedLedger 与 daily.blockedThemes 核查核心母题与标志意象是否重复，不以换 themeKey 或标题过关",
    ),
    matchedSourceIds: z.array(z.string().min(1)).max(64).default([]),
    reason: z.string().min(1).max(8000).describe("简述本场核心母题与既有台账的实质差异"),
  })).max(DIRECTOR_LIMITS.dailyNew),
});

// Keys intentionally sort alphabetically (audit -> cut -> dynamics -> pacing) and top-level
// `blueprint` sorts before `proposal`/`review`, ensuring autoregressive models think BEFORE committing.
const dailyBlueprintSchema = z.strictObject({
  audit: z.string().trim().min(1).max(450).describe(
    "扫 daily.playedLedger 与 blockedThemes 避重，盘点近期出场、未了线索与人数配置（单人 1对1 与多人平等，仅按主题需要排多人）",
  ),
  cut: z.string().trim().min(1).max(450).describe(
    "写出 1 个最容易撞前日母题、流于无事过场或强塞闲人的草案并明确否掉",
  ),
  dynamics: z.string().trim().min(1).max(480).describe(
    "定本场戏核：写清今日变化钩子、在场者真正在意的事，以及凯尔的客观入场处境（单小事，当前房间原地演完，仅用 vignette 或 sortie）",
  ),
  pacing: z.string().trim().min(1).max(400).describe(
    "核对时段错落、单／多人与地点轮换、领地边界及程序事实底线",
  ),
});

export const dayPlanToolSchema = z.strictObject({
  blueprint: dailyBlueprintSchema.describe(
    "先填此导演构思蓝图（仅后台与审计可见，提交前自动剥离不入存档），再填下方 proposal 与 review",
  ),
  proposal: dayPlanToolProposalSchema,
  review: dayThemeReviewToolSchema.optional(),
});

export const commitDayPlanSchema = z.strictObject({
  planId: z.string().min(1),
  proposal: dayPlanProposalSchema,
  review: dayThemeReviewSchema.optional(),
});

export const planDayRequest = z.strictObject({attemptId: z.string().min(1).optional()});

const weatherTypes = ["clear", "cloudy", "overcast", "rain"] as const;
export function dailyWeather(record: D5GameRecord) {
  const seed = directorHash([record.head.saveId, record.snapshot.campaign.clock.day]);
  return weatherTypes[Number.parseInt(seed.slice(0, 8), 16) % weatherTypes.length];
}

function normalizeFreeCard(raw: z.infer<typeof freeCardInputSchema>): DirectorCard {
  const actorIds = [...new Set([raw.giverId, ...raw.actorIds])].filter(id => id !== "kael");
  const aftermath = raw.aftermath && raw.aftermath.actorIds.length
    ? {
      intent: raw.aftermath.intent,
      actorIds: [...new Set(raw.aftermath.actorIds.filter(id => actorIds.includes(id)))],
    }
    : null;
  const resolvedAftermath = aftermath && aftermath.actorIds.length ? aftermath : null;
  // In D5 parseDirectorCard, volatility and offerPhases are strictly coupled to aftermath presence:
  // consequential <-> aftermath !== null <-> offerPhases === 4; inert <-> aftermath === null <-> offerPhases === 8.
  const volatility = resolvedAftermath ? "consequential" : "inert";
  const offerPhases = resolvedAftermath ? 4 : 8;
  const defaultChoiceLabel = raw.form === "vignette" ? "结束这段日常" : "接下这件事";
  const choices = raw.choices ?? [{
    id: "participate",
    label: defaultChoiceLabel,
    intent: "玩家明确回应此事，仅确认当下态度。",
  }];
  return {
    version: 1,
    id: raw.id,
    title: raw.title,
    tier: "ripple",
    form: raw.form,
    giverId: raw.giverId,
    actorIds,
    locationId: raw.locationId,
    themeKey: raw.themeKey,
    themeDescription: raw.themeDescription,
    objectIds: raw.objectIds ?? [],
    synopsis: raw.synopsis,
    motivation: raw.motivation,
    load: raw.load,
    volatility,
    offerPhases,
    repeat: raw.repeat ?? (raw.form === "sortie" ? "once" : "after-cooldown"),
    choices,
    actions: raw.actions ?? [],
    scenes: {
      offer: raw.scenes?.offer ?? raw.synopsis,
      acceptance: raw.scenes?.acceptance ?? "承接玩家刚才的选择，自然推进眼前的互动。",
      result: raw.scenes?.result ?? "顺着刚才的结果自然收尾，不重复说教。",
      declined: raw.scenes?.declined ?? "承接玩家婉拒，自然结束话题，不制造惩罚。",
    },
    aftermath: resolvedAftermath,
  };
}

// Short verbatim fields only. The GM can look up the card and its private sections by actorId.
function characterBrief(body: string) {
  return [...body.matchAll(/^    (name|identity|age|core_color): "(.+)"[ \t]*$/gm)]
    .map(([, field, value]) => `${field}：${value}`).join(" | ");
}

const DEFAULT_STARTING_COMBAT_ACTORS = ["kael", "eustice", "elora", "kororo", "norma"] as const;

// Working drafts stay in the replay catalog. New plans may reuse an authorized
// physical target without publishing the draft that originally defined it.
const content = catalog.data.airpDirector!;
function playableCard(card: DirectorCard) {
  if (card.form === "vignette") return card.actions.length === 0;
  const [action] = card.actions;
  return card.form === "sortie" && card.load === "focus" && card.actions.length === 1 &&
    action.kind === "patrol" && action.choices.length === 1;
}

const approvedCards = content.fixed.filter(f => f.authorStatus === "approved" && playableCard(f.card));
const patrolTargets = Object.entries(content.capabilities.objectives).flatMap(([objectiveId, target]) => {
  const itemLabel = patrolItemLabel(content, objectiveId);
  const owner = content.fixed.find(f => f.card.actions.some(a => a.kind === "patrol" && a.objectiveId === objectiveId));
  const room = demoRoom(catalog.data, target.routeId, target.layer, target.roomIndex);
  if (!itemLabel || !owner || room.id !== target.roomDefinitionId || room.kind === "exit") return [];
  return [{ objectiveId, ...target, itemLabel, giverId: owner.card.giverId }];
});

function dailyAdmission(record: D5GameRecord, ctx: DirectorPlanningContext) {
  const { world, budget } = ctx;
  const focusBusy = budget.focusIds.length || !canScheduleEvent(world, {form: "sortie", load: "focus"});
  const targets = focusBusy ? [] : patrolTargets.filter(target =>
    ordinaryExpeditionAvailable(catalog.data, record.snapshot.campaign, target.routeId) &&
    directorActorLocation(ctx.capabilities, world, target.giverId) !== null &&
    !(target.objectiveId === medicineObjective && record.snapshot.campaign.chapterStory?.medicine) &&
    !world.uniqueCompletedIds.includes(target.objectiveId) &&
    !world.themes.some(theme => (theme.untilPhase === null || world.phase < theme.untilPhase) &&
      theme.objectIds.some(id => target.objectIds.includes(id))));
  const reserves = world.reserves?.filter(r => world.phase >= r.availableFromPhase && playableCard(r.card) && !content.fixed.some(f =>
    f.authorStatus !== "approved" && f.card.id === r.card.id));
  return { fixed: approvedCards, world: { ...world, reserves }, targets };
}

export function validateStagePlan(record: D5GameRecord, proposal: DirectorPlanProposal, review?: DirectorThemeReview) {
  const ctx = assertCanPlanToday(record, false);
  const { fixed, world, targets } = dailyAdmission(record, ctx);
  const plan = validateDirectorPlan({ ...ctx, fixed, world, proposal, review });
  for (const { card, origin } of plan.entries) {
    if (!playableCard(card)) invalid("director.form", "日常不附行动，重点出征只登记一个巡守目标和一种执行方式");
    if (origin === "followup") continue;
    const patrol = card.actions.find(a => a.kind === "patrol");
    if (!patrol) {
      if (card.objectIds.length) invalid("director.objects", "日常不能占用巡守目标物件");
      continue;
    }
    const target = targets.find(t => t.objectiveId === patrol.objectiveId);
    if (!target || target.giverId !== card.giverId || target.giverId !== patrol.actorId ||
        target.objectIds.length !== card.objectIds.length ||
        target.objectIds.some(id => !card.objectIds.includes(id))) {
      invalid("director.objective", "请使用 daily.patrolTargets 中可接的委托人、目标与物件");
    }
  }
  return plan;
}

const MANSION_LOCATIONS = [
  ...Object.entries(additionalMeetingRooms).map(([id, name]) => ({id, name, place: "洋馆公共起居与工作区域"})),
  { id: "abyssa", name: "魔王的房间", place: "主宅二层【私密领地】：艾比希斯的私人寝室，日常多为她独处或与凯尔同处，玛丽埃塔有事时前来，队员不随意闯入" },
  { id: "terrace", name: "日光露台", place: "主宅二层外侧【公共区域】：露天海景平台，艾比希斯黄昏常在此吹风晒太阳，偶有住客碰面" },
  { id: "dining", name: "餐厅", place: "主宅一层【公共区域】：日常用餐与茶歇处，玛丽埃塔照料起居，众人偶有自然碰面" },
  { id: "maid", name: "女仆长室", place: "主宅地下一层【私人工作间】：玛丽埃塔处理全馆内务的工作间" },
  { id: "array", name: "结界核心", place: "主宅地下二层【受限重地】：维系洋馆结界运转的术式核心室，玛丽埃塔夜间巡查所在" },
  { id: "plaza", name: "小广场", place: "庭院与宿舍之间【公共区域】：开阔石阶空地，勇者小队白昼与黄昏常在此整备、闲聊或碰见玛丽埃塔" },
  { id: "greenhouse", name: "温室药圃", place: "庭院侧边【公共区域】：玻璃暖房，栽种草药与日常食材，艾洛拉白昼常在，小队同伴常来搭把手" },
  { id: "eustice", name: "尤斯缇丝的房间", place: "女子宿舍二层【私人房间】" },
  { id: "norma", name: "诺玛的房间", place: "女子宿舍二层【私人房间】" },
  { id: "elora", name: "艾洛拉的房间", place: "女子宿舍一层【私人房间】" },
  { id: "kororo", name: "柯萝萝的房间", place: "女子宿舍一层【私人房间】" },
  { id: "tibby", name: "缇比的杂货铺", place: "崖边小码头旁【公共区域】：黑店杂货铺，出售补给、古龙符与鉴宝" },
] as const;

const RESIDENT_CIRCLES: Record<string, string> = {
  abyssa: "主宅圈｜常态可与凯尔 1对1 独处；有主仆起居事由时再同场玛丽埃塔；公共区遇小队保持疏离",
  marietta: "全馆总管｜统筹结界与内务的首席女仆长，有独立 1对1 日常，按需照料魔王或小队",
  eustice: "小队圈｜可与凯尔 1对1 独处，有主题交集时搭小队同伴；对魔王保持礼貌距离",
  elora: "小队圈｜可与凯尔 1对1 独处，有主题交集时搭小队同伴；对魔王温和克制",
  kororo: "小队圈｜可与凯尔 1对1 独处，有主题交集时搭小队同伴；公共区遇魔王多各占一角",
  norma: "小队圈｜可与凯尔 1对1 独处，有主题交集时搭同伴或缇比；对魔王保持谨慎敬畏",
};

/** Content 28 exposes the six-person household cast even before the first plan commits. */
export function effectiveDirectorState(record: D5GameRecord) {
  const state = record.airpDirector;
  if (!state) return null;
  if (state.residentCast || !airpEligible(record.snapshot.campaign, catalog)) return state;
  return { ...state, residentCast: HOUSEHOLD_RESIDENT_CAST, commissionVersion: 1 as const };
}

export function effectiveDirectorContext(record: D5GameRecord) {
  const state = effectiveDirectorState(record);
  if (!state) return null;
  const campaign = record.snapshot.campaign;
  return projectDirectorContext(catalog, {...state, scheduleVersion: 2}, {
    head: record.head,
    before: campaign,
    after: campaign,
    facts: record.facts,
    retracted: record.retractedFactIds,
    group: [],
    run: record.snapshot.run?.kind === "expedition" ? record.snapshot.run.state : null,
  });
}

export function currentActorLocations(ctx: DirectorPlanningContext | null) {
  const actors = ctx?.capabilities.actorIds ?? catalog.data.airpDirector!.capabilities.actorIds;
  return Object.fromEntries(actors.map(id => [
    id, ctx ? directorActorLocation(ctx.capabilities, ctx.world, id) : null,
  ]));
}

export function canPlanToday(record: D5GameRecord, hasActiveOffer: boolean): boolean {
  const state = record.airpDirector;
  const campaign = record.snapshot.campaign;
  if (!state || hasActiveOffer || record.snapshot.run || pendingHomeBoundary(record)) return false;
  if (!airpEligible(campaign, catalog)) return false;
  if (state.reading && !state.reading.completed) return false;
  const day = directorDay(airpPhaseIndex(campaign.clock.day, campaign.clock.phase));
  return !state.days.some(d => d.day === day);
}

export function assertCanPlanToday(record: D5GameRecord, hasActiveOffer: boolean) {
  if (!canPlanToday(record, hasActiveOffer)) {
    const campaign = record.snapshot.campaign;
    const day = directorDay(airpPhaseIndex(campaign.clock.day, campaign.clock.phase));
    if (record.airpDirector?.days.some(d => d.day === day)) {
      throw Error("今日日程已安排，无需重复登记");
    }
    throw Error("当前无法安排洋馆日程");
  }
  const ctx = effectiveDirectorContext(record);
  if (!ctx) throw Error("当前档案不支持日度安排");
  return ctx;
}

// Keep the same small baseline across actions so contextDelta can reuse the anchor.
export function staticGmBaseline(record: D5GameRecord | null, loreCatalog: LoreCatalog = []) {
  const capabilities = withResidentCapabilities(
    catalog.data.airpDirector!.capabilities,
    record?.airpDirector?.residentCast ?? HOUSEHOLD_RESIDENT_CAST,
  );
  const primary = loreCatalog.find(book => book.bookId === primaryBook && book.enabled !== false);
  const entryBody = (id: string) => primary?.entries.find(e => e.id === id)?.body;
  const worldBible = entryBody("world");
  const currentSituation = entryBody("current");
  const rawEconomy = entryBody("economy");
  const economy = rawEconomy
    ? `${rawEconomy}\n\n【v2 现行台前规则】游戏机制层仅保留小队资金（G）这一种系统货币；公款拨款与设施施工已彻底移出机制与账簿（仅作世界观幕后维持洋馆日常的背景设定，不入账面、不作为日常排戏话题）。`
    : undefined;
  const protagonist = entryBody("player");
  const combatSet = new Set(record ? record.snapshot.campaign.availableCharacterIds : DEFAULT_STARTING_COMBAT_ACTORS);
  const residents = capabilities.actorIds.map(actorId => {
    const brief = characterBrief(entryBody(actorId) ?? "");
    const circle = RESIDENT_CIRCLES[actorId];
    return {
      actorId,
      name: directorActorNames[actorId] ?? actorId,
      ...(brief ? { brief } : {}),
      ...(circle ? { circle } : {}),
      combatUnlocked: combatSet.has(actorId),
      schedule: (["dawn", "day", "dusk", "night"] as const).map(slot => capabilities.locations[actorId]?.[slot] ?? null),
    };
  });
  const fixedCards = approvedCards.map(f => ({
    definitionId: f.card.id,
    title: f.card.title,
    form: f.card.form,
    load: f.card.load,
    giverId: f.card.giverId,
    actorIds: f.card.actorIds,
    locationId: f.card.locationId,
    volatility: f.card.volatility,
    offerPhases: f.card.offerPhases,
    repeat: f.card.repeat,
    themeKey: f.card.themeKey,
    objectIds: f.card.objectIds,
    synopsis: f.card.synopsis,
  }));
  return {
    lore: {
      ...(worldBible ? { worldBible } : {}),
      ...(currentSituation ? { currentSituation } : {}),
      ...(economy ? { economy } : {}),
      ...(protagonist ? { protagonist } : {}),
      locations: MANSION_LOCATIONS,
    },
    cast: {
      scheduleOrder: ["dawn", "day", "dusk", "night"] as const,
      residents,
    },
    guide: {
      limits: {
        dailyNew: DIRECTOR_LIMITS.dailyNew,
        dailyFocus: DIRECTOR_LIMITS.dailyFocus,
        dailyLight: DIRECTOR_LIMITS.dailyLight,
        offeredBacklog: DIRECTOR_LIMITS.offered,
        cooldownPhases: DIRECTOR_LIMITS.cooldownPhases,
      },
      fixedCards,
    },
  };
}

/**
 * Shared top-level GM context skeleton aligned between `projectAnchor` and every
 * action's `projectContext`.
 */
export function sharedGmContext(record: D5GameRecord, loreCatalog: LoreCatalog = [], audience: readonly string[] = []) {
  const campaign = record.snapshot.campaign;
  const phase = airpPhaseIndex(campaign.clock.day, campaign.clock.phase);
  const day = directorDay(phase);
  const actorLocations = currentActorLocations(effectiveDirectorContext(record));
  const chapter = chapterProgress(catalog.data, campaign);
  return {
    world: {
      ...(chapter && {chapter, storyHorizon: storyHorizon(record, audience)}),
      playerName: campaign.playerName ?? "凯尔",
      day,
      clock: campaign.clock,
      weather: dailyWeather(record),
      phase,
      combatActorIds: [...campaign.availableCharacterIds],
      actorLocations,
    },
    ...staticGmBaseline(record, loreCatalog),
  };
}

/** Read-only daily planning payload (paired with `sharedGmContext`). Never contains connection secrets or mock jobs. */
export function projectDailyContext(record: D5GameRecord, loreCatalog: LoreCatalog = []) {
  const ctx = assertCanPlanToday(record, false);
  const admission = dailyAdmission(record, ctx);
  const phase = ctx.world.phase;
  const day = directorDay(phase);
  const dayStart = (day - 1) * 4;
  return {
    ...sharedGmContext(record, loreCatalog),
    daily: {
      day,
      phaseRange: { min: phase, max: day * 4 - 1 },
      ...(ctx.world.requiredStoryIds.length && {requiredStoryIds: ctx.world.requiredStoryIds}),
      ...(ctx.world.quietDay && {quietDay: true}),
      phaseSlots: [
        { phase: dayStart, slot: "dawn", label: "清晨" },
        { phase: dayStart + 1, slot: "day", label: "白昼" },
        { phase: dayStart + 2, slot: "dusk", label: "黄昏" },
        { phase: dayStart + 3, slot: "night", label: "夜晚" },
      ],
      budget: ctx.budget,
      meetings: ctx.world.schedule?.meetings.filter(m => directorDay(m.phase) === day),
      patrolTargets: admission.targets.map(t => t.objectiveId === medicineObjective && record.snapshot.campaign.chapterStory
        ? {...t, motivation: "艾洛拉想找回带黄铜搭扣的空药箱，把药瓶和绷带分开放，给巡守的人随手取用。",
          reward: "归还药箱并完成交谈后，小队获得 " + medicineReward + " G。"} : t),
      plannedDays: (record.airpDirector?.days ?? []).map(d => ({ day: d.day, count: d.entryIds.length })),
      existingTasks: ctx.tasks.map(t => ({
        id: t.id,
        cardId: t.card.id,
        title: t.card.title,
        load: t.card.load,
        form: record.airpDirector?.events.some(e => e.id === t.id && e.origin === "bond") ? "bond" : t.card.form,
        status: t.status,
        role: t.role,
        giverId: t.card.giverId,
        actionPhase: t.actionPhase,
      })),
      reserves: (admission.world.reserves ?? []).map(r => ({
        eventId: r.eventId,
        cardId: r.card.id,
        title: r.card.title,
        availableFromPhase: r.availableFromPhase,
      })),
      followups: ctx.world.followups.filter(f => f.eligible && !f.consumed).map(f => ({
        parentId: f.parentId,
        title: f.card.title,
      })),
      blockedThemes: ctx.world.themes.filter(t => t.untilPhase === null || phase < t.untilPhase),
      playedLedger: (record.airpDirector?.events ?? [])
        .filter(e =>
          e.origin !== "cognition" && e.status !== "cancelled" &&
          e.status !== "reserve" &&
          (e.endedPhase === null || phase < e.endedPhase + DIRECTOR_LIMITS.cooldownPhases),
        )
        .slice(-24)
        .map(e => ({
          day: directorDay(e.fromPhase),
          title: e.card.title,
          locationId: e.card.locationId,
          actorIds: e.card.actorIds,
          themeKey: e.card.themeKey,
          themeDescription: e.card.themeDescription,
          status: e.status,
        })),
      uniqueCompletedIds: ctx.world.uniqueCompletedIds,
      availableSources: [
        ...ctx.facts.slice(-8).map(f => ({ id: f.id, phase: f.phase, text: f.text })),
        ...ctx.memories.filter(m => !/^(?:memory|player):.*:t\d+$/u.test(m.id)).slice(-12)
          .map(m => ({ id: m.id, phase: m.phase, knownBy: m.knownBy, text: m.text })),
      ],
    },
  };
}

export function validateDailyToolInput(record: D5GameRecord, raw: unknown): {
  proposal: DirectorPlanProposal;
  review?: DirectorThemeReview;
  entryCount: number;
} | ToolRejection {
  const parsed = dayPlanToolSchema.parse(raw);
  const followups = effectiveDirectorContext(record)?.world.followups.filter(f => f.eligible && !f.consumed) ?? [];
  const proposal: DirectorPlanProposal = {
    version: 1,
    day: parsed.proposal.day,
    reason: parsed.proposal.reason,
    focus: parsed.proposal.focus,
    ...(parsed.proposal.scheduleOverrides && {scheduleOverrides: parsed.proposal.scheduleOverrides}),
    ...(parsed.proposal.morningNote && {morningNote: parsed.proposal.morningNote}),
    entries: parsed.proposal.entries.map(entry => {
      const source = entry.source;
      if (source.kind === "followup") {
        const matches = followups.filter(f => source.parentId === "followup:" + f.card.giverId);
        if (matches.length === 1) {
          const {parentId} = matches[0];
          return {...entry, source: {...source, parentId}, basisIds: entry.basisIds.map(id => id === source.parentId ? "resolved:" + parentId : id)};
        }
      }
      return {...entry, source: source.kind === "free"
        ? {kind: "free" as const, card: normalizeFreeCard(source.card)}
        : source};
    }),
  };
  const review: DirectorThemeReview | undefined = parsed.review
    ? {
      version: 1,
      planHash: parsed.review.planHash ?? directorHash(proposal),
      decisions: parsed.review.decisions.map(d => ({
        entryId: d.entryId,
        verdict: d.verdict,
        matchedSourceIds: d.matchedSourceIds ?? [],
        reason: d.reason,
      })),
    }
    : undefined;
  try {
    const accepted = validateStagePlan(record, proposal, review);
    return {
      proposal: accepted.proposal,
      ...(accepted.review ? { review: accepted.review } : {}),
      entryCount: accepted.entries.length,
    };
  } catch (error) {
    if (error instanceof DataValidationError) {
      return {
        rejected: {
          code: error.code,
          path: error.path,
          message: (`日程提案未通过规则校验（${error.path}）：${error.message}。请一次修正后重交完整提案。`).slice(0, 512),
        },
      };
    }
    throw error;
  }
}

const sampleTarget = patrolTargets.find(t => t.objectiveId === "ripple.elora.old-medicine-case")!;
export const dailyModelSamples: Record<string, { tool: string; input: Record<string, Json> }> = {
  "plan-day:1": catalog.ref.contentVersion === 31 ? {
    tool: "propose_day_plan",
    input: {
      blueprint: {audit: "小队整备中。", cut: "巡守尚未开放。", dynamics: "按平常作息。", pacing: "留白。"},
      proposal: {version: 1, day: 1, reason: "留给小队整备。", focus: null, entries: []},
    },
  } : {
    tool: "propose_day_plan",
    input: {
      blueprint: {
        audit: "第 1 日刚返馆，无既有挂起事务；小队整备期艾洛拉需要分格硬木药箱装药瓶，符合后勤日常逻辑。",
        cut: "毙掉强行让队员在餐厅因串账吵架或乱塞杂物制造低级矛盾的废案，改走合乎角色专业素养的自然切口。",
        dynamics: "艾洛拉因旧布袋无隔层容易压碎药瓶，在广场整理物资时顺手向老战友凯尔打听旧庄园是否留有空木药箱，动机具体合理、不勉强不降智。",
        pacing: "黄昏单场切入、清晨白昼留白，未越程序与事实底线。",
      },
      proposal: {
        version: 1,
        day: 1,
        reason: "第一日黄昏在广场开放艾洛拉关于旧药箱的委托邀约。",
        focus: { kind: "new", id: "entry-elora-medicine" },
        entries: [{
          id: "entry-elora-medicine",
          fromPhase: 2,
          throughPhase: 3,
          basisIds: ["opening:return"],
          source: { kind: "free", card: {
            id: "plaza-medicine", title: "旧药箱的搭扣", form: "sortie", load: "focus",
            giverId: sampleTarget.giverId, actorIds: [sampleTarget.giverId], locationId: "plaza",
            themeKey: "plaza.medicine", themeDescription: "巡守时带回空药箱",
            synopsis: "艾洛拉收拾绷带时想起旧庄园里那只空药箱。", motivation: "分开放置手边的绷带。",
            objectIds: sampleTarget.objectIds,
            actions: [{
              id: "patrol", kind: "patrol", objectiveId: sampleTarget.objectiveId,
              actorId: sampleTarget.giverId, locationId: "plaza", intent: "巡守时取回空药箱",
              choices: [{ id: "patrol", label: "巡守时留意药箱", intent: "登记巡守目标" }],
            }],
          } },
        }],
      },
      review: { decisions: [{ entryId: "entry-elora-medicine", verdict: "new", reason: "首次登记这个目标" }] },
    },
  },
  "plan-day:3:followup": {
    tool: "propose_day_plan",
    input: {
      blueprint: {audit: "已交付并确认结果。", cut: "避免重发委托。", dynamics: "承接药箱的使用。", pacing: "黄昏在广场碰面。"},
      proposal: {version: 1, day: 3, reason: "承接已完成的委托。", focus: null, entries: [{
        id: "medicine-followup", fromPhase: 10, throughPhase: 10, basisIds: ["followup:elora"],
        source: {kind: "followup", parentId: "followup:elora"},
      }]},
    },
  },
  "plan-day:3": {
    tool: "propose_day_plan",
    input: {
      blueprint: {audit: "仍有未完事项。", cut: "避免重发委托。", dynamics: "留给玩家决定。", pacing: "留白。"},
      proposal: {version: 1, day: 3, reason: "留待玩家处理。", focus: null, entries: []},
    },
  },
  "plan-day:2": {
    tool: "propose_day_plan",
    input: {
      blueprint: {
        audit: "次日已有未完重点事务，且前一日刚排过场次，无须强行堆砌新事件。",
        cut: "毙掉为填满每日额度而硬凑的琐碎杂活小景。",
        dynamics: "众人各自按洋馆步调过日子，不硬凑多余场次。",
        pacing: "全天留白，符合每日预算与节奏。",
      },
      proposal: {
        version: 1,
        day: 2,
        reason: "次日留白，延续既有事务而不新增额外重点事件。",
        morningNote: "炉火烧得正旺，桌上新烤的面包还留着一点热气。",
        scheduleOverrides: [{actorId: "abyssa", slot: "dawn", locationId: "hall"}],
        focus: null,
        entries: [],
      },
    },
  },
};
