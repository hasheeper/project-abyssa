import { connectSurface } from "@koma/protocol/surface";
import type { Json } from "@koma/protocol";
import type { AnyGameRecord, D5Request, D5Receipt, ReceiptError } from "../game-application";
import { sameHead } from "../game-runtime/views";
import type { AbyssaView } from "./server-entry";

type Active = Extract<AbyssaView, { record: object }>;
type Reply = { ok: true; receipt: D5Receipt } | { ok: false; error: ReceiptError };
export let surface: Awaited<ReturnType<typeof connectSurface<AbyssaView>>>;

export async function connect() {
  surface = await connectSurface<AbyssaView>({
    appId: "abyssa", startsAtTitle: true,
    decode(value) {
      const view = value as AbyssaView;
      if (!view || (view.record === null ? view.route !== "title" :
        view.record?.schemaVersion !== 4 || view.record.contentRef.contentVersion !== 28 || !view.queries)) {
        throw Error("作品数据版本不匹配");
      }
      return view;
    },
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
    const response = await send().catch(reason => {
      if (!closed && reason?.name === "TimeoutError") return send();
      throw reason;
    });
    if (closed || epoch !== surface.sessionEpoch) return conflict;
    return { ...response.result as Reply, replayed: response.replayed };
  }
  return {
    application: {open, dispatch, resumeEnemyTurn: dispatch}, queries,
    newId: () => crypto.randomUUID(), newSeed: () => 0,
    close() { closed = true; },
  };
}

// Host replacements remount the entire shell. In-flight local commands read
// their own committed view in GameSession before dispatching continuations.
export function observeCommits(_locator: unknown, refresh: () => Promise<void>) {
  const stop = surface.subscribe((_next, _previous, continuous, completed) => {
    if (continuous && !completed) void refresh();
  });
  return {notify() {}, close: stop};
}
