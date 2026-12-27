import { z, type DispatchPolicy, type Json, type LoreCatalog, type ModelMessage, type NativePreset, type ReadingBlock, type WriterPreset, type ZoneState } from "@koma/protocol";
import { projectState, type StateNode } from "@koma/protocol/state-vfs";
import { suggestClose } from "@koma/protocol/zone";
import { directorActorNames } from "../game-application/airp-director/scene";
import { chineseDialogue } from "../game-application/airp-generation/creative-output";
import { CHARACTER_EMOTION_PROFILES } from "../content/presentation/character-emotions";
import { EMOTION_LABELS } from "../shared/domain/presentation/emotion";
import { sceneLore } from "./lore";

declare const __ABYSSA_R8__: NativePreset;
const preset = __ABYSSA_R8__;

export type Offer = {
  cardId: string;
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
  mode: "offer" | "continue" | "free_text";
  turn: number;
  gmSuggestClose?: boolean;
  playerInput?: string;
  playerOrigin?: "option" | "free_text";
  priorTurns?: readonly PriorSceneTurn[];
  injections?: ZoneState["injections"];
  activeLore?: ZoneState["activeLore"];
  catalog?: LoreCatalog;
  vfsNodes?: readonly StateNode[];
};

const sentence = z.string().trim().min(1).max(12000).regex(/^[^<>\r\n\u3040-\u30ff]+$/u).regex(/\p{Script=Han}/u);
export const performance = z.strictObject({
  lines: z.array(z.strictObject({speaker: z.string().min(1), emotion: z.string().min(1), text: sentence})).min(1).max(256),
  choices: z.array(sentence.max(80).regex(/^[^「」]+$/u)).length(3),
}).refine(value => new Set(value.choices).size === 3, "回应选项重复");

const format = [
  '只交付本轮演出。每行一个自然段，行首写 <cue speaker="角色ID" emotion="差分ID"/>。',
  '旁白用 narrator 和 neutral，内容为简体中文。角色台词用「日本語原文（中文翻译）」并保留引号。',
  '只让本场角色发言，依据角色所知回应。卡片示例只作声线参考。玩家的姓名来自档案，禁止替玩家发言、决定、接单或交付。',
  '末尾给三行 <choice/>中文短标签，表达三种可继续交谈或回应的建议，候选均未发生。若话题已告一段落，可在 <end/> 前单独加一行 <suggest_close/> 提示可离场（不得锁门）。最后单独一行 <end/>。',
].join("\n");

function emotions(actorId: string) {
  return [...Object.keys(EMOTION_LABELS), ...Object.keys(CHARACTER_EMOTION_PROFILES[actorId]?.specials ?? {})];
}

export function validatePerformance(value: unknown, actors: string[]) {
  const result = performance.parse(value);
  for (const line of result.lines) {
    if (line.speaker === "narrator") {
      if (line.emotion !== "neutral" || /[「」]/u.test(line.text)) throw Error("旁白含对白或差分");
    } else if (!actors.includes(line.speaker) || !emotions(line.speaker).includes(line.emotion)) {
      throw Error("角色未在场或差分未授权");
    } else if (!/^「[^「」]+」$/u.test(line.text)) {
      throw Error("角色台词须为单句引号块");
    }
  }
  if (!result.lines.some(line => line.speaker !== "narrator")) throw Error("邀约缺少角色对白");
  return result;
}

function decodeRaw(raw: string, actors: string[]) {
  const rows = raw.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (rows.pop() !== "<end/>") throw Error("演出未完整结束");
  let writerSuggestClose = false;
  if (rows.at(-1) === "<suggest_close/>") {
    rows.pop();
    writerSuggestClose = true;
  }
  const choices = rows.splice(-3).map(row => {
    if (!row.startsWith("<choice/>")) throw Error("缺少可选回应");
    return row.slice("<choice/>".length).trim();
  });
  const lines = rows.map(row => {
    const cue = /^<cue speaker="([\w-]+)" emotion="([\w-]+)"\/>\s*(.+)$/u.exec(row);
    if (!cue) throw Error("缺少角色与差分标记");
    const [, speaker, emotion, original] = cue;
    const text = speaker === "narrator" ? original : chineseDialogue(original);
    return {speaker, emotion, text};
  });
  return {value: validatePerformance({lines, choices}, actors), writerSuggestClose};
}

