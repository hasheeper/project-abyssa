import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

// Use the installed Stage checkout's loader and SQLite ledger, never a mock port.
const stage = resolve(process.env.KOMA_STAGE_ROOT ?? '../koma-stage');
const requireStage = createRequire(resolve(stage, 'package.json'));
const { tsImport } = requireStage('tsx/esm/api');
const source = name => tsImport(resolve(stage, 'packages/server/src/' + name + '.ts'), import.meta.url);
const { database } = await source('database');
const { Ledger } = await source('ledger');
const { loadApp } = await source('app-package');
const { extension, info } = await loadApp(resolve('dist-koma/abyssa.koma-app'));
const directory = await mkdtemp(resolve(tmpdir(), 'abyssa-stage-'));
const file = resolve(directory, 'stage.sqlite');
const vite = await createServer({configFile: false, optimizeDeps: {noDiscovery: true}, server: {middlewareMode: true, ws: false, hmr: false, watch: null}, appType: 'custom'});
const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
const { ESTATE_AIRP_CATALOG: catalog } = await load('game-runtime/estate-context');
assert.equal(catalog.ref.digest, '0da4d991f84bd129d6bf12cc254caaa4790d73e8a715ef4046bb64ca2a584e25');
const { householdDirectorDocuments } = await load('content/presentation/airp/household-documents');
const { tibbyAppraisalReference } = await load('content/presentation/airp/appraisal-reference');
const digest = text => createHash('sha256').update(text).digest('hex');
assert.equal(householdDirectorDocuments.length, 19);
for (const document of householdDirectorDocuments) assert.equal(digest(document.text), document.sha256, document.path);
assert.equal(digest(tibbyAppraisalReference.text), tibbyAppraisalReference.digest);
console.log('Content 28 and 20 author source checksums passed');
let db = database(file);
let ledger = new Ledger(db, extension, info.release);
let current;
function request(action, payload) {
  const { mountId, sessionId, branchId, mountEpoch, checkpointId } = current;
  return {mountId, sessionId, branchId, mountEpoch, expectedCheckpointId: checkpointId,
    action, payload, clientRequestId: crypto.randomUUID()};
}
async function commit(payload, action = 'play') {
  const result = await ledger.execute(request(action, payload));
  assert.equal(result.receipt.result.ok, true, JSON.stringify([payload, result.receipt.result.error]));
  current = result.snapshot;
  return result.receipt;
}
function slot(operation, id, version, options = {}) {
  const result = ledger.folio({...request('folio', {}), operation, slot: id, version, ...options});
  if (result.snapshot) current = result.snapshot;
  return result.folio.slots.find(s => s.id === id);
}
async function start(startAt) {
  current = ledger.mount(startAt, 'mount-' + startAt);
  assert.equal(current.view.route, 'title');
  await commit({startAt, playerName: '旅人'}, 'start');
  assert.equal(current.view.record.contentRef.digest, catalog.ref.digest);
  assert.equal(current.view.record.snapshot.campaign.playerName, '旅人');
}
function checkPatrolAccess() {
  const {record, queries} = current.view;
  assert.equal(record.snapshot.campaign.manor.takeover, null);
  assert.equal(queries.journey.defaultRouteId, 'old-manor.maintenance');
  assert.equal(queries.memory.canBegin, false);
  assert.ok(!queries.journey.destinations.some(d => d.routeId === 'old-manor.first-clear' && d.available));
}
async function tutorial() {
  const {g2Next} = await load('game-core/session/testing/tide-guided-g2');
  const {g2Command, g2RunRef} = await load('game-application/testing/tide-guided-g2-playthrough');
  await start('tutorial');
  const {routeId, partyIds, itemIds} = current.view.queries.tutorial;
  await commit({type: 'start-expedition', runId: g2RunRef.id, routeId, partyIds, itemIds});
  let steps = 0;
  while (steps++ < 500) {
    const state = current.view.record.snapshot.run.state;
    const op = g2Next(catalog, state);
    if (!op) {
      assert.equal(state.tutorial.stage, 'claimable');
      await commit({type: 'settle-expedition', runRef: g2RunRef, terminalRef: state.result.id});
      break;
    }
    await commit(g2Command(op));
    if (steps % 40 === 0) console.log('Tutorial step', steps);
  }
  const {snapshot} = current.view.record;
  assert.equal(snapshot.run, null);
  assert.equal(snapshot.campaign.funds.public, 500000);
  checkPatrolAccess();
  assert.equal(current.view.queries.codex.status, 'ready');
  assert.equal(current.view.queries.memoryJournal.status, 'ready');
  console.log('Tutorial settled', steps, 'steps, checkpoint bytes',
    db.prepare('SELECT length(cast(stateJson as blob)) AS size FROM checkpoints WHERE id=?').get(current.checkpointId).size);
}

