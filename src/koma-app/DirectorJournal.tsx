import { useContext, useEffect, useState } from "react";
import type { MemoryEntry } from "../game-runtime/memory-journal-types";
import { host } from "../shared/host";
import { RetryDayPlan } from "./DailyArrival";
import type { AnyGameRecord } from "../game-application";
import type { GameSession } from "../game-client/session";
import { journalActions, type JournalEntry } from "../game-client/JournalBrowser";
import { JOURNAL_STATUS } from "../game-client/journal-format";
import { gameHref, recordLocator } from "../game-client/navigation";
import { InlineFeedback } from "../shared/ui/patterns/SceneFeedback";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { sendHostedCommand, surface } from "./runtime";
import { navigateTo } from "../shared/routing/location";
import { openHostedScene, useHostedActivity, useSurfaceView } from "./MansionPort";

const actorNames: Record<string, string> = {
  marietta: "玛丽埃塔",
  abyssa: "艾比希斯",
  elora: "艾洛拉",
  eustice: "尤斯缇丝",
  kororo: "柯萝萝",
  norma: "诺玛",
};

function ChapterTranscript({id}: {id: string}) {
  const [entry, setEntry] = useState<MemoryEntry | null>();
  useEffect(() => {
    let active = true;
    void host.readReplay(id).then(value => {
      const replay = value as MemoryEntry;
      if (active) setEntry(replay?.id === id ? replay : null);
    }).catch(() => { if (active) setEntry(null); });
    return () => { active = false; };
  }, [id]);
  if (!entry) return <p role="status">{entry === null ? "未能读取本次手记" : "正在翻阅手记…"}</p>;
  return <>{entry.blocks.map((block, index) =>
    <p key={index}>{block.speaker && <strong>{block.speaker}　</strong>}{block.text}</p>)}</>;
}

function HostedDayScheduleControl() {
  const view = useSurfaceView();
  const activity = useHostedActivity();
  const plan = useContext(RetryDayPlan);
  const mansion = view && "mansion" in view ? view.mansion : null;
  if (!mansion) return null;

  return (
    <section className="hosted-day-schedule" aria-label="洋馆今日日程">
      {mansion.dayPlanned ? (
        <p role="status">第 {mansion.day} 日的洋馆日程已登记。{mansion.morningNote}</p>
      ) : (
        <>
          <p>今日按平常作息，可补排剩余时段。</p>
          <RpgHexButton size="sm" disabled={activity.busy || !mansion.canPlanDay} onClick={plan}>
            补排今日日程
          </RpgHexButton>
        </>
      )}
      {activity.error && <InlineFeedback message={activity.error} tone="warning" />}
    </section>
  );
}

