import { z } from "@koma/protocol";

export const groundTruthSchema = z.string().trim().min(1).max(300).describe(
  "仅当本场确有客观信息差（调查委托、辨认物件、核对案情或确有真实原委的特殊戏）时可选填 1～2 句冰冷中性的客观实情；普通轻松日常与沙发独处直接省略，绝不硬凑秘密或暗藏好意",
);

/** Legacy 4-field shape retained strictly for lossless decoding of existing checkpoints. */
export const legacySceneTruthSchema = z.strictObject({
  premise: z.string().trim().min(1).max(220),
  hiddenAgenda: z.string().trim().min(1).max(220),
  visibleTell: z.string().trim().min(1).max(220),
  revealRule: z.string().trim().min(1).max(220),
});
export type LegacySceneTruth = z.infer<typeof legacySceneTruthSchema>;

export const sceneTruthUpdateSchema = z.strictObject({
  turn: z.int().positive(),
  text: z.string().trim().min(1).max(240),
});
export type SceneTruthUpdate = z.infer<typeof sceneTruthUpdateSchema>;

export function resolveGroundTruth(groundTruth?: string, legacy?: LegacySceneTruth): string | undefined {
  return groundTruth ?? legacy?.premise;
}

export function formatGroundTruthSlot(
  groundTruth: string | undefined,
  updates: readonly SceneTruthUpdate[] = [],
): string {
  const lines = ["【本场客观实情（玩家不可见，全程准绳）】"];
  if (groundTruth) lines.push(`- 实情：${groundTruth}`);
  if (updates.length) {
    lines.push(`- 场中演进：${updates.map(u => `第${u.turn}轮：${u.text}`).join("；")}`);
  }
  lines.push("- 玩家发言只是主角本人的判断或试探，不自动改写上述客观实情；角色按原卡智商与性格自然接招。");
  return lines.join("\n");
}
