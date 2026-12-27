import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function checkLore(directory, extension, sceneLore) {
  const root = resolve(directory, 'lorebooks/abyssa');
  const extra = resolve(root, 'extra');
  await mkdir(extra, {recursive: true});
  await writeFile(resolve(extra, 'book.json'), JSON.stringify({bookId:'extra', name:'外挂', scope:'auxiliary'}));
  const header = {id:'dice', title:'同名词条', activation:'gm', when:'牌局', slot:'world_lore_after', match:{locationId:'plaza'}};
  await writeFile(resolve(extra, 'dice.md'), '---\n' + JSON.stringify(header) + '\n---\n外挂牌局标记');
  const catalog = extension.readLoreCatalog();
  assert.deepEqual(catalog.map(b => b.bookId), ['abyssa-core','extra']);
  const audit = JSON.parse(await readFile('dist-koma/assembly.json', 'utf8'));
  const ids = catalog[0].entries.map(e => e.id);
  assert.equal(ids.length, 38);
  assert.equal(audit.sources.length, 20);
  assert.deepEqual(ids, audit.sources.flatMap(s => s.entries.map(e => e.id)));
  assert.equal(audit.r8.modules.length, 59);
  assert.equal(audit.r8.enabled.length, 34);
  assert.equal(audit.r8.sequence.length, 14);

  const scope = {task:'offer', actorIds:['elora'], locationId:'plaza', playerName:'旅人', context:'明暗骰'};
  const active = (changes, books = catalog) => sceneLore(books, {...scope,...changes})
    .flatMap(b => b.entries.filter(e => e.active).map(e => b.bookId + '/' + e.id));
  const lights = [{bookId:'extra',entryId:'dice',turn:1}, {bookId:'abyssa-core',entryId:'R01',turn:1}];
  const initial = sceneLore(catalog, scope)[0].entries;
  assert.match(initial.find(e => e.id === 'player').content, /旅人/);
  assert.equal(initial.filter(e => e.active && /^F\d\d$/.test(e.id)).length, 6);
  assert.equal(initial.filter(e => e.active && /^R\d\d$/.test(e.id)).length, 0);
  assert.ok(active({}).includes('abyssa-core/dice'));
  assert.ok(!active({}).includes('extra/dice'));
  assert.ok(active({lights}).includes('abyssa-core/R01'));
  assert.ok(active({lights}).includes('extra/dice'));
  assert.ok(!active({lights, locationId:'shop'}).includes('extra/dice'));
  assert.deepEqual(active({task:'expedition', actorIds:[], context:''}), ['abyssa-core/world','abyssa-core/current','abyssa-core/player']);
  assert.ok(active({task:'daily'}).includes('abyssa-core/household-guidance'));
  assert.ok(active({task:'appraisal', actorIds:[]}).includes('abyssa-core/tibby'));
  assert.ok(active({actorIds:['tibby']}).includes('abyssa-core/tibby'));
  assert.throws(() => active({}, catalog.slice(1)), /主世界书/);
  await writeFile(resolve(root, 'mounts.json'), JSON.stringify({extra:false}));
  assert.ok(!active({lights}, extension.readLoreCatalog()).includes('extra/dice'));
  console.log('20 sources, 38 lore entries, name, cast, household, scene lights and auxiliary mounts passed');
}

// Inspect the host's resolved bindings without sending any provider request.
export function checkBindings(directory, ModelSettings) {
  const settings = new ModelSettings(directory, {gm:{},writer:{}});
  const provider = {id:'offline', name:'Offline', protocol:'openai-compatible',
    baseUrl:'http://127.0.0.1:1/v1', models:['director','author','fast']};
  const binding = modelId => ({providerId:provider.id, modelId});
  for (const fast of [null, binding('fast')]) {
    settings.save({expectedRevision:settings.read().revision, mode:'live', providers:[provider],
      slots:{gm:binding('director'),writer:binding('author'),fast}});
    const {models} = settings.capture();
    const model = role => models(role, 'abyssa-r8', new AbortController().signal, () => {}, {left:1}).model.modelId;
    assert.equal(model('gm'), 'director');
    assert.equal(model('writer'), 'author');
    assert.equal(model('repair'), fast ? 'fast' : 'author');
  }
  console.log('Host binding lookup passed for optional Fast and fallback to Writer');
}

export function checkDelivery(events, snapshot, raw) {
  const data = kind => events.filter(e => e.kind === kind).map(e => e.data);
  const [request] = data('writer_request');
  const [result] = data('writer_result');
  const {value} = snapshot.view.offer;
  assert.deepEqual(data('model_start').map(e => e.role), ['gm','writer']);
  assert.deepEqual(data('tool_call').map(e => e.name), ['run_writer']);
  assert.deepEqual(data('tool_result').map(e => e.value), [value]);
  assert.equal(request.presetId, 'abyssa-r8');
  assert.deepEqual(request.entries.flatMap(e => e.marker ?? []),
    ['world_lore_before','character_and_scene','world_lore_after','gm_notes','chat_history','output_protocol']);
  assert.deepEqual(request.messages.map(m => m.role), ['user','system','user','system','user']);
  assert.equal(request.prefill, '');
  const prompt = request.messages.map(m => m.content).join('\n');
  for (const fact of ['黄昏','小广场','黄铜搭扣','艾洛拉','请求温柔','不设固定字数','从眼前的物件','<choice/>']) {
    assert.ok(prompt.includes(fact), fact);
  }
  assert.ok(!/外挂牌局标记|slot:3:0:cleared|registeredPatrol|\{\{getvar/.test(prompt));
  assert.deepEqual(request.loreBooks[0].entries.filter(e => e.active).map(e => e.id),
    ['world','current','economy','elora','player','F01','F02','F03','F04','F05','F06']);
  assert.equal(data('writer_response')[0].fullRaw, raw);
  assert.equal(result.page.rawText, raw);
  assert.deepEqual(result.value, value);
  assert.deepEqual(result.page.blocks.map(b => b.text), value.lines.map(line => line.text));
  assert.deepEqual(result.page.blocks.map(b => b.cues.emotion), ['neutral','smile','serious','neutral']);
  assert.equal(result.page.blocks[1].speaker, '艾洛拉');
  assert.equal(result.page.blocks[1].text, '「下次巡守时，能帮我找找那只空药箱吗？」');
  assert.equal(value.choices.length, 3);
  assert.ok(!/今度の|apiKey|lowMaterial|writer_request|providerId|<cue /.test(JSON.stringify(snapshot.view)));
}
