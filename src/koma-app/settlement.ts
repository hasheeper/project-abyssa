import { z, type EpisodeStep, type LoreCatalog, type Recap, type ToolRejection } from "@koma/protocol";
import { isEpisodeDigest } from "@koma/protocol/state-vfs";
import { partitionEpisodes } from "@koma/protocol/zone";
import {
  sha256,
  type SettlementEvidence,
  type SettlementGrant,
  type SettlementInput,
  type SettlementProposal,
  type SettlementTimedState,
} from "../game-core/contracts";
import { airpPhaseIndex, MissingSettlementMemory, prepareAirpSettlement, settlementTaskIdentity } from "../game-core/session";
import type { D5GameRecord } from "../game-application";
import type { StageSceneEpisode } from "../game-application/airp-director/contracts";
import { stageBoundary } from "../game-application/airp-director/stage-progress";
import { stageSceneGrants, gameSettlementPolicy } from "../game-application/airp-game/policy";
import { catalog } from "./catalog";
import { primaryBook } from "./lore";
import { groundTruthSchema, legacySceneTruthSchema, resolveGroundTruth, sceneTruthUpdateSchema } from "./scene-truth";

const readLineSchema = z.strictObject({
  speaker: z.string().min(1),
  emotion: z.string().min(1),
  text: z.string().min(1),
});

export const readSceneTurnSchema = z.strictObject({
  turn: z.int().positive(),
  floorId: z.string().min(1),
  mode: z.enum(["offer", "continue", "free_text"]),
  playerInput: z.string().optional(),
  playerOrigin: z.enum(["option", "free_text"]).optional(),
  lines: z.array(readLineSchema),
  readFactId: z.string().min(1).optional(),
  readRevision: z.int().nonnegative(),
});
export type ReadSceneTurn = z.infer<typeof readSceneTurnSchema>;

const timedStateSchema = z.strictObject({
  id: z.string().min(1),
  untilPhase: z.int().positive(),
  endConditionId: z.string().min(1).nullable(),
});

const settlementPointInputSchema = z.strictObject({
  kind: z.enum(["fact", "claim"]),
  text: z.string().trim().min(1).max(2000),
  speakerId: z.string().min(1).nullable(),
  knownBy: z.array(z.string().min(1)).min(1).max(16),
  basisIds: z.array(z.string().min(1)).min(1).max(32),
});

const settleEpisodeInputSchema = z.strictObject({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  startTurn: z.int().positive(),
  endTurn: z.int().positive(),
  summary: z.string().trim().min(1).max(1000),
  digest: z.string().trim(),
  quote: z.string().trim().min(1).max(400),
  touch: z.array(z.string().startsWith("/")).max(2).default([]),
  deltas: z.array(z.strictObject({ label: z.string().min(1), value: z.string().min(1) })).default([]),
});

export const settleSceneToolSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  overview: z.string().trim().min(1).max(1000),
  episodes: z.array(settleEpisodeInputSchema).min(1).max(16),
  affinity: z.array(z.strictObject({
    grantId: z.string().min(1),
    gradeId: z.string().min(1),
    reason: z.string().trim().min(1).max(500),
    basisIds: z.array(z.string().min(1)).min(1).max(32),
  })).default([]),
  actors: z.array(z.strictObject({
    grantId: z.string().min(1),
    basisIds: z.array(z.string().min(1)).min(1).max(32),
    locationId: z.string().min(1).optional(),
    activity: timedStateSchema.nullable().optional(),
    conditions: z.strictObject({
      add: z.array(timedStateSchema),
      removeIds: z.array(z.string().min(1)),
    }).optional(),
  })).default([]),
  memoryPoints: z.array(settlementPointInputSchema).default([]),
  openThreads: z.array(settlementPointInputSchema.extend({
    key: z.string().min(1).max(80),
    until: z.enum(["run-end", "event-end", "resolved"]).optional(),
  })).default([]),
  closeThreads: z.array(z.strictObject({
    id: z.string().min(1),
    basisIds: z.array(z.string().min(1)).min(1).max(32),
  })).default([]),
});

