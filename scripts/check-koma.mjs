import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer } from 'vite';

// Use the installed Stage checkout's loader and SQLite ledger, never a mock port.
const stage = resolve(process.env.KOMA_STAGE_ROOT ?? '../koma-stage');
const requireStage = createRequire(resolve(stage, 'package.json'));
// The package loader and ledger must share Stage's version / save-line registry.
const { register } = requireStage('tsx/esm/api');
const stageSource = register({namespace:'abyssa-check'});
const source = name => stageSource.import(resolve(stage, 'packages/server/src/' + name + '.ts'), import.meta.url);
const { database } = await source('database');
const { Ledger } = await source('ledger');
const { loadApp } = await source('app-package');
const legacyRoutes = process.argv.includes('--routes') && process.env.ABYSSA_STAGE_LEGACY_29;
const chapter = process.argv.includes('--chapter');
const appPath = resolve(legacyRoutes || (chapter ? 'dist-koma/chapter/abyssa.koma-app' : 'dist-koma/abyssa.koma-app'));
const { extension, info, samples } = await loadApp(appPath);
const directory = await mkdtemp(resolve(tmpdir(), 'abyssa-stage-'));
const file = resolve(directory, 'stage.sqlite');
const vite = await createServer({configFile: false, define:{'import.meta.env.ABYSSA_CHAPTER':chapter ? '"1"' : '"0"'}, optimizeDeps: {noDiscovery: true}, server: {middlewareMode: true, ws: false, hmr: false, watch: null}, appType: 'custom'});
const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
const catalogs = await load('game-runtime/estate-context');
const catalog = legacyRoutes ? catalogs.V2_AIRP_CATALOG : chapter ? catalogs.CHAPTER_CATALOG : catalogs.DAILY_AIRP_CATALOG;
assert.equal(info.saveLine, 'abyssa-d5-' + catalog.ref.contentVersion);
assert.match(catalog.ref.digest, /^[0-9a-f]{64}$/);
const { householdDirectorDocuments } = await load('content/presentation/airp/household-documents');
const { tibbyAppraisalReference } = await load('content/presentation/airp/appraisal-reference');
const digest = text => createHash('sha256').update(text).digest('hex');
assert.equal(householdDirectorDocuments.length, 19);
for (const document of householdDirectorDocuments) assert.equal(digest(document.text), document.sha256, document.path);
assert.equal(digest(tibbyAppraisalReference.text), tibbyAppraisalReference.digest);
console.log('Content', catalog.ref.contentVersion, 'and 20 author source checksums passed');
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
function checkOpeningAccess() {
  const {record, queries} = current.view;
  assert.equal(record.snapshot.campaign.manor.takeover, null);
  assert.equal(queries.journey.defaultRouteId, chapter ? 'tide-reef.ordinary' : 'old-manor.maintenance');
  if (chapter) {
    assert.deepEqual(queries.journey.destinations.filter(d => d.available).map(d => d.routeId), ['tide-reef.ordinary']);
    assert.equal(queries.progression.chapter.reefClears, 0);
  }
  assert.equal(queries.memory.canBegin, false);
  if (catalog.ref.contentVersion >= 30) assert.equal(current.view.mansion.autoPlanDay, true);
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
  assert.equal(snapshot.campaign.funds.public, 0);
  assert.equal(snapshot.campaign.tutorial.status, 'completed');
  assert.equal(snapshot.campaign.funds.party, snapshot.campaign.settlements.at(-1).totalGold + catalog.data.tutorial.reward.gold);
  assert.ok(snapshot.campaign.supplies.every(s => !catalog.data.economy.freeItemIds.includes(s.definitionId)));
  console.log('Tutorial party / supplies', snapshot.campaign.funds.party, snapshot.campaign.supplies.map(s => [s.definitionId, s.charges]));
  checkOpeningAccess();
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

async function checkpointSizes(label, db, file, record) {
  const {poolSaveJson} = await load('game-core/contracts/pooled-json');
  const sizes = db.prepare(`SELECT count(*) AS checkpoints, sum(length(CAST(stateJson AS blob))) AS total,
    max(length(CAST(stateJson AS blob))) AS largest FROM checkpoints`).get();
  const pooled = Buffer.byteLength(JSON.stringify(poolSaveJson(record)));
  assert.ok(pooled < 8 * 1024 * 1024);
  console.log(label, {...sizes, pooled, sqlite: (await stat(file)).size, wal: (await stat(file + '-wal')).size});
}

async function capacity() {
  const {sampleModels} = await source('mock-models');
  const {unpack} = await load('koma-app/checkpoint');
  const {nextD5PlayCommand} = await load('game-application/testing/d5-playthrough');
  const long = structuredClone(samples);
  for (const key of ['abyssa-r8', 'abyssa-r8:free_text', 'abyssa-r8:continue']) {
    const lines = Array.from({length: 8}, (_, i) => '<cue speaker="narrator"/>' + ('长档验收第' + i + '行。').repeat(12));
    long.writer[key] = [...lines, long.writer[key]].join('\n');
  }
  ledger = new Ledger(db, extension, info.release, sampleModels(long));
  const report = label => checkpointSizes(label, db, file, unpack(ledger.readCheckpoint(current.checkpointId).game));
  await start('hub');
  await report('Short');
  const first = current.view.record;
  const times = [];
  function save() {
    const begin = performance.now();
    const s = slot('save', String(times.length + 1), null);
    assert.equal(s.checkpointId, current.checkpointId);
    times.push(performance.now() - begin);
  }
  save();
  await commit({}, 'planDay');
  await commit({type:'advance-phase'});
  await commit({type:'advance-phase'});
  const {eventId, locationId} = current.view.mansion.entrances.find(e => e.actorId === 'elora');
  await commit({eventId, locationId}, 'enterScene');
  await commit({eventId}, 'openScene');
  for (const turn of [1, 2, 3]) {
    if (turn === 2) await commit({eventId, turn:1, kind:'free_text', text:'箱子有什么记号？'}, 'respondScene');
    if (turn === 3) await commit({eventId, turn:2, kind:'option', index:0}, 'respondScene');
    let advances = 0;
    while (!current.view.scene.currentTurn.readComplete) {
      const {cursor} = current.view.scene.currentTurn;
      await commit({eventId, turn, cursor, type:'advance'}, 'readScene');
      assert.ok(++advances < 60);
    }
    assert.ok(advances >= 8, JSON.stringify([turn, advances, current.view.scene.currentTurn.lines.map(l => l.text.length)]));
  }
  const {result} = await commit({eventId, decision:'decline'}, 'leaveScene');
  await commit({decisionId:result.decisionId}, 'localSceneSettlement');
  await report('Three long turns');
  for (let trip = 1; trip <= 3; trip++) {
    await commit({type:'start-expedition', routeId:'tide-reef.ordinary', runId:crypto.randomUUID(),
      partyIds:catalog.data.initialParty, itemIds:[]});
    let step = 0;
    while (current.view.record.snapshot.run) {
      if (step % 3 === 0 && times.length <= trip * 10) save();
      await commit(nextD5PlayCommand(catalog, current.view.record));
      assert.ok(++step < 700);
    }
    assert.equal(current.view.record.snapshot.campaign.settlements.at(-1).outcome, 'cleared');
    await report('Trip ' + trip);
  }
  save();
  await checkColdFolio(times, first);
}

async function checkColdFolio(times, first) {
  assert.equal(times.length, 32);
  const last = current.view.record;
  db.close();
  const coldPackage = resolve(directory, 'long.koma-app');
  await cp(appPath, coldPackage, {recursive:true});
  const startTime = performance.now();
  const fresh = await loadApp(coldPackage);
  db = database(file);
  ledger = new Ledger(db, fresh.extension, info.release);
  const open = performance.now();
  const list = ledger.readFolio(current.sessionId);
  const cold = performance.now();
  assert.equal(new Set(list.slots.map(s => s.checkpointId)).size, 32);
  assert.equal(new Set(list.slots.map(s => s.summary.meta.head.revision)).size, 32);
  assert.deepEqual(ledger.readFolio(current.sessionId), list);
  const warm = performance.now();
  current = ledger.mount(current.sessionId, crypto.randomUUID());
  const mount = performance.now();
  assert.deepEqual(current.view.record.snapshot, last.snapshot);
  const metrics = {open:open-startTime, cold:cold-open, warm:warm-cold, mount:mount-warm, maxSave:Math.max(...times)};
  for (const [id, expected] of [['1', first], ['32', last]]) {
    const begin = performance.now();
    slot('load', id, list.slots.find(s => s.id === id).version, {fork:true});
    metrics['load' + id] = performance.now() - begin;
    assert.deepEqual(current.view.record.head, list.slots.find(s => s.id === id).summary.meta.head);
    assert.deepEqual(current.view.record.head, expected.head);
    assert.deepEqual(current.view.record.snapshot, expected.snapshot);
  }
  console.log('32 distinct slots (ms)', metrics);
  assert.ok(Math.max(...Object.values(metrics)) < 12_000, 'Stage folio timeout');
}

// Reusing the same checkpoint for all 32 slots hides repeated full-history
// replays. Exercise real tutorial checkpoints and then read with a fresh module.
async function distinctSlots() {
  const origin = current;
  const points = db.prepare('SELECT id FROM checkpoints WHERE sessionId=? ORDER BY rowid').all(origin.sessionId);
  const first = slot('list', '1');
  let oldest;
  const durations = [];
  for (let i = 1; i <= 32; i++) {
    current = ledger.mount(origin.sessionId, 'slot-' + i, undefined, {
      branchId: origin.branchId, expectedHead: origin.checkpointId, checkpointId: points[i * 3].id, fork: true,
    });
    const begin = performance.now();
    const saved = slot('save', String(i), i === 1 ? first.version : null);
    assert.equal(saved.checkpointId, points[i * 3].id);
    durations.push(performance.now() - begin);
    if (i === 1) oldest = current.view.record;
  }
  await checkColdFolio(durations, oldest);
}

// Stop the old fixture before opening the offer. All prose and reading blocks
// below must come from the packaged Stage agent and its journal.
async function replayDirectorDrafts(ledger, pack) {
  const {commissionFixture} = await load('game-application/testing/airp-commission-fixture');
  const {formalHomeFixture} = await load('game-application/testing/airp-home-fixture');
  const replayed = new Set();
  for (const fixture of [await commissionFixture(30), await formalHomeFixture('action', 30), await formalHomeFixture('event', 30)]) {
    const record = fixture.raw();
    const director = record.airpDirector;
    const {card, readSceneIds} = director.events.find(e => e.id === fixture.eventId);
    const saved = ledger.mount(card.id, crypto.randomUUID(), {game:pack(record), dice:null});
    const journal = saved.view.queries.memoryJournal;
    assert.equal(journal.issues, undefined);
    const blocks = journal.entries.filter(entry => entry.title === card.title)
      .flatMap(entry => ledger.readReplay(saved, saved.checkpointId, entry.id).blocks);
    const original = readSceneIds.flatMap(id => director.jobs.find(job => job.id === id).text.lines);
    assert.ok(original.length, card.id);
    assert.deepEqual(blocks.filter(block => block.speaker).map(block => block.text), original.map(line => line.text), card.id);
    replayed.add(card.id);
  }
  assert.deepEqual(replayed, new Set(catalog.data.airpDirector.fixed.map(row => row.card.id)));
  console.log('Three historical director drafts replayed from the Stage journal');
}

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
  await replayDirectorDrafts(ledger, pack);

  const f = await commissionOffer(30);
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
  const turn = app.agent.projectWriter(ledger.readCheckpoint(current.checkpointId), command,
    samples.gm['ripple.elora.old-medicine-case'].input, app.readLoreCatalog());
  const baseline = turn.decode(raw);
  assert.equal(turn.decode(raw.replace('smile', '>_<')).value.lines[1].emotion, '>_<');
  assert.throws(() => turn.decode(raw.replace('smile', 'wink')), /差分未授权/);
  // Narrator has no expression differential; stray emotion attributes are stripped cleanly.
  for (const emotion of ['neutral', 'smile', 'wry']) {
    const carried = raw.replaceAll('<cue speaker="narrator"/>', `<cue speaker="narrator" emotion="${emotion}"/>`);
    assert.deepEqual(turn.decode(carried), baseline);
    assert.throws(() => turn.decode(carried.replace('艾洛拉把', '「别动。」艾洛拉把')), /第 1 框旁白夹带/);
  }
  // Pure Chinese dialogue (including short punctuation, Chinese parentheses, nested quotes, inline narrator terms,
  // omitted repeated emotion inheriting prior actor state, 2 choices, quoted choices) all decode cleanly!
  const pureChineseExtras = [
    '<cue speaker="narrator"/>她嘴里念叨着「旧药箱」三个字，把布袋系紧。',
    '<cue speaker="elora" emotion="smile"/>「……？」',
    '<cue speaker="elora"/>「那个药箱（黄铜搭扣的）帮我留意一下吧。」',
    '<cue speaker="elora" emotion="serious"/>「里面那句『请勿拆封』别碰。」',
    '<suggest_close/>',
    '<choice/>「交给我吧」', '<choice/>先问清楚位置', '<end/>',
  ].join('\n');
  const extrasDecoded = turn.decode(pureChineseExtras);
  const paired = pureChineseExtras.replace(/<choice\/>(.+)/gu, '<choice>$1</choice>');
  assert.deepEqual(turn.decode(paired.replaceAll('\n<', '<')), extrasDecoded);
  assert.deepEqual(turn.decode(paired.replace('「交给我吧」', '\n「交给我吧」\n')), extrasDecoded);
  assert.deepEqual(turn.decode(pureChineseExtras.replace('/>「', '/>\n「')), extrasDecoded);
  const choiceHeaderPlain = pureChineseExtras.replace(
    '<choice/>「交给我吧」\n<choice/>先问清楚位置\n<end/>',
    '<choice/>\n「交给我吧」\n先问清楚位置\n<end/>',
  );
  const choiceHeaderBulleted = pureChineseExtras.replace(
    '<choice/>「交给我吧」\n<choice/>先问清楚位置\n<end/>',
    '<choice/>\n-「交给我吧」\n- 先问清楚位置\n<end/>',
  );
  assert.deepEqual(turn.decode(choiceHeaderPlain), extrasDecoded);
  assert.deepEqual(turn.decode(choiceHeaderBulleted), extrasDecoded);
  assert.deepEqual(
    turn.decode(choiceHeaderBulleted.replace('<suggest_close/>\n', '').replace('<end/>', '<suggest_close/>\n<end/>')),
    extrasDecoded,
  );
  assert.throws(() => turn.decode(pureChineseExtras.replace(
    '<choice/>「交给我吧」\n<choice/>先问清楚位置\n<end/>',
    '<choice/>\n-「交给我吧」\n<end/>',
  )), /缺少可选回应/);
  assert.throws(() => turn.decode(paired.replace('先问清楚位置', '<cue speaker="kael"/>别动')));
  assert.throws(() => turn.decode(paired.replace('speaker="elora"', 'speaker="kael" speaker="elora"')));
  assert.deepEqual(turn.decode(paired.replace('speaker="elora"', 'speaker name="elora"')), extrasDecoded);
  assert.throws(() => turn.decode(paired.replace('speaker="elora"', 'speaker="kael" speaker name="elora"')), /说话者标记冲突/);
  assert.throws(() => turn.decode(paired.replace('speaker="elora"', 'speaker name="norma"')));
  assert.throws(() => turn.decode(paired.replace('speaker="elora"', 'name="elora"')));
  assert.equal(turn.decode(paired.replace('她嘴里念叨着', '')).value.lines[0].text, '「旧药箱」三个字，把布袋系紧。');
  assert.equal(extrasDecoded.value.lines[1].text, '「……？」');
  assert.equal(extrasDecoded.value.lines[2].emotion, 'smile');
  assert.equal(extrasDecoded.value.lines[2].text, '「那个药箱（黄铜搭扣的）帮我留意一下吧。」');
  assert.equal(extrasDecoded.value.choices.length, 2);
  // Accidental legacy bilingual lines still extract clean Chinese without leaking kana,
  // while untranslated Japanese kana and broken planning tags are rejected!
  const legacyBilingual = raw.replace(
    '「下次巡守时，能帮我找找那只空药箱吗？」',
    '「今度の見回りで、空の薬箱を探してもらえませんか？（下次巡守时，能帮我找找那只空药箱吗？）」',
  );
  for (const variant of [
    legacyBilingual,
    legacyBilingual.replace('吗？）」', '吗）？」'),
    legacyBilingual.replace('（下次', '(下次').replace('吗？）」', '吗？)」'),
    '<think>不可发布的记录</think>\n<planning>另一个记录</planning>\n' + raw,
    raw.replaceAll('\n<', '<'),
  ]) assert.deepEqual(turn.decode(variant), baseline);
  for (const invalid of [
    raw.replace('下次巡守时，能帮我找找那只空药箱吗？', '今度の見回りで、空の薬箱を探してもらえませんか？'),
    legacyBilingual.replace('（下次', '（（下次'),
    '<planning>未完成\n' + raw,
  ]) assert.throws(() => turn.decode(invalid));
  // Multi-actor independent emotion continuity, narrator no-emotion cue, and per-actor special isolation.
  const { sceneWriter, displayReading } = await load('koma-app/writer');
  const multi = sceneWriter({
    scene: {
      cardId: 'multi-test', form: 'vignette', eventId: f.eventId, sceneId: 'multi-scene',
      locationId: 'plaza', playerName: 'kane', actorIds: ['elora', 'kororo'],
      title: '广场晨谈', intent: '测试多人差分', situation: '{}', choices: [],
    },
    focus: '', lane: 'direct_writer', mode: 'continue', turn: 2, catalog: app.readLoreCatalog(),
    priorTurns: [{
      turn: 1,
      lines: [
        { speaker: 'elora', emotion: 'smile', text: '「早安。」' },
        { speaker: 'kororo', emotion: 'wry', text: '「唔，真早啊。」' },
      ],
    }],
  });
  assert.ok(multi.preset.sequence.find(n => n.id === 'voice').text.includes('kane'));
  const multiRaw = [
    '<cue speaker="narrator"/>长椅旁的晨风拂过两人的衣摆。',
    '<cue speaker="elora"/>「先清点药袋吧。」',
    '<cue speaker="kororo"/>「诶——这么快就要开工吗？」',
    '<cue speaker="narrator"/>柯萝萝打了个哈欠，艾洛拉已经把布袋摊开了。',
    '<cue speaker="kororo" emotion="wink"/>「好啦好啦，看在队长的份上。」',
    '<cue speaker="elora" emotion=">_<"/>「别拿法杖乱戳药瓶呀！」',
    '<choice/>先帮艾洛拉扶住药袋', '<choice/>按住柯萝萝晃来晃去的法杖', '<end/>',
  ].join('\n');
  const multiDecoded = multi.decode(multiRaw);
  assert.deepEqual(multiDecoded.value.lines.map(l => [l.speaker, l.emotion]), [
    ['narrator', 'neutral'], ['elora', 'smile'], ['kororo', 'wry'],
    ['narrator', 'neutral'], ['kororo', 'wink'], ['elora', '>_<'],
  ]);
  assert.deepEqual(displayReading('abyssa-r8', multiDecoded.value).map(b => b.cues.emotion),
    [undefined, 'smile', 'wry', undefined, 'wink', '>_<']);
  assert.equal(multi.decode(multiRaw.replace('<choice/>', '<suggest_close/>\n<choice/>')).mutation.payload.suggestedClose, true);
  assert.equal(multi.decode(multiRaw.replace('<end/>', '<suggest_close/>\n<end/>')).mutation.payload.suggestedClose, true);
  assert.throws(() => multi.decode(multiRaw.replace('speaker="elora" emotion=">_<"', 'speaker="elora" emotion="wink"')), /差分未授权/);
  assert.throws(() => multi.decode(multiRaw.replace('speaker="kororo" emotion="wink"', 'speaker="kororo" emotion=">_<"')), /差分未授权/);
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

  // Reproduce a valid Elora glyph on a partially read turn, then exit and replay from disk.
  mount('glyph', mock(paired.replace('smile', '>_<')));
  await commit(payload, 'enterScene');
  const opened = await commit({eventId:f.eventId}, 'openScene');
  assert.deepEqual(ledger.journal.events(opened.executionId).filter(e => e.kind === 'model_start').map(e => e.data.role), ['gm','writer']);
  for (const cursor of [0,1]) await commit({eventId:f.eventId, type:'advance', turn:1, cursor}, 'readScene');
  const left = await commit({eventId:f.eventId, decision:'defer'}, 'leaveScene');
  await commit({decisionId:left.result.decisionId}, 'localSceneSettlement');
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release);
  current = ledger.mount('glyph', 'restored');
  const archived = unpack(ledger.readCheckpoint(current.checkpointId).game);
  const read = archived.facts.find(f => f.payload.command?.type === 'airp-director-stage-read');
  assert.deepEqual(read.payload.command.lines.map(l => l.emotion), ['neutral','>_<']);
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
  const f = await commissionFixture(30);
  assert.equal(f.event().card.locationId, 'plaza');
  assert.deepEqual(f.raw().snapshot.campaign.clock, {day: 1, phase: 'dusk'});
  await f.accept();
  assert.equal(f.event().actionPhase, 2);
  const missing = extension.apply({game: pack(f.raw()), dice: null}, 'play',
    {type: 'start-expedition', ...f.departure}, undefined, undefined, crypto.randomUUID());
  assert.equal(missing.result.error.code, 'command-not-available');
  assert.match(missing.result.error.message, /出征安排/);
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
  console.log('Content 30 commission: proof, SQLite restart, fork, third-floor binding and replay passed');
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
    const f = await formalAirpFixture(route, catalog.ref.contentVersion, {
      type: 'select-game-start', startAt: 'hub', ...(historical ? {} : {openingFlowVersion: 1}),
    });
    const state = await playRoute(f, outcome);
    if (!historical) continue;
    current = ledger.mount('manor', 'manor-mount', state);
    if (legacyRoutes) await memory(nextD5PlayCommand);
    else await returnFromManor();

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
      itemIds: []});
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

