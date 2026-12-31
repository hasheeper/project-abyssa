import { MoneyText } from "../shared/ui/primitives/Money";
import { useEffect, useMemo, useState } from "react";
import type { AnyGameRecord } from "../game-application";
import { navigateTo } from "../shared/routing/location";
import { JournalDisclosure } from "./JournalPrimitives";
import { JOURNAL_STATUS, manorPreparationHint } from "./journal-format";
import { CampaignJournal, JournalLink, type CampaignReportControls } from "./CampaignJournal";
import { CampaignReturnRecord, ReturnDepth, type JournalCredit } from "./CampaignReturnRecord";
import { DeparturePreparation } from "./DeparturePreparation";
import { useDepartureLoadout } from "./useDepartureLoadout";
import { activeRunId } from "./session";
import { growthJournalEntries } from "./GrowthEvents";
import { airpJournalEntries } from "./AirpJournalEntries";
import { directorJournalEntries } from "./airp-director/DirectorJournal";
import { AirpOnlineControls } from "./AirpOnlineControls";
import { JournalBrowser, journalActions, type JournalEntry } from "./JournalBrowser";
import "./airp.css";
import { useGameSession, useGameState } from "./react";
import { shopLootPresentation } from "../content/presentation/shop-loot";
import { appraisalHref } from "./shop-navigation";
import { gameHref, recordLocator } from "./navigation";
import { pendingAppraisalGroups } from "./journal-appraisal";

