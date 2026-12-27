import type { AnyGameRecord } from "../game-application";
import type { CommissionView } from "../game-runtime/airp-commission-view";
import { surface } from "./runtime";

export type { CommissionView };

export const commissionRouteName = (id: string) =>
  ({ "old-manor.maintenance": "旧庄园 · 维护巡守", "old-manor.first-clear": "旧庄园 · 首次探索", "tide-reef.ordinary": "潮汐岩窟" })[id] ?? id;

/** Read public server-projected commissions in Koma Stage mode (zero private GM state). */
export function directorCommissions(_record: AnyGameRecord | null, routeId?: string): CommissionView[] | null {
  const view = surface?.view;
  if (!view || !view.record || !("commissions" in view) || !view.commissions) return null;
  const list = view.commissions as CommissionView[];
  if (!routeId) return list;
  return list.map(task => {
    const matchesRoute = task.routeId === routeId;
    if (matchesRoute) return { ...task, matchesRoute: true };
    if (task.state === "ready" || task.state === "registration") {
      return {
        ...task,
        matchesRoute: false,
        state: "elsewhere",
        status: "本路线不推进",
        hint: `委托保留；需前往${task.route}。`,
      };
    }
    return { ...task, matchesRoute: false };
  });
}
