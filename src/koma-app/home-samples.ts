import { breakthroughCards } from "../game-application/airp-director/bond";
import { sofaOptions, sofaQuestions } from "../game-application/airp-director/chapter";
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

// Same anchors and questions as the shipped cards. Sample replies exercise all four other speakers.
const examples: Record<string, [string, string, string, string]> = {
  "growth.eustice.lv2": ["按军校条例，这份值日表早该退回去了。", "你倒把每个人的习惯都算进去了", "指着给她自己留的空白", "……那我也提个要求。明天下午，陪我喝红茶。不谈战术。"],
  "growth.elora.lv2": ["这里还能再省一笔。", "把神官省垮了，得多花多少药钱", "给甜浆果那行画个圈", "那艾洛拉就记上啦。你也得答应我，有伤不许藏。"],
  "growth.kororo.lv2": ["魔力只剩百分之二了。搬箱子这种事，队长自己想办法。", "指指已经落地的箱子", "夸她这百分之二可真够用", "这叫最低成本投资。队长，毯子拿来，肩膀也借我一下。"],
  "growth.marietta.lv2": ["勇者大人，这件旧物似乎该换新了。", "旧的用惯了，放着吧", "太干净了，大家连杯子都不敢碰", "这一隅的失礼，我会在巡检记录里为您单列一条例外。"],
  "sofa.noise": ["", ...sofaOptions["sofa.noise"], "……那这半边，替她们留着。"],
  "sofa.repair": ["", ...sofaOptions["sofa.repair"], "……那我把线头按住。这样缝，快一点。"],
  "sofa.shell": ["", ...sofaOptions["sofa.shell"], "……那就再晃一下。"],
  "sofa.rules": ["", ...sofaOptions["sofa.rules"], "……那我要替她把门撑住。下一次，她就不用撞了。"],
};
for (const card of [...breakthroughCards, ...Object.values(sofaQuestions)]) {
  if (card.giverId === "norma") continue;
  const {id, title, giverId, synopsis} = card;
  const [line, option, other, reply] = examples[id];
  const quote = "「" + (line || card.motivation) + "」";
  for (const [key, mode] of [["home:" + id, "offer"], [id + ":free_text", "free_text"], [id + ":check", "continue"]]) {
    homeGmSamples[key] = {tool: "run_writer", input: {
      presetId: "abyssa-r8", mode, decision: "await-player",
      brief: {blueprint: {angle: title, dynamics: synopsis, guard: "留给玩家回答。"}, focus: "situation"},
    }};
  }
  homeWriterSamples["abyssa-r8:" + id] = [
    '<cue speaker="narrator"/>' + synopsis, '<cue speaker="' + giverId + '" emotion="neutral"/>' + quote,
    "<choice/>" + option, "<choice/>" + other, "<end/>",
  ].join("\n");
  homeWriterSamples["abyssa-r8:" + id + ":reply"] = [
    '<cue speaker="' + giverId + '" emotion="neutral"/>「' + reply + "」",
    "<choice/>接着聊聊", "<choice/>点点头", "<end/>",
  ].join("\n");
  for (const endTurn of [2, 3, 4]) {
    homeGmSamples["settle:" + id + ":" + endTurn] = {tool: "settle_scene", input: {
      title, overview: synopsis,
      episodes: [{id: "conversation", title, startTurn: 1, endTurn, summary: synopsis, digest: title, quote, touch: ["/relations/" + giverId]}],
      memoryPoints: [{kind: "fact", text: synopsis, speakerId: null, knownBy: ["kael", giverId], basisIds: ["turn:1:read"]}],
    }};
  }
}

const title = "报销单漏了账";
const summary = "诺玛交来报销单，漏写了替同伴垫的几笔钱。";
const quote = "「BOSS，先说好，棒棒糖也算公费。」";
for (const [key, mode] of Object.entries({
  "home:bond": "offer", "growth.norma.lv2:free_text": "free_text", "growth.norma.lv2:check": "continue",
})) {
  homeGmSamples[key] = {tool: "run_writer", input: {
    presetId: "abyssa-r8", mode, decision: "await-player",
    brief: {blueprint: {angle: title, dynamics: summary, guard: "只谈眼前的单子。"}, focus: "漏掉的那几笔钱"},
  }};
}
homeWriterSamples["abyssa-r8:bond"] = [
  '<cue speaker="narrator"/>诺玛把一沓手写的报销单拍上桌。', '<cue speaker="norma" emotion="wry"/>' + quote,
  "<choice/>把替大家垫的几笔也添上，连糖一起批", "<choice/>问她怎么把自己的开销漏了", "<end/>",
].join("\n");
homeWriterSamples["abyssa-r8:bond:reply"] = [
  '<cue speaker="narrator"/>兜帽上的铁环响了一声。诺玛咔嚓咬碎了糖。',
  '<cue speaker="norma" emotion="smile"/>「行啊。下次进城，棒棒糖归你挑。大小姐和小神官那边，有麻烦我来。」',
  "<choice/>问她想吃什么口味", "<choice/>收好报销单", "<end/>",
].join("\n");
for (const endTurn of [2, 3, 4]) {
  homeGmSamples["settle:bond:" + endTurn] = {tool: "settle_scene", input: {
    title, overview: summary,
    episodes: [{id: "bond", title, startTurn: 1, endTurn, summary, digest: title, quote, touch: ["/relations/norma"]}],
    memoryPoints: [{kind: "fact", text: summary, speakerId: null, knownBy: ["kael", "norma"], basisIds: ["turn:1:read"]}],
  }};
}