type ModernRecord = Exclude<AnyGameRecord, {schemaVersion: 1}>;
export function CampaignReport({record, view, journalEntryId, onViewChange, onPresentChange, returnFocusRefs, renderEntries, onReviewGrowth}: CampaignReportControls & {
  record: ModernRecord; onReviewGrowth?: (id: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hosted = import.meta.env.MODE === "koma";
  useEffect(() => {
    if (hosted && view !== "journal") setSelectedId(null);
  }, [view, hosted]);
  const session = useGameSession(), {status} = useGameState(), busy = status !== "ready";
  const campaign = record.snapshot.campaign, last = campaign.settlements.at(-1), locator = recordLocator(record);
  // A selected journal row or loadout checkbox is not a new campaign snapshot.
  const {journey, memory, growth, narrative, tutorial} = useMemo(() => ({
    journey: session.runtime.queries.journey(record),
    memory: record.contentRef.contentVersion < 30 ? session.runtime.queries.memory(record) : null,
    growth: session.runtime.queries.progression(record), narrative: session.runtime.queries.narrative(record),
    tutorial: session.runtime.queries.tutorial(record),
  }), [record, session]);
  const loadout = useDepartureLoadout(record, journey);
  const memoryTitle = record.contentRef.contentVersion >= 3 ? "停下来的钟声" : "王座前的提线魔女";
  const enterMemory = (command: Parameters<typeof session.dispatch>[0]) => void session.dispatch(command).then(batch => {
    if (batch) navigateTo(gameHref("battle", recordLocator(batch.after)));
  });
  const memoryActions = memory && journalActions(
    memory.canBegin && {label: memory.claim ? "重新挑战回忆" : "谈起旧日回廊", disabled: busy, onClick: () => enterMemory({type:"begin-memory",chapterId:memory.chapterId})},
    memory.memory?.node === "left" && memory.canRetry && {label: "重新进入回忆", disabled: busy,
      onClick: () => enterMemory({type:"retry-memory",runRef:{kind:"memory",id:memory.memory!.id,attempt:memory.memory!.attempt}})},
    memory.claim && memory.memory?.node === "completed" && {label: "回顾回忆与同行", href: gameHref("battle", {...locator,memory:{id:memory.memory.id,attempt:memory.memory.attempt}})},
    memory.runRef?.kind === "memory" && {label: "继续回忆", href: gameHref("battle", locator)},
  );
  const entries: JournalEntry[] = [];
  const chapter = growth?.chapter;
  const companions = growthJournalEntries(growth, session, busy,
    gameHref("character-status",locator,{characterId:"eustice",tab:"dice",from:"menu"}),
    onReviewGrowth ? id => {onViewChange(null); onReviewGrowth(id);} : undefined);
  const gift = hosted && chapter?.stage === "gift" ? companions.find(e => e.category === "gift") : undefined;
  if (chapter && chapter.stage !== "opening" && !(hosted && chapter.stage === "sofa")) {
    const complete = chapter.stage === "patrol";
    const returning = chapter.stage === "return" && journey?.takeover;
    const lead = complete ? "已完成授印，旧庄园巡守开放。"
      : returning ? "继续家宴落幕，完成返馆交谈。"
      : chapter.stage === "manor" ? "可前往旧庄园首次探索。"
      : manorPreparationHint(chapter);
    const route = hosted && chapter.goals.some(goal => goal.entry === "map");
    const actions = journalActions(
      returning && {label:"继续家宴落幕", href:gameHref("battle", {...locator, expeditionId:returning.runId})},
      route && {label:chapter.stage === "manor" ? "前往旧庄园" : "前往潮声溶洞", href:gameHref("map", locator)},
      ...(gift?.actions ?? []));
    entries.push({id:"chapter:manor", title:gift?.title ?? "旧庄园", source:hosted ? "第一章" : "小队", category:gift?.category ?? (hosted ? "mainline" : "milestone"),
      group:complete ? "archive" : hosted ? "mainline" : "current", status:gift?.status ?? (complete ? JOURNAL_STATUS.done : JOURNAL_STATUS.ongoing),
      ongoing:!complete, actionable:actions.some(a => !a.disabled), lead, actions});
  }
  const pendingLoot = hosted ? [] : pendingAppraisalGroups(record.schemaVersion === 4 ? record.snapshot.campaign.loot ?? [] : [], journey?.appraisalLoot);
  if (pendingLoot.length) entries.push({id: "shop:pending-appraisal", title: "待鉴定的收获", source: "缇比", place: "杂货铺",
    category: "appraisal", status: JOURNAL_STATUS.appraise, group: "current", actionable: true,
    lead: "请缇比看看，再决定出售或留下。",
    items: {label: "尚未鉴定", rows: pendingLoot.map(item => ({id: item.id, icon: item.icon, name: item.name, note: item.appearance, quantity: item.quantity}))},
    actions: [{label: "前往鉴定", emphasis: "primary", href: appraisalHref(locator)}]});
  const returns = hosted ? [...campaign.settlements].reverse() : campaign.settlements.slice(-1);
  for (const terminal of returns) {
    const route = journey?.destinations.find(d => d.routeId === terminal.routeId);
    const outcome = terminal.outcome === "wipe" ? "队伍力竭撤回" : terminal.outcome !== "cleared" ? "从撤离点返回"
      : terminal.routeId === "intro.tide-cave.first" ? "岩窟货物已追回" : terminal.routeId === "old-manor.first-clear" ? "家宴落幕，庄园已接管" : "远征顺利完成";
    const credits: JournalCredit[] = [];
    if (terminal.routeId === tutorial?.routeId && tutorial.progress.status === "completed")
      credits.push({id: "quest", label: "委托酬金", gold: tutorial.reward.gold});
    if (terminal.runId === journey?.takeover?.runId)
      credits.push({id: "takeover", label: "接管奖励", gold: journey.takeover.gold});
    entries.push({id: `return:${terminal.runId}`, title: outcome, source: hosted && route ? route.name : "小队",
      category: "return", status: JOURNAL_STATUS.settled, group: "archive",
      detail: <ReturnDepth layer={terminal.deepestLayer}/>,
      custom: <CampaignReturnRecord settlement={terminal} credits={credits}>
        {terminal.returnedLoot?.map(item => <p key={item.instanceId}>带回物品：{journey?.appraisalLoot[item.instanceId]?.unknownName ?? shopLootPresentation[item.definitionId].unknownName} × {shopLootPresentation[item.definitionId].quantity ?? 1} · 已领取</p>)}
        {terminal === last && journey?.returnFeedback.map((line, index) => <p key={index}>{line}</p>)}
        {!hosted && journey?.takeover && journey.takeover.runId !== terminal.runId && <p className="journal-record__note">首次接管奖励 <MoneyText value={journey.takeover.gold}/> 已入账。</p>}
      </CampaignReturnRecord>,
      actions: journalActions(!hosted && journey?.takeover && {label: journey.story?.status === "pending" ? "继续家宴落幕" : "回顾家宴落幕",
        href: gameHref("battle",{saveId:locator.saveId,epoch:locator.epoch,expeditionId:journey.takeover.runId})})});
  }
  entries.push(...companions.filter(e => !hosted || (e !== gift && e.group !== "locked")));
  if (import.meta.env.MODE !== "koma") {
    entries.push(...airpJournalEntries(narrative, session, busy));
  }
  if (!tutorial || !["pending", "active"].includes(tutorial.progress.status))
    entries.push(...directorJournalEntries(record, session, busy, () => onViewChange(null)));
  if (memory) entries.push({id: memory.chapterId, title: memoryTitle, source: "玛丽埃塔", category: "memory", place: "旧日回廊",
    status: !memory.available ? JOURNAL_STATUS.locked : memory.claim ? JOURNAL_STATUS.done : memory.runRef?.kind === "memory" ? JOURNAL_STATUS.resume : JOURNAL_STATUS.available,
    group: !memory.available ? "locked" : memory.claim ? "archive" : "current",
    actionable: !memory.claim && (memory.canBegin || memory.canRetry),
    ...memory.available ? {lead: memory.claim ? "玛丽埃塔已可加入亲征队伍。" : "从玛丽埃塔的记事进入回忆，完成当下对话后开放亲征。", actions: memoryActions || []}
      : {condition: "完成庄园首通及家宴落幕后开放。"}});
  const rank = {mainline: -1, current: 0, archive: 1, locked: 2};
  entries.sort((a,b) => rank[a.group] - rank[b.group] || Number(!!b.actionable) - Number(!!a.actionable));
  return <>
    {renderEntries?.(entries.filter(e => e.actionable || e.ongoing).length)}
    <CampaignJournal browser open={view === "journal"} onClose={() => onViewChange(null)} onPresentChange={present => onPresentChange?.("journal", present)} title="日志" returnFocusRef={returnFocusRefs?.journal}>
      <JournalBrowser entries={entries} selectedId={selectedId ?? journalEntryId ?? null} onSelect={setSelectedId}
        empty={<section className="campaign-journal__empty"><h3>旅途尚未留下足迹</h3><p>完成远征后，带回的收获与归来记录会留在这里。</p><JournalLink href={gameHref("map",locator)} label="前往出征编队"/></section>}
        tools={narrative?.version === 2 && <>
          {!!narrative.memories.length && <JournalDisclosure label="共同记忆">{narrative.memories.map(m => <p key={m.id}>{m.summary}</p>)}</JournalDisclosure>}
          {import.meta.env.MODE !== "koma" && narrative.online && <JournalDisclosure label="叙事连接"><AirpOnlineControls allowConnect/></JournalDisclosure>}
          {narrative.capacityStopped && <p role="status">叙事档案容量已满，暂停补充新事件。已有记录仍会保留。</p>}
        </>}/>
    </CampaignJournal>
    <CampaignJournal open={view === "preparation"} onClose={() => onViewChange(null)} onPresentChange={present => onPresentChange?.("preparation", present)} title="整备" returnFocusRef={returnFocusRefs?.preparation}>
    <DeparturePreparation items={journey?.items ?? []} quantities={loadout.quantities} onQuantity={journey?.facilities ? loadout.setQuantity : undefined} selectedIds={loadout.ids} onChange={loadout.setIds} itemLimit={loadout.itemLimit}
      lockedReason={busy ? "正在保存或恢复进度" : activeRunId(record) ? "远征期间不能调整行囊" : undefined}
      storageUnavailable={loadout.storageUnavailable} funds={campaign.funds} mapHref={gameHref("map",locator)}
      equipmentHref={gameHref("character-status",locator,{characterId:"eustice",tab:"dice",from:"menu"})} shopHref={gameHref("shop",locator)}/>
    </CampaignJournal>
  </>;
}
