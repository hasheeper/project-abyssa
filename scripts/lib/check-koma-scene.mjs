import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function waitIdle(ledger, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (ledger.busy && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 15));
  }
  assert.equal(ledger.busy, false, 'Timed out waiting for background ledger settlement');
}

export async function checkScene(ctx) {
  const { directory, file, loadApp, database, Ledger, sampleModels, mockModels, currentTask, response, load } = ctx;
  const { unpack, pack } = await load('koma-app/checkpoint');

  const copy = resolve(directory, 'isolated-scene-2d.koma-app');
  await cp(resolve('dist-koma/abyssa.koma-app'), copy, { recursive: true });
  const { extension: app, samples, info, inspector } = await loadApp(copy, { dataDir: directory });
  assert.equal(info.minStageVersion, '0.6.0');
  assert.equal(inspector.speakers.kororo, '柯萝萝');
  assert.ok(inspector.stream.actions.includes('planDay'));
  assert.equal(inspector.tools.settle_scene, '提交场后整理');
  assert.equal(inspector.tools.query_memories, '检索往事');
  assert.equal(inspector.tools.read_lore, '查阅世界书');
  const deliveries = () => ledger.history('scene-2d').map(f => f.presentation.delivery).filter(d => d?.scope.kind === 'zone');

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
  let nextWriter;
  const verifyRequests = [];
  let customSettleInput = null;
  let nextDayPlan;
  const ask = (toolName, input) => response([{
    type: 'tool-call', toolName, toolCallId: randomUUID(), input: JSON.stringify(input),
  }]);

  function makeRunner(options = {}) {
    return mockModels(async args => {
      gmCalls++;
      if (JSON.stringify(args.prompt).includes('只读查证。')) {
        verifyRequests.push(JSON.stringify(args.prompt));
        return response([{type: 'text', text: '{"status":"unknown","sources":[]}'}]);
      }
      const { event, loreCandidates, allowed, context } = currentTask(args);
      const toolsDone = args.prompt
        .slice(args.prompt.findLastIndex(m => m.role === 'user') + 1)
        .flatMap(m => m.role === 'tool' ? m.content.map(c => c.toolName) : []);
      if (['planDay','openScene','respondScene'].includes(event.action)) {
        assert.ok(allowed.includes('query_memories') && allowed.includes('read_lore'));
      }
      if (event.action === 'planDay') {
        if (nextDayPlan) return ask('propose_day_plan', nextDayPlan);
        const day = event.payload?.day ?? 1;
        const sample = samples.gm[`plan-day:${day}`] ?? samples.gm['plan-day:1'];
        if (options.testCorrection) {
          if (toolsDone.length === 0) return ask('query_memories', {knownBy:['elora']});
          if (toolsDone.length === 1) return ask('read_lore', {bookId:'abyssa-reference', entryIds:['court-archive']});
          if (toolsDone.length === 2) return ask('inspect_state', {prefix:'/gm/'});
          if (toolsDone.length === 3) {
            const invalid = structuredClone(sample.input);
            invalid.proposal.entries[0].source.card.objectIds = [];
            return ask(sample.tool, invalid);
          }
          assert.match(JSON.stringify(args.prompt.at(-1)), /director.objects/);
        }
        return ask(sample.tool, sample.input);
      }
      if (event.action === 'openScene') {
        if (context.scene.form === 'liaison' && context.scene.role === 'offer') {
          if (!toolsDone.length) return ask('add_zone_note', {text:'艾洛拉悄悄理平药包的折角。'});
          if (toolsDone.length === 1) return ask('activate_lore_entry', {bookId:'abyssa-core',entryId:'R01'});
        }
        if (options.useZoneTools && !toolsDone.includes('query_memories')) {
          return ask('query_memories', {knownBy:['elora'], query:'药箱'});
        }
        if (options.useZoneTools && !toolsDone.includes('read_lore')) {
          return ask('read_lore', {bookId:'abyssa-core', entryIds:['elora-past']});
        }
        if (options.useZoneTools && !toolsDone.includes('inspect_state')) {
          return ask('inspect_state', {paths:['/relations/elora']});
        }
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
        return ask(sample.tool, { ...sample.input, brief: {
          blueprint: {
            angle: '艾洛拉收拢药布袋时松开的绷带。',
            dynamics: '艾洛拉想托付旧药箱却不勉强，由玩家自主决定。',
            guard: '导演私稿不可见：避开空泛套话与工具人跑腿开场。',
          },
          focus: '确认玩家是否听清', direction: '面前有一卷松开的绷带', tone: '柔和',
          truth: {
            premise: '空药箱锁扣略松，但木格仍干燥完好。',
            hiddenAgenda: '艾洛拉想用分格保住易碎药瓶，怕添麻烦才说得轻描淡写。',
            visibleTell: '她收药布袋时特意把最轻的一只玻璃瓶垫在最上层。',
            revealRule: '玩家点破易碎药瓶的顾虑时，她会不好意思地承认，但仍把决定权留给玩家。',
          },
        } });
      }
      if (event.action === 'respondScene') {
        const isFree = event.payload?.kind === 'free_text';
        assert.equal(context.scene.sceneTruth?.premise, '空药箱锁扣略松，但木格仍干燥完好。', 'GM respondScene must see persisted sceneTruth');
        const sample = samples.gm[isFree ? 'ripple.elora.old-medicine-case:free_text' : 'ripple.elora.old-medicine-case:check'];
        return ask(sample.tool, isFree ? {
          ...sample.input,
          brief: { ...sample.input.brief, truthUpdate: '玩家主动问起药瓶分格，艾洛拉顺势说清了原委。' },
        } : sample.input);
      }
      if (event.action === 'submitSceneSettlement') {
        if (failSettlementOnce) {
          failSettlementOnce = false;
          throw Error('Simulated transient GM failure during settlement');
        }
        const taskCtx = currentTask(args).context;
        assert.equal(taskCtx?.settlement?.sceneTruth?.premise, '空药箱锁扣略松，但木格仍干燥完好。', 'Settlement GM must see sceneTruth for fact/claim separation');
        if (customSettleInput) return ask('settle_scene', customSettleInput);
        const turns = taskCtx?.settlement?.totalZoneTurns ?? taskCtx?.totalZoneTurns ?? 2;
        const sample = samples.gm[`settle:${turns}`] ?? samples.gm.submitSceneSettlement;
        return ask(sample.tool, sample.input);
      }
      throw Error(`Unexpected GM action in 2D test: ${event.action}`);
    }, async args => {
      writerCalls++;
      if (nextWriter) {
        const next = nextWriter;
        nextWriter = undefined;
        return next();
      }
      if (options.failWriter) throw Error('Simulated Writer failure');
      const prompt = JSON.stringify(args.prompt);
      if (prompt.includes('<depth_anchor>本轮指定 continue')) {
        assert.ok(prompt.includes('空药箱锁扣略松，但木格仍干燥完好。'), 'direct_writer continue turn must inherit persisted sceneTruth');
        return response([{ type: 'text', text: samples.writer['abyssa-r8:continue'] }]);
      }
      if (prompt.includes('<depth_anchor>本轮指定 free_text')) {
        assert.ok(prompt.includes('玩家主动问起药瓶分格，艾洛拉顺势说清了原委。'), 'free_text turn must receive GM truthUpdate');
        return response([{ type: 'text', text: samples.writer['abyssa-r8:free_text'] }]);
      }
      return response([{ type: 'text', text: samples.writer['abyssa-r8'] }]);
    });
  }

  let ledger = new Ledger(db, app, info.release, makeRunner({ useZoneTools: true, testCorrection: true }));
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
  const plan = await exec('planDay', {});
  const planResults = ledger.journal.events(plan.receipt.executionId).filter(e => e.kind === 'tool_result').map(e => e.data);
  assert.deepEqual(planResults.map(r => r.name),
    ['query_memories','read_lore','inspect_state','propose_day_plan','propose_day_plan']);
  assert.match(planResults[1].value.items[0].body, /渊潮考/);
  assert.ok(planResults[3].rejected && planResults[4].value.accepted);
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
  assert.deepEqual(t1Tools, ['query_memories','read_lore','inspect_state','add_zone_note','activate_lore_entry','curate_scene_context','run_writer']);
  const lookup = t1Events.find(e => e.kind === 'tool_result' && e.data.name === 'read_lore').data.value;
  assert.match(lookup.items[0].body, /流民聚落/);
  assert.deepEqual(lookup.items[0].knownBy, ['elora']);
  const t1WriterReq = t1Events.find(e => e.kind === 'writer_request').data;
  const t1Prompt = t1WriterReq.messages.map(m => m.content).join('\n');
  assert.deepEqual(t1WriterReq.historyRecall.audience, ['elora']);
  assert.ok(t1Prompt.includes('面前有一卷松开的绷带'));
  assert.ok(t1Prompt.includes('【本场微真相与明线索') && t1Prompt.includes('她收药布袋时特意把最轻的一只玻璃瓶垫在最上层。'), 'Expected sceneTruth + visibleTell in Turn 1 Writer prompt');
  assert.equal('truth' in current.view.scene, false, 'Player scene view must never expose hidden sceneTruth');
  assert.doesNotMatch(t1Prompt, /流民聚落|渊潮考/);
  assert.ok(!JSON.stringify(t1WriterReq).includes('导演私稿不可见'));
  assert.ok(t1Prompt.includes('傍晚微风拂过小广场'), 'Expected add_zone_note injection in Writer prompt');
  assert.ok(t1Prompt.includes('留意艾洛拉的托付态度'), 'Expected curate_scene_context emphasize hint in Writer foreground');
  assert.ok(t1Prompt.includes('将毛毯交还给艾比希斯'), 'Expected opening:return memory to reach Writer visible_state');
  assert.ok(t1WriterReq.loreBooks[0].entries.some(e => e.id === 'R01' && e.active), 'Expected activate_lore_entry R01 active');
  // Verify projectPerformance stripped unchosen choices in gm_turns, and contextDelta did NOT re-send static cast/guide!
  const gmTurnRow = db.prepare('SELECT turn FROM gm_turns WHERE checkpointId=?').get(current.checkpointId);
  const gmTurn = JSON.parse(gmTurnRow.turn);
  const gmPromptJson = JSON.parse(gmTurn.prompt);
  assert.ok(gmPromptJson.allowed.includes('read_record'), 'openScene must admit read_record');
  assert.ok(gmPromptJson.context.scene.relatedContext.knownMemories.some(m => m.id === 'opening:return'), 'GM openScene must see relatedContext.knownMemories');
  assert.equal(gmPromptJson.context.lore, undefined, 'contextDelta must NOT re-send unchanged static lore across actions');
  assert.equal(gmPromptJson.context.cast, undefined, 'contextDelta must NOT re-send unchanged static cast across actions');
  assert.equal(gmPromptJson.context.guide, undefined, 'contextDelta must NOT re-send unchanged static guide across actions');
  assert.ok(!(gmPromptJson.contextRemoved ?? []).some(p => p[0] === 'lore' || p[0] === 'cast' || p[0] === 'guide'), 'lore/cast/guide must never be removed across actions');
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

  // A read-only floor gap must not detach a failed/cancelled continuation from this zone.
  const readHead = current.checkpointId;
  const answer = () => req('respondScene', {kind: 'option', eventId, turn: 1, index: 0});
  const checkSource = id => {
    const trace = ledger.executionDetail(current, id).events[0].data;
    assert.equal(trace.zone.zoneId, zoneId);
    assert.equal(trace.expectedCheckpointId, readHead);
    assert.equal(ledger.view('scene-2d').checkpointId, readHead);
  };
  nextWriter = async () => { throw Error('Writer unavailable after read'); };
  const failed = await ledger.execute(answer()).catch(error => error);
  checkSource(failed.executionId);
  current = ledger.mount('scene-2d', 'reconnect-read');
  checkSource(failed.executionId);
  const ready = Promise.withResolvers();
  const release = Promise.withResolvers();
  nextWriter = async () => {
    ready.resolve();
    await release.promise;
    return response([{type:'text', text:samples.writer['abyssa-r8:continue']}]);
  };
  const pending = ledger.execute(answer());
  await Promise.race([ready.promise, pending]);
  const running = ledger.connection('scene-2d').progress.find(row => row.kind === 'running');
  assert.equal(ledger.cancel(current, running.executionId), true);
  release.resolve();
  await assert.rejects(pending);
  checkSource(running.executionId);
  const beforeRetry = slot('save', '6', null);
  const retried = await ledger.replayExecution(answer(), failed.executionId, 'retry');
  assert.equal(retried.snapshot.activeZone.zoneTurn, 2);
  current = retried.snapshot;
  slot('load', '6', beforeRetry.version, { fork: true });
  assert.equal(current.checkpointId, readHead);

  nextWriter = async () => response([{ type: 'text', text: '<planning>核实旧事</planning><ask_gm>曾见过旧药箱吗？</ask_gm>' }]);
  const verified = await exec('respondScene', { kind: 'free_text', eventId, turn: 1, text: '那只药箱上有什么好认的记号吗？' });
  const rewritten = ledger.journal.events(verified.receipt.executionId).filter(row => row.kind === 'writer_request');
  assert.equal(verifyRequests.length, 1);
  assert.ok(rewritten.length >= 2);
  assert.ok(JSON.stringify(rewritten.at(-1).data.messages).includes('查证结果'));
  for (const request of [...verifyRequests, ...rewritten.map(row => JSON.stringify(row.data.messages))]) {
    assert.ok(!request.includes('导演私稿不可见'));
    assert.doesNotMatch(request, /问问药箱的模样|先听她说完|说说自己的顾虑/);
  }
  for (const {data} of rewritten) {
    const history = data.entries.filter(e => e.marker === 'chat_history');
    assert.ok(!JSON.stringify(history).includes('说说自己的顾虑'));
    assert.match(data.messages.at(-1).content, /<depth_anchor>本轮指定 free_text[\s\S]*<\/planning>$/);
  }
  slot('load', '6', beforeRetry.version, { fork: true });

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
  assert.equal(t3Prompt.split(freeText).length, 2);
  for (const line of ['艾洛拉把最后一卷绷带塞进布袋', '箱盖边角有两枚发暗的黄铜搭扣']) {
    assert.equal(t3Prompt.split(line).length, 2, 'Each read paragraph must appear once');
  }
  assert.equal(t3Events.find(e => e.kind === 'tool_call').data.input.brief, null);
  assert.ok(!t3Prompt.includes('把当事人的具体请求说清楚'));
  assert.ok(!t3Prompt.includes('说说自己的顾虑'), 'Avoidance expires after one turn');
  assert.equal(t3Prompt.split('记下黄铜搭扣的特征').length, 2, 'Selected label is only input');
  const lastMessage = t3WriterReq.messages.at(-1).content;
  assert.doesNotMatch(t3Prompt, /问问为什么不要里面的药|再确认一下位置/);
  assert.ok(lastMessage.includes('上一幕结束时艾洛拉停留的神情为 smile（情绪未变时沿用此差分，有新变化再切换；旁白不标差分）。'));
  assert.ok(lastMessage.includes('<ask_gm>'), 'direct_writer must also enable <ask_gm> verification');
  assert.match(lastMessage, /<depth_anchor>本轮指定 continue[\s\S]*<\/planning>$/);
  const history = t3WriterReq.entries.filter(e => e.marker === 'chat_history');
  assert.ok(!JSON.stringify(history).includes('问问为什么不要里面的药'), 'Unchosen suggestion must never enter Writer history');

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
  const third = partialState.settlement.readTurns[2];
  const source = { zoneId: partialState.settlement.zoneId, floorId: third.floorId, turn: 3 };
  assert.equal(app.agent.readBlocks(partialState, source), 1);
  assert.equal(app.agent.readBlocks(partialState, { ...source, floorId: randomUUID() }), undefined);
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
  await assert.rejects(ledger.execute(req('planExpedition', {})));
  await assert.rejects(ledger.execute(req('play', {type:'start-expedition', routeId:'tide-reef.ordinary'})), /整理/);
  await assert.rejects(ledger.execute(req('enterScene', { eventId, locationId: 'plaza' })));

  // A partial archive retains the full audit page, but every model path uses the branch's cursor.
  await exec('localSceneSettlement', {decisionId: partialLeave.receipt.result.decisionId});
  const partialHead = current.checkpointId;
  const sealed = ledger.readCheckpoint(partialHead);
  const episodeId = ledger.recentEpisodes(current.sessionId)[0].episodeId;
  const readEvent = req('openScene', {eventId});
  const readMemory = ctx.workingMemory(db, partialHead, app.agent, readEvent);
  const audited = JSON.stringify(ledger.readEpisode(current.sessionId, episodeId));
  assert.ok(audited.includes(unreadLineText) && audited.includes('说说自己的顾虑'));
  const episode = readMemory.tools.read_episode.execute(sealed, {episodeId,includeRawTurns:true}, readEvent).value;
  const line = ctx.timeline.loadLine(db, partialHead, app.agent, sealed);
  const increments = readMemory.since(line, sealed);
  const gmHistory = ctx.timeline.replay(line, false);
  const checkRead = value => {
    const text = JSON.stringify(value);
    assert.ok(!text.includes(unreadLineText));
    assert.doesNotMatch(text, /说说自己的顾虑|问问为什么不要里面的药|再多聊几句近况/);
    assert.ok(text.includes('艾洛拉微微颔首'));
    assert.ok(text.includes('记下黄铜搭扣的特征'));
  };
  checkRead(episode);
  checkRead(increments);
  checkRead([...gmHistory,...increments]);
  assert.ok(JSON.stringify(gmHistory).includes('箱盖边角有两枚发暗的黄铜搭扣'));
  ledger.manageContext(current,partialHead,'start');
  await waitIdle(ledger);
  const {refs, baseline} = ctx.timeline.loadLine(db,partialHead);
  assert.equal(JSON.parse(baseline).context.lore.prequelChronicle, undefined);
  const hit = readMemory.tools.query_memories.execute(sealed, {knownBy:['elora']}, readEvent).value;
  assert.ok(hit.items.some(row => row.episodeId === episodeId));
  const lookupLines = (query, knownBy = ['elora']) =>
    readMemory.tools.query_memories.execute(sealed, {knownBy, query}, readEvent).value.items;
  const instruction = '里面的药请留在原地';
  const [original] = lookupLines(instruction);
  assert.equal(original.match.field, 'read');
  assert.equal(original.match.exact, true);
  assert.ok(original.match.excerpt.includes(instruction));
  assert.deepEqual(lookupLines(instruction, ['elora', 'kororo']), []);
  assert.ok(!JSON.stringify(lookupLines(unreadLineText)).includes(unreadLineText));
  assert.ok(lookupLines('找药箱').some(row => row.episodeId === episodeId && !row.match.exact));
  assert.ok(readMemory.search(sealed, [], '找药箱').some(row => row.episodeId === episodeId));
  const lore = readMemory.tools.read_lore.execute(sealed,
    {bookId:'abyssa-reference',entryIds:['court-archive']},readEvent,app.readLoreCatalog()).value;
  assert.match(lore.items[0].body, /渊潮考/);
  assert.ok(refs.some(ref => ref.episodeId === episodeId));
  const numbered = refs.map((_,index) => readMemory.tools.read_record.execute(sealed,{number:index+1},readEvent).value);
  checkRead(numbered);
  assert.deepEqual(numbered[refs.findIndex(ref => ref.episodeId === episodeId)],episode);

  // 6. Full 3-turn read -> test BOTH arrival orders, failure+retry, program-only, half-settled fork, and ALL negative settlement rules!
  slot('load', '3', beforeT3ReadSlot.version, { fork: true });
  const forkHead = current.checkpointId;
  const forkMemory = ctx.workingMemory(db, forkHead, app.agent, readEvent);
  assert.deepEqual(forkMemory.tools.query_memories.execute(ledger.readCheckpoint(forkHead),
    {knownBy:['elora']}, readEvent).value.items, []);
  assert.equal(forkMemory.tools.read_episode.execute(ledger.readCheckpoint(forkHead), {episodeId,includeRawTurns:true},readEvent).value.found, false);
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
  assert.equal(deliveries().length, 1);
  assert.equal(deliveries()[0].pending, false);
  assert.equal(deliveries()[0].anchors.length, 2);
  assert.ok(deliveries()[0].changes.some(c => c.path === '/relations/elora'));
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

  const archivedSlot = slot('save', '7', null);
  const archivedState = ledger.readCheckpoint(current.checkpointId);
  assert.deepEqual(app.agent.legacyKnownBy(archivedState, {zoneId, startTurn: 1, endTurn: 2}), ['elora']);
  assert.equal(app.agent.readBlocks(archivedState, source), 3);
  assert.equal(app.agent.readBlocks(archivedState, {...source, zoneId: randomUUID()}), undefined);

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
  assert.equal(deliveries().length, 1);
  const pendingDelivery = deliveries()[0];
  assert.equal(pendingDelivery.pending, true);
  assert.deepEqual(pendingDelivery.changes, []);
  assert.equal(pendingDelivery.scope.zoneId, gfLeave.receipt.facts.zone.zoneId);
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
  assert.equal(gfConfirm.receipt.facts.settlement.sourceFloorId, pendingDelivery.floorId);
  assert.equal(deliveries().length, 1);
  assert.equal(deliveries()[0].floorId, pendingDelivery.floorId);
  assert.equal(deliveries()[0].anchors.length, 2);
  assert.equal(deliveries()[0].checkpointId, current.checkpointId);
  assert.equal(gfConfirm.receipt.facts.settlement.pending, false);
  assert.equal(current.view.pendingSettlement, undefined);
  assert.equal(unpack(ledger.readCheckpoint(current.checkpointId).game).airpDirector.stageSettlement.affinity[0].value, 1);
  assert.equal(ledger.inspectRun(current, current.checkpointId).episodes.length, 2);

  // Fork B from half-settled: player overrides with program-only fallback -> 0 model calls, affinity stays 0!
  slot('load', '5', halfSlot.version, { fork: true });
  gmCalls = 0;
  const localOut = await exec('localSceneSettlement', { decisionId: gfDecisionId });
  assert.equal(localOut.receipt.facts.settlement.side, 'local');
  assert.equal(deliveries().length, 1);
  assert.equal(deliveries()[0].floorId, localOut.receipt.floorId);
  assert.equal(deliveries()[0].anchors.length, 1);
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
  const proposalState = ledger.readCheckpoint(gfLeave.receipt.checkpointId);
  const { buildProgramOnlySettlement } = await load('koma-app/settlement');
  const longTitle = '很长的事件标题'.repeat(9);
  const local = buildProgramOnlySettlement(halfRecord, { ...proposalState.settlement, title: longTitle }, []);
  assert.ok(Array.from(local.episodes[0].digest).length <= 25);
  assert.ok(local.episodes[0].summary.includes(longTitle));
  const proposalEvent = { clientRequestId: randomUUID(), action: 'submitSceneSettlement', payload: { decisionId: gfDecisionId } };
  const testProposal = input => app.agent.tools.settle_scene.execute(proposalState, input, proposalEvent, app.readLoreCatalog());
  const digestProposal = digest => ({ ...baseValid, episodes: [{ ...baseValid.episodes[0], digest }, baseValid.episodes[1]] });
  assert.ok(testProposal(digestProposal('🌙'.repeat(25))).mutation);
  for (const digest of ['  ', '🌙'.repeat(26)]) {
    assert.equal(testProposal(digestProposal(digest)).rejected.path, 'episodes[0].digest');
  }
  const split = { ...digestProposal('字'.repeat(26)), memoryPoints: [
    { ...baseValid.memoryPoints[0], basisIds: ['turn:3:line:1'] },
    { ...baseValid.memoryPoints[0], kind: 'fact', speakerId: null, basisIds: ['decision:leave'] },
  ] };
  const rejected = testProposal(split).rejected;
  assert.equal(rejected.path, 'memoryPoints');
  assert.match(rejected.message, /turn:3:line:1.*decision:leave.*episodes\[0\].digest/);
  const policy = app.agent.dispatch(proposalState, proposalEvent);
  assert.deepEqual(policy.tools, ['read_record','settle_scene']);
  const badQuote = {
    ...baseValid,
    episodes: [
      { ...baseValid.episodes[0], quote: '这是一句根本没有出现过的虚构台词' },
      baseValid.episodes[1],
    ],
  };
  const badRange = {
    ...baseValid,
    episodes: [
      { ...baseValid.episodes[0], startTurn: 1, endTurn: 1 },
      { ...baseValid.episodes[1], startTurn: 3, endTurn: 4 },
    ],
  };
  assert.equal(testProposal(badQuote).rejected.code, 'quote_not_found');
  assert.equal(testProposal(badRange).rejected.code, 'invalid_episode_range');
  for (const transport of ['native', 'text_compat']) {
    for (const [firstBad, expectedHint] of [[split, rejected.message], [badQuote, 'episodes[0].quote'], [badRange, '遗漏轮次']]) {
      let calls = 0;
      const runner = mockModels(async args => {
        calls++;
        const proposal = calls === 1 ? firstBad : baseValid;
        if (calls === 2) assert.ok(JSON.stringify(args.prompt).includes(expectedHint));
        if (transport === 'native') return ask('settle_scene', proposal);
        const text = '<tool_call name="settle_scene">' + JSON.stringify(proposal) + '</tool_call>';
        return response([{ type: 'text', text }]);
      }, async () => assert.fail('Settlement called the Writer'), transport);
      const standalonePolicy = { ...policy, tools: ['settle_scene'] };
      const result = await ctx.runAgent(app, proposalState, proposalEvent, standalonePolicy, runner, new AbortController().signal, () => {});
      assert.equal(calls, 2);
      assert.deepEqual(result.mutations.map(item => item.action), ['submitSceneSettlement']);
    }
  }
  const correctableLabels = new Set([
    'missing-single-record-and-long-digest',
    'fabricated-quote',
    'missing-turn',
    'overlapping-turns',
    'unknown-touch-path',
  ]);
  const badSettlements = [
    ['missing-single-record-and-long-digest', split],
    ['fabricated-quote', badQuote],
    ['missing-turn', badRange],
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
    gmCalls = 0;
    const badLeave = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate', authorizeSettlement: true });
    await waitIdle(ledger);
    assert.equal(gmCalls, correctableLabels.has(label) ? 2 : 1, `Unexpected retry count for "${label}"`);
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
  const capBlueprint = {
    audit: '次日日程需测试跨幕好感上限与同席知情隔离，小广场常备耗材清点合乎日常逻辑。',
    cut: '毙掉强行制造荒诞低级失误硬凑吵架的废案。',
    dynamics: '安排一场轻量日常小景，在场角色基于各自合理习惯商量常备耗材，不捧一踩一、不带说教或逼迫。',
    pacing: '单场轻小景，未越程序与事实底线。',
  };
  // Reopen the same archive on sibling branches and change the actual cast at the plaza.
  for (const actorIds of [['kororo'], ['kororo','elora']]) {
    slot('load', '7', archivedSlot.version, {fork: true});
    for (let i = 0; i < 2; i++) await exec('play', {type: 'advance-phase'});
    const card = {...capCard, locationId: 'plaza', giverId: actorIds[0], actorIds};
    const proposal = {...capProposal, day: 2, entries: [{
      ...capProposal.entries[0], fromPhase: 6, throughPhase: 6, source: {kind:'free', card},
    }]};
    nextDayPlan = {blueprint: capBlueprint, proposal, review: {...capReview, planHash: directorHash(proposal)}};
    await exec('planDay', {});
    nextDayPlan = undefined;
    // Verify Day 2 planDay contextDelta also kept static lore/cast/guide at 0 bytes across Day 1 -> Scene -> Settlement -> Day 2!
    const day2PlanTurn = JSON.parse(db.prepare('SELECT turn FROM gm_turns WHERE checkpointId=?').get(current.checkpointId).turn);
    const day2PromptJson = JSON.parse(day2PlanTurn.prompt);
    assert.equal(day2PromptJson.context.lore, undefined, 'Day 2 planDay must NOT re-send static lore');
    assert.equal(day2PromptJson.context.cast, undefined, 'Day 2 planDay must NOT re-send static cast');
    assert.equal(day2PromptJson.context.guide, undefined, 'Day 2 planDay must NOT re-send static guide/householdGuidance');
    for (let i = 0; i < 2; i++) await exec('play', {type: 'advance-phase'});
    const encounter = current.view.mansion.entrances.find(e => e.canOpenOffer);
    assert.ok(encounter, 'Expected the new plaza scene');
    await exec('enterScene', {eventId: encounter.eventId, locationId:'plaza'});
    nextWriter = async () => response([{type:'text', text: samples.writer['abyssa-r8'].replaceAll('speaker="elora"', 'speaker="' + actorIds[0] + '"')}]);
    const opened = await exec('openScene', {eventId: encounter.eventId});
    const req = ledger.journal.events(opened.receipt.executionId).find(e => e.kind === 'writer_request').data;
    const prompt = req.messages.map(m => m.content).join('\n');
    assert.deepEqual(req.historyRecall.audience, [...actorIds].sort());
    assert.doesNotMatch(prompt, /艾洛拉说明空药箱的黄铜搭扣特征|【仅elora知情】/);
    assert.equal(prompt.split('箱盖边角有两枚发暗的黄铜搭扣').length, 1);
    assert.ok(!prompt.includes('导演私稿不可见'));
  }

  let capMode = false;
  const capLedger = new Ledger(db, app, info.release, mockModels(async args => {
    const { event } = currentTask(args);
    if (event.action === 'planDay') return ask('propose_day_plan', { blueprint: capBlueprint, proposal: capProposal, review: capReview });
    if (event.action === 'openScene') {
      if (!capCur.activeZone.inherit) {
        const completed = args.prompt.slice(args.prompt.findLastIndex(m => m.role === 'user') + 1)
          .filter(m => m.role === 'tool').length;
        if (!completed) return ask('add_zone_note', {text:'药箱旁搁着一束干薄荷。'});
        if (completed === 1) return ask('activate_lore_entry', {bookId:'abyssa-core',entryId:'elora-past'});
      }
      const input = structuredClone(samples.gm['ripple.elora.old-medicine-case'].input);
      input.brief.focus = capCur.activeZone.inherit ? '复见时的现场' : '初见时的现场';
      return ask('run_writer', input);
    }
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
    const prior = capLedger.recentEpisodes('scene-2d-cap');
    const opened = await capExec('openScene', { eventId: capEventId });
    const request = capLedger.journal.events(opened.receipt.executionId).find(e => e.kind === 'writer_request').data;
    const prompt = request.messages.map(m => m.content).join('\n');
    assert.ok(prompt.includes('这是轻日常'));
    assert.equal(prompt.split('药箱旁搁着一束干薄荷').length, 2);
    assert.doesNotMatch(prompt, /流民聚落/);
    assert.ok(!request.loreBooks.some(book => book.entries.some(e => e.id === 'elora-past' && e.active)));
    const notes = request.entries.find(e => e.marker === 'gm_notes').items;
    assert.equal(notes.filter(i => i.id === 'focus').length, 1);
    assert.ok(notes.some(i => i.id === (prior.length ? 'previous_zone_note_1' : 'zone_note_1')));
    if (prior.length) {
      assert.doesNotMatch(prompt, /初见时的现场/);
      assert.equal(prompt.split(prior[0].quote).length, 2, 'Known quote should return exactly once on reunion');
      assert.deepEqual(request.historyRecall.audience, ['elora']);
      assert.deepEqual(request.historyRecall.turns, [1]);
      assert.ok(!request.historyRecall.episodes.some(ep => ep.episodeId === prior[0].episodeId));
    }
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
  for (let i = 0; i < 4; i++) await capExec('play', { type: 'advance-phase' });
  assert.equal(capCur.view.mansion.day, 2);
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
  // The first ledger used an isolated copy. Load the original package and its save line.
  const fresh = await loadApp(resolve('dist-koma/abyssa.koma-app'));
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

  // A committed quiet day used to mask two permanently occupied slots.
  ledger = new Ledger(db, app, info.release, makeRunner());
  current = ledger.mount('daily-progress', 'daily-progress');
  await exec('start', {startAt: 'hub', playerName: '旅人'});
  const dayPlan = (day, cards) => {
    const entries = cards.map(card => ({
      id: card.id, fromPhase: (day - 1) * 4, throughPhase: day * 4 - 1,
      basisIds: ['opening:return'], source: {kind: 'free', card},
    }));
    return {
      blueprint: capBlueprint,
      proposal: {day, reason: '跨日回归', focus: {kind: 'new', id: cards.find(c => c.load === 'focus').id}, entries},
      review: {decisions: entries.map(e => ({entryId: e.id, verdict: 'new', reason: '新主题'}))},
    };
  };
  const second = {...capCard, id: 'second', themeKey: 'second', giverId: 'norma', actorIds: ['norma'],
    title: '次日名额对照', locationId: 'norma', load: 'focus'};
  const twoCards = [capCard, second];
  nextDayPlan = dayPlan(1, twoCards);
  await exec('planDay', {});
  const inspect = () => unpack(ledger.readCheckpoint(current.checkpointId).game).airpDirector;
  const openStep = async (actor, role) => {
    const entry = current.view.mansion.entrances.find(e => e.actorId === actor && e.canOpenOffer);
    assert.equal(entry?.role, role);
    const {eventId, locationId} = entry;
    await exec('enterScene', {eventId, locationId});
    nextWriter = async () => response([{type:'text', text:samples.writer['abyssa-r8'].replaceAll('speaker="elora"', 'speaker="' + actor + '"')}]);
    const opened = await exec('openScene', {eventId});
    if (inspect().events.find(e => e.id === eventId).card.form === 'liaison') {
      const request = ledger.journal.events(opened.receipt.executionId).find(e => e.kind === 'writer_request').data;
      assert.deepEqual(request.historyRecall.audience, [actor]);
      assert.equal(request.messages.some(m => m.content.includes('悄悄理平药包的折角')), role === 'offer');
      assert.equal(request.loreBooks[0].entries.some(e => e.id === 'R01' && e.active), role === 'offer');
      if (actor === 'eustice') {
        const state = ledger.readCheckpoint(current.checkpointId);
        const denied = app.agent.tools.activate_lore_entry.execute(state,
          {bookId:'abyssa-core',entryId:'elora-past'}, req('openScene',{eventId}), app.readLoreCatalog());
        assert.equal(denied.value.accepted, false);
        assert.equal(denied.mutation, undefined);
      }
    }
    await readAllLines(eventId, 1);
    return eventId;
  };
  const archiveStep = async (eventId, choiceId) => {
    const payload = choiceId ? {eventId, decision: 'accept', choiceId} : {eventId, decision: 'finish'};
    const left = await exec('leaveScene', payload);
    return exec('localSceneSettlement', {decisionId: left.receipt.result.decisionId});
  };
  const first = await openStep('elora', 'offer');
  const beforeChoice = slot('save', '1', null);
  const leave = await exec('leaveScene', {eventId: first, decision: 'accept', choiceId: 'participate', authorizeSettlement: true});
  await waitIdle(ledger);
  current = ledger.view('daily-progress');
  assert.equal(current.view.pendingSettlement.gmSubmitted, true);
  assert.equal(inspect().events[0].status, 'accepted');
  const confirmation = req('confirmSceneSettlement', {decisionId: leave.receipt.result.decisionId});
  current = (await ledger.execute(confirmation)).snapshot;
  assert.equal((await ledger.execute(confirmation)).receipt.replayed, true);
  assert.equal(inspect().events[0].status, 'resolved');
  await archiveStep(await openStep('norma', 'offer'), 'participate');
  assert.deepEqual(inspect().events.map(e => [e.status, e.endedPhase]), [['resolved', 0], ['resolved', 0]]);
  assert.equal(inspect().budgets[0].publishedIds.length, 2);
  for (let i = 0; i < 4; i++) await exec('play', {type: 'advance-phase'});
  const morning = slot('save', '2', null);
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release, makeRunner());
  current = ledger.mount('daily-progress', 'reopen');
  const morningState = ledger.readCheckpoint(current.checkpointId);
  const daily = app.agent.projectContext(morningState, req('planDay', {}), app.readLoreCatalog()).daily;
  assert.equal(daily.existingTasks.length, 0);
  assert.equal(daily.followups.length, 2);
  assert.equal(app.agent.tools.propose_day_plan.execute(morningState, dayPlan(2, twoCards), req('planDay', {})).rejected.path, 'director.theme');
  nextDayPlan = dayPlan(2, twoCards.map(c => ({...c, id: 'new-' + c.id, themeKey: 'new-' + c.themeKey})));
  await exec('planDay', {});
  assert.equal(current.view.mansion.entrances.filter(e => e.canOpenOffer).length, 2);
  assert.equal(inspect().budgets[1].focusIds.length, 1);
  assert.equal(inspect().budgets[1].lightIds.length, 1);
  slot('load', '1', beforeChoice.version, {fork: true});
  assert.equal(inspect().events[0].status, 'offered');
  assert.equal(inspect().stageSettlement, undefined);

  // An archived parent can host one follow-up, consumed only at publication.
  slot('load', '2', morning.version, {fork: true});
  const followupPlan = day => ({
    blueprint: capBlueprint,
    proposal: {day, reason: '承接清点结果', focus: null, entries: [{
      id: 'after-stock', fromPhase: (day - 1) * 4, throughPhase: day * 4 - 1,
      basisIds: ['opening:return'], source: {kind: 'followup', parentId: first},
    }]},
  });
  nextDayPlan = followupPlan(2);
  await exec('planDay', {});
  assert.equal(inspect().events[0].followupConsumed, true);
  await archiveStep(await openStep('elora', 'followup'));
  assert.equal(inspect().events.at(-1).status, 'resolved');
  for (let i = 0; i < 4; i++) await exec('play', {type: 'advance-phase'});
  const thirdDay = ledger.readCheckpoint(current.checkpointId);
  assert.equal(app.agent.tools.propose_day_plan.execute(thirdDay, followupPlan(3), req('planDay', {})).rejected.path, 'director.followup');

  // Older D5 facts remain replayable, but neither current admission path can publish these forms.
  const {DAILY_AIRP_CATALOG: catalog} = await load('game-runtime/estate-context');
  const {createD5Reducer} = await load('game-application/versions/d5-service');
  const {parseD5Request} = await load('game-application/versions/d5-parse');
  const {canonicalJson, sha256} = await load('game-core/contracts/index');
  const reduce = createD5Reducer(catalog);
  function loadHistoricalCard(card) {
    const input = dayPlan(2, [card]);
    assert.equal(app.agent.tools.propose_day_plan.schema.safeParse(input).success, false);
    const proposal = {version:1, ...input.proposal};
    const review = {version:1, planHash:directorHash(proposal),
      decisions:input.review.decisions.map(d => ({...d, matchedSourceIds:[]}))};
    const payload = {planId:'legacy-' + card.id, proposal, review};
    assert.throws(() => app.apply(morningState, 'commitDayPlan', payload, undefined, undefined, randomUUID()), /form|kind/);
    const original = unpack(morningState.game);
    const request = parseD5Request({
      protocolVersion:4, saveId:original.head.saveId, expectedHead:original.head, clientRequestId:randomUUID(),
      command:{type:'airp-director-stage-day', ...payload},
    }, false, false, false, false, true);
    const {candidate} = reduce(original, request, sha256(canonicalJson(request)));
    current = ledger.mount(payload.planId, randomUUID(), {...morningState, game:pack(candidate)});
  }
  const choices = [{id: 'yes', label: '确定做法', intent: '实际确认'}, {id: 'other', label: '换个做法', intent: '选择另一种做法'}];
  const talk = {id: 'ask', kind: 'talk', actorId: 'eustice', locationId: 'plaza', choices, intent: '当面询问'};
  const wait = {...talk, id: 'later', kind: 'wait', phases: 1};
  loadHistoricalCard({...capCard, id:'ask', themeKey:'ask', form:'liaison', load:'focus',
    actorIds:['elora','eustice'], actions:[talk, wait]});
  const task = await openStep('elora', 'offer');
  assert.deepEqual(current.view.scene.actorIds, ['elora']);
  await archiveStep(task, 'participate');
  assert.equal(inspect().events.at(-1).status, 'waiting-action');
  assert.match(current.view.mansion.tasks.at(-1).meeting.hint, /白昼.*小广场.*尤斯缇丝/);
  await assert.rejects(ledger.execute(req('enterScene', {eventId:task, locationId:'elora'})));
  await exec('play', {type:'advance-phase'});
  assert.equal(await openStep('eustice', 'action'), task);
  assert.deepEqual(current.view.scene.actorIds, ['eustice']);
  assert.deepEqual(current.view.scene.choices.map(c => c.id), ['yes','other']);
  await assert.rejects(ledger.execute(req('leaveScene', {eventId:task, decision:'decline'})));
  await archiveStep(task, 'other');
  assert.equal(inspect().events.at(-1).actionIndex, 1);
  await archiveStep(await openStep('eustice','action'), 'yes');
  assert.equal(current.view.mansion.tasks.at(-1).meeting.waiting, true);
  assert.ok(!current.view.mansion.entrances.some(e => e.canOpenOffer));
  await exec('play', {type:'advance-phase'});
  await archiveStep(await openStep('eustice', 'feedback'));
  await exec('play', {type:'advance-phase'});
  await archiveStep(await openStep('elora', 'result'));
  assert.equal(inspect().events.at(-1).status, 'resolved');
  assert.equal(current.view.queries.memoryJournal.issues, undefined);
  const journal = current.view.queries.memoryJournal.entries.find(e => e.sceneEpisodes?.length === 5);
  const replay = ledger.readReplay(current, current.checkpointId, journal.id);
  assert.deepEqual(replay.narrative.acts.map(act => act.definitionId), ['invitation', 'ask', 'later', 'resolution']);
  assert.deepEqual(replay.narrative.acts[2].slices.map(slice => slice.definitionId), ['action', 'feedback']);
  assert.ok(replay.blocks.some(block => block.text === '换个做法'));
  loadHistoricalCard({...capCard, id:'act', themeKey:'act', form:'household', load:'focus', choices,
    actions:[{...talk, id:'household-do', kind:'do', actorId:'elora', locationId:'elora'}]});
  const act = await openStep('elora','offer');
  assert.equal(current.view.scene.onSite, true);
  await archiveStep(act, 'other');
  assert.equal(inspect().events.at(-1).status, 'resolved');
  assert.equal(inspect().events.at(-1).selected.at(-1).id, 'other');
  console.log('Both daily slots republished, GM/local join, cooldown, fork, retired forms rejected for new plans and replayed from historical facts');
  db.close();
}