async function firstVisit() {
  const shopId = 'shop.mansion';
  const initial = current.view.record.snapshot.campaign.funds.party;
  const visit = () => current.view.record.snapshot.campaign.shopVisit;
  assert.ok(current.view.queries.shop.firstVisit?.canBegin);
  await commit({type: 'begin-shop-visit', shopId});
  assert.equal(current.view.route, 'shop');
  const visitSlot = slot('save', '1', null);
  const begin = performance.now();
  slot('load', '1', visitSlot.version, {fork: true});
  assert.equal(current.view.route, 'shop');
  assert.equal(visit().status, 'active');
  console.log('First visit branch restore ms', Math.round(performance.now() - begin));
  for (let n = 0; n < 90 && visit().status === 'active'; n++) {
    const {phase, step} = visit();
    if (phase === 'appraise' || phase === 'sell') {
      const type = phase === 'appraise' ? 'appraise-shop-visit' : 'sell-shop-visit';
      await commit({type, shopId, quoteVersion: current.view.queries.shop.loot.quoteVersion});
    } else {
      const choice = phase === 'valuation' && step === 17 ? 'A' : 'continue';
      await commit({type: 'advance-shop-visit', shopId, phase, step, choice});
    }
  }
  assert.equal(visit().status, 'completed');
  assert.equal(current.view.record.snapshot.campaign.funds.party - initial, 2202);
  assert.equal(current.view.queries.shop.firstVisit, null);
  assert.equal(current.view.route, 'menu');
  const sizes = db.prepare(`SELECT count(*) AS checkpoints, sum(length(CAST(stateJson AS blob))) AS totalBytes,
    max(length(CAST(stateJson AS blob))) AS maxBytes FROM checkpoints WHERE sessionId=?`).get(current.sessionId);
  console.log('Tutorial and first visit checkpoint sizes', sizes);
  const reopen = performance.now();
  slot('load', '1', visitSlot.version, {fork: true});
  assert.equal(current.view.route, 'shop');
  assert.equal(visit().status, 'active');
  assert.equal(current.view.record.snapshot.campaign.funds.party, initial);
  console.log('Restore before appraisal after sale ms', Math.round(performance.now() - reopen));
  console.log('First shop visit, appraisal, choice A and single sale passed');
}

// Reusing the same checkpoint for all 32 slots hides repeated full-history
// replays. Exercise real tutorial checkpoints and then read with a fresh module.
async function distinctSlots() {
  const origin = current;
  const points = db.prepare('SELECT id FROM checkpoints WHERE sessionId=? ORDER BY rowid').all(origin.sessionId);
  const first = slot('list', '1');
  const durations = [];
  for (let i = 1; i <= 32; i++) {
    current = ledger.mount(origin.sessionId, 'slot-' + i, undefined, {
      branchId: origin.branchId, expectedHead: origin.checkpointId, checkpointId: points[i * 3].id, fork: true,
    });
    const begin = performance.now();
    const saved = slot('save', String(i), i === 1 ? first.version : null);
    assert.equal(saved.checkpointId, points[i * 3].id);
    durations.push(performance.now() - begin);
  }
  const entry = pathToFileURL(resolve('dist-koma/abyssa.koma-app/server/index.mjs'));
  const fresh = await import(entry.href + '?cold-folio');
  const cold = new Ledger(db, fresh.extension, info.release);
  const begin = performance.now();
  const list = cold.readFolio(origin.sessionId);
  const coldMs = performance.now() - begin;
  assert.equal(new Set(list.slots.map(s => s.checkpointId)).size, 32);
  assert.equal(new Set(list.slots.map(s => s.summary.meta.head.revision)).size, 32);
  const again = performance.now();
  assert.deepEqual(cold.readFolio(origin.sessionId), list);
  const warmMs = performance.now() - again;
  const last = list.slots.find(s => s.id === '32');
  const startLoad = performance.now();
  const {snapshot} = cold.folio({...request('folio', {}), operation: 'load', slot: last.id, version: last.version, fork: true});
  const loadMs = performance.now() - startLoad;
  assert.deepEqual(snapshot.view.record.head, last.summary.meta.head);
  assert.deepEqual(snapshot.view.record.snapshot, current.view.record.snapshot);
  console.log('32 distinct slots (ms), max save / cold / warm / load:', Math.round(Math.max(...durations)),
    Math.round(coldMs), Math.round(warmMs), Math.round(loadMs));
  assert.ok(Math.max(...durations, coldMs, warmMs, loadMs) < 12_000, 'Stage folio timeout');
}

