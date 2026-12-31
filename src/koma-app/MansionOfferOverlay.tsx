import { AbyssaLive } from "./AbyssaLive";
import { chapterStances } from "../content/presentation/chapter-one";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AuthoredLine } from "../content/presentation/authored-story";
import { AirpReading, type AirpPastScene } from "../game-client/airp-generation/AirpReading";
import { storyActors } from "../game-client/story-actors";
import { mansionSceneBackground } from "../game-client/mansion-backgrounds";
import { InlineFeedback } from "../shared/ui/patterns/SceneFeedback";
import { ReadingTool } from "../shared/presentation/adv/ReadingTool";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import boardwalk from "../assets/backgrounds/tide-reef/bg.tide-reef.boardwalk.jpg";
import forwardIcon from "../assets/icons/fast-forward-button.svg";
import { clearHostedActivityError, sendHostedCommand } from "./runtime";
import { useHostedActivity, useSurfaceView } from "./MansionPort";

export const optionIds = ["A", "B", "C"] as const;

export function toAuthoredLines(prefix: string, lines: readonly { speaker: string; emotion: string; text: string }[]): AuthoredLine[] {
  return lines.map((line, i) =>
    line.speaker === "narrator"
      ? { id: `${prefix}:${i}`, kind: "action", text: line.text }
      : line.speaker === "kael"
        ? { id: `${prefix}:${i}`, characterId: "kael", text: line.text }
        : { id: `${prefix}:${i}`, characterId: line.speaker, emotion: line.emotion, text: line.text },
  );
}

