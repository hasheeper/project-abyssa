import * as v from "../contracts/validation";
import { chapterLengths, type D5Projection, type ChapterReading, type ChapterBeat, type ChapterEffect } from "./d5-types";

export const medicineReward = 300;
export function parseChapterEvent(raw: unknown): ChapterReading | ChapterEffect {
  const c = v.record(raw, "chapter");
  if (c.type === "chapter-effect") {
    v.record(raw, "chapter", ["type", "effect", "eventId", "decisionId"]);
    return {type: c.type, effect: v.choice(c.effect, ["answer", "medicine"] as const, "effect"),
      eventId: v.id(c.eventId, "eventId"), decisionId: v.id(c.decisionId, "decisionId")};
  }
  v.record(raw, "chapter", ["type", "beat", "terminalId", "readCount", "skipped", "stance"]);
  const beat = v.choice(c.beat, Object.keys(chapterLengths) as ChapterBeat[], "beat");
  const readCount = v.number(c.readCount, "readCount", 0, chapterLengths[beat]);
  const skipped = v.boolean(c.skipped, "skipped");
  if (skipped !== (readCount < chapterLengths[beat])) v.invalid("chapter", "Incomplete chapter reading");
  const stance = beat === "council" && !skipped ? v.choice(c.stance, ["guard", "report", "track"] as const, "stance") : null;
  if (stance !== c.stance) v.invalid("chapter", "Unplayed chapter choice");
  return {type: "chapter-read", beat, terminalId: v.id(c.terminalId, "terminalId"), readCount, skipped, stance};
}

type ChapterState = Pick<D5Projection, "chapterStory" | "settlements" | "giftGrantId" | "manor" | "chapterClaim">;
export function nextChapterReading(state: ChapterState) {
  const story = state.chapterStory;
  if (!story) return;
  const read = (beat: ChapterBeat) => story.readings.some(row => row.beat === beat);
  const reef = state.settlements.filter(t => t.routeId === "tide-reef.ordinary" && t.outcome === "cleared")[1];
  if (!reef) return;
  if (!read("rescue")) return {beat: "rescue", terminalId: reef.id} as const;
  if (state.giftGrantId && !read("briefing")) return {beat: "briefing", terminalId: reef.id} as const;
  const ending = state.manor.story;
  if (ending?.status === "viewed" && !state.chapterClaim) return {beat: "council", terminalId: ending.terminalId} as const;
  if (ending && story.readings.some(r => r.beat === "council" && !r.skipped) && !read("seal"))
    return {beat: "seal", terminalId: ending.terminalId} as const;
  if (ending && story.answer && !read("epilogue")) return {beat: "epilogue", terminalId: ending.terminalId} as const;
}

export function sealChapter(state: D5Projection, id: string, revision: number) {
  const takeover = state.manor.takeover;
  if (!takeover || takeover.terminalId !== state.manor.story?.terminalId || state.chapterClaim)
    v.invalid("story", "Missing or duplicate first-clear return");
  state.chapterCompletion = {id, terminalId: takeover.terminalId, revision};
  state.chapterClaim = {id, completionId: id, revision};
  if (!state.availableCharacterIds.includes("marietta")) state.availableCharacterIds.push("marietta");
}

export function applyChapterEvent(state: D5Projection, e: ChapterReading | ChapterEffect, id: string, revision: number) {
  const story = state.chapterStory;
  if (!story || state.activeStoryId || state.activeRunRef) v.invalid("chapter", "No eligible chapter");
  if (e.type === "chapter-read") {
    const next = nextChapterReading(state);
    if (next?.beat !== e.beat || next.terminalId !== e.terminalId) v.invalid("chapter", "Missing chapter beat or stale source");
    story.readings.push(e);
    if (e.beat === "council") sealChapter(state, id, revision);
    return;
  }
  // The director validates the same decision against the actual response / returned item.
  if (!state.chapterClaim || story[e.effect]) v.invalid("chapter", "Ineligible or duplicate chapter effect");
  story[e.effect] = e.decisionId;
  if (e.effect === "medicine") state.funds.party += medicineReward;
}
