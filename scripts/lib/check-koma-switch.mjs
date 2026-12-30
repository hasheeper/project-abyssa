import assert from 'node:assert/strict';
import { down, identity, init } from '@koma/protocol';

// Use the real Surface decoder and both application dispatchers. Only replace
// the host transport so that we can deliver frames after a mount was cancelled.
export async function checkSwitch(runtime, snapshot, release) {
  const origin = 'http://127.0.0.1:45771';
  const sent = [];
  const port = {postMessage: frame => sent.push(frame), close() {}};
  const host = {
    postMessage({mountId}) {
      const data = init.parse({...snapshot, mountId, type:'init', version:1, appId:'abyssa', release,
        resourceRoot:origin, capabilities:{inspector:true, manualSaves:true, aiSettings:true, activity:true}});
      window.dispatchEvent(Object.assign(new Event('message'), {source:host, origin, data, ports:[port]}));
    },
  };
  Object.assign(globalThis, {window:new EventTarget(), parent:host, document:{referrer:origin}, location:{search:'?hostOrigin=' + origin}});
  const push = data => port.onmessage({data:down.parse(data)});
  const surface = await runtime.connect();
  try {
    let revision = snapshot.revision;
    for (const action of ['play', 'planDay']) {
      const game = runtime.createBrowserGameRuntime();
      const old = action === 'play'
        ? game.application.dispatch({expectedHead:surface.view.record.head, command:{type:'advance-phase'}})
        : runtime.sendHostedCommand(action, {});
      const previous = sent.at(-1);
      assert.equal(previous.action, action);
      const scope = identity.parse(previous);
      push({...snapshot, ...scope, type:'replace', branchId:crypto.randomUUID(),
        mountEpoch:scope.mountEpoch + 1, revision:++revision});
      const next = runtime.sendHostedCommand('planDay', {});
      assert.equal((await old).ok, false);
      const live = sent.at(-1);
      assert.notEqual(live.mountEpoch, previous.mountEpoch);
      const activity = {type:'ui.surface.activity', executionId:'check', key:'writing', seq:1, stepId:1, phase:'start'};
      const failure = {type:'error', error:{code:'UNAVAILABLE', kind:'network', retryable:true}};
      // Reuse even the live request ID to catch missing mount checks.
      for (const clientRequestId of [previous.clientRequestId, live.clientRequestId]) {
        push({...scope, ...activity, clientRequestId});
        push({...scope, ...failure, clientRequestId});
      }
      push({...scope, ...failure, clientRequestId:'background/late'});
      assert.deepEqual(runtime.getHostedActivity(), {busy:true, action:'planDay', label:'', error:'', backgroundError:''});
      push({...identity.parse(live), ...activity, clientRequestId:live.clientRequestId});
      assert.match(runtime.getHostedActivity().label, /演出对白/);
      push({...identity.parse(live), type:'receipt', receipt:{executionId:'check', clientRequestId:live.clientRequestId,
        floorId:null, checkpointId:snapshot.checkpointId, replayed:false, result:{ok:true}}});
      assert.ok((await next).ok);
      game.close();
    }
    console.log('Surface play and hosted commands ignored stale progress, failure and background messages');
  } finally {
    surface.dispose();
    for (const key of ['window', 'parent', 'document', 'location']) delete globalThis[key];
  }
}
