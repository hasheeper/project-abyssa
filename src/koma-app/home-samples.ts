import type { Json } from "@koma/protocol";

// Offline samples for the existing medicine-case commission.
const scenes = {
  feedback: ["巡守反馈", "艾洛拉认出了药箱的黄铜搭扣。", "「是这只。先让我看看搭扣还牢不牢。」"],
  failed: ["巡守未果", "这趟没带回药箱，委托仍然保留。", "「没找到也没关系，下次路过再看看吧。」"],
  result: ["交还药箱", "艾洛拉接过了玩家交付的空药箱。", "「谢谢。这下绷带和药瓶能分开放了。」"],
  followup: ["药箱的后续", "艾洛拉把新卷好的绷带放进药箱。", "「上回你带回来的药箱，隔板正合适。」"],
};
export const homeGmSamples: Record<string, {tool: string; input: Record<string, Json>}> = {};
export const homeWriterSamples: Record<string, string> = {};

for (const [role, [title, summary, quote]] of Object.entries(scenes)) {
  homeGmSamples["home:" + role] = {tool: "run_writer", input: {
    presetId: "abyssa-r8", mode: "offer", decision: "await-player",
    brief: {blueprint: {angle: title, dynamics: summary, guard: "遵守交付进度，等玩家决定。"}, focus: "situation"},
  }};
  homeWriterSamples["abyssa-r8:" + role] = [
    '<cue speaker="narrator"/>艾洛拉抬起头。',
    '<cue speaker="elora" emotion="smile"/>' + quote,
    "<choice/>问问绷带的事", "<choice/>说起上次巡守", "<choice/>聊聊近况", "<end/>",
  ].join("\n");
  const basisIds = [role === "result" ? "home:delivery" : "decision:leave"];
  const point = {kind: "fact", text: summary, speakerId: null, knownBy: ["kael", "elora"], basisIds};
  homeGmSamples["settle:" + role] = {tool: "settle_scene", input: {
    title, overview: summary,
    episodes: [{id: role, title, startTurn: 1, endTurn: 2, summary, digest: title, quote, touch: []}],
    memoryPoints: [point],
    affinity: role === "result" ? [{grantId: "affinity:elora", gradeId: "closer", reason: summary, basisIds}] : [],
    openThreads: role === "feedback" ? [{...point, key: "handover", until: "event-end", text: "空药箱待交付。"}] : [],
  }};
}