async function dice() {
  const funds = current.view.record.snapshot.campaign.funds;
  const send = payload => commit(payload, 'dice');
  await send({type: 'deal'});
  assert.deepEqual(current.view.dice.opponent.dice, [1, 1, 1, 1, 1]);
  const bet = async () => {
    for (let n = 0; n < 3 && current.view.dice.betting; n++) {
      await send({type: 'bet', action: current.view.dice.betting.currentBet ? 'call' : 'check'});
    }
  };
  await bet();
  await send({type: 'toggle', index: 0});
  const locked = current.view.dice.player.dice[0];
  await send({type: 'public'});
  assert.equal(current.view.dice.player.dice[0], locked);
  await send({type: 'private', reroll: true});
  await bet();
  const table = current.view.dice;
  assert.equal(table.phase, 'settled');
  assert.equal(table.bankroll.player + table.bankroll.opponent, 1000);
  await send({type: 'deal'});
  await send({type: 'bet', action: 'fold'});
  assert.equal(current.view.dice.winner, 'opponent');
  assert.deepEqual(current.view.record.snapshot.campaign.funds, funds);
  console.log('Dice: two streets, locked dice, settlement, next hand and fold passed');
}

// Stop the old fixture before opening the offer. All prose and reading blocks
// below must come from the packaged Stage agent and its journal.
async function writer() {
  const {checkBindings, checkDelivery, checkLore} = await import('./lib/check-koma-writer.mjs');
  const {sampleModels} = await source('mock-models');
  const {ModelSettings} = await source('model-settings');
  const {commissionOffer} = await load('game-application/testing/airp-commission-fixture');
  const {pack, unpack} = await load('koma-app/checkpoint');
  const {sceneLore} = await load('koma-app/lore');
  const copy = resolve(directory, 'isolated.koma-app');
  await cp(resolve('dist-koma/abyssa.koma-app'), copy, {recursive:true});
  const {extension:app, samples, info} = await loadApp(copy, {dataDir:directory});
  assert.deepEqual(info.entries.publicDirs, ['web']);
  assert.ok(app.internalActions.includes('deliverSceneTurn'));
  assert.ok(app.floorActions.includes('enterScene'));
  assert.ok(app.floorActions.includes('deliverSceneTurn'));
  await checkLore(directory, app, sceneLore);
  checkBindings(directory, ModelSettings);

  const f = await commissionOffer(28);
  const state = {game:pack(f.raw()),dice:null};
  const payload = {eventId:f.eventId, locationId:'plaza'};
  const raw = samples.writer['abyssa-r8'];
  const malformed = raw.replace('"/>', '">');
  const mock = text => sampleModels({...samples,writer:{'abyssa-r8':text}});
  function repairWith(text) {
    const draft = mock(malformed), repair = mock(text);
    const run = (role,...args) => (role === 'repair' ? repair : draft)(role,...args);
    return Object.assign(run, {mock:true});
  }
  function mount(name, models) {
    ledger = new Ledger(db, app, info.release, models);
    current = ledger.mount(name, name, state);
  }
  async function rejected(command, roles) {
    await assert.rejects(ledger.execute(command), error => {
      const events = ledger.journal.events(error.executionId);
      assert.deepEqual(events.filter(e => e.kind === 'model_start').map(e => e.data.role), roles);
      return true;
    });
    assert.equal(ledger.view(current.sessionId).checkpointId, current.checkpointId);
  }
  mount('writer', sampleModels(samples));
  const before = slot('save', '1', null);
  await rejected(request('enterScene', {...payload,locationId:'shop'}), []);
  await rejected(request('enterScene', {...payload,actorIds:['norma']}), []);
  const entered = await ledger.execute(request('enterScene', payload));
  assert.ok(entered.receipt.floorId);
  assert.equal(entered.snapshot.activeZone.zoneId, entered.receipt.floorId);
  assert.equal(entered.snapshot.activeZone.zoneTurn, 0);
  current = entered.snapshot;
  const command = request('openScene', {eventId: f.eventId});
  const out = await ledger.execute(command);
  const events = ledger.journal.events(out.receipt.executionId);
  checkDelivery(events, out.snapshot, raw);
  assert.ok(out.receipt.floorId);
  assert.equal(out.snapshot.activeZone.zoneTurn, 1);
  assert.equal((await ledger.execute(command)).receipt.replayed, true);
  assert.deepEqual(out.snapshot.view.record, current.view.record);
  assert.deepEqual(out.snapshot.view.queries.memoryJournal, current.view.queries.memoryJournal);
  current = out.snapshot;
  const saved = slot('save', '32', null);
  const offer = current.view.offer;
  assert.deepEqual(unpack(ledger.readCheckpoint(saved.checkpointId).game), f.raw());
  await rejected(request('openScene', {eventId: f.eventId}), []);
  await rejected(request('enterScene', payload), []);
  await rejected(request('play', {type:'advance-phase'}), []);
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release);
  current = ledger.mount('writer', 'restored');
  slot('load', '32', saved.version, {fork:true});
  assert.notEqual(current.branchId, out.snapshot.branchId);
  assert.deepEqual(current.view.offer, offer);
  assert.equal(current.activeZone.zoneTurn, 1);
  slot('load', '1', before.version, {fork:true});
  assert.equal(current.view.offer, undefined);
  assert.equal(current.activeZone, null);
  await rejected(request('enterScene', payload), []);
  await rejected(request('deliverSceneTurn', {
    eventId: f.eventId, locationId: 'plaza', turn: 1, mode: 'offer', lane: 'agent', value: offer.value, suggestedClose: false,
  }), []);
  assert.deepEqual(ledger.readCheckpoint(saved.checkpointId).zone.turns[0].value, offer.value);
  console.log('GM → Writer, bilingual original, reading blocks, pending choices, replay, SQLite restart and forks passed');

  const both = ['gm','writer'];
  for (const [name, runner, roles] of [
    ['missing-gm', sampleModels({...samples,gm:{}}), ['gm']],
    ['missing-writer', sampleModels({...samples,writer:{}}), both],
    ['empty', mock('  '), both],
    ['truncated', mock(raw.replace('<end/>','')), both],
    ['offstage', mock(raw.replace('elora','norma')), both],
    ['emotion', mock(raw.replace('smile','invalid')), both],
    ['changed', repairWith(raw.replace('药箱','宝箱')), [...both,'repair']],
    ['choice', repairWith(raw.replace('先听她说完','直接答应')), [...both,'repair']],
  ]) {
    mount(name, runner);
    current = (await ledger.execute(request('enterScene', payload))).snapshot;
    await rejected(request('openScene', {eventId: f.eventId}), roles);
  }
  mount('repair', repairWith(raw));
  current = (await ledger.execute(request('enterScene', payload))).snapshot;
  const repaired = await ledger.execute(request('openScene', {eventId: f.eventId}));
  const journal = ledger.journal.events(repaired.receipt.executionId);
  const {page} = journal.find(e => e.kind === 'writer_result').data;
  assert.equal(page.draft, malformed);
  assert.equal(page.fullRaw, raw);
  assert.equal(page.repairSeqs.length, 1);
  assert.deepEqual(repaired.snapshot.view.offer, offer);
  console.log('Unavailable models, wrong context, invalid drafts, altered repairs and format-only repair passed');
}

