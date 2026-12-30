import { isAirpGameVersion, type ValidatedD5Catalog } from "../../game-core/contracts";
import { airpPhaseIndex, createD5ExpeditionEngine, D5_RUN_READERS, type D5Departure, type D5RunReaders } from "../../game-core/session";
import type { HeadRef } from "../contracts";
import type { D5GameRecord, D5Store } from "../versions/d5-contracts";
import { validateD5Record } from "../versions/d5-validate";
import { sameHead } from "../transaction";
import { createSettlementLedger } from "../airp-settlement/service";
import type { SettlementHostPort } from "../airp-settlement/contracts";
import type { ExpeditionDocument, ExpeditionGMHostPort } from "../airp-expedition-gm/contracts";
import type { NodeHostPort } from "../airp-expedition-play/contracts";
import type { LowMaterial } from "../airp-low/contracts";
import { gameClone, gameHash, projectGameGm, projectGameNode } from "./projection";
import type { AirpGameState } from "./contracts";
import { reduceAirpGameCommit, type AirpGameChange } from "./commit";
import { gameSettlementPolicy } from "./policy";
import { pendingHomeBoundary } from "./home";
import { recordMemoryContext } from "../airp-memory/d5";
import { createD5Application } from "../versions/d5-service";
import type { DirectorCommand } from "../airp-director/contracts";
import { directorStage } from "../airp-director/jobs";
import { copyOriginHeads, copyWorldHead } from "../versions/d5-copy-evidence";