async function checkChapter() {
  const {visitPlan} = await import('./lib/check-koma-daily.mjs');
  const {storyHorizon} = await load('koma-app/story-horizon');
  const {reefWitnesses} = await load('game-application/airp-director/reef-witnesses');
  const {sharedGmContext} = await load('koma-app/daily');
  const {sampleModels} = await source('mock-models');
  const {nextD5PlayCommand} = await load('game-application/testing/d5-playthrough');
  const {unpack} = await load('koma-app/checkpoint');
  const {projectDailyContext} = await load('koma-app/daily');
  const {projectAbyssaVfs} = await load('koma-app/vfs');
  const reef = 'tide-reef.ordinary', manor = 'old-manor.first-clear', patrol = 'old-manor.maintenance';
  const gift = catalog.data.progression.gift.eventId;
  const campaign = () => current.view.record.snapshot.campaign;
  const progress = () => current.view.queries.progression;
  const record = () => unpack(ledger.readCheckpoint(current.checkpointId).game);
  const acknowledged = () => current.view.mansion.chapterArchive.flatMap(entry =>
    ledger.readReplay(current, current.checkpointId, entry.id).blocks.map(block => block.text));
  const meetings = () => current.view.mansion.entrances.filter(e => e.canOpenOffer).map(e => e.actorId).sort();
  function checkAudience() {
    const checkpoint = ledger.readCheckpoint(current.checkpointId);
    const books = extension.readLoreCatalog();
    for (const {eventId, locationId, actorId} of current.view.mansion.entrances) {
      const {state} = extension.apply(checkpoint, 'enterScene', {eventId, locationId}, crypto.randomUUID(), undefined, crypto.randomUUID());
      const event = {action:'openScene', payload:{eventId}, clientRequestId:crypto.randomUUID()};
      const expected = storyHorizon(record(), [actorId]);
      const context = extension.agent.projectContext(state, event, books);
      assert.equal(context.world.storyHorizon, expected);
      const writer = extension.agent.projectWriter(state, event, samples.gm['ripple.elora.old-medicine-case'].input, books);
      assert.equal(writer.slots.gm_notes.find(note => note.id === 'storyHorizon').text, expected);
      assert.doesNotMatch(JSON.stringify(writer.slots), /暗戳|制式军弩|灰袍人/);
      if (actorId === 'marietta') assert.doesNotMatch(expected, /铜丝|采潮/);
    }
  }
  const selection = routeId => ({type:'start-expedition', routeId, runId:crypto.randomUUID(), partyIds:catalog.data.initialParty, itemIds:[]});
  function check(stage, available) {
    const {chapter} = progress();
    assert.equal(chapter.stage, stage);
    assert.deepEqual(sharedGmContext(record()).world.chapter, chapter);
    const growth = projectAbyssaVfs(record()).find(node => node.path === '/party/growth');
    assert.deepEqual(growth.read[2]().chapter, chapter);
    assert.deepEqual(growth.persist().chapter, chapter);
    assert.equal(current.view.queries.archive.sealLevel, chapter.sealLevel);
    const journey = current.view.queries.journey;
    assert.deepEqual(journey.destinations.filter(d => d.available).map(d => d.routeId).sort(), [...available].sort());
    if (available.length) assert.equal(journey.defaultRouteId, available[0]);
  }
  async function reject(command) {
    const {receipt} = await ledger.execute(request('play', command));
    assert.equal(receipt.result.ok, false, JSON.stringify(command));
    assert.equal(receipt.checkpointId, current.checkpointId);
  }
  // Run each tactical step through the shipped reducer; mount the resulting
  // unmodified checkpoint for a real ledger settlement, restart and branch.
  async function trip(routeId, outcome, partyIds = catalog.data.initialParty) {
    await commit({...selection(routeId), partyIds});
    let state = ledger.readCheckpoint(current.checkpointId);
    let step = 0;
    while (state.game.snapshot.run.state.node !== 'finished') {
      const cmd = nextD5PlayCommand(catalog, state.game, outcome === 'wipe');
      if (cmd.type === 'choose-exit' && outcome === 'extracted') cmd.choice = 'leave';
      const result = extension.apply(state, 'play', cmd, undefined, undefined, crypto.randomUUID());
      assert.ok(result.result.ok, JSON.stringify([cmd, result.result.error]));
      state = result.state;
      assert.ok(++step < 700);
    }
    current = ledger.mount(crypto.randomUUID(), crypto.randomUUID(), state);
    await commit(nextD5PlayCommand(catalog, current.view.record));
    const terminal = campaign().settlements.at(-1);
    assert.equal(terminal.outcome, outcome);
    if (routeId !== reef || outcome !== 'cleared' || progress().chapter.reefClears > 1) {
      assert.equal(current.view.reefReturn, undefined);
    }
    console.log('Chapter', routeId, outcome, step, progress().chapter.stage);
    return terminal.id;
  }
  const morning = visitPlan(samples.gm['plan-day:1'].input.blueprint, 'marietta', 'maid', 1);
  const second = visitPlan(morning.blueprint, 'elora', 'hall', 1).proposal.entries[0];
  second.id = 'elora';
  Object.assign(second.source.card, {id:'elora', load:'light', title:'晒围巾', themeKey:'scarf', themeDescription:'晒围巾'});
  morning.proposal.entries.push(second);
  morning.review.decisions.push({entryId:'elora', verdict:'new', reason:'换季'});
  ledger = new Ledger(db, extension, info.release, sampleModels({...samples,
    gm:{...samples.gm, 'plan-day:1':{tool:'propose_day_plan', input:morning}}}));
  await start('hub');
  check('reef', [reef]);
  assert.deepEqual(reefWitnesses([{id:'norma', hp:0}, {id:'elora', hp:1}, {id:'eustice', hp:0}]),
    {onSite:false, knownBy:['kael','elora','norma']});
  assert.deepEqual(projectDailyContext(record()).daily.patrolTargets, []);
  await reject(selection(manor));
  await reject(selection(patrol));
  await commit({}, 'planDay');
  assert.equal(current.view.mansion.dayPlanned, true);
  const origin = current.sessionId;
  const beforeReef = slot('save', '2', null);
  for (const outcome of ['extracted','wipe']) {
    const basisId = await trip(reef, outcome);
    check('reef', [reef]);
    assert.equal(progress().chapter.reefClears, 0);
    const score = record().airpDirector.stageSettlement?.affinity.find(a => a.actorId === 'norma');
    assert.equal(score?.value ?? 0, outcome === 'wipe' ? 0 : 1);
    await reject({type:'begin-story', eventId:gift, basisId});
    current = ledger.mount(origin, crypto.randomUUID());
    // The origin is at departure. Restore the pre-departure checkpoint below.
    slot('load', '2', beforeReef.version, {fork:true});
  }
  // A real prior sale, no Norma in the party and no mandatory visit to the counter.
  const coins = campaign().loot.find(item => item.definitionId === 'loot.tutorial.cross-coins');
  assert.ok(coins);
  await commit({type:'sell-loot', shopId:'shop.mansion', instanceId:coins.instanceId, quoteVersion:current.view.queries.shop.loot.quoteVersion});
  const away = await trip(reef, 'cleared', catalog.data.initialParty.filter(id => id !== 'norma'));
  assert.equal(current.view.reefReturn.onSite, false);
  assert.ok(!record().airpDirector.stageSettlement.affinity.some(a => a.actorId === 'norma'));
  assert.match(current.view.reefReturn.lines[0].text, /回到洋馆/);
  assert.ok(!campaign().loot.some(item => item.definitionId === coins.definitionId));
  assert.equal(campaign().lootTrades.filter(row => row.item.instanceId === coins.instanceId).length, 1);
  await commit({terminalId:away, cursor:0, skip:true}, 'readReefReturn');
  assert.deepEqual(acknowledged(), []);
  assert.equal(record().airpDirector.reefReading.onSite, false);
  assert.doesNotMatch(storyHorizon(record(), ['norma']), /铜丝/);
  assert.deepEqual(meetings(), ['elora','marietta']);
  checkAudience();
  await reject({type:'begin-story', eventId:'event.growth.norma.lv2', basisId:away});
  await claimStory(gift, away);
  assert.deepEqual(meetings(), ['elora','marietta']);
  check('reef', [reef]);
  await trip(reef, 'cleared');
  await readChapter('rescue', true);
  await readChapter('briefing', true);
  check('manor', [manor, reef]);
  current = ledger.mount(origin, crypto.randomUUID());
  slot('load', '2', beforeReef.version, {fork:true});
  const first = await trip(reef, 'cleared');
  assert.equal(current.view.route, 'mansion');
  assert.equal(current.view.reefReturn.terminalId, first);
  assert.equal(campaign().shopVisit, undefined);
  const {lines} = current.view.reefReturn;
  assert.match(lines[0].text, /铜丝/);
  assert.match(lines.at(-1).text, /采潮/);
  const {party} = record().facts.find(f => f.payload.type === 'expedition-settled').payload.finalRun.run;
  assert.equal(current.view.reefReturn.onSite, party.some(p => p.id === 'norma' && p.hp > 0));
  const firstHead = current.sessionId;
  const unread = ledger.readCheckpoint(current.checkpointId);
  for (const stop of [0, 2]) {
    current = ledger.mount(crypto.randomUUID(), crypto.randomUUID(), unread);
    for (let cursor = 0; cursor < stop; cursor++) await commit({terminalId:first, cursor}, 'readReefReturn');
    current = ledger.mount(current.sessionId, crypto.randomUUID());
    await commit({terminalId:first, cursor:stop, skip:true}, 'readReefReturn');
    const proof = record().airpDirector.reefReading;
    assert.equal(proof.skipped, true);
    assert.equal(proof.readCount, stop);
    assert.deepEqual(acknowledged(), lines.slice(0, stop).map(line => line.text));
    assert.equal(storyHorizon(record(), ['norma']).includes('暗记'), stop === 2);
    assert.doesNotMatch(storyHorizon(record(), ['norma']), /采潮/);
    await assert.rejects(ledger.execute(request('readReefReturn', {terminalId:first, cursor:stop, skip:true})));
  }
  current = ledger.mount(firstHead, crypto.randomUUID());
  assert.equal(record().airpDirector.reefReading, undefined);
  for (let cursor = 0; cursor < lines.length; cursor++) {
    if (cursor === 2) {
      current = ledger.mount(current.sessionId, crypto.randomUUID());
      await assert.rejects(ledger.execute(request('readReefReturn', {terminalId:first, cursor:0})));
    }
    assert.equal(current.view.reefReturn.cursor, cursor);
    await commit({terminalId:first, cursor}, 'readReefReturn');
  }
  assert.equal(current.view.reefReturn, undefined);
  await assert.rejects(ledger.execute(request('readReefReturn', {terminalId:first, cursor:0})));
  check('gift', [reef]);
  assert.deepEqual(acknowledged(), lines.map(line => line.text));
  assert.deepEqual(progress().chapter.goals.map(g => g.entry), ['mansion_anchor', 'map']);
  assert.match(storyHorizon(record(), ['norma']), /采潮/);
  assert.doesNotMatch(storyHorizon(record(), ['marietta','norma']), /铜丝|采潮/);
  assert.deepEqual(meetings(), ['elora','marietta']);
  assert.equal(current.view.mansion.hasRequiredStory, true);
  assert.equal(progress().events.find(e => e.eventId === gift).basisId, first);
  await reject(selection(manor));
  assert.equal(campaign().bondVersion, 1);
  assert.deepEqual(progress().events.map(e => e.kind), ['gift']);
  await reject({type:'begin-story', eventId:'event.growth.eustice.lv2', basisId:first});
  await reject({type:'begin-story', eventId:'event.growth.eustice.lv3', basisId:first});
  await commit({type:'begin-story', eventId:gift, basisId:first});
  await commit({type:'advance-story', sessionId:campaign().activeStoryId, step:0, choice:'later'});
  current = ledger.mount(current.sessionId, crypto.randomUUID());
  assert.ok(progress().events.find(e => e.eventId === gift).session.deferred);
  assert.deepEqual(meetings(), ['elora','marietta']);
  checkAudience();
  assert.equal(campaign().giftGrantId, null);
  await trip(reef, 'cleared');
  await readChapter('rescue');
  check('gift', [reef]);
  assert.deepEqual(progress().chapter.goals.map(g => g.entry), ['mansion_anchor']);
  assert.equal(progress().events.find(e => e.eventId === gift).basisId, first);
  await reject(selection(manor));
  await claimStory(gift, first);
  await readChapter('briefing');
  await reject({type:'begin-story', eventId:gift, basisId:first});
  check('manor', [manor, reef]);
  const gear = progress().inventory.filter(i => i.grantId === campaign().giftGrantId);
  assert.deepEqual(gear.map(i => i.definitionId), ['equipment.spare-blade', 'equipment.emergency-pouch']);
  const {resolveDemoCharacter} = await load('game-core/battle/rules/v2/configuration');
  for (const item of gear) {
    assert.equal(item.location.kind, 'inventory');
    const {ownerId, options} = item.preview[0];
    await commit({type:'equip-equipment', instanceId:item.instanceId, ownerId});
    const faces = resolveDemoCharacter(catalog.data, campaign().progress, ownerId).faces;
    assert.ok(options[0].faces.some(f => f.changed));
    for (const face of options[0].faces) {
      assert.equal(face.changed, face.beforeAction === 'blank');
      if (!face.changed) continue;
      assert.equal(face.power, 1);
      assert.equal(face.action, item.definition.replacement);
      assert.equal(faces.find(f => f.id === face.id).actionId, 'action.' + face.action);
    }
    await commit({type:'unequip-equipment', instanceId:item.instanceId, ownerId});
  }
  const beforeManor = slot('save', '2', null);
  const base = current.sessionId;
  for (const outcome of ['extracted','wipe']) {
    await trip(manor, outcome);
    check('manor', [manor, reef]);
    assert.equal(campaign().manor.takeover, null);
    current = ledger.mount(base, crypto.randomUUID());
    slot('load', '2', beforeManor.version, {fork:true});
  }
  await trip(manor, 'cleared');
  const pending = current.sessionId;
  db.close();
  if (process.env.ABYSSA_STAGE_HANDOFF) {
    const target = resolve(process.env.ABYSSA_STAGE_HANDOFF);
    await mkdir(target, {recursive:true});
    await cp(file, resolve(target, 'stage.sqlite'), {force:false, errorOnExist:true});
  }
  db = database(file);
  ledger = new Ledger(db, extension, info.release);
  current = ledger.mount(pending, crypto.randomUUID());
  check('return', []);
  assert.equal(current.view.route, 'battle');
  assert.equal(current.view.mansion.canPlanDay, false);
  await reject(selection(patrol));
  await reject(selection(reef));
  await reject({type:'advance-phase'});
  await returnFromManor();
  check('sofa', [patrol, reef]);
  assert.equal(progress().chapter.sealLevel, 1);
  if (current.view.mansion.dayPlanned) await commit({type:'advance-phase'});
  assert.equal(current.view.mansion.day, 2);
  assert.ok(projectDailyContext(record()).daily.patrolTargets.length);
  await reject(selection(manor));
  const claim = campaign().chapterClaim;
  const initial = ledger.readCheckpoint(current.checkpointId);
  const basisId = await trip(patrol, 'extracted');
  await reject({type:'begin-story', eventId:'event.growth.eustice.lv3', basisId});
  assert.deepEqual(campaign().progress.appliedGrowthIds, []);
  assert.deepEqual(campaign().chapterClaim, claim);
  check('sofa', [patrol, reef]);
  assert.equal(record().airpDirector.stageSettlement.affinity.find(a => a.actorId === 'norma').value, 7);
  console.log('Chapter preparation, zero breakthroughs, first clear, return and patrol passed');
  const {checkBond} = await import('./lib/check-koma-bond.mjs');
  await checkBond({initial, db, extension, info, samples, sampleModels, Ledger, load});
  const {checkSofa} = await import('./lib/check-koma-sofa.mjs');
  await checkSofa({initial, db, extension, info, samples, sampleModels, Ledger, load});
}

