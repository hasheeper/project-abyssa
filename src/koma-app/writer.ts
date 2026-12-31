import { sharedBy, z, type DispatchPolicy, type EpisodeMemory, type Json, type LensEntry, type LoreCatalog, type ReadingBlock, type WriterPerspective, type WriterPreset, type ZoneState } from "@koma/protocol";
import { estimateTokens, memoryBudget, type StateFact } from "@koma/protocol/state-vfs";
import { suggestClose } from "@koma/protocol/zone";
import { directorActorNames } from "../game-application/airp-director/scene";
import { CHARACTER_EMOTION_PROFILES } from "../content/presentation/character-emotions";
import { EMOTION_LABELS, normalizeEmotion } from "../shared/domain/presentation/emotion";
import { sceneLore } from "./lore";
import { formatSceneTruthSlot, type SceneTruth, type SceneTruthUpdate } from "./scene-truth";
import { encounterFormat, format, mansionPreset, styleCadenceReminder, writerPresetId, type SceneMode } from "./writer-preset";

export type Offer = {
  cardId: string;
  objectiveId?: string;
  homeStep?: string;
  role: import("../game-core/contracts").DirectorSceneRole;
  form: string;
  eventId: string;
  sceneId: string;
  locationId: string;
  playerName: string;
  actorIds: string[];
  title: string;
  intent: string;
  situation: string;
  choices: { id: string; label: string }[];
};

export type PriorSceneTurn = {
  turn: number;
  playerInput?: string;
  lines: { speaker: string; emotion: string; text: string }[];
};

export type SceneWriteOptions = {
  scene: Offer;
  focus: string;
  lane: Extract<DispatchPolicy["lane"], "agent" | "direct_writer">;
  mode: SceneMode;
  turn: number;
  gmSuggestClose?: boolean;
  playerInput?: string;
  playerOrigin?: "option" | "free_text";
  priorTurns?: readonly PriorSceneTurn[];
  storyHorizon?: string;
  sceneTruth?: SceneTruth;
  truthUpdates?: readonly SceneTruthUpdate[];
  newTruth?: SceneTruth;
  newTruthUpdate?: string;
  injections?: Array<ZoneState["injections"][number] & { knownBy?: string[] }>;
  activeLore?: ZoneState["activeLore"];
  lens?: readonly LensEntry[];
  catalog?: LoreCatalog;
  facts?: readonly StateFact[];
  deck?: WriterPerspective["deck"];
  recent?: readonly EpisodeMemory[];
};

const lineSentence = z.string().trim().min(1).max(12000).regex(/^[^<>\r\n\u3040-\u30ff]+$/u).regex(/[\p{L}\p{N}…？！?!~—]/u);
const choiceSentence = z.string().trim().min(1).max(80).regex(/^[^<>\r\n\u3040-\u30ff]+$/u).regex(/[\p{L}\p{N}]/u);
const lines = z.array(z.strictObject({speaker: z.string().min(1), emotion: z.string().min(1), text: lineSentence})).min(1).max(256);
export const replyLines = lines.max(4);
export const reading = z.object({lines, playerName: z.string().min(1).optional()});
export const performance = z.strictObject({
  lines,
  choices: z.array(choiceSentence).min(2).max(3),
  playerName: z.string().min(1).optional(),
}).refine(value => new Set(value.choices).size === value.choices.length, "回应选项重复");

function emotions(actorId: string) {
  return [...Object.keys(EMOTION_LABELS), ...Object.keys(CHARACTER_EMOTION_PROFILES[actorId]?.specials ?? {})];
}

export function validatePerformance(value: unknown, actors: string[]) {
  const result = performance.parse(value);
  validateLines(result.lines, actors);
  return result;
}

