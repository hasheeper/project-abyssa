import type { StateNode } from "@koma/protocol/state-vfs";
import { airpPhaseIndex, chapterProgress, directorDay } from "../game-core/session";
import { sofaEvidence } from "../game-application/airp-director/context";
import { storyHorizon } from "./story-horizon";
import type { D5GameRecord } from "../game-application";
import { airpEligible } from "../game-application/versions/airp-boundary";
import { registeredPatrol } from "../game-application/airp-director/commissions";
import type { DirectorEvent } from "../game-application/airp-director/contracts";
import { ongoingDirectorEvent } from "../game-application/airp-director/context";
import { directorActorNames } from "../game-application/airp-director/scene";
import { gameAppraisal } from "../game-application/airp-game/appraisals";
import { currentGamePlan } from "../game-application/airp-game/projection";
import { catalog } from "./catalog";
import { currentActorLocations, dailyWeather, effectiveDirectorContext } from "./daily";

const PHASE_LABELS: Record<string, string> = { dawn: "清晨", day: "白昼", dusk: "黄昏", night: "夜晚" };

export type ActiveSceneScope = {
  eventId: string;
  locationId: string;
  actorIds: string[];
};

// Being the intended recipient of a later errand does not make someone a witness to the invitation.
export function sharedActiveTask(record: D5GameRecord, event: DirectorEvent, audience: readonly string[]) {
  if (!audience.length || !["accepted", "waiting-action", "feedback", "ready"].includes(event.status)) return false;
  return record.facts.some(fact => {
    if (fact.kind !== "airp-director" || !event.evidenceIds.includes(fact.id) || record.retractedFactIds.includes(fact.id)) return false;
    const command = fact.payload.command;
    return command.type === "airp-director-stage-read" && !command.step && command.eventId === event.id &&
      audience.every(id => command.actorIds.includes(id));
  });
}

/**
 * Derive the entire Koma Stage state VFS from the single authoritative D5 record.
 * - `gm_only`: daily budget, theme blacklist/cooldowns, appraisal reserve prices.
 * - `masked`: roster (5 combat vs 6 narrative), growth, inventory, commissions,
 *   expedition outcomes, and per-actor relations/memories (strictly scoped to present actors for Writer).
 * - `ephemeral`: current stage place and present actors.
 */
