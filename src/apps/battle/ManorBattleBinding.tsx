import { useTutorialAnchors } from "../../shared/tutorial";
import { useSceneTransition } from "../../shared/transition";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { SceneFeedback } from "../../shared/ui/patterns/SceneFeedback";
import { LootLedger } from "./loot/LootLedger";
import { LootSettlementView } from "./loot/LootSettlementView";
import { expeditionLedgerDetail, expeditionLootCatalog, expeditionLootView, expeditionLocation, ledgerClock } from "./loot/expedition-loot-view";
import type { BattleSettlement } from "./presentation/ledger-stage";
import { usePlayerName } from "../../shared/domain/PlayerIdentity";
import { useExpeditionLootFeedback } from "./loot/useExpeditionLootFeedback";
import { useGameSession, useGameState } from "../../game-client/react";
import { storyAssets } from "../../game-client/story-actors";
import { clockworkMemoryScript } from "../../content/presentation/clockwork-memory";
import { mariettaMemoryScript } from "../../content/presentation/marietta-memory";
import { MemoryStory } from "../../game-client/MemoryStory";
import { StoryReading } from "../../game-client/StoryReading";
import { CampaignPanel } from "../../game-client/CampaignPanel";
import { AirpPanel } from "../../game-client/AirpPanel";
import { useSceneReadingProgress } from "../../game-client/scene-reading-progress";
import { BattleEncounter } from "../../game-client/airp-game/expedition-port";
import { SceneSequence, type SceneFrame } from "../../shared/presentation/adv/SceneSequence";
import { AbyssaProvider } from "../../shared/ui/primitives/AbyssaProvider";
import { useManorBattlePresentation } from "./controller/useManorBattlePresentation";
import { ManorBattleView } from "./ManorBattleView";
import { ManorConclusion } from "./ManorConclusion";
import type { ExpeditionBattleScreenProps } from "./ExpeditionBattleScreen";
import { manorJourneyStory } from "./presentation/manor-journey-story";
import { manorConclusionForParty } from "../../content/presentation/manor-conclusion";
import { manorScenes } from "../../content/presentation/old-manor";
import manorHome from "../../assets/backgrounds/manor-night-gallery.jpg";
import "./battle-story.css";
import { tideStory, tideStoryEdition } from "../../content/presentation/tide-cave";
import { tideScene } from "./presentation/tide-scene";
import { TutorialOverview } from "./presentation/TutorialOverview";
import { gameErrorText } from "../../game-client/game-errors";
import { gameHref } from "../../game-client/navigation";
import { useSceneReveal } from "../../shared/transition/useSceneReveal";
import { manorScene, settlementScene } from "./presentation/manor-scene";
import { useBattleSceneAssets } from "./presentation/useBattleSceneAssets";
import { BattleRoomLoading } from "./presentation/BattleRoomLoading";
import "./battle-motion.css";
import "./battle-entry-content.css";

