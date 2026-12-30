import type { ValidatedD5Catalog } from "../../game-core/contracts";
import { D5_RUN_READERS, type D5RunReaders } from "../../game-core/session";
import type { HeadRef } from "../contracts";
import type { ExpeditionGMCommit } from "../airp-expedition-gm/contracts";
import type { NodeCommit } from "../airp-expedition-play/contracts";
import type { SettlementHostCommit } from "../airp-settlement/contracts";
import { settleStageNode } from "../airp-expedition-play/stage";
import { shareSettlement } from "../airp-settlement/share";
import { sameHead } from "../transaction";
import type { D5GameRecord, D5Receipt } from "../versions/d5-contracts";
import { d5FactId, validateD5Record, validateD5Receipt } from "../versions/d5-validate";
import type { AirpGameProof, AirpGameState } from "./contracts";
import { projectGMShare, readGMShare, sameGMShareContent } from "./gm-share";
import { airpGameHash, currentGamePlan, gameClone, gameHash, rebaseAirpGame } from "./projection";

/** Internal proposals from the rule services, never raw player or model input. */
export type AirpGameChange =
  | { kind: "prepare"; command: { expectedHead: HeadRef; next: AirpGameState } }
  | { kind: "gm"; command: ExpeditionGMCommit }
  | { kind: "node"; command: NodeCommit }
  | { kind: "settlement"; command: SettlementHostCommit };

function applyChange(record: D5GameRecord, change: AirpGameChange) {
  if (change.kind === "prepare") {
    record.airpGame = gameClone(change.command.next);
    return;
  }
  const game = record.airpGame;
  if (!game) throw Error("请先初始化远征与场景记录。");
  if (change.kind === "gm") {
    if (change.command.change?.plan.events.length) throw Error("本批只关联已有委托，不发布GM新卡。");
    game.gm = gameClone(change.command.next);
    // Hosted jobs can only confirm or cancel this immutable frame. Keep its originals once.
    if (game.preparation && currentGamePlan(record)?.stageRequestId) game.preparation.documents = [];
    return;
  }
  if (change.kind === "node") {
    if (!sameHead(game.worldHead, change.command.expectedWorldHead)) throw Error("场景状态已改变。");
    const plan = currentGamePlan(record);
    if (!plan) throw Error("请恢复已保存的出征交接。");
    game.nodes[plan.id] = gameClone(change.command.next);
    return;
  }
  if (change.command.effects.some(effect => effect.kind === "item")) {
    throw Error("不能通过叙事结算重复发放程序掉落。");
  }
  if (!sameHead(game.worldHead, change.command.expectedWorldHead)) throw Error("结算输入已经过期。");
  game.settlement = gameClone(change.command.next);
}

/** Reduce one step against an already validated D5 head. The caller owns persistence. */
export function reduceAirpGameCommit(
  before: D5GameRecord,
  catalog: ValidatedD5Catalog,
  change: AirpGameChange,
  readers: D5RunReaders = D5_RUN_READERS,
) {
  const expected = change.command.expectedHead;
  if (!sameHead(before.head, expected)) throw Error("存档已改变，请重新读取后继续。");
  const next = gameClone(before);
  next.head = { ...before.head, revision: before.head.revision + 1 };
  applyChange(next, change);
  const world = (change.kind === "node" && change.command.kind === "observation")
    || (change.kind === "settlement" && change.command.kind === "settlement");
  if (world) rebaseAirpGame(next);
  const { saveId, epoch, revision } = next.head;
  const factId = d5FactId(saveId, epoch, revision, 0);
  if (world && change.kind === "node" && next.airpDirector && next.snapshot.run?.kind === "expedition") {
    const settled = settleStageNode(catalog, next, next.airpDirector, next.snapshot.run.state, next.head, factId, next.snapshot.campaign.clock);
    if (settled) settled.job.settlementId = settled.taskId;
  }
  const game = next.airpGame!;
  const proof: AirpGameProof = { version: 1, kind: change.kind, world, stateHash: airpGameHash(game) };
  const previousShare = readGMShare(before.facts, before.retractedFactIds);
  // Keep opted-in history complete even when a later job uses an older context.
  if ((next.airpDirector?.lowContextVersion ?? 0) >= 17 || previousShare) {
    const share = projectGMShare(next);
    if (!previousShare || !sameGMShareContent(previousShare, share)) proof.gmShare = share;
  }
  if (change.kind === "settlement" && world && game.settlement.receipts.length > before.airpGame!.settlement.receipts.length) {
    proof.settlement = shareSettlement(game.settlement, game.settlement.receipts.at(-1)!.taskId);
  }

  // One Stage request can contain several D5 steps. Each step has its own replay identity.
  const fingerprint = gameHash({ expected, proof });
  const requestId = `airp-game:${fingerprint}`;
  next.facts.push({
    version: 4, id: factId, source: next.head, origin: "present", runRef: null, originRef: null,
    worldTime: next.snapshot.campaign.clock, visibility: "party", kind: "airp-game", payload: proof,
  });
  next.commits.push({ ref: next.head, previous: before.head, requestId, kind: "airp-game", factIds: [factId] });
  const receipt: D5Receipt = {
    version: 4, contentRef: catalog.ref, saveId, epoch, requestId, fingerprint, status: "committed",
    before: before.head, after: next.head, error: null, events: [], factIds: [factId], airpGame: proof,
  };
  const candidate = validateD5Record(next, catalog, readers, before);
  return {
    saveId, epoch, expectedHead: before.head, requestId, fingerprint, candidate,
    receipt: validateD5Receipt(receipt, catalog),
  };
}