export const stagedSettlementSchema = z.strictObject({
  mode: z.enum(["model", "program-only"]),
  title: z.string().min(1),
  overview: z.string().min(1),
  actorCardDigests: z.array(z.strictObject({ actorId: z.string().min(1), digest: z.string().length(64) })),
  evidence: z.array(z.unknown()),
  proposal: z.unknown(),
  episodes: z.array(z.strictObject({
    sourceEpisodeId: z.string().min(1),
    title: z.string().min(1),
    startTurn: z.int().positive(),
    endTurn: z.int().positive(),
    summary: z.string().min(1),
    digest: z.string().min(1),
    quote: z.string().min(1),
    touch: z.array(z.string().startsWith("/")).max(2),
    deltas: z.array(z.strictObject({ label: z.string().min(1), value: z.string().min(1) })),
  })).min(1),
});
export type StagedSettlement = z.infer<typeof stagedSettlementSchema>;

export const pendingSceneSettlementSchema = z.strictObject({
  decisionId: z.string().min(1),
  zoneId: z.string().min(1),
  eventId: z.string().min(1),
  sceneId: z.string().min(1),
  cardId: z.string().min(1),
  title: z.string().min(1),
  locationId: z.string().min(1),
  actorIds: z.array(z.string().min(1)).min(1).max(6),
  decision: z.enum(["accept", "defer", "decline", "finish"]),
  choiceId: z.string().min(1).optional(),
  decisionLabel: z.string().min(1),
  totalZoneTurns: z.int().min(2),
  readTurns: z.array(readSceneTurnSchema),
  decisionFactId: z.string().min(1),
  decisionRevision: z.int().nonnegative(),
  authorized: z.boolean(),
  gmSubmitted: z.boolean(),
  playerConfirmed: z.boolean(),
  gmFloorId: z.string().min(1).optional(),
  groundTruth: groundTruthSchema.optional(),
  sceneTruth: legacySceneTruthSchema.optional(),
  truthUpdates: z.array(sceneTruthUpdateSchema).optional(),
  staged: stagedSettlementSchema.optional(),
});
export type PendingSceneSettlement = z.infer<typeof pendingSceneSettlementSchema>;

export const settlementDecisionSchema = z.strictObject({
  decisionId: z.string().min(1),
});

function actorCardDigestsFromLore(loreCatalog: LoreCatalog, actorIds: readonly string[]) {
  const primary = loreCatalog.find(book => book.bookId === primaryBook && book.scope === "primary");
  if (!primary) throw Error("主世界书缺失，无法校验结算角色卡摘要");
  return actorIds.map(actorId => {
    // Settlement requires the whole card, independently of the current Writer audience.
    const parts = ["", "-relations", "-past", "-abilities", "-examples"].map(suffix => {
      const id = actorId + suffix;
      const entry = primary.entries.find(e => e.id === id);
      if (!entry?.body.trim()) throw Error(`主世界书缺少角色卡原文 ${id}`);
      return entry.body;
    });
    return { actorId, digest: sha256(JSON.stringify(parts)) };
  });
}

