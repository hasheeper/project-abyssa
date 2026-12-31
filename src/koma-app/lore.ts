import { projectLore, sharedBy, type LoreCatalog, type ZoneState, type WriterPerspective } from "@koma/protocol";
import { worldKeywords } from "../content/presentation/airp/source-activation";

export const primaryBook = "abyssa-core";
type LoreScope = {
  task: "daily" | "offer" | "appraisal" | "expedition";
  locationId: string;
  actorIds: string[];
  playerName: string;
  context: string;
  lights?: ZoneState["activeLore"];
  inherited?: NonNullable<WriterPerspective["deck"]>["lore"];
};

// Match subjects in the visible scene, never other entries or a resident's name alone.
const subjects: Record<string, Record<string, string[]>> = {
  [primaryBook]: {
    economy: ["经费", "报销", "预算", "修缮", "公款", "账本", "算账", "小队资金"],
    "abyssal-court": ["王庭", "魔族领主", "王庭摄政"],
    "human-realms": worldKeywords["human-realms"],
    institutions: ["教廷", "教会", "教义", "什一税", "永夜看守"],
    dice: worldKeywords.dice,
  },
  "abyssa-reference": {
    coins: ["里拉", "银币", "金币", "铜板", "铜币", "旧币", "报价", "价格"],
    metals: ["圣白银", "黯秘银", "赤铜", "贵金属"],
    exchange: ["汇兑", "换汇", "火耗", "重熔"],
    trade: ["商路", "跨境贸易"],
    gear: ["装备维护", "装备耐久"],
    covenant: ["贡赋", "禁约", "征召义务"],
    seats: ["四席", "军务与防卫席", "典籍与法术席", "内务与结界席", "外事与公库席"],
    safeguards: ["归还线", "口袋原生质", "契约符"],
    patrols: ["近域巡查", "深远征伐"],
  },
};

export function sceneLore(catalog: LoreCatalog, scope: LoreScope) {
  const {task, locationId, actorIds, playerName, lights = [], inherited = []} = scope;
  const text = scope.context.toLowerCase();
  const active = [...lights];
  for (const [bookId, entries] of Object.entries(subjects)) {
    for (const [entryId, words] of Object.entries(entries)) {
      if (words.some(word => text.includes(word))) active.push({bookId, entryId, turn: 1});
    }
  }
  const env = {
    task, locationId, actors: actorIds, household: task === "offer",
    tibby: actorIds.includes("tibby") || task === "appraisal",
    returnThread: /归还线|团灭|濒死/.test(text),
    protoplasm: /黑泥|原生质/.test(text),
    housekeeping: /家务|厨房|补给|温室|合成|储物|修缮|公款|账本|小队资金/.test(text),
  };
  // Re-evaluate grants, matches and mounts on the current edition, including old saved lights.
  const visible = catalog.filter(book => book.enabled !== false).map(book => ({
    // The demo has no private Lv.3 scene. Old light references never grant that authority.
    ...book, entries: book.entries.filter(entry => sharedBy(entry.knownBy, actorIds) &&
      !(book.bookId === primaryBook && /^(elora|eustice|kororo|norma|marietta)-past$/.test(entry.id))),
  }));
  const books = projectLore(visible, env, {playerName},
    [...active, ...inherited.map(ref => ({...ref, turn: 1}))], value => value.replaceAll("{{user}}", () => playerName));
  for (const book of books) {
    for (const entry of book.entries) {
      if (!entry.active || entry.activation !== "gm") continue;
      const matches = (ref: {bookId: string; entryId: string}) => ref.bookId === book.bookId && ref.entryId === entry.id;
      if (lights.some(matches)) continue;
      entry.reason = active.some(matches) ? "本轮场景命中" : "承接前场词条";
    }
  }
  const primary = books.find(book => book.bookId === primaryBook && book.scope === "primary");
  const present = new Set(primary?.entries.filter(e => e.active).map(e => e.id));
  const required = ["world", "current", "player", ...actorIds];
  if (env.tibby) required.push("tibby");
  if (task === "daily") required.push("household-guidance");
  for (const id of required) {
    if (!present.has(id)) throw Error("主世界书缺少必要词条 " + id);
  }
  return books;
}
