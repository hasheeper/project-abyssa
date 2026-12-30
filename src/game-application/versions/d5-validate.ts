import { settleStageNode } from "../airp-expedition-play/stage";
import { gameCommissionRewards } from "../airp-game/rewards";
import { replayD5Journey, validateD5JourneyEvidence } from "./d5-journey-evidence";
import type { D5ExpeditionState } from "../../game-core/session";
import * as v from "../../game-core/contracts";
import { canonicalSaveJson, poolSaveJson } from "../../game-core/contracts";
import { parseD5Archive } from "./d5-archive";
import type { ValidatedD5Catalog } from "../../game-core/contracts";
import { campaignPhaseIndex, parseD5ProgressEntry, parseD5RunRef, validateD5Snapshot, validateD5EvidenceContent, projectD5Progress } from "../../game-core/session";
import type { D5ProgressEntry, D5ProgressEvent, D5RunReaders, D5RunRef } from "../../game-core/session";
import { parseHead } from "../parse";
import { sameHead } from "../transaction";
import { demoFactId } from "./demo-validate";
import type { D5GameRecord, D5Receipt } from "./d5-contracts";
import { validateD5CombatEvidence, replayD5CombatFact } from "./d5-combat-evidence";
import type { D5CombatEvidence } from "./d5-combat-evidence";
import { createD5MemoryEngine, readD5Battle } from "../../game-core/battle";
import { airpCommandPayload, emptyAirp } from "./airp-replay";
import { emptyAirpOnline, parseAirpOnlineIntent, reduceAirpApplicationCommit, type AirpOnlineState } from "../airp/gameplay";
import type { AirpNarrativeState } from "../../game-core/contracts";
import { emptyAirpDirect, type AirpDirectState } from "../airp-direct-gameplay/contracts";
import { parseAirpDirectIntent } from "../airp-direct-gameplay/parse";
import { parseDirectorIntent } from "../airp-director/parse";
import { emptyDirectorState, type DirectorState } from "../airp-director/contracts";
import { parseAirpGameProof, validateAirpGame } from "../airp-game/validation";
import { enemyTransitionEvidence, memoryVictoryEvidence, visibleJourneyBattle, type EnemyEvidence } from "./enemy-evidence";
import { copyOriginHeads, withCopyEvidence } from "./d5-copy-evidence";

export const d5FactId = demoFactId;
export function d5EvidenceRunRef(e: D5ProgressEvent): D5RunRef | null {
  switch (e.type) {
    case "expedition-started": return { kind: "expedition", id: e.runId };
    case "expedition-settled": return { kind: "expedition", id: e.terminal.runId };
    case "memory-inherited": case "memory-started": return { kind: "memory", id: e.runId, attempt: 1 };
    case "memory-retried": return { kind: "memory", id: e.runId, attempt: e.previousAttempt + 1 };
    case "memory-read": case "memory-advanced": case "memory-left": return e.runRef;
    case "memory-ended": return e.terminal.runRef;
    default: return null;
  }
}
const same = (a: unknown, b: unknown) => canonicalSaveJson(a) === canonicalSaveJson(b);

