import assert from 'node:assert/strict';
import { visitPlan } from './check-koma-daily.mjs';
import { waitIdle } from './check-koma-scene.mjs';

// Branch from the same genuine two-reef / first-clear campaign. Only model replies are fixtures.
export async function checkBond({initial, db, extension, info, samples, sampleModels, Ledger, load}) {
  const {projectDailyContext, effectiveDirectorContext} = await load('koma-app/daily');
  const {unpack} = await load('koma-app/checkpoint');
  const {storyHorizon} = await load('koma-app/story-horizon');
  const mocks = structuredClone(samples);
  const ledger = new Ledger(db, extension, info.release, sampleModels(mocks));
  let current = ledger.mount('chapter-bond', crypto.randomUUID(), initial);
  const state = () => ledger.readCheckpoint(current.checkpointId);
  const record = () => unpack(state().game);
  const director = () => record().airpDirector;
  const score = actor => director().stageSettlement.affinity.find(a => a.actorId === actor)?.value ?? 0;
  const bond = () => current.view.mansion.entrances.find(e => e.form === 'bond');
  const campaign = () => current.view.record.snapshot.campaign;
  const reload = () => { current = ledger.mount(current.sessionId, crypto.randomUUID()); };
  function request(action, payload) {
    const {mountId, mountEpoch, branchId, checkpointId, sessionId} = current;
    return {mountId, mountEpoch, branchId, sessionId, action, payload,
      expectedCheckpointId: checkpointId, clientRequestId: crypto.randomUUID()};
  }
  async function send(action, payload, repeat = false) {
    const cmd = request(action, payload);
    const {snapshot, receipt} = await ledger.execute(cmd);
    assert.ok(receipt.result.ok, JSON.stringify([action, receipt.result.error]));
    if (repeat) assert.ok((await ledger.execute(cmd)).receipt.replayed);
    current = snapshot;
    return receipt;
  }
  async function readAll() {
    while (!current.view.scene.currentTurn.readComplete) {
      const {eventId, currentTurn:{turn, cursor}} = current.view.scene;
      await send('readScene', {type:'advance', eventId, turn, cursor});
    }
  }
  const advance = () => send('play', {type:'advance-phase'});
  function departure(checkpoint) {
    const out = extension.apply(checkpoint, 'play', {type:'start-expedition', routeId:'tide-reef.ordinary',
      runId:crypto.randomUUID(), partyIds:['kael','norma'], itemIds:[]}, undefined, undefined, crypto.randomUUID());
    assert.ok(out.result.ok, JSON.stringify(out.result.error));
    return out.state.game.snapshot.run.state.run.party.find(p => p.id === 'norma').config;
  }
  assert.equal(score('norma'), 6);
  assert.equal(score('marietta'), 4);
  assert.equal(score('kael'), 0);
  assert.equal(current.view.mansion.phaseIndex, 4);
  const {daily} = projectDailyContext(record());
  const {objectiveId, objectIds} = daily.patrolTargets[0];
  const plan = visitPlan(mocks.gm['plan-day:2'].input.blueprint, 'norma', 'norma', 4);
  Object.assign(plan.proposal.entries[0].source.card, {load:'light', themeKey:'wrap', themeDescription:'重缠刀柄', title:'新缠的刀柄'});
  const lightOnly = structuredClone(plan);
  lightOnly.proposal.focus = null;
  plan.proposal.focus.id = 'medicine';
  plan.proposal.entries.push({id:'medicine', fromPhase:5, throughPhase:7, basisIds:['opening:return'],
    source:{kind:'free', card:{id:'medicine', giverId:'elora', actorIds:['elora'], locationId:'plaza',
      title:'托付药箱', form:'sortie', load:'focus', themeKey:'case', themeDescription:'巡守找药箱',
      synopsis:'找一只空药箱。', motivation:'收拾药材。', objectIds,
      actions:[{id:'patrol',kind:'patrol', objectiveId, actorId:'elora', locationId:'plaza',
        intent:'取回空药箱', choices:[{id:'patrol',label:'取药箱',intent:'巡守时带回'}]}]}}});
  plan.review.decisions.push({entryId:'medicine', verdict:'new', reason:'首次托付'});
  const quote = '「BOSS，你还记得我惯用哪只手？」';
  async function visit(input) {
    mocks.gm['plan-day:2'].input = input;
    await send('planDay', {});
    const {eventId, locationId} = current.view.mansion.entrances.find(e => e.actorId === 'norma');
    const card = director().events.find(e => e.id === eventId).card;
    mocks.gm[card.id] = mocks.gm['home:bond'];
    mocks.writer['abyssa-r8'] = '<cue speaker="norma" emotion="smile"/>' + quote + '\n<choice/>点头\n<choice/>说说刀柄\n<end/>';
    await send('enterScene', {eventId, locationId});
    await send('openScene', {eventId});
    await readAll();
    const accepted = await send('leaveScene', {eventId, decision:'accept',choiceId:'participate'});
    return {decisionId:accepted.result.decisionId};
  }
  const decision = await visit(plan);
  const {title} = current.view.pendingSettlement;
  const basisIds = ['turn:1:line:0','decision:leave'];
  const summary = '诺玛发现同伴仍记得她惯用哪只手。';
  const proposal = {title, overview:summary, episodes:[{id:'wrap', title, startTurn:1,
    endTurn:2, summary, digest:title, quote, touch:[]}],
    affinity:[{grantId:'affinity:norma', gradeId:'spark', reason:summary, basisIds}],
    memoryPoints:[{kind:'claim', text:summary, speakerId:'norma', knownBy:['kael','norma'], basisIds}]};
  const pending = state();
  const books = extension.readLoreCatalog();
  for (const [gradeId, value] of [['none',6],['ripple',7],['meaningful',7],['spark',7]]) {
    const confirmed = extension.apply(pending, 'confirmSceneSettlement', decision, undefined, undefined, crypto.randomUUID()).state;
    const input = structuredClone(proposal);
    input.affinity[0].gradeId = gradeId;
    const result = extension.agent.tools.settle_scene.execute(confirmed, input, request('submitSceneSettlement', decision), books);
    assert.ok(result.mutation, JSON.stringify(result));
    const {action,payload,prepared} = result.mutation;
    const joined = extension.apply(confirmed, action, payload, crypto.randomUUID(), prepared, crypto.randomUUID());
    assert.ok(joined.result.ok, JSON.stringify(joined.result.error));
    assert.equal(joined.state.game.airpDirector.stageSettlement.affinity.find(a => a.actorId === 'norma').value, value);
  }
  mocks.gm['settle:2'].input = proposal;
  await send('confirmSceneSettlement', decision);
  await waitIdle(ledger);
  reload();
  assert.equal(score('norma'), 7);
  assert.equal(bond(), undefined, 'A previously scheduled focus has priority');
  await advance();
  const patrol = current.view.mansion.entrances.find(e => e.form === 'sortie');
  mocks.writer['abyssa-r8'] = samples.writer['abyssa-r8'];
  await send('enterScene', {eventId:patrol.eventId, locationId:patrol.locationId});
  await send('openScene', {eventId:patrol.eventId});
  await readAll();
  const promise = await send('leaveScene', {eventId:patrol.eventId, decision:'accept', choiceId:'participate'});
  await send('localSceneSettlement', {decisionId:promise.result.decisionId});
  assert.equal(bond(), undefined);
  for (let n=0; n<3; n++) await advance();
  const {eventId,locationId} = bond();
  assert.ok(current.view.commissions.some(c => c.registered));
  const planned = projectDailyContext(record()).daily;
  assert.deepEqual(planned.budget.focusIds, [eventId]);
  assert.equal(planned.existingTasks.find(t => t.id === eventId).form, 'bond');
  await send('planDay', {});
  const before = state();
  const base = departure(before);
  assert.equal(base.level, 1);
  await send('enterScene', {eventId,locationId});
  const opened = await send('openScene', {eventId});
  const prompt = ledger.journal.events(opened.executionId).find(e => e.kind === 'writer_request').data.messages;
  assert.match(JSON.stringify(prompt), /惯用哪只手/);
  assert.match(JSON.stringify(prompt), /连糖一起批、多推过银币/);
  await readAll();
  assert.equal(current.view.scene.canFinish, false);
  assert.throws(() => extension.apply(state(), 'leaveScene', {eventId, decision:'finish'}, crypto.randomUUID(), undefined, crypto.randomUUID()),
    /请先回应/);
  await send('respondScene', {eventId, turn:1, kind:'option', index:0});
  await send('readScene', {eventId, turn:2, type:'advance', cursor:0});
  reload();
  await readAll();
  assert.equal(current.view.scene.canFinish, true);
  const left = await send('leaveScene', {eventId,decision:'finish',authorizeSettlement:true});
  await waitIdle(ledger);
  reload();
  const confirm = {decisionId:left.result.decisionId};
  assert.ok(current.view.pendingSettlement.gmSubmitted, JSON.stringify(ledger.pendingFailure(current)));
  assert.equal(score('norma'), 7);
  assert.equal(campaign().growthGrants.length, 0);
  const fallback = extension.apply(state(), 'localSceneSettlement', confirm, crypto.randomUUID(), undefined, crypto.randomUUID());
  assert.ok(fallback.result.ok, JSON.stringify(fallback.result.error));
  await send('confirmSceneSettlement', confirm, true);
  reload();
  assert.deepEqual(campaign().growthGrants, fallback.state.game.snapshot.campaign.growthGrants);
  assert.equal(campaign().growthGrants.length, 1);
  assert.equal(score('norma'), 0);
  assert.equal(campaign().funds.party, before.game.snapshot.campaign.funds.party);
  assert.equal(bond(), undefined);
  assert.equal(director().events.find(e => e.id === eventId).status, 'resolved');
  const grown = departure(state());
  assert.equal(grown.level, 2);
  assert.equal(base.faces[2].fate, 'asleep');
  assert.equal(grown.faces[2].fate, 'awake');
  assert.equal(grown.faces[3].quality, 'gild');
  assert.match(storyHorizon(record(), ['norma']), /长住的家/);
  assert.doesNotMatch(storyHorizon(record(), ['elora']), /长住的家/);
  assert.equal(departure(before).level, 1);
  assert.ok(current.view.commissions.some(c => c.registered));
  assert.throws(() => extension.apply(state(), 'confirmSceneSettlement', confirm, undefined, undefined, crypto.randomUUID()),
    /当前没有待确认的场景结算/);
  // Carry the same accepted case through a real patrol, then resume between handover and result.
  const {CHAPTER_CATALOG:catalog} = await load('game-runtime/estate-context');
  const {nextD5PlayCommand} = await load('game-application/testing/d5-playthrough');
  await send('planExpedition', {routeId:'old-manor.maintenance', partyIds:catalog.data.initialParty, itemIds:['item.food','item.potion']});
  await send('departExpedition', {planId:current.view.departure.planId});
  for (let step = 0; current.view.record.snapshot.run; step++) {
    assert.ok(step < 700);
    if (current.view.encounter) {
      const {id} = current.view.encounter;
      await send('enterEncounter', {id});
      await send('skipEncounter', {id});
      continue;
    }
    const cmd = nextD5PlayCommand(catalog, current.view.record);
    if (cmd.type === 'choose-exit') cmd.choice = 'leave';
    await send('play', cmd);
  }
  const medicine = () => director().events.find(e => e.id === patrol.eventId);
  const handover = () => current.view.mansion.entrances.find(e => e.eventId === patrol.eventId);
  const item = () => director().questItems.find(q => q.item.eventId === patrol.eventId);
  assert.equal(item().status, 'owned');
  const funds = campaign().funds.party;
  for (let n=0; n<5 && !handover()?.canDeliver; n++) await advance();
  assert.ok(handover().canDeliver);
  await send('deliverCommission', {eventId:patrol.eventId}, true);
  reload();
  assert.equal(item().status, 'delivered');
  assert.equal(campaign().funds.party, funds);
  assert.equal(medicine().delivery.confirmedFactId, item().deliveredFactId);
  const returned = {eventId:patrol.eventId, locationId:handover().locationId};
  await send('enterScene', returned);
  await send('openScene', {eventId:patrol.eventId});
  await readAll();
  const delivered = await send('leaveScene', {eventId:patrol.eventId,decision:'finish'});
  await send('localSceneSettlement', {decisionId:delivered.result.decisionId}, true);
  reload();
  assert.equal(campaign().chapterStory.medicine, delivered.result.decisionId);
  assert.equal(campaign().funds.party, funds + 300);
  assert.equal(medicine().status, 'resolved');
  assert.equal(director().questItems.filter(q => q.item.eventId === patrol.eventId).length, 1);
  assert.ok(effectiveDirectorContext(record()).world.uniqueCompletedIds.includes(objectiveId));
  const day = current.view.mansion.day;
  while (current.view.mansion.day === day) await advance();
  assert.ok(!projectDailyContext(record()).daily.patrolTargets.some(target => target.objectiveId === objectiveId));
  console.log('Chapter medicine case: one delivery, interrupted result and +300 G once passed');

  // A scene receipt can earn today's focus without appearing in the GM planning source list.
  current = ledger.mount('chapter-bond-light', crypto.randomUUID(), initial);
  await send('confirmSceneSettlement', await visit(lightOnly));
  await waitIdle(ledger);
  reload();
  assert.equal(bond().eventId, eventId);
  for (let n=0; n<4; n++) await advance();
  assert.equal(bond().eventId, eventId);
  assert.equal(director().events.filter(e => e.origin === 'bond').length, 1);
  console.log('Norma: grades, cap, same-day focus, carried commission, private response, reload, one Lv.2 and actual departure faces passed');
}
