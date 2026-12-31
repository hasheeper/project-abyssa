import assert from 'node:assert/strict';
import { waitIdle } from './check-koma-scene.mjs';

export async function checkSofa({initial, db, extension, info, samples, sampleModels, Ledger, load}) {
  const {unpack} = await load('koma-app/checkpoint');
  const {storyHorizon} = await load('koma-app/story-horizon');
  const {projectAbyssaVfs} = await load('koma-app/vfs');
  const ledger = new Ledger(db, extension, info.release, sampleModels(samples));
  let current = ledger.mount('chapter-sofa', crypto.randomUUID(), initial);
  const state = () => ledger.readCheckpoint(current.checkpointId);
  const record = () => unpack(state().game);
  const reload = () => { current = ledger.mount(current.sessionId, crypto.randomUUID()); };
  const mansion = () => current.view.mansion;
  const phrase = '吵一点才知道大家都在家。';
  async function send(action, payload, repeat = false) {
    const {mountId, mountEpoch, branchId, checkpointId, sessionId} = current;
    const request = {mountId, mountEpoch, branchId, sessionId, action, payload,
      expectedCheckpointId: checkpointId, clientRequestId: crypto.randomUUID()};
    const {snapshot, receipt} = await ledger.execute(request);
    assert.ok(receipt.result.ok, JSON.stringify([action, receipt.result.error]));
    if (repeat) assert.ok((await ledger.execute(request)).receipt.replayed);
    current = snapshot;
    return receipt;
  }
  async function readAll() {
    while (!current.view.scene.currentTurn.readComplete) {
      const {eventId, currentTurn:{turn, cursor}} = current.view.scene;
      await send('readScene', {type:'advance', eventId, turn, cursor});
    }
  }
  async function answer(id, useModel) {
    const {eventId, locationId} = mansion().sofa.find(s => s.eventId.endsWith(id));
    await send('enterScene', {eventId, locationId});
    const opened = await send('openScene', {eventId});
    if (id !== 'noise') {
      const messages = ledger.journal.events(opened.executionId).find(e => e.kind === 'writer_request').data.messages;
      assert.ok(JSON.stringify(messages).includes(phrase));
    }
    assert.deepEqual(current.view.scene.actorIds, ['abyssa']);
    await readAll();
    assert.equal(current.view.scene.canFinish, false);
    const option = current.view.scene.currentTurn.choices[0];
    const input = useModel ? {kind:'free_text', text:phrase} : {kind:'option', index:0};
    await send('respondScene', {eventId, turn:1, ...input});
    reload();
    await readAll();
    const left = await send('leaveScene', {eventId, decision:'finish', authorizeSettlement:useModel});
    const proof = {decisionId:left.result.decisionId};
    if (useModel) {
      await waitIdle(ledger);
      reload();
      assert.ok(current.view.pendingSettlement.gmSubmitted, JSON.stringify(ledger.pendingFailure(current)));
    }
    await send(useModel ? 'confirmSceneSettlement' : 'localSceneSettlement', proof, true);
    reload();
    const imprint = mansion().imprints.at(-1);
    assert.equal(imprint.answer, useModel ? phrase : option);
    assert.equal(imprint.decisionId, proof.decisionId);
    assert.equal(imprint.origin, input.kind);
    assert.ok(!mansion().sofa.some(s => s.eventId === eventId));
  }
  const sealed = !!record().snapshot.campaign.chapterClaim;
  await answer('noise', true);
  assert.equal(mansion().tier, 0);
  const day = mansion().day;
  while (mansion().day === day) await send('play', {type:'advance-phase'});
  const scope = actorIds => projectAbyssaVfs(record(), {actorIds}).find(n => n.path === '/relations/abyssa').read[2]();
  assert.equal(scope(['abyssa']).imprints[0].answer, phrase);
  for (const actors of [[], ['norma'], ['abyssa', 'norma']]) {
    assert.ok(!storyHorizon(record(), actors).includes(phrase));
    assert.ok(!JSON.stringify(scope(actors)).includes(phrase));
  }
  assert.ok(!storyHorizon(unpack(initial.game), ['abyssa']).includes(phrase));
  if (sealed) {
    await answer('rules', false);
    assert.equal(mansion().tier, 1);
    assert.equal(current.view.chapter.beat, 'epilogue');
    while (current.view.chapter) {
      const {beat, cursor, terminalId} = current.view.chapter;
      await send('readChapter', {beat, cursor, terminalId});
    }
    assert.equal(current.view.queries.progression.chapter.stage, 'patrol');
    await answer('repair', false);
    assert.equal(mansion().imprints.length, 3);
    await send('play', {type: 'purchase-product', shopId:'shop.mansion', productId:'product.item.ward',
      quantity:1, day:mansion().day, quoteVersion:1, scheduleVersion:1}, true);
    assert.equal(mansion().sofa.length, 1);
    await answer('shell', false);
    assert.equal(mansion().imprints.length, 4);
    assert.equal(mansion().sofa.length, 0);
  }
  console.log('Sofa private answer, next-day recall, fork and group isolation passed', {sealed});
}
