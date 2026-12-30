import { useContext } from "react";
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

  for (const task of mansion.tasks) {
    const { eventId, meeting } = task;
    const commission = commissions.find(c => c.id === eventId);
    const entrance = mansion.entrances.find(e => e.eventId === eventId);
    const terminal = task.status === "resolved" || task.status === "closed";
    const canPrepare = commission?.registered && !view.scene && !view.pendingSettlement;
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
    const label = task.role === "offer"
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
      lead: entrance?.canDeliver ? commission?.hint : meeting?.hint ?? commission?.hint,
      facts: commission?.accepted ? [
        ...(commission.goal ? [{ label: "目标", value: commission.goal }] : []),
        { label: "路线", value: commission.route },
        { label: "地点", value: commission.target },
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