// The legacy planner supplies the offline proposal. The Stage package must
// independently replay the approved plan after a real SQLite close and fork.
async function commission() {
  const { commissionFixture } = await load('game-application/testing/airp-commission-fixture');
  const { reduceAirpGameCommit } = await load('game-application/airp-game/commit');
  const { pack, unpack } = await load('koma-app/checkpoint');
  const f = await commissionFixture(28);
  assert.equal(f.event().card.locationId, 'plaza');
  assert.deepEqual(f.raw().snapshot.campaign.clock, {day: 1, phase: 'dusk'});
  await f.accept();
  assert.equal(f.event().actionPhase, 2);
  const { id, packet } = await f.preparePlan();
  const { commissions, commissionRewardVersion } = packet.context.rules;
  assert.equal(commissionRewardVersion, 1);
  assert.equal(commissions.length, 1);
  assert.equal(commissions[0].eventId, f.eventId);
  assert.equal(commissions[0].objectiveId, 'ripple.elora.old-medicine-case');
  assert.equal(commissions[0].slotId, 'slot:3:0:cleared');

  const before = f.raw();
  const permit = await f.flow.gm.departurePermit(id);
  const issued = f.raw();
  const change = {kind: 'gm', command: {expectedHead: before.head, next: issued.airpGame.gm, change: null}};
  const proposal = reduceAirpGameCommit(before, catalog, change);
  assert.deepEqual(proposal.candidate, issued);
  assert.deepEqual(proposal.receipt, await f.store.receipt(proposal.saveId, proposal.epoch, proposal.requestId));
  assert.equal(reduceAirpGameCommit(before, catalog, change).requestId, proposal.requestId);
  assert.throws(() => reduceAirpGameCommit(issued, catalog, change), /存档已改变/);
  const invalid = structuredClone(change);
  invalid.command.next.jobs.at(-1).prepared.proposalHash = '0'.repeat(64);
  assert.throws(() => reduceAirpGameCommit(before, catalog, invalid));
  assert.equal(before.airpGame.gm.jobs.at(-1).departureTicket, null);

  current = ledger.mount('commission', 'ticket', {game: pack(proposal.candidate), dice: null});
  const saved = slot('save', '32', null);
  const branch = current.branchId;
  db.close();
  db = database(file);
  ledger = new Ledger(db, extension, info.release);
  current = ledger.mount('commission', 'restored');
  slot('load', '32', saved.version, {fork: true});
  assert.notEqual(current.branchId, branch);
  const restored = ledger.readCheckpoint(current.checkpointId);
  assert.deepEqual(unpack(restored.game), issued);
  const altered = structuredClone(restored);
  altered.game.airpGame.gm.jobs.at(-1).prepared.proposalHash = '0'.repeat(64);
  assert.throws(() => extension.projectView(altered), /AIRP state differs/);
  const command = {type: 'start-expedition', ...permit.departure};
  const stale = await ledger.execute(request('play', {...command, runId: 'other-trip'}));
  assert.equal(stale.receipt.result.ok, false);
  assert.equal(stale.snapshot.checkpointId, current.checkpointId);
  const { receipt } = await f.send(command);
  const departure = {...request('play', command), clientRequestId: receipt.requestId};
  const result = await ledger.execute(departure);
  assert.equal(result.receipt.result.ok, true);
  assert.deepEqual(result.snapshot.view.record.snapshot, f.raw().snapshot);
  const record = unpack(ledger.readCheckpoint(result.snapshot.checkpointId).game);
  assert.deepEqual(record.facts, f.raw().facts);
  assert.equal(record.airpDirector.events[0].binding.roomId, record.snapshot.run.state.run.roomIds[2][0]);
  assert.equal((await ledger.execute(departure)).receipt.replayed, true);
  assert.deepEqual(unpack(ledger.readCheckpoint(saved.checkpointId).game), issued);
  console.log('Content 28 commission: proof, SQLite restart, fork, third-floor binding and replay passed');
}

