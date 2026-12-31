import { sharedBy } from "@koma/protocol";
import type { D5GameRecord } from "../game-application";
import { chapterProgress } from "../game-core/session";
import { chapterStances } from "../content/presentation/chapter-one";
import { catalog } from "./catalog";
import { terminalParty } from "./reef-return";
import { reefWitnesses } from "../game-application/airp-director/reef-witnesses";

const boundaries = {
  eustice: ["尤斯缇丝拿规矩挑刺，抢着替人兜底。", "尤斯缇丝仍骄傲，已敢撇开战术借口讨一段私人的红茶时间。"],
  elora: ["艾洛拉管药囊也管账，总想先省掉自己的那一份。", "艾洛拉照样精打细算，也能理直气壮替自己留一份甜浆果。"],
  kororo: ["柯萝萝嘴上嫌麻烦，抱枕挡住心思。", "柯萝萝照样贪睡，先替队长省力，再理直气壮要毯子。"],
  marietta: ["玛丽埃塔恪守古典礼法，按规矩照料人。", "玛丽埃塔开始为活人的习惯破例，照旧端庄，平静直言。"],
};

/** An empty audience gets public results only. Recompute on every turn, including Lite. */
export function storyHorizon(record: D5GameRecord, audience: readonly string[] = []) {
  const campaign = record.snapshot.campaign;
  const chapter = chapterProgress(catalog.data, campaign);
  const facts: string[] = [];
  if (chapter?.reefClears) facts.push(`潮声溶洞已通关${chapter.reefClears}次。`);
  if (chapter?.giftClaimed) facts.push("整备赠礼已领取。");
  if (chapter?.sealLevel) facts.push("旧庄园已接管，玛丽埃塔已归队。");
  else if (chapter?.stage === "return") facts.push("旧庄园首战已胜。");
  if (campaign.bondVersion && audience.includes("norma")) {
    facts.push(campaign.progress.appliedGrowthIds.includes("growth.norma.lv2")
      ? "诺玛已把洋馆当作长住的家。嘴上照旧向 BOSS 要报销，大小姐和小神官搞不定的麻烦，她也当成自己地盘上的事。"
      : "诺玛跟 BOSS 早能互托性命，私下仍把照应藏在雇佣和报销里。兜帽压紧，旧事不谈。");
  }
  const story = campaign.chapterStory;
  if (story) {
    for (const [id, lines] of Object.entries(boundaries)) {
      if (audience.includes(id)) facts.push(lines[Number(campaign.progress.appliedGrowthIds.includes("growth." + id + ".lv2"))]);
    }
    if (audience.length === 1 && audience[0] === "abyssa") {
      const memories = record.airpDirector?.imprints ?? [];
      facts.push(memories.length < 2 ? "艾比希斯仍用感官和省力与否理解人。" : "艾比希斯开始把学过的规矩试用在新鲜小事上。");
      for (const m of memories) facts.push("第" + m.day + "日独处谈到「" + m.title + "」，玩家原话" + JSON.stringify(m.answer) + "。");
    }
    for (const beat of story.readings) {
      if (beat.skipped) continue;
      if (beat.beat === "rescue" && audience.length) {
        const {knownBy} = reefWitnesses(terminalParty(record, beat.terminalId));
        if (sharedBy([...knownBy, "eustice"], audience))
          facts.push("栈道已救下采潮者。磨印军弩、第三哨所放行戳和灰袍人问路的口供，指向挂满白布的庄园。");
      }
      if (beat.beat === "briefing" && sharedBy(["kael", "abyssa", "marietta"], audience))
        facts.push("玛丽埃塔切断了外围杀阵，提醒顺着宴席总簿找空主位和蛛网遗物，三层可撤离。");
      if (beat.stance && sharedBy(["kael", "marietta", "abyssa", "norma", "eustice"], audience))
        facts.push("碎铁已封存。玩家在返馆时表态「" + chapterStances[beat.stance] + "」");
      if (beat.beat === "epilogue" && sharedBy(["kael", "abyssa"], audience)) facts.push("蕾诺尔已到幽蓝藏书室，铁楔牵出封卷区残文。");
    }
  }
  const proof = record.airpDirector?.reefReading;
  if (chapter && proof?.readCount && sharedBy(proof.knownBy, audience)) {
    facts.push(proof.onSite ? "诺玛在栈道查看了铜丝。" : "队伍回馆后，诺玛看了铜丝结样图。");
    if (proof.readCount >= 2) facts.push("她认出这是叫自己人绕道的暗记。");
    if (proof.readCount >= 5) facts.push("有人把采潮者往海里掀。");
    if (!proof.skipped) facts.push("诺玛提议下趟赶在采潮的人前头。");
  }
  return facts.join("");
}