type VerifiedReplay = { catalog: ValidatedD5Catalog; memory: D5RunReaders["memory"]; expedition: D5RunReaders["expedition"]; requireJourneyHistory: boolean | undefined; baseline: D5RunReaders["baseline"]; entries: D5ProgressEntry[]; requests: Set<string>; retracted: string[]; anchors: string[]; lastCombat: D5CombatEvidence | null; lastJourney: D5ExpeditionState | null; projection: ReturnType<typeof projectD5Progress> | null; ordinaryReturns: number; enemies: readonly EnemyEvidence[]; narrative?: AirpNarrativeState; online?: AirpOnlineState; direct?: AirpDirectState; director?: DirectorState };
const verifiedReplays = new WeakMap<D5GameRecord, VerifiedReplay>();
/** A verified immutable prefix can accelerate append validation; bytes, not head alone, must match. */
export function validateD5Record(raw: unknown, catalog: ValidatedD5Catalog, readers: D5RunReaders = {}, prefix?: D5GameRecord): D5GameRecord {
  poolSaveJson(raw); // Charge identical source/evidence blocks once on disk.
  const r = v.record(raw, "record", ["schemaVersion", "head", "contentRef", "profileId", "snapshot", "commits", "facts", "retractedFactIds", "undoAnchors", "originRef", ...(catalog.data.airp ? ["narrative"] : []), ...(catalog.data.airpOnline ? ["airpOnline"] : []), ...(catalog.data.airpDirect ? ["airpDirect"] : []), ...(catalog.data.airpDirector ? ["airpDirector"] : []), ...(v.isAirpGameVersion(catalog.ref.contentVersion) ? ["airpGame"] : [])]);
  v.choice(r.schemaVersion, [4], "schemaVersion");
  if (!same(r.contentRef, catalog.ref)) v.invalid("contentRef", "Catalog identity differs", "content-mismatch");
  const head = parseHead(r.head), profileId = v.id(r.profileId, "profileId");
  if (profileId !== catalog.data.journey!.defaultProfileId) v.invalid("profileId", "Unknown D5 profile");
  if (v.list(r.undoAnchors, "undoAnchors").length) v.invalid("history", "Unsupported anchor format");
  if (r.originRef !== null) {
    if (!readers.resolveOrigin) v.invalid("originRef", "Origin reader is not installed", "content-unavailable");
    const origin = v.record(r.originRef, "originRef", ["kind", "source"]);
    const sourceHead = parseHead(v.record(origin.source, "source").head);
    if (head.saveId === sourceHead.saveId || head.epoch === sourceHead.epoch) v.invalid("originRef", "A copy needs a new save and epoch");
    let ancestor: unknown = origin.source;
    for(let n=0;ancestor && n<9;n++) {
      const a=v.record(ancestor,"origin.source"), h=parseHead(a.head);
      if(h.saveId===head.saveId || h.epoch===head.epoch) v.invalid("originRef","New identity collides with an ancestor");
      ancestor=a.schemaVersion===4 && a.originRef ? v.record(a.originRef,"originRef").source : null;
    }
    readers = {...readers, baseline: readers.resolveOrigin(r.originRef, catalog)};
  } else if (readers.baseline) v.invalid("originRef", "Baseline requires validated source evidence");
  const baseline = readers.baseline;
  const commits = v.list(r.commits, "commits"), facts = v.list(r.facts, "facts");
  if (!commits.length || commits.length !== head.revision + 1) v.invalid("commits", "Broken evidence chain");
  const cached = prefix && verifiedReplays.get(prefix);
  // Both records have passed poolSaveJson. Replaying a reordered prefix is safe
  // and avoids canonicalizing the entire history twice on every append.
  const reuse = cached && cached.catalog === catalog && cached.memory === readers.memory &&
    cached.expedition === readers.expedition && cached.requireJourneyHistory === readers.requireJourneyHistory &&
    prefix.head.saveId === head.saveId && prefix.head.epoch === head.epoch && prefix.head.revision < head.revision &&
    same(r.originRef, prefix.originRef) &&
    JSON.stringify(commits.slice(0, prefix.commits.length)) === JSON.stringify(prefix.commits) &&
    JSON.stringify(facts.slice(0, prefix.facts.length)) === JSON.stringify(prefix.facts) ? cached : null;
  const enemies: EnemyEvidence[] = reuse ? [...reuse.enemies] : [];
  const retracted = reuse ? [...reuse.retracted] : [], anchors = reuse ? [...reuse.anchors] : [...(baseline?.anchors ?? [])];
  let lastCombat = reuse?.lastCombat ?? null, lastJourney = reuse ? reuse.lastJourney : baseline?.run?.kind === "expedition" ? baseline.run.state : null;
  let projection = reuse?.projection ?? null;
  let narrative = catalog.data.airp ? structuredClone(reuse?.narrative ?? baseline?.narrative ?? emptyAirp(catalog)) : undefined;
  let online = catalog.data.airpOnline ? structuredClone(reuse?.online ?? emptyAirpOnline()) : undefined;
  // resolveOrigin above independently validated this safe-boundary ancestor.
  const ancestor = r.originRef ? (r.originRef as NonNullable<D5GameRecord["originRef"]>).source : null;
  const originEvidence = ancestor?.schemaVersion === 4 ? withCopyEvidence(ancestor) : null;
  let direct = catalog.data.airpDirect ? structuredClone(reuse?.direct ?? (ancestor?.schemaVersion === 4 ? ancestor.airpDirect : undefined) ?? emptyAirpDirect()) : undefined;
  let director = catalog.data.airpDirector ? structuredClone(reuse?.director ?? (ancestor?.schemaVersion === 4 ? ancestor.airpDirector : undefined) ?? emptyDirectorState()) : undefined;
  const requests = new Set(reuse?.requests), entries = reuse ? [...reuse.entries] : [];
  // This counter is elapsed world phases, not a reward/settlement count. Older
  // archives without phase-advanced evidence retain exactly the same times.
  let ordinaryReturns = reuse?.ordinaryReturns ?? (baseline ? campaignPhaseIndex(baseline.campaign.clock) : 0), factIndex = reuse ? prefix!.facts.length : 0;
  for (let revision = reuse ? prefix!.commits.length : 0; revision < commits.length; revision++) {
    const beforeAirp = narrative ? (projection ??= projectD5Progress(catalog, entries, readers)) : null;
    const groupStart = factIndex;
    const rawCommit = commits[revision];
    const c = v.record(rawCommit, "commit", ["ref", "previous", "requestId", "kind", "factIds"]);
    const source = { ...head, revision }, previous = revision ? { ...head, revision: revision - 1 } : null;
    if (!same(parseHead(c.ref), source) || !same(c.previous, previous)) v.invalid("commit", "Foreign or discontinuous head");
    const request = v.id(c.requestId, "requestId");
    if (requests.has(request)) v.invalid("requestId", "Repeated request in history");
    requests.add(request);
    const group = v.ids(c.factIds,"factIds",2);
    if (!group.length || group.length === 2 && !["combat", "journey"].includes(c.kind as string)) v.invalid("factIds", "Invalid atomic fact group");
    for (let slot = 0; slot < group.length; slot++) {
    const factId = d5FactId(head.saveId, head.epoch, revision, slot);
    if (group[slot] !== factId) v.invalid("factIds", "Unbound or duplicate fact reference");
    const f = v.record(facts[factIndex++], "fact", ["version", "id", "source", "origin", "runRef", "originRef", "worldTime", "kind", "payload", "visibility"]);
    if (f.version !== 4 || f.id !== factId || !same(f.source, source) || f.originRef !== null || f.visibility !== "party") v.invalid("fact", "Invalid evidence identity or origin");
    const time = { day: 1 + Math.floor(ordinaryReturns / 4), phase: (["dawn", "day", "dusk", "night"] as const)[ordinaryReturns % 4] };
    if (!same(f.worldTime, time)) v.invalid("worldTime", "Historical event leaked into ordinary time");
    if (revision === 0) {
      if (c.kind !== "create" || f.kind !== "save-created" || f.origin !== "present" || f.runRef !== null || !same(f.payload, { profileId })) v.invalid("create", "No valid initial proof");
    } else if (f.kind === "airp-game") {
      if (!v.isAirpGameVersion(catalog.ref.contentVersion) || c.kind !== "airp-game" || group.length !== 1 || f.origin !== "present" || f.runRef !== null) v.invalid("airpGame", "Unbound formal AIRP commit");
      const proof = parseAirpGameProof(f.payload);
      if (proof.kind === "node" && proof.world && director && lastJourney && beforeAirp) {
        const settled = settleStageNode(catalog, raw as D5GameRecord, director, lastJourney, source, factId, beforeAirp.clock);
        if (settled && settled.taskId !== settled.job.settlementId) v.invalid("stage.node", "Node settlement receipt differs");
      }
    } else if (f.kind === "airp-director") {
      if (!catalog.data.airpDirector || c.kind !== "airp-director" || group.length !== 1 || slot !== 0 || f.origin !== "present" || f.runRef !== null) v.invalid("director", "Unbound director transaction");
      parseDirectorIntent(f.payload);
    } else if (f.kind === "airp-direct") {
      if (!catalog.data.airpDirect || c.kind !== "airp-direct" || group.length !== 1 || slot !== 0 || f.origin !== "present" || f.runRef !== null) v.invalid("direct", "Unbound direct transaction");
      parseAirpDirectIntent(f.payload);
    } else if (f.kind === "airp-online") {
      if (!catalog.data.airpOnline || c.kind !== "airp-online" || group.length !== 1 || slot !== 0 || f.origin !== "present" || f.runRef !== null) v.invalid("online", "Unbound online transaction");
      parseAirpOnlineIntent(f.payload);
    } else if (f.kind === "airp") {
      if (!catalog.data.airp || c.kind !== "airp" || group.length !== 1 || slot !== 0 || f.origin !== "present" || f.runRef !== null) v.invalid("airp", "Unbound AIRP transaction");
      airpCommandPayload(f.payload, catalog.data.airp!.version);
    } else if (f.kind === "journey") {
      const progress = projection ??= projectD5Progress(catalog, entries, readers);
      const proof = replayD5Journey(catalog, f.payload, lastJourney, progress);
      if (proof.operation.type === "start") {
        const job = (r as D5GameRecord).airpGame?.gm.jobs.find(j => j.status !== "cancelled" && j.frames.at(-1)?.departure.runId === proof.runRef.id);
        const expectedRewards = gameCommissionRewards(job);
        if (!same(proof.operation.input.commissionRewards ?? null, expectedRewards ?? null)) v.invalid("commissionRewards", "Departure quest rewards differ from the frozen GM plan");
      }
      if (c.kind !== "journey" || slot !== 0 || f.origin !== "adventure" || !same(f.runRef, proof.runRef) || (proof.operation.type === "start" ? group.length !== 2 : group.length !== 1 || !same(progress.activeRunRef, proof.runRef))) v.invalid("journey", "Unbound journey transaction");
      if (proof.operation.type === "battle" && proof.operation.command.type === "undo") {
        if (proof.retracts[0] !== anchors.pop()) v.invalid("retracts", "Undo does not retract the last journey action");
        retracted.push(...proof.retracts);
      } else if (proof.before && proof.after.undo.length > proof.before.undo.length) anchors.push(factId);
      else if (!proof.after.undo.length) anchors.length = 0;
      enemies.push(...enemyTransitionEvidence(catalog, factId, visibleJourneyBattle(proof.before), visibleJourneyBattle(proof.after), proof.events));
      lastJourney = proof.after;
    } else if(f.kind === "combat") {
      const progress = projection ??= projectD5Progress(catalog, entries, readers), payload = v.record(f.payload,"combat fact"), ref = parseD5RunRef(payload.runRef);
      if (readers.requireJourneyHistory && ref.kind === "expedition") v.invalid("combat", "Ordinary combat must belong to its journey chain");
      const inherited = baseline?.run?.kind === "memory" && ref.kind === "memory" && baseline.run.id === ref.id && baseline.run.attempt === ref.attempt ? baseline.run.battle : null;
      const previous = lastCombat && same(lastCombat.runRef,ref) && lastCombat.after.encounter.phase !== "complete" ? lastCombat.after : inherited;
      if(payload.checkpoint !== undefined && (ref.kind === "memory" || previous)) v.invalid("combat.checkpoint","Redundant or forbidden checkpoint");
      const initial = previous ?? (ref.kind === "memory" && progress.memory ? createD5MemoryEngine(catalog).create({runId:ref.id,seed:progress.memory.seed}) : readD5Battle(catalog,payload.checkpoint));
      const proof = replayD5CombatFact(catalog,payload,initial);
      if(c.kind !== "combat" || slot !== 0 || !same(f.runRef, proof.runRef) || !same(proof.runRef, progress.activeRunRef) || f.origin !== (proof.runRef.kind === "memory" ? "memory" : "adventure")) v.invalid("combat", "Combat is not bound to the active run/attempt");
      if(group.length !== (proof.runRef.kind === "memory" && proof.after.encounter.phase === "complete" ? 2 : 1)) v.invalid("combat", "Historical terminal and completion must commit atomically");
      if(proof.runRef.kind === "memory" && progress.memory?.node !== "battle") v.invalid("combat", "No active memory battle");
      if(proof.runRef.kind === "expedition") {
        const departure=entries.find(e=>e.event.type==="expedition-started"&&e.event.runId===proof.runRef.id)?.event;
        if(departure?.type!=="expedition-started"||!same(proof.before.run.progress,departure.progress)||!same(proof.before.run.party.map(m=>m.id),departure.partyIds)||proof.before.run.routeId!==departure.routeId) v.invalid("combat","Battle configuration differs from its frozen departure");
      }
      if(previous) {
        if(!same(previous,proof.before)) v.invalid("combat", "Discontinuous committed battle state");
      } else {
        anchors.length = 0;
        if(proof.before.undo.length) v.invalid("combat", "First transition has unproved undo history");
        if(proof.runRef.kind === "memory" && !same(proof.before,createD5MemoryEngine(catalog).create({runId:proof.runRef.id,seed:progress.memory!.seed}))) v.invalid("combat", "History did not start from its fixed checkpoint");
      }
      const command = proof.operation.kind === "command" ? proof.operation.command.type : "item";
      if(command === "undo") {
        if(proof.retracts[0] !== anchors.pop()) v.invalid("retracts", "Undo does not retract its last action group");
        retracted.push(...proof.retracts);
      } else if(["act","toggle-load","item"].includes(command)) anchors.push(factId);
      else anchors.length = 0;
      enemies.push(...enemyTransitionEvidence(catalog, factId, proof.before, proof.after, proof.events, !previous));
      lastCombat = proof;
    } else {
      if (f.kind !== "progression") v.invalid("fact.kind", "Unsupported D5 capability");
      const entry = parseD5ProgressEntry({ id: factId, revision, origin: f.origin, event: f.payload });
      if ((c.kind === "journey" ? slot !== 1 || entry.event.type !== "expedition-started" || !lastJourney || lastJourney.run.id !== entry.event.runId : c.kind === "combat" ? slot !== 1 || entry.event.type !== "memory-ended" || !lastCombat || !same(lastCombat.runRef,d5EvidenceRunRef(entry.event)) : c.kind !== entry.event.type) || !same(f.runRef, d5EvidenceRunRef(entry.event))) v.invalid("fact", "Evidence does not belong to its transaction/run");
      if (entry.event.type === "expedition-started" && lastJourney && (entry.event.runId !== lastJourney.run.id || entry.event.routeId !== lastJourney.run.routeId || !same(entry.event.progress, lastJourney.run.progress) || !same(entry.event.partyIds, lastJourney.run.party.map(m => m.id)) || !same(entry.event.itemIds, lastJourney.run.supplies.map(i => i.definitionId)))) v.invalid("departure", "Departure differs from execution");
      if (entry.event.type === "expedition-started" && catalog.data.facilities && entry.event.routeId !== catalog.data.tutorial?.routeId && lastJourney && !same(entry.event.supplyQuantities ?? {}, Object.fromEntries(lastJourney.run.supplies.map(s => [s.definitionId, s.charges])))) v.invalid("departure", "Supply quantities differ from execution");
      if (entry.event.type === "expedition-started" && readers.requireJourneyHistory && c.kind !== "journey") v.invalid("departure", "Missing executed departure");
      if (entry.event.type === "expedition-settled" && (readers.requireJourneyHistory || lastJourney) && !same(lastJourney, entry.event.finalRun)) v.invalid("terminal", "Settlement differs from the committed journey");
      if (entry.event.type === "memory-ended" && readers.requireJourneyHistory && c.kind !== "combat") v.invalid("memory", "Completion requires an atomic combat terminal");
      if (entry.event.type === "memory-advanced" && entry.event.node === "battle") {
        const battle = createD5MemoryEngine(catalog).create({runId: entry.event.runRef.id, seed: (projection ??= projectD5Progress(catalog, entries, readers)).memory!.seed});
        enemies.push(...enemyTransitionEvidence(catalog, factId, null, battle, []));
      }
      if (entry.event.type === "memory-ended") enemies.push(...memoryVictoryEvidence(catalog, factId, entry.event.terminal.finalBattle));
      entries.push(entry);
      projection = null;
      if (entry.event.type === "memory-ended" && lastCombat && same(lastCombat.runRef,entry.event.terminal.runRef) && !same(lastCombat.after,entry.event.terminal.finalBattle)) v.invalid("memory.terminal", "Completion differs from committed battle");
      if (["expedition-started","expedition-settled","memory-started","memory-retried","memory-left"].includes(entry.event.type)) { lastCombat = null; anchors.length=0; }
      if (entry.event.type === "expedition-settled") { ordinaryReturns++; lastJourney = null; anchors.length = 0; }
      if (entry.event.type === "phase-advanced") ordinaryReturns++;
    }
    }
    if (narrative && c.kind !== "airp-game") {
      const reduced = reduceAirpApplicationCommit(catalog, narrative, online, { head: source, originHeads: copyOriginHeads(raw as D5GameRecord), before: beforeAirp!, after: projection ??= projectD5Progress(catalog, entries, readers),
        run: lastJourney, facts: [...(originEvidence?.facts ?? []), ...facts.slice(0, factIndex) as D5GameRecord["facts"]], group: facts.slice(groupStart, factIndex) as D5GameRecord["facts"], retracted: [...(originEvidence?.retractedFactIds ?? []), ...retracted] }, direct, director);
      narrative = reduced.narrative; online = reduced.online; direct = reduced.direct; director = reduced.director;
    }
  }
  if (narrative && !same(r.narrative, narrative)) v.invalid("narrative", "Narrative differs from its replayed commands and journey evidence");
  if (online && !same(r.airpOnline, online)) v.invalid("airpOnline", "Online binding/outbox differs from committed evidence");
  if (direct && !same(r.airpDirect, direct)) v.invalid("airpDirect", "Direct tasks and memories differ from committed evidence");
  if (director && !same(r.airpDirector, director)) v.invalid("airpDirector", "Director differs from committed evidence");
  if(factIndex !== facts.length) v.invalid("facts","Uncommitted facts remain");
  if(!same(r.retractedFactIds,retracted)) v.invalid("retractedFactIds", "Retractions differ from validated action groups");
  if(lastCombat) {
    const snapshot = v.record(r.snapshot,"snapshot"), run = snapshot.run === null ? null : v.record(snapshot.run,"run");
    if(run && (run.kind === "memory" ? run.battle !== null : true)) {
      const current = run.kind === "memory" ? run.battle : (()=>{const s=v.record(run.state,"state");return s.node==="battle"?{run:s.run,encounter:s.encounter,undo:s.undo}:null;})();
      if(current && !same(current,lastCombat.after)) v.invalid("snapshot", "Battle differs from the latest committed transition");
    }
  }
  if (lastJourney) {
    const snapshot = v.record(r.snapshot, "snapshot"), run = v.record(snapshot.run, "run");
    if (run.kind !== "expedition" || !same(run.state, lastJourney)) v.invalid("snapshot", "Journey differs from the committed chain");
  }
  const checked = validateD5Snapshot(catalog, entries, r.snapshot, readers);
  if (readers.requireJourneyHistory && !lastCombat && checked.run?.kind === "memory" && checked.campaign.memory?.node === "battle" && !same(checked.run, baseline?.run ?? null) && !same(checked.run.battle, createD5MemoryEngine(catalog).create({runId: checked.run.id, seed: checked.campaign.memory.seed}))) v.invalid("memory", "Unproved initial battle");
  validateAirpGame(raw as D5GameRecord, catalog);
  const record = v.freezeData(structuredClone(raw) as D5GameRecord);
  verifiedReplays.set(record, {catalog, memory: readers.memory, expedition: readers.expedition, requireJourneyHistory: readers.requireJourneyHistory, baseline, entries, requests, retracted, anchors, lastCombat, lastJourney, projection, ordinaryReturns, enemies: v.freezeData(enemies), narrative, online, direct, director});
  return record;
}

