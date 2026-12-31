import { z } from "@koma/protocol";

export const sceneTruthSchema = z.strictObject({
  premise: z.string().trim().min(1).max(220).describe(
    "本场客观实情（1～2 句直白事实）：眼前物件或事情的真实底细；温馨日常可只是寻常实情，不强编阴谋，不写情绪副词",
  ),
  hiddenAgenda: z.string().trim().min(1).max(220).describe(
    "在场角色没直说的真实意图、面子、顾虑或后手（1～2 句）",
  ),
  visibleTell: z.string().trim().min(1).max(220).describe(
    "首轮必须自然融进画面与动作的明面线索或物理破绽（1 句），让老兵主角不用背设定也能一眼看出七八分门道",
  ),
  revealRule: z.string().trim().min(1).max(220).describe(
    "接招分寸（1 句）：不首轮自爆；玩家点破、逗趣或猜偏时角色如何按原卡智商与底牌势均力敌接招，绝不降智认怂也不把玩家当小丑",
  ),
});
export type SceneTruth = z.infer<typeof sceneTruthSchema>;

export const sceneTruthUpdateSchema = z.strictObject({
  turn: z.int().positive(),
  text: z.string().trim().min(1).max(240),
});
export type SceneTruthUpdate = z.infer<typeof sceneTruthUpdateSchema>;

export function formatSceneTruthSlot(
  truth: SceneTruth | undefined,
  updates: readonly SceneTruthUpdate[] = [],
  isOpening = false,
): string {
  const lines = [
    "【本场微真相与明线索（玩家不可见，全程客观准绳，绝不首轮自爆）】",
  ];
  if (truth) {
    lines.push(
      `- 客观实情：${truth.premise}`,
      `- 角色心思：${truth.hiddenAgenda}`,
      `- 首轮明线：${truth.visibleTell}${isOpening ? "（本轮须将此细节自然融进画面与动作，让老兵主角一眼看出七八分门道，不让玩家抓瞎）" : ""}`,
      `- 接招分寸：${truth.revealRule}`,
    );
  }
  if (updates.length) {
    lines.push(`- 场中演进：${updates.map(u => `第${u.turn}轮：${u.text}`).join("；")}`);
  }
  lines.push(
    "- 演出铁律：玩家发言只是主角本人的判断或试探，不自动改写实情；选项须体现看清局面后的不同应对风格，严禁抓瞎、审案或小丑盲猜；无论猜中还是猜偏，角色均按原卡智商与底牌势均力敌接招，既不降智滑跪，也不嘲讽羞辱主角。",
  );
  return lines.join("\n");
}