function buildAuthoritativeEvidence(record: D5GameRecord, pending: PendingSceneSettlement): {
  evidence: SettlementEvidence[];
  texts: Record<string, string>;
} {
  const phase = airpPhaseIndex(record.snapshot.campaign.clock.day, record.snapshot.campaign.clock.phase);
  const observers = ["kael", ...pending.actorIds];
  const evidence: SettlementEvidence[] = [];
  const texts: Record<string, string> = {};

  for (const turn of pending.readTurns) {
    const turnHead = { ...record.head, revision: turn.readRevision };
    if (turn.readFactId) {
      const id = `turn:${turn.turn}:read`;
      evidence.push({
        id,
        kind: "program-fact",
        head: turnHead,
        phase,
        eventId: pending.eventId,
        actionId: pending.decisionId,
        runId: null,
        role: "current",
        authority: "fact",
        speakerId: null,
        knownBy: observers,
        factId: turn.readFactId,
      });
      texts[id] = `第 ${turn.turn} 轮已完成阅读（共 ${turn.lines.length} 句）。`;
    }
    turn.lines.forEach((line, idx) => {
      const id = `turn:${turn.turn}:line:${idx}`;
      const isNarrator = line.speaker === "narrator";
      evidence.push({
        id,
        kind: "read-paragraph",
        head: turnHead,
        phase,
        eventId: pending.eventId,
        actionId: pending.decisionId,
        runId: null,
        role: "current",
        authority: isNarrator ? "fact" : "claim",
        speakerId: isNarrator ? null : line.speaker,
        knownBy: observers,
        archive: {
          sceneId: pending.sceneId,
          paragraphId: `t${turn.turn}:l${idx}`,
          digest: sha256(line.text),
        },
        readAtRevision: turn.readRevision,
      });
      texts[id] = line.text;
    });
  }

  const leaveId = "decision:leave";
  evidence.push({
    id: leaveId,
    kind: "program-fact",
    head: { ...record.head, revision: pending.decisionRevision },
    phase,
    eventId: pending.eventId,
    actionId: pending.decisionId,
    runId: null,
    role: "current",
    authority: "fact",
    speakerId: null,
    knownBy: observers,
    factId: pending.decisionFactId,
  });
  texts[leaveId] = `玩家对「${pending.title}」做出决定：${pending.decisionLabel}。`;

  return { evidence, texts };
}

function buildSettlementInput(
  record: D5GameRecord,
  pending: PendingSceneSettlement,
  loreCatalog: LoreCatalog,
  mode: "model" | "program-only",
) {
  const director = record.airpDirector;
  const policy = gameSettlementPolicy(catalog, director?.residentCast, record.snapshot.campaign.bondVersion);
  const ss = director?.stageSettlement;
  const receipts = ss?.receipts ?? [];
  const event = director!.events.find(e => e.id === pending.eventId)!;
  const { scope, lifecycle, source, deliveryId } = stageBoundary(event, pending.decisionId, record.facts, record.retractedFactIds);
  const grants = mode === "program-only"
    ? []
    : stageSceneGrants({ policy, receipts, affinity: ss?.affinity ?? [] }, pending.actorIds, scope, event, record.snapshot.campaign.progress.appliedGrowthIds);
  const actorCardDigests = mode === "program-only" ? [] : actorCardDigestsFromLore(loreCatalog, pending.actorIds);
  const { evidence, texts } = buildAuthoritativeEvidence(record, pending);
  for (const row of evidence) row.runId = scope.runId;
  function addSource(id: string, factId: string, text: string) {
    const fact = record.facts.find(f => f.id === factId && !record.retractedFactIds.includes(f.id));
    if (!fact) throw Error("缺少归档凭据");
    evidence.push({
      id, kind: "program-fact", factId, head: fact.source,
      phase: airpPhaseIndex(fact.worldTime.day, fact.worldTime.phase),
      eventId: event.id, actionId: pending.decisionId, runId: scope.runId,
      role: "current", authority: "fact", speakerId: null, knownBy: ["kael", ...pending.actorIds],
    });
    texts[id] = text;
  }
  if (source?.kind === "progression" && source.payload.type === "expedition-settled") {
    const terminal = source.payload.terminal;
    addSource("home:return", source.id, `本趟${terminal.routeId}，${terminal.outcome}，委托目标${event.delivery ? "已带回" : "未带回"}。`);
  }
  if (deliveryId) addSource("home:delivery", deliveryId, `玩家已将「${event.card.title}」的目标交给委托人。`);
  const phase = airpPhaseIndex(record.snapshot.campaign.clock.day, record.snapshot.campaign.clock.phase);
  const input: SettlementInput = {
    state: {
      protocol: 1,
      policyId: policy.id,
      head: structuredClone(record.head),
      phase,
      affinity: structuredClone(ss?.affinity ?? []),
      actors: structuredClone(ss?.actors ?? []),
    },
    policy,
    scope,
    ...(lifecycle && {lifecycle}),
    evidence,
    grants,
    fullActorCards: actorCardDigests,
    openThreads: structuredClone(ss?.openThreads ?? []),
    priorReceipts: structuredClone(receipts),
    actorLocks: [],
  };
  return { input, policy, grants, receipts, actorCardDigests, texts };
}