function validateLines(lines: PriorSceneTurn["lines"], actors: string[]) {
  for (const [index, line] of lines.entries()) {
    if (line.speaker === "narrator") {
      // Reject spoken dialogue smuggled into narration; allow short inline quoted terms without sentence stops.
      if (/^「[^「」]+[。！？!?…]」/u.test(line.text)) throw Error(`第 ${index + 1} 框旁白夹带了「」对白`);
      if (line.emotion !== "neutral") throw Error(`第 ${index + 1} 框旁白不能有表情差分`);
    } else if (line.speaker === "kael") {
      if (line.emotion !== "neutral") throw Error(`第 ${index + 1} 框玩家角色不能有表情差分`);
      if (!/^「[\s\S]+」$/u.test(line.text)) throw Error("角色台词须用「」包裹");
    } else if (!actors.includes(line.speaker) || !emotions(line.speaker).includes(line.emotion)) {
      throw Error("角色未在场或差分未授权");
    } else if (!/^「[\s\S]+」$/u.test(line.text)) {
      throw Error("角色台词须用「」包裹");
    }
  }
  if (!lines.some(line => actors.includes(line.speaker))) throw Error("邀约缺少角色对白");
  return lines;
}

function extractLegacyBilingual(text: string): string {
  // Fallback only if a model slips into legacy「日本語（中文）」: extract pure Chinese so kana never reaches display.
  const pair = /^(.*)\(([^()（）]+)\)([。！？!?…]*)」$/u.exec(text);
  const full = pair ? `${pair[1]}（${pair[2]}）${pair[3]}」` : text;
  if (/[）)]\s*（[^（）]*）[。！？!?…]*」$/u.test(full) || /[()]/u.test(full)) {
    throw Error("台词请直接使用简体中文，不要夹带日文假名");
  }
  const normalized = full.replace(/）([。！？!?…]+)」$/u, "$1）」");
  if (!normalized.startsWith("「") || !normalized.endsWith("）」")) {
    throw Error("台词请直接使用简体中文，不要夹带日文假名");
  }
  const body = normalized.slice(1, -1);
  let depth = 0, opening = -1;
  for (let i = body.length - 1; i >= 0; i--) {
    if (body[i] === "）") depth++;
    if (body[i] === "（" && --depth === 0) { opening = i; break; }
  }
  if (opening <= 0 || !body.slice(0, opening).trim()) {
    throw Error("台词请直接使用简体中文，不要夹带日文假名");
  }
  let prefixDepth = 0;
  for (const char of body.slice(0, opening)) {
    if (char === "（") prefixDepth++;
    if (char === "）") prefixDepth--;
    if (prefixDepth < 0) throw Error("台词请直接使用简体中文，不要夹带日文假名");
  }
  if (prefixDepth !== 0) throw Error("台词请直接使用简体中文，不要夹带日文假名");
  const chinese = body.slice(opening + 1, -1).trim();
  if (!chinese || /[\u3040-\u30ff]/u.test(chinese)) {
    throw Error("台词请直接使用简体中文，不要夹带日文假名");
  }
  return `「${chinese}」`;
}

function cleanDialogue(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || /[<>\r\n]/u.test(trimmed)) throw Error("角色台词包含非法标签字符");
  let normalized = trimmed;
  if (normalized.startsWith("『") && normalized.endsWith("』")) {
    normalized = `「${normalized.slice(1, -1)}」`;
  } else if (normalized.startsWith("“") && normalized.endsWith("”") && !normalized.slice(1, -1).includes("“")) {
    normalized = `「${normalized.slice(1, -1)}」`;
  }
  if (!/^「[\s\S]+」$/u.test(normalized)) throw Error("角色台词须用「」包裹");
  if (!/[\u3040-\u30ff]/u.test(normalized)) return normalized;
  return extractLegacyBilingual(normalized);
}

function parseCueAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null);
  for (const match of rawAttrs.matchAll(/(speaker\s+name|[\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/giu)) {
    const name = /^speaker\s+name$/iu.test(match[1]) ? "speaker" : match[1].toLowerCase();
    const value = (match[2] ?? match[3] ?? "").trim();
    if (name === "speaker" && attrs.speaker && attrs.speaker !== value) throw Error("说话者标记冲突");
    attrs[name] = value;
  }
  return attrs;
}

function resolveActorEmotion(actorId: string, rawEmotion: string | undefined, lastEmotion: ReadonlyMap<string, string>): string {
  if (!rawEmotion) return lastEmotion.get(actorId) ?? "neutral";
  const allowed = emotions(actorId);
  if (allowed.includes(rawEmotion)) return rawEmotion;
  const normalized = normalizeEmotion(rawEmotion);
  if (normalized && allowed.includes(normalized)) return normalized;
  return rawEmotion;
}

function decodeRaw(raw: string, actors: string[], initialEmotions: ReadonlyMap<string, string>, expedition: boolean, reply: boolean) {
  let body = raw.trim();
  while (/^<(?:think|thinking|planning)\b[^>]*>/iu.test(body)) {
    const note = /^<(think|thinking|planning)\b[^>]*>([\s\S]*?)<\/\1\s*>/iu.exec(body);
    if (!note || /<\/?(?:think|thinking|planning)\b/iu.test(note[2])) throw Error("演前记录未完整闭合");
    body = body.slice(note[0].length).trimStart();
  }
  // Paired XML and the preset's prefix markers carry the same choice label.
  body = body
    .replace(/<choice\s*>\s*([^<>]*?)\s*<\/choice\s*>/giu, "<choice/>$1")
    // Normalize a lone <choice/> header followed by 2–3 plain or bulleted option lines right before <end/>.
    .replace(
      /(?:^|\r?\n)<choice\s*\/>[ \t]*(?:\r?\n[ \t]*)+((?:[^\s<>][^<>\r\n]*(?:\r?\n[ \t]*)+){2,3})(?=(?:<suggest_close\s*\/>\s*)*<end\s*\/>\s*$)/iu,
      (match, block: string) => {
        const prefix = /^\r?\n/.test(match) ? "\n" : "";
        const items = block
          .split(/\r?\n/)
          .map(line => line.trim().replace(/^(?:[-*•·]|\d+[.)、])\s*/u, "").trim())
          .filter(Boolean);
        return items.length >= 2 && items.length <= 3
          ? prefix + items.map(item => `<choice/>${item}`).join("\n") + "\n"
          : match;
      },
    )
    .replace(/<(choice|cue\s+(?:[^>"']|"[^"]*"|'[^']*')+?)\s*\/>\s*\r?\n\s*(?=[^<\s])/giu, "<$1/>")
    .replace(/([^\n])(?=<(?:cue |choice\s*\/>|suggest_close\s*\/>|end\s*\/>))/gu, "$1\n");
  const rows = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!/^<end\s*\/>$/iu.test(rows.pop() ?? "")) throw Error("演出未完整结束");
  let writerSuggestClose = false;
  const consumeSuggestClose = () => {
    while (rows.length && /^<suggest_close\s*\/>$/iu.test(rows.at(-1)!)) {
      rows.pop();
      writerSuggestClose = true;
    }
  };
  consumeSuggestClose();
  // Preserve older flat choice lists. New expedition groups keep their own cue rows.
  const groups: string[][] = [];
  if (expedition && !reply) {
    const start = rows.findIndex(row => /^<choice\s*\/>/iu.test(row));
    if (start >= 0 && rows.slice(start).some(row => row.startsWith("<cue "))) {
      const tail = rows.splice(start);
      for (const row of tail) {
        if (/^<choice\s*\/>/iu.test(row)) {
          rows.push(row);
          groups.push([]);
        } else groups.at(-1)!.push(row);
      }
    }
  }
  const rawChoices: string[] = [];
  while (rows.length) {
    const choice = /^<choice\s*\/>(.*)$/iu.exec(rows.at(-1)!);
    if (!choice) break;
    rows.pop();
    const label = choice[1].trim();
    if (label) rawChoices.unshift(label);
  }
  consumeSuggestClose();
  const choices: string[] = [];
  for (const label of rawChoices) {
    if (!choices.includes(label)) choices.push(label);
    if (choices.length === 3) break;
  }
  if (!reply && choices.length < 2) throw Error("缺少可选回应");
  if (groups.length && groups.length !== choices.length) throw Error("见闻回应与选项不对应");
  const lastEmotion = new Map(initialEmotions);
  function parseLine(row: string) {
    const cue = /^<cue\s+((?:[^>"']|"[^"]*"|'[^']*')+?)\s*\/>\s*(.+)$/u.exec(row);
    if (!cue) throw Error("缺少角色与分幕标记");
    const attrs = parseCueAttrs(cue[1]);
    const speaker = attrs.speaker;
    const original = cue[2].trim();
    if (!speaker) throw Error("缺少说话者标记");
    // Narrator and player character (kael) have no portrait or expression differential; discard any stray emotion attribute.
    if (speaker === "narrator") return {speaker, emotion: "neutral", text: original};
    if (speaker === "kael") return {speaker, emotion: "neutral", text: cleanDialogue(original)};
    const emotion = resolveActorEmotion(speaker, attrs.emotion, lastEmotion);
    if (actors.includes(speaker) && emotions(speaker).includes(emotion)) {
      lastEmotion.set(speaker, emotion);
    }
    return {speaker, emotion, text: cleanDialogue(original)};
  }
  const lines = rows.map(parseLine);
  if (reply) {
    validateLines(replyLines.min(2).parse(lines), actors);
    return {value: {lines, choices: []}, writerSuggestClose: false};
  }
  const value = validatePerformance({lines, choices}, actors);
  const atChoice = new Map(lastEmotion);
  const branches = groups.map(group => {
    for (const id of actors) lastEmotion.set(id, atChoice.get(id) ?? "neutral");
    return validateLines(replyLines.max(2).parse(group.map(parseLine)), actors);
  });
  return {value, branches, writerSuggestClose};
}

export function displayReading(presetId: string, value: Json): ReadingBlock[] {
  if (presetId !== writerPresetId) throw Error("未知演出预设");
  const parsed = reading.parse(value);
  const protagonist = parsed.playerName ?? "凯尔";
  return parsed.lines.map(({speaker, emotion, text}) => {
    const noPortrait = speaker === "narrator" || speaker === "kael";
    const cues: Record<string, string> = noPortrait ? {speaker} : {speaker, emotion};
    return {
      role: speaker === "narrator" ? "narrator" : "character",
      speaker: speaker === "kael" ? protagonist : directorActorNames[speaker],
      text,
      cues,
    };
  });
}

function buildHistory(prior: readonly PriorSceneTurn[], actors: string[], budget: number, playerName = "凯尔") {
  const history: WriterPreset["history"] = [];
  for (const item of [...prior].reverse()) {
    const turn = item.turn;
    const group: WriterPreset["history"] = [];
    if (item.playerInput) group.push({ role: "user", content: item.playerInput, turn, knownBy: actors });
    const lines = item.lines.map(line => line.speaker === "narrator"
      ? line.text : `${line.speaker === "kael" ? playerName : (directorActorNames[line.speaker] ?? line.speaker)}：${line.text}`);
    if (lines.length) group.push({ role: "assistant", content: lines.join("\n"), turn, knownBy: actors });
    const cost = group.reduce((total, m) => total + estimateTokens(m.content + "\n"), 0);
    if (cost > budget) {
      // A long turn can exceed the entire history allowance. Keep intact, already-read lines.
      const tail: string[] = [];
      for (const line of lines.reverse()) {
        const tokens = estimateTokens(line + "\n");
        if (tokens > budget) break;
        tail.unshift(line);
        budget -= tokens;
      }
      if (tail.length) history.unshift({ role: "assistant", content: tail.join("\n"), turn, knownBy: actors });
      break;
    }
    history.unshift(...group);
    budget -= cost;
  }
  return history;
}

export function sceneWriter(options: SceneWriteOptions): WriterPreset {
  const {
    scene, focus, lane, mode, turn, gmSuggestClose = false,
    playerInput, playerOrigin, priorTurns = [], storyHorizon,
    sceneTruth, truthUpdates = [], newTruth, newTruthUpdate,
    injections = [], activeLore = [],
    lens = [], catalog = [], facts = [], recent = [], deck,
  } = options;
  const effectiveTruth = newTruth ?? sceneTruth;
  const effectiveTruthUpdates: SceneTruthUpdate[] = [
    ...truthUpdates,
    ...(newTruthUpdate ? [{ turn, text: newTruthUpdate }] : []),
  ];
  const {actorIds, playerName, locationId, eventId} = scene;
  const expedition = scene.form === "expedition";
  const reply = expedition && mode === "free_text";
  const visibleContext = [
    scene.title,
    scene.situation,
    ...(playerInput ? [playerInput] : []),
  ].join("\n");
  const loreBooks = sceneLore(catalog, {
    task: expedition ? "expedition" : "offer", locationId, actorIds, playerName, context: visibleContext,
    lights: activeLore, inherited: deck?.lore,
  });
  const actors = actorIds.map(id => ({
    id, name: directorActorNames[id], emotions: emotions(id),
  }));
  const slot = (id: string, title: string, text: string) =>
    ({ id, title, text, role: "system" as const, knownBy: actorIds });
  const writerFacts = facts.filter(f => f.lod === 1 && (f.path === "/world/calendar" ||
    f.path.startsWith("/events/") || f.path.startsWith("/relations/") ||
    ["/expedition/active", "/party/growth", "/mansion/inventory"].includes(f.path)))
    .map(({ path, value }) => ({ path, value }));
  const allowedPaths = new Set<string>(facts.map(f => f.path));
  const memories = recent.flatMap(item => {
    const readers = item.knownBy;
    if (!readers || !actorIds.length) return [];
    if (sharedBy(readers, actorIds)) {
      const emphasis = lens.find(e => e.mode === "emphasize" && e.target === "episode" && e.id === item.episodeId);
      const parts = new Set([item.digest, item.quote, emphasis?.hint].filter(Boolean));
      return [[...parts].join(" · ")];
    }
    return [];
  });
  // Honor GM's curate_scene_context emphasize entries & hints (only for audience-authorized targets).
  const foregroundLines = lens
    .filter(entry => entry.mode === "emphasize")
    .flatMap(entry => {
      if (entry.target === "path" && allowedPaths.has(entry.id) && entry.hint) {
        return [`· ${entry.id}（导演聚焦：${entry.hint}）`];
      }
      return [];
    });
  // Carry only actual stage notes for one transition. Focus, choices and expressions expire with the scene.
  const noted = new Set(injections.map(item => item.text));
  const inheritedNotes = (deck?.notes ?? []).filter(note => {
    if (!/^zone_note_\d+$/.test(note.id) || !sharedBy(note.knownBy, actorIds) || noted.has(note.text)) return false;
    noted.add(note.text);
    return true;
  });
  const abyssaGuard = actorIds.includes("abyssa")
    ? [
      slot(
        "abyssa_voice",
        "艾比希斯本音守则（在场生效）",
        "艾比希斯是屋子主人，对勇者偏爱极高且毫无防备，但长期被四天王照料，早期尚未长出人类式体贴与利他习惯。她的亲近表现为无恶意、零情绪勒索的猫系自我中心与排他偏爱（毫不见外地共享手边物件、留他在触手可及处、一本正经用非人逻辑提出省事的小要求）；绝不提前写成主动留食、懂事照顾对方的贤惠女友或喂食贴贴，也绝不写成尖酸挑剔、发脾气闹别扭、支使勇者跑腿的娇蛮小仙女或装弱缩角落受气（被拒绝或拆台时永远波澜不惊，要么平淡接受，要么自己用黑影解决）。说话平淡、零多余语气词（不用吧/呢/嘛/呀/倒是/可不行）、主谓完整，省略号仅真停顿时偶用，靠非人思维错位带出轻快反差。",
      ),
    ]
    : [];
  const gmNoteSlots = [
    ...(storyHorizon ? [slot("storyHorizon", "本场共知", storyHorizon)] : []),
    ...inheritedNotes.map(note => ({...note, id: "previous_" + note.id, title: "前场场记"})),
    ...(focus ? [slot("focus", "导演简报", focus)] : []),
    ...(!expedition && (effectiveTruth || effectiveTruthUpdates.length)
      ? [slot("scene_truth", "本场客观底牌", formatSceneTruthSlot(effectiveTruth, effectiveTruthUpdates, mode === "offer"))]
      : []),
    ...abyssaGuard,
    ...(foregroundLines.length ? [slot("foreground", "本场前景聚焦", foregroundLines.join("\n"))] : []),
    ...injections.filter(note => note.turn <= turn && sharedBy(note.knownBy, actorIds))
      .map((note, idx) => slot(`zone_note_${idx + 1}`, `场记（第 ${note.turn} 轮）`, note.text)),
    ...(memories.length ? [slot("recall", "可用往事",
      "回忆仅限标明的知情人，旁人无从得知。追问旧约时，只复述有据的部分。区分当时的嘱托与玩家后来实际做过的事，别补写原因或替玩家确认履约。\n" +
      memories.join("\n"))] : []),
  ];
  const priorEmotions = new Map<string, string>();
  const last = priorTurns.at(-1);
  if (last) {
    const reminder = styleCadenceReminder(last.lines, playerInput);
    if (reminder) gmNoteSlots.push(slot("cadence", "上轮复读提醒", reminder));
    const newestFirst = priorTurns.flatMap(item => item.lines).reverse();
    for (const actor of actors) {
      const expression = newestFirst.find(line => line.speaker === actor.id)?.emotion;
      if (expression) {
        priorEmotions.set(actor.id, expression);
        gmNoteSlots.push(slot("expression_" + actor.id, "上幕神情",
          `上一幕结束时${actor.name}停留的神情为 ${expression}（情绪未变时沿用此差分，有新变化再切换；旁白不标差分）。`));
      }
    }
  }
  const recallCost = recent.reduce((sum, item) =>
    sum + estimateTokens(`· ${item.digest} · ${item.quote}\n`), 0);
  const history = buildHistory(priorTurns, actorIds, memoryBudget.history - recallCost, playerName);
  const input = playerInput ? "玩家此刻的言行意图：" + playerInput : "本轮互动方向：" + scene.intent;
  let original: string | undefined;
  return {
    preset: {
      ...mansionPreset(mode, turn, playerName, !expedition, expedition),
      ...(scene.homeStep && mode === "offer" && {generationProfileRef: "abyssa-r8:" + scene.homeStep}),
      ...((scene.form === "bond" || scene.form === "cognition") && mode !== "offer" && {generationProfileRef: "abyssa-r8:" + scene.homeStep + ":reply"}),
      ...(expedition && {generationProfileRef: "abyssa-r8:expedition:" + (reply ? "reply:" : "") + actorIds[0]}),
    },
    ...(!expedition && {askGM: "planning" as const}),
    loreBooks,
    history,
    input,
    format: expedition ? encounterFormat(reply) : format,
    slots: {
      character_and_scene: [
        slot("cast", "在场角色与差分", JSON.stringify({playerName, locationId, actors, emotionLabels: EMOTION_LABELS})),
        slot("offer", scene.title, (scene.form === "vignette" ? "这是轻日常，不强派差事。" : "") + scene.situation),
        ...(writerFacts.length ? [slot("visible_state", "在场已知现况", JSON.stringify(writerFacts))] : []),
      ],
      gm_notes: gmNoteSlots,
    },
    publication: {scope: "scene", format: "json"},
    repairSource(raw) {
      // Only a complete draft with a malformed self-closing tag terminator is repairable.
      // Protect speakers, emotions, prose, choices and suggest_close verbatim.
      const normalized = raw
        .replace(/(<cue\s+(?:[^>"']|"[^"]*"|'[^']*')+?)>/gu, (match, head: string) =>
          head.trimEnd().endsWith("/") ? match : `${head}/>`)
        .replace(/<(choice|suggest_close|end)>/gu, "<$1/>");
      if (normalized === raw) return [];
      try {
        const {value} = decodeRaw(normalized, actorIds, priorEmotions, expedition, reply);
        original = normalized.trim();
        return value.lines.map(line => line.text);
      } catch {
        return [];
      }
    },
    decode(raw): ReturnType<WriterPreset["decode"]> {
      if (original !== undefined && raw.trim() !== original) throw Error("格式修复改变了演出原文");
      const {value: decoded, branches, writerSuggestClose} = decodeRaw(raw, actorIds, priorEmotions, expedition, reply);
      const value = playerName && playerName !== "凯尔" ? {...decoded, playerName} : decoded;
      if (reply) return {value, mutation: {action: "deliverReply", payload: {id: eventId, lines: value.lines}}};
      if (expedition) return {value, mutation: {action: "deliverEncounter", payload: {id: eventId, value, branches: branches ?? []}}};
      const suggestedClose = suggestClose(lane, writerSuggestClose, gmSuggestClose);
      return {
        value,
        mutation: {
          action: "deliverSceneTurn",
          payload: {
            eventId,
            locationId,
            turn,
            mode,
            lane,
            ...(playerInput !== undefined ? {playerInput} : {}),
            ...(playerOrigin !== undefined ? {playerOrigin} : {}),
            ...(newTruth ? {truth: newTruth} : {}),
            ...(newTruthUpdate ? {truthUpdate: newTruthUpdate} : {}),
            value,
            suggestedClose,
          },
        },
      };
    },
  };
}
