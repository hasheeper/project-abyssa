import type { Json } from "@koma/protocol";

const curios = ["潮痕铜扣", "六角旧罗盘"].map(name => ({
  unknownName: "覆着盐霜的旧物", appearance: "铜壳缝里积着一圈发白的盐。",
  name, description: "拭净铜壳后，背面露出一枚浅浅的船锚印。",
  selectUnknown: {text: "先别刮，当心把底下那层也刮花了。", emotion: "neutral"},
  selectKnown: {text: "这枚船锚印还挺清楚。", emotion: "smile"},
  appraisal: [{text: "瞧，盐壳一擦掉，底下的铜还亮着呢。", emotion: "confident"}],
  sold: {text: "成交。喏，你的份。", emotion: "smile"},
}));

export const expeditionSamples: Record<string, {tool: string; input: Record<string, Json>}> = {};
for (const count of [0, 1, 2]) {
  for (const patrol of [true, false]) {
    const node = patrol
      ? {slotId: "slot:3:0:cleared", companion: 1, objectiveId: "ripple.elora.old-medicine-case",
        intent: "清房后同伴看看药箱上的旧搭扣。", itemDescription: "勤务走廊里找到的空药箱，黄铜搭扣已经磨暗。"}
      : {slotId: "slot:1:0:arrive", companion: 1, objectiveId: null, itemDescription: null, intent: "留意入口附近的动静，和身边的同伴交换一个眼神。"};
    expeditionSamples["expedition:" + (patrol ? "patrol" : "explore") + ":" + count] = {
      tool: "propose_expedition",
      input: {focus: patrol ? "巡守时留意艾洛拉的空药箱。" : "与同伴一起探路。", nodes: [node], appraisalItems: curios.slice(0, count)},
    };
  }
}

export const encounterSamples = Object.fromEntries(
  ["elora", "eustice", "norma", "kororo", "marietta"].map(actor => ["abyssa-r8:expedition:" + actor, [
    '<cue speaker="narrator"/>身旁的脚步停了下来。',
    '<cue speaker="' + actor + '" emotion="neutral"/>「要在这儿歇口气吗？」',
    '<choice/>点头应一声', '<choice/>示意自己还有余力', '<end/>',
  ].join("\n")]),
);
