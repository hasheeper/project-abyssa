import { projectLore, type LoreCatalog, type ZoneState } from "@koma/protocol";
import { worldKeywords } from "../content/presentation/airp/source-activation";

export const primaryBook = "abyssa-core";
type LoreScope = {
  task: "daily" | "offer" | "appraisal" | "expedition";
  locationId: string;
  actorIds: string[];
  playerName: string;
  context: string;
  lights?: ZoneState["activeLore"];
};

/** Only current, visible context can trigger a keyword. Never scan the book itself. */
export function sceneLore(catalog: LoreCatalog, scope: LoreScope) {
  const {task, locationId, actorIds, playerName, lights = []} = scope;
  const text = scope.context.toLowerCase();
  const active = [...lights];
  for (const [entryId, words] of Object.entries(worldKeywords)) {
    if (words.some(word => text.includes(word.toLowerCase()))) {
      active.push({bookId: primaryBook, entryId, turn: 1});
    }
  }
  const env = {
    task, locationId, actors: actorIds, household: task === "offer",
    tibby: actorIds.includes("tibby") || task === "appraisal",
  };
  const books = projectLore(catalog, env, {playerName}, active, value => value.replaceAll("{{user}}", () => playerName));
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
