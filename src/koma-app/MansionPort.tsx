import { useMemo, useSyncExternalStore } from "react";
import type { AnyGameRecord } from "../game-application";
import type { GameSession } from "../game-client/session";
import type { MansionDay, MansionEventBadge } from "../game-client/airp-director/mansion-port";
import { enterAndOpenScene, getHostedActivity, sendHostedCommand, subscribeHostedActivity, surface } from "./runtime";
import { gameHref } from "../game-client/navigation";
import { navigateTo } from "../shared/routing/location";

function subscribeView(listener: () => void) {
  if (!surface) return () => {};
  return surface.subscribe(() => listener());
}

export function useSurfaceView() {
  return useSyncExternalStore(subscribeView, () => surface?.view ?? null);
}

export function useHostedActivity() {
  return useSyncExternalStore(subscribeHostedActivity, getHostedActivity);
}

export function useSceneBlock() {
  const view = useSurfaceView();
  if (view?.record && view.pendingSettlement) {
    return {
      message: "请先完成洋馆散场整理",
      label: "回到洋馆",
      resume: () => navigateTo(gameHref("mansion")),
      settling: true,
    };
  }
  if (!view?.record || !view.scene?.paused) return null;
  const { eventId } = view.scene;
  return {
    message: "请先回到洋馆结束暂离的场景",
    label: "回到场景",
    settling: false,
    resume() {
      if (openHostedScene(eventId)) navigateTo(gameHref("mansion"));
    },
  };
}

const SCENE_ACTIONS = new Set([
  "enterScene", "enterSofa", "localSofaTurn",
  "openScene",
  "respondScene",
  "readScene",
  "leaveScene",
  "confirmSceneSettlement",
  "localSceneSettlement",
  "returnBeforeEntry",
]);

export function useMansionOverlayState(_record: AnyGameRecord | null) {
  const view = useSurfaceView();
  const activity = useHostedActivity();
  const activeScene = !!(view?.record && (view.chapter || view.reefReturn || view.scene && !view.scene.paused));
  const runningScene = activity.busy && !!activity.action && SCENE_ACTIONS.has(activity.action) && activity.action !== "confirmSceneSettlement";
  return {
    overlayOpen: !!(view?.record && view.pendingSettlement) || activeScene || runningScene || (!!activity.error && activity.action === null),
    locked: activeScene || runningScene,
    legacyAirpAllowed: false,
  };
}

export function openHostedScene(eventId: string): boolean {
  const view = surface?.view;
  if (!view || !("mansion" in view) || getHostedActivity().busy || view.pendingSettlement) return false;
  const entry = [...view.mansion.entrances, ...view.mansion.sofa].find(item => item.eventId === eventId && item.canOpenOffer);
  if (!entry) return false;
  if (!view.scene) {
    void enterAndOpenScene(eventId, entry.locationId, entry.form === "cognition");
  } else if (view.scene.eventId !== eventId) {
    return false;
  } else if (view.scene.paused) {
    void sendHostedCommand("readScene", { type: "resume", eventId }, "回到场景");
  } else if (view.scene.awaitingOpening) {
    void sendHostedCommand("openScene", { eventId }, "正在准备首轮演出…");
  }
  return true;
}

export function useMansionDirector(_record: AnyGameRecord | null, session: GameSession) {
  const view = useSurfaceView();
  const mansion = view && "mansion" in view ? view.mansion : null;
  const pendingSettlement = view && "pendingSettlement" in view ? view.pendingSettlement : undefined;
  const progression = view?.record && view.queries.progression;
  const gift = progression?.canBegin && progression.chapter?.stage === "gift"
    ? progression.events.find(event => event.kind === "gift" && event.basisId) : undefined;

  const daily = useMemo<MansionDay | null>(() => {
    if (!mansion) return null;
    const {weather, morningNote, activityPhases, phaseIndex, hasMeeting, dayPlanned} = mansion;
    const night = mansion.day * 4 - 1;
    const confirmAdvance = hasMeeting || (phaseIndex === night && mansion.tasks.some(t => t.status === "offered"));
    const nextPhase = hasMeeting || mansion.hasRequiredStory || !dayPlanned || phaseIndex === night
      ? phaseIndex + 1 : activityPhases.find(p => p > phaseIndex && p <= night) ?? night;
    return {
      weather, morningNote, activityPhases, nextPhase, confirmAdvance,
      sofa: mansion.sofa.map(s => ({...s, open: () => openHostedScene(s.eventId)})),
      async advance() {
        const epoch = surface.sessionEpoch;
        // Keep each phase's normal publication, expiry and delivery checks.
        for (let at = phaseIndex; at < nextPhase; at++) {
          if (epoch !== surface.sessionEpoch || !surface.view.record || surface.view.mansion.phaseIndex !== at) return null;
          const batch = await session.dispatch({type: "advance-phase"});
          if (!batch || epoch !== surface.sessionEpoch) return null;
          const now = surface.view.mansion;
          if (!now || now.hasMeeting || now.hasRequiredStory || now.phaseIndex >= nextPhase) return batch;
        }
        return null;
      },
    };
  }, [mansion, session]);

  return useMemo(() => {
    function entrance(actorId: string) {
      const available = mansion?.entrances.filter(e => e.actorId === actorId && (e.canOpenOffer || e.canDeliver)) ?? [];
      const meeting = available.find(e => e.hasSavedOffer) ?? available.find(e => e.form === "bond") ?? available.find(e => e.canDeliver) ?? available[0];
      if (actorId === "marietta" && gift?.basisId && (!meeting || !gift.session?.deferred)) {
        return {kind: "gift" as const, eventId: gift.eventId, basisId: gift.basisId};
      }
      return meeting && {kind: "meeting" as const, ...meeting};
    }
    return {
      daily,
      availableActorIds: mansion ? mansion.availableActorIds : null,
      greetings: mansion?.greetings,
      actorLocation(actorId: string, _phase: "dawn" | "day" | "dusk" | "night") {
        return mansion ? mansion.actorLocations[actorId] ?? null : undefined;
      },
      eventSignal(actorId: string): MansionEventBadge | undefined {
        const entry = entrance(actorId);
        if (!entry) return undefined;
        if (entry.kind === "gift") return {card: {form: "mainline"}, status: "gift", role: "gift", actionPhase: null};
        return {
          eventId: entry.eventId,
          card: { form: entry.form },
          status: entry.status,
          role: entry.role,
          actionPhase: entry.actionPhase,
          canDeliver: entry.canDeliver,
        };
      },
      openCharacterEvent(actorId: string): boolean {
        if (pendingSettlement) return true;
        const entry = entrance(actorId);
        if (!entry) return false;
        if (entry.kind === "gift") {
          void session.dispatch({type: "begin-story", eventId: entry.eventId, basisId: entry.basisId});
          return true;
        }
        return openHostedScene(entry.eventId);
      },
    };
  }, [daily, mansion, pendingSettlement, gift, session]);
}
