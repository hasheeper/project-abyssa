import { expect, it } from "vitest";
import { TIDE_CHAPTER_ONE_STORY, tideStory, tideStoryEdition } from "./tide-cave";
import { EMOTION_LABELS } from "../../shared/domain/presentation/emotion";

const story=TIDE_CHAPTER_ONE_STORY;
const beats=story.nodes.filter(node=>node.kind==="beat");
const frames=beats.flatMap(node=>node.kind==="beat" ? node.frames : []);

it("publishes clean Chinese prose with valid emotions, aligned pronouns and zero stray brackets", () => {
  expect(frames).toHaveLength(78);
  expect(story.locale).toBe("zh-CN");
  expect(JSON.stringify(story)).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
  for (const frame of frames) {
    if ("text" in frame) {
      expect(frame.text).not.toMatch(/[（）()]/);
      expect(frame.text).not.toMatch(/……[。]|玛丽埃塔小姐|\{\{user\}\}大人|余裕|毫无征兆|分毫不差|贪睡神|噗哟|擦脚布|破抹布|来喽|真迹/);
    }
    if (frame.kind==="dialogue") {
      expect(Object.hasOwn(EMOTION_LABELS,frame.emotion!)).toBe(true);
      if (frame.actorId==="elora") expect(frame.text).not.toContain("队长");
      for (const cue of frame.stage ?? []) expect(cue.actorId).toBe(frame.actorId);
    }
  }
});

it("moves leaked action brackets to narration and keeps Abyssa onomatopoeia in stage asides", () => {
  const frame = (id: string) => frames.find(item=>item.id===id);
  expect(frame("S3-1.screen.1.page.1")).toMatchObject({kind:"dialogue",actorId:"norma",text:"拖痕里的水还没退。……刚钻进去没多久，BOSS。慌得很。"});
  expect(frame("S3-1.screen.1.page.2")).toMatchObject({kind:"narration",text:"看来他们跑得很仓促，追上不难。"});
  expect(frame("S3-2.screen.3.page.1")).toMatchObject({kind:"narration",text:"{{user}}朝前打了个推进手势，剑刃出鞘半寸。"});
  expect(frame("S3-3.screen.1.page.4")).toMatchObject({kind:"dialogue",actorId:"kororo",text:"……没有啦。就只是想坐着而已。"});
  expect(frame("S3-5.screen.2.page.2")).toMatchObject({kind:"dialogue",actorId:"elora",text:"啊……这份是艾洛拉的。{{user}}拿毛毯那边就好。"});
  expect(frame("S4-1.screen.3.page.4")).toMatchObject({kind:"narration",text:"她耸了耸鼻尖，轻轻嗅了两下。",stage:[{actorId:"abyssa",emotion:"neutral",aside:"轻嗅"}]});
  expect(frame("S4-1.screen.3.page.9")).toMatchObject({kind:"narration",text:"她在颈侧慢吞吞地蹭了两下。",stage:[{actorId:"abyssa",emotion:"closed",motion:"nod",aside:"蹭蹭"}]});
});

it("keeps six scenes of three screens, the three cargo choices and S4-1 as the real ending", () => {
  expect(story.sections.map(section=>section.id)).toEqual(["S3-1","S3-2","S3-3","S3-4","S3-5","S4-1"]);
  for (const section of story.sections) {
    const screens=beats.filter(node=>node.sectionId===section.id);
    expect(screens.map(node=>node.id)).toEqual([1,2,3].map(screen=>`${section.id}.screen.${screen}`));
    expect(tideStory(section.id,"final").lines.map(line=>line.id)).toEqual(screens.flatMap(node=>node.kind==="beat" ? node.frames.map(f=>f.id) : []));
  }
  expect(tideStory("S3-4","final").choice?.options).toEqual([
    {id:"A",label:"守住出口"},{id:"B",label:"堵住退路"},{id:"C",label:"先检查货物"}
  ]);
  expect(tideStory("S4-1","final").isFinal).toBe(true);
  expect(()=>tideStory("S4-2","final")).toThrow();
  expect(tideStory("S4-1","final").lines.at(-1)?.text).toBe("黑泥缓缓收回阴影，只留下一层沉甸甸的暖意与重量。壁炉的火光跳跃着，门内彻底安静了下来。");
});

it("keeps published reading editions separate and stages only the authored performance cues", () => {
  expect([7,9,10,11,12].map(tideStoryEdition)).toEqual(["legacy","legacy","legacy","guided","final"]);
  expect(tideStory("S4-2","guided").isFinal).toBe(true);
  expect(tideStory("S3-1","guided").revision).toBe("g4-1");
  expect(tideStory("S3-1","final").revision).toBe("chapter-one-1");
  const norma=tideStory("S3-3","final").lines.find(line=>line.characterId==="norma")!;
  expect(norma.actors).toMatchObject([{characterId:"norma",emotion:"wry"}]);
  expect(norma.actors?.[0].direction).toContain("撬针");
  expect(norma.actors?.[0].aside).toBeUndefined();
});
