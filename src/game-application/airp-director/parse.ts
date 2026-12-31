import * as v from "../../game-core/contracts";
import { parseDirectMaterial } from "../airp-direct-gameplay/parse";
import { parseDirectorJobCommand } from "./jobs";
import { carriesDirectorGMBaseline, DIRECTOR_RUNTIME_LIMITS, type DirectorCommand, type DirectorIntent } from "./contracts";
import { parseResidentCast } from "./residents";
import { parseModel } from "../airp-generation/contracts";

export function parseDirectorCommand(raw: unknown): DirectorCommand {
  v.assertJson(raw);
  if (v.utf8Size(JSON.stringify(raw)) > DIRECTOR_RUNTIME_LIMITS.commandBytes) v.invalid("director", "Command capacity exceeded", "airp-capacity");
  const c = v.record(raw, "director.command"), type = v.id(c.type, "type");
  if (type === "airp-director-respond") { v.record(c, "command", ["type", "jobId", "index"]); return {type, jobId: v.id(c.jobId, "jobId"), index: v.number(c.index, "index", 0, 2)}; }
  if (type === "airp-director-revalidate-low") { v.record(c, "command", ["type", "jobId", "readerVersion"]); return { type, jobId: v.id(c.jobId, "jobId"), readerVersion: v.choice(c.readerVersion, [2, 3, 4, 5] as const, "readerVersion") }; }
  if (type === "airp-director-reconnect") { v.record(c, "command", ["type", "jobId", "config"]); return { type, jobId: v.id(c.jobId, "jobId"), config: parseModel(c.config) }; }
  if (["airp-director-begin", "airp-director-result", "airp-director-fail", "airp-director-use-format"].includes(type)) return parseDirectorJobCommand(c);
  if (type === "airp-director-enable-residents") {
    v.record(c, "command", ["type", "residentCast", "lowMaterial"], ["material"]);
    v.record(c.lowMaterial, "lowMaterial", ["version", "preset", "sources", "common", "specials"]);
    return {type, residentCast: parseResidentCast(c.residentCast), lowMaterial: structuredClone(c.lowMaterial) as import("../airp-low/contracts").LowMaterial,
      ...(c.material === undefined ? {} : {material: parseDirectMaterial(c.material)})};
  }
  if (type === "airp-director-configure") {
    v.record(c, "command", ["type", "material"], ["lowMaterial", "lowReadVersion", "lowContextVersion", "residentCast"]);
    if (c.lowMaterial !== undefined) v.record(c.lowMaterial, "lowMaterial", ["version", "preset", "sources", "common", "specials"]);
    return {type, ...(c.residentCast === undefined ? {} : {residentCast: parseResidentCast(c.residentCast)}), material: parseDirectMaterial(c.material), ...(c.lowMaterial === undefined ? {} : { lowMaterial: structuredClone(c.lowMaterial) as import("../airp-low/contracts").LowMaterial }), ...(c.lowReadVersion === undefined ? {} : { lowReadVersion: v.choice(c.lowReadVersion, [2, 3, 4, 5, 6] as const, "lowReadVersion") }), ...(c.lowContextVersion === undefined ? {} : { lowContextVersion: v.choice(c.lowContextVersion, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] as const, "lowContextVersion") })};
  }
  if (type === "airp-director-stage-reef") {
    v.record(c, "command", ["type", "terminalId", "edition", "readCount", "skipped"], ["residentCast"]);
    const skipped = v.boolean(c.skipped, "skipped");
    if (c.edition !== 1) v.invalid("edition", "Unknown reef scene edition");
    return {type, ...(c.residentCast === undefined ? {} : {residentCast: parseResidentCast(c.residentCast)}), terminalId: v.id(c.terminalId, "terminalId"), edition: 1, skipped,
      readCount: v.number(c.readCount, "readCount", skipped ? 0 : 7, skipped ? 6 : 7)};
  }
  if (type === "airp-director-stage-day") {
    v.record(c, "command", ["type", "planId", "proposal"], ["review", "residentCast", "scheduleVersion"]);
    if (c.scheduleVersion !== undefined && c.scheduleVersion !== 2) v.invalid("scheduleVersion", "Unknown schedule version");
    return {
      type,
      ...(c.scheduleVersion === 2 && {scheduleVersion: 2 as const}),
      planId: v.id(c.planId, "planId"),
      proposal: v.parseDirectorPlan(c.proposal),
      ...(c.review === undefined ? {} : {review: v.parseDirectorReview(c.review)}),
      ...(c.residentCast === undefined ? {} : {residentCast: parseResidentCast(c.residentCast)}),
    };
  }
  if (type === "airp-director-stage-progress") {
    v.record(c, "command", ["type", "eventId", "decisionId"]);
    return {type, eventId: v.id(c.eventId, "eventId"), decisionId: v.id(c.decisionId, "decisionId")};
  }
  if (type === "airp-director-stage-finish") {
    v.record(c, "command", ["type", "eventId", "sceneId"], ["homeVersion"]);
    if (c.homeVersion !== undefined && c.homeVersion !== 1) v.invalid("homeVersion", "Unknown home settlement version");
    return {type, eventId: v.id(c.eventId, "eventId"), sceneId: v.id(c.sceneId, "sceneId"),
      ...(c.homeVersion === 1 && {homeVersion: 1 as const})};
  }
  if (type === "airp-director-stage-deliver") {
    v.record(c, "command", ["type", "eventId", "returnFactId"]);
    return {type, eventId: v.id(c.eventId, "eventId"), returnFactId: v.id(c.returnFactId, "returnFactId")};
  }
  if (type === "airp-director-stage-read") {
    v.record(c, "command", ["type", "eventId", "sceneId", "floorId", "locationId", "actorIds", "lines"], ["step", "attitude", "turn", "playerInput", "playerOrigin"]);
    const step = c.step === undefined ? undefined : v.record(c.step, "step", ["role", "actionIndex", "occurrence"]);
    const rawLines = v.list(c.lines, "lines", 256);
    if (!rawLines.length) v.invalid("lines", "Expected read lines");
    const lines = rawLines.map((line, i) => {
      const l = v.record(line, `lines.${i}`, ["speaker", "emotion", "text"]);
      // Stage checks the actor's portrait profile. A display trigger such as >_< is not a domain ID.
      return {
        speaker: v.id(l.speaker, `lines.${i}.speaker`),
        emotion: v.text(l.emotion, `lines.${i}.emotion`, 160),
        text: v.text(l.text, `lines.${i}.text`, 12000),
      };
    });
    const attitude = c.attitude === undefined ? undefined : (() => {
      const a = v.record(c.attitude, "attitude", ["index", "text"]);
      return {index: v.number(a.index, "attitude.index", 0, 2), text: v.text(a.text, "attitude.text", 120)};
    })();
    const turn = c.turn === undefined ? undefined : v.number(c.turn, "turn", 1, 64);
    const playerInput = c.playerInput === undefined ? undefined : v.text(c.playerInput, "playerInput", 600);
    const playerOrigin = c.playerOrigin === undefined ? undefined : v.choice(c.playerOrigin, ["option", "free_text", "action"] as const, "playerOrigin");
    return {
      type,
      eventId: v.id(c.eventId, "eventId"),
      sceneId: v.id(c.sceneId, "sceneId"),
      floorId: v.id(c.floorId, "floorId"),
      locationId: v.id(c.locationId, "locationId"),
      actorIds: v.ids(c.actorIds, "actorIds", 6),
      lines,
      ...(step && {step: {
        role: v.choice(step.role, ["action", "feedback", "result", "followup"] as const, "step.role"),
        actionIndex: v.number(step.actionIndex, "step.actionIndex"),
        occurrence: v.number(step.occurrence, "step.occurrence"),
      }}),
      ...(attitude === undefined ? {} : {attitude}),
      ...(turn === undefined ? {} : {turn}),
      ...(playerInput === undefined ? {} : {playerInput}),
      ...(playerOrigin === undefined ? {} : {playerOrigin}),
    };
  }
  if (type === "airp-director-stage-settle") {
    v.record(c, "command", ["type", "decisionId", "zoneId", "eventId", "sceneId", "floorId", "mode", "actorIds", "actorCardDigests", "evidence", "proposal", "episodes", "title"], ["overview"]);
    const actorCardDigests = v.list(c.actorCardDigests, "actorCardDigests", 16).map((item, i) => {
      const row = v.record(item, `actorCardDigests.${i}`, ["actorId", "digest"]);
      return {actorId: v.id(row.actorId, `actorCardDigests.${i}.actorId`), digest: v.settlementDigest(row.digest, `actorCardDigests.${i}.digest`)};
    });
    const evidence = v.list(c.evidence, "evidence", 512).map((item, i) => {
      const p = `evidence.${i}`;
      const row = v.record(item, p);
      const kind = v.choice(row.kind, ["program-fact", "read-paragraph"] as const, `${p}.kind`);
      const h = v.record(row.head, `${p}.head`, ["saveId", "epoch", "revision"]);
      const head = {saveId: v.id(h.saveId, `${p}.head.saveId`), epoch: v.id(h.epoch, `${p}.head.epoch`), revision: v.number(h.revision, `${p}.head.revision`)};
      const base = {
        id: v.id(row.id, `${p}.id`),
        head,
        phase: v.number(row.phase, `${p}.phase`),
        eventId: row.eventId === null ? null : v.id(row.eventId, `${p}.eventId`),
        actionId: row.actionId === null ? null : v.id(row.actionId, `${p}.actionId`),
        runId: row.runId === null ? null : v.id(row.runId, `${p}.runId`),
        role: v.choice(row.role, ["current", "history"] as const, `${p}.role`),
        authority: v.choice(row.authority, ["fact", "claim"] as const, `${p}.authority`),
        speakerId: row.speakerId === null ? null : v.id(row.speakerId, `${p}.speakerId`),
        knownBy: v.ids(row.knownBy, `${p}.knownBy`, 129),
      };
      if (kind === "program-fact") {
        v.record(row, p, ["id", "head", "phase", "eventId", "actionId", "runId", "role", "authority", "speakerId", "knownBy", "kind", "factId"]);
        return {...base, kind, factId: v.id(row.factId, `${p}.factId`)};
      }
      v.record(row, p, ["id", "head", "phase", "eventId", "actionId", "runId", "role", "authority", "speakerId", "knownBy", "kind", "archive", "readAtRevision"]);
      const ar = v.record(row.archive, `${p}.archive`, ["sceneId", "paragraphId", "digest"]);
      return {
        ...base,
        kind,
        archive: {sceneId: v.id(ar.sceneId, `${p}.archive.sceneId`), paragraphId: v.id(ar.paragraphId, `${p}.archive.paragraphId`), digest: v.settlementDigest(ar.digest, `${p}.archive.digest`)},
        readAtRevision: v.number(row.readAtRevision, `${p}.readAtRevision`),
      };
    });
    const rawEpisodes = v.list(c.episodes, "episodes", 32);
    if (!rawEpisodes.length) v.invalid("episodes", "Expected at least one scene episode");
    const episodes = rawEpisodes.map((ep, i) => {
      const p = `episodes.${i}`;
      const row = v.record(ep, p, ["sourceEpisodeId", "title", "startTurn", "endTurn", "summary", "digest", "quote"]);
      const startTurn = v.number(row.startTurn, `${p}.startTurn`, 1, 64);
      const endTurn = v.number(row.endTurn, `${p}.endTurn`, startTurn, 64);
      return {
        sourceEpisodeId: v.id(row.sourceEpisodeId, `${p}.sourceEpisodeId`),
        title: v.text(row.title, `${p}.title`, 120),
        startTurn,
        endTurn,
        summary: v.text(row.summary, `${p}.summary`, 1000),
        digest: v.text(row.digest, `${p}.digest`, 300),
        quote: v.text(row.quote, `${p}.quote`, 400),
      };
    });
    return {
      type,
      decisionId: v.id(c.decisionId, "decisionId"),
      zoneId: v.id(c.zoneId, "zoneId"),
      eventId: v.id(c.eventId, "eventId"),
      sceneId: v.id(c.sceneId, "sceneId"),
      floorId: v.id(c.floorId, "floorId"),
      mode: v.choice(c.mode, ["model", "program-only"] as const, "mode"),
      actorIds: v.ids(c.actorIds, "actorIds", 6),
      actorCardDigests,
      evidence,
      proposal: v.parseSettlementProposal(c.proposal),
      episodes,
      title: v.text(c.title, "title", 120),
      ...(c.overview === undefined ? {} : {overview: v.text(c.overview, "overview", 1000)}),
    };
  }
  if (type === "airp-director-prepare-day" || type === "airp-director-prepare-replan" || type === "airp-director-pause" || type === "airp-director-enable-commissions") {v.record(c, "command", ["type"]); return {type};}
  if (type === "airp-director-accept-day" || type === "airp-director-show" || type === "airp-director-prepare-memory") {v.record(c, "command", ["type", "jobId"]); return {type, jobId: v.id(c.jobId, "jobId")};}
  if (type === "airp-director-read") {v.record(c, "command", ["type", "jobId", "cursor"]); return {type, jobId: v.id(c.jobId, "jobId"), cursor: v.number(c.cursor, "cursor", 0, 255)};}
  if (["airp-director-open", "airp-director-choose", "airp-director-defer", "airp-director-decline", "airp-director-deliver"].includes(type)) {
    v.record(c, "command", ["type", "eventId", ...(type === "airp-director-choose" ? ["choiceId"] : [])], type === "airp-director-choose" ? ["actionChoiceId"] : []);
    const eventId = v.id(c.eventId, "eventId");
    if (type === "airp-director-choose") return {type, eventId, choiceId: v.id(c.choiceId, "choiceId"),
      ...(c.actionChoiceId === undefined ? {} : {actionChoiceId: v.id(c.actionChoiceId, "actionChoiceId")})};
    return {type: type as "airp-director-open" | "airp-director-defer" | "airp-director-decline" | "airp-director-deliver", eventId};
  }
  return v.invalid("director.command", "Unknown command");
}
export function parseDirectorIntent(raw: unknown): DirectorIntent {
  const r = v.record(raw, "director.intent", ["version", "command"], ["gmShare"]);
  const intent: DirectorIntent = {version: v.choice(r.version, [1], "version"), command: parseDirectorCommand(r.command)};
  if (r.gmShare !== undefined) {
    if (!carriesDirectorGMBaseline(intent.command)) v.invalid("director.intent.gmShare", "Only an explicit new-context configuration carries an internal baseline");
    v.assertJson(r.gmShare);
    const share = v.record(r.gmShare, "gmShare", ["version", "sourceHead", "plans", "reads", "pendingSettlements"]);
    v.choice(share.version, [1], "gmShare.version");
    const head = v.record(share.sourceHead, "gmShare.sourceHead", ["saveId", "epoch", "revision"]);
    v.id(head.saveId, "sourceHead.saveId"); v.id(head.epoch, "sourceHead.epoch"); v.number(head.revision, "sourceHead.revision");
    for (const key of ["plans", "reads", "pendingSettlements"]) v.list(share[key], `gmShare.${key}`);
    // Full source/body validation belongs to the owning AIRP reader. The public
    // command parser above never accepts this program-generated field.
    intent.gmShare = structuredClone(r.gmShare) as NonNullable<DirectorIntent["gmShare"]>;
  }
  return intent;
}
