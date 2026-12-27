import type { D5GameRecord } from "../game-application";
import { parseHead } from "../game-application/parse";
import { parseJson } from "../game-core/contracts";

type Fact = D5GameRecord["facts"][number];
export type StoredGame = Omit<D5GameRecord, "commits" | "facts"> & {
  requests: string[];
  facts: (Fact | string)[];
};

// Commit links are already in Stage. D5 replay needs the ordered request ids
// and the rule evidence, including both facts emitted by a terminal command.
export function pack(record: D5GameRecord): StoredGame {
  const { commits, facts, ...game } = record;
  // Ledger sorts object keys. Legacy director requests hash the original
  // expression order and JSON text of GM handoffs, including their field order.
  const stored = facts.map(fact => {
    if (fact.kind === "airp-director" || fact.kind === "airp-game") return JSON.stringify(fact);
    return fact;
  });
  return { ...game, facts: stored, requests: commits.map(commit => commit.requestId) };
}

export function unpack(game: StoredGame): D5GameRecord {
  const { requests, facts: stored, ...data } = game;
  // The director also embeds ordinary evidence heads verbatim in its messages.
  // Keep reading object facts from earlier checkpoints. Full replay follows.
  const facts = stored.map(value => {
    const fact = typeof value === "string" ? parseJson(value) as Fact : value;
    return { ...fact, source: parseHead(fact.source) };
  });
  const commits: D5GameRecord["commits"] = [];
  for (const fact of facts) {
    const revision = fact.source.revision;
    if (revision === commits.length) {
      const kind = fact.kind === "progression" ? fact.payload.type
        : fact.kind === "save-created" ? "create" : fact.kind;
      commits.push({ ref: fact.source, previous: commits.at(-1)?.ref ?? null,
        requestId: requests[revision], kind, factIds: [] });
    }
    if (!commits[revision]) throw Error("存档的进度序号不连续");
    commits[revision].factIds.push(fact.id);
  }
  if (requests.length !== commits.length) throw Error("存档的请求与事实数量不匹配");
  return { ...data, head: parseHead(data.head), facts, commits };
}