/** Formal D5 owning-save adapters. No second gameplay root, wallet or drop implementation. */
export function createAirpGameHost(store: D5Store, catalog: ValidatedD5Catalog, saveId: string, readers: D5RunReaders = D5_RUN_READERS) {
  let cached: D5GameRecord | undefined, cachedJson: string | undefined;
  async function read() {
    const raw = await store.read(saveId);
    if (!raw || !isAirpGameVersion(raw.contentRef.contentVersion)) throw Error("请选择新的 AIRP 游戏档；旧档不会自动升级。");
    if (raw.head.saveId !== saveId) throw Error("读取的档案与当前存档不匹配。");
    const json = JSON.stringify(raw);
    if (cached && json === cachedJson) return cached;
    cached = validateD5Record(raw, catalog, readers, cached); cachedJson = JSON.stringify(cached); return cached;
  }
  async function registerCommissions() {
    const r = await read();
    if (!r.airpDirector || r.airpDirector.commissionVersion === 1) return r;
    if (r.snapshot.run) throw Error("请先结束当前远征，再更新委托登记。");
    const result = await createD5Application(catalog, store, readers).dispatch({protocolVersion: 4, saveId, expectedHead: r.head,
      clientRequestId: `commission-registration:${r.head.epoch}:${r.head.revision}`, command: {type: "airp-director-enable-commissions"}});
    if (!result.ok) throw Error(result.error.message);
    return read();
  }
  async function enableResidents(command: Extract<DirectorCommand, {type: "airp-director-enable-residents"}>, expectedHead?: HeadRef) {
    const r = await read(), state = r.airpDirector, game = r.airpGame;
    if (expectedHead && !sameHead(r.head, expectedHead)) return r;
    // Finish saved requests and settlements with their original inputs first.
    if (r.snapshot.run || pendingHomeBoundary(r) || state?.reading && !state.reading.completed && !state.reading.paused ||
      state?.jobs.some(j => j.attempts.some(a => a.status === "running") || directorStage(j) === "scene-plan") ||
      game?.settlement.jobs.some(j => j.status !== "applied") ||
      Object.values(game?.nodes ?? {}).some(n => n.jobs.some(j => j.status === "open")) ||
      game?.gm.jobs.some(j => !["cancelled", "started"].includes(j.status))) return r;
    const result = await createD5Application(catalog, store, readers).dispatch({protocolVersion: 4, saveId, expectedHead: r.head,
      clientRequestId: `resident-registration:${r.head.epoch}:${r.head.revision}`, command});
    if (!result.ok) throw Error(result.error.message);
    return read();
  }
  async function commit(change: AirpGameChange) {
    const proposal = reduceAirpGameCommit(await read(), catalog, change, readers);
    const result = await store.commit(proposal);
    if (result.receipt.status !== "committed") throw Error("存档提交冲突，请重新读取。");
    cached = proposal.candidate;
    cachedJson = JSON.stringify(cached);
    return read();
  }
  const settlementSnapshot = (r: D5GameRecord) => {
    const memoryView = recordMemoryContext(r);
    return { head: r.head, worldHead: r.airpGame!.worldHead, originHeads: copyOriginHeads(r), originWorldHead: copyWorldHead(r) ?? r.airpGame!.worldHead, ledger: r.airpGame!.settlement, appliedItemOperations: [], ...(memoryView ? {memoryView} : {}) };
  };
  const gm: ExpeditionGMHostPort = {
    async read(options) { return projectGameGm(await read(), catalog, options?.refresh); },
    async commit(command) {
      return projectGameGm(await commit({kind: "gm", command}), catalog);
    },
  };
  const nodes: NodeHostPort = {
    async read() { return projectGameNode(await read(), catalog); },
    async commit(command) {
      return projectGameNode(await commit({kind: "node", command}), catalog);
    },
  };
  const settlement: SettlementHostPort = {
    async read() { return settlementSnapshot(await read()); },
    async commit(command) {
      return settlementSnapshot(await commit({kind: "settlement", command}));
    },
  };
  async function initialize(material: LowMaterial) {
    const r = await read();
    const policy = gameSettlementPolicy(catalog, r.airpDirector?.residentCast);
    const old = r.airpGame;
    if (old) {
      if (!r.airpDirector?.residentCast || policy.actorIds.every(id => old.settlement.policy.actorIds.includes(id))
        && material.sources.every(s => old.material.sources.some(d => d.id === s.id && d.sha256 === s.sha256))) return r;
      // Only future frames may use the new cast and policy.
      if (r.snapshot.run || old.settlement.jobs.some(j => j.status !== "applied")
        || Object.values(old.nodes).some(n => n.jobs.some(j => j.status === "open"))
        || old.gm.jobs.some(j => !["cancelled", "started"].includes(j.status))) return r;
      const next = {
        ...old, material,
        settlement: {...old.settlement, policy, state: {...old.settlement.state, policyId: policy.id}},
      };
      return commit({kind: "prepare", command: {expectedHead: r.head, next}});
    }
    const next: AirpGameState = {
      version: 1, worldHead: r.head, material, preparation: null, gm: {version: 1, jobs: []}, nodes: {},
      settlement: createSettlementLedger(policy, {
        protocol: 1, policyId: policy.id, head: r.head,
        phase: airpPhaseIndex(r.snapshot.campaign.clock.day, r.snapshot.campaign.clock.phase),
        actors: [], affinity: [],
      }),
    };
    return commit({kind: "prepare", command: {expectedHead: r.head, next}});
  }
  return { read, gm, nodes, settlement, registerCommissions, enableResidents, initialize,
    async prepare(departure: D5Departure, material: LowMaterial, intent = "沿选定路线探索，承接当前队伍与已经接受的委托。", appraiser?: Omit<ExpeditionDocument, "triggerIds">) {
      let r = await read(); if (r.snapshot.run || r.airpDirector?.reading && !r.airpDirector.reading.paused && !r.airpDirector.reading.completed) throw Error("请先结束当前远征或交谈。");
      if (pendingHomeBoundary(r)) throw Error("请先整理本次反馈或选择仅记程序事实。");
      createD5ExpeditionEngine(catalog).create(gameClone(r.snapshot.campaign), gameClone(departure));
      r = await registerCommissions();
      if (r.airpGame && r.airpDirector?.residentCast) r = await initialize(material);
      const old = r.airpGame, active = old?.gm.jobs.find(j => !["cancelled", "started"].includes(j.status));
      if (active) {
        if (gameHash(old!.preparation?.departure) === gameHash(departure)) return r;
        throw Error("请先取消或继续已保存的出征安排。");
      }
      if (old?.settlement.jobs.some(j => j.status !== "applied") || Object.values(old?.nodes ?? {}).some(n => n.jobs.some(j => j.status === "open"))) throw Error("请先完成上一场的阅读与结算。");
      const actorIds = [...departure.partyIds, ...(r.airpDirector?.events.filter(e => ["accepted", "waiting-action", "feedback", "ready"].includes(e.status)).flatMap(e => e.card.actorIds) ?? [])];
      const documents = material.sources.filter(s => s.kind !== "character" || actorIds.includes(s.id)).map(s => ({ id: s.id, kind: s.kind === "character" ? "character" as const : s.kind === "player" ? "player" as const : "world" as const, text: s.text, digest: s.sha256, triggerIds: [departure.routeId] }));
      if (appraiser) {
        if (appraiser.id !== "tibby" || appraiser.kind !== "character") throw Error("鉴定物规划需要缇比完整角色卡。");
        if (!documents.some(d => d.id === appraiser.id)) documents.push({...appraiser, kind: "character", triggerIds: [departure.routeId]});
      }
      const policy = gameSettlementPolicy(catalog, r.airpDirector?.residentCast);
      const initial: AirpGameState = old ? gameClone(old) : { version: 1, worldHead: gameClone(r.head), material: gameClone(material), preparation: { departure, intent, documents }, gm: { version: 1, jobs: [] }, nodes: {},
        settlement: createSettlementLedger(policy, { protocol: 1, policyId: policy.id, head: r.head, phase: airpPhaseIndex(r.snapshot.campaign.clock.day, r.snapshot.campaign.clock.phase), actors: [], affinity: [] }) };
      initial.preparation = { ...(appraiser ? {appraisalPlanVersion: 1 as const} : {}), commissionRewardVersion: 1, departure: gameClone(departure), intent, documents };
      // Only at a fresh departure with no unfinished old nodes; frozen old inputs stay intact.
      if (initial.settlement.policy.id === "airp-game-memory-1") {
        initial.settlement.policy = policy; initial.settlement.state.policyId = policy.id;
      }
      // Validate route, equipment, complete cards and source projection before persistence.
      projectGameGm({ ...r, airpGame: initial }, catalog);
      return commit({kind: "prepare", command: {expectedHead: r.head, next: initial}});
    },
  };
}