export function directorJournalEntries(
  record: AnyGameRecord,
  _session: GameSession,
  busy: boolean,
  close: () => void,
): JournalEntry[] {
  const view = surface?.view;
  if (!view || !view.record || !("mansion" in view) || !view.mansion?.eligible) return [];
  const mansion = view.mansion;
  const commissions = ("commissions" in view && view.commissions) ? view.commissions : [];
  const entries: JournalEntry[] = [
    {
      id: "director-today",
      title: "今日安排",
      source: `第 ${mansion.day} 日`,
      category: "schedule",
      place: "洋馆",
      status: mansion.dayPlanned ? JOURNAL_STATUS.scheduled : JOURNAL_STATUS.schedule,
      group: "current",
      actionable: mansion.canPlanDay,
      embeddedActions: true,
      custom: <HostedDayScheduleControl />,
    },
  ];

  function openFromJournal(eventId: string) {
    if (!openHostedScene(eventId)) return;
    close();
    navigateTo(gameHref("mansion", recordLocator(record)));
  }

  for (const entry of mansion.chapterArchive) {
    entries.push({id: entry.id, title: entry.title, source: "第一章", place: entry.location,
      group: "archive", category: "memory", status: "已读", custom: <ChapterTranscript key={entry.id} id={entry.id}/>});
  }

  for (const scene of mansion.sofa) {
    entries.push({id: scene.eventId, title: scene.title, source: scene.required ? "第一章" : "艾比希斯",
      place: "客厅沙发", category: scene.required ? "mainline" : "companion", group: scene.required ? "mainline" : "current",
      status: JOURNAL_STATUS.available, actionable: scene.canOpenOffer, ongoing: scene.required,
      lead: scene.required ? "已完成授印。回到沙发，听听艾比希斯想问什么。" : "黑泥带回来一件让她想不明白的小事。",
      actions: journalActions({label: scene.hasSavedOffer ? "继续独处" : "去沙发独处", disabled: busy || !scene.canOpenOffer,
        onClick: () => openFromJournal(scene.eventId)})});
  }
  for (const mark of mansion.imprints) {
    entries.push({id: mark.eventId, title: mark.title, source: "艾比希斯", place: "客厅沙发",
      group: "archive", category: "memory", status: "认知印记", lead: mark.question,
      facts: [{label: "你的回答 · 第 " + mark.day + " 日", value: mark.answer},
        ...(mark.insight !== mark.answer ? [{label: "她记住的事", value: mark.insight}] : [])]});
  }
  for (const task of mansion.tasks) {
    const { eventId, meeting } = task;
    const commission = commissions.find(c => c.id === eventId);
    const entrance = mansion.entrances.find(e => e.eventId === eventId);
    const terminal = task.status === "resolved" || task.status === "closed";
    const canPrepare = !terminal && commission?.registered && !view.scene && !view.pendingSettlement;
    const status = {
      offered: JOURNAL_STATUS.available,
      accepted: JOURNAL_STATUS.ongoing,
      "waiting-action": JOURNAL_STATUS.waiting,
      feedback: JOURNAL_STATUS.feedback,
      ready: JOURNAL_STATUS.wrapUp,
      resolved: JOURNAL_STATUS.done,
      closed: task.closeReason === "declined" ? "已婉拒" : "已过期",
      planned: JOURNAL_STATUS.scheduled,
      reserve: JOURNAL_STATUS.waiting,
      cancelled: JOURNAL_STATUS.closed,
    }[task.status];
    const label = task.form === "bond" ? (entrance?.hasSavedOffer ? "继续突破" : "前往突破") : task.role === "offer"
      ? (entrance?.hasSavedOffer ? "继续邀约" : "前往邀约")
      : (entrance?.hasSavedOffer ? "继续交谈" : "前往交谈");
    const waiting = meeting?.deferred ? "已暂缓" : meeting?.waiting ? "等待约定时段" : undefined;
    entries.push({
      id: eventId,
      title: task.title,
      source: actorNames[meeting?.actorId ?? task.giverId] ?? "洋馆",
      category: commission ? "commission" : "companion",
      place: meeting?.place,
      status: waiting ?? commission?.status ?? status,
      group: terminal ? "archive" : "current",
      actionable: !!entrance?.canDeliver || !!entrance?.canOpenOffer || !!canPrepare,
      ongoing: !terminal && task.status !== "offered",
      lead: task.form === "bond" && task.status === "resolved" ? "羁绊 Lv.2 · 新骰面从下次出征起生效。" :
        entrance?.canDeliver ? commission?.hint : meeting?.hint ?? commission?.hint,
      facts: commission?.accepted || task.reward ? [
        ...(task.reward ? [{label: terminal && task.status === "resolved" ? "已领取" : "结案回报", value: task.reward + " G"}] : []),
        ...(commission ? [
        ...(commission.goal ? [{ label: "目标", value: commission.goal }] : []),
        { label: "路线", value: commission.route },
        { label: "地点", value: commission.target },
        ] : []),
      ] : undefined,
      actions: journalActions(
        canPrepare && { label: "前往出征整备", href: gameHref("map", recordLocator(record)) },
        entrance?.canDeliver && {
          label: "确认交付", emphasis: "primary", disabled: busy,
          onClick: async () => {
            const response = await sendHostedCommand("deliverCommission", {eventId}, "交付委托");
            if (response.ok) openFromJournal(eventId);
          },
        },
        entrance?.canDeliver && {label: "稍后交付", onClick: close},
        entrance?.canOpenOffer && {
          label,
          emphasis: "primary",
          disabled: busy,
          onClick: () => openFromJournal(eventId),
        },
      ),
    });
  }

  return entries;
}
