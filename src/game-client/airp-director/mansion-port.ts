import { useMemo } from "react";
import type { AnyGameRecord } from "../../game-application";
import { directorView } from "../../game-runtime/airp-director-view";
import type { GameSession } from "../session";
import { dispatchDirector } from "./dispatch";

export type MansionEventBadge = {
  card: { form: string };
  status: string;
  role: string;
  actionPhase: number | null;
};

export function useMansionOverlayState(record: AnyGameRecord | null) {
  const reading = record?.schemaVersion === 4 ? record.airpDirector?.reading : null;
  return {
    overlayOpen: !!reading,
    locked: !!reading && !reading.paused && !reading.completed,
    legacyAirpAllowed: true,
  };
}

export function useMansionDirector(record: AnyGameRecord | null, session: GameSession) {
  const director = useMemo(() => directorView(record), [record]);
  return useMemo(() => ({
    availableActorIds: director ? director.context.world.availableActorIds : null,
    actorLocation(actorId: string, phase: "dawn" | "day" | "dusk" | "night") {
      return director ? director.context.capabilities.locations[actorId]?.[phase] : undefined;
    },
    eventSignal(actorId: string): MansionEventBadge | undefined {
      return director?.entrances.find(e => e.actorId === actorId)?.event;
    },
    openCharacterEvent(actorId: string): boolean {
      const entry = director?.entrances.find(
        e => e.actorId === actorId && !(e.event.actionPhase !== null && e.event.role === "action"),
      );
      if (!entry) return false;
      void dispatchDirector(session, { type: "airp-director-open", eventId: entry.event.id });
      return true;
    },
  }), [director, session]);
}