export function projectAbyssaVfs(record: D5GameRecord, scene?: ActiveSceneScope | null): StateNode[] {
  const campaign = record.snapshot.campaign;
  const chapter = chapterProgress(catalog.data, campaign);
  const clock = campaign.clock;
  const weather = dailyWeather(record);
  const phaseIndex = airpPhaseIndex(clock.day, clock.phase);
  const day = directorDay(phaseIndex);
  const eligible = airpEligible(campaign, catalog);
  const director = record.airpDirector;
  const directorCtx = effectiveDirectorContext(record);
  const presentSet = new Set<string>(["kael", ...(scene?.actorIds ?? [])]);
  const presentNpcs = scene?.actorIds ?? [];
  const visibleToPresent = (knownBy: readonly string[]) =>
    presentNpcs.length > 0 && presentNpcs.every(id => knownBy.includes(id));

  const combatActorIds = [...campaign.availableCharacterIds];
  const actorLocations = currentActorLocations(directorCtx);
  const narrativeActorIds = Object.keys(actorLocations);

  const facilities = campaign.facilities;
  const facilityLevels = facilities ? { ...facilities.levels } : {};
  const facilityConstruction = facilities?.construction
    ? { roomId: facilities.construction.roomId, fromLevel: facilities.construction.fromLevel, toLevel: facilities.construction.toLevel, readyAt: facilities.construction.readyAt }
    : null;

  const events = director?.events.filter(e => e.origin !== "cognition") ?? [];
  const publicEvents = events.filter(ongoingDirectorEvent);
  const questItems = (director?.questItems ?? []).map(q => ({
    instanceId: q.item.instanceId,
    eventId: q.item.eventId,
    label: q.item.label,
    status: q.status,
  }));

  const settlements = campaign.settlements;
  const lastSettlement = settlements.at(-1) ?? null;
  const activeRun = record.snapshot.run;

  const gmAppraisals = (campaign.loot ?? []).flatMap(item => {
    const appraisal = gameAppraisal(record, item);
    if (!appraisal) return [];
    const def = catalog.data.loot?.definitions[item.definitionId];
    return [{
      instanceId: item.instanceId,
      definitionId: item.definitionId,
      appraised: item.resultId !== null,
      rarity: appraisal.slot.rarity,
      basePrice: def?.salePrice ?? null,
      appraisalFee: def?.appraisalFee ?? null,
      prototypeId: item.resultId ?? null,
    }];
  });
  const frozenPlanSlots = currentGamePlan(record)?.frames.at(-1)?.context.rules.appraisalSlots ?? [];

  const gameActors = record.airpGame?.settlement.state.actors ?? [];
  const gameAffinity = record.airpGame?.settlement.state.affinity ?? [];
  const stageActors = director?.stageSettlement?.actors ?? [];
  const stageAffinity = director?.stageSettlement?.affinity ?? [];
  const stageOpenThreads = director?.stageSettlement?.openThreads ?? [];

  const mergedActorState = (actorId: string) =>
    stageActors.find(a => a.actorId === actorId) ?? gameActors.find(a => a.actorId === actorId) ?? null;
  const mergedAffinity = (actorId: string) => {
    const stageVal = stageAffinity.find(a => a.actorId === actorId)?.value;
    if (stageVal !== undefined) return stageVal;
    return gameAffinity.find(a => a.actorId === actorId)?.value ?? 0;
  };

  const nodes: StateNode[] = [
    {
      path: "/world/calendar",
      tier: "persistent",
      visibility: "public",
      focusable: true,
      persist: () => ({ day: clock.day, phase: clock.phase, weather, phaseIndex }),
      read: {
        0: () => `第 ${clock.day} 天 · ${PHASE_LABELS[clock.phase] ?? clock.phase}`,
        1: () => ({ day: clock.day, phase: clock.phase, weather, phaseIndex }),
        2: () => ({ day: clock.day, phase: clock.phase, weather, phaseIndex, eligible, playerName: campaign.playerName ?? "凯尔" }),
      },
    },
    {
      path: "/mansion/facilities",
      tier: "persistent",
      visibility: "public",
      focusable: true,
      persist: () => facilities
        ? { levels: facilityLevels, construction: facilityConstruction }
        : { mode: "passive", perks: ["kitchen:food", "workshop:potion", "storage:unlimited"] },
      read: {
        0: () => facilities
          ? (Object.entries(facilityLevels).map(([k, lvl]) => `${k}:Lv.${lvl}`).join(" / ") || "基础洋馆")
          : "被动福利（出征自动配餐与基础药水，无库存上限）",
        1: () => facilities
          ? { levels: facilityLevels, construction: facilityConstruction }
          : { mode: "passive", perks: ["厨房：每趟出征自动免费配餐", "温室与工坊：每趟出征自动免费配给自制药水", "储藏室：无携带种类锁与库存上限"] },
        2: () => facilities ?? { mode: "passive" },
      },
    },
    {
      path: "/party/roster",
      tier: "persistent",
      visibility: "masked",
      focusable: true,
      persist: () => ({
        combatActorIds,
        narrativeActorIds,
      }),
      read: {
        0: () => `战斗资格 ${combatActorIds.length} 人 / 洋馆剧情名单 ${narrativeActorIds.length} 人`,
        1: () => ({ combatActorIds, narrativeActorIds, actorLocations }),
        2: () => ({
          combatActorIds,
          narrativeActorIds,
          actorLocations,
          combatMembers: narrativeActorIds.map(id => ({
            actorId: id,
            name: directorActorNames[id] ?? id,
            combatUnlocked: combatActorIds.includes(id),
            locationId: actorLocations[id] ?? null,
          })),
        }),
      },
      writer: {
        0: () => presentNpcs.map(id => directorActorNames[id] ?? id).join("、") || "无人同场",
        1: () => ({
          presentActors: presentNpcs.map(id => ({ id, name: directorActorNames[id] ?? id })),
          locationId: scene?.locationId ?? null,
        }),
      },
    },
    {
      path: "/party/growth",
      tier: "persistent",
      visibility: "masked",
      focusable: true,
      persist: () => ({
        appliedGrowthIds: [...campaign.progress.appliedGrowthIds],
        giftGrantId: campaign.giftGrantId ?? null,
        mariettaCombatUnlocked: combatActorIds.includes("marietta"),
        ...(chapter && {chapter}),
      }),
      read: {
        0: () => `已生效成长 ${campaign.progress.appliedGrowthIds.length} 项`,
        1: () => ({
          appliedGrowthIds: [...campaign.progress.appliedGrowthIds],
          giftGrantId: campaign.giftGrantId ?? null,
          mariettaCombatUnlocked: combatActorIds.includes("marietta"),
        }),
        2: () => ({
          progress: campaign.progress,
          giftGrantId: campaign.giftGrantId ?? null,
          chapterCompletion: campaign.chapterCompletion ?? null,
          ...(chapter && {chapter, storyHorizon: storyHorizon(record, presentNpcs)}),
        }),
      },
      writer: {
        0: () => undefined,
        1: () => {
          const relevant = campaign.progress.appliedGrowthIds.filter(id =>
            presentNpcs.length > 0 && presentNpcs.every(actorId => id.includes(actorId)),
          );
          return relevant.length ? { appliedGrowthIds: relevant } : undefined;
        },
      },
    },
    {
      path: "/mansion/inventory",
      tier: "persistent",
      visibility: "masked",
      focusable: true,
      persist: () => ({
        partyFunds: campaign.funds.party,
        equipmentCount: campaign.inventory.length,
        lootCount: (campaign.loot ?? []).length,
        questItems,
      }),
      read: {
        0: () => `小队资金 ${campaign.funds.party} G`,
        1: () => ({
          partyFunds: campaign.funds.party,
          supplies: campaign.supplies,
          questItems,
        }),
        2: () => ({
          partyFunds: campaign.funds.party,
          crystals: campaign.funds.crystals,
          supplies: campaign.supplies,
          inventory: campaign.inventory,
          loot: (campaign.loot ?? []).map(item => ({
            instanceId: item.instanceId,
            definitionId: item.definitionId,
            appraised: item.resultId !== null,
          })),
          questItems,
        }),
      },
      writer: {
        0: () => undefined,
        1: () => {
          const ownedForPresent = questItems.filter(q => {
            if (q.status !== "owned") return false;
            const owner = events.find(e => e.id === q.eventId);
            return !!owner && visibleToPresent([owner.card.giverId]);
          });
          return ownedForPresent.length
            ? { carryingQuestItems: ownedForPresent.map(q => q.label) }
            : undefined;
        },
      },
    },
    {
      path: "/expedition/active",
      tier: "persistent",
      visibility: "masked",
      focusable: true,
      persist: () => ({
        activeRunRef: campaign.activeRunRef,
        settlementCount: settlements.length,
        lastRunId: lastSettlement?.runId ?? null,
        lastOutcome: lastSettlement?.outcome ?? null,
      }),
      read: {
        0: () => activeRun ? `进行中 ${activeRun.kind}:${activeRun.id}` : lastSettlement ? `最近远征 ${lastSettlement.routeId} (${lastSettlement.outcome})` : "无活动远征",
        1: () => ({
          activeRunRef: campaign.activeRunRef,
          lastSettlement: lastSettlement ? {
            id: lastSettlement.id,
            runId: lastSettlement.runId,
            routeId: lastSettlement.routeId,
            outcome: lastSettlement.outcome,
            deepestLayer: lastSettlement.deepestLayer,
          } : null,
        }),
        2: () => ({
          activeRunRef: campaign.activeRunRef,
          settlements: settlements.map(s => ({
            id: s.id,
            runId: s.runId,
            routeId: s.routeId,
            outcome: s.outcome,
            deepestLayer: s.deepestLayer,
            partyIds: s.partyIds,
          })),
        }),
      },
      writer: {
        0: () => undefined,
        1: () => {
          // Only expose expedition outcomes that present actors actually participated in.
          if (!lastSettlement || !visibleToPresent(lastSettlement.partyIds)) return undefined;
          return {
            recentExpedition: {
              routeId: lastSettlement.routeId,
              outcome: lastSettlement.outcome,
              deepestLayer: lastSettlement.deepestLayer,
            },
          };
        },
      },
    },
    {
      path: "/commissions/active",
      tier: "persistent",
      visibility: "masked",
      focusable: true,
      touched: !!scene,
      persist: () => publicEvents.map(e => ({
        id: e.id,
        cardId: e.card.id,
        status: e.status,
        role: e.role,
        giverId: e.card.giverId,
        actionPhase: e.actionPhase,
        closeReason: e.closeReason,
      })),
      read: {
        0: () => `可见事项 ${publicEvents.length} 项`,
        1: () => publicEvents.map(e => ({
          id: e.id,
          cardId: e.card.id,
          title: e.card.title,
          giverId: e.card.giverId,
          status: e.status,
          role: e.role,
          actionPhase: e.actionPhase,
          registeredPatrol: registeredPatrol(e),
          closeReason: e.closeReason,
        })),
        2: () => publicEvents.map(e => ({ id: e.id, path: `/events/${e.id}`, status: e.status })),
      },
      writer: {
        0: () => undefined,
        1: () => undefined,
      },
    },
    // GM-only authoritative planner constraints (physically invisible to Writer).
    {
      path: "/gm/daily_budget",
      tier: "persistent",
      visibility: "gm_only",
      persist: () => ({
        day,
        plannedDays: (director?.days ?? []).map(d => ({ day: d.day, jobId: d.jobId, entryCount: d.entryIds.length })),
        budget: directorCtx?.budget ?? { day, publishedIds: [], focusIds: [], lightIds: [] },
      }),
      read: {
        0: () => `第 ${day} 日预算：重点 ${(directorCtx?.budget.focusIds.length ?? 0)}/1 · 轻量 ${(directorCtx?.budget.lightIds.length ?? 0)}/1`,
        1: () => ({
          day,
          plannedToday: (director?.days ?? []).some(d => d.day === day),
          budget: directorCtx?.budget ?? { day, publishedIds: [], focusIds: [], lightIds: [] },
        }),
        2: () => ({
          day,
          days: director?.days ?? [],
          budgets: director?.budgets ?? [],
        }),
      },
    },
    {
      path: "/gm/blacklist",
      tier: "persistent",
      visibility: "gm_only",
      persist: () => ({
        themes: (directorCtx?.world.themes ?? []).map(t => ({ key: t.key, sourceId: t.sourceId, untilPhase: t.untilPhase })),
        uniqueCompletedIds: directorCtx?.world.uniqueCompletedIds ?? [],
      }),
      read: {
        0: () => `主题占用/冷却 ${(directorCtx?.world.themes ?? []).length} 项`,
        1: () => ({
          blockedThemes: (directorCtx?.world.themes ?? []).filter(t => t.untilPhase === null || phaseIndex < t.untilPhase),
          uniqueCompletedIds: directorCtx?.world.uniqueCompletedIds ?? [],
          reserves: (directorCtx?.world.reserves ?? []).map(r => ({ eventId: r.eventId, cardId: r.card.id, availableFromPhase: r.availableFromPhase })),
        }),
        2: () => ({
          themes: directorCtx?.world.themes ?? [],
          uniqueCompletedIds: directorCtx?.world.uniqueCompletedIds ?? [],
          reserves: directorCtx?.world.reserves ?? [],
        }),
      },
    },
    {
      path: "/gm/appraisal_slots",
      tier: "persistent",
      visibility: "gm_only",
      persist: () => ({
        lootAppraisals: gmAppraisals,
        frozenSlotCount: frozenPlanSlots.length,
      }),
      read: {
        0: () => `已冻结奇物底价 ${gmAppraisals.length} 件`,
        1: () => ({ lootAppraisals: gmAppraisals, frozenPlanSlots }),
        2: () => ({ lootAppraisals: gmAppraisals, frozenPlanSlots }),
      },
    },
  ];

  for (const event of events) {
    const current = scene?.eventId === event.id && ongoingDirectorEvent(event);
    const relatedActive = !current && sharedActiveTask(record, event, presentNpcs);
    nodes.push({
      path: `/events/${event.id}`,
      tier: "persistent",
      visibility: "masked",
      knownBy: current || relatedActive ? presentNpcs : [],
      focusable: true,
      touched: current || relatedActive,
      persist: () => ({ status: event.status, role: event.role, actionPhase: event.actionPhase }),
      read: {
        0: () => `${event.card.title} · ${event.status}`,
        1: () => ({ title: event.card.title, giverId: event.card.giverId, status: event.status, role: event.role }),
        2: () => event,
      },
      writer: {
        0: () => (current || relatedActive) ? event.card.title : undefined,
        1: () => current
          ? { status: event.status, role: event.role, form: event.card.form }
          : relatedActive
            ? { title: event.card.title, status: event.status, form: event.card.form, synopsis: event.card.synopsis }
            : undefined,
      },
    });
  }

  // Merge directorCtx.memories (which includes authored opening:departure / opening:return & shared memories)
  // with persisted director.memories, deduplicated by id so Writer never misses opening history.
  const privateSofa = presentNpcs.length === 1 && presentNpcs[0] === "abyssa";
  const privateFacts = sofaEvidence(director);
  const allDirectorMemories = (() => {
    const merged = new Map<string, { id: string; phase: number; knownBy: readonly string[]; text: string }>();
    for (const m of directorCtx?.memories ?? []) merged.set(m.id, m);
    for (const m of director?.memories ?? []) {
      if (!privateSofa && m.evidenceIds.some(id => privateFacts.has(id))) continue;
      if (!merged.has(m.id)) merged.set(m.id, m);
    }
    return [...merged.values()];
  })();

  const projectedMemories = new Set<string>();
  const projectedThreads = new Set<string>();
  // Per-actor relation & memory nodes (6-person narrative cast, strictly masked by presence).
  for (const actorId of narrativeActorIds) {
    const actorState = mergedActorState(actorId);
    const affinity = mergedAffinity(actorId);
    const imprints = privateSofa && actorId === "abyssa" ? director?.imprints : undefined;
    const memories = allDirectorMemories.filter(m => m.knownBy.includes(actorId));
    const threads = stageOpenThreads.filter(t => t.knownBy.includes(actorId) &&
      (privateSofa || !t.scope.eventId?.startsWith("cognition:")));
    const isPresent = presentSet.has(actorId);
    // The host owns archived episodes. Current read paragraphs belong only in chat_history.
    const shared = memories.filter(m => {
      if (!isPresent || !visibleToPresent(m.knownBy) || projectedMemories.has(m.id)) return false;
      if (/^(?:(?:memory|player):.*:t\d+$|settled:)/u.test(m.id)) return false;
      projectedMemories.add(m.id);
      return true;
    });
    const visibleThreads = threads.filter(t => {
      if (!isPresent || !visibleToPresent(t.knownBy) || projectedThreads.has(t.id)) return false;
      projectedThreads.add(t.id);
      return true;
    });
    nodes.push({
      path: `/relations/${actorId}`,
      tier: "persistent",
      visibility: "masked",
      focusable: true,
      touched: isPresent,
      persist: () => ({
        actorId,
        affinity,
        activity: actorState?.activity?.id ?? null,
        conditions: (actorState?.conditions ?? []).map(c => c.id),
        memoryIds: memories.map(m => m.id),
        openThreadIds: threads.map(t => t.id),
      }),
      read: {
        0: () => `${directorActorNames[actorId] ?? actorId}（好感 ${affinity}，记忆 ${memories.length} 条）`,
        1: () => ({
          actorId,
          name: directorActorNames[actorId] ?? actorId,
          affinity,
          locationId: actorLocations[actorId] ?? null,
          memories: memories.map(m => ({ id: m.id, phase: m.phase, knownBy: m.knownBy, text: m.text })),
          openThreads: threads.map(t => ({ id: t.id, text: t.text })),
        }),
        2: () => ({
          actorId,
          name: directorActorNames[actorId] ?? actorId,
          affinity,
          state: actorState,
          ...(imprints && {imprints}),
          memories,
          openThreads: threads,
        }),
      },
      writer: {
        0: () => isPresent ? `${directorActorNames[actorId] ?? actorId}` : undefined,
        1: () => {
          if (!isPresent) return undefined;
          if (!shared.length && !visibleThreads.length && !imprints) return undefined;
          return {
            actorId,
            name: directorActorNames[actorId] ?? actorId,
            ...(imprints && {imprints}),
            ...(shared.length ? { sharedMemories: shared.slice(-6).map(m => ({ id: m.id, text: m.text })) } : {}),
            ...(visibleThreads.length ? { openThreads: visibleThreads.slice(-4).map(t => ({ id: t.id, text: t.text })) } : {}),
          };
        },
      },
    });
  }

  // Ephemeral stage nodes (never diffed into persistent episode_mutations).
  nodes.push(
    {
      path: "/scene/current_place",
      tier: "ephemeral",
      visibility: "public",
      read: {
        0: () => scene?.locationId ?? "mansion",
        1: () => ({ locationId: scene?.locationId ?? null, phase: clock.phase, day: clock.day }),
      },
    },
    {
      path: "/scene/present_actors",
      tier: "ephemeral",
      visibility: "public",
      read: {
        0: () => presentNpcs.join(",") || "none",
        1: () => presentNpcs.map(id => ({ actorId: id, name: directorActorNames[id] ?? id })),
      },
    },
  );

  for (const node of nodes) {
    if (node.visibility === "public") node.knownBy = "*";
    if (node.visibility === "masked") node.knownBy ??= presentNpcs;
  }
  return nodes;
}

/** Persistent, non-gm_only paths authorized for episode touch highlights. */
export function validTouchPaths(nodes: readonly StateNode[]): string[] {
  return nodes
    .filter(node => node.tier === "persistent" && node.visibility !== "gm_only")
    .map(node => node.path);
}