/** Available only for records that passed the strict replay reader in this process. */
export function d5ReplayBasis(record: D5GameRecord) {
  const replay = verifiedReplays.get(record);
  if (!replay) v.invalid("record", "Expected a validated D5 record");
  return {baseline: replay.baseline, anchors: [...replay.anchors]};
}

/** The caller must read the record through its Catalog registry first. */
export function d5EnemyEvidence(record: D5GameRecord): readonly EnemyEvidence[] {
  const replay = verifiedReplays.get(record);
  if (!replay) v.invalid("record", "Expected a validated D5 record");
  return replay.enemies;
}

export function validateD5Receipt(raw: unknown, catalog: ValidatedD5Catalog, readers: D5RunReaders = {}): D5Receipt {
  v.assertJson(raw);
  const r = v.record(raw, "receipt", ["version", "contentRef", "saveId", "epoch", "requestId", "fingerprint", "status", "before", "after", "error", "events", "factIds"], ["combat", "journey", ...(catalog.data.airp ? ["airp", "archiveOperation"] : []), ...(catalog.data.airpOnline ? ["airpOnline"] : []), ...(catalog.data.airpDirect ? ["airpDirect"] : []), ...(catalog.data.airpDirector ? ["airpDirector"] : []), ...(v.isAirpGameVersion(catalog.ref.contentVersion) ? ["airpGame"] : [])]);
  const game = r.airpGame === undefined ? null : parseAirpGameProof(r.airpGame);
  if (game && ["combat", "journey", "airp", "airpOnline", "airpDirect", "airpDirector", "archiveOperation"].some(k => r[k] !== undefined)) v.invalid("receipt", "Mixed AIRP game receipt");
  const airp = r.airp === undefined ? null : airpCommandPayload(r.airp, catalog.data.airp!.version);
  const online = r.airpOnline === undefined ? null : parseAirpOnlineIntent(r.airpOnline);
  const direct = r.airpDirect === undefined ? null : parseAirpDirectIntent(r.airpDirect);
  const director = r.airpDirector === undefined ? null : parseDirectorIntent(r.airpDirector);
  const journey = r.journey === undefined ? null : validateD5JourneyEvidence(catalog, r.journey);
  if (director && (journey || r.combat || airp || online || direct) || journey && r.combat || airp && (journey || r.combat) || online && (journey || r.combat || airp) || direct && (journey || r.combat || airp || online)) v.invalid("receipt", "Mixed run kinds");
  const combat = r.combat === undefined ? null : validateD5CombatEvidence(catalog,r.combat);
  if (r.version !== 4 || !same(r.contentRef, catalog.ref)) v.invalid("receipt", "Receipt version/content differs");
  const saveId = v.id(r.saveId, "saveId"), epoch = v.id(r.epoch, "epoch"); v.id(r.requestId, "requestId");
  if (!/^[a-f0-9]{64}$/.test(v.text(r.fingerprint, "fingerprint", 64))) v.invalid("fingerprint", "Invalid request fingerprint");
  const status = v.choice(r.status, ["committed", "rejected"], "status");
  const before = r.before === null ? null : parseHead(r.before), after = r.after === null ? null : parseHead(r.after);
  for (const h of [before, after]) if (h && (h.saveId !== saveId || status === "committed" && h.epoch !== epoch)) v.invalid("receipt.head", "Receipt belongs to a different save/epoch");
  const events = v.list(r.events, "events", 1).map(parseD5ProgressEntry), factIds = v.ids(r.factIds, "factIds", 2);
  events.forEach(entry => validateD5EvidenceContent(catalog, entry, readers));
  if (status === "rejected") {
    if (!sameHead(before, after) || events.length || factIds.length || combat || journey || airp || online || direct || director || game || r.archiveOperation || r.error === null) v.invalid("receipt", "Rejected receipt carries effects");
    const e = v.record(r.error, "error", ["code", "path", "message"]);
    v.id(e.code, "error.code"); v.text(e.path, "error.path"); v.text(e.message, "error.message");
  } else if (r.archiveOperation !== undefined) {
    if (r.archiveOperation !== "restore" || before !== null || !after || r.error !== null || events.length || factIds.length || combat || journey || airp || online || direct || director) v.invalid("receipt", "Invalid archive restore receipt");
  } else {
    const departure = journey?.operation.type === "start";
    const terminal = combat?.runRef.kind === "memory" && combat.after.encounter.phase === "complete";
    if (r.error !== null || !after || after.revision !== (before ? before.revision + 1 : 0) || factIds.length !== (terminal || departure ? 2 : 1) || factIds.some((id,i)=>id!==d5FactId(saveId,epoch,after.revision,i))) v.invalid("receipt", "Commit/result identity differs");
    if (after.revision === 0 ? events.length !== 0 || combat || journey || airp || online || direct || director || game : (combat || journey || airp || online || direct || director || game) && !terminal && !departure ? events.length !== 0 : events.length !== 1 || events[0].revision !== after.revision || events[0].id !== factIds[terminal || departure ? 1 : 0]) v.invalid("receipt.events", "Unbound progression event");
    if (departure && (events[0].event.type !== "expedition-started" || events[0].event.runId !== journey!.after.run.id || !same(events[0].event.progress, journey!.after.run.progress) || !same(events[0].event.partyIds, journey!.after.run.party.map(m => m.id)) || events[0].event.routeId !== journey!.after.run.routeId || !same(events[0].event.itemIds, journey!.after.run.supplies.map(i => i.definitionId)))) v.invalid("receipt", "Departure proof differs");
    if (departure && events[0].event.type === "expedition-started" && journey?.operation.type === "start" && !same(events[0].event.supplyQuantities ?? null, journey.operation.input.supplyQuantities ?? null)) v.invalid("receipt", "Supply quantities differ from departure proof");
    if(terminal && (events[0].event.type!=="memory-ended" || !same(events[0].event.terminal.finalBattle,combat!.after) || !same(events[0].event.terminal.runRef,combat!.runRef))) v.invalid("receipt","Completion differs from terminal combat");
  }
  return v.freezeData(structuredClone(raw) as D5Receipt);
}

export function readD5Archive(serialized: string, catalog: ValidatedD5Catalog, readers: D5RunReaders = {}): D5GameRecord {
  return validateD5Record(parseD5Archive(serialized), catalog, readers);
}
