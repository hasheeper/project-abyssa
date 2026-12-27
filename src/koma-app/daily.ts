import { z, type Json } from "@koma/protocol";
import { HOUSEHOLD_RESIDENT_CAST } from "../content/gameplay/airp-director/residents";
import {
  type DirectorPlanProposal,
  type DirectorThemeReview,
  DIRECTOR_LIMITS,
} from "../game-core/contracts";
import {
  airpPhaseIndex,
  directorActorLocation,
  directorDay,
  validateDirectorPlan,
} from "../game-core/session";
import type { D5GameRecord } from "../game-application";
import { airpEligible } from "../game-application/versions/airp-boundary";
import { projectDirectorContext } from "../game-application/airp-director/context";
import { directorActorNames } from "../game-application/airp-director/scene";
import { withResidentCapabilities } from "../game-application/airp-director/residents";
import { pendingHomeBoundary } from "../game-application/airp-game/home";
import { ESTATE_AIRP_CATALOG as catalog } from "../game-runtime/estate-context";

const choiceSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1).max(300),
  intent: z.string().min(1).max(2000),
});

const actionCommon = {
  id: z.string().min(1),
  actorId: z.string().min(1),
  locationId: z.string().min(1),
  intent: z.string().min(1).max(8000),
  choices: z.array(choiceSchema).min(1).max(DIRECTOR_LIMITS.choices),
};

const actionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...actionCommon, kind: z.literal("talk") }),
  z.strictObject({ ...actionCommon, kind: z.literal("do") }),
  z.strictObject({ ...actionCommon, kind: z.literal("patrol"), objectiveId: z.string().min(1) }),
  z.strictObject({ ...actionCommon, kind: z.literal("wait"), phases: z.int().min(1).max(8) }),
]);

const cardSchema = z.strictObject({
  version: z.literal(1),
  id: z.string().min(1),
  title: z.string().min(1).max(200),
  tier: z.literal("ripple"),
  form: z.enum(["sortie", "liaison", "household", "vignette"]),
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
  actions: z.array(actionSchema).max(DIRECTOR_LIMITS.actions),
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

export const dayPlanProposalSchema = z.strictObject({
  version: z.literal(1),
  day: z.int().positive(),
  reason: z.string().min(1).max(8000),
  focus: z.strictObject({
    kind: z.enum(["existing", "story", "new"]),
    id: z.string().min(1),
  }).nullable(),
  entries: z.array(entrySchema).max(DIRECTOR_LIMITS.dailyNew),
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

export const dayPlanToolSchema = z.strictObject({
  proposal: dayPlanProposalSchema,
  review: dayThemeReviewSchema.optional(),
});

export const commitDayPlanSchema = z.strictObject({
  planId: z.string().min(1),
  proposal: dayPlanProposalSchema,
  review: dayThemeReviewSchema.optional(),
});

export const planDayRequest = z.strictObject({});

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
  return projectDirectorContext(catalog, state, {
    head: record.head,
    before: campaign,
    after: campaign,
    facts: record.facts,
    retracted: record.retractedFactIds,
    group: [],
    run: record.snapshot.run?.kind === "expedition" ? record.snapshot.run.state : null,
  });
}

export function canPlanToday(record: D5GameRecord, hasActiveOffer: boolean): boolean {
  const state = record.airpDirector;
  const campaign = record.snapshot.campaign;
  if (!state || hasActiveOffer || record.snapshot.run || pendingHomeBoundary(record)) return false;
  if (!airpEligible(campaign, catalog)) return false;
  if (state.reading && !state.reading.paused && !state.reading.completed) return false;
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

/** Read-only daily planning input for GM. Never contains connection secrets or mock jobs. */
export function projectDailyContext(record: D5GameRecord) {
  const ctx = assertCanPlanToday(record, false);
  const campaign = record.snapshot.campaign;
  const phase = ctx.world.phase;
  const day = directorDay(phase);
  const capabilities = withResidentCapabilities(
    catalog.data.airpDirector!.capabilities,
    record.airpDirector?.residentCast ?? HOUSEHOLD_RESIDENT_CAST,
  );
  const combatSet = new Set(campaign.availableCharacterIds);
  const actorPresence = capabilities.actorIds.map(actorId => ({
    actorId,
    name: directorActorNames[actorId] ?? actorId,
    combatUnlocked: combatSet.has(actorId),
    currentLocationId: directorActorLocation(capabilities, ctx.world, actorId, phase),
    schedule: capabilities.locations[actorId] ?? null,
  }));
  const fixedCards = ctx.fixed.map(f => ({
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
    day,
    clock: campaign.clock,
    phase,
    phaseRange: { min: phase, max: day * 4 - 1 },
    playerName: ctx.playerName,
    limits: {
      dailyNew: DIRECTOR_LIMITS.dailyNew,
      dailyFocus: DIRECTOR_LIMITS.dailyFocus,
      dailyLight: DIRECTOR_LIMITS.dailyLight,
      offeredBacklog: DIRECTOR_LIMITS.offered,
      cooldownPhases: DIRECTOR_LIMITS.cooldownPhases,
    },
    budget: ctx.budget,
    plannedDays: (record.airpDirector?.days ?? []).map(d => ({ day: d.day, count: d.entryIds.length })),
    actorPresence,
    existingTasks: ctx.tasks.map(t => ({
      id: t.id,
      cardId: t.card.id,
      title: t.card.title,
      load: t.card.load,
      form: t.card.form,
      status: t.status,
      role: t.role,
      giverId: t.card.giverId,
      actionPhase: t.actionPhase,
    })),
    fixedCards,
    reserves: (ctx.world.reserves ?? []).map(r => ({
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
    uniqueCompletedIds: ctx.world.uniqueCompletedIds,
    availableSources: [
      ...ctx.facts.slice(-8).map(f => ({ id: f.id, phase: f.phase, text: f.text })),
      ...ctx.memories.map(m => ({ id: m.id, phase: m.phase, knownBy: m.knownBy, text: m.text })),
    ],
  };
}

export function validateDailyToolInput(record: D5GameRecord, raw: unknown): {
  proposal: DirectorPlanProposal;
  review?: DirectorThemeReview;
  entryCount: number;
} {
  const ctx = assertCanPlanToday(record, false);
  const parsed = dayPlanToolSchema.parse(raw);
  const accepted = validateDirectorPlan({
    ...ctx,
    proposal: parsed.proposal,
    ...(parsed.review ? { review: parsed.review } : {}),
  });
  return {
    proposal: accepted.proposal,
    ...(accepted.review ? { review: accepted.review } : {}),
    entryCount: accepted.entries.length,
  };
}

export const dailyModelSamples: Record<string, { tool: string; input: Record<string, Json> }> = {
  "plan-day:1": {
    tool: "propose_day_plan",
    input: {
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
          source: { kind: "fixed", definitionId: "ripple.elora.old-medicine-case" },
        }],
      },
    },
  },
  "plan-day:2": {
    tool: "propose_day_plan",
    input: {
      proposal: {
        version: 1,
        day: 2,
        reason: "次日留白，延续既有事务而不新增额外重点事件。",
        focus: null,
        entries: [],
      },
    },
  },
};
