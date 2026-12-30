/** The standalone client already has AirpGameGate. Koma binds these ports at build time. */
export type ExpeditionSelection = {
  routeId: string;
  partyIds: string[];
  itemIds: string[];
  supplyQuantities?: Record<string, number>;
};
export type DepartureProps = {
  names: Record<string, string>;
  onDepart: (destination: string) => void;
};
export const requestExpedition: ((selection: ExpeditionSelection) => Promise<{ok: boolean; error?: string}>) | undefined = undefined;
export function DepartureConfirmation(_props: DepartureProps) { return null; }
export function BattleEncounter() { return null; }