// Compare D5 and the packaged reducer until the last fixture-driven scene,
// then use the packaged reducer alone through settlement.
async function routes() {
  const { formalAirpFixture, formalNodeText, formalRead, formalSettle } = await load('game-application/testing/airp-game-fixture');
  const { airpGameView } = await load('game-runtime/airp-game-runtime');
  const { nextD5PlayCommand } = await load('game-application/testing/d5-playthrough');
  const {pack, unpack} = await load('koma-app/checkpoint');
  const packed = record => ({game: pack(record), dice: null});

  async function playRoute(f, outcome) {
    const route = f.departure.routeId;
    const id = await f.prepare();
    const ticket = await f.flow.gm.departurePermit(id);
    async function check(command) {
      const before = packed(f.raw());
      const {receipt} = await f.send(command);
      const result = extension.apply(before, 'play', command, undefined, undefined, receipt.requestId);
      assert.equal(result.result.ok, true, JSON.stringify([command, result.result.error]));
      assert.deepEqual(result.state.game.head, f.raw().head);
      assert.deepEqual(result.state.game.snapshot, f.raw().snapshot);
      await f.flow.sync();
    }
    await check({type: 'start-expedition', ...ticket.departure});
    console.log('Accepted plan:', route, outcome);
    let steps = 0;
    let scenes = 0;
    while (f.raw().snapshot.run && ++steps < 600) {
      const node = airpGameView(f.raw())?.node;
      if (node) {
        await formalNodeText(f, node.id);
        await formalRead(f, node.id);
        await formalSettle(f, node.id);
        await f.flow.sync();
        if (++scenes === 2 || outcome === 'wipe') break;
      }
      const input = nextD5PlayCommand(catalog, f.raw(), outcome === 'wipe');
      await check(input.type === 'choose-exit' && outcome === 'extracted' ? {...input, choice: 'leave'} : input);
      if (steps % 50 === 0) console.log(route, steps);
    }
    // After the last authored node, play directly on the packaged server.
    let state = extension.state.parse(packed(f.raw()));
    while (state.game.snapshot.run && ++steps < 1000) {
      const input = nextD5PlayCommand(catalog, state.game, outcome === 'wipe');
      const command = input.type === 'choose-exit' && outcome === 'extracted' ? {...input, choice: 'leave'} : input;
      const result = extension.apply(state, 'play', command, undefined, undefined, crypto.randomUUID());
      assert.equal(result.result.ok, true, JSON.stringify([steps, command, result.result.error]));
      state = result.state;
      if (steps % 50 === 0) console.log(route, steps);
    }
    assert.equal(state.game.snapshot.run, null);
    assert.equal(state.game.snapshot.campaign.settlements.at(-1).outcome, outcome);
    const view = extension.projectView(state);
    assert.equal(view.queries.codex.status, 'ready');
    assert.ok(view.queries.codex.entries.some(e => e.stage !== 'unknown'));
    console.log(route, outcome, steps, 'steps');
    return state;
  }

  for (const [route, outcome] of [
    ['old-manor.maintenance', 'wipe'], ['old-manor.first-clear', 'cleared'], ['tide-reef.ordinary', 'extracted'],
  ]) {
    const historical = route === 'old-manor.first-clear';
    // Only the pre-unified opening allowed this first-clear route. Use the
    // original command shape, without patching ownership or progression.
    const f = await formalAirpFixture(route, 28, {
      type: 'select-game-start', startAt: 'hub', ...(historical ? {} : {openingFlowVersion: 1}),
    });
    const state = await playRoute(f, outcome);
    if (!historical) continue;
    current = ledger.mount('manor', 'manor-mount', state);
    await memory(nextD5PlayCommand);

    const growth = 'event.growth.eustice.lv3';
    const firstClear = current.view.record.snapshot.campaign.settlements.at(-1);
    const premature = await ledger.execute(request('play', {type: 'begin-story', eventId: growth, basisId: firstClear.id}));
    assert.equal(premature.receipt.result.ok, false);
    assert.equal(premature.receipt.checkpointId, current.checkpointId);

    // Pass the actual post-claim checkpoint back to the offline planner. Level 3
    // requires a later departure and a qualifying return with the same member.
    const record = unpack(ledger.readCheckpoint(current.checkpointId).game);
    f.database.records.set(record.head.saveId, record);
    await f.flow.sync();
    Object.assign(f.departure, {routeId: 'old-manor.maintenance', runId: 'formal-run:2',
      itemIds: [], supplyQuantities: {}});
    const patrol = await playRoute(f, 'extracted');
    const {projectGMShare, validateGMShares} = await load('game-application/airp-game/gm-share');
    const replay = unpack(patrol.game);
    const reads = projectGMShare(replay).reads;
    assert.deepEqual([...new Set(reads.map(line => line.runId))], ['formal-run:1', 'formal-run:2']);
    const nodes = Object.fromEntries(Object.entries(replay.airpGame.nodes).reverse());
    const reordered = {...replay, airpGame: {...replay.airpGame, nodes}};
    validateGMShares(reordered);
    assert.deepEqual(projectGMShare(reordered).reads, reads);
    current = ledger.mount('after-return', 'return-mount', patrol);
    await claimStory(growth, current.view.record.snapshot.campaign.settlements.at(-1).id);
    assert.ok(current.view.record.snapshot.campaign.progress.appliedGrowthIds.includes('growth.eustice.lv3'));
    console.log('Stale Level 3 claim rejected, new maintenance return granted Level 3');
  }
}

