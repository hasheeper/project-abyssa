import { connectSurface } from "@koma/protocol/surface";
import { failureMessages, type Json, type SurfaceActivity } from "@koma/protocol";
import type { AnyGameRecord, D5Request, D5Receipt, ReceiptError } from "../game-application";
import { sameHead } from "../game-runtime/views";
import type { AbyssaView } from "./server-entry";
import { contentVersion } from "./version";

type Active = Extract<AbyssaView, { record: object }>;
type Reply = { ok: true; receipt: D5Receipt } | { ok: false; error: ReceiptError };
export let surface: Awaited<ReturnType<typeof connectSurface<AbyssaView>>>;

const LONG_ACTIONS = new Set([
  "planExpedition",
  "performEncounter",
  "respondEncounter",
  "planDay",
  "enterScene",
  "openScene",
  "respondScene",
  "submitSceneSettlement",
]);

function describeHostedError(reason: unknown): string {
  if (reason instanceof DOMException && reason.name === "TimeoutError") {
    return "模型响应超时，后台可能仍在处理，请稍候刷新或重试。";
  }
  if (reason instanceof Error && reason.name === "TimeoutError") {
    return "模型响应超时，后台可能仍在处理，请稍候刷新或重试。";
  }
  if (reason instanceof Error && reason.message) return reason.message;
  return "操作未能完成，请重试。";
}

const ACTIVITY_LABELS: Record<string, string> = {
  expedition: "正在安排本趟远征…",
  director: "导演正在统筹当前情境…",
  inspecting: "正在核对当前档案事实…",
  recalling: "正在查阅本场相关往事与世界书…",
  planning: "正在整理今日洋馆日程…",
  curating: "正在调焦本场上下文…",
  directing: "正在记录本轮场记…",
  writing: "正在编排本轮演出对白…",
  settling: "正在整理本场分幕与记忆…",
};

export type HostedActivity = {
  busy: boolean;
  action: string | null;
  label: string;
  error: string;
  backgroundError: string;
};
let activity: HostedActivity = { busy: false, action: null, label: "", error: "", backgroundError: "" };
const activityListeners = new Set<() => void>();
function emitActivity(next: HostedActivity) {
  activity = next;
  for (const listener of activityListeners) listener();
}
export function subscribeHostedActivity(listener: () => void) {
  activityListeners.add(listener);
  return () => { activityListeners.delete(listener); };
}
export function getHostedActivity() {
  return activity;
}
export function clearHostedActivityError() {
  if (activity.error || activity.backgroundError) {
    emitActivity({ ...activity, error: "", backgroundError: "" });
  }
}

let localPlayDepth = 0;

export async function sendHostedCommand(action: string, payload: Json, label = ""): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  if (!surface) return { ok: false, error: "尚未连接 Koma Stage。" };
  if (activity.busy) return { ok: false, error: "已有进行中的操作，请稍候。" };
  const epoch = surface.sessionEpoch;
  emitActivity({ busy: true, action, label, error: "", backgroundError: "" });
  const onActivity = (ev: SurfaceActivity) => {
    if (epoch !== surface.sessionEpoch || !activity.busy) return;
    const nextLabel = ACTIVITY_LABELS[ev.key];
    if (nextLabel && nextLabel !== activity.label) {
      emitActivity({ ...activity, label: nextLabel });
    }
  };
  try {
    const send = surface.prepareCommand(action, payload);
    const response = await send(undefined, false, onActivity).catch(reason => {
      if (epoch === surface.sessionEpoch && reason?.name === "TimeoutError") return send(undefined, false, onActivity);
      throw reason;
    });
    if (epoch !== surface.sessionEpoch) {
      return { ok: false, error: "分支已切换。" };
    }
    const res = response.result as { ok?: boolean; error?: { message?: string } } | null;
    if (res && typeof res === "object" && res.ok === false) {
      const message = res.error?.message ?? "操作未完成，请重试。";
      emitActivity({ busy: false, action: null, label: "", error: message, backgroundError: "" });
      return { ok: false, result: res, error: message };
    }
    emitActivity({ busy: false, action: null, label: "", error: "", backgroundError: "" });
    return { ok: true, result: res };
  } catch (reason) {
    if (epoch !== surface.sessionEpoch) return { ok: false, error: "分支已切换。" };
    const message = describeHostedError(reason);
    emitActivity({ busy: false, action: null, label: "", error: message, backgroundError: "" });
    return { ok: false, error: message };
  }
}

