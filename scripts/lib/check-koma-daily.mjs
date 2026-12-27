import assert from 'node:assert/strict';
import { cp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { projectState } from '@koma/protocol/state-vfs';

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
  assert.equal(current.view.mansion.availableActorIds.length, 7); // kael + 6 household residents? Wait check exact list below
  const startState = ledger.readCheckpoint(current.checkpointId);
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
      gm: { ...samples.gm, 'plan-day:1': { tool: 'propose_day_plan', input: { proposal: badProposal } } },
    }));
    const badCurrent = badLedger.mount(`bad-${label}`, `bad-${label}`, startState);
    await assert.rejects(badLedger.execute({
      mountId: badCurrent.mountId, sessionId: badCurrent.sessionId, branchId: badCurrent.branchId,
      mountEpoch: badCurrent.mountEpoch, expectedCheckpointId: badCurrent.checkpointId,
      action: 'planDay', payload: {}, clientRequestId: crypto.randomUUID(),
    }), `Expected bad daily proposal "${label}" to be rejected`);
  }

  // 3. Valid Day 1 plan at dawn: replay idempotency + duplicate rejection + zero mock jobs/materials.
  const planCmd = req('planDay', {});
  const planned = await ledger.execute(planCmd);
  assert.equal(planned.receipt.result.ok, true);
  assert.equal(planned.receipt.result.day, 1);
  assert.equal(planned.receipt.result.entryCount, 1);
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
  const { directorHash } = await load('game-core/session/airp-director-rules');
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
      { id: 'entry-elora', fromPhase: 2, throughPhase: 3, basisIds: ['opening:return'], source: { kind: 'fixed', definitionId: 'ripple.elora.old-medicine-case' } },
      { id: 'entry-marietta', fromPhase: 0, throughPhase: 0, basisIds: ['opening:return'], source: { kind: 'free', card: privCard } },
    ],
  };
  const privReview = {
    version: 1, planHash: directorHash(privProposal),
    decisions: [{ entryId: 'entry-marietta', verdict: 'new', matchedSourceIds: [], reason: '新自由轻事件' }],
  };
  const privLedger = new Ledger(db, app, info.release, sampleModels({
    ...samples,
    gm: { ...samples.gm, 'plan-day:1': { tool: 'propose_day_plan', input: { proposal: privProposal, review: privReview } } },
  }));
  let privCur = privLedger.mount('privacy-2c', 'privacy-mount', startState);
  const pReq = (action, payload) => ({
    mountId: privCur.mountId, sessionId: privCur.sessionId, branchId: privCur.branchId,
    mountEpoch: privCur.mountEpoch, expectedCheckpointId: privCur.checkpointId,
    action, payload, clientRequestId: crypto.randomUUID(),
  });
  privCur = (await privLedger.execute(pReq('planDay', {}))).snapshot;
  // Advance 6 phases: phase 0 -> 4 triggers Marietta's consequential aftermath (playerKnows=false, knownBy=['marietta'] only!),
  // wait: Elora's offer is phase 2..3 (published at phase 2, expires at phase 2+8=10!). At phase 4->6 (Day 2 dusk) Elora is at plaza again!
  for (let i = 0; i < 6; i++) privCur = (await privLedger.execute(pReq('play', { type: 'advance-phase' }))).snapshot;
  const privEloraEntrance = privCur.view.mansion.entrances.find(e => e.actorId === 'elora');
  assert.ok(privEloraEntrance, 'Expected Elora offer reachable on Day 2 dusk after Marietta aftermath expired');
  const privState = privLedger.readCheckpoint(privCur.checkpointId);
  const privVfs = [...app.agent.stateVfs(privState, {
    action: 'enterScene', payload: { eventId: privEloraEntrance.eventId, locationId: 'plaza' }, clientRequestId: 'vfs-priv',
  })];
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

  // Cross-day on Accept branch + Day 2 quiet-day plan (留白) + 64-day theme exclusion check!
  await exec('play', { type: 'advance-phase' }); // dusk -> night
  await exec('play', { type: 'advance-phase' }); // night -> day 2 dawn
  assert.equal(current.view.mansion.day, 2);
  assert.equal(current.view.mansion.canPlanDay, true);
  // Attempting to re-propose the same Elora card on Day 2 must be rejected (occupied theme + existing focus)!
  const day2RepeatLedger = new Ledger(db, app, info.release, sampleModels({
    ...samples,
    gm: {
      ...samples.gm,
      'plan-day:2': {
        tool: 'propose_day_plan',
        input: {
          proposal: {
            version: 1, day: 2, reason: '重复尝试', focus: { kind: 'new', id: 'dup' },
            entries: [{ id: 'dup', fromPhase: 6, throughPhase: 7, basisIds: ['opening:return'], source: { kind: 'fixed', definitionId: 'ripple.elora.old-medicine-case' } }],
          },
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
  const day2Out = await exec('planDay', {});
  assert.equal(day2Out.receipt.result.day, 2);
  assert.equal(day2Out.receipt.result.entryCount, 0);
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

  // 7. Close SQLite, reopen, verify both Accept (slot 1) and Decline (slot 2) branches restore cleanly!
  db.close();
  db = database(file);
  ledger = new Ledger(db, app, info.release, sampleModels(samples));
  current = ledger.mount('daily-2c', 'reopened');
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