async function claimStory(eventId, basisId) {
  await commit({type: 'begin-story', eventId, basisId});
  const sessionId = current.view.record.snapshot.campaign.activeStoryId;
  await commit({type: 'advance-story', sessionId, step: 0, choice: 'skip'});
  await commit({type: 'complete-story', sessionId});
}

async function memory(nextCommand) {
  const campaign = () => current.view.record.snapshot.campaign;
  await commit({type: 'acknowledge-story', terminalId: campaign().manor.story.terminalId, step: 0, choice: 'skip'});
  assert.equal(current.view.queries.memory.canBegin, true);
  const before = campaign();
  await commit({type: 'begin-memory', chapterId: catalog.data.progression.chapter.id});
  const runRef = {kind: 'memory', id: campaign().memory.id, attempt: 1};
  for (const node of ['history-opening', 'teaching', 'battle'])
    await commit({type: 'advance-memory', runRef, node, choice: 'skip'});
  const seed = campaign().memory.seed;
  for (let i = 0; i < 300 && campaign().memory.node === 'battle'; i++)
    await commit(nextCommand(catalog, current.view.record, true));
  assert.equal(campaign().memory.node, 'failed');
  assert.equal(campaign().chapterCompletion, null);
  await commit({type: 'retry-memory', runRef});
  assert.equal(campaign().memory.seed, seed);
  assert.equal(campaign().memory.attempt, 2);
  const stale = await ledger.execute(request('play', {type: 'advance-memory', runRef, node: 'battle', choice: 'skip'}));
  assert.equal(stale.receipt.result.ok, false);
  assert.equal(stale.receipt.checkpointId, current.checkpointId);
  const retry = {...runRef, attempt: 2};
  await commit({type: 'advance-memory', runRef: retry, node: 'battle', choice: 'skip'});
  await commit({type: 'battle-command', runRef: retry, command: {type: 'roll'}});
  await commit({type: 'battle-command', runRef: retry, command: {type: 'toggle-load', actorId: 'kael'}});
  const saved = slot('save', '1', null);
  slot('load', '1', saved.version, {fork: true});
  await commit({type: 'undo', runRef: retry});
  assert.ok(current.view.record.snapshot.run.battle.encounter.dice.every(d => !d.loaded));
  for (let i = 0; i < 400 && campaign().memory.node === 'battle'; i++)
    await commit(nextCommand(catalog, current.view.record));
  assert.equal(campaign().memory.node, 'history-complete');
  for (const key of ['funds', 'clock', 'supplies', 'settlements', 'inventory'])
    assert.deepEqual(campaign()[key], before[key]);
  await commit({type: 'advance-memory', runRef: retry, node: 'return-pending', choice: 'skip'});
  for (const eventId of ['story.marietta.return', 'event.demo.preparation-gift', 'event.growth.eustice.lv2']) {
    const basisId = eventId === 'story.marietta.return' ? campaign().chapterCompletion.id : campaign().settlements.at(-1).id;
    await claimStory(eventId, basisId);
  }
  assert.ok(campaign().availableCharacterIds.includes('marietta'));
  assert.ok(campaign().giftGrantId);
  assert.ok(campaign().progress.appliedGrowthIds.includes('growth.eustice.lv2'));
  console.log('Memory loss, retry, fork, undo, unlock, gift and growth passed');
}

