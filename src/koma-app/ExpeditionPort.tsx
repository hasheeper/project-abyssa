import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { DepartureProps, ExpeditionSelection } from "../game-client/airp-game/expedition-port";
import { AirpReading } from "../game-client/airp-generation/AirpReading";
import { airpExpeditionBackground } from "../content/presentation/airp-expedition";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { useHostedActivity, useSurfaceView } from "./MansionPort";
import { ReadingTool } from "../shared/presentation/adv/ReadingTool";
import forwardIcon from "../assets/icons/fast-forward-button.svg";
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
  const {id, title, entered, routeId, readCount, text, response} = view.encounter;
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
  const respond = () => sendHostedCommand("respondEncounter", {id}, "正在听同行者回应…");
  const finish = () => sendHostedCommand("finishEncounter", {id}, "正在继续探索…");
  if (response) {
    const {lines, offset, waiting} = response;
    if (!lines) return <ExpeditionDialog title={title + " · 同行见闻"}>
      <p>{response.text}</p>
      <footer>
        <RpgHexButton disabled={busy} onClick={finish}>结束见闻</RpgHexButton>
        {waiting && <RpgHexButton disabled={busy} onClick={respond}>重试回应</RpgHexButton>}
      </footer>
    </ExpeditionDialog>;
    const cursor = readCount - offset;
    const advance = async () => {
      if (busy) return;
      if (cursor < lines.length && !(await sendHostedCommand("readEncounter", {id, cursor: readCount}, "阅读回应")).ok) return;
      if (cursor + 1 >= lines.length) await finish();
    };
    return <div className="expedition-reader" data-hosted-encounter={id}>
      <AirpReading key={id + ":reply"} embedded sceneId={id + ":reply"} wide title={title} location="EXPEDITION"
        background={airpExpeditionBackground(routeId)} lines={toAuthoredLines(id + ":reply", lines)}
        previousScenes={[{id, title, lines: toAuthoredLines(id, text.lines.slice(0, offset)), readCount: offset, response: response.text}]}
        cursor={Math.min(cursor, lines.length - 1)} busy={busy} error={error || undefined}
        onNext={advance} onAdvance={advance} finalLabel="继续探索"
        controls={<ReadingTool label="结束见闻" caption="END" icon={forwardIcon} disabled={busy} onClick={() => void finish()} />}/>
    </div>;
  }
  const finished = readCount === text.lines.length;
  const next = async () => {
    if (!finished && !busy) await sendHostedCommand("readEncounter", {id, cursor: readCount}, "阅读对白");
  };
  return <div className="expedition-reader" data-hosted-encounter={id}>
    <AirpReading key={id} embedded sceneId={id} wide title={title} location="EXPEDITION" background={airpExpeditionBackground(routeId)}
      lines={toAuthoredLines(id, text.lines)} cursor={Math.min(readCount, text.lines.length - 1)} busy={busy}
      error={error || undefined} onNext={next} onAdvance={next} finalLabel={finished ? "请选择回应" : "确认本段已读"}
      feedback={finished && <form className="encounter-input" onSubmit={async event => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get("response") ?? "").trim();
        if (!busy && text && (await sendHostedCommand("chooseEncounter", {id, text}, "记录回应")).ok) await respond();
      }}>
        <input name="response" required maxLength={300} aria-label="自由回应" placeholder="或写下你想说的话、想做的事…" disabled={busy}/>
        <button disabled={busy}>回应</button>
      </form>}
      choice={finished ? {id: id + ":response", prompt: "你的回应", options: text.choices.map((label, i) => ({id: optionIds[i], label}))} : null}
      onChoose={async picked => {
        if (!busy && finished) await sendHostedCommand("chooseEncounter", {id, index: optionIds.indexOf(picked)}, "记录回应");
      }}/>
  </div>;
}