async function readChapter(beat, skip = false) {
  assert.equal(current.view.chapter?.beat, beat);
  while (current.view.chapter?.beat === beat) {
    const {terminalId, cursor, lines} = current.view.chapter;
    const stance = beat === 'council' && cursor === lines.length - 1 ? 'track' : undefined;
    await commit({terminalId, beat, cursor, skip, ...(stance && {stance})}, 'readChapter');
  }
  const saved = current.view.record.snapshot.campaign.chapterStory.readings.at(-1);
  assert.equal(saved.skipped, skip);
  if (beat === 'council') assert.equal(saved.stance, 'track');
}

async function returnFromManor() {
  const campaign = () => current.view.record.snapshot.campaign;
  const terminalId = campaign().manor.story.terminalId;
  assert.equal(campaign().chapterClaim, null);
  assert.ok(!campaign().availableCharacterIds.includes('marietta'));
  const before = slot('save', '1', null);
  for (const choice of ['continue', 'skip']) {
    if (choice === 'skip') slot('load', '1', before.version, {fork:true});
    while (campaign().manor.story.status === 'pending') {
      assert.equal(campaign().chapterClaim, null);
      await commit({type:'acknowledge-story', terminalId, step:campaign().manor.story.step, choice});
    }
    if (chapter && choice === 'continue') {
      await readChapter('council');
      assert.equal(current.view.queries.progression.chapter.stage, 'seal');
      await readChapter('seal');
    }
    assert.equal(campaign().chapterCompletion.terminalId, terminalId);
    assert.equal(campaign().chapterClaim.completionId, campaign().chapterCompletion.id);
    if (chapter) assert.equal(current.view.queries.archive.sealLevel, 1);
    assert.equal(campaign().availableCharacterIds.filter(id => id === 'marietta').length, 1);
    assert.equal(campaign().memory, null);
    assert.equal(current.view.queries.memory.canBegin, false);
    for (const cmd of [{type:'begin-memory',chapterId:catalog.data.progression.chapter.id},
      {type:'acknowledge-story',terminalId,step:0,choice:'skip'}]) {
      const rejected = await ledger.execute(request('play', cmd));
      assert.equal(rejected.receipt.result.ok, false);
      assert.equal(rejected.receipt.checkpointId, current.checkpointId);
    }
  }
  if (!chapter) {
    await claimStory('event.demo.preparation-gift', terminalId);
    await claimStory('event.growth.eustice.lv2', terminalId);
  }
  console.log('First-clear return, full read / skip branches, one claim and retired memory battle passed');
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
  checkOpeningAccess();
  const {record, queries} = current.view;
  assert.equal(record.snapshot.campaign.funds.party, 4400);
  assert.equal(queries.memoryJournal.entries.length, 2);
  const entry = queries.memoryJournal.entries[0];
  assert.equal(entry.blocks.length, 0);
  assert.ok(ledger.readReplay(current, current.checkpointId, entry.id).blocks.length);
  assert.equal(record.snapshot.campaign.funds.public, 0);
  assert.equal(record.snapshot.campaign.tutorial.reason, 'player-skipped');
  assert.deepEqual(record.snapshot.campaign.supplies.map(s => [s.definitionId, s.charges]), [['item.ward', 1]]);
  assert.equal(queries.shop.firstVisit, null);
  const hub = ledger.readCheckpoint(current.checkpointId);
  const direct = extension.apply(hub, 'play', {type: 'start-expedition', runId: 'unplanned',
    routeId: queries.journey.defaultRouteId, partyIds: catalog.data.initialParty, itemIds: []}, undefined, undefined, crypto.randomUUID());
  assert.ok(direct.result.ok, JSON.stringify(direct.result));
  assert.deepEqual(direct.state.game.snapshot.run.state.run.supplies.map(s => [s.definitionId,s.charges]),
    [['item.food',4], ['item.potion',2]]);
  await assert.rejects(ledger.execute(request('dice', {type: 'deal'})));
  assert.equal(ledger.view(current.sessionId).checkpointId, current.checkpointId);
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
  const buy = request('play', {type: 'purchase-product', shopId: 'shop.mansion', productId: 'product.item.ward',
    quantity: 1, day: 1, quoteVersion: 1, scheduleVersion: 1});
  const result = await ledger.execute(buy);
  current = result.snapshot;
  assert.equal(current.view.record.snapshot.campaign.funds.party, 4000);
  assert.equal((await ledger.execute(buy)).receipt.replayed, true);
  await assert.rejects(async () => ledger.execute({...buy, clientRequestId: crypto.randomUUID()}));
  const cut = await ledger.execute(request('play', {type: 'facility-build', roomId: 'kitchen', fromLevel: 1, quotedCost: 200000}));
  assert.equal(cut.receipt.result.ok, false);
  assert.equal(cut.receipt.checkpointId, current.checkpointId);
  for (let i = 0; i < 4; i++) await commit({type: 'advance-phase'});
  const {campaign} = current.view.record.snapshot;
  assert.equal(campaign.facilities, undefined);
  assert.equal(campaign.funds.public, 0);
  assert.deepEqual(campaign.shop.offers, []);
  assert.equal(campaign.supplies.find(s => s.definitionId === 'item.ward').charges, 2);
  await commit({type: 'purchase-product', shopId: 'shop.mansion', productId: 'product.equipment.iron-bracer',
    day: 2, quantity: 1, quoteVersion: 1, scheduleVersion: 1});
  const item = current.view.record.snapshot.campaign.inventory.at(-1);
  const {equipmentTargets} = await load('game-core/contracts/equipment');
  const target = equipmentTargets(catalog.data, 'kael', catalog.data.equipment[item.definitionId])[0].id;
  await commit({type: 'equip-equipment', instanceId: item.instanceId, ownerId: 'kael', targetFaceId: target});
  await commit({type: 'unequip-equipment', instanceId: item.instanceId, ownerId: 'kael'});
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
  console.log('Starts, replay, guard, 32 slots, purchases, automatic supplies, retired actions, day 9, fork and SQLite restart passed');
}

