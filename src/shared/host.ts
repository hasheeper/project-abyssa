// Presentation hints and unfinished input belong to one mounted branch.
const hints = new Map<string, string>();
export const transientStorage = {
  getItem: (key: string) => hints.get(key) ?? null,
  setItem(key: string, value: string) { hints.set(key, value); },
  removeItem(key: string) { hints.delete(key); },
  clear() { hints.clear(); },
};
export const sessionHints = () => import.meta.env.MODE === "koma" ? transientStorage : window.sessionStorage;
export const preferences = () => import.meta.env.MODE === "koma" ? transientStorage : window.localStorage;

export const host = {
  identity: (): { saveId: string; epoch: string; expeditionId?: string; memory?: { id: string; attempt: number } } | null => null,
  readReplay: (_id: string): Promise<unknown> => Promise.reject(Error("未连接宿主")),
  title: (_visible: boolean) => {},
};
