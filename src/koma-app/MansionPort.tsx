import { useMemo, useSyncExternalStore } from "react";
import type { AnyGameRecord } from "../game-application";
import type { GameSession } from "../game-client/session";
import type { MansionEventBadge } from "../game-client/airp-director/mansion-port";
import { getHostedActivity, sendHostedCommand, subscribeHostedActivity, surface } from "./runtime";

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

export function useMansionOverlayState(_record: AnyGameRecord | null) {
  const view = useSurfaceView();
  const activity = useHostedActivity();
  const activeOffer = !!(view && "offerState" in view && view.offer && view.offerState && !view.offerState.paused);
  const openingOffer = activity.busy && activity.action === "performOffer";
  return {
    overlayOpen: activeOffer || openingOffer || (!!activity.error && activity.action === null),
    locked: activeOffer || openingOffer,
    legacyAirpAllowed: false,
  };
}

export function useMansionDirector(_record: AnyGameRecord | null, _session: GameSession) {
  const view = useSurfaceView();
  const mansion = view && "mansion" in view ? view.mansion : null;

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
      const entry = mansion?.entrances.find(e => e.actorId === actorId && e.canOpenOffer);
      if (!entry) return false;
      if (entry.hasSavedOffer) {
        void sendHostedCommand("readOffer", { type: "resume", eventId: entry.eventId }, "继续邀约");
      } else {
        void sendHostedCommand("performOffer", { eventId: entry.eventId, locationId: entry.locationId }, "正在准备邀约演出");
      }
      return true;
    },
  }), [mansion]);
}
