import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function waitIdle(ledger, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (ledger.busy && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 15));
  }
  assert.equal(ledger.busy, false, 'Timed out waiting for background ledger settlement');
}

export async function checkScene(ctx) {
  const { directory, file, loadApp, database, Ledger, sampleModels, mockModels, currentTask, response, load } = ctx;
  const { unpack } = await load('koma-app/checkpoint');

  const copy = resolve(directory, 'isolated-scene-2d.koma-app');
  await cp(resolve('dist-koma/abyssa.koma-app'), copy, { recursive: true });
  const { extension: app, samples, info } = await loadApp(copy, { dataDir: directory });

  // Verify Stage 2D protocol surface declarations.
  assert.equal(app.sceneFactsVersion, 1);
  assert.equal(typeof app.activeZone, 'function');
  assert.equal(typeof app.describePlayer, 'function');
  assert.equal(app.actionPolicies.openScene.entryAction, 'enterScene');
  assert.equal(app.actionPolicies.openScene.reroll, true);
  assert.equal(app.actionPolicies.respondScene.reroll, true);
  assert.deepEqual(app.settlement, {
    submit: 'submitSceneSettlement',
    confirm: 'confirmSceneSettlement',
    localSubmit: 'localSceneSettlement',
  });
  assert.ok(app.floorActions.includes('enterScene'));
  assert.ok(app.floorActions.includes('submitSceneSettlement'));
  assert.ok(app.floorActions.includes('localSceneSettlement'));
  assert.ok(app.stateOnlyActions.includes('confirmSceneSettlement'));
  assert.ok(app.internalActions.includes('submitSceneSettlement'));
  assert.ok(app.requiresModels.includes('enterScene'));

  let db = database(file);
  let gmCalls = 0;
  let writerCalls = 0;
  let failSettlementOnce = false;
  let customSettleInput = null;
  const ask = (toolName, input) => response([{
    type: 'tool-call', toolName, toolCallId: randomUUID(), input: JSON.stringify(input),
  }]);

  function makeRunner(options = {}) {
    return mockModels(async args => {
      gmCalls++;
      const { event, loreCandidates } = currentTask(args);
      if (event.action === 'planDay') {
        const day = event.payload?.day ?? 1;
        const sample = samples.gm[`plan-day:${day}`] ?? samples.gm['plan-day:1'];
        return ask(sample.tool, sample.input);
      }
      if (event.action === 'openScene') {
        // Exercise add_zone_note + activate_lore_entry + curate_scene_context before run_writer!
        const toolsDone = args.prompt
          .slice(args.prompt.findLastIndex(m => m.role === 'user') + 1)
          .flatMap(m => m.role === 'tool' ? m.content.map(c => 'toolName' in c ? c.toolName : '') : []);
        if (options.useZoneTools && !toolsDone.includes('add_zone_note')) {
          return ask('add_zone_note', { text: '傍晚微风拂过小广场，注意艾洛拉收拢绷带时的神情。' });
        }
        if (options.useZoneTools && !toolsDone.includes('activate_lore_entry')) {
          const cand = loreCandidates?.find(e => e.entryId === 'R01');
          assert.ok(cand, 'Expected GM loreCandidates to expose abyssa-core/R01');
          return ask('activate_lore_entry', { bookId: cand.bookId, entryId: cand.entryId });
        }
        if (options.useZoneTools && !toolsDone.includes('curate_scene_context')) {
          return ask('curate_scene_context', {
            entries: [{ target: 'path', id: '/relations/elora', mode: 'emphasize', hint: '留意艾洛拉的托付态度' }],
          });
        }
        const sample = samples.gm['ripple.elora.old-medicine-case'];
        return ask(sample.tool, sample.input);
      }
      if (event.action === 'respondScene') {
        const isFree = event.payload?.kind === 'free_text';
        const sample = samples.gm[isFree ? 'ripple.elora.old-medicine-case:free_text' : 'ripple.elora.old-medicine-case:check'];
        return ask(sample.tool, sample.input);
      }
      if (event.action === 'submitSceneSettlement') {
        if (failSettlementOnce) {
          failSettlementOnce = false;
          throw Error('Simulated transient GM failure during settlement');
        }
        if (customSettleInput) return ask('settle_scene', customSettleInput);
        const taskCtx = currentTask(args).context;
        const turns = taskCtx?.totalZoneTurns ?? 2;
        const sample = samples.gm[`settle:${turns}`] ?? samples.gm.submitSceneSettlement;
        return ask(sample.tool, sample.input);
      }
      throw Error(`Unexpected GM action in 2D test: ${event.action}`);
    }, async args => {
      writerCalls++;
      if (options.failWriter) throw Error('Simulated Writer failure');
      const prompt = JSON.stringify(args.prompt);
      if (prompt.includes('记下黄铜搭扣的特征') || prompt.includes('问问药箱的模样')) {
        return response([{ type: 'text', text: samples.writer['abyssa-r8:continue'] }]);
      }
      if (prompt.includes('那只药箱上有什么好认的记号吗')) {
        return response([{ type: 'text', text: samples.writer['abyssa-r8:free_text'] }]);
      }
      return response([{ type: 'text', text: samples.writer['abyssa-r8'] }]);
    });
  }

  let ledger = new Ledger(db, app, info.release, makeRunner({ useZoneTools: true }));
  let current = ledger.mount('scene-2d', 'mount-2d');

  function req(action, payload) {
    const { mountId, sessionId, branchId, mountEpoch, checkpointId } = current;
    return {
      mountId, sessionId, branchId, mountEpoch, expectedCheckpointId: checkpointId,
      action, payload, clientRequestId: randomUUID(),
    };
  }
  async function exec(action, payload) {
    const out = await ledger.execute(req(action, payload));
    assert.equal(out.receipt.result.ok, true, JSON.stringify([action, payload, out.receipt.result]));
    current = out.snapshot;
    return out;
  }
  function slot(operation, id, version, options = {}) {
    const res = ledger.folio({ ...req('folio', {}), operation, slot: id, version, ...options });
    if (res.snapshot) current = res.snapshot;
    return res.folio.slots.find(s => s.id === id);
  }
  async function readAllLines(eventId, turn) {
    const total = current.view.scene.currentTurn.lines.length;
    for (let cursor = current.view.scene.currentTurn.cursor; cursor < total; cursor++) {
      await exec('readScene', { type: 'advance', eventId, turn, cursor });
    }
    assert.equal(current.view.scene.currentTurn.readComplete, true);
  }

  // Setup: hub start -> Day 1 plan -> dusk plaza Elora offer ready.
  await exec('start', { startAt: 'hub', playerName: '旅人' });
  await exec('planDay', {});
  await exec('play', { type: 'advance-phase' });
  await exec('play', { type: 'advance-phase' });
  const eventId = current.view.mansion.entrances[0].eventId;
  const beforeEntrySlot = slot('save', '1', null);

  // 1. Entry negative cases:
  //    a) No models -> enterScene rejects UNAVAILABLE without creating zone or floor!
  const noModelLedger = new Ledger(db, app, info.release);
  const noModelCur = noModelLedger.mount('scene-2d-nomodel', 'nomodel', ledger.readCheckpoint(current.checkpointId));
  await assert.rejects(noModelLedger.execute({
    mountId: noModelCur.mountId, sessionId: noModelCur.sessionId, branchId: noModelCur.branchId,
    mountEpoch: noModelCur.mountEpoch, expectedCheckpointId: noModelCur.checkpointId,
    action: 'enterScene', payload: { eventId, locationId: 'plaza' }, clientRequestId: randomUUID(),
  }), err => err.code === 'UNAVAILABLE');
  assert.equal(noModelLedger.view('scene-2d-nomodel').activeZone, null);

  //    b) Turn-0 entry + leaveScene rejected + returnBeforeEntry rollback!
  const entered = await exec('enterScene', { eventId, locationId: 'plaza' });
  assert.equal(current.activeZone.zoneId, entered.receipt.floorId);
  assert.equal(current.activeZone.zoneTurn, 0);
  assert.equal(entered.receipt.facts.zone.phase, 'enter');
  assert.equal(current.view.scene.awaitingOpening, true);
  // Second scene while active zone open -> rejected!
  await assert.rejects(ledger.execute(req('enterScene', { eventId, locationId: 'plaza' })));
  // Turn-0 leaveScene -> rejected!
  await assert.rejects(ledger.execute(req('leaveScene', { decision: 'defer', eventId })));
  // Roll back Turn-0 via host returnBeforeEntry!
  const rolledBack = await ledger.returnBeforeEntry(req('returnBeforeEntry', { openingAction: 'openScene' }));
  current = rolledBack.snapshot;
  assert.equal(current.activeZone, null);
  assert.equal(current.view.scene, undefined);

  //    c) Turn-0 recovery across SQLite close & reopen!
  const reEntered = await exec('enterScene', { eventId, locationId: 'plaza' });
  const zoneId = reEntered.receipt.floorId;
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release, makeRunner({ useZoneTools: true }));
  current = ledger.mount('scene-2d', 'reopened-turn0');
  assert.equal(current.activeZone.zoneId, zoneId);
  assert.equal(current.activeZone.zoneTurn, 0);
  assert.equal(current.view.scene.awaitingOpening, true);

  //    d) Writer failure leaves zoneTurn at 0 and checkpoint unchanged!
  const failWriterLedger = new Ledger(db, app, info.release, makeRunner({ failWriter: true }));
  const fwCur = failWriterLedger.mount('scene-2d-fw', 'fw', ledger.readCheckpoint(current.checkpointId));
  await assert.rejects(failWriterLedger.execute({
    mountId: fwCur.mountId, sessionId: fwCur.sessionId, branchId: fwCur.branchId,
    mountEpoch: fwCur.mountEpoch, expectedCheckpointId: fwCur.checkpointId,
    action: 'openScene', payload: { eventId }, clientRequestId: randomUUID(),
  }));
  assert.equal(failWriterLedger.view('scene-2d-fw').checkpointId, fwCur.checkpointId);
  assert.equal(failWriterLedger.view('scene-2d-fw').activeZone.zoneTurn, 0);

  // 2. Turn 1 (openScene via GM agent with add_zone_note + activate_lore_entry + curate_scene_context + run_writer):
  gmCalls = 0; writerCalls = 0;
  const t1 = await exec('openScene', { eventId });
  assert.equal(t1.receipt.facts.zone.phase, 'turn');
  assert.equal(t1.receipt.facts.zone.zoneTurn, 1);
  assert.equal(current.activeZone.zoneTurn, 1);
  const t1Events = ledger.journal.events(t1.receipt.executionId);
  const t1Tools = t1Events.filter(e => e.kind === 'tool_call').map(e => e.data.name);
  assert.deepEqual(t1Tools, ['add_zone_note', 'activate_lore_entry', 'curate_scene_context', 'run_writer']);
  const t1WriterReq = t1Events.find(e => e.kind === 'writer_request').data;
  const t1Prompt = t1WriterReq.messages.map(m => m.content).join('\n');
  assert.ok(t1Prompt.includes('傍晚微风拂过小广场'), 'Expected add_zone_note injection in Writer prompt');
  assert.ok(t1WriterReq.loreBooks[0].entries.some(e => e.id === 'R01' && e.active), 'Expected activate_lore_entry R01 active');
  // Verify projectPerformance stripped unchosen choices in gm_turns!
  const gmTurnRow = db.prepare('SELECT turn FROM gm_turns WHERE checkpointId=?').get(current.checkpointId);
  const gmTurn = JSON.parse(gmTurnRow.turn);
  const rwCall = gmTurn.calls.find(c => c.name === 'run_writer');
  assert.ok(Array.isArray(rwCall.value.performance.lines));
  assert.equal(rwCall.value.performance.choices, undefined, 'projectPerformance must exclude unchosen choices');

  // 3. Reroll on head works; once readScene advances checkpoint, reroll is rejected (must use fork)!
  const t1CheckpointBeforeReroll = current.checkpointId;
  const rerolled = await ledger.replayExecution({
    ...current, expectedCheckpointId: current.checkpointId, clientRequestId: randomUUID(),
  }, t1.receipt.executionId, 'reroll');
  assert.equal(rerolled.receipt.replacesCheckpointId, t1CheckpointBeforeReroll);
  assert.notEqual(rerolled.snapshot.checkpointId, t1CheckpointBeforeReroll);
  current = rerolled.snapshot;

  // Negative checks during Turn 1:
  //  - Auto-continue before reading completes -> rejected!
  await assert.rejects(ledger.execute(req('respondScene', { kind: 'option', eventId, turn: 1, index: 0 })));
  //  - Advance cursor 0 -> ok; duplicate cursor 0 -> rejected!
  await exec('readScene', { type: 'advance', eventId, turn: 1, cursor: 0 });
  await assert.rejects(ledger.execute(req('readScene', { type: 'advance', eventId, turn: 1, cursor: 0 })));
  //  - Reroll after readScene advanced checkpoint -> rejected (INVALID_ACTION)!
  await assert.rejects(ledger.replayExecution({
    ...current, expectedCheckpointId: current.checkpointId, clientRequestId: randomUUID(),
  }, rerolled.receipt.executionId, 'reroll'), err => err.code === 'INVALID_ACTION');

  await readAllLines(eventId, 1);

  // 4. Turn 2: free_text input -> GM agent lane (['gm', 'writer']), describePlayer records free_text, returns suggestClose=true!
  gmCalls = 0; writerCalls = 0;
  const freeText = '那只药箱上有什么好认的记号吗？';
  const t2 = await exec('respondScene', { kind: 'free_text', eventId, turn: 1, text: freeText });
  const t2Events = ledger.journal.events(t2.receipt.executionId);
  assert.deepEqual(t2Events.filter(e => e.kind === 'model_start').map(e => e.data.role), ['gm', 'writer']);
  assert.equal(t2.receipt.facts.zone.zoneTurn, 2);
  assert.equal(current.view.scene.suggestedClose, true, 'Expected non-intrusive suggestClose hint');
  const t2Floor = db.prepare('SELECT presentation FROM floors WHERE id=?').get(t2.receipt.floorId);
  const t2Pres = JSON.parse(t2Floor.presentation);
  assert.equal(t2Pres.display.text, freeText);
  assert.equal(t2Pres.display.playerOrigin.method, 'free_text');
  // Stale turn=1 option rejected after advancing to Turn 2!
  await assert.rejects(ledger.execute(req('respondScene', { kind: 'option', eventId, turn: 1, index: 0 })));
  await readAllLines(eventId, 2);

  // Also test commission rule-check option (`check: true`) routes through GM agent (on a fork) before continuing main line!
  const postT2Slot = slot('save', '2', null);
  slot('load', '2', postT2Slot.version, { fork: true });
  const checkedOpt = await exec('respondScene', { kind: 'option', eventId, turn: 2, index: 0, check: true });
  const checkedRoles = ledger.journal.events(checkedOpt.receipt.executionId)
    .filter(e => e.kind === 'model_start').map(e => e.data.role);
  assert.deepEqual(checkedRoles, ['gm', 'writer'], 'Commission/rule check continuation must route through GM');

  // Return to Turn-2 fork and refuse suggestClose: continue Turn 3 via deterministic option -> direct_writer (0 GM calls)!
  slot('load', '2', postT2Slot.version, { fork: true });
  gmCalls = 0; writerCalls = 0;
  const t3 = await exec('respondScene', { kind: 'option', eventId, turn: 2, index: 0 });
  const t3Events = ledger.journal.events(t3.receipt.executionId);
  assert.deepEqual(t3Events.filter(e => e.kind === 'model_start').map(e => e.data.role), ['writer']);
  assert.equal(gmCalls, 0, 'Elastic serial direct_writer must make ZERO GM calls');
  assert.equal(writerCalls, 1);
  assert.equal(t3.receipt.facts.zone.zoneTurn, 3);
  const t3Floor = db.prepare('SELECT presentation FROM floors WHERE id=?').get(t3.receipt.floorId);
  assert.equal(JSON.parse(t3Floor.presentation).display.playerOrigin.method, 'option');
  // Verify Writer history on Turn 3 included prior lines & free_text, NEVER unchosen choices!
  const t3WriterReq = t3Events.find(e => e.kind === 'writer_request').data;
  const t3Prompt = t3WriterReq.messages.map(m => m.content).join('\n');
  assert.ok(t3Prompt.includes(freeText));
  assert.ok(!t3Prompt.includes('说说自己的顾虑'), 'Unchosen suggestion must never enter Writer history');
  assert.ok(!t3Prompt.includes('问问为什么不要里面的药'), 'Unchosen suggestion must never enter Writer history');

  // 5. Partial-read exclusion test (反例：未读内容进入回忆):
  //    On a fork, read ONLY line 0 of Turn 3 (leave lines 1 & 2 unread!), then leaveScene!
  const beforeT3ReadSlot = slot('save', '3', null);
  await exec('readScene', { type: 'advance', eventId, turn: 3, cursor: 0 });
  const partialLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate' });
  assert.equal(partialLeave.receipt.facts.zone.phase, 'leave');
  assert.equal(partialLeave.receipt.facts.zone.zoneTurn, 4);
  assert.equal(partialLeave.receipt.facts.closes, partialLeave.receipt.result.decisionId);
  assert.equal(current.activeZone, null);
  const partialState = ledger.readCheckpoint(current.checkpointId);
  assert.equal(partialState.settlement.readTurns[2].lines.length, 1);
  const unreadLineText = '暮色落在广场石阶上';
  assert.ok(!JSON.stringify(partialState.settlement.readTurns).includes(unreadLineText), 'Unread line leaked into settlement readTurns');
  const partialRecord = unpack(partialState.game);
  assert.ok(!JSON.stringify(partialRecord.airpDirector.memories).includes(unreadLineText), 'Unread line leaked into D5 memories');
  const partialEntry = current.view.queries.memoryJournal.entries.find(e => e.title === '旧药箱的搭扣');
  const partialReplay = ledger.readReplay(current, current.checkpointId, partialEntry.id);
  assert.ok(!JSON.stringify(partialReplay).includes(unreadLineText), 'Unread line leaked into Memory Journal replay');

  //    Unauthorized pending test: mount/reload after unauthorized leaveScene MUST trigger ZERO GM calls!
  gmCalls = 0; writerCalls = 0;
  assert.equal(app.agent.pending(partialState), undefined);
  current = ledger.mount('scene-2d', 'remount-unauth');
  await waitIdle(ledger);
  assert.equal(gmCalls, 0, 'Unauthorized pending settlement must NOT auto-schedule GM on mount');
  //    Waiting for join blocks conflicting actions!
  await assert.rejects(ledger.execute(req('play', { type: 'advance-phase' })));
  await assert.rejects(ledger.execute(req('planDay', {})));
  await assert.rejects(ledger.execute(req('enterScene', { eventId, locationId: 'plaza' })));

  // 6. Full 3-turn read -> test BOTH arrival orders, failure+retry, program-only, half-settled fork, and ALL negative settlement rules!
  slot('load', '3', beforeT3ReadSlot.version, { fork: true });
  await readAllLines(eventId, 3);
  const full3TurnsSlot = slot('save', '4', null);

  // 6A. Player-first arrival order (leave unauth -> confirm -> host auto-schedules GM -> joined!)
  const pfLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate' });
  const pfDecisionId = pfLeave.receipt.result.decisionId;
  gmCalls = 0;
  const pfConfirm = await exec('confirmSceneSettlement', { decisionId: pfDecisionId });
  assert.equal(pfConfirm.receipt.facts.settlement.side, 'confirm');
  assert.equal(pfConfirm.receipt.facts.settlement.pending, true);
  // Duplicate confirm rejected!
  await assert.rejects(ledger.execute(req('confirmSceneSettlement', { decisionId: pfDecisionId })));
  await waitIdle(ledger);
  assert.equal(gmCalls, 1, 'Expected exactly 1 GM settlement call after player confirmation');
  current = ledger.view('scene-2d');
  assert.equal(current.view.pendingSettlement, undefined);
  const pfEpisodes = ledger.inspectRun(current, current.checkpointId).episodes;
  assert.equal(pfEpisodes.length, 2, 'Expected 2 episodes covering turns 1..4');
  assert.equal(pfEpisodes[0].startTurn, 3); // inspectMemories orders startTurn DESC
  assert.equal(pfEpisodes[0].endTurn, 4);
  assert.equal(pfEpisodes[1].startTurn, 1);
  assert.equal(pfEpisodes[1].endTurn, 2);
  const pfRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  assert.equal(pfRecord.airpDirector.stageSettlement.affinity.find(a => a.actorId === 'elora').value, 1);
  const pfJournalEntry = current.view.queries.memoryJournal.entries.find(e => e.title === '旧药箱的搭扣');
  assert.equal(pfJournalEntry.sceneEpisodes.length, 2);
  assert.deepEqual(pfJournalEntry.sceneEpisodes.map(e => e.sourceEpisodeId), ['offer-inquiry', 'offer-close']);
  // Replay costs ZERO model calls and ZERO business commits!
  const beforeReplayCp = current.checkpointId;
  gmCalls = 0; writerCalls = 0;
  const fullReplay = ledger.readReplay(current, current.checkpointId, pfJournalEntry.id);
  assert.equal(ledger.view('scene-2d').checkpointId, beforeReplayCp);
  assert.equal(gmCalls, 0);
  assert.equal(writerCalls, 0);
  assert.ok(JSON.stringify(fullReplay).includes(freeText));
  assert.ok(JSON.stringify(fullReplay).includes('那就拜托你留意那只黄铜搭扣的空药箱了'));

  // 6B. GM-first arrival order + half-settled save/SQLite restart/fork!
  slot('load', '4', full3TurnsSlot.version, { fork: true });
  gmCalls = 0;
  const gfLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate', authorizeSettlement: true });
  const gfDecisionId = gfLeave.receipt.result.decisionId;
  await waitIdle(ledger);
  assert.equal(gmCalls, 1, 'Expected GM to auto-submit when player explicitly authorized at leaveScene');
  current = ledger.view('scene-2d');
  assert.equal(current.view.pendingSettlement.gmSubmitted, true);
  assert.equal(current.view.pendingSettlement.playerConfirmed, false);
  assert.ok(current.view.pendingSettlement.preview.episodes.length === 2);
  // Affinity MUST NOT be applied before player confirmation!
  const halfRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  assert.equal(halfRecord.airpDirector.stageSettlement, undefined);

  // Save half-settled state, close SQLite, reopen, remount -> ZERO duplicate GM calls!
  const halfSlot = slot('save', '5', null);
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release, makeRunner({ useZoneTools: true }));
  gmCalls = 0;
  current = ledger.mount('scene-2d', 'after-half-restart');
  await waitIdle(ledger);
  assert.equal(gmCalls, 0, 'Remounting GM-submitted half-settled state must NOT call GM again');
  assert.equal(current.view.pendingSettlement.gmSubmitted, true);

  // Fork A from half-settled: player confirms -> joined & applied once!
  slot('load', '5', halfSlot.version, { fork: true });
  const gfConfirm = await exec('confirmSceneSettlement', { decisionId: gfDecisionId });
  assert.equal(gfConfirm.receipt.facts.settlement.side, 'confirm');
  assert.equal(gfConfirm.receipt.facts.settlement.pending, false);
  assert.equal(current.view.pendingSettlement, undefined);
  assert.equal(unpack(ledger.readCheckpoint(current.checkpointId).game).airpDirector.stageSettlement.affinity[0].value, 1);
  assert.equal(ledger.inspectRun(current, current.checkpointId).episodes.length, 2);

  // Fork B from half-settled: player overrides with program-only fallback -> 0 model calls, affinity stays 0!
  slot('load', '5', halfSlot.version, { fork: true });
  gmCalls = 0;
  const localOut = await exec('localSceneSettlement', { decisionId: gfDecisionId });
  assert.equal(localOut.receipt.facts.settlement.side, 'local');
  assert.equal(localOut.receipt.facts.settlement.pending, false);
  assert.equal(gmCalls, 0);
  assert.equal(unpack(ledger.readCheckpoint(current.checkpointId).game).airpDirector.stageSettlement.affinity.length, 0);
  assert.equal(ledger.inspectRun(current, current.checkpointId).episodes.length, 1);

  // 6C. Settlement failure + retry recovery!
  slot('load', '4', full3TurnsSlot.version, { fork: true });
  failSettlementOnce = true;
  const failLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate', authorizeSettlement: true });
  const failDecisionId = failLeave.receipt.result.decisionId;
  await waitIdle(ledger);
  const failure = ledger.pendingFailure(current);
  assert.ok(failure && failure.decisionId === failDecisionId && failure.executionId, 'Expected recorded pending settlement failure');
  // Retry failed background settlement via host replayExecution -> succeeds!
  await ledger.replayExecution({
    ...current, expectedCheckpointId: current.checkpointId, clientRequestId: randomUUID(),
  }, failure.executionId, 'retry');
  await waitIdle(ledger);
  current = ledger.view('scene-2d');
  assert.equal(current.view.pendingSettlement.gmSubmitted, true);
  await exec('confirmSceneSettlement', { decisionId: failDecisionId });
  assert.equal(current.view.pendingSettlement, undefined);

  // 7. Comprehensive settlement & episode validation negative tests (ALL must reject!):
  const baseValid = samples.gm['settle:4'].input;
  const badSettlements = [
    ['fabricated-quote', {
      ...baseValid,
      episodes: [
        { ...baseValid.episodes[0], quote: '这是一句根本没有出现过的虚构台词' },
        baseValid.episodes[1],
      ],
    }],
    ['missing-turn', {
      ...baseValid,
      episodes: [
        { ...baseValid.episodes[0], startTurn: 1, endTurn: 1 },
        { ...baseValid.episodes[1], startTurn: 3, endTurn: 4 },
      ],
    }],
    ['overlapping-turns', {
      ...baseValid,
      episodes: [
        { ...baseValid.episodes[0], startTurn: 1, endTurn: 3 },
        { ...baseValid.episodes[1], startTurn: 3, endTurn: 4 },
      ],
    }],
    ['gm-only-touch-path', {
      ...baseValid,
      episodes: [
        { ...baseValid.episodes[0], touch: ['/gm/daily_budget'] },
        baseValid.episodes[1],
      ],
    }],
    ['unknown-touch-path', {
      ...baseValid,
      episodes: [
        { ...baseValid.episodes[0], touch: ['/no/such/path'] },
        baseValid.episodes[1],
      ],
    }],
    ['absent-actor-grant', {
      ...baseValid,
      affinity: [{
        grantId: 'affinity:marietta',
        gradeId: 'closer',
        reason: '越权评估缺席角色好感',
        basisIds: ['turn:3:line:1', 'decision:leave'],
      }],
    }],
    ['duplicate-actor-affinity', {
      ...baseValid,
      affinity: [
        baseValid.affinity[0],
        { ...baseValid.affinity[0], reason: '同一次结算重复评估艾洛拉' },
      ],
    }],
    ['widened-knownBy', {
      ...baseValid,
      memoryPoints: [{
        kind: 'claim',
        text: '艾洛拉说了药箱的事。',
        speakerId: 'elora',
        knownBy: ['kael', 'elora', 'marietta'],
        basisIds: ['turn:3:line:1', 'decision:leave'],
      }],
    }],
    ['unknown-basisId', {
      ...baseValid,
      affinity: [{
        ...baseValid.affinity[0],
        basisIds: ['turn:99:line:0'],
      }],
    }],
  ];
  for (const [label, badInput] of badSettlements) {
    slot('load', '4', full3TurnsSlot.version, { fork: true });
    customSettleInput = badInput;
    const badLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate', authorizeSettlement: true });
    await waitIdle(ledger);
    const err = ledger.pendingFailure(current);
    assert.ok(err && err.decisionId === badLeave.receipt.result.decisionId, `Expected bad settlement "${label}" to be rejected`);
    assert.equal(ledger.view('scene-2d').view.pendingSettlement.gmSubmitted, false, `Bad settlement "${label}" must not stage`);
  }
  customSettleInput = null;

  // Wrong-branch / stale decisionId check:
  await assert.rejects(ledger.execute(req('confirmSceneSettlement', { decisionId: pfDecisionId })));

  // 7B. Cross-scene shared event affinity budget cap (eventAbsLimit = 2 per actor per event):
  //     Use a real D5-committed free card for Elora at plaza with offerPhases=16 (reachable on Day 1/2/3 dusk!).
  //     Scene 1 (Day 1 dusk, defer) -> +1 (total 1)
  //     Scene 2 (Day 2 dusk, defer) -> +1 (total 2, budget exhausted!)
  //     Scene 3 (Day 3 dusk, accept) -> attempting +1 (total 3 > 2) MUST be rejected; 0-affinity succeeds!
  const { directorHash } = await load('game-core/session/airp-director-rules');
  const capCard = {
    version: 1, id: 'free.elora.bandage-stock', title: '药房的绷带清点', tier: 'ripple', form: 'vignette',
    giverId: 'elora', actorIds: ['elora'], locationId: 'elora',
    themeKey: 'theme.elora.bandage-stock', themeDescription: '清点常备药箱与绷带余量',
    objectIds: [], synopsis: '艾洛拉在房间清点绷带余量，顺便和你商量补给。', motivation: '确认常备药箱余量',
    load: 'light', volatility: 'inert', offerPhases: 8, repeat: 'once',
    choices: [{ id: 'participate', label: '帮她一起清点', intent: '一起清点药箱绷带' }], actions: [],
    scenes: { offer: '提出清点绷带', acceptance: '回应', result: '收尾', declined: '婉拒' }, aftermath: null,
  };
  const capProposal = {
    version: 1, day: 1, reason: '测试同事件跨幕好感上限',
    focus: null,
    entries: [{ id: 'cap-entry', fromPhase: 0, throughPhase: 0, basisIds: ['opening:return'], source: { kind: 'free', card: capCard } }],
  };
  const capReview = {
    version: 1, planHash: directorHash(capProposal),
    decisions: [{ entryId: 'cap-entry', verdict: 'new', matchedSourceIds: [], reason: '新自由轻事件' }],
  };
  let capMode = false;
  const capLedger = new Ledger(db, app, info.release, mockModels(async args => {
    const { event } = currentTask(args);
    if (event.action === 'planDay') return ask('propose_day_plan', { proposal: capProposal, review: capReview });
    if (event.action === 'openScene') return ask('run_writer', samples.gm['ripple.elora.old-medicine-case'].input);
    if (event.action === 'submitSceneSettlement') {
      return ask('settle_scene', capMode ? { ...samples.gm['settle:2'].input, affinity: [] } : samples.gm['settle:2'].input);
    }
    throw Error(`Unexpected action in capLedger: ${event.action}`);
  }, async () => response([{ type: 'text', text: samples.writer['abyssa-r8'] }])));
  let capCur = capLedger.mount('scene-2d-cap', 'cap-mount');
  const capReq = (action, payload) => ({
    mountId: capCur.mountId, sessionId: capCur.sessionId, branchId: capCur.branchId,
    mountEpoch: capCur.mountEpoch, expectedCheckpointId: capCur.checkpointId,
    action, payload, clientRequestId: randomUUID(),
  });
  const capExec = async (action, payload) => {
    const out = await capLedger.execute(capReq(action, payload));
    assert.equal(out.receipt.result.ok, true, JSON.stringify([action, out.receipt.result]));
    capCur = out.snapshot;
    return out;
  };
  await capExec('start', { startAt: 'hub', playerName: '旅人' });
  await capExec('planDay', {});
  const capEventId = capCur.view.mansion.entrances[0].eventId;
  const capAdvance = async () => {
    for (let step = 0; step < 6; step++) {
      const found = capCur.view.mansion.entrances.find(e => e.eventId === capEventId && e.canOpenOffer);
      if (found) return found;
      await capExec('play', { type: 'advance-phase' });
    }
    throw Error('Expected cap event entrance to reopen');
  };
  const capReadAll = async () => {
    const total = capCur.view.scene.currentTurn.lines.length;
    for (let c = 0; c < total; c++) await capExec('readScene', { type: 'advance', eventId: capEventId, turn: 1, cursor: c });
  };
  const runCapDefer = async () => {
    const ent = await capAdvance();
    await capExec('enterScene', { eventId: capEventId, locationId: ent.locationId });
    await capExec('openScene', { eventId: capEventId });
    await capReadAll();
    const out = await capExec('leaveScene', { decision: 'defer', eventId: capEventId, authorizeSettlement: true });
    await waitIdle(capLedger);
    capCur = capLedger.view('scene-2d-cap');
    assert.equal(capCur.view.pendingSettlement.gmSubmitted, true);
    await capExec('confirmSceneSettlement', { decisionId: out.receipt.result.decisionId });
    return unpack(capLedger.readCheckpoint(capCur.checkpointId).game)
      .airpDirector.stageSettlement.affinity.find(a => a.actorId === 'elora').value;
  };
  assert.equal(await runCapDefer(), 1, '1st scene on event should grant +1 affinity');
  await capExec('play', { type: 'advance-phase' });
  assert.equal(await runCapDefer(), 2, '2nd scene on same event should reach cap 2');
  await capExec('play', { type: 'advance-phase' });
  const thirdEnt = await capAdvance();
  await capExec('enterScene', { eventId: capEventId, locationId: thirdEnt.locationId });
  await capExec('openScene', { eventId: capEventId });
  await capReadAll();
  const overCapLeave = await capExec('leaveScene', { decision: 'accept', eventId: capEventId, choiceId: 'participate', authorizeSettlement: true });
  await waitIdle(capLedger);
  const overCapErr = capLedger.pendingFailure(capCur);
  assert.ok(overCapErr && overCapErr.decisionId === overCapLeave.receipt.result.decisionId,
    '3rd affinity +1 on same event must be rejected when eventAbsLimit=2 is exhausted');
  capMode = true;
  await capLedger.replayExecution({
    ...capCur, expectedCheckpointId: capCur.checkpointId, clientRequestId: randomUUID(),
  }, overCapErr.executionId, 'retry');
  await waitIdle(capLedger);
  capCur = capLedger.view('scene-2d-cap');
  assert.equal(capCur.view.pendingSettlement.gmSubmitted, true);
  await capExec('confirmSceneSettlement', { decisionId: overCapLeave.receipt.result.decisionId });
  assert.equal(
    unpack(capLedger.readCheckpoint(capCur.checkpointId).game).airpDirector.stageSettlement.affinity.find(a => a.actorId === 'elora').value,
    2,
    'Affinity must remain capped at eventAbsLimit=2 across scenes',
  );

  // 8. Early measurement of multi-turn checkpoint size & cold folio/load latency (against 8 MiB D5 pool & 12s folio timeout):
  slot('load', '4', full3TurnsSlot.version, { fork: true });
  const mLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate', authorizeSettlement: true });
  await waitIdle(ledger);
  current = ledger.view('scene-2d');
  await exec('confirmSceneSettlement', { decisionId: mLeave.receipt.result.decisionId });

  const sizes = db.prepare(`SELECT count(*) AS checkpoints,
    sum(length(CAST(stateJson AS blob))) AS totalBytes,
    max(length(CAST(stateJson AS blob))) AS maxBytes
    FROM checkpoints WHERE sessionId='scene-2d'`).get();
  const dbStat = await stat(file);
  const entryUrl = pathToFileURL(resolve('dist-koma/abyssa.koma-app/server/index.mjs'));
  const fresh = await import(entryUrl.href + '?scene-2d-cold');
  const cold = new Ledger(db, fresh.extension, info.release);
  const t0 = performance.now();
  const folio = cold.readFolio('scene-2d');
  const coldFolioMs = performance.now() - t0;
  const t1Load = performance.now();
  const loaded = cold.folio({
    ...current, type: 'ui.folio', requestId: randomUUID(), expectedCheckpointId: current.checkpointId,
    operation: 'load', slot: '5', version: folio.slots.find(s => s.id === '5').version, fork: true,
  });
  const coldLoadMs = performance.now() - t1Load;
  assert.ok(loaded.snapshot.view.pendingSettlement.gmSubmitted);
  assert.ok(sizes.maxBytes < 8 * 1024 * 1024, 'Single checkpoint must stay well below 8 MiB');
  assert.ok(coldFolioMs < 12_000 && coldLoadMs < 12_000, 'Cold folio & load must stay well below 12s timeout');
  console.log('Stage 2D multi-turn & settlement capacity metrics:', {
    checkpoints: sizes.checkpoints,
    maxCheckpointBytes: sizes.maxBytes,
    totalStateJsonBytes: sizes.totalBytes,
    sqliteFileBytes: dbStat.size,
    coldFolioMs: Math.round(coldFolioMs),
    coldLoadMs: Math.round(coldLoadMs),
  });
  console.log('Stage 2D activeZone, dual serial, GM tools, reroll/fork, partial-read isolation, two-sided settlement & all negative checks passed');
  db.close();
}
