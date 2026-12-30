import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { host } from "../shared/host";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { useHostedActivity, useSurfaceView } from "./MansionPort";
import { surface } from "./runtime";
import "./expedition.css";

export const RetryDayPlan = createContext<() => void>(() => {});

type Attempt = {day: number; epoch: number; controller: AbortController; id?: string};

export function DailyArrival({children}: {children: ReactNode}) {
  const view = useSurfaceView();
  const {busy} = useHostedActivity();
  const [title, setTitle] = useState(true);
  const [notice, setNotice] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<Attempt | null>(null);
  const started = useRef<number | null>(null);
  const mansion = view?.record ? view.mansion : null;

  useLayoutEffect(() => {
    host.title = visible => {
      surface.setTitleVisible(visible);
      setTitle(visible);
    };
    return () => {
      current.current?.controller.abort();
      host.title = surface.setTitleVisible;
    };
  }, []);
  useLayoutEffect(() => {
    const element = dialog.current!;
    if (waiting) element.showModal();
    return () => element.close();
  }, [waiting]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const plan = useCallback(async () => {
    const view = surface.view;
    if (!view.record || !view.mansion.canPlanDay || current.current || busy || title) return;
    const {day, autoPlanDay} = view.mansion;
    const attempt: Attempt = {day, epoch: surface.sessionEpoch, controller: new AbortController()};
    current.current = attempt;
    started.current = day;
    setWaiting(true);
    setNotice("");
    const {signal} = attempt.controller;
    try {
      const begin = await surface.command("beginDayPlan", {day, retry: !autoPlanDay}, signal);
      if (signal.aborted || surface.sessionEpoch !== attempt.epoch) return;
      const id = (begin.result as {attemptId?: string}).attemptId;
      if (!id) throw Error("未能登记今日编排");
      attempt.id = id;
      setCanSkip(true);
      const receipt = await surface.command("planDay", {attemptId:id}, signal);
      if (!(receipt.result as {ok: boolean}).ok) throw Error("今日编排未完成");
    } catch {
      if (!signal.aborted && surface.sessionEpoch === attempt.epoch && surface.view.record && !surface.view.mansion.dayPlanned) {
        setNotice("今日先按平常作息，可在日志补排剩余时段。");
      }
    } finally {
      if (current.current === attempt && surface.sessionEpoch === attempt.epoch) {
        current.current = null;
        setWaiting(false);
        setCanSkip(false);
      }
    }
  }, [busy, title]);

  useEffect(() => {
    if (mansion?.autoPlanDay && started.current !== mansion.day) void plan();
  }, [mansion, plan]);

  async function skip() {
    const attempt = current.current;
    if (!attempt?.id || surface.sessionEpoch !== attempt.epoch) return;
    setCanSkip(false);
    try {
      // Move the host checkpoint first. Cancelling only the local wait would
      // still let the GM publish a late plan over the player's next action.
      const receipt = await surface.command("skipDayPlan", {attemptId: attempt.id});
      if (current.current !== attempt || surface.sessionEpoch !== attempt.epoch) return;
      if (!(receipt.result as {ok:boolean}).ok) throw Error("未能跳过编排");
      setNotice("已跳过编排，可在日志补排剩余时段。");
      attempt.controller.abort();
    } catch {
      if (current.current === attempt && surface.sessionEpoch === attempt.epoch) setCanSkip(true);
    }
  }

  return <RetryDayPlan.Provider value={plan}>
    {children}
    <dialog ref={dialog} className="day-plan-dialog" aria-label="今日编排" onCancel={e => e.preventDefault()}>
      <h2>第 {current.current?.day} 日</h2>
      <p role="status">正在安排洋馆日程…</p>
      <footer><RpgHexButton size="sm" disabled={!canSkip} onClick={skip}>跳过编排</RpgHexButton></footer>
    </dialog>
    {notice && <p className="day-plan-notice" role="status">{notice}</p>}
  </RetryDayPlan.Provider>;
}
