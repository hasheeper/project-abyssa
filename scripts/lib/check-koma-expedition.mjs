import assert from 'node:assert/strict';
import { waitIdle } from './check-koma-scene.mjs';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { copyFile, mkdir } from 'node:fs/promises';

// Only the tactical command selector is automated. No fixture records, injected tickets or model bypass.
export async function checkExpedition({directory, database, Ledger, extension, info, catalog, sampleModels, samples, load},
  {patrolOnly = process.argv.includes('--patrol'), handoff = process.env.ABYSSA_STAGE_HANDOFF} = {}) {
  const {nextD5PlayCommand} = await load('game-application/testing/d5-playthrough');
  const {unpack} = await load('koma-app/checkpoint');
  const file = join(directory, 'expedition.sqlite');
  const sessionId = 'expedition';
  // Occupy both daily slots through the published tool contract before accepting the patrol.
  const day = structuredClone(samples.gm['plan-day:1'].input);
  samples = {...samples, gm: {...samples.gm, 'plan-day:1': {...samples.gm['plan-day:1'], input: day}}};
  day.proposal.entries.push({
    id:'light', fromPhase:0, throughPhase:0, basisIds:['opening:return'], source:{kind:'free', card:{
      id:'light', title:'清晨的杯子', form:'vignette', load:'light', giverId:'norma', actorIds:['norma'],
      locationId:'norma', themeKey:'morning-cup', themeDescription:'清晨的杯子',
      synopsis:'诺玛在房间擦拭茶杯。', motivation:'整理房间。', actions:[],
    }},
  });
  day.review.decisions.push({entryId:'light', verdict:'new', reason:'首次登记'});
  const encounterWriterSamples = Object.fromEntries(
    Object.entries(samples.writer).map(([key, value]) => [
      key,
      key.startsWith('abyssa-r8:expedition:')
        ? value.replace('<choice/>', '<cue speaker="kael"/>「先听听前头动静。」\n<choice/>')
        : value,
    ]),
  );
  samples = {...samples, writer: encounterWriterSamples};
  let db, ledger, current;
  function reopen() {
    db?.close();
    db = database(file);
    ledger = new Ledger(db, extension, info.release, sampleModels(samples));
    assert.equal(ledger.saveLine, 'abyssa-d5-30');
    current = ledger.mount(sessionId, crypto.randomUUID());
  }
  const record = () => unpack(ledger.readCheckpoint(current.checkpointId).game);
  const request = (action, payload) => {
    const {mountId, mountEpoch, branchId, checkpointId} = current;
    return {mountId, mountEpoch, branchId, sessionId, action, payload,
      expectedCheckpointId: checkpointId, clientRequestId: crypto.randomUUID()};
  };
  async function rejected(cmd, reason) {
    const result = await ledger.execute(cmd).then(response => {
      const {ok, error} = response.receipt.result;
      assert.equal(ok, false, cmd.action);
      return error.message;
    }, error => error.message);
    if (reason) assert.match(result, reason);
    assert.equal(ledger.view(sessionId).checkpointId, current.checkpointId);
  }
  async function send(action, payload, replay = false, cmd = request(action, payload)) {
    const {snapshot, receipt} = await ledger.execute(cmd).catch(error => {
      console.error(action, error.executionId && ledger.journal.events(error.executionId).slice(-1));
      throw error;
    });
    assert.equal(receipt.result.ok, true, JSON.stringify([action, payload, receipt.result.error]));
    if (replay) assert.equal((await ledger.execute(cmd)).receipt.replayed, true);
    if (action === 'performEncounter') {
      const events = ledger.journal.events(receipt.executionId);
      const task = events.find(e => e.kind === 'dispatch').data;
      assert.deepEqual([task.lane, task.executionScope, task.tier, task.trackId], ['direct_writer', 'isolated', 'lite', payload.id]);
      assert.deepEqual(events.filter(e => e.kind === 'model_start').map(e => e.data.role), ['writer']);
    }
    current = snapshot;
    return receipt.result;
  }
  function slot(operation, id, version = null) {
    const result = ledger.folio({...request('folio', {}), operation, slot: id, version, fork: operation === 'load'});
    if (result.snapshot) current = result.snapshot;
    return result.folio.slots.find(s => s.id === id);
  }
  const patrol = 'old-manor.maintenance';
  const equipmentCount = () => current.view.queries.shop.products.filter(p => p.delivery === 'equipment').length;
  function probeDirect(routeId) {
    const snapshot = ledger.readCheckpoint(current.checkpointId);
    const command = {type:'start-expedition', ...selection(routeId), runId:crypto.randomUUID(), itemIds:[]};
    const out = extension.apply(snapshot, 'play', command, undefined, undefined, crypto.randomUUID());
    assert.ok(out.result.ok, JSON.stringify(out.result.error));
    const view = extension.projectView(out.state);
    assert.equal(view.departure, undefined);
    assert.equal(view.encounter, undefined);
    const run = view.record.snapshot.run.state.run;
    assert.equal(run.commissionRewards, undefined);
    assert.deepEqual(run.supplies.map(s => s.charges), [4, 2]);
  }
  async function accept() {
    await send('planDay', {});
    await send('play', {type: 'advance-phase'});
    await send('play', {type: 'advance-phase'});
    const {eventId, locationId} = current.view.mansion.entrances.find(e => e.actorId === 'elora');
    assert.equal(current.view.commissions[0].state, 'offered');
    probeDirect(patrol);
    await send('enterScene', {eventId, locationId});
    await send('openScene', {eventId});
    while (!current.view.scene.readComplete) {
      const {cursor} = current.view.scene.currentTurn;
      await send('readScene', {type: 'advance', eventId, turn: 1, cursor});
    }
    const {decisionId} = await send('leaveScene', {eventId, decision: 'accept', choiceId: 'participate'});
    await send('confirmSceneSettlement', {decisionId});
    await waitIdle(ledger);
    current = ledger.view(sessionId);
    assert.equal(current.view.pendingSettlement, undefined);
    assert.ok(record().airpDirector.stageSettlement.affinity.some(a => a.actorId === 'elora' && a.value > 0));
    assert.equal(current.view.commissions[0].goal, '取回空药箱');
  }
  async function play(outcome, skip = false) {
    const {campaign: before, run} = record().snapshot;
    let steps = 0;
    while (current.view.record.snapshot.run && ++steps < 700) {
      const scene = current.view.encounter;
      if (scene) {
        const {id} = scene;
        const command = nextD5PlayCommand(catalog, record());
        await rejected(request('play', command), /Current node/);
        await send('enterEncounter', {id});
        if (skip) {
          await send('skipEncounter', {id});
          assert.equal(current.view.encounter, undefined);
          continue;
        }
        const before = record().airpDirector.stageSettlement;
        await send('performEncounter', {id}, true);
        await rejected(request('chooseEncounter', {id, index: 0}), /请读完/);
        const {text} = current.view.encounter;
        assert.ok(text.lines.some(line => line.speaker === 'kael'));
        for (let cursor = 0; cursor < text.lines.length; cursor++) {
          await send('readEncounter', {id, cursor});
          if (!cursor) {
            reopen();
            assert.equal(current.view.encounter.readCount, 1);
            await rejected(request('skipEncounter', {id}), /已演出/);
            await rejected(request('readEncounter', {id, cursor}), /阅读位置/);
          }
        }
        await send('chooseEncounter', {id, index: 0}, true);
        const after = record().airpDirector.stageSettlement;
        assert.equal(after.receipts.length, (before?.receipts.length ?? 0) + 1);
        for (const field of ['actors', 'affinity', 'openThreads']) assert.deepEqual(after[field], before?.[field] ?? []);
        // The same node can have a separate result on another fork of this departure.
        const exported = db.prepare('SELECT isolatedResult FROM checkpoints WHERE id = ?').all(current.checkpointId);
        assert.deepEqual(exported.map(row => JSON.parse(row.isolatedResult)), [
          {runId:scene.runId, nodeId:id, response:text.choices[0], knownBy:['kael']},
        ]);
        await rejected(request('play', {type:'undo', runRef: {kind:'expedition', id:scene.runId}}), /不能回滚/);
        continue;
      }
      // Bank the first reef layer before losing, so loss accounting is exercised.
      const state = record();
      const passive = outcome === 'wipe' && (run.state.run.routeId !== reef || state.snapshot.run.state.run.layer > 1);
      const move = nextD5PlayCommand(catalog, state, passive);
      if (move.type === 'choose-exit' && outcome === 'extracted') move.choice = 'leave';
      await send('play', move, move.type === 'settle-expedition');
      if (steps % 50 === 0) console.log('Battle', steps);
    }
    const {campaign, run: active} = record().snapshot;
    assert.equal(active, null);
    assert.equal(campaign.settlements.length, before.settlements.length + 1);
    const terminal = campaign.settlements.at(-1);
    assert.equal(terminal.runId, run.id);
    assert.equal(terminal?.outcome, outcome);
    const retained = outcome === 'wipe' ? Math.floor(terminal.bankedGold / 2) : terminal.bankedGold;
    assert.equal(terminal.totalGold, retained);
    assert.equal(terminal.lostBankedGold, terminal.bankedGold - retained);
    assert.equal(campaign.funds.party, before.funds.party + retained);
    assert.deepEqual(campaign.loot.filter(i => i.runId === run.id).map(i => i.instanceId),
      terminal.returnedLoot.map(i => i.instanceId));
    console.log(terminal.routeId, terminal.outcome, terminal.deepestLayer, steps, 'gold', retained,
      'loot', terminal.returnedLoot.length, current.checkpointId);
    return terminal;
  }
  function checkMedicineCase(terminal, accepted) {
    const {airpDirector: director} = record();
    const event = director.events.find(e => e.delivery);
    for (const field of ['actors', 'affinity', 'openThreads']) assert.deepEqual(director.stageSettlement[field], accepted[field]);
    assert.deepEqual(director.stageSettlement.receipts.slice(0, accepted.receipts.length), accepted.receipts);
    assert.equal(event.status, 'feedback');
    assert.equal(event.delivery.status, 'pending');
    assert.equal(event.delivery.runId, terminal.runId);
    assert.equal(director.questItems.length, 1);
    const [item] = director.questItems;
    assert.equal(item.status, 'owned');
    assert.equal(item.item.label, '空药箱');
    assert.equal(item.item.instanceId, event.delivery.itemInstanceId);
    assert.equal(item.receivedFactId, event.delivery.returnFactId);
    return event;
  }
  const selection = routeId => ({routeId, partyIds: catalog.data.initialParty,
    itemIds: ['item.food', 'item.potion']});
  async function depart(routeId, planned = request('planExpedition', selection(routeId))) {
    const before = current.view.record.snapshot.campaign;
    const shared = record().airpDirector.stageSettlement;
    await send('planExpedition', planned.payload, true, planned);
    assert.deepEqual(current.view.record.snapshot.campaign, before);
    const {planId} = current.view.departure;
    await rejected(request('departExpedition', {planId, partyIds: []}));
    await rejected(request('departExpedition', {planId, itemIds: []}));
    await rejected(request('departExpedition', {planId: 'expired'}));
    await rejected(request('play', {type:'advance-phase'}));
    const stale = request('departExpedition', {planId});
    reopen();
    await rejected(stale);
    await send('departExpedition', {planId}, true);
    const state = record();
    const job = state.airpGame.gm.jobs.at(-1);
    assert.equal(job.status, 'started');
    assert.equal(state.airpGame.preparation.documents.length, 0);
    assert.equal(job.stageRequestId, planned.clientRequestId);
    assert.deepEqual(job.frames[0].context.receipts, shared?.receipts ?? []);
    assert.deepEqual(job.frames[0].context.affinity, shared?.affinity ?? []);
    assert.deepEqual(job.frames[0].context.openThreads, shared?.openThreads ?? []);
    await rejected(request('departExpedition', {planId}));
    assert.equal(job.prepared.proposal.events.length, 0);
    assert.deepEqual(
      state.snapshot.run.state.run.supplies.map(x => x.charges),
      planned.payload.itemIds.map(id => catalog.data.journey.items[id].capacity),
    );
    for (const id of planned.payload.itemIds) {
      const charges = campaign => campaign.supplies.find(s => s.definitionId === id)?.charges ?? 0;
      assert.equal(charges(state.snapshot.campaign), charges(before));
    }
    console.log('Started', routeId, job.frames[0].context.rules.appraisalSlots.length, 'appraisal slots');
  }
  // Select a legal request whose real second-layer drop will share an economic template.
  // Neither the seed nor the resulting slots are sent by the client.
  async function matchingTrip(routeId, definitionId) {
    const {expeditionAppraisalSlots} = await load('game-core/session/index');
    const {canonicalJson, sha256} = await load('game-core/contracts/index');
    for (let attempt = 0; attempt < 500; attempt++) {
      const cmd = request('planExpedition', selection(routeId));
      const runId = cmd.clientRequestId;
      const seed = Number.parseInt(sha256(canonicalJson([record().head, runId])).slice(0, 8), 16);
      const slots = expeditionAppraisalSlots(catalog, {runId, routeId, seed});
      if (slots.length === 2 && (!definitionId || slots[0].baseDefinitionId === definitionId)) return cmd;
    }
    throw Error('No matching second-layer reward found');
  }
  async function trade() {
    const shopId = 'shop.mansion';
    const {loot} = current.view.queries.shop;
    const items = loot.items.filter(i => i.generatedAppraisal);
    assert.ok(items.length > 0);
    for (const item of items) {
      const {instanceId, appraisalFee} = item;
      const payload = {shopId, instanceId, quoteVersion: loot.quoteVersion};
      assert.equal(item.generatedAppraisal.identified, null);
      const funds = current.view.record.snapshot.campaign.funds.party;
      await send('play', {type: 'appraise-loot', ...payload}, true);
      const appraised = current.view.queries.shop.loot.items.find(i => i.instanceId === instanceId);
      assert.ok(appraised.generatedAppraisal.identified);
      await rejected(request('play', {type:'sell-loot', ...payload, quantity:2}), /逐件出售/);
      await send('play', {type: 'sell-loot', ...payload}, true);
      assert.ok(!current.view.queries.shop.loot.items.some(i => i.instanceId === instanceId));
      assert.equal(current.view.record.snapshot.campaign.funds.party, funds - appraisalFee + appraised.salePrice);
    }
  }
  const reef = 'tide-reef.ordinary';
  try {
    reopen();
    await send('start', {startAt: 'hub', playerName: '旅人'});
    if (process.argv.includes('--repeat')) {
      await depart(reef, await matchingTrip(reef));
      const first = await play('extracted');
      const prior = record().snapshot.campaign.loot.find(i => i.runId === first.runId && i.grantId.endsWith(':curio'));
      await depart(reef, await matchingTrip(reef, prior.definitionId));
      const second = await play('extracted');
      reopen();
      const pair = record().snapshot.campaign.loot.filter(i => i.definitionId === prior.definitionId && i.grantId.endsWith(':curio'));
      assert.equal(pair.length, 2);
      assert.equal(new Set(pair.map(item => item.instanceId)).size, 2);
      assert.deepEqual(new Set(pair.map(item => item.runId)), new Set([first.runId, second.runId]));
      assert.equal(current.view.queries.shop.loot.items.filter(i => i.generatedAppraisal).length, 2);
      await trade();
      console.log('Same-template drops across two trips, restart, per-instance appraisal and sale passed');
      return;
    }
    assert.equal(equipmentCount(), 3);
    if (process.argv.includes('--direct')) {
      const shopId = 'shop.mansion';
      const stock = () => record().snapshot.campaign.supplies.map(item => [item.definitionId, item.charges]);
      await send('play', {type:'purchase-product', shopId, productId:'product.item.ward',
        quantity:3, day:1, quoteVersion:1, scheduleVersion:1}, true);
      assert.deepEqual(stock(), [['item.ward',4]]);
      for (let i = 0; i < 3; i++) await send('play', {type:'advance-phase'});
      assert.equal(current.view.mansion.phase, 'night');
      await send('play', {type:'start-expedition', ...selection(reef), itemIds:['item.ward'], runId:crypto.randomUUID()}, true);
      reopen();
      assert.deepEqual(stock(), [['item.ward',2]]);
      assert.equal(current.view.mansion.autoPlanDay, false);
      const run = record().snapshot.run.state.run;
      assert.deepEqual(run.supplies.map(i => [i.definitionId,i.charges]), [['item.ward',2], ['item.food',4], ['item.potion',2]]);
      const terminal = await play('cleared');
      reopen();
      assert.deepEqual(stock(), [['item.ward',4]]);
      assert.deepEqual(record().snapshot.campaign.clock, {day:2, phase:'dawn'});
      assert.equal(current.view.mansion.autoPlanDay, true);
      assert.equal(equipmentCount(), 6);
      assert.equal(record().snapshot.campaign.manor.takeover, null);
      assert.equal(record().snapshot.campaign.chapterClaim, null);
      assert.ok(!record().snapshot.campaign.availableCharacterIds.includes('marietta'));
      const {loot} = current.view.queries.shop;
      const curios = loot.items.filter(i => i.runId === terminal.runId && i.appraisable && !i.resultId);
      assert.ok(curios.length);
      for (const item of curios) {
        assert.ok(!item.generatedAppraisal);
        const input = {shopId, instanceId:item.instanceId, quoteVersion:loot.quoteVersion};
        const balance = record().snapshot.campaign.funds.party;
        await send('play', {type:'appraise-loot', ...input}, true);
        const identified = current.view.queries.shop.loot.items.find(i => i.instanceId === item.instanceId);
        assert.ok(identified.resultId);
        await send('play', {type:'sell-loot', ...input}, true);
        assert.equal(record().snapshot.campaign.funds.party, balance - item.appraisalFee + identified.salePrice);
      }
      reopen();
      assert.ok(!current.view.queries.shop.loot.items.some(i => curios.some(c => c.instanceId === i.instanceId)));
      assert.equal(db.prepare("SELECT count(*) AS n FROM execution_events WHERE kind='model_start'").get().n, 0);
      console.log('Direct trip, stock, restart, unlocked equipment and ordinary appraisal/sale passed', curios.length);
      return;
    }
    const initial = slot('save', '1');
    if (!patrolOnly) {
      await rejected(request('departExpedition', {planId:'missing'}));
      await rejected(request('planExpedition', {...selection(reef), seed:123}));
      await send('planExpedition', selection(reef));
      const cancelled = current.view.departure.planId;
      await send('cancelExpedition', {planId: cancelled}, true);
      await rejected(request('departExpedition', {planId: cancelled}));
      assert.equal(current.view.record.snapshot.run, null);
      await depart(reef);
      assert.equal(record().airpGame.gm.jobs.at(-1).frames[0].context.rules.commissions.length, 0);
      const reefStart = slot('save', '2');
      const cleared = await play('cleared');
      assert.equal(equipmentCount(), 6);
      probeDirect(reef);
      for (const eventId of ['event.demo.preparation-gift','event.growth.eustice.lv2']) {
        await rejected(request('play',{type:'begin-story',eventId,basisId:cleared.id}));
      }
      assert.equal(record().snapshot.campaign.giftGrantId, null);
      assert.equal(record().snapshot.campaign.growthGrants.length, 0);
      assert.equal(record().airpDirector.questItems?.length ?? 0, 0);
      await trade();
      slot('load', '2', reefStart.version);
      const early = await play('extracted', true);
      assert.equal(early.deepestLayer, 2);
      assert.equal(record().airpDirector.questItems?.length ?? 0, 0);
      slot('load', '2', reefStart.version);
      const lost = await play('wipe', true);
      assert.equal(lost.deepestLayer, 2);
      reopen();
      assert.deepEqual(record().snapshot.campaign.settlements.at(-1), lost);
      assert.equal(record().airpDirector.questItems?.length ?? 0, 0);
      assert.equal(current.view.commissions.length, 0);
      slot('load', '1', initial.version);
    }
    await accept();
    const accepted = record().airpDirector.stageSettlement;
    assert.equal(current.view.commissions[0].state, 'ready');
    probeDirect(reef);
    await rejected(request('play', {type:'start-expedition', ...selection(patrol), runId:'no-ticket'}), /出征安排/);
    await send('planExpedition', selection(patrol));
    const cancelled = current.view.departure.planId;
    await send('cancelExpedition', {planId:cancelled}, true);
    await rejected(request('departExpedition', {planId:cancelled}));
    assert.equal(current.view.commissions[0].state, 'ready');
    probeDirect(reef);
    await depart('old-manor.maintenance');
    const plan = record().airpGame.gm.jobs.at(-1).frames[0].context.rules;
    assert.equal(plan.schedule.budget.lightIds.length, 1);
    assert.equal(plan.schedule.budget.focusIds.length, 1);
    assert.equal(plan.commissions.length, 1);
    assert.equal(plan.commissions[0].slotId, 'slot:3:0:cleared');
    const patrolStart = slot('save', '3');
    await play('wipe');
    assert.equal(record().airpDirector.questItems?.length ?? 0, 0);
    const failed = record().airpDirector.events.find(e => e.actionOutcome === 'failed');
    assert.equal(failed.status, 'feedback');
    assert.ok(!failed.delivery);
    const eventId = failed.id;
    const entrance = () => current.view.mansion.entrances.find(e => e.eventId === eventId);
    for (let i=0; i<4 && !entrance(); i++) await send('play', {type:'advance-phase'});
    await send('enterScene', {eventId, locationId:entrance().locationId});
    await send('openScene',{eventId});
    while (!current.view.scene.readComplete) {
      await send('readScene', {type:'advance', eventId, turn:1, cursor: current.view.scene.currentTurn.cursor});
    }
    const {decisionId} = await send('leaveScene', {eventId,decision:'finish'});
    await send('localSceneSettlement',{decisionId});
    assert.equal(current.view.commissions[0].registered, true);
    await rejected(request('deliverCommission',{eventId}));
    slot('load', '3', patrolStart.version);
    const victory = await play('cleared');
    assert.equal(victory.deepestLayer, 5);
    assert.equal(record().snapshot.campaign.chapterClaim, null);
    assert.ok(!record().snapshot.campaign.availableCharacterIds.includes('marietta'));
    assert.equal(equipmentCount(), 9);
    assert.equal(record().snapshot.campaign.manor.takeover, null);
    reopen();
    assert.equal(checkMedicineCase(victory, accepted).id, eventId);
    await rejected(request('deliverCommission', {eventId}));
    slot('load', '3', patrolStart.version);
    const terminal = await play('extracted');
    const saved = slot('save', '4');
    reopen();
    assert.equal(terminal.deepestLayer, 3);
    const event = checkMedicineCase(terminal, accepted);
    probeDirect(patrol);
    probeDirect(reef);
    assert.equal(event.id, eventId);
    assert.equal(current.checkpointId, saved.checkpointId);
    console.log(JSON.stringify({sessionId, branchId: current.branchId, checkpointId: saved.checkpointId, runId: terminal.runId,
      eventId: event.id, delivery: event.delivery, server: info.entries.server.sha256,
      maxBytes: db.prepare('SELECT max(length(cast(stateJson as blob))) AS size FROM checkpoints').get().size}));
  } finally {
    db.close();
  }
  if (handoff) {
    await mkdir(handoff, {recursive: true});
    await copyFile(file, join(handoff, 'stage.sqlite'), constants.COPYFILE_EXCL);
  }
  return file;
}
