import { useMemo, useSyncExternalStore } from "react";
import type { AnyGameRecord } from "../game-application";
import type { GameSession } from "../game-client/session";
import type { MansionEventBadge } from "../game-client/airp-director/mansion-port";
import { enterAndOpenScene, getHostedActivity, sendHostedCommand, subscribeHostedActivity, surface } from "./runtime";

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

const SCENE_ACTIONS = new Set([
  "enterScene",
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
  const activeScene = !!(view && "scene" in view && view.scene && !view.scene.paused);
  const pendingSettlement = !!(view && "pendingSettlement" in view && view.pendingSettlement);
  const runningScene = activity.busy && !!activity.action && SCENE_ACTIONS.has(activity.action);
  return {
    overlayOpen: activeScene || pendingSettlement || runningScene || (!!activity.error && activity.action === null),
    locked: activeScene || pendingSettlement || runningScene,
    legacyAirpAllowed: false,
  };
}

export function useMansionDirector(_record: AnyGameRecord | null, _session: GameSession) {
  const view = useSurfaceView();
  const mansion = view && "mansion" in view ? view.mansion : null;
  const activeScene = view && "scene" in view ? view.scene : undefined;
  const pendingSettlement = view && "pendingSettlement" in view ? view.pendingSettlement : undefined;

  return useMemo(() => ({
    availableActorIds: mansion ? mansion.availableActorIds : null,
    actorLocation(actorId: string, _phase: "dawn" | "day" | "dusk" | "night") {
      return mansion ? mansion.actorLocations[actorId] : undefined;
    },
    eventSignal(actorId: string): MansionEventBadge | undefined {
      const entry = mansion?.entrances.find(e => e.actorId === actorId && e.canOpenOffer);
      if (!entry) return undefined;
      return {
        card: { form: entry.form },
        status: entry.status,
        role: entry.role,
        actionPhase: entry.actionPhase,
      };
    },
    openCharacterEvent(actorId: string): boolean {
      if (pendingSettlement) return true;
      const entry = mansion?.entrances.find(e => e.actorId === actorId && e.canOpenOffer);
      if (!entry) return false;
      if (activeScene && activeScene.eventId === entry.eventId) {
        if (activeScene.paused) {
          void sendHostedCommand("readScene", { type: "resume", eventId: entry.eventId }, "回到场景");
        } else if (activeScene.awaitingOpening) {
          void sendHostedCommand("openScene", { eventId: entry.eventId }, "正在准备首轮演出…");
        }
        return true;
      }
      void enterAndOpenScene(entry.eventId, entry.locationId);
      return true;
    },
  }), [mansion, activeScene, pendingSettlement]);
}
