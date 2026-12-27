import { useRef } from "react";
import type { AnyGameRecord } from "../game-application";
import type { GameSession } from "../game-client/session";
import { journalActions, type JournalEntry } from "../game-client/JournalBrowser";
import { JOURNAL_STATUS } from "../game-client/journal-format";
import { gameHref, recordLocator } from "../game-client/navigation";
import { InlineFeedback } from "../shared/ui/patterns/SceneFeedback";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { sendHostedCommand, surface } from "./runtime";
import { useHostedActivity, useSurfaceView } from "./MansionPort";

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
  const inFlight = useRef(false);
  const mansion = view && "mansion" in view ? view.mansion : null;
  if (!mansion) return null;

  const plan = async () => {
    if (inFlight.current || activity.busy || !mansion.canPlanDay) return;
    inFlight.current = true;
    try {
      await sendHostedCommand("planDay", {}, "正在安排今日日程");
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <section className="hosted-day-schedule" aria-label="洋馆今日日程">
      {mansion.dayPlanned ? (
        <p role="status">第 {mansion.day} 日的洋馆日程已登记。按时段推进即可与在场伙伴相遇。</p>
      ) : (
        <>
          <p>根据当前日期、在场六人名单与未完事项，向 Koma Stage 导演请求今日洋馆日程。</p>
          <RpgHexButton size="sm" disabled={activity.busy || !mansion.canPlanDay} onClick={() => void plan()}>
            {activity.busy && activity.action === "planDay" ? "安排中…" : "安排今日日程"}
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

  const seen = new Set<string>();
  for (const commission of commissions) {
    seen.add(commission.id);
    const entrance = mansion.entrances.find(e => e.eventId === commission.id);
    const terminal = commission.state === "complete" || commission.state === "closed";
    entries.push({
      id: commission.id,
      title: commission.title,
      source: commission.giver,
      category: "commission",
      status: commission.status,
      group: terminal ? "archive" : "current",
      actionable: !!entrance?.canOpenOffer,
      ongoing: commission.active && commission.accepted,
      lead: commission.hint,
      facts: commission.accepted
        ? [
          ...(commission.goal ? [{ label: "目标", value: commission.goal }] : []),
          { label: "路线", value: commission.route },
          { label: "地点", value: commission.target },
        ]
        : undefined,
      actions: journalActions(
        commission.registered && { label: "前往出征整备", href: gameHref("map", recordLocator(record)) },
        entrance?.canOpenOffer && {
          label: entrance.hasSavedOffer ? "继续邀约" : "前往邀约",
          emphasis: "primary",
          disabled: busy,
          onClick: () => {
            close();
            if (entrance.hasSavedOffer) {
              void sendHostedCommand("readOffer", { type: "resume", eventId: entrance.eventId }, "继续邀约");
            } else {
              void sendHostedCommand("performOffer", { eventId: entrance.eventId, locationId: entrance.locationId }, "正在准备邀约演出");
            }
          },
        },
      ),
    });
  }

  for (const entrance of mansion.entrances) {
    if (seen.has(entrance.eventId)) continue;
    entries.push({
      id: entrance.eventId,
      title: entrance.title,
      source: actorNames[entrance.actorId] ?? "洋馆",
      category: "commission",
      status: JOURNAL_STATUS.available,
      group: "current",
      actionable: entrance.canOpenOffer,
      lead: "此刻可以在洋馆找到对方。",
      actions: journalActions(
        entrance.canOpenOffer && {
          label: entrance.hasSavedOffer ? "继续邀约" : "前往邀约",
          emphasis: "primary",
          disabled: busy,
          onClick: () => {
            close();
            if (entrance.hasSavedOffer) {
              void sendHostedCommand("readOffer", { type: "resume", eventId: entrance.eventId }, "继续邀约");
            } else {
              void sendHostedCommand("performOffer", { eventId: entrance.eventId, locationId: entrance.locationId }, "正在准备邀约演出");
            }
          },
        },
      ),
    });
  }

  return entries;
}
