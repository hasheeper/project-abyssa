import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { waitIdle } from './check-koma-scene.mjs';

export async function checkStory(context) {
  const {directory, database, Ledger, extension, info, sampleModels, samples, load} = context;
  const {unpack} = await load('koma-app/checkpoint');
  const file = join(directory, 'story.sqlite');
  const {checkExpedition} = await import('./check-koma-expedition.mjs');
  const source = process.env.ABYSSA_STAGE_SOURCE
    ? join(process.env.ABYSSA_STAGE_SOURCE, 'stage.sqlite')
    : await checkExpedition(context, {patrolOnly:true, handoff:null});
  await copyFile(source, file);
  const sessionId = 'expedition';
  let db, ledger, current, legacyFeedback;
  function reopen() {
    db?.close();
    db = database(file);
    ledger = new Ledger(db, extension, info.release, sampleModels(samples));
    const line = db.prepare('SELECT saveLine FROM sessions WHERE id=?').get(sessionId)?.saveLine;
    assert.equal(line, info.saveLine, 'Use the same save line and a return checkpoint in slot 04');
    current = ledger.mount(sessionId, crypto.randomUUID());
  }
  const record = () => unpack(ledger.readCheckpoint(current.checkpointId).game);
  const director = () => record().airpDirector;
  function request(action, payload) {
    const {mountId, mountEpoch, branchId, checkpointId} = current;
    return {mountId, mountEpoch, branchId, sessionId, action, payload,
      expectedCheckpointId: checkpointId, clientRequestId: crypto.randomUUID()};
  }
  async function send(action, payload, replay = false) {
    const cmd = request(action, payload);
    const {snapshot, receipt} = await ledger.execute(cmd);
    if (action === 'openScene') {
      const req = ledger.journal.events(receipt.executionId).find(e => e.kind === 'writer_request').data;
      const prompt = req.messages.map(m => m.content).join('\n');
      const role = snapshot.view.scene.role;
      const previous = {feedback:'下次巡守时，能帮我找找那只空药箱吗', result:legacyFeedback ? '先让我看看搭扣' : '下次巡守时，能帮我找找那只空药箱吗', followup:'绷带和药瓶能分开放了'};
      assert.equal(prompt.split(previous[role]).length, 2, role + ' should inherit the previous quote once');
      assert.doesNotMatch(prompt, /问问药箱的模样|问问绷带的事|说说自己的顾虑/);
      if (role === 'feedback' || role === 'result') {
        assert.match(prompt, /"targetCleared":true/);
        assert.match(prompt, /"outcome":"extracted"/);
      }
    }
    assert.equal(receipt.result.ok, true, JSON.stringify([action, payload, receipt.result.error]));
    if (replay) assert.equal((await ledger.execute(cmd)).receipt.replayed, true);
    current = snapshot;
    return receipt.result;
  }
  function slot(operation, id) {
    const version = ledger.readFolio(sessionId).slots.find(s => s.id === id)?.version ?? null;
    const result = ledger.folio({...request('folio', {}), operation, slot:id, version, fork:operation === 'load'});
    if (result.snapshot) current = result.snapshot;
  }
  reopen();
  try {
    slot('load', '4');
    const schedule = async day => {
      assert.equal(current.view.mansion.autoPlanDay, true);
      const {attemptId} = await send('beginDayPlan', {day}, true);
      assert.equal(current.view.mansion.autoPlanDay, false);
      await send('planDay', {attemptId}, true);
      assert.equal(current.view.mansion.canPlanDay, false);
    };
    const event = () => director().events.find(e => e.card.form === 'sortie');
    const eventId = event().id;
    legacyFeedback = event().role === 'feedback';
    for (let i=0; i<4 && !current.view.mansion.entrances.some(e => e.eventId === eventId); i++) {
      await send('play', {type:'advance-phase'});
      if (current.view.mansion.phase === 'dawn') {
        await schedule(2);
        assert.equal(current.view.mansion.actorLocations.abyssa, 'hall');
        assert.ok(current.view.mansion.activityPhases.includes(6));
      }
    }
    const campaign = () => record().snapshot.campaign;
    const settlement = () => director().stageSettlement;
    const item = () => director().questItems.find(row => row.item.eventId === eventId);
    const balance = () => campaign().funds.party;
    const affinity = () => settlement().affinity.find(row => row.actorId === 'elora').value;
    const entry = id => current.view.mansion.entrances.find(e => e.eventId === id);
    const journal = () => current.view.queries.memoryJournal;
    const delivery = () => send('deliverCommission', {eventId}, true);
    const reject = async (action, payload = {eventId}) => {
      const result = await ledger.execute(request(action, payload)).catch(() => null);
      if (result) assert.equal(result.receipt.result.ok, false, action);
      assert.equal(ledger.view(sessionId).checkpointId, current.checkpointId);
    };
    function restart() {
      const before = record();
      const id = current.checkpointId;
      reopen();
      assert.equal(current.checkpointId, id);
      assert.deepEqual(record(), before);
    }
    async function finish(id, role, local = false) {
      const {locationId} = entry(id);
      await send('enterScene', {eventId:id, locationId});
      const zone = ledger.readCheckpoint(current.checkpointId).zone.ref;
      assert.equal(zone.link.threadId, eventId);
      assert.equal(zone.inherit.fromZoneId, zone.link.continuesZoneId);
      if (role === 'feedback' || role === 'result') {
        const checkpoint = ledger.readCheckpoint(current.checkpointId);
        const {scene} = extension.agent.projectContext(checkpoint, request('openScene', {eventId:id}), extension.readLoreCatalog());
        const {witnessed} = JSON.parse(scene.situation).home;
        const present = encounters.filter(job => (job.stage.actorIds ?? job.node.actorIds).includes('elora'));
        assert.deepEqual(witnessed.map(row => row.source), present.map(job => job.id));
        assert.deepEqual(witnessed.map(row => row.selected), present.map(job => job.stage.actorIds ? job.selected.text : undefined));
      }
      await send('openScene', {eventId:id});
      assert.equal(current.view.scene.role, role);
      await reject('deliverCommission');
      while (!current.view.scene.currentTurn.readComplete) {
        const {cursor} = current.view.scene.currentTurn;
        if (cursor === 1) {
          restart();
          await reject('leaveScene', {decision:'finish', eventId:id});
        }
        await send('readScene', {type:'advance', eventId:id, turn:1, cursor});
      }
      await reject('deliverCommission');
      const {decisionId} = await send('leaveScene', {eventId:id, decision:'finish'});
      await reject('deliverCommission');
      await send(local ? 'localSceneSettlement' : 'confirmSceneSettlement', {decisionId});
      await waitIdle(ledger);
      current = ledger.view(sessionId);
      assert.equal(current.view.pendingSettlement, undefined);
      const memory = settlement().memories.at(-1);
      assert.equal(memory.scope.boundaryId, decisionId);
      assert.equal(memory.scope.kind, role === 'feedback' ? 'run' : 'event');
      await reject('localSceneSettlement', {decisionId});
      console.log(role, memory.scope.kind, 'archived', local ? 'local' : 'model', affinity());
    }
    const terminal = campaign().settlements.at(-1);
    const game = record().airpGame;
    const plan = game.gm.jobs.find(job => job.stageRequestId === terminal.runId);
    const encounters = game.nodes[plan.id].jobs.filter(job => job.status === 'completed');
    const onReturn = settlement().receipts.length;
    assert.equal(onReturn, 1 + encounters.length); // Accepted offer plus each completed encounter.
    const funds = balance();
    assert.equal(event().delivery.runId, terminal.runId);
    if (legacyFeedback) {
      await reject('deliverCommission');
      await finish(eventId, 'feedback');
      assert.equal(settlement().memories.at(-1).scope.runId, terminal.runId);
    }
    const pendingCount = onReturn + Number(legacyFeedback);
    assert.equal(item().status, 'owned');
    assert.equal(event().delivery.status, 'pending');
    assert.equal(entry(eventId).canDeliver, true);
    assert.equal(settlement().openThreads.length, Number(legacyFeedback));
    assert.equal(current.view.commissions[0].state, 'delivery');
    const nextTrip = extension.apply(ledger.readCheckpoint(current.checkpointId), 'play', {
      type:'start-expedition', routeId:'old-manor.maintenance', runId:crypto.randomUUID(),
      partyIds:context.catalog.data.initialParty, itemIds:[],
    }, undefined, undefined, crypto.randomUUID());
    assert.ok(nextTrip.result.ok, JSON.stringify(nextTrip.result.error));
    assert.equal(nextTrip.state.game.snapshot.run.state.run.commissionRewards, undefined);
    assert.deepEqual(nextTrip.state.game.airpDirector.questItems, director().questItems);
    slot('save','5');
    const nextDay = async (delivered) => {
      while (current.view.mansion.day === 2) await send('play', {type:'advance-phase'});
      const state = ledger.readCheckpoint(current.checkpointId);
      const {daily} = extension.agent.projectContext(state, request('planDay', {}), extension.readLoreCatalog());
      assert.equal(daily.day, 3);
      assert.equal(daily.existingTasks.some(task => task.id === eventId && task.load === 'focus'), !delivered);
      assert.equal(daily.followups.some(task => task.parentId === eventId), delivered);
      if (!delivered) assert.equal(daily.patrolTargets.length, 0);
      await schedule(3);
      await send('play', {type:'advance-phase'});
      await send('play', {type:'advance-phase'});
      restart();
      assert.equal(balance(), funds);
    };
    await delivery();
    await reject('deliverCommission');
    assert.equal(item().status, 'delivered');
    assert.equal(item().deliveredFactId, event().delivery.confirmedFactId);
    assert.equal(event().delivery.status, 'confirmed');
    restart();
    await finish(eventId,'result');
    assert.equal(settlement().memories.at(-1).scope.runId, terminal.runId);
    assert.equal(event().status, 'resolved');
    assert.equal(settlement().openThreads.length, 0);
    assert.equal(affinity(), 2);
    assert.equal(journal().status, 'ready');
    assert.equal(journal().issues, undefined);
    const replay = () => journal().entries.filter(e => e.title === event().card.title)
      .flatMap(e => ledger.readReplay(current, current.checkpointId, e.id).blocks.map(b => b.text));
    assert.equal(replay().filter(t => t === '确认交付「旧药箱的搭扣」').length, 1);
    assert.ok(replay().some(t => t.includes('绷带和药瓶能分开放了')));
    const deliveryMemory = director().memories.find(m => m.id === 'delivery:'+eventId);
    assert.deepEqual(deliveryMemory.knownBy, ['kael','elora']);
    assert.deepEqual(deliveryMemory.evidenceIds, [event().delivery.returnFactId, item().deliveredFactId]);
    assert.equal(settlement().receipts.length, pendingCount + 1);
    await nextDay(true);
    const followup = director().events.find(e => e.parentId === eventId);
    assert.ok(followup);
    await finish(followup.id,'followup');
    assert.equal(event().followupConsumed, true);
    slot('save','6');
    await context.checkpointSizes('Commission through follow-up', db, file, record());
    slot('load','5');
    restart();
    assert.equal(affinity(), 1);
    assert.equal(item().status, 'owned');
    assert.equal(event().delivery.confirmedFactId, null);
    assert.equal(settlement().openThreads.length, Number(legacyFeedback));
    assert.ok(!director().memories.some(m => m.id === 'delivery:'+eventId));
    await nextDay(false);
    assert.equal(entry(eventId).canDeliver, true);
    assert.equal(director().events.some(e => e.parentId === eventId), false);
    assert.equal(settlement().receipts.length, pendingCount);
    assert.ok(!replay().some(t => t.includes('确认交付')));
    slot('save','7');
    const gift = {type:'begin-story', eventId:'event.demo.preparation-gift', basisId:terminal.id};
    const before = campaign().inventory.length;
    assert.equal(campaign().giftGrantId, null);
    await send('play', gift);
    const session = campaign().activeStoryId;
    await send('play',{type:'advance-story',sessionId:session,step:0,choice:'later'});
    restart();
    assert.equal(campaign().inventory.length, before);
    assert.equal(campaign().giftGrantId, null);
    await send('play', gift);
    assert.equal(campaign().activeStoryId, session);
    await send('play',{type:'advance-story',sessionId:session,step:0,choice:'skip'});
    assert.equal(campaign().giftGrantId, null);
    await send('play',{type:'complete-story',sessionId:session}, true);
    await reject('play', gift);
    await reject('play', {type:'complete-story',sessionId:session});
    restart();
    assert.ok(campaign().giftGrantId);
    const equipment = campaign().inventory.filter(row => row.grantId === campaign().giftGrantId);
    assert.equal(equipment.length, 2);
    assert.equal(campaign().inventory.length, before + equipment.length);
    assert.equal(item().status, 'owned');
    assert.equal(event().delivery.status, 'pending');
    console.log('Independent preparation gift after defer, inventory delta', equipment.length);
    await delivery();
    await finish(eventId, 'result', true);
    assert.equal(affinity(), 1);
    assert.equal(settlement().openThreads.length, 0);
    assert.equal(event().status, 'resolved');
    restart();
    slot('load','7');
    restart();
    assert.equal(entry(eventId).canDeliver, true);
    assert.equal(event().delivery.confirmedFactId, null);
    assert.equal(item().status, 'owned');
    assert.equal(campaign().giftGrantId, null);
    slot('load','6');
    restart();
    assert.equal(affinity(), 2);
    assert.equal(item().status, 'delivered');
    assert.equal(campaign().giftGrantId, null);
    console.log('Story branches passed', JSON.stringify({server:info.entries.server.sha256, funds,
      slots:ledger.readFolio(sessionId).slots.filter(s => ['5','6','7'].includes(s.id)).map(s => [s.id,s.checkpointId])}));
  } finally {
    db.close();
  }
  if (process.env.ABYSSA_STAGE_HANDOFF) {
    await mkdir(process.env.ABYSSA_STAGE_HANDOFF, {recursive:true});
    await copyFile(file, join(process.env.ABYSSA_STAGE_HANDOFF, 'stage.sqlite'), constants.COPYFILE_EXCL);
  }
}