export function displayReading(presetId: string, value: Json): ReadingBlock[] {
  if (presetId !== preset.presetId) throw Error("未知演出预设");
  return performance.parse(value).lines.map(({speaker, emotion, text}) => ({
    role: speaker === "narrator" ? "narrator" : "character",
    speaker: directorActorNames[speaker], text, cues: {speaker, emotion},
  }));
}

function buildHistory(priorTurns: readonly PriorSceneTurn[]): ModelMessage[] {
  const messages: ModelMessage[] = [];
  for (const item of priorTurns) {
    if (item.playerInput) {
      messages.push({role: "user", content: item.playerInput});
    }
    // Strictly exclude unchosen suggestions from history; only performed lines enter.
    const rendered = item.lines
      .map(line => line.speaker === "narrator" ? line.text : `${directorActorNames[line.speaker] ?? line.speaker}：${line.text}`)
      .join("\n");
    if (rendered) messages.push({role: "assistant", content: rendered});
  }
  return messages;
}

export function sceneWriter(options: SceneWriteOptions): WriterPreset {
  const {
    scene, focus, lane, mode, turn, gmSuggestClose = false,
    playerInput, playerOrigin, priorTurns = [], injections = [], activeLore = [],
    catalog = [], vfsNodes = [],
  } = options;
  const {actorIds, playerName, locationId, eventId} = scene;
  const visibleContext = [
    scene.title,
    scene.situation,
    ...(playerInput ? [playerInput] : []),
  ].join("\n");
  const loreBooks = sceneLore(catalog, {
    task: "offer", locationId, actorIds, playerName, context: visibleContext, lights: activeLore,
  });
  const actors = actorIds.map(id => ({id, name: directorActorNames[id], emotions: emotions(id)}));
  const slot = (id: string, title: string, text: string) => ({id, title, text, role: "system" as const});
  // Strictly project Writer-perspective facts only (gm_only & absent private memories are physically stripped).
  const writerFacts = vfsNodes.length
    ? projectState(vfsNodes, { perspective: "writer", lod: 1 })
      .filter(f => f.path !== "/mansion/facilities")
      .map(f => ({ path: f.path, value: f.value }))
    : [];
  const gmNoteSlots = [
    slot("focus", "本次演出", focus),
    ...injections.map((note, idx) => slot(`zone_note_${idx + 1}`, `场记（第 ${note.turn} 轮）`, note.text)),
  ];
  const writerPreset: NativePreset = mode === "continue"
    ? {...preset, generationProfileRef: "abyssa-r8:continue"}
    : mode === "free_text"
      ? {...preset, generationProfileRef: "abyssa-r8:free_text"}
      : preset;
  const history = buildHistory(priorTurns);
  const input = playerInput ?? scene.intent;
  let original: string | undefined;
  return {
    preset: writerPreset,
    loreBooks,
    history,
    input,
    format,
    slots: {
      character_and_scene: [
        slot("cast", "在场角色与差分", JSON.stringify({playerName, locationId, actors})),
        slot("offer", scene.title, scene.situation),
        ...(writerFacts.length ? [slot("visible_state", "在场已知现况", JSON.stringify(writerFacts))] : []),
      ],
      gm_notes: gmNoteSlots,
    },
    publication: {scope: "scene", format: "json"},
    repairSource(raw) {
      // Only a complete draft with a malformed tag terminator is repairable.
      // Protect speakers, translations, choices and suggest_close as well as displayed lines.
      const normalized = raw.replace(/(<cue speaker="[\w-]+" emotion="[\w-]+")>/g, "$1/>");
      if (normalized === raw) return [];
      try {
        const {value} = decodeRaw(normalized, actorIds);
        original = normalized.trim();
        return value.lines.map(line => line.text);
      } catch {
        return [];
      }
    },
    decode(raw) {
      if (original !== undefined && raw.trim() !== original) throw Error("格式修复改变了演出原文");
      const {value, writerSuggestClose} = decodeRaw(raw, actorIds);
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
            value,
            suggestedClose,
          },
        },
      };
    },
  };
}

/** Convenience wrapper preserved for single-turn offer projection. */
export function offerWriter(scene: Offer, focus: string, catalog: LoreCatalog, vfsNodes: readonly StateNode[] = []): WriterPreset {
  return sceneWriter({
    scene,
    focus,
    lane: "agent",
    mode: "offer",
    turn: 1,
    catalog,
    vfsNodes,
  });
}