export async function enterAndOpenScene(eventId: string, locationId: string, sofa = false) {
  const entered = await sendHostedCommand(sofa ? "enterSofa" : "enterScene", { eventId, locationId }, "正在进入洋馆场景…");
  if (!entered.ok) return entered;
  return sendHostedCommand("openScene", { eventId }, "正在准备首轮演出…");
}

export async function connect() {
  surface = await connectSurface<AbyssaView>({
    appId: "abyssa",
    startsAtTitle: true,
    timeoutMs: action => LONG_ACTIONS.has(action) ? 600_000 : 30_000,
    decode(value) {
      const view = value as AbyssaView;
      if (!view || (view.record === null ? view.route !== "title" :
        view.record?.schemaVersion !== 4 || view.record.contentRef.contentVersion !== contentVersion || !view.queries)) {
        throw Error("作品数据版本不匹配");
      }
      return view;
    },
  });
  surface.onSessionReset(() => {
    localPlayDepth = 0;
    emitActivity({ busy: false, action: null, label: "", error: "", backgroundError: "" });
  });
  surface.onBackgroundError((_id, err) => {
    const message = (err.kind && failureMessages[err.kind]) || "后台场景整理未能完成，可重试或改用仅记程序事实。";
    emitActivity({ ...activity, backgroundError: message });
  });
  return surface;
}

// Animation batches can query both sides of a commit after the host advances.
const models = new WeakMap<object, Active["queries"]>();
function query<K extends keyof Active["queries"]>(key: K) {
  return (record: AnyGameRecord) => {
    const data = models.get(record);
    if (!data) throw Error("这份进度已经失效");
    return data[key];
  };
}
const queries = {
  archive: query("archive"), memory: query("memory"), mansionTime: query("mansionTime"),
  tutorial: query("tutorial"), startReward: query("startReward"), shop: query("shop"),
  progression: query("progression"), journey: query("journey"), continuation: query("continuation"),
  codex: query("codex"), memoryJournal: query("memoryJournal"), narrative: () => null,
};
const conflict = {ok: false, error: {code: "conflict", path: "head", message: "进度已变化，请重新读取。"}} as const;

async function open(saveId: string) {
  const view = surface.view;
  if (!view.record || view.record.head.saveId !== saveId) return conflict;
  models.set(view.record, view.queries);
  return {ok: true, record: view.record};
}
export function createManualSaveAttempt(_runtime: unknown, source: AnyGameRecord) {
  return {source, completed: false};
}
export function createBrowserGameReader() {
  return { open, queries, close() {} };
}
export function createBrowserGameRuntime() {
  const epoch = surface.sessionEpoch;
  let closed = false;
  async function dispatch(request: D5Request) {
    const head = surface.view.record?.head;
    if (closed || epoch !== surface.sessionEpoch || !head || !sameHead(head, request.expectedHead)) return conflict;
    const send = surface.prepareCommand("play", request.command as Json);
    localPlayDepth++;
    try {
      const response = await send().catch(reason => {
        if (!closed && epoch === surface.sessionEpoch && reason?.name === "TimeoutError") return send();
        throw reason;
      });
      if (closed || epoch !== surface.sessionEpoch) return conflict;
      return { ...response.result as Reply, replayed: response.replayed };
    } catch (reason) {
      if (closed || epoch !== surface.sessionEpoch) return conflict;
      throw reason;
    } finally {
      if (epoch === surface.sessionEpoch) localPlayDepth--;
    }
  }
  return {
    application: {open, dispatch, resumeEnemyTurn: dispatch}, queries,
    newId: () => crypto.randomUUID(), newSeed: () => 0,
    close() { closed = true; },
  };
}

// Host replacements remount the entire shell. In-flight local `play` commands read
// their own committed view in GameSession; non-`play` Stage commands (planDay,
// enterScene, openScene, respondScene, readScene, leaveScene, settlement) trigger
// refresh so GameSession stays aligned with the head.
export function observeCommits(_locator: unknown, refresh: () => Promise<void>) {
  const stop = surface.subscribe((_next, _previous, continuous, completed) => {
    if (continuous && (!completed || localPlayDepth === 0)) void refresh();
  });
  return {notify() {}, close: stop};
}
