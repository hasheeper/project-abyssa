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
  const patrolSample = structuredClone(samples.gm['expedition:patrol:2']);
  samples.gm['expedition:patrol:2'] = patrolSample;
  // The exit is a separate beat.
  patrolSample.input.nodes.push({slotId:'slot:3:1:exit', companion:1, objectiveId:null,
    itemDescription:null, intent:'在岔路口短暂商量去留。'});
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
    if (action === 'performEncounter' || action === 'respondEncounter') {
      const events = ledger.journal.events(receipt.executionId);
      const task = events.find(e => e.kind === 'dispatch').data;
      assert.deepEqual([task.lane, task.executionScope, task.tier, task.trackId], ['direct_writer', 'isolated', 'lite', payload.id]);
      assert.deepEqual(events.filter(e => e.kind === 'model_start').map(e => e.data.role), ['writer']);
    } else if (['play', 'chooseEncounter', 'readEncounter', 'finishEncounter'].includes(action) && current.view.record?.snapshot.run) {
      assert.ok(!ledger.journal.events(receipt.executionId).some(e => e.kind === 'model_start'));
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
  function checkScene(id, outcome) {
    const checkpoint = ledger.readCheckpoint(current.checkpointId);
    const event = {action:'performEncounter', payload:{id}};
    const writer = extension.agent.projectWriter(checkpoint, event, {}, extension.readLoreCatalog());
    assert.ok(!writer.loreBooks.some(book => book.entries.some(e => e.active && e.id.endsWith('-past'))));
    const situation = JSON.parse(writer.slots.character_and_scene.find(s => s.id === 'offer').text);
    const {leads, supporting, timing, giver, previous, battle, carried} = situation;
    const {party} = record().snapshot.run.state.run;
    const alive = party.filter(p => p.id !== 'kael' && p.hp > 0).map(p => p.id);
    assert.deepEqual([...leads, ...supporting].sort(), alive.sort());
    assert.deepEqual(extension.agent.audience(checkpoint, event), [...leads, ...supporting]);
    assert.ok(leads.length >= 1 && leads.length <= 2);
    const profile = writer.preset.generationProfileRef;
    assert.equal(profile, 'abyssa-r8:expedition:' + leads[0]);
    const raw = samples.writer[profile];
    if (timing === 'arrive') {
      assert.equal(battle, undefined);
      assert.deepEqual(previous, []);
    }
    if (giver) {
      const elora = party.find(p => p.id === 'elora');
      assert.deepEqual(giver, {id:'elora', status: !elora ? '留守' : elora.hp ? '同行' : '倒地'});
      if (elora?.hp && timing !== 'exit') assert.equal(leads[0], 'elora');
      if (!elora?.hp) assert.throws(() => writer.decode(raw.replace('<choice/>', '<cue speaker="elora"/>「等等。」\n<choice/>')), /未在场/);
      if (timing === 'cleared') {
        assert.deepEqual(battle.enemies, ['执盘侍者', '执盘侍者', '缝补女佣']);
        assert.equal(situation.found[0].label, '空药箱');
        assert.equal(situation.found[0].justFound, true);
        assert.equal(previous[0].selected, '点头应一声');
        assert.match(previous[0].response[0].text, /那你坐这边/);
        assert.ok(previous[0].lines.some(line => line.speaker === 'kael'));
        assert.ok(!JSON.stringify(previous).includes('示意自己还有余力'));
        assert.equal(carried.length, 1);
        if (!elora) {
          assert.equal(battle.rounds, 3);
          assert.ok(!previous[0].lines.some(l => l.speaker === 'elora'));
        } else if (outcome === 'extracted') {
          assert.equal(battle.rounds, 7);
          assert.deepEqual(battle.downed, ['norma', 'elora']);
          assert.equal(battle.spent.length, 1);
          assert.equal(battle.hpChanges.reduce((total, p) => total + p.damage, 0), 7);
          assert.deepEqual(leads, ['eustice']);
          for (const hp of battle.hpChanges) {
            assert.equal(hp.before - hp.damage + hp.healed, hp.after);
            assert.equal(hp.after, party.find(p => p.id === hp.id).hp);
          }
        } else {
          assert.equal(battle.rounds, 1);
          assert.deepEqual([battle.downed, battle.spent, battle.hpChanges], [[], [], []]);
          assert.deepEqual(leads, ['elora', 'norma']);
        }
        for (const item of carried) {
          assert.deepEqual(Object.keys(item).sort(), ['appearance', 'justFound', 'unknownName']);
          assert.equal(item.justFound, true);
          assert.ok(item.unknownName && item.appearance);
        }
        assert.doesNotMatch(JSON.stringify(situation), /潮痕铜扣|六角旧罗盘|knownResultId|slotKey|船锚印/);
        console.log('Medicine case', giver.status, leads, battle, carried.length);
      } else if (timing === 'exit') {
        assert.equal(battle, undefined);
        assert.equal(carried[0].justFound, false);
        assert.equal(situation.found[0].justFound, false);
        assert.equal(previous.length, 2);
      }
    }
    return {profile, timing, cameo:supporting[0], readers:['kael', ...leads, ...supporting]};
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
        const {profile, timing, cameo, readers} = checkScene(id, outcome);
        if (steps === 1 && (skip || outcome === 'wipe')) {
          const original = samples.writer[profile];
          samples.writer[profile] = original.replace('<cue speaker="narrator"/>', '');
          await rejected(request('performEncounter', {id}));
          samples.writer[profile] = original;
          reopen();
          assert.equal(current.view.encounter.text, null);
        }
        if (skip) {
          await send('skipEncounter', {id});
          assert.equal(current.view.encounter, undefined);
          continue;
        }
        const before = record().airpDirector.stageSettlement;
        const original = samples.writer[profile];
        if (cameo) samples.writer[profile] = original.replace('<choice/>', '<cue speaker="' + cameo + '"/>「我守着这边。」\n<choice/>');
        await send('performEncounter', {id}, true);
        samples.writer[profile] = original;
        await rejected(request('chooseEncounter', {id, index: 0}), /请读完/);
        const {text} = current.view.encounter;
        assert.ok(text.lines.some(line => line.speaker === 'kael'));
        if (cameo) assert.ok(text.lines.some(line => line.speaker === cameo));
        for (let cursor = 0; cursor < text.lines.length; cursor++) {
          await send('readEncounter', {id, cursor});
          if (!cursor) {
            reopen();
            assert.equal(current.view.encounter.readCount, 1);
            await rejected(request('skipEncounter', {id}), /已演出/);
            await rejected(request('readEncounter', {id, cursor}), /阅读位置/);
          }
        }
        assert.equal(text.choices.length, 3);
        assert.doesNotMatch(JSON.stringify(current.view), /那你坐这边|那我跟上/);
        const custom = timing === 'exit' || outcome === 'wipe';
        const response = custom ? '替我看一下身后。' : text.choices[0];
        await send('chooseEncounter', custom ? {id, text: response} : {id, index: 0}, true);
        reopen();
        assert.equal(current.view.encounter.response.text, response);
        await rejected(request('chooseEncounter', {id, index: 1}));
        assert.equal(record().airpDirector.stageSettlement?.receipts.length ?? 0, before?.receipts.length ?? 0);
        if (custom) {
          const key = profile.replace('expedition:', 'expedition:reply:');
          const original = samples.writer[key];
          samples.writer[key] = '未完成';
          await rejected(request('respondEncounter', {id}));
          samples.writer[key] = original;
          reopen();
          assert.equal(current.view.encounter.response.waiting, true);
          if (outcome !== 'wipe') await send('respondEncounter', {id}, true);
        } else {
          assert.match(current.view.encounter.response.lines[0].text, /那你坐这边/);
          assert.doesNotMatch(JSON.stringify(current.view), /那我跟上/);
        }
        if (outcome !== 'wipe') {
          await send('readEncounter', {id, cursor:text.lines.length});
          reopen();
          assert.equal(current.view.encounter.readCount, text.lines.length + 1);
          const node = Object.values(record().airpGame.nodes).flatMap(group => group.jobs).find(job => job.id === id);
          assert.doesNotMatch(JSON.stringify(node.text), /那我跟上|干净的石头|紧了紧靴带/);
          if (outcome !== 'extracted') await send('readEncounter', {id, cursor:text.lines.length + 1});
        }
        await send('finishEncounter', {id}, true);
        await rejected(request('finishEncounter', {id}));
        if (outcome === 'extracted') assert.doesNotMatch(JSON.stringify(record().airpGame.nodes), /干净的石头|紧了紧靴带/);
        const after = record().airpDirector.stageSettlement;
        assert.deepEqual(after.memories.at(-1).points[0].knownBy, readers);
        assert.equal(after.receipts.length, (before?.receipts.length ?? 0) + 1);
        for (const field of ['actors', 'affinity', 'openThreads']) assert.deepEqual(after[field], before?.[field] ?? []);
        // The same node can have a separate result on another fork of this departure.
        const exported = db.prepare('SELECT isolatedResult FROM checkpoints WHERE id = ?').all(current.checkpointId);
        assert.deepEqual(exported.map(row => JSON.parse(row.isolatedResult)), [
          {runId:scene.runId, nodeId:id, response, knownBy:readers},
        ]);
        await rejected(request('play', {type:'undo', runRef: {kind:'expedition', id:scene.runId}}), /不能回滚/);
        continue;
      }
      // Bank the first reef layer before losing, so loss accounting is exercised.
      const state = record();
      const {run: partyRun, encounter} = state.snapshot.run.state;
      const passive = outcome === 'wipe' && (partyRun.routeId !== reef || partyRun.layer > 1) ||
        outcome === 'extracted' && partyRun.routeId === patrol && partyRun.party.some(p => p.id === 'elora') &&
        partyRun.layer === 3 && encounter?.round <= 2;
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
    assert.equal(event.status, 'ready');
    assert.equal(event.role, 'result');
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
    assert.deepEqual(current.view.mansion.greetings, {});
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
    const opening = request('start', {startAt: 'hub', playerName: '旅人'});
    opening.clientRequestId = '845cd463-c140-4b25-9b22-c2ae44c2d001';
    await send('start', opening.payload, false, opening);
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
    // Repeatable request IDs give the same legal loot and battle rolls on both forks.
    const ready = slot('save', '8');
    const away = request('planExpedition', {...selection(patrol), partyIds:catalog.data.initialParty.filter(id => id !== 'elora')});
    away.clientRequestId = '9950d24b-0402-4b53-96f2-7055a1220003';
    patrolSample.input.nodes[1].companion = [1, 2];
    await depart(patrol, away);
    checkMedicineCase(await play('extracted'), accepted);
    assert.match(current.view.mansion.greetings.elora, /回来啦/);
    await send('play', {type:'advance-phase'});
    assert.deepEqual(current.view.mansion.greetings, {});
    slot('load', '8', ready.version);
    // Both planned leads fall together if the first two rounds are passed.
    patrolSample.input.nodes[1].companion = [2, 4];
    const together = request('planExpedition', selection(patrol));
    together.clientRequestId = '9950d24b-0402-4b53-96f2-7055a1220020';
    await depart(patrol, together);
    const plan = record().airpGame.gm.jobs.at(-1).frames[0].context.rules;
    assert.equal(plan.schedule.budget.lightIds.length, 1);
    assert.equal(plan.schedule.budget.focusIds.length, 1);
    assert.equal(plan.commissions.length, 1);
    assert.equal(plan.commissions[0].slotId, 'slot:3:0:cleared');
    const patrolStart = slot('save', '3');
    await play('wipe');
    assert.equal(record().airpDirector.questItems?.length ?? 0, 0);
    const eventId = current.view.commissions[0].id;
    const failed = record().airpDirector.events.find(e => e.id === eventId);
    assert.equal(failed.status, 'waiting-action');
    assert.ok(!failed.delivery && !failed.binding);
    assert.equal(current.view.commissions[0].state, 'ready');
    assert.match(current.view.mansion.greetings.elora, /绷带/);
    await send('planExpedition', selection(patrol));
    assert.equal(current.view.departure.objectives.length, 1);
    await send('cancelExpedition', {planId:current.view.departure.planId});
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
    assert.match(current.view.mansion.greetings.elora, /走到底了/);
    await rejected(request('deliverCommission', {eventId}));
    slot('load', '3', patrolStart.version);
    const terminal = await play('extracted');
    const saved = slot('save', '4');
    reopen();
    assert.equal(terminal.deepestLayer, 3);
    const event = checkMedicineCase(terminal, accepted);
    assert.match(current.view.mansion.greetings.elora, /自己包一下/);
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
