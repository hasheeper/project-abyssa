import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { DepartureProps, ExpeditionSelection } from "../game-client/airp-game/expedition-port";
import { AirpReading } from "../game-client/airp-generation/AirpReading";
import { airpExpeditionBackground } from "../content/presentation/airp-expedition";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { useHostedActivity, useSurfaceView } from "./MansionPort";
import { optionIds, toAuthoredLines } from "./MansionOfferOverlay";
import { sendHostedCommand } from "./runtime";
import "./expedition.css";

export function requestExpedition(selection: ExpeditionSelection) {
  return sendHostedCommand("planExpedition", selection, "正在安排本趟远征…");
}

function ExpeditionDialog({title, children}: {title: string; children: ReactNode}) {
  const activity = useHostedActivity();
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="expedition-dialog" aria-label={title} onCancel={event => event.preventDefault()}>
    <h2>{title}</h2>
    {children}
    {activity.busy && <p role="status">{activity.label}</p>}
    {activity.error && <p role="alert">{activity.error}</p>}
  </dialog>;
}

export function DepartureConfirmation({names, onDepart}: DepartureProps) {
  const view = useSurfaceView();
  const {busy} = useHostedActivity();
  if (!view?.record || !view.departure) return null;
  const {planId, routeId, partyIds, supplies, objectives} = view.departure;
  const destination = names[routeId] ?? routeId;
  const depart = async () => {
    const result = await sendHostedCommand("departExpedition", {planId}, "正在出发…");
    if (result.ok) onDepart(destination);
  };
  return <ExpeditionDialog title={destination}>
    <dl>
      <dt>队伍</dt><dd>{partyIds.map(id => names[id] ?? id).join("、")}</dd>
      <dt>行囊</dt><dd>{Object.entries(supplies).map(([id, quantity]) => (names[id] ?? id) + " × " + quantity).join("、") || "空"}</dd>
      {objectives.length > 0 && <><dt>委托</dt><dd>{objectives.join("、")}</dd></>}
    </dl>
    <footer>
      <RpgHexButton disabled={busy} onClick={() => void sendHostedCommand("cancelExpedition", {planId}, "正在返回整备…")}>返回整备</RpgHexButton>
      <RpgHexButton disabled={busy} onClick={depart}>确认出发</RpgHexButton>
    </footer>
  </ExpeditionDialog>;
}

export function BattleEncounter() {
  const view = useSurfaceView();
  const {busy, error} = useHostedActivity();
  if (!view?.record || !view.encounter) return null;
  const {id, title, entered, routeId, readCount, text} = view.encounter;
  if (!text) {
    const open = async (skip: boolean) => {
      if (!entered && !(await sendHostedCommand("enterEncounter", {id}, "正在进入场景…")).ok) return;
      if (skip) await sendHostedCommand("skipEncounter", {id}, "正在继续探索…");
      else await sendHostedCommand("performEncounter", {id}, "正在准备同行者的对白…");
    };
    return <ExpeditionDialog title={title + " · 同行见闻"}>
      <footer>
        <RpgHexButton disabled={busy} onClick={() => void open(true)}>跳过见闻</RpgHexButton>
        <RpgHexButton disabled={busy} onClick={() => void open(false)}>{entered ? "继续见闻" : "查看见闻"}</RpgHexButton>
      </footer>
    </ExpeditionDialog>;
  }
  const finished = readCount === text.lines.length;
  const next = async () => {
    if (!finished && !busy) await sendHostedCommand("readEncounter", {id, cursor: readCount}, "阅读对白");
  };
  return <div className="expedition-reader" data-hosted-encounter={id}>
    <AirpReading key={id} embedded sceneId={id} wide title={title} location="EXPEDITION" background={airpExpeditionBackground(routeId)}
      lines={toAuthoredLines(id, text.lines)} cursor={Math.min(readCount, text.lines.length - 1)} busy={busy}
      error={error || undefined} onNext={next} onAdvance={next} finalLabel={finished ? "请选择回应" : "确认本段已读"}
      choice={finished ? {id: id + ":response", prompt: "你的回应", options: text.choices.map((label, i) => ({id: optionIds[i], label}))} : null}
      onChoose={async picked => {
        if (!busy && finished) await sendHostedCommand("chooseEncounter", {id, index: optionIds.indexOf(picked)}, "记录回应");
      }}/>
  </div>;
}