export function DirectorScene() {
  const view = useSurfaceView();
  const activity = useHostedActivity();
  const [freeText, setFreeText] = useState("");
  const decisions = useRef<HTMLDialogElement>(null);
  const autoConfirmRef = useRef<string | null>(null);
  const scene = view && "scene" in view ? view.scene : undefined;
  const pendingSettlement = view && "pendingSettlement" in view ? view.pendingSettlement : undefined;

  // Auto-confirm any unconfirmed pending settlement (e.g. restored legacy save) without popping an approval modal.
  useEffect(() => {
    if (
      pendingSettlement
      && !pendingSettlement.playerConfirmed
      && !activity.busy
      && !activity.error
      && !activity.backgroundError
      && autoConfirmRef.current !== pendingSettlement.decisionId
    ) {
      autoConfirmRef.current = pendingSettlement.decisionId;
      void sendHostedCommand("confirmSceneSettlement", { decisionId: pendingSettlement.decisionId }, "");
    }
  }, [pendingSettlement, activity.busy, activity.error, activity.backgroundError]);

  if (view?.record && view.chapter) {
    const {terminalId, beat, cursor, title, lines} = view.chapter;
    const advance = async (skip = false, stance?: keyof typeof chapterStances) => {
      await sendHostedCommand("readChapter", {terminalId, beat, cursor, skip, ...(stance && {stance})}, title);
    };
    const choices = Object.keys(chapterStances) as (keyof typeof chapterStances)[];
    const vote = beat === "council" && cursor === lines.length - 1;
    const {onSite} = view.chapter;
    const authored = toAuthoredLines(beat, lines.map(line => ({...line, emotion: "neutral"})));
    const actors = beat === "epilogue"
      ? storyActors(authored).map(a => a.id === "lenore"
        ? {...a, name: "？？？", fullName: "？？？", secondaryName: undefined, silhouette: true}
        : a)
      : undefined;
    return <div style={{position:"fixed", inset:0, zIndex:700}} data-chapter-beat={beat}>
      <AirpReading key={beat} sceneId={"chapter1:" + beat} title={title} wide location={onSite ? "潮声溶洞" : "洋馆"}
        background={onSite ? boardwalk : mansionSceneBackground(beat === "epilogue" ? "library" : "dining", view.mansion.phaseIndex)}
        lines={authored} actors={actors} cursor={cursor}
        busy={activity.busy} error={activity.error || undefined} onNext={() => advance()} onAdvance={() => advance()}
        renderEffect={beat === "seal" ? () => <AbyssaLive seal/> : undefined}
        choice={vote ? {id: beat, prompt: "关于哨所", options: choices.map((key, i) => ({id: optionIds[i], label: chapterStances[key]}))} : null}
        onChoose={id => advance(false, choices[optionIds.indexOf(id)])}
        finalLabel={beat === "briefing" ? "准备出发" : "继续"}
        controls={<ReadingTool label="跳过本段" caption="SKIP" icon={forwardIcon} disabled={activity.busy} onClick={() => void advance(true)}/>}/>
    </div>;
  }

  if (view?.record && view.reefReturn) {
    const {terminalId, onSite, cursor, lines} = view.reefReturn;
    const advance = (skip = false) => sendHostedCommand("readReefReturn", {terminalId, cursor, skip}, "栈道见闻");
    return <div style={{position: "fixed", inset: 0, zIndex: 700}} data-reef-return={terminalId}>
      <AirpReading sceneId={terminalId} wide title="栈道上的铜丝" location={onSite ? "潮声溶洞" : "洋馆"}
        background={onSite ? boardwalk : mansionSceneBackground("dining", view.mansion.phaseIndex)}
        lines={toAuthoredLines(terminalId, lines.map(line => ({...line, emotion: "neutral"})))}
        cursor={cursor} busy={activity.busy} error={activity.error || undefined}
        onNext={() => advance()} onAdvance={() => advance()} finalLabel="回到洋馆"
        controls={<ReadingTool label="跳过见闻" caption="SKIP" icon={forwardIcon} disabled={activity.busy} onClick={() => void advance(true)}/>}/>
    </div>;
  }

  // A restored decision and a new exit use the same confirmation path.
  const leaveAndAutoSettle = (payload: Record<string, unknown>, label: string) =>
    sendHostedCommand("leaveScene", { ...payload, authorizeSettlement: true }, label);

  if (pendingSettlement) {
    const busy = activity.busy;
    const failure = activity.error || activity.backgroundError;
    return (
      <div
        role="status"
        data-hosted-settlement={pendingSettlement.decisionId}
        style={{
          position: "fixed",
          right: 24,
          bottom: 24,
          zIndex: 700,
          width: failure ? "min(420px, calc(100vw - 48px))" : "auto",
          border: "1px solid #537b7b",
          background: "rgba(14, 24, 27, 0.92)",
          color: "#d4e6e4",
          padding: failure ? "12px 16px" : "8px 14px",
          fontSize: 12.5,
          boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45)",
          pointerEvents: "auto",
          display: "grid",
          gap: 10,
        }}
      >
        {failure ? <InlineFeedback message={failure} tone="warning" /> : (
          <span>正在整理「{pendingSettlement.title}」的记忆，完成后可推进时间和出征。</span>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <RpgHexButton
            size="sm"
            disabled={busy}
            onClick={() => void sendHostedCommand("localSceneSettlement", { decisionId: pendingSettlement.decisionId }, "仅记程序事实")}
          >
            仅记程序事实
          </RpgHexButton>
          {failure && !pendingSettlement.playerConfirmed && (
            <RpgHexButton
              size="sm"
              variant="teal"
              disabled={busy}
              onClick={() => void sendHostedCommand("confirmSceneSettlement", { decisionId: pendingSettlement.decisionId }, "重试整理")}
            >
              重试整理
            </RpgHexButton>
          )}
        </div>
      </div>
    );
  }

  // 2. Loading overlay while entering or opening turn 1
  if (activity.busy && (activity.action === "enterScene" || activity.action === "openScene") && (!scene || scene.paused || scene.awaitingOpening)) {
    return (
      <div style={{ position: "fixed", inset: 0, zIndex: 700, display: "grid", placeItems: "center", background: "rgba(10, 17, 20, 0.78)" }}>
        <div role="status" style={{ padding: "20px 28px", border: "1px solid #537b7b", background: "#142024", color: "#eef2eb" }}>
          {activity.label || "正在准备邀约演出…"}
        </div>
      </div>
    );
  }

  // 3. Turn-0 awaiting opening (e.g. restored after enterScene or failed openScene): allow open or returnBeforeEntry
  if (scene && !scene.paused && scene.awaitingOpening) {
    return (
      <div
        style={{ position: "fixed", inset: 0, zIndex: 700, display: "grid", placeItems: "center", background: "rgba(10, 17, 20, 0.82)", padding: 24 }}
        data-hosted-scene-entry={scene.zoneId}
      >
        <div style={{ width: "min(460px, 100%)", border: "1px solid #537b7b", background: "#142024", color: "#eef2eb", padding: 24, display: "grid", gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{scene.title}</h2>
          <div style={{ fontSize: 13, color: "#c2d2d0" }}>场景已入场，尚未开启首轮演出。可继续开场或撤回入场返回洋馆。</div>
          {activity.error && <InlineFeedback message={activity.error} tone="warning" />}
          {scene.form === "cognition" && <RpgHexButton size="sm" disabled={activity.busy} onClick={() => void sendHostedCommand("localSofaTurn", {eventId: scene.eventId})}>直接听她问</RpgHexButton>}
          <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
            <RpgHexButton
              size="sm"
              disabled={activity.busy}
              onClick={() => void sendHostedCommand("returnBeforeEntry", { openingAction: "openScene" }, "撤回入场")}
            >
              撤回入场
            </RpgHexButton>
            <RpgHexButton
              size="sm"
              variant="teal"
              disabled={activity.busy}
              onClick={() => void sendHostedCommand("openScene", { eventId: scene.eventId }, "正在准备首轮演出…")}
            >
              开始首轮演出
            </RpgHexButton>
          </div>
        </div>
      </div>
    );
  }

  if (!scene || scene.paused || !scene.currentTurn) {
    if (!activity.error) return null;
    return (
      <div
        style={{
          position: "fixed",
          right: 24,
          bottom: 24,
          zIndex: 700,
          width: "min(420px, calc(100vw - 48px))",
          border: "1px solid #537b7b",
          background: "rgba(14, 24, 27, 0.94)",
          padding: 14,
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
        }}
      >
        <InlineFeedback message={activity.error} tone="warning" />
        <div style={{ marginTop: 10, textAlign: "right" }}>
          <RpgHexButton size="sm" onClick={clearHostedActivityError}>知道了</RpgHexButton>
        </div>
      </div>
    );
  }

  const turn = scene.currentTurn;
  const lines = toAuthoredLines(`${scene.eventId}:t${turn.turn}`, turn.lines);
  const background = mansionSceneBackground(scene.form === "cognition" ? "hall" : scene.locationId, scene.phase);
  const previousScenes: AirpPastScene[] = scene.historyTurns
    .filter(h => h.readCount > 0)
    .map(h => ({
      id: `${scene.eventId}:t${h.turn}`,
      title: `${scene.title} · 第 ${h.turn} 轮`,
      lines: toAuthoredLines(`${scene.eventId}:t${h.turn}`, h.lines),
      readCount: h.readCount,
      ...(h.playerInput ? { response: h.playerInput } : {}),
      background,
    }));
  const cursor = Math.min(turn.cursor, lines.length - 1);
  const turnReadComplete = turn.readComplete;
  const busy = activity.busy;
  const actionLabel = scene.onSite || scene.role === "action" ? "确认行动"
    : scene.form === "sortie" ? "接下委托" : scene.form === "vignette" ? "结束日常" : "接受邀约";
  const decide = (choiceId: string) => {
    decisions.current?.close();
    void leaveAndAutoSettle({ decision: "accept", eventId: scene.eventId, choiceId }, actionLabel);
  };
  const pause = () => {
    if (!busy) void sendHostedCommand("readScene", { type: "pause", eventId: scene.eventId }, "暂离场景");
  };

  const advance = async () => {
    if (busy || turnReadComplete) return;
    await sendHostedCommand("readScene", {
      type: "advance",
      eventId: scene.eventId,
      turn: turn.turn,
      cursor: turn.cursor,
    }, "阅读对白");
  };

  const choice = turnReadComplete && scene.canContinue
    ? {
      id: `${scene.eventId}:t${turn.turn}:continue`,
      prompt: scene.form === "cognition" ? "回答艾比希斯" : "继续交谈 · 不代替任务决定",
      options: turn.choices.map((label, i) => ({ id: optionIds[i], label })),
    }
    : null;

  const responseAction = scene.form === "cognition" && (scene.authored || activity.error && turn.turn === 1) ? "localSofaTurn" : "respondScene";
  const onChoose = async (picked: (typeof optionIds)[number]) => {
    const index = optionIds.indexOf(picked);
    if (index < 0 || busy || !turnReadComplete) return;
    await sendHostedCommand(responseAction, {
      kind: "option",
      eventId: scene.eventId,
      turn: turn.turn,
      index,
    }, "继续交谈…");
  };

  const onFreeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = freeText.trim();
    if (!trimmed || busy || !turnReadComplete || !scene.canContinue) return;
    const res = await sendHostedCommand(responseAction, {
      kind: "free_text",
      eventId: scene.eventId,
      turn: turn.turn,
      text: trimmed,
    }, "回应中…");
    if (res.ok) setFreeText("");
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 700 }} data-hosted-offer={scene.eventId} data-scene-turn={turn.turn}>
      <AirpReading
        key={`${scene.eventId}:t${turn.turn}`}
        sceneId={`${scene.eventId}:t${turn.turn}`}
        wide
        title={`${scene.title} · 第 ${turn.turn} 轮`}
        location="MANSION"
        background={background}
        lines={lines}
        renderEffect={scene.form === "cognition" ? () => <AbyssaLive tier={view?.record ? view.mansion.tier : 0} thinking={busy && activity.action === "respondScene"}/> : undefined}
        previousScenes={previousScenes}
        cursor={cursor}
        busy={busy}
        error={activity.error || undefined}
        onEscape={pause}
        onAdvance={advance}
        onNext={advance}
        finalLabel={turnReadComplete ? "继续交谈或做出决定" : "下一句"}
        choice={choice}
        onChoose={onChoose}
        controls={<>
          <ReadingTool label="收起" caption="PAUSE" icon={forwardIcon} disabled={busy} onClick={pause} />
          {scene.choices.length > 0 && (
            <ReadingTool
              label={actionLabel}
              caption={actionLabel}
              icon={forwardIcon}
              disabled={busy}
              onClick={() => {
                const [only] = scene.choices;
                const generic = only.id === "participate" && ["接下这件事", "参与这件事", "结束这段日常"].includes(only.label);
                if (scene.choices.length === 1 && generic && !scene.onSite && scene.role === "offer") decide(only.id);
                else decisions.current?.showModal();
              }}
            />
          )}
          {scene.canFinish && (
            <ReadingTool
              label={scene.finishLabel}
              caption="收尾"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void leaveAndAutoSettle({ decision: "finish", eventId: scene.eventId }, scene.finishLabel)}
            />
          )}
          {scene.canDefer && (
            <ReadingTool
              label="暂缓"
              caption="DEFER"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void leaveAndAutoSettle({
                decision: "defer",
                eventId: scene.eventId,
              }, "暂缓并离场")}
            />
          )}
          {scene.canDecline && (
            <ReadingTool
              label="这次不接"
              caption="PASS"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void leaveAndAutoSettle({
                decision: "decline",
                eventId: scene.eventId,
              }, "婉拒并离场")}
            />
          )}
        </>}
        feedback={activity.error ? <InlineFeedback message={activity.error} tone="warning" /> : undefined}
      />
      {scene.choices.length > 0 && (
        <dialog ref={decisions} key={scene.zoneId} aria-label={actionLabel}
          style={{ margin: "auto", padding: 0, border: 0, background: "transparent" }}>
          <div style={{ display: "grid", gap: 12, padding: 22, maxHeight: "90vh", overflow: "auto", width: "min(520px,92vw)", background: "#142024", border: "1px solid #537b7b", color: "#eef2eb" }}>
            <strong>{actionLabel} · {scene.title}</strong>
            {scene.choices.map(option => (
              <button type="button" key={option.id} disabled={busy} onClick={() => decide(option.id)}
                style={{ padding: 12, textAlign: "left", color: "inherit", background: "#213e40", border: "1px solid #6fa3a3", cursor: "pointer", overflowWrap: "anywhere" }}>
                {option.label}
              </button>
            ))}
            <RpgHexButton size="sm" onClick={() => decisions.current?.close()}>返回交谈</RpgHexButton>
          </div>
        </dialog>
      )}
      {(scene.suggestedClose || (turnReadComplete && scene.canContinue)) && (
        <div
          style={{
            position: "fixed",
            top: 16,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 720,
            width: "min(640px, calc(100vw - 48px))",
            display: "grid",
            gap: 8,
            pointerEvents: "auto",
          }}
        >
          {scene.suggestedClose && (
            <div
              data-suggest-close="true"
              style={{
                fontSize: 13,
                color: "#d4f0e7",
                background: "rgba(16, 36, 36, 0.94)",
                border: "1px solid #4c8c7f",
                padding: "8px 14px",
                textAlign: "center",
              }}
            >
              当前话题已告一段落，可随时点击右上角做出决定离场，也可继续交谈。
            </div>
          )}
          {turnReadComplete && scene.canContinue && (
            <form
              onSubmit={e => void onFreeSubmit(e)}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                background: "rgba(12, 20, 24, 0.94)",
                border: "1px solid #537b7b",
                padding: "8px 10px",
              }}
            >
              <input
                aria-label="自由回应"
                data-scene-free-input="true"
                value={freeText}
                disabled={busy}
                maxLength={300}
                onChange={e => setFreeText(e.target.value)}
                placeholder="或输入你想说的话继续交谈…"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "6px 10px",
                  background: "rgba(7, 13, 16, 0.95)",
                  border: "1px solid #3f6262",
                  color: "#eef2eb",
                  fontSize: 13,
                }}
              />
              <button
                type="submit"
                disabled={busy || !freeText.trim()}
                style={{
                  padding: "6px 16px",
                  background: busy || !freeText.trim() ? "#243538" : "#2e6b6b",
                  border: "1px solid #6fa3a3",
                  color: "#eef2eb",
                  fontSize: 13,
                  cursor: busy || !freeText.trim() ? "not-allowed" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                发送
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