async function daily() {
  const { checkDaily } = await import('./lib/check-koma-daily.mjs');
  const { sampleModels } = await source('mock-models');
  const {mockModels} = await source('model-fixture.test-support');
  await checkDaily({ directory, file, loadApp, database, Ledger, sampleModels, mockModels, load });
}

async function scene() {
  const { checkScene } = await import('./lib/check-koma-scene.mjs');
  const { sampleModels } = await source('mock-models');
  const { mockModels, currentTask, response } = await source('model-fixture.test-support');
  const { runAgent } = await source('agent');
  const { workingMemory } = await source('working-memory');
  const timeline = await source('timeline');
  await checkScene({ directory, file, loadApp, database, Ledger, sampleModels, mockModels, currentTask, response, runAgent, load, workingMemory, timeline });
}

try {
  if (chapter && process.argv.length === 3) {
    await checkChapter();
  } else if (process.argv.includes('--story')) {
    const { checkStory } = await import('./lib/check-koma-story.mjs');
    const { sampleModels } = await source('mock-models');
    await checkStory({ directory, database, Ledger, extension, info, catalog, sampleModels, samples, load, checkpointSizes });
  } else if (process.argv.includes('--expedition')) {
    const { checkExpedition } = await import('./lib/check-koma-expedition.mjs');
    const { sampleModels } = await source('mock-models');
    await checkExpedition({ directory, database, Ledger, extension, info, catalog, sampleModels, samples, load });
  } else if (process.argv.includes('--switch')) {
    const {checkSwitch} = await import('./lib/check-koma-switch.mjs');
    await start('hub');
    await checkSwitch(await load('koma-app/runtime'), current, info.release);
  } else if (process.argv.includes('--capacity')) await capacity();
  else if (process.argv.includes('--writer')) await writer();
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
  await stageSource.unregister();
  db.close();
  await rm(directory, {recursive: true, force: true});
}