function normalizeQuote(text: string) {
  return text.trim().replace(/^[「『"']+|[」』"']+$/gu, "").trim();
}

function verifyQuoteInRange(pending: PendingSceneSettlement, startTurn: number, endTurn: number, quote: string): string | null {
  const needle = normalizeQuote(quote);
  if (!needle) return "分幕引文不能为空";
  const haystack: string[] = [];
  for (const turn of pending.readTurns) {
    if (turn.turn < startTurn || turn.turn > endTurn) continue;
    if (turn.playerInput) haystack.push(turn.playerInput);
    for (const line of turn.lines) haystack.push(line.text);
  }
  if (endTurn >= pending.totalZoneTurns) {
    haystack.push(pending.decisionLabel, `玩家做出决定：${pending.decisionLabel}`);
  }
  const matched = haystack.some(source => {
    const clean = normalizeQuote(source);
    return source.includes(needle) || clean.includes(needle);
  });
  return matched ? null : `分幕引文未出现在第 ${startTurn}-${endTurn} 轮已读原文中（须逐字摘自该轮范围）`;
}

function resolveGrantId(rawGrantId: string, kind: "affinity" | "actor", grants: readonly SettlementGrant[]) {
  if (grants.some(g => g.id === rawGrantId && g.kind === kind)) return rawGrantId;
  const shorthand = `${kind}:`;
  if (rawGrantId.startsWith(shorthand)) {
    const actorId = rawGrantId.slice(shorthand.length);
    const matched = grants.find(g => g.kind === kind && g.actorId === actorId);
    if (matched) return matched.id;
  }
  // Pass unknown grant through to prepareAirpSettlement so the core rule engine rejects it.
  return rawGrantId;
}

export function buildSettlementContext(
  record: D5GameRecord,
  pending: PendingSceneSettlement,
  loreCatalog: LoreCatalog,
  validTouchPaths: readonly string[],
) {
  const { input, policy, grants, receipts, texts } = buildSettlementInput(record, pending, loreCatalog, "model");
  const affinityUsage = Object.fromEntries(
    pending.actorIds.map(actorId => {
      const used = receipts.flatMap(r => r.effects)
        .filter(e => e.kind === "affinity" && e.actorId === actorId && e.eventId === pending.eventId)
        .reduce((sum, e) => sum + (e.kind === "affinity" ? Math.abs(e.delta) : 0), 0);
      return [actorId, { used, remaining: Math.max(0, policy.affinity.eventAbsLimit - used), limit: policy.affinity.eventAbsLimit }];
    }),
  );
  const groundTruth = resolveGroundTruth(pending.groundTruth, pending.sceneTruth);
  return {
    task: "scene-settlement",
    scope: input.scope,
    lifecycle: input.lifecycle,
    decisionId: pending.decisionId,
    eventId: pending.eventId,
    title: pending.title,
    locationId: pending.locationId,
    actorIds: pending.actorIds,
    decision: pending.decision,
    decisionLabel: pending.decisionLabel,
    ...(groundTruth ? { groundTruth } : {}),
    ...(pending.truthUpdates?.length ? { truthUpdates: pending.truthUpdates } : {}),
    totalZoneTurns: pending.totalZoneTurns,
    readTurns: pending.readTurns.map(turn => ({
      turn: turn.turn,
      mode: turn.mode,
      ...(turn.playerInput ? { playerInput: turn.playerInput, playerOrigin: turn.playerOrigin } : {}),
      lineIds: turn.lines.map((_, index) => `turn:${turn.turn}:line:${index}`),
    })),
    leaveTurn: {
      turn: pending.totalZoneTurns,
      evidenceId: "decision:leave",
      decision: pending.decision,
      label: pending.decisionLabel,
    },
    grants: grants.map(grant => ({
      ...grant,
      ...(grant.kind === "affinity" ? { alias: `affinity:${grant.actorId}` } : grant.kind === "actor" ? { alias: `actor:${grant.actorId}` } : {}),
    })),
    affinityPolicy: {
      grades: policy.affinity.grades,
      eventAbsLimit: policy.affinity.eventAbsLimit,
      usage: affinityUsage,
    },
    allowedActivities: policy.activities,
    allowedConditions: policy.conditions,
    evidence: input.evidence.map(ev => ({
      id: ev.id,
      kind: ev.kind,
      authority: ev.authority,
      speakerId: ev.speakerId,
      knownBy: ev.knownBy,
      text: texts[ev.id],
    })),
    validTouchPaths,
    openThreads: input.openThreads.map(t => ({ id: t.id, text: t.text, knownBy: t.knownBy })),
  };
}

export function validateAndStageSettlement(
  record: D5GameRecord,
  pending: PendingSceneSettlement,
  rawInput: unknown,
  loreCatalog: LoreCatalog,
  validTouchPaths: readonly string[],
): StagedSettlement | ToolRejection {
  const parsed = settleSceneToolSchema.parse(rawInput);
  const validPathSet = new Set(validTouchPaths);

  // 1. Hard permission boundary FIRST: private /gm/* touch paths must fail immediately without retry.
  for (const ep of parsed.episodes) {
    for (const path of ep.touch) {
      if (path.startsWith("/gm/")) {
        throw Error(`越权的高光路径：${path}`);
      }
    }
  }

  // 2. Hard D5 authorization/attribution/budget check BEFORE returning any soft rejection,
  //    so security violations (absent-actor grant, widened knownBy, unknown basisId, cap overflow)
  //    never get downgraded into a retryable slip. Only MissingSettlementMemory is collected as correctable.
  const { input, grants, receipts, actorCardDigests } = buildSettlementInput(record, pending, loreCatalog, "model");
  const task = settlementTaskIdentity(input);
  const proposal: SettlementProposal = {
    protocol: 1,
    taskId: task.taskId,
    inputHash: task.inputHash,
    affinity: parsed.affinity.map(item => ({
      grantId: resolveGrantId(item.grantId, "affinity", grants),
      gradeId: item.gradeId,
      reason: item.reason,
      basisIds: item.basisIds,
    })),
    items: [],
    actors: parsed.actors.map(item => ({
      grantId: resolveGrantId(item.grantId, "actor", grants),
      basisIds: item.basisIds,
      ...(item.locationId !== undefined ? { locationId: item.locationId } : {}),
      ...(item.activity !== undefined ? { activity: item.activity as SettlementTimedState | null } : {}),
      ...(item.conditions !== undefined ? { conditions: item.conditions as { add: SettlementTimedState[]; removeIds: string[] } } : {}),
    })),
    memory: {
      points: parsed.memoryPoints,
      open: parsed.openThreads,
      close: parsed.closeThreads,
      priorReceiptIds: [],
    },
  };

  const corrections: Array<{ code: string; path: string; text: string }> = [];
  try {
    const check = prepareAirpSettlement(input, proposal, {
      head: record.head, originHeads: [], receipts, appliedItemOperations: [],
    });
    if (check.status !== "prepared") throw Error("该场景结算任务已经生效");
  } catch (error) {
    if (!(error instanceof MissingSettlementMemory)) throw error;
    const bases = error.changes.map(change => `[${change.basisIds.join(", ")}]`);
    corrections.push({
      code: "missing_memory_basis",
      path: "memoryPoints",
      text: `memoryPoints 中每项变化须有单条记忆覆盖整组 basisIds：${bases.join("、")}。无法举证时删除对应变化。`,
    });
  }

  // 3. Collect correctable formatting / range / quoting / touch / digest slips into ONE K1 rejection.
  let rangeInvalid = false;
  for (let i = 0; i < parsed.episodes.length; i++) {
    const ep = parsed.episodes[i];
    if (ep.startTurn < 1 || ep.endTurn < ep.startTurn || ep.endTurn > pending.totalZoneTurns) {
      rangeInvalid = true;
      corrections.push({
        code: "invalid_episode_range",
        path: `episodes[${i}]`,
        text: `episodes[${i}] 轮次越界（允许 1..${pending.totalZoneTurns}）。`,
      });
    }
    if (ep.touch.length > 2) {
      corrections.push({
        code: "invalid_touch_path",
        path: `episodes[${i}].touch`,
        text: `episodes[${i}].touch 最多 2 条。`,
      });
    }
    const badTouch = ep.touch.filter(path => !validPathSet.has(path));
    if (badTouch.length) {
      corrections.push({
        code: "invalid_touch_path",
        path: `episodes[${i}].touch`,
        text: `episodes[${i}].touch 含未知路径（${badTouch.join("、")}），须取自 validTouchPaths。`,
      });
    }
  }

  const ordered = [...parsed.episodes].sort((a, b) => a.startTurn - b.startTurn || a.endTurn - b.endTurn);
  if (!rangeInvalid) {
    if (ordered[0].startTurn !== 1 || ordered.at(-1)!.endTurn !== pending.totalZoneTurns) {
      rangeInvalid = true;
      corrections.push({
        code: "invalid_episode_range",
        path: "episodes",
        text: `episodes 须完整覆盖第 1 轮至第 ${pending.totalZoneTurns} 轮（含离场轮）。`,
      });
    } else {
      for (let i = 1; i < ordered.length; i++) {
        if (ordered[i].startTurn !== ordered[i - 1].endTurn + 1) {
          rangeInvalid = true;
          corrections.push({
            code: "invalid_episode_range",
            path: "episodes",
            text: `episodes 存在重叠或遗漏轮次，须连续无缺口覆盖 1..${pending.totalZoneTurns}。`,
          });
          break;
        }
      }
    }
  }

  for (let i = 0; i < parsed.episodes.length; i++) {
    const ep = parsed.episodes[i];
    if (ep.startTurn >= 1 && ep.endTurn >= ep.startTurn && ep.endTurn <= pending.totalZoneTurns) {
      const quoteErr = verifyQuoteInRange(pending, ep.startTurn, ep.endTurn, ep.quote);
      if (quoteErr) {
        corrections.push({
          code: "quote_not_found",
          path: `episodes[${i}].quote`,
          text: `episodes[${i}].quote：${quoteErr}。`,
        });
      }
    }
  }

  const badDigests = parsed.episodes.flatMap((ep, i) =>
    isEpisodeDigest(ep.digest) && !ep.digest.includes("\0") ? [] : [`episodes[${i}].digest`]);
  if (badDigests.length) {
    corrections.push({
      code: "invalid_digest",
      path: badDigests[0],
      text: `${badDigests.join("、")} 须为 1～25 个字符的非空短句。`,
    });
  }

  if (corrections.length) {
    const primary = corrections[0];
    return { rejected: {
      code: primary.code,
      path: primary.path,
      message: ("请一次改正以下问题并重新提交完整提案。" + corrections.map(c => c.text).join("")).slice(0, 512),
    } };
  }

  const partitioned = partitionEpisodes(ordered, pending.totalZoneTurns);

  return {
    mode: "model",
    title: parsed.title,
    overview: parsed.overview,
    actorCardDigests,
    evidence: input.evidence,
    proposal,
    episodes: partitioned.map(ep => ({
      sourceEpisodeId: ep.id,
      title: ep.title,
      startTurn: ep.startTurn,
      endTurn: ep.endTurn,
      summary: ep.summary,
      digest: ep.digest,
      quote: ep.quote,
      touch: [...ep.touch],
      deltas: [],
    })),
  };
}

export function buildProgramOnlySettlement(
  record: D5GameRecord,
  pending: PendingSceneSettlement,
  validTouchPaths: readonly string[],
): StagedSettlement {
  const { input, receipts, actorCardDigests } = buildSettlementInput(record, pending, [], "program-only");
  const task = settlementTaskIdentity(input);
  const proposal: SettlementProposal = {
    protocol: 1,
    taskId: task.taskId,
    inputHash: task.inputHash,
    affinity: [],
    items: [],
    actors: [],
    memory: {
      points: [{
        kind: "fact",
        text: `玩家对「${pending.title}」做出决定：${pending.decisionLabel}（仅记程序事实，未进行叙事好感评估）。`,
        speakerId: null,
        knownBy: ["kael", ...pending.actorIds],
        basisIds: ["decision:leave"],
      }],
      open: [],
      close: [],
      priorReceiptIds: [],
    },
  };
  const check = prepareAirpSettlement(input, proposal, {
    head: record.head,
    originHeads: [],
    receipts,
    appliedItemOperations: [],
  });
  if (check.status !== "prepared") throw Error("该场景结算任务已经生效");

  const partitioned = partitionEpisodes([{
    id: "program-facts",
    title: `${pending.title} · 程序记录`,
    startTurn: 1,
    endTurn: pending.totalZoneTurns,
  }], pending.totalZoneTurns);
  const touch = validTouchPaths.includes("/commissions/active") ? ["/commissions/active"] : [];
  const ep = partitioned[0];
  return {
    mode: "program-only",
    title: `${pending.title} · 仅记程序事实`,
    overview: `围绕「${pending.title}」完成交谈，玩家做出决定：${pending.decisionLabel}。未调用模型整理好感或角色状态。`,
    actorCardDigests,
    evidence: input.evidence,
    proposal,
    episodes: [{
      sourceEpisodeId: ep.id,
      title: ep.title,
      startTurn: ep.startTurn,
      endTurn: ep.endTurn,
      summary: `玩家为「${pending.title}」选择了「${pending.decisionLabel}」。`,
      digest: Array.from(pending.decisionLabel).slice(0, 25).join(""),
      quote: pending.decisionLabel,
      touch,
      deltas: [{ label: "程序决定", value: pending.decisionLabel }],
    }],
  };
}

export function buildRecap(staged: StagedSettlement): Recap {
  return {
    title: staged.title,
    overview: staged.overview,
    episodes: staged.episodes.map(ep => ({
      id: ep.sourceEpisodeId,
      title: ep.title,
      startTurn: ep.startTurn,
      endTurn: ep.endTurn,
      summary: ep.summary,
      highlight: ep.quote,
      deltas: ep.deltas,
    })),
  };
}

export function sceneDelivery(zoneId: string, staged: StagedSettlement) {
  return {
    scope: { kind: "zone" as const, zoneId },
    retrospect: true as const,
    presentation: {
      title: staged.title,
      summary: staged.overview,
      items: staged.episodes.map(ep => ({
        label: ep.title, value: ep.summary, episodeId: ep.sourceEpisodeId,
      })),
    },
  };
}

export function buildEpisodeSteps<S>(
  beforeState: S,
  finalState: S,
  staged: StagedSettlement,
  actorIds: string[],
): EpisodeStep<S>[] {
  return staged.episodes.map((ep, index) => ({
    sourceEpisodeId: ep.sourceEpisodeId,
    title: ep.title,
    startTurn: ep.startTurn,
    endTurn: ep.endTurn,
    summary: ep.summary,
    digest: ep.digest,
    quote: ep.quote,
    touch: ep.touch,
    knownBy: actorIds,
    after: index === staged.episodes.length - 1 ? finalState : beforeState,
  }));
}

export function toD5StageEpisodes(staged: StagedSettlement): StageSceneEpisode[] {
  return staged.episodes.map(({ sourceEpisodeId, title, startTurn, endTurn, summary, digest, quote }) => ({
    sourceEpisodeId,
    title,
    startTurn,
    endTurn,
    summary,
    digest,
    quote,
  }));
}
