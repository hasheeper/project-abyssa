import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import source from "./scenes/first-morning.json";
import { FIRST_MORNING_ENTRIES, FIRST_MORNING_TITLES } from "./first-morning";
import { parseAvgStory } from "../../shared/domain/avg/story";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([key]) => !["actors", "holdMs", "effect", "itemId"].includes(key)).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, canonical(v)]));
  return value;
}
it("preserves the cleaned first-morning dialogue, branches and presentation identities", () => {
  // User-authorized cleanup (2026-12-30): removed brackets, clichés, slang, translationese, and aligned pronouns & 王都.
  const hash = createHash("sha256").update(JSON.stringify(canonical({ entries: FIRST_MORNING_ENTRIES, titles: FIRST_MORNING_TITLES }))).digest("hex");
  expect(hash).toBe("9424049e853874385762cfcc53bae7cf2916e6ba47ff450d65d5e81625ca70d5");
});

it("keeps clean Chinese prose, valid speakers and complete punctuation without stage brackets", () => {
  const story = parseAvgStory(source);
  const frames = story.nodes.flatMap(n=>n.kind==="branch"?Object.values(n.variants).flat():n.kind==="beat"?n.frames:[]);
  const spoken = frames.filter(f=>f.kind==="dialogue");
  const narrated = frames.filter(f=>f.kind==="narration");
  expect(story.nodes).toHaveLength(120);
  expect(frames).toHaveLength(199);
  expect(spoken.length).toBeGreaterThan(80);
  expect(narrated.length).toBeGreaterThan(60);
  expect(frames.some(f=>f.effect==="break" || f.sound==="glass")).toBe(false);
  for (const frame of [...spoken, ...narrated]) {
    expect(frame.text).not.toMatch(/[（）()]/);
    expect(frame.text).toMatch(/[。！？…~—]$/);
    expect(frame.text).not.toMatch(/……[。]|——，|…………|帝都|\{\{user\}\}先生|诺玛小姐|公家的账目|情绪：|动作：|嚼嚼动效|凯尔|威能|毫无征兆|不堪重负|少爷兵|讨厌鬼|没好果子|擦屁股|一个德性|磨半天嘴皮子|下血本|一领|这一领|那领|噗哟|噫/);
  }
  for (const frame of frames) {
    for (const cue of frame.stage ?? []) {
      if (cue.aside) expect(cue.aside).not.toMatch(/[（）()]/);
    }
  }
});
it.each([
  ["unknown stage field", (s: any) => { s.nodes[0].frames[0].css = "position:fixed"; }, /unknown field/],
  ["broken durable cursor", (s: any) => { s.nodes[8].cursor = 9; }, /stable array index/],
  ["missing branch", (s: any) => { delete s.nodes[7].variants.C; }, /required/],
  ["future branch choice", (s: any) => { s.nodes[7].choiceId = "morning.choice.training"; }, /earlier choice/],
  ["unknown actor", (s: any) => { s.nodes[2].frames[0].actorId = "stranger"; }, /actorId/],
  ["LLM-style arbitrary emotion", (s: any) => { s.nodes[2].frames[0].emotion = "superhappy"; }, /emotion/],
  ["duplicate authored entrance", (s: any) => { s.nodes[67].frames[0].stage[0].motion = "slide"; }, /motion/],
  ["arbitrary item URL", (s: any) => { s.nodes[71].frames[0].itemId = "https://example.com/image.png"; }, /identifier/],
  ["page identity drift", (s: any) => { s.nodes[0].frames[0].id = "new-id"; }, /identity/],
  ["forbidden player line", (s: any) => { s.player.authoredSpeech = false; }, /player speech/],
] as const)("rejects %s before rendering", (_, mutate, error) => {
  const copy = structuredClone(source); mutate(copy); expect(() => parseAvgStory(copy)).toThrow(error);
});