/** The battle queue stays mounted across every local story boundary, including the final hit. */
export function ManorBattleBinding({reviewing = false, ...props}: ExpeditionBattleScreenProps & {reviewing?: boolean}) {
  const session = useGameSession(), game = useGameState(), record = game.record!;
  const lootFeedback = useExpeditionLootFeedback(`${record.head.saveId}:${record.head.epoch}:${session.locator.expeditionId}:${game.generation}`);
  const p = useManorBattlePresentation({coordinateRoomAssets:true, onEventPresented: lootFeedback.onEventPresented}), v = p.view;
  const transition = useSceneTransition();
  const anchor = useTutorialAnchors();
  const progress = useSceneReadingProgress(`${record.head.saveId}:${record.head.epoch}`);
  const [review, setReview] = useState<{step:number; line:number} | null>(null);
  const confirmingOverview = useRef(false);
  const memory = record.schemaVersion === 4 ? record.snapshot.campaign.memory : null;
  const matchesMemory = !!memory && session.locator.memory?.id === memory.id && session.locator.memory.attempt === memory.attempt;
  const terminal = record.schemaVersion !== 1 ? record.snapshot.campaign.settlements.find(t => t.runId === session.locator.expeditionId) : null;
  const receiptId = terminal?.id ?? (v.expedition?.node === "finished" ? v.expedition.result.id : undefined);
  const settlementId = receiptId ? `${record.head.saveId}:${record.head.epoch}:${receiptId}` : undefined;
  // Restoring a committed terminal has no outgoing battle to close again.
  const [restoredSettlementId] = useState(settlementId);
  const scene = !matchesMemory ? (!reviewing && v.expedition ? manorScene(v, props.uiSkin)
    : terminal ? settlementScene(v, terminal, props.uiSkin) : undefined) : undefined;
  const incomingScene=p.pendingRoom ? manorScene(p.pendingRoom.view,props.uiSkin) : undefined;
  const preparation = useBattleSceneAssets(incomingScene?.assets ?? scene?.assets);
  // A pending destination must not hide the already-ready, still-displayed board.
  const sceneReady=!!p.pendingRoom||preparation.status==="ready";
  useEffect(()=>{
    if(p.pendingRoom&&preparation.status==="ready")p.roomAssetsReady(p.pendingRoom.id);
  },[p.pendingRoom?.id,preparation.status,p.roomAssetsReady]);
  const roomLoading=p.journeyMotion==="loading"||p.journeyMotion==="loaded"
    ? <BattleRoomLoading state={p.journeyMotion==="loaded"?"revealing":preparation.status==="error"?"error":"loading"}
        location={(incomingScene??scene)?.location} onRetry={preparation.retry}/> : undefined;
  useSceneReveal(scene ? "fade" : undefined);
  const lootCatalog = useMemo(() => expeditionLootCatalog(v, terminal), [v.lootContent, v.items, v.expedition?.run.commissionRewards, terminal]);
  const projectedLoot = useMemo(() => expeditionLootView(v, terminal), [v, terminal]);
  const playerName = usePlayerName();
  const ledgerDetail = useMemo(() => expeditionLedgerDetail(v, terminal, playerName), [v, terminal, playerName]);
  const presentedLoot = useRef(projectedLoot);
  // Committed rewards cannot precede their final hit, room completion or banking beat.
  if (!p.presenting) presentedLoot.current = projectedLoot;
  const loot = presentedLoot.current;
  const story = v.story?.terminalId === terminal?.id ? v.story : null;
  const endingStep = review?.step ?? (story?.status === "pending" ? story.step : null);
  const tutorial = v.tutorial?.runRef ? v.tutorial : null;
  const tutorialStage = tideScene(v);
  const battleBackground = scene?.background ?? tutorialStage?.background;
  const tutorialScene = tutorial?.story ? tideStory(tutorial.story.id, tideStoryEdition(record.contentRef.contentVersion)) : null;
  const tutorialReadingKey = tutorial?.story ? `tutorial:${tutorial.runRef!.id}:${tutorial.attempt}:${tutorial.story.id}${tutorial.guide ? `:${tutorialScene!.revision}` : ""}` : "";
  const firstSceneOverview = record.contentRef.contentVersion >= 11 && tutorial?.story?.id === "S3-1";
  const overviewVisible = firstSceneOverview && tutorialScene && progress.read(tutorialReadingKey) >= tutorialScene.lines.length;
  const narrative = session.runtime.queries.narrative(record);
  const cueKey = narrative?.binding && v.expedition?.run.id === narrative.binding.runId
    ? `airp:${narrative.instance!.id}:${narrative.binding.runId}:${narrative.carrying ? "found" : "departure"}` : null;
  const event = !reviewing && !tutorial ? manorJourneyStory(v) : null;
  const reading = event && progress.read(event.id) < event.lines.length;
  const ordinary = !tutorial && !matchesMemory;
  const lootResult = !matchesMemory && (ordinary || tutorial?.canClaim) && !p.presenting && loot.receipt ? <LootSettlementView
    receipt={loot.receipt} catalog={lootCatalog} supplies={loot.supplies} supplyGroups={ledgerDetail?.supplyGroups}
    speaker={ledgerDetail?.speaker} depth={ledgerDetail?.depth} rows={ledgerDetail?.rows} party={ledgerDetail?.party}
    clock={record.schemaVersion === 4 && v.expedition && !reviewing ? ledgerClock(record.snapshot.campaign.clock.phase) : undefined}
    context={{locationName: v.routes[terminal?.routeId ?? v.expedition?.run.routeId ?? ""]?.name ?? expeditionLocation(terminal?.routeId ?? v.expedition?.run.routeId), progressLabel: `第 ${loot.receipt.layer} 层`}}
    bonusFunds={terminal && v.takeover?.terminalId === terminal.id ? v.takeover.gold : 0}
    pendingReward={tutorial?.canClaim ? {label: "追回货物报酬", copper: tutorial.reward.gold} : undefined}
    onReview={story && endingStep === null ? () => setReview({step:0,line:0}) : undefined}
    busy={game.status !== "error" && !!props.saving || transition.isTransitioning || !["ready", "error"].includes(game.status)} error={game.error ? gameErrorText(game.error.code) : undefined}
    confirmRef={tutorial ? anchor("battle.claim") : undefined}
    confirmLabel={tutorial ? "领取并返回洋馆" : "返回洋馆"} onConfirm={props.onSettle}/> : null;
  // The tutorial claim follows its return story and a reviewed receipt is already known: no dice to stow.
  const settlement: BattleSettlement | undefined = lootResult && loot.receipt && settlementId ? {id: settlementId, content: lootResult, outcome: loot.receipt.outcome,
    mode: tutorial || reviewing || !v.expedition || restoredSettlementId === settlementId ? "direct" : loot.receipt.outcome === "retreated" ? "retreat" : "stow"} : undefined;
  const lootSlots = !matchesMemory ? {
    renderLedger: (onClose: () => void) => <LootLedger run={loot.ledger} catalog={lootCatalog} log={v.log} onClose={onClose} tutorial={!!tutorial}/>,
    terminal: <></>, settlement,
    feedback: !tutorial && <SceneFeedback dock entries={lootResult ? [] : lootFeedback.entries.slice(0, 4)} edge="right" className="battle-loot-feedback" paused={!!lootResult}
      onDismiss={lootFeedback.dismiss}/>,
  } : undefined;
  let frame: SceneFrame;
  if (overviewVisible) {
    const beginBattle = async () => {
      if (confirmingOverview.current) return;
      confirmingOverview.current = true;
      try {
        // Replay a failed write's original request before considering another command.
        if (session.getSnapshot().error) await session.refresh();
        const current = session.getSnapshot();
        if (!current.record || current.status !== "ready") return;
        const next = session.runtime.queries.tutorial(current.record);
        if (next?.runRef?.id !== tutorial.runRef!.id || next.attempt !== tutorial.attempt || next.story?.id !== "S3-1") return;
        await session.dispatch({type: "tutorial-read", runRef: next.runRef!, storyId: next.story.id, step: next.story.step, choice: "continue"});
      } finally { confirmingOverview.current = false; }
    };
    frame = {id: `tutorial:overview:${tutorial.runRef!.id}:${tutorial.attempt}`, kind: "adv", content: <TutorialOverview
      contentVersion={record.contentRef.contentVersion}
      busy={transition.isTransitioning || !["ready", "error"].includes(game.status)}
      error={game.error ? gameErrorText(game.error.code) : ""} onBegin={() => void beginBattle()}
      onReturn={() => transition.navigate(gameHref("title"), {destination: "标题", channel: "正在返回"})}/>};
  } else if (tutorial?.story && !p.busy) {
    const slot = tutorial.story, scene = tutorialScene!;
    const key = tutorialReadingKey;
    const cursor = Math.min(progress.read(key), scene.lines.length - 1);
    const chosen = tutorial.choices.find(c => c.storyId === slot.id)?.choice;
    const finish = async (choice: "continue" | "A" | "B" | "C" = "continue") => {
      // The last opening-story input opens the manual, not the first encounter.
      // This is a reading position only; confirmation commits the original tutorial-read.
      if (firstSceneOverview) { progress.write(key, scene.lines.length); return; }
      if (session.getSnapshot().status !== "ready") {
        if (choice !== "continue") throw Error("当前进度尚未就绪，请重试。");
        return;
      }
      const result = await session.dispatch({type: "tutorial-read", runRef: tutorial.runRef!, storyId: slot.id, step: slot.step, choice});
      if (!result && choice !== "continue") throw Error("选择未能保存，请重试。");
    };
    frame = {id: `tutorial:${slot.id.startsWith("S4") ? "home" : slot.id}`, kind: "adv", backdrop: scene.stages[cursor].background, assets: [...new Set([...storyAssets(scene.lines, scene.background), ...scene.backgrounds])], arrival: slot.id === "S3-1" ? {background:scene.background,eyebrow:"CHAPTER 01",title:"雾滩·退潮岩窟"} : undefined, content: <StoryReading
      {...scene} {...scene.stages[cursor]} wide cursor={cursor} busy={game.status !== "ready"} finalLabel={firstSceneOverview ? "玩法总览" : scene.isFinal ? "完成阅读" : "继续"}
      choice={chosen ? null : scene.choice} onChoose={finish}
      error={game.error} onNext={() => cursor < scene.lines.length - 1 ? progress.write(key, cursor + 1) : finish()}/>};
  } else if (matchesMemory && memory.node !== "battle" && !p.busy) {
    const scripts = memory.templateId === "profile.memory.clockwork.v1" ? clockworkMemoryScript : mariettaMemoryScript;
    const lines = scripts[memory.node as keyof typeof scripts] ?? scripts["return-pending"];
    const background = ["history-opening","teaching","history-complete"].includes(memory.node) ? manorScenes["old-manor.service-corridor"] : manorHome;
    frame = {assets:storyAssets(lines,background),id:`memory:${memory.id}:${memory.attempt}:${memory.node}`, kind:"adv", content:<MemoryStory record={record}/>};
  } else if ((!v.expedition || reviewing) && endingStep !== null) {
    const step = endingStep, atHome = step === 4;
    const manorConclusionDialogue = manorConclusionForParty(terminal?.partyIds ?? [], record.schemaVersion === 4 && !!record.snapshot.campaign.chapterStory);
    const stepKey = `ending:${story?.terminalId}:${step}`;
    const prefix = atHome ? [] : manorConclusionDialogue.slice(0,step).flat();
    const lines = [...prefix,...manorConclusionDialogue[step]];
    const line = Math.min(review?.line ?? progress.read(stepKey),manorConclusionDialogue[step].length-1);
    const finishStep = () => {
      if (game.status !== "ready") return;
      if (review) { setReview(step === 4 ? null : {step:step+1,line:0}); return; }
      if (story) return session.dispatch({type:"acknowledge-story",terminalId:story.terminalId,step:story.step,choice:"continue"});
    };
    frame = {assets:storyAssets(manorConclusionDialogue.flat(),atHome ? manorHome : manorScenes["old-manor.banquet-hall"]),id:`ending:${atHome ? "home" : "banquet"}`,kind:"adv",content:<StoryReading
      title="家宴落幕" location={atHome ? "洋馆 · 餐桌" : "克雷格旧庄园 · 宴会厅"} background={atHome ? manorHome : manorScenes["old-manor.banquet-hall"]}
      lines={lines} replay={!!review} cursor={prefix.length+line} busy={game.status !== "ready"} finalLabel={step === 4 ? "完成阅读" : "继续"}
      error={game.error} onNext={() => {if (line === manorConclusionDialogue[step].length-1) return finishStep(); else if (review) setReview({...review,line:line+1}); else progress.write(stepKey,line+1);}}/>};
  } else if (!reviewing && cueKey && narrative?.cue && progress.read(cueKey) === 0 && !p.busy) {
    const lines = [{ id: cueKey, kind: "action" as const, text: narrative.cue }];
    const background = manorScenes[v.room!.sceneId];
    frame = { id: cueKey, kind: "adv", assets: storyAssets(lines, background), content: <StoryReading title={narrative.title} location="克雷格旧庄园 · 巡守" background={background} lines={lines} cursor={0} finalLabel="继续巡守" onNext={() => progress.write(cueKey, 1)}/> };
  } else if (event && reading && !p.busy) {
    const cursor = progress.read(event.id);
    frame = {assets:storyAssets(event.lines,manorScenes[v.room!.sceneId]),id:`event:${event.id}`,kind:"adv",content:<StoryReading title={event.title} location="克雷格旧庄园" background={manorScenes[v.room!.sceneId]}
      lines={event.lines} cursor={cursor} finalLabel="返回行动" onNext={() => progress.write(event.id,cursor+1)}/>};
  } else {
    frame = {id:"battle",kind:"battle",battleMotion:scene ? "board" : undefined,assets:scene?.assets ?? (tutorialStage ? [tutorialStage.background] : undefined),content:<>{!v.expedition || reviewing
      ? <ManorConclusion {...props} record={record} overlay={null} settlement={settlement} renderLedger={lootSlots?.renderLedger}/>
      : <ManorBattleView {...props} slots={lootSlots} presentation={p} scene={scene} sceneReady={sceneReady} roomLoading={roomLoading}/>}<CampaignPanel/>{!v.expedition && !reviewing && <aside className="campaign-panel campaign-panel--report"><AirpPanel/></aside>}</>};
  }
  const battle = frame.kind === "battle";
  frame.content = <div className={battle ? `battle-story-shell abyssa-battle-stage abyssa-battle-stage--${props.uiSkin ?? "old-manor"}` : "battle-story-shell"}
    data-manor-scene={battle ? scene?.id ?? (tutorial ? `tide-tutorial-${tutorial.encounter ?? "journey"}` : undefined) : undefined} data-manor-assets={battle && scene ? sceneReady?"ready":preparation.status : undefined}
    style={battleBackground ? {"--manor-scene-image": `url("${battleBackground}")`} as CSSProperties : undefined}>
    <AbyssaProvider className={battle ? "abyssa-expedition-theme" : undefined} data-battle-ui-skin={battle ? props.uiSkin : undefined} style={{height:"100%"}}>{frame.content}</AbyssaProvider>
  </div>;
  return <><SceneSequence frame={frame} blocked={p.busy || !!scene && !sceneReady}
    initialBattleMotion={scene && (transition.entry !== "navigation" || transition.battleEntrance !== "open-box" || settlement) ? "fade" : undefined}
    openingBlocked={transition.isTransitioning || !!scene && !sceneReady}/>
    {ordinary && battle && !reviewing && v.expedition && sceneReady && !transition.isTransitioning &&
      !p.pendingRoom && !p.presenting && <BattleEncounter/>}
    {/* Tutorial pickups survive the immediate battle → return-story boundary. */}
    {tutorial && <AbyssaProvider className="tutorial-reward-feedback" hidden={!!lootResult}><SceneFeedback dock entries={lootResult ? [] : lootFeedback.entries.slice(0, 4)} edge="right"
      className="battle-loot-feedback" paused={!!lootResult || transition.isTransitioning} onDismiss={lootFeedback.dismiss}/></AbyssaProvider>}
    {battle && scene && !p.pendingRoom && preparation.status !== "ready" && <div className="battle-scene-preparation" role={preparation.status === "error" ? "alert" : "status"}>
      <div><h2>{preparation.status === "error" ? "战场画面准备失败" : "正在准备战场"}</h2>
        <p>{preparation.status === "error" ? "场景或立绘未能加载，进度未受影响。" : `${v.routes[terminal?.routeId ?? v.expedition?.run.routeId ?? ""]?.name ?? "远征"} · ${scene.location}`}</p>
        {preparation.status === "error" && <button className="abyssa-ribbon-button" onClick={preparation.retry}>重新加载画面</button>}
      </div>
    </div>}
  </>;
}