async function acceptance() {
  await start('prologue');
  assert.equal(current.view.route, 'prologue');
  const shots = catalog.data.prologue.shotIds;
  for (const shotId of shots.slice(0, -1)) await commit({type: 'advance-prologue', shotId});
  await commit({type: 'complete-prologue', shotId: shots.at(-1), choice: 'continue'});
  assert.equal(current.view.route, 'mansion');
  await start('first-morning');
  assert.equal(current.view.route, 'mansion');
  const opening = catalog.data.opening;
  for (let step = 0; step <= opening.lastStep; step++) {
    const choice = opening.choiceSteps.includes(step) ? 'B' : 'continue';
    await commit({type: 'advance-opening', step, choice});
  }
  assert.equal(current.view.route, 'battle');
  console.log('Prologue and morning passed', shots.length, opening.lastStep + 1);
  await start('hub');
  checkPatrolAccess();
  const {record, queries} = current.view;
  assert.equal(record.snapshot.campaign.funds.party, 4400);
  assert.equal(queries.memoryJournal.entries.length, 2);
  const entry = queries.memoryJournal.entries[0];
  assert.equal(entry.blocks.length, 0);
  assert.ok(ledger.readReplay(current, current.checkpointId, entry.id).blocks.length);
  const blocked = await ledger.execute(request('play', {type: 'start-expedition', runId: 'unplanned',
    routeId: 'old-manor.maintenance', partyIds: catalog.data.initialParty, itemIds: []}));
  assert.equal(blocked.receipt.result.error.code, 'command-not-available');
  assert.equal(blocked.receipt.checkpointId, current.checkpointId);
  const origin = current;
  const stored = JSON.parse(db.prepare('SELECT stateJson FROM checkpoints WHERE id=?').get(origin.checkpointId).stateJson);
  assert.ok(!('commits' in stored.game));
  stored.game.snapshot.campaign.funds.party++;
  assert.throws(() => extension.projectView(stored));
  assert.equal(extension.apply(stored, 'play', {type: 'advance-phase'}, undefined, undefined, crypto.randomUUID()).result.ok, false);
  stored.game.requests.pop();
  assert.equal(extension.state.safeParse(stored).success, false);
  for (let i = 1; i <= 32; i++) assert.equal(slot('save', String(i), null).checkpointId, origin.checkpointId);
  const first = slot('list', '1');
  const noted = slot('note', '1', first.version, {note: '清晨'});
  assert.equal(noted.note, '清晨');
  assert.throws(() => slot('delete', '1', first.version));
  assert.equal(slot('delete', '1', noted.version), undefined);
  const buy = request('play', {type: 'purchase-product', shopId: 'shop.mansion', productId: 'product.item.potion',
    quantity: 1, day: 1, quoteVersion: 1, scheduleVersion: 1});
  const result = await ledger.execute(buy);
  current = result.snapshot;
  assert.equal(current.view.record.snapshot.campaign.funds.party, 4140);
  assert.equal((await ledger.execute(buy)).receipt.replayed, true);
  await assert.rejects(async () => ledger.execute({...buy, clientRequestId: crypto.randomUUID()}));
  await commit({type: 'facility-build', roomId: 'kitchen', fromLevel: 1, quotedCost: 200000});
  assert.equal(current.view.record.snapshot.campaign.funds.public, 300000);
  for (let i = 0; i < 4; i++) await commit({type: 'advance-phase'});
  const facilities = current.view.record.snapshot.campaign.facilities;
  assert.equal(facilities.levels.kitchen, 2);
  await commit({type: 'facility-collect', roomId: 'kitchen', batchId: facilities.batches.kitchen.id, quantity: 2});
  await commit({type: 'purchase-product', shopId: 'shop.mansion', productId: 'product.equipment.iron-bracer',
    day: 2, quantity: 1, quoteVersion: 1, scheduleVersion: 1});
  const item = current.view.record.snapshot.campaign.inventory.at(-1);
  const {equipmentTargets} = await load('game-core/contracts/equipment');
  const target = equipmentTargets(catalog.data, 'kael', catalog.data.equipment[item.definitionId])[0].id;
  await commit({type: 'equip-equipment', instanceId: item.instanceId, ownerId: 'kael', targetFaceId: target});
  await commit({type: 'unequip-equipment', instanceId: item.instanceId, ownerId: 'kael'});
  await dice();
  for (let i = 4; i < 32; i++) await commit({type: 'advance-phase'});
  assert.equal(current.view.record.snapshot.campaign.clock.day, 9);
  slot('save', '2', slot('list', '2').version);
  const old = request('play', {type: 'advance-phase'});
  const day9 = current;
  slot('load', '32', slot('list', '32').version, {fork: true});
  assert.notEqual(current.branchId, day9.branchId);
  assert.equal(current.view.record.snapshot.campaign.clock.day, 1);
  await assert.rejects(async () => ledger.execute(old));
  slot('load', '2', slot('list', '2').version, {fork: false});
  assert.equal(current.branchId, day9.branchId);
  assert.equal(current.checkpointId, day9.checkpointId);
  db.close();
  db = database(file);
  ledger = new Ledger(db, extension, info.release);
  current = ledger.mount('hub', 'after-restart');
  assert.deepEqual(current.view, day9.view);
  console.log('Starts, replay, guard, 32 slots, purchases, construction, day 9, fork and SQLite restart passed');
}

async function daily() {
  const { checkDaily } = await import('./lib/check-koma-daily.mjs');
  const { sampleModels } = await source('mock-models');
  await checkDaily({ directory, file, loadApp, database, Ledger, sampleModels, load });
}

async function scene() {
  const { checkScene } = await import('./lib/check-koma-scene.mjs');
  const { sampleModels } = await source('mock-models');
  const { mockModels, currentTask, response } = await source('model-fixture.test-support');
  await checkScene({ directory, file, loadApp, database, Ledger, sampleModels, mockModels, currentTask, response, load });
}

try {
  if (process.argv.includes('--writer')) await writer();
  else if (process.argv.includes('--daily')) await daily();
  else if (process.argv.includes('--scene')) await scene();
  else if (process.argv.includes('--commission')) await commission();
  else if (process.argv.includes('--routes')) await routes();
  else {
    if (!process.argv.includes('--tutorial')) await acceptance();
    if (!process.argv.includes('--quick')) {
      await tutorial();
      await firstVisit();
      await distinctSlots();
    }
  }
} finally {
  await vite.close();
  db.close();
  await rm(directory, {recursive: true, force: true});
}
