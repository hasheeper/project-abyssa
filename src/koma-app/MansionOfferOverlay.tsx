import type { AuthoredLine } from "../content/presentation/authored-story";
import { AirpReading } from "../game-client/airp-generation/AirpReading";
import { mansionSceneBackground } from "../game-client/mansion-backgrounds";
import { InlineFeedback } from "../shared/ui/patterns/SceneFeedback";
import { ReadingTool } from "../shared/presentation/adv/ReadingTool";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import forwardIcon from "../assets/icons/fast-forward-button.svg";
import { clearHostedActivityError, sendHostedCommand } from "./runtime";
import { useHostedActivity, useSurfaceView } from "./MansionPort";

const optionIds = ["A", "B", "C"] as const;

export function DirectorScene() {
  const view = useSurfaceView();
  const activity = useHostedActivity();
  const offer = view && "offer" in view ? view.offer : undefined;
  const offerState = view && "offerState" in view ? view.offerState : undefined;

  if (activity.busy && activity.action === "performOffer" && (!offer || offerState?.paused)) {
    return (
      <div style={{ position: "fixed", inset: 0, zIndex: 700, display: "grid", placeItems: "center", background: "rgba(10, 17, 20, 0.78)" }}>
        <div role="status" style={{ padding: "20px 28px", border: "1px solid #537b7b", background: "#142024", color: "#eef2eb" }}>
          {activity.label || "正在准备邀约演出…"}
        </div>
      </div>
    );
  }

  if (!offer || !offerState || offerState.paused) {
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

  const lines: AuthoredLine[] = offer.value.lines.map((line, i) =>
    line.speaker === "narrator"
      ? { id: `${offer.eventId}:${i}`, kind: "action", text: line.text }
      : { id: `${offer.eventId}:${i}`, characterId: line.speaker, emotion: line.emotion, text: line.text },
  );
  const background = mansionSceneBackground(offerState.locationId, offerState.phase);
  const cursor = Math.min(offerState.cursor, lines.length - 1);
  const atLastLine = offerState.cursor >= lines.length - 1;
  const awaitingAttitude = !offerState.readComplete && atLastLine && offerState.attitude === null;
  const awaitingDecision = offerState.readComplete;
  const busy = activity.busy;

  const pause = () => {
    if (!busy) void sendHostedCommand("readOffer", { type: "pause", eventId: offer.eventId }, "暂离邀约");
  };

  const advance = async () => {
    if (busy || awaitingAttitude || awaitingDecision) return;
    await sendHostedCommand("readOffer", { type: "advance", eventId: offer.eventId, cursor: offerState.cursor }, "阅读对白");
  };

  const choice = awaitingAttitude
    ? {
      id: `${offer.eventId}:attitude`,
      prompt: "回应态度 · 不代替任务决定",
      options: offer.value.choices.map((label, i) => ({ id: optionIds[i], label })),
    }
    : awaitingDecision && offerState.choices.length
      ? {
        id: `${offer.eventId}:decision`,
        prompt: "是否接下这件事",
        options: offerState.choices.map((c, i) => ({
          id: optionIds[i],
          label: c.id === "participate" && offerState.form !== "vignette" ? "接下委托" : c.label,
        })),
      }
      : null;

  const onChoose = async (picked: (typeof optionIds)[number]) => {
    const index = optionIds.indexOf(picked);
    if (index < 0 || busy) return;
    if (awaitingAttitude) {
      const att = await sendHostedCommand("readOffer", { type: "attitude", eventId: offer.eventId, index }, "记录回应态度");
      if (!att.ok) return;
      await sendHostedCommand("readOffer", { type: "advance", eventId: offer.eventId, cursor: offerState.cursor }, "完成本段阅读");
      return;
    }
    if (awaitingDecision) {
      const selected = offerState.choices[index];
      if (!selected) return;
      await sendHostedCommand("decideOffer", { decision: "accept", eventId: offer.eventId, choiceId: selected.id }, "确认决定");
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 700 }} data-hosted-offer={offer.eventId}>
      <AirpReading
        key={offer.eventId}
        sceneId={offer.eventId}
        wide
        title={offerState.title}
        location="MANSION"
        background={background}
        lines={lines}
        cursor={cursor}
        busy={busy}
        error={activity.error || undefined}
        onEscape={pause}
        onAdvance={advance}
        onNext={advance}
        finalLabel={awaitingAttitude ? "选择回应态度" : awaitingDecision ? "请选择行动" : "下一句"}
        choice={choice}
        onChoose={onChoose}
        controls={<>
          <ReadingTool label="收起" caption="PAUSE" icon={forwardIcon} disabled={busy} onClick={pause} />
          {offerState.canDefer && (
            <ReadingTool
              label="暂缓"
              caption="DEFER"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void sendHostedCommand("decideOffer", { decision: "defer", eventId: offer.eventId }, "暂缓邀约")}
            />
          )}
          {offerState.canDecline && (
            <ReadingTool
              label="这次不接"
              caption="PASS"
              icon={forwardIcon}
              disabled={busy}
              onClick={() => void sendHostedCommand("decideOffer", { decision: "decline", eventId: offer.eventId }, "婉拒邀约")}
            />
          )}
        </>}
        feedback={activity.error ? <InlineFeedback message={activity.error} tone="warning" /> : undefined}
      />
    </div>
  );
}
