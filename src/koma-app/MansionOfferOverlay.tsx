import { useState, type FormEvent } from "react";
import type { AuthoredLine } from "../content/presentation/authored-story";
import { AirpReading, type AirpPastScene } from "../game-client/airp-generation/AirpReading";
import { mansionSceneBackground } from "../game-client/mansion-backgrounds";
import { InlineFeedback } from "../shared/ui/patterns/SceneFeedback";
import { ReadingTool } from "../shared/presentation/adv/ReadingTool";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import forwardIcon from "../assets/icons/fast-forward-button.svg";
import { clearHostedActivityError, sendHostedCommand } from "./runtime";
import { useHostedActivity, useSurfaceView } from "./MansionPort";

const optionIds = ["A", "B", "C"] as const;

function toAuthoredLines(prefix: string, lines: readonly { speaker: string; emotion: string; text: string }[]): AuthoredLine[] {
  return lines.map((line, i) =>
    line.speaker === "narrator"
      ? { id: `${prefix}:${i}`, kind: "action", text: line.text }
      : { id: `${prefix}:${i}`, characterId: line.speaker, emotion: line.emotion, text: line.text },
  );
}

export function DirectorScene() {
  const view = useSurfaceView();
  const activity = useHostedActivity();
  const [freeText, setFreeText] = useState("");
  const scene = view && "scene" in view ? view.scene : undefined;
  const pendingSettlement = view && "pendingSettlement" in view ? view.pendingSettlement : undefined;

  // 1. Post-scene settlement & join confirmation overlay
  if (pendingSettlement) {
    const waitingGm = pendingSettlement.playerConfirmed && !pendingSettlement.gmSubmitted;
    const gmReady = pendingSettlement.gmSubmitted && !pendingSettlement.playerConfirmed;
    const busy = activity.busy;
    return (
      <div
        style={{ position: "fixed", inset: 0, zIndex: 700, display: "grid", placeItems: "center", background: "rgba(10, 17, 20, 0.84)", padding: 24 }}
        data-hosted-settlement={pendingSettlement.decisionId}
      >
        <div style={{ width: "min(620px, 100%)", border: "1px solid #537b7b", background: "#142024", color: "#eef2eb", padding: 24, display: "grid", gap: 16 }}>
          <div>
            <div style={{ fontSize: 12, letterSpacing: "0.14em", color: "#98b8b8" }}>SCENE SETTLEMENT</div>
            <h2 style={{ margin: "6px 0 4px", fontSize: 20 }}>{pendingSettlement.title}</h2>
            <div style={{ fontSize: 13, color: "#c2d2d0" }}>
              已确认决定：{pendingSettlement.decisionLabel} · 已读 {pendingSettlement.readTurnCount} 轮
            </div>
          </div>

          {pendingSettlement.preview && (
            <div style={{ border: "1px solid rgba(130, 172, 172, 0.35)", background: "rgba(9, 15, 18, 0.6)", padding: 12, display: "grid", gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{pendingSettlement.preview.title}</div>
              <div style={{ fontSize: 13, color: "#c2d2d0" }}>{pendingSettlement.preview.overview}</div>
              {pendingSettlement.preview.episodes.map(ep => (
                <div key={ep.id} style={{ borderTop: "1px solid rgba(130, 172, 172, 0.2)", paddingTop: 8, fontSize: 12 }}>
                  <div style={{ color: "#e3ece8", fontWeight: 600 }}>{ep.title}（第 {ep.startTurn}–{ep.endTurn} 轮）</div>
                  <div style={{ color: "#b6c8c6", marginTop: 2 }}>{ep.summary}</div>
                </div>
              ))}
            </div>
          )}

          {waitingGm && !activity.backgroundError && (
            <div role="status" style={{ fontSize: 13, color: "#b5d6d6" }}>
              正在整理本场分幕与记忆，完成后自动归档…
            </div>
          )}

          {(activity.error || activity.backgroundError) && (
            <InlineFeedback message={activity.error || activity.backgroundError} tone="warning" />
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "flex-end" }}>
            <RpgHexButton
              size="sm"
              disabled={busy}
              onClick={() => void sendHostedCommand("localSceneSettlement", { decisionId: pendingSettlement.decisionId }, "仅记程序事实")}
            >
              仅记程序事实
            </RpgHexButton>
            {!pendingSettlement.playerConfirmed && (
              <RpgHexButton
                size="sm"
                variant="teal"
                disabled={busy}
                onClick={() => void sendHostedCommand("confirmSceneSettlement", { decisionId: pendingSettlement.decisionId }, gmReady ? "确认归档本次整理" : "授权整理本次记忆")}
              >
                {gmReady ? "确认归档本次整理" : "整理本次记忆并归档"}
              </RpgHexButton>
            )}
          </div>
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
      <div style={{ position: "fixed", right: 24, bottom: 24, zIndex: 700, maxWidth: 420 }}>
        <InlineFeedback message={activity.error} tone="warning" />
        <div style={{ marginTop: 8, textAlign: "right" }}>
          <RpgHexButton size="sm" onClick={clearHostedActivityError}>知道了</RpgHexButton>
        </div>
      </div>
    );
  }

  const turn = scene.currentTurn;
  const lines = toAuthoredLines(`${scene.eventId}:t${turn.turn}`, turn.lines);
  const background = mansionSceneBackground(scene.locationId, scene.phase);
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
  const primaryAcceptChoice = scene.choices[0];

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
      prompt: "继续交谈 · 不代替任务决定",
      options: turn.choices.map((label, i) => ({ id: optionIds[i], label })),
    }
    : null;

  const onChoose = async (picked: (typeof optionIds)[number]) => {
    const index = optionIds.indexOf(picked);
    if (index < 0 || busy || !turnReadComplete) return;
    await sendHostedCommand("respondScene", {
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
    const res = await sendHostedCommand("respondScene", {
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
          {scene.readComplete && primaryAcceptChoice && (
            <ReadingTool
              label={primaryAcceptChoice.id === "participate" && scene.form !== "vignette" ? "接下委托" : primaryAcceptChoice.label}
              caption="ACCEPT"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void sendHostedCommand("leaveScene", {
                decision: "accept",
                eventId: scene.eventId,
                choiceId: primaryAcceptChoice.id,
              }, "确认接受并离场")}
            />
          )}
          {scene.canDefer && (
            <ReadingTool
              label="暂缓"
              caption="DEFER"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void sendHostedCommand("leaveScene", {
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
              onClick={() => void sendHostedCommand("leaveScene", {
                decision: "decline",
                eventId: scene.eventId,
              }, "婉拒并离场")}
            />
          )}
        </>}
        feedback={activity.error ? <InlineFeedback message={activity.error} tone="warning" /> : undefined}
      />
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
