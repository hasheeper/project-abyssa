import assert from 'node:assert/strict';
import { cp, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { estimateTokens, projectState } from '@koma/protocol/state-vfs';

async function checkMansionArt(load, web) {
  const {DEFAULT_MANSION_RECTANGLES, DEFAULT_MANSION_REGIONS} = await load('content/mansion/defaultRegions');
  const {mansionPreviewForLocation, mansionSceneBackground} = await load('game-client/mansion-backgrounds');
  const manifest = JSON.parse(await readFile(resolve(web, '.vite/manifest.json'), 'utf8'));
  const locations = new Set([...DEFAULT_MANSION_RECTANGLES, ...DEFAULT_MANSION_REGIONS].map(region => region.id));
  assert.equal(locations.size, 31);
  const urls = new Set([mansionSceneBackground(null, 0), mansionSceneBackground(null, 3)]);
  for (const id of locations) {
    urls.add(mansionSceneBackground(id, 0));
    urls.add(mansionPreviewForLocation(id));
  }
  assert.equal(urls.size, 2 + 2 * locations.size);
  for (const url of urls) {
    const source = url.slice(1);
    assert.ok(manifest[source], source);
    const built = await readFile(resolve(web, manifest[source].file));
    assert.ok(built.length && built.equals(await readFile(source)), source);
  }
  return locations;
}

export function visitPlan(blueprint, giverId, locationId, phase) {
  const card = {
    id:'visit', title:'清点补给', form:'vignette', load:'focus', giverId, actorIds:[giverId], locationId,
    themeKey:'check-stock', themeDescription:'清点补给', synopsis:'核对清单。', motivation:'确认剩余数量。',
  };
  return {
    blueprint,
    proposal: {
      day:Math.floor(phase / 4) + 1, reason:'核对日程', focus:{kind:'new', id:'visit'},
      entries:[{id:'visit', fromPhase:phase, throughPhase:phase, basisIds:['opening:return'], source:{kind:'free', card}}],
    },
    review:{decisions:[{entryId:'visit', verdict:'new', reason:'首次清点'}]},
  };
}

export async function checkDaily(ctx) {
  const { directory, file, loadApp, database, Ledger, sampleModels, load } = ctx;
  const { unpack, pack } = await load('koma-app/checkpoint');
  const { registeredPatrol } = await load('game-application/airp-director/commissions');

  const copy = resolve(directory, 'isolated-daily.koma-app');
  await cp(resolve('dist-koma/abyssa.koma-app'), copy, { recursive: true });
  const { extension: app, samples, info } = await loadApp(copy, { dataDir: directory });
  assert.ok(app.internalActions.includes('commitDayPlan'));
  assert.ok(app.internalActions.includes('deliverSceneTurn'));
  assert.ok(app.floorActions?.includes('enterScene'));
  assert.ok(app.floorActions?.includes('deliverSceneTurn'));
  assert.ok(app.requiresModels?.includes('planDay'));

  let db = database(file);
  let ledger = new Ledger(db, app, info.release, sampleModels(samples));
  let current = ledger.mount('daily-2c', 'daily-mount');

  function req(action, payload) {
    const { mountId, sessionId, branchId, mountEpoch, checkpointId } = current;
    return {
      mountId, sessionId, branchId, mountEpoch, expectedCheckpointId: checkpointId,
      action, payload, clientRequestId: crypto.randomUUID(),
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
  async function denied(command) {
    const out = await ledger.execute(command);
    assert.equal(out.receipt.result.ok, false, JSON.stringify(out.receipt.result));
    assert.equal(out.snapshot.checkpointId, current.checkpointId);
    return out;
  }
  async function rejected(command, expectedRoles) {
    await assert.rejects(ledger.execute(command), error => {
      if (expectedRoles !== undefined) {
        const events = ledger.journal.events(error.executionId);
        assert.deepEqual(events.filter(e => e.kind === 'model_start').map(e => e.data.role), expectedRoles);
      }
      return true;
    });
    assert.equal(ledger.view(current.sessionId).checkpointId, current.checkpointId);
  }

  // 1. Clean hub start: no offers yet, 6 narrative actors vs 5 combat actors verified in stateVfs.
  await exec('start', { startAt: 'hub', playerName: '旅人' });
  assert.equal(current.view.mansion.day, 1);
  assert.equal(current.view.mansion.phase, 'dawn');
  assert.equal(current.view.mansion.dayPlanned, false);
  assert.equal(current.view.mansion.canPlanDay, true);
  assert.equal(current.view.mansion.entrances.length, 0);
  assert.equal(current.view.mansion.availableActorIds.length, 7);
  const startState = ledger.readCheckpoint(current.checkpointId);
  assert.equal(current.view.mansion.autoPlanDay, true);
  const primary = current;
  current = ledger.mount('auto-day', 'auto-mount', startState);
  const begin = req('beginDayPlan', {day:1});
  const begun = await ledger.execute(begin);
  current = begun.snapshot;
  const {attemptId} = begun.receipt.result;
  assert.ok(attemptId);
  assert.equal((await ledger.execute(begin)).receipt.replayed, true);
  assert.equal(ledger.view(current.sessionId).view.mansion.autoPlanDay, false);
  await rejected(req('beginDayPlan', {day:1}));
  await rejected(req('skipDayPlan', {attemptId:'stale'}));
  const late = req('planDay', {attemptId});
  await exec('skipDayPlan', {attemptId});
  assert.equal(current.view.mansion.canPlanDay, true);
  assert.equal(current.view.mansion.autoPlanDay, false);
  await assert.rejects(ledger.execute(late));
  await rejected(req('planDay', {attemptId}), []);
  const retry = await exec('beginDayPlan', {day:1, retry:true});
  const retried = retry.receipt.result.attemptId;
  assert.notEqual(attemptId, retried);
  await rejected(req('planDay', {attemptId}), []);
  await exec('planDay', {attemptId:retried});
  assert.deepEqual(current.view.mansion.activityPhases, [2]);
  await rejected(req('beginDayPlan', {day:1, retry:true}));
  const offline = new Ledger(db, app, info.release);
  current = offline.mount('offline-day', 'offline-day', startState);
  const beginOffline = await offline.execute(req('beginDayPlan', {day:1}));
  current = beginOffline.snapshot;
  const offlineCmd = req('planDay', {attemptId:beginOffline.receipt.result.attemptId});
  await assert.rejects(offline.execute(offlineCmd), error => error.code === 'UNAVAILABLE');
  current = offline.view(current.sessionId);
  assert.equal(current.view.mansion.autoPlanDay, false);
  assert.equal(current.view.mansion.canPlanDay, true);
  assert.deepEqual(current.view.mansion.actorLocations, primary.view.mansion.actorLocations);
  current = (await offline.execute(req('play', {type:'advance-phase'}))).snapshot;
  assert.equal(current.view.mansion.phase, 'day');
  assert.equal(current.view.mansion.autoPlanDay, false);
  const timeout = async () => {throw new DOMException('Mock deadline', 'TimeoutError');};
  const slow = new Ledger(db, app, info.release, ctx.mockModels(timeout, timeout));
  const failed = req('planDay', offlineCmd.payload);
  let failure;
  await assert.rejects(slow.execute(failed), error => {
    failure = error;
    return !!error.executionId;
  });
  assert.equal(slow.view(current.sessionId).checkpointId, current.checkpointId);
  const retrySlot = slot('save', '1', null);
  current = (await ledger.replayExecution(failed, failure.executionId, 'retry')).snapshot;
  assert.equal(current.view.mansion.dayPlanned, true);
  slot('load', '1', retrySlot.version, {fork:true});
  assert.equal(current.view.mansion.dayPlanned, false);
  assert.equal(current.view.mansion.autoPlanDay, false);
  await assert.rejects(ledger.execute(failed));
  assert.equal(current.view.mansion.canPlanDay, true);
  current = primary;
  const startVfs = [...app.agent.stateVfs(startState)];
  const gmRoster = projectState(startVfs, { perspective: 'gm', lod: 1 }).find(f => f.path === '/party/roster');
  assert.deepEqual(gmRoster.value.combatActorIds, ['kael', 'eustice', 'elora', 'kororo', 'norma']);
  assert.ok(!gmRoster.value.combatActorIds.includes('marietta'));
  assert.ok(!gmRoster.value.combatActorIds.includes('abyssa'));
  assert.deepEqual([...gmRoster.value.narrativeActorIds].sort(), ['abyssa', 'elora', 'eustice', 'kororo', 'marietta', 'norma']);
  const gmOnlyPaths = projectState(startVfs, { perspective: 'gm', lod: 0 }).filter(f => f.visibility === 'gm_only').map(f => f.path).sort();
  assert.deepEqual(gmOnlyPaths, ['/gm/appraisal_slots', '/gm/blacklist', '/gm/daily_budget']);
  const writerPaths = projectState(startVfs, { perspective: 'writer', lod: 1 }).map(f => f.path);
  assert.ok(!writerPaths.some(p => p.startsWith('/gm/')));

  // Direct internal commitDayPlan and airp-director-* via play must be rejected.
  await rejected(req('commitDayPlan', { planId: 'x', proposal: samples.gm['plan-day:1'].input.proposal }), []);
  await rejected(req('play', { type: 'airp-director-prepare-day' }), []);

  // 2. Negative daily plan proposals (wrong day, fictional location, budget overflow, unreviewed free card).
  const baseBlueprint = samples.gm['plan-day:1'].input.blueprint;
  const baseProposal = samples.gm['plan-day:1'].input.proposal;
  const badCases = [
    ['wrong-day', { ...baseProposal, day: 2 }],
    ['overflow-budget', {
      ...baseProposal,
      entries: [
        baseProposal.entries[0],
        {
          id: 'second-focus', fromPhase: 2, throughPhase: 3, basisIds: ['opening:return'],
          source: { kind: 'fixed', definitionId: 'ripple.elora.watch-note' },
        },
      ],
    }],
    ['unknown-fixed', {
      ...baseProposal,
      entries: [{
        id: 'bad-card', fromPhase: 2, throughPhase: 3, basisIds: ['opening:return'],
        source: { kind: 'fixed', definitionId: 'ripple.unknown.fake-card' },
      }],
    }],
    ['free-without-review', {
      ...baseProposal,
      entries: [{
        id: 'free-entry', fromPhase: 2, throughPhase: 3, basisIds: ['opening:return'],
        source: {
          kind: 'free',
          card: {
            version: 1, id: 'free.card', title: '虚构事件', tier: 'ripple', form: 'vignette',
            giverId: 'elora', actorIds: ['elora'], locationId: 'nonexistent-room',
            themeKey: 'free-theme', themeDescription: 'desc', objectIds: [],
            synopsis: 'syn', motivation: 'mot', load: 'light', volatility: 'inert', offerPhases: 8, repeat: 'once',
            choices: [{ id: 'ok', label: '好', intent: 'ok' }], actions: [],
            scenes: { offer: 'o', acceptance: 'a', result: 'r', declined: 'd' }, aftermath: null,
          },
        },
      }],
    }],
  ];
  for (const [label, badProposal] of badCases) {
    const badLedger = new Ledger(db, app, info.release, sampleModels({
      ...samples,
      gm: { ...samples.gm, 'plan-day:1': { tool: 'propose_day_plan', input: { blueprint: baseBlueprint, proposal: badProposal } } },
    }));
    const badCurrent = badLedger.mount(`bad-${label}`, `bad-${label}`, startState);
    await assert.rejects(badLedger.execute({
      mountId: badCurrent.mountId, sessionId: badCurrent.sessionId, branchId: badCurrent.branchId,
      mountEpoch: badCurrent.mountEpoch, expectedCheckpointId: badCurrent.checkpointId,
      action: 'planDay', payload: {}, clientRequestId: crypto.randomUUID(),
    }), `Expected bad daily proposal "${label}" to be rejected`);
  }

  // The anchor shares short verbatim fields with every action. Longer sources remain addressable.
  const dailyDispatch = app.agent.dispatch(startState, { action: 'planDay', payload: {}, clientRequestId: 'dispatch-check' });
  for (const name of ['inspect_state','read_episode','read_record','query_memories','read_lore']) {
    assert.ok(dailyDispatch.tools.includes(name), name);
  }
  assert.equal(dailyDispatch.stopAfter, 'propose_day_plan');
  const loreCatalog = app.readLoreCatalog();
  const preStartAnchor = app.agent.projectAnchor({ game: null, dice: null }, loreCatalog);
  const anchorCtx = app.agent.projectAnchor(startState, loreCatalog);
  const dailyCtx = app.agent.projectContext(startState, { action: 'planDay', payload: {}, clientRequestId: 'ctx-check' }, loreCatalog);
  assert.deepEqual(preStartAnchor.lore, dailyCtx.lore, 'pre-start anchor lore must match planDay byte-for-byte');
  assert.deepEqual(preStartAnchor.cast, dailyCtx.cast, 'pre-start anchor cast must match planDay byte-for-byte');
  assert.deepEqual(preStartAnchor.guide, dailyCtx.guide, 'pre-start anchor guide must match planDay byte-for-byte');
  assert.deepEqual(dailyCtx.lore, anchorCtx.lore, 'lore must align byte-for-byte with projectAnchor for contextDelta');
  assert.deepEqual(dailyCtx.cast, anchorCtx.cast, 'cast must align byte-for-byte with projectAnchor for contextDelta');
  assert.deepEqual(dailyCtx.guide, anchorCtx.guide, 'guide must align byte-for-byte with projectAnchor for contextDelta');
  assert.ok(dailyCtx.lore.worldBible.includes('前现代的知识边界'), 'GM must receive verbatim world_setting_bible');
  assert.ok(dailyCtx.lore.currentSituation.includes('守望者之崖'), 'GM must receive verbatim current_situation');
  assert.equal(dailyCtx.lore.economy, undefined, 'planDay baseline must not force-dump economic_lore into daily planning');
  assert.ok(loreCatalog.some(book => book.entries.some(e => e.id === 'economy' && e.body.includes('维稳公款'))), 'economic_lore must remain queryable via read_lore when needed');
  const vfsNodes = [...app.agent.stateVfs(startState)];
  const invNode = vfsNodes.find(n => n.path === '/mansion/inventory');
  assert.ok(invNode && !('publicFunds' in invNode.persist()) && !invNode.read[0]().includes('公款'), 'v2 VFS inventory must not expose publicFunds');
  const facNode = vfsNodes.find(n => n.path === '/mansion/facilities');
  assert.equal(facNode?.persist().mode, 'passive', 'v2 VFS facilities must project passive perks');
  assert.equal(dailyCtx.lore.prequelChronicle, undefined);
  assert.ok(estimateTokens(JSON.stringify(preStartAnchor)) < 4500);
  assert.ok(dailyCtx.lore.protagonist.includes('静谧之楔'), 'GM must receive verbatim 0-kael');
  assert.ok(dailyCtx.lore.locations.some(l => l.id === 'plaza' && l.name === '小广场'));
  assert.equal(dailyCtx.guide.optionalLoreIndex, undefined);
  assert.deepEqual(dailyCtx.guide.fixedCards, [], 'deprecated D5 prototype fixed cards must not be exposed to live GM');
  const [target] = dailyCtx.daily.patrolTargets;
  assert.equal(target.itemLabel, '空药箱');
  assert.equal(target.layer, 3);
  assert.equal(target.roomIndex, 0);
  assert.equal(baseProposal.entries[0].source.card.actions[0].objectiveId, target.objectiveId);
  const checkProposal = input => app.agent.tools.propose_day_plan.execute(startState, input, {action: 'planDay', clientRequestId: 'probe'});
  for (const verdict of ['same', 'uncertain']) {
    const input = visitPlan(baseBlueprint, 'elora', 'elora', 0);
    input.review.decisions[0].verdict = verdict;
    assert.equal(checkProposal(input).rejected.path, 'director.review');
    input.review.decisions[0].verdict = 'new';
    assert.ok(checkProposal(input).value.accepted);
  }
  const locations = await checkMansionArt(load, resolve(copy, 'web'));
  const {DIRECTOR_LOCATIONS} = await load('content/gameplay/airp-director/locations');
  const {HOUSEHOLD_RESIDENT_CAST} = await load('content/gameplay/airp-director/residents');
  const schedules = {...DIRECTOR_LOCATIONS, ...HOUSEHOLD_RESIDENT_CAST.locations};
  const playable = new Set(Object.values(schedules).flatMap(schedule => Object.values(schedule)));
  const {additionalMeetingRooms} = await load('content/gameplay/airp-director/meeting-rooms');
  for (const id of Object.keys(additionalMeetingRooms)) {
    assert.ok(locations.has(id));
    playable.add(id);
  }
  assert.equal(playable.size, 24);
  assert.deepEqual(new Set(dailyCtx.lore.locations.map(location => location.id)), playable);
  assert.deepEqual(dailyCtx.cast.scheduleOrder, ['dawn','day','dusk','night']);
  assert.deepEqual(dailyCtx.cast.residents.map(actor => actor.actorId).sort(), Object.keys(schedules).sort());
  for (const {actorId, schedule} of dailyCtx.cast.residents) {
    assert.deepEqual(schedule, dailyCtx.cast.scheduleOrder.map(slot => schedules[actorId][slot]));
    for (const [phase, location] of schedule.entries()) {
      assert.ok(locations.has(location), location);
      const proposal = checkProposal(visitPlan(baseBlueprint, actorId, location, phase));
      assert.ok(proposal.value?.accepted, JSON.stringify([actorId, phase, proposal.rejected]));
    }
  }
  const { projectOffer } = await load('koma-app/offer');
  const { sharedGmContext } = await load('koma-app/daily');
  for (const room of ['hall', 'kitchen']) {
    const plan = visitPlan(baseBlueprint, 'elora', room, 0);
    plan.proposal.entries[0].source.card.actorIds.push('norma');
    plan.proposal.scheduleOverrides = [{actorId:'abyssa', slot:'dawn', locationId:'library'}];
    plan.proposal.morningNote = '窗边晒着刚洗好的围巾。';
    const checked = checkProposal(plan);
    assert.ok(checked.value?.accepted, JSON.stringify(checked.rejected));
    const applied = app.apply(startState, 'commitDayPlan', checked.mutation.payload, undefined, undefined, crypto.randomUUID());
    assert.ok(applied.result.ok, JSON.stringify(applied.result.error));
    const {mansion} = app.projectView(applied.state);
    assert.equal(mansion.morningNote, plan.proposal.morningNote);
    assert.equal(mansion.weather, dailyCtx.world.weather);
    assert.equal(mansion.actorLocations.elora, room);
    assert.equal(mansion.actorLocations.norma, room);
    assert.equal(mansion.actorLocations.abyssa, 'library');
    assert.equal(mansion.entrances[0].locationId, room);
    const record = unpack(applied.state.game);
    const scene = projectOffer(record, {eventId:mansion.entrances[0].eventId, locationId:room});
    assert.deepEqual(scene.actorIds, ['elora','norma']);
    assert.deepEqual(sharedGmContext(record, loreCatalog).world.actorLocations, mansion.actorLocations);
    const roster = projectState([...app.agent.stateVfs(applied.state)], {perspective:'gm', lod:1}).find(f => f.path === '/party/roster');
    assert.deepEqual(roster.value.actorLocations, mansion.actorLocations);
    assert.equal(mansion.hasMeeting, true);
    plan.proposal.scheduleOverrides[0].actorId = 'norma';
    assert.equal(checkProposal(plan).rejected.path, 'director.window');
    delete plan.proposal.scheduleOverrides;
    const other = structuredClone(plan.proposal.entries[0]);
    other.id = 'other';
    Object.assign(other.source.card, {id:'other', themeKey:'other', giverId:'kororo', actorIds:['kororo','norma'], load:'light'});
    plan.proposal.entries.push(other);
    plan.review.decisions.push({...plan.review.decisions[0], entryId:'other'});
    assert.equal(checkProposal(plan).rejected.path, 'director.window');
  }
  // A dawn invitation outside the usual round must not reclaim its co-star
  // for a repeat meeting during a separate, valid afternoon appointment.
  const morningVisit = visitPlan(baseBlueprint, 'elora', 'greenhouse', 0);
  const afternoonVisit = visitPlan(baseBlueprint, 'norma', 'hall', 1);
  const second = afternoonVisit.proposal.entries[0];
  second.id = 'tea';
  Object.assign(second.source.card, {id:'tea', themeKey:'tea', load:'light', actorIds:['norma','elora']});
  morningVisit.proposal.entries.push(second);
  morningVisit.review.decisions.push({...afternoonVisit.review.decisions[0], entryId:'tea'});
  const both = checkProposal(morningVisit);
  assert.ok(both.value?.accepted, JSON.stringify(both.rejected));
  const am = app.apply(startState, 'commitDayPlan', both.mutation.payload, undefined, undefined, crypto.randomUUID());
  assert.equal(app.projectView(am.state).mansion.actorLocations.elora, 'greenhouse');
  const pm = app.apply(am.state, 'play', {type:'advance-phase'}, undefined, undefined, crypto.randomUUID());
  const advance = state => app.apply(state, 'play', {type:'advance-phase'}, undefined, undefined, crypto.randomUUID()).state;
  const dawn = advance(advance(advance(pm.state)));
  assert.deepEqual(dawn.game.airpDirector.events.map(e => [e.status, e.closeReason]),
    [['closed','expired'], ['closed','expired']]);
  assert.equal(app.projectView(dawn).mansion.hasMeeting, false);
  const afternoon = app.projectView(pm.state).mansion;
  assert.equal(afternoon.actorLocations.elora, 'hall');
  assert.deepEqual(afternoon.entrances.map(e => e.actorId), ['norma']);
  const afternoonRecord = unpack(pm.state.game);
  const nextScene = projectOffer(afternoonRecord, {eventId:afternoon.entrances[0].eventId, locationId:'hall'});
  assert.deepEqual(nextScene.actorIds, ['norma','elora']);
  assert.deepEqual(sharedGmContext(afternoonRecord, loreCatalog).world.actorLocations, afternoon.actorLocations);
  for (const room of ['abyssa', 'array', 'attic', 'seal']) {
    assert.equal(checkProposal(visitPlan(baseBlueprint, 'elora', room, 0)).rejected.path, 'director.location');
  }
  const {DIRECTOR_FIXED_CARDS} = await load('content/gameplay/airp-director/content');
  for (const {card} of DIRECTOR_FIXED_CARDS) {
    const proposal = structuredClone(baseProposal);
    proposal.entries[0].source = {kind:'fixed', definitionId:card.id};
    if (card.load === 'light') proposal.focus = null;
    assert.equal(checkProposal({blueprint:baseBlueprint, proposal}).rejected.path, 'director.fixed');
    const result = app.apply(startState, 'commitDayPlan', {planId:'probe', proposal:{...proposal, version:1}},
      undefined, undefined, crypto.randomUUID());
    assert.equal(result.result.error.path, 'director.fixed');
    assert.deepEqual(result.state, startState);
  }
  console.log('31 packaged backgrounds and previews, 24 locations, dynamic meetings and draft guards passed');
  const mismatched = structuredClone(samples.gm['plan-day:1'].input);
  mismatched.proposal.entries[0].source.card.objectIds = [];
  assert.equal(checkProposal(mismatched).rejected.path, 'director.objects');
  const unknown = structuredClone(samples.gm['plan-day:1'].input);
  unknown.proposal.entries[0].source.card.actions[0].objectiveId = 'unknown';
  assert.equal(checkProposal(unknown).rejected.path, 'director.objective');
  const wrongActor = structuredClone(samples.gm['plan-day:1'].input);
  const patrolCard = wrongActor.proposal.entries[0].source.card;
  patrolCard.actorIds.push('eustice');
  patrolCard.actions[0].actorId = 'eustice';
  assert.equal(checkProposal(wrongActor).rejected.path, 'director.objective');
  assert.equal(dailyCtx.guide.householdGuidance, undefined, 'legacy D5 householdGuidance must not be injected into live GM guide');
  const body = id => loreCatalog[0].entries.find(e => e.id === id).body;
  for (const actor of dailyCtx.cast.residents) {
    assert.match(actor.brief, /identity：.+core_color：/);
    assert.equal(actor.personality, undefined);
    assert.equal(actor.relationships, undefined);
    assert.match(body(actor.actorId), /speaking_style:/);
  }
  assert.match(body('prequel'), /伪典的圣战/);
  assert.match(body('eustice-relations'), /风纪委员与街头太妹/);
  assert.match(body('eustice'), /完美主义的吃瘪与操心/);
  assert.match(body('norma-relations'), /绝对可靠的长期雇主/);
  assert.match(body('norma-past'), /雨夜违抗肃清指令/);
  const minimalFreeLedger = new Ledger(db, app, info.release, sampleModels({
    ...samples,
    gm: {
      ...samples.gm,
      'plan-day:1': {
        tool: 'propose_day_plan',
        input: {
          blueprint: {
            audit: '第 1 日清晨刚返馆，艾比希斯与玛丽埃塔在主宅二层有自然交集，可用旧毛毯日常切入。',
            cut: '毙掉把任意一方写成乱塞杂物或串账吵架的低级矛盾废案。',
            dynamics: '清晨安排艾比希斯与玛丽埃塔围绕旧毛毯折法与晾晒习惯直接对戏，双方各有合理生活偏好、不捧一踩一，玩家进场可自在插话。',
            pacing: '清晨单场轻小景、白昼黄昏留白，未越程序与事实底线。',
          },
          proposal: {
            day: 1,
            reason: '清晨在魔王房安排艾比希斯与玛丽埃塔围绕旧毛毯折法的轻日常互动。',
            focus: null,
            entries: [{
              id: 'day1-abyssa-blanket',
              fromPhase: 0,
              throughPhase: 1,
              basisIds: ['opening:return'],
              source: {
                kind: 'free',
                card: {
                  id: 'free.abyssa.blanket-corner',
                  title: '毛毯折角的小分歧',
                  form: 'vignette',
                  giverId: 'abyssa',
                  actorIds: ['abyssa', 'marietta'],
                  locationId: 'abyssa',
                  themeKey: 'house.abyssa.blanket-corner',
                  themeDescription: '艾比希斯和玛丽埃塔对毛毯叠法意见不同',
                  synopsis: '艾比希斯嫌玛丽埃塔把刚找回的旧毛毯叠得太方正，随手拉塌一角当作靠垫。',
                  motivation: '自然呈现两人不同的生活分寸，无需派任务。',
                  load: 'light',
                  // Intentionally pass mismatched D5 mechanical coupling (consequential + null aftermath + 4 phases)
                  // to confirm normalizeFreeCard reconciles internal invariants cleanly without tripping GM.
                  volatility: 'consequential',
                  offerPhases: 4,
                  aftermath: null,
                },
              },
            }],
          },
          review: {
            decisions: [{
              entryId: 'day1-abyssa-blanket',
              verdict: 'new',
              reason: '全新日常小景，与冷却主题不重。',
            }],
          },
        },
      },
    },
  }));
  const mfCur = minimalFreeLedger.mount('minimal-free-2c', 'minimal-free', startState);
  const mfOut = await minimalFreeLedger.execute({
    mountId: mfCur.mountId, sessionId: mfCur.sessionId, branchId: mfCur.branchId,
    mountEpoch: mfCur.mountEpoch, expectedCheckpointId: mfCur.checkpointId,
    action: 'planDay', payload: {}, clientRequestId: crypto.randomUUID(),
  });
  assert.equal(mfOut.receipt.result.ok, true);
  assert.equal(mfOut.snapshot.view.mansion.entrances.length, 1);
  assert.equal(mfOut.snapshot.view.mansion.entrances[0].actorId, 'abyssa');
  assert.equal(mfOut.snapshot.view.mansion.entrances[0].locationId, 'abyssa');
  assert.equal(mfOut.snapshot.view.mansion.actorLocations.marietta, 'abyssa');
  // Verify visiting co-actor ("串门"): Marietta's dawn schedule is 'maid', yet she joins Abyssa at 'abyssa'!
  const visitOffer = projectOffer(
    unpack(minimalFreeLedger.readCheckpoint(mfOut.snapshot.checkpointId).game),
    { eventId: mfOut.snapshot.view.mansion.entrances[0].eventId, locationId: 'abyssa' },
  );
  assert.deepEqual(visitOffer.actorIds, ['abyssa', 'marietta'], 'explicit event co-actor must be allowed to visit scene location');
  // Explicit tampered planHash must still be rejected!
  const badHashLedger = new Ledger(db, app, info.release, sampleModels({
    ...samples,
    gm: {
      ...samples.gm,
      'plan-day:1': {
        tool: 'propose_day_plan',
        input: {
          blueprint: baseBlueprint,
          proposal: {
            day: 1, reason: '篡改哈希', focus: null,
            entries: [{
              id: 'day1-bad-hash', fromPhase: 0, throughPhase: 0, basisIds: ['opening:return'],
              source: {
                kind: 'free',
                card: {
                  id: 'free.abyssa.bad-hash', title: '篡改测试', form: 'vignette',
                  giverId: 'abyssa', actorIds: ['abyssa'], locationId: 'abyssa',
                  themeKey: 'house.abyssa.bad-hash', themeDescription: '篡改测试',
                  synopsis: '测试', motivation: '测试', load: 'light',
                },
              },
            }],
          },
          review: {
            planHash: '0'.repeat(64),
            decisions: [{ entryId: 'day1-bad-hash', verdict: 'new', reason: '测试' }],
          },
        },
      },
    },
  }));
  const bhCur = badHashLedger.mount('bad-hash-2c', 'bad-hash', startState);
  await assert.rejects(badHashLedger.execute({
    mountId: bhCur.mountId, sessionId: bhCur.sessionId, branchId: bhCur.branchId,
    mountEpoch: bhCur.mountEpoch, expectedCheckpointId: bhCur.checkpointId,
    action: 'planDay', payload: {}, clientRequestId: crypto.randomUUID(),
  }));

  // 3. Valid Day 1 plan at dawn: replay idempotency + duplicate rejection + zero mock jobs/materials.
  const planCmd = req('planDay', {});
  const planned = await ledger.execute(planCmd);
  assert.equal(planned.receipt.result.ok, true);
  assert.equal(planned.receipt.result.day, 1);
  assert.equal(planned.receipt.result.entryCount, 1);
  // Pre-start anchor froze lore/cast/guide at msg[1], so Day 1 planDay msg[2] sends 0 bytes for them!
  const day1PlanTurn = JSON.parse(db.prepare('SELECT turn FROM gm_turns WHERE checkpointId=?').get(planned.snapshot.checkpointId).turn);
  const day1PromptJson = JSON.parse(day1PlanTurn.prompt);
  assert.equal(day1PromptJson.context.lore, undefined, 'Day 1 planDay must reuse pre-start anchor lore at 0 bytes');
  assert.equal(day1PromptJson.context.cast, undefined, 'Day 1 planDay must reuse pre-start anchor cast at 0 bytes');
  assert.equal(day1PromptJson.context.guide, undefined, 'Day 1 planDay must reuse pre-start anchor guide at 0 bytes');
  assert.equal(planned.receipt.facts.delivery.scope.kind, 'current');
  assert.deepEqual(planned.receipt.facts.delivery.presentation.items.map(i => i.label), ['洋馆动静']);
  assert.equal((await ledger.execute(planCmd)).receipt.replayed, true);
  current = planned.snapshot;
  assert.equal(current.view.mansion.dayPlanned, true);
  assert.equal(current.view.mansion.canPlanDay, false);
  // Planned for dusk (phase 2..3) — MUST NOT leak into public view at dawn (phase 0) or day (phase 1)!
  assert.equal(current.view.mansion.entrances.length, 0);
  assert.ok(!JSON.stringify(current.view).includes('旧药箱'));
  // Duplicate new planDay click on same day rejects with ZERO model calls!
  await rejected(req('planDay', {}), []);

  const afterPlanRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  assert.equal(afterPlanRecord.airpDirector.jobs.length, 0);
  assert.equal(Object.keys(afterPlanRecord.airpDirector.materials).length, 0);
  assert.equal(afterPlanRecord.airpDirector.lowMaterial, undefined);
  assert.equal(afterPlanRecord.airpDirector.commissionVersion, 1);

  // Verify SQLite episode_mutations captured VFS persistent diffs.
  const mutCount = db.prepare('SELECT count(*) AS n FROM episode_mutations WHERE checkpointId=?').get(current.checkpointId).n;
  assert.ok(mutCount > 0, 'Expected VFS persistent mutations recorded in SQLite');

  // Advance dawn -> day -> dusk: Elora's offer publishes automatically at phase 2 in plaza!
  await exec('play', { type: 'advance-phase' });
  assert.equal(current.view.mansion.phase, 'day');
  assert.equal(current.view.mansion.entrances.length, 0);
  await exec('play', { type: 'advance-phase' });
  assert.equal(current.view.mansion.phase, 'dusk');
  assert.equal(current.view.mansion.entrances.length, 1);
  const entrance = current.view.mansion.entrances[0];
  assert.equal(entrance.actorId, 'elora');
  assert.equal(entrance.locationId, 'plaza');
  assert.equal(entrance.canOpenOffer, true);
  assert.equal(entrance.status, 'offered');
  const eventId = entrance.eventId;

  // 4. Privacy isolation test (100% real D5 commits, zero state tampering!):
  //    a) Absent-actor secret (known to Marietta at dawn/maid, NOT Elora at dusk/plaza)
  //       must be visible to GM under /relations/marietta, and 0 times in Elora's Writer prompt.
  //    b) GM-only secret (consequential aftermath with playerKnows=false + themeDescription)
  //       must be visible to GM under /gm/blacklist & /relations/marietta, and 0 times in
  //       Writer messages, public Surface view, AND Memory Journal / readReplay!
  const SECRET_ABSENT = '玛丽埃塔私密暗号九九一七';
  const SECRET_GM_ONLY = 'GM私密主题标记四四二一';
  const privCard = {
    version: 1, id: 'free.marietta.private-note', title: '女仆长室的旧清单', tier: 'ripple', form: 'vignette',
    giverId: 'marietta', actorIds: ['marietta'], locationId: 'maid',
    themeKey: 'theme.marietta.private-note', themeDescription: `仅导演可见：${SECRET_GM_ONLY}`,
    objectIds: [], synopsis: `仅导演可见：${SECRET_GM_ONLY}`, motivation: '核对洋馆密档',
    load: 'light', volatility: 'consequential', offerPhases: 4, repeat: 'once',
    choices: [{ id: 'participate', label: '听她嘱咐', intent: '听完嘱咐' }], actions: [],
    scenes: { offer: '提出私事', acceptance: '回应', result: '收尾', declined: '婉拒' },
    aftermath: { intent: `未公开后续：${SECRET_ABSENT}`, actorIds: ['marietta'] },
  };
  const privProposal = {
    version: 1, day: 1, reason: '测试六人常驻与私密视角隔离',
    focus: { kind: 'new', id: 'entry-elora' },
    entries: [
      { ...baseProposal.entries[0], id: 'entry-elora' },
      { id: 'entry-marietta', fromPhase: 0, throughPhase: 0, basisIds: ['opening:return'], source: { kind: 'free', card: privCard } },
    ],
  };
  const privReview = {
    decisions: privProposal.entries.map(e => ({ entryId: e.id, verdict: 'new', reason: '新事件' })),
  };
  const privSamples = {
    ...samples,
    gm: { ...samples.gm, 'plan-day:1': { tool: 'propose_day_plan', input: { blueprint: baseBlueprint, proposal: privProposal, review: privReview } },
      'plan-day:2': {tool:'propose_day_plan', input:visitPlan(baseBlueprint, 'elora', 'plaza', 6)} },
  };
  const privLedger = new Ledger(db, app, info.release, sampleModels(privSamples));
  let privCur = privLedger.mount('privacy-2c', 'privacy-mount', startState);
  const pReq = (action, payload) => ({
    mountId: privCur.mountId, sessionId: privCur.sessionId, branchId: privCur.branchId,
    mountEpoch: privCur.mountEpoch, expectedCheckpointId: privCur.checkpointId,
    action, payload, clientRequestId: crypto.randomUUID(),
  });
  privCur = (await privLedger.execute(pReq('planDay', {}))).snapshot;
  // Both unopened invitations expire. Only Marietta knows her consequential aftermath.
  for (let i = 0; i < 3; i++) privCur = (await privLedger.execute(pReq('play', { type: 'advance-phase' }))).snapshot;
  const night = unpack(privLedger.readCheckpoint(privCur.checkpointId).game);
  privCur = (await privLedger.execute(pReq('play', { type: 'advance-phase' }))).snapshot;
  const nextMorning = privLedger.readCheckpoint(privCur.checkpointId);
  const missed = app.agent.projectContext(nextMorning, pReq('planDay', {}), loreCatalog).daily;
  assert.ok(missed.playedLedger.some(row => row.themeDescription.includes(SECRET_GM_ONLY)));
  assert.equal(missed.followups.length, 0);
  assert.deepEqual(missed.existingTasks, []);
  assert.deepEqual(missed.reserves, []);
  // Same slot and target, but from a curated card. Keep all shipped drafts disabled.
  const {DAILY_AIRP_CATALOG: catalog} = await load('game-runtime/estate-context');
  const {reduceDirectorCommit} = await load('game-application/airp-director/reducer');
  const day2 = unpack(nextMorning.game);
  const fixture = structuredClone(night.airpDirector);
  const curated = fixture.events.find(e => e.card.form === 'sortie');
  curated.origin = 'fixed';
  const input = {head:day2.head, before:night.snapshot.campaign, after:day2.snapshot.campaign, facts:day2.facts,
    group:day2.facts.slice(-1), run:null, retracted:[]};
  const reserved = reduceDirectorCommit(catalog, night.narrative, fixture, input).director;
  assert.equal(reserved.events.find(e => e.id === curated.id).status, 'reserve');
  const {validateStagePlan} = await load('koma-app/daily');
  const reissue = validateStagePlan({...day2, airpDirector:reserved}, {
    version:1, day:2, reason:'再约', focus:{kind:'new', id:'reissue'},
    entries:[{id:'reissue', fromPhase:6, throughPhase:6, basisIds:['opening:return'], source:{kind:'reserve',eventId:curated.id}}],
  });
  assert.deepEqual(reissue.entries[0].card, curated.card);
  privCur = (await privLedger.execute(pReq('planDay', {}))).snapshot;
  for (let i = 0; i < 2; i++) privCur = (await privLedger.execute(pReq('play', { type: 'advance-phase' }))).snapshot;
  const privEloraEntrance = privCur.view.mansion.entrances.find(e => e.actorId === 'elora');
  assert.ok(privEloraEntrance);
  const privState = privLedger.readCheckpoint(privCur.checkpointId);
  const visit = privState.game.airpDirector.events.find(e => e.id === privEloraEntrance.eventId);
  privSamples.gm[visit.card.id] = samples.gm['ripple.elora.old-medicine-case'];
  const privVfs = [...app.agent.stateVfs(privState, {
    action: 'enterScene', payload: { eventId: privEloraEntrance.eventId, locationId: 'plaza' }, clientRequestId: 'vfs-priv',
  })];
  assert.deepEqual(app.agent.audience(privState, {action:'planDay'}), []);
  assert.ok(projectState(privVfs, {perspective:'writer', lod:1, audience:[]}).every(f => f.visibility === 'public'));
  const index = '/events/' + privEloraEntrance.eventId;
  assert.ok(privVfs.some(row => row.path === index));
  assert.deepEqual(projectState(privVfs, {perspective:'writer', lod:1, audience:['elora','marietta'], paths:new Set([index])}), []);
  const gmMarietta = projectState(privVfs, { perspective: 'gm', lod: 2, paths: new Set(['/relations/marietta', '/gm/blacklist']) });
  assert.ok(JSON.stringify(gmMarietta).includes(SECRET_ABSENT), 'GM must see absent Marietta aftermath secret in /relations/marietta');
  assert.ok(JSON.stringify(gmMarietta).includes(SECRET_GM_ONLY), 'GM must see gm_only theme secret in /gm/blacklist');
  const writerVfs = projectState(privVfs, { perspective: 'writer', lod: 1 });
  assert.ok(!JSON.stringify(writerVfs).includes(SECRET_ABSENT), 'Writer VFS must strip absent actor secret');
  assert.ok(!JSON.stringify(writerVfs).includes(SECRET_GM_ONLY), 'Writer VFS must strip gm_only secret');
  assert.ok(!writerVfs.some(f => f.path === '/relations/marietta'), 'Absent actor relation must not project to Writer');
  // Execute real GM -> Writer offer for Elora on the privacy session and audit Writer prompt, View, and Memory Journal!
  privCur = (await privLedger.execute(pReq('enterScene', { eventId: privEloraEntrance.eventId, locationId: 'plaza' }))).snapshot;
  const privOfferOut = await privLedger.execute(pReq('openScene', { eventId: privEloraEntrance.eventId }));
  const privWriterReq = privLedger.journal.events(privOfferOut.receipt.executionId).find(e => e.kind === 'writer_request').data;
  const privPrompt = privWriterReq.messages.map(m => m.content).join('\n');
  assert.deepEqual(privWriterReq.historyRecall.audience, ['elora']);
  assert.ok(privPrompt.includes(index));
  assert.ok(!privPrompt.includes(SECRET_ABSENT), 'Absent actor secret leaked into Writer messages');
  assert.ok(!privPrompt.includes(SECRET_GM_ONLY), 'GM-only secret leaked into Writer messages');
  assert.ok(!JSON.stringify(privOfferOut.snapshot.view).includes(SECRET_ABSENT), 'Absent actor secret leaked into public view');
  assert.ok(!JSON.stringify(privOfferOut.snapshot.view).includes(SECRET_GM_ONLY), 'GM-only secret leaked into public view');
  for (const entry of privOfferOut.snapshot.view.queries.memoryJournal.entries) {
    const replay = privLedger.readReplay(privOfferOut.snapshot, privOfferOut.snapshot.checkpointId, entry.id);
    assert.ok(!JSON.stringify(replay).includes(SECRET_ABSENT), 'Absent actor secret leaked into Memory Journal replay');
    assert.ok(!JSON.stringify(replay).includes(SECRET_GM_ONLY), 'GM-only secret leaked into Memory Journal replay');
  }

  // Enter & perform the offer on the primary Day 1 dusk session via real Stage GM -> Writer and inspect writer_request.messages!
  await exec('enterScene', { eventId, locationId: 'plaza' });
  const offerOut = await exec('openScene', { eventId });
  const offerEvents = ledger.journal.events(offerOut.receipt.executionId);
  const writerReq = offerEvents.find(e => e.kind === 'writer_request').data;
  const promptText = writerReq.messages.map(m => m.content).join('\n');
  assert.ok(!promptText.includes('slot:3:0:cleared'));
  assert.ok(!promptText.includes('/gm/'));
  assert.ok(offerOut.receipt.floorId);
  assert.equal(current.view.scene.currentTurn.cursor, 0);
  assert.equal(current.view.scene.readComplete, false);
  assert.equal(current.view.scene.paused, false);

  // 5. Enforce reading contract: cannot accept or decline before reading completes!
  await rejected(req('leaveScene', { decision: 'accept', eventId, choiceId: 'participate' }), []);
  await rejected(req('leaveScene', { decision: 'decline', eventId }), []);
  // Unpaused offer blocks play/dice.
  await rejected(req('play', { type: 'advance-phase' }), []);

  // Advance mid-read (0 -> 1 -> 2), pause, verify resume reuses stored prose with 0 model calls!
  await exec('readScene', { type: 'advance', eventId, turn: 1, cursor: 0 });
  assert.equal(current.view.scene.currentTurn.cursor, 1);
  await exec('readScene', { type: 'advance', eventId, turn: 1, cursor: 1 });
  assert.equal(current.view.scene.currentTurn.cursor, 2);
  await exec('readScene', { type: 'pause', eventId });
  assert.equal(current.view.scene.paused, true);
  assert.equal(current.view.mansion.entrances[0].hasSavedOffer, true);
  await exec('readScene', { type: 'resume', eventId });
  assert.equal(current.view.scene.paused, false);
  assert.equal(current.view.scene.currentTurn.cursor, 2);

  // Complete reading Turn 1 -> commits D5 airp-director-stage-read!
  await exec('readScene', { type: 'advance', eventId, turn: 1, cursor: 2 });
  assert.equal(current.view.scene.currentTurn.cursor, 3);
  await exec('readScene', { type: 'advance', eventId, turn: 1, cursor: 3 });
  assert.equal(current.view.scene.readComplete, true);
  assert.equal(current.view.scene.canDecline, true);
  assert.equal(current.view.scene.choices[0].id, 'participate');

  // Verify reading alone does NOT accept the commission!
  const afterReadRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  const readEvent = afterReadRecord.airpDirector.events.find(e => e.id === eventId);
  assert.equal(readEvent.status, 'offered');
  assert.equal(readEvent.readSceneIds.length, 1);
  assert.equal(registeredPatrol(readEvent), false);
  // Verify Memory Journal contains the read offer and replay works without issues.
  assert.equal(current.view.queries.memoryJournal.status, 'ready');
  assert.equal(current.view.queries.memoryJournal.issues, undefined);
  const offerJournalEntry = current.view.queries.memoryJournal.entries.find(e => e.title === '旧药箱的搭扣');
  assert.ok(offerJournalEntry, 'Read offer must appear in Memory Journal');
  const offerReplay = ledger.readReplay(current, current.checkpointId, offerJournalEntry.id);
  assert.ok(offerReplay.blocks.length >= 4, 'Expected 4 read lines in replay');
  assert.ok(!JSON.stringify(offerReplay).includes(SECRET_ABSENT));

  // Save post-read state to Slot 32 for accept / decline / defer forks!
  const postReadSlot = slot('save', '32', null);

  // 6A. Accept branch: leaveScene -> localSceneSettlement -> actionPhase=2, registeredPatrol=true, persists across day & SQLite restart!
  const accOut = await exec('leaveScene', { decision: 'accept', eventId, choiceId: 'participate' });
  assert.equal(current.view.scene, undefined);
  assert.ok(current.view.pendingSettlement);
  await exec('localSceneSettlement', { decisionId: accOut.receipt.result.decisionId });
  assert.equal(current.view.pendingSettlement, undefined);
  const acceptedRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  const acceptedEvent = acceptedRecord.airpDirector.events.find(e => e.id === eventId);
  assert.equal(acceptedEvent.status, 'accepted');
  assert.equal(acceptedEvent.actionPhase, 2);
  assert.equal(registeredPatrol(acceptedEvent), true);
  assert.equal(acceptedRecord.airpDirector.jobs.length, 0);
  assert.equal(current.view.commissions.length, 1);
  assert.equal(current.view.commissions[0].id, eventId);
  assert.equal(current.view.commissions[0].registered, true);
  assert.equal(current.view.commissions[0].state, 'ready');
  assert.equal(current.view.commissions[0].routeId, 'old-manor.maintenance');
  assert.equal(current.view.commissions[0].goal, '取回空药箱');

  // Cross-day on Accept branch + Day 2 quiet-day plan (留白) + 64-day theme exclusion check!
  await exec('play', { type: 'advance-phase' }); // dusk -> night
  await exec('play', { type: 'advance-phase' }); // night -> day 2 dawn
  assert.equal(current.view.mansion.day, 2);
  assert.equal(current.view.mansion.canPlanDay, true);
  const pendingState = ledger.readCheckpoint(current.checkpointId);
  const pending = app.agent.projectContext(pendingState, req('planDay', {}), loreCatalog).daily;
  assert.deepEqual(pending.existingTasks.map(task => [task.id, task.load]), [[eventId, 'focus']]);
  assert.deepEqual(pending.budget.publishedIds, []);
  assert.deepEqual(pending.patrolTargets, []);
  assert.deepEqual(pending.playedLedger.map(row => row.status), ['accepted']);
  // Carrying the patrol blocks a second patrol, not a fresh day's focus vignette.
  const competing = visitPlan(baseBlueprint, 'elora', 'plaza', 6);
  const tool = app.agent.tools.propose_day_plan;
  const nextVisit = tool.execute(pendingState, competing, req('planDay', {}));
  assert.ok(nextVisit.value.accepted);
  const booked = app.apply(pendingState, 'commitDayPlan', nextVisit.mutation.payload, undefined, undefined, crypto.randomUUID());
  const published = advance(advance(booked.state));
  assert.ok(app.projectView(published).mansion.entrances.some(e => e.form === 'vignette'));
  assert.equal(published.game.airpDirector.budgets.find(b => b.day === 2).focusIds.length, 1);
  assert.ok(registeredPatrol(published.game.airpDirector.events.find(e => e.id === eventId)));
  competing.proposal.entries[0].source.card.themeKey = baseProposal.entries[0].source.card.themeKey;
  assert.equal(tool.execute(pendingState, competing, req('planDay', {})).rejected.path, 'director.theme');
  // Attempting to re-propose the same Elora card on Day 2 must be rejected.
  const day2RepeatLedger = new Ledger(db, app, info.release, sampleModels({
    ...samples,
    gm: {
      ...samples.gm,
      'plan-day:2': {
        tool: 'propose_day_plan',
        input: {
          blueprint: baseBlueprint,
          proposal: {
            version: 1, day: 2, reason: '重复尝试', focus: { kind: 'new', id: 'dup' },
            entries: [{ ...baseProposal.entries[0], id: 'dup', fromPhase: 6, throughPhase: 7 }],
          },
          review: { decisions: [{ entryId: 'dup', verdict: 'new', reason: '重复尝试' }] },
        },
      },
    },
  }));
  const day2RepeatCur = day2RepeatLedger.mount('daily-repeat', 'daily-repeat', ledger.readCheckpoint(current.checkpointId));
  await assert.rejects(day2RepeatLedger.execute({
    mountId: day2RepeatCur.mountId, sessionId: day2RepeatCur.sessionId, branchId: day2RepeatCur.branchId,
    mountEpoch: day2RepeatCur.mountEpoch, expectedCheckpointId: day2RepeatCur.checkpointId,
    action: 'planDay', payload: {}, clientRequestId: crypto.randomUUID(),
  }));
  // Valid quiet day (entries: [], focus: null) succeeds on Day 2!
  assert.equal(current.view.mansion.autoPlanDay, true);
  const cold = ledger.view(current.sessionId);
  assert.equal(cold.view.mansion.autoPlanDay, true);
  const morning = await exec('beginDayPlan', {day:2});
  const day2Out = await exec('planDay', {attemptId:morning.receipt.result.attemptId});
  assert.equal(current.view.mansion.actorLocations.abyssa, 'hall');
  assert.equal(current.view.mansion.autoPlanDay, false);
  assert.equal(current.view.mansion.canPlanDay, false);
  await rejected(req('planDay', {}), []);
  assert.equal(day2Out.receipt.result.day, 2);
  assert.equal(day2Out.receipt.result.entryCount, 0);
  const day2Turn = JSON.parse(db.prepare('SELECT turn FROM gm_turns WHERE checkpointId=?').get(day2Out.snapshot.checkpointId).turn);
  assert.deepEqual(JSON.parse(day2Turn.prompt).context.daily.playedLedger, pending.playedLedger);
  assert.equal(day2Out.receipt.facts.delivery.scope.kind, 'current');
  assert.deepEqual(day2Out.receipt.facts.delivery.presentation.items, []);
  assert.match(day2Out.receipt.facts.delivery.presentation.summary, /留白/);
  const acceptDay2Slot = slot('save', '1', null);

  // 6B. Fork from Slot 32 -> Decline branch: no active commission, closed/declined, 64-day cooldown blocks re-proposing on Day 2!
  slot('load', '32', postReadSlot.version, { fork: true });
  assert.equal(current.view.scene.readComplete, true);
  const decOut = await exec('leaveScene', { decision: 'decline', eventId });
  await exec('localSceneSettlement', { decisionId: decOut.receipt.result.decisionId });
  assert.equal(current.view.scene, undefined);
  const declinedRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  const declinedEvent = declinedRecord.airpDirector.events.find(e => e.id === eventId);
  assert.equal(declinedEvent.status, 'closed');
  assert.equal(declinedEvent.closeReason, 'declined');
  assert.equal(registeredPatrol(declinedEvent), false);
  assert.equal(current.view.commissions[0].active, false);
  assert.equal(current.view.commissions[0].registered, false);
  assert.equal(current.view.commissions[0].state, 'closed');
  await exec('play', { type: 'advance-phase' }); // night
  await exec('play', { type: 'advance-phase' }); // day 2 dawn
  const declineDay2Slot = slot('save', '2', null);
  const declined = app.agent.projectContext(ledger.readCheckpoint(current.checkpointId), req('planDay', {}), loreCatalog).daily;
  assert.deepEqual(declined.playedLedger.map(row => row.status), ['closed']);
  assert.equal(declined.playedLedger[0].themeKey, pending.playedLedger[0].themeKey);

  // Exercise the projection boundary on a copy, independent of the live ledger's branch and clock.
  const {projectDailyContext} = await load('koma-app/daily');
  const history = structuredClone(declinedRecord);
  const projected = () => projectDailyContext(history, loreCatalog).daily;
  history.snapshot.campaign.clock = {day:65, phase:'day'}; // phase 257, declined at 2
  assert.equal(projected().playedLedger.length, 1);
  assert.ok(projected().blockedThemes.some(t => t.sourceId === eventId));
  history.snapshot.campaign.clock.phase = 'dusk';
  assert.deepEqual(projected().playedLedger, []);
  assert.ok(!projected().blockedThemes.some(t => t.sourceId === eventId));
  history.airpDirector.events = Array.from({length:26}, (_,i) => ({
    ...declinedEvent, id:'event-'+i, endedPhase:100 + i,
    card:{...declinedEvent.card, themeKey:'theme-'+i},
  }));
  for (const status of ['cancelled', 'reserve']) {
    history.airpDirector.events.push({...declinedEvent, id:status, status, endedPhase:null, expiresPhase:101});
  }
  assert.deepEqual(projected().playedLedger.map(row => row.themeKey), Array.from({length:24}, (_,i) => 'theme-' + (i + 2)));
  const reserve = history.airpDirector.events.at(-1);
  reserve.card = {...reserve.card, form:'household', actions:[]};
  assert.deepEqual(projected().reserves, []);

  // 64-day (256-phase) cooldown after terminal decline MUST reject re-proposing same theme on Day 2!
  const cooldownCur = day2RepeatLedger.mount('daily-cooldown', 'daily-cooldown', ledger.readCheckpoint(current.checkpointId));
  await assert.rejects(day2RepeatLedger.execute({
    mountId: cooldownCur.mountId, sessionId: cooldownCur.sessionId, branchId: cooldownCur.branchId,
    mountEpoch: cooldownCur.mountEpoch, expectedCheckpointId: cooldownCur.checkpointId,
    action: 'planDay', payload: {}, clientRequestId: crypto.randomUUID(),
  }));

  // 6C. Fork from Slot 32 -> Defer branch: deferredUntil = phase + 1, still offered!
  slot('load', '32', postReadSlot.version, { fork: true });
  const defOut = await exec('leaveScene', { decision: 'defer', eventId });
  await exec('localSceneSettlement', { decisionId: defOut.receipt.result.decisionId });
  assert.equal(current.view.scene, undefined);
  const deferredRecord = unpack(ledger.readCheckpoint(current.checkpointId).game);
  const deferredEvent = deferredRecord.airpDirector.events.find(e => e.id === eventId);
  assert.equal(deferredEvent.status, 'offered');
  assert.equal(deferredEvent.deferredUntil, 3);
  assert.equal(current.view.mansion.entrances.length, 0);
  const deferred = current.view.mansion.tasks.find(t => t.eventId === eventId);
  assert.equal(deferred.meeting.deferred, true);
  assert.match(deferred.meeting.hint, /第 1 日夜晚.*小广场/);
  for (let i = 0; i < 4; i++) await exec('play', {type: 'advance-phase'});
  assert.ok(current.view.mansion.entrances.some(e => e.eventId === eventId && e.canOpenOffer));
  for (let i = 0; i < 4; i++) await exec('play', {type: 'advance-phase'});
  assert.equal(current.view.mansion.tasks.find(t => t.eventId === eventId).closeReason, 'expired');
  assert.equal(current.view.mansion.entrances.length, 0);
  const expiredState = ledger.readCheckpoint(current.checkpointId);
  const expired = app.agent.projectContext(expiredState, req('planDay', {}), loreCatalog).daily;
  assert.equal(expired.day, 3);
  assert.deepEqual(expired.existingTasks, []);
  assert.deepEqual(expired.budget.publishedIds, []);
  assert.ok(expired.blockedThemes.some(theme => theme.sourceId === eventId && theme.untilPhase === 10 + 256));
  const replacement = visitPlan(baseBlueprint, 'elora', 'plaza', 10);
  ledger = new Ledger(db, app, info.release, sampleModels({
    ...samples, gm:{...samples.gm, 'plan-day:3':{tool:'propose_day_plan', input:replacement}},
  }));
  current = ledger.mount('daily-2c', 'after-expiry');
  await exec('planDay', {});
  const today = unpack(ledger.readCheckpoint(current.checkpointId).game).airpDirector.budgets.find(b => b.day === 3);
  assert.equal(today.focusIds.length, 1);
  assert.deepEqual(today.lightIds, []);
  const replacementId = current.view.mansion.entrances[0].eventId;
  assert.notEqual(replacementId, eventId);

  // 7. Close SQLite, reopen, verify both Accept (slot 1) and Decline (slot 2) branches restore cleanly!
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release, sampleModels(samples));
  current = ledger.mount('daily-2c', 'reopened');
  assert.deepEqual(current.view.mansion.entrances.map(e => e.eventId), [replacementId]);
  assert.equal(current.view.mansion.tasks.find(t => t.eventId === eventId).closeReason, 'expired');
  slot('load', '1', acceptDay2Slot.version, { fork: true });
  assert.equal(current.view.mansion.day, 2);
  assert.equal(current.view.commissions[0].id, eventId);
  assert.equal(current.view.commissions[0].registered, true);
  assert.equal(current.view.commissions[0].state, 'ready');
  slot('load', '2', declineDay2Slot.version, { fork: true });
  assert.equal(current.view.mansion.day, 2);
  assert.equal(current.view.commissions[0].id, eventId);
  assert.equal(current.view.commissions[0].registered, false);
  assert.equal(current.view.commissions[0].state, 'closed');
  db.close();

  console.log('2C daily plan, stateVfs (6-cast/5-combat & privacy), offer read/pause/resume, accept/decline/defer forks, 64-day cooldown and SQLite restore passed');
}
