import { useMemo } from "react";
import type { AnyGameRecord } from "../../game-application";
import { directorView } from "../../game-runtime/airp-director-view";
import type { CommittedBatch, GameSession } from "../session";
import { dispatchDirector } from "./dispatch";

export type MansionDay = {
  weather: "clear" | "cloudy" | "overcast" | "rain";
  morningNote?: string;
  activityPhases: number[];
  nextPhase: number;
  confirmAdvance: boolean;
  sofa?: {eventId: string; required: boolean; title: string; canOpenOffer: boolean; open: () => void}[];
  advance: () => Promise<CommittedBatch | null>;
};

export type MansionEventBadge = {
  eventId?: string;
  card: { form: string };
  status: string;
  role: string;
  actionPhase: number | null;
  canDeliver?: boolean;
};

/** A hosted scene can stay open across navigation to the map. */
export function useSceneBlock(): { message: string; label: string; settling: boolean; resume: () => void } | null {
  return null;
}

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
    daily: null as MansionDay | null,
    greetings: undefined as Record<string, string> | undefined,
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
