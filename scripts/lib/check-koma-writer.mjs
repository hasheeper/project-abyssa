import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function checkLore(directory, extension, sceneLore) {
  const root = resolve(directory, 'lorebooks/abyssa');
  const extra = resolve(root, 'extra');
  await mkdir(extra, {recursive: true});
  await writeFile(resolve(extra, 'book.json'), JSON.stringify({bookId:'extra', name:'外挂', scope:'auxiliary'}));
  const header = {id:'dice', knownBy:'*', title:'同名词条', activation:'gm', when:'牌局', slot:'world_lore_after', match:{locationId:'plaza'}};
  await writeFile(resolve(extra, 'dice.md'), '---\n' + JSON.stringify(header) + '\n---\n外挂牌局标记');
  const catalog = extension.readLoreCatalog();
  assert.deepEqual(catalog.map(b => b.bookId), ['abyssa-core','abyssa-reference','extra']);
  const audit = JSON.parse(await readFile('dist-koma/assembly.json', 'utf8'));
  const bundled = catalog.slice(0, 2);
  for (const {bookId, entries} of bundled) {
    const mapped = audit.sources.flatMap(s => s.entries.filter(e => e.bookId === bookId));
    assert.deepEqual(entries.map(e => e.id), mapped.map(e => e.id));
  }
  assert.equal(audit.sources.length, 20);
  // The loader trims fragment edges. Count repeated lines independently across the split.
  const lines = text => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const source of audit.sources.filter(s => s.entries.length)) {
    const actual = source.entries.flatMap(({bookId, id}) => {
      const book = bundled.find(b => b.bookId === bookId);
      return lines(book.entries.find(e => e.id === id).body);
    });
    for (const line of lines(await readFile(source.path, 'utf8'))) {
      const index = actual.indexOf(line);
      assert.ok(index >= 0, source.path + ' missing original line: ' + line);
      actual.splice(index, 1);
    }
  }
  assert.equal(audit.r8.modules.length, 59);
  assert.equal(audit.r8.enabled.length, 34);
  assert.deepEqual(audit.r8.sequence.map(n => n.id), [
    'identity', 'coreFeatures', 'fictionStyle', 'visualNovelStyle', 'antiCliche', 'voice', 'expRule',
    'output_protocol', 'world_lore_before', 'character_and_scene', 'world_lore_after',
    'gm_notes', 'chat_history', 'direction', 'twoStepCot',
  ]);

  const scope = {task:'offer', actorIds:['elora'], locationId:'plaza', playerName:'旅人', context:'明暗骰'};
  const active = (changes, books = catalog) => sceneLore(books, {...scope,...changes})
    .flatMap(b => b.entries.filter(e => e.active).map(e => b.bookId + '/' + e.id));
  const lights = [{bookId:'extra',entryId:'dice',turn:1}, {bookId:'abyssa-core',entryId:'R01',turn:1}];
  const initial = sceneLore(catalog, scope)[0].entries;
  assert.match(initial.find(e => e.id === 'player').content, /旅人/);
  const household = audit.sources.find(source => source.id === 'household-guidance');
  const anchors = [
    [{}, []],
    [{actorIds:['marietta']}, ['F01','F05']],
    [{actorIds:['abyssa']}, ['F02','F05']],
    [{context:'归还线'}, ['F03']],
    [{context:'口袋原生质'}, ['F04']],
    [{context:'厨房补给'}, ['F06']],
    [{task:'expedition', actorIds:['marietta','abyssa'], context:'归还线、原生质、厨房'}, []],
  ];
  for (const [changes, expected] of anchors) {
    const actual = active(changes).filter(id => /^abyssa-core\/F\d\d$/.test(id));
    assert.deepEqual(actual, expected.map(id => 'abyssa-core/' + id));
  }
  assert.ok(active({context:'归还线'}).includes('abyssa-reference/safeguards'));
  const seeds = Array.from({length:14}, (_, i) => 'R' + String(i + 1).padStart(2, '0'));
  assert.deepEqual(household.entries.map(e => e.id),
    ['household-guidance','F01','F02','F03','F04','F05','F06', ...seeds]);
  for (const entryId of seeds) {
    const entry = bundled[0].entries.find(e => e.id === entryId);
    assert.equal(entry.activation, 'gm');
    assert.ok(entry.when);
    const seedLight = [{bookId:'abyssa-core', entryId, turn:1}];
    const litSeeds = active({lights:seedLight}).filter(id => /^abyssa-core\/R\d\d$/.test(id));
    assert.deepEqual(litSeeds, ['abyssa-core/' + entryId]);
    assert.ok(!active({task:'expedition', lights:seedLight}).includes('abyssa-core/' + entryId));
  }
  assert.ok(active({}).includes('abyssa-core/dice'));
  assert.ok(!active({}).includes('extra/dice'));
  assert.ok(!active({context: '带黄铜搭扣的空药箱'}).includes('abyssa-core/economy'));
  assert.ok(active({context: '算一下今天花了多少铜里拉'}).includes('abyssa-reference/coins'));
  assert.ok(active({context: '小队资金和公款'}).includes('abyssa-core/economy'));
  assert.ok(!active({context: '玛丽埃塔递来一本账本'}).includes('abyssa-core/abyssal-court'));
  assert.ok(active({context: '王庭四席'}).includes('abyssa-reference/seats'));
  const privateLights = ['elora-past','marietta-past','abyssa-past'].map(entryId => ({bookId:'abyssa-core',entryId,turn:1}));
  const secrets = actorIds => active({actorIds, lights:privateLights}).filter(id => id.endsWith('-past'));
  assert.deepEqual(secrets(['elora']), ['abyssa-core/elora-past']);
  assert.deepEqual(secrets(['elora','norma']), []);
  assert.deepEqual(secrets(['abyssa']), []);
  assert.deepEqual(secrets(['marietta']), []);
  const revealed = {actorIds:['marietta'], manorMemory:true, lights:privateLights};
  assert.ok(active(revealed).includes('abyssa-core/marietta-past'));
  assert.ok(!active({...revealed, actorIds:['marietta','elora']}).includes('abyssa-core/marietta-past'));
  const publicLore = sceneLore(catalog, {...scope, actorIds:['marietta','abyssa','elora'],
    context:'伪典圣战、王庭四席、教廷、人类诸国与机密档案', inherited:privateLights});
  assert.doesNotMatch(JSON.stringify(publicLore), /流民聚落|守护空宅|渊潮考|西岸事务|深淵のイド/);
  assert.match(initial.find(e => e.id === 'elora').content, /speaking_style:[\s\S]*【对白口径】/);
  assert.ok(active({lights}).includes('abyssa-core/R01'));
  assert.ok(active({lights}).includes('extra/dice'));
  assert.ok(!active({lights, locationId:'shop'}).includes('extra/dice'));
  assert.deepEqual(active({task:'expedition', actorIds:[], context:''}), ['abyssa-core/world','abyssa-core/current','abyssa-core/player']);
  assert.ok(active({task:'daily'}).includes('abyssa-core/household-guidance'));
  assert.ok(active({task:'appraisal', actorIds:[]}).includes('abyssa-core/tibby'));
  assert.ok(active({actorIds:['tibby']}).includes('abyssa-core/tibby'));
  assert.throws(() => active({}, catalog.slice(1)), /主世界书/);
  await writeFile(resolve(root, 'mounts.json'), JSON.stringify({extra:false,'abyssa-reference':false}));
  const inherited = [...lights, {bookId:'abyssa-reference', entryId:'coins'}];
  assert.ok(!active({inherited, context:'里拉'}, extension.readLoreCatalog()).some(id => id.startsWith('abyssa-reference/')));
  assert.ok(!active({lights}, extension.readLoreCatalog()).includes('extra/dice'));
  console.log('20 sources, bundled lore entries', bundled.map(b => b.entries.length), 'cast, grants, scene lights and mounts passed');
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
  const capture = settings.capture().models;
  const save = modelId => settings.save({expectedRevision:settings.read().revision, mode:'live', providers:[provider],
    slots:{gm:binding('director'), writer:binding('author'), gm_lite:null, writer_lite:binding(modelId)}});
  save('director');
  const repair = models => models('repair', 'abyssa-r8', new AbortController().signal, () => {}, {left:1}).model.modelId;
  assert.equal(repair(capture), 'fast');
  assert.equal(repair(settings.capture().models), 'director');
  assert.throws(() => save('unavailable'));
  assert.equal(repair(settings.capture().models), 'director');
  console.log('Legacy Fast, Writer Lite, fallback and per-request binding capture passed');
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
    ['output_protocol','world_lore_before','character_and_scene','world_lore_after','chat_history','gm_notes']);
  assert.deepEqual(request.messages.map(m => m.role), ['system','user']);
  assert.deepEqual(request.entries.slice(-2).map(e => [e.id, e.effectiveDepth]), [['direction', 0], ['twoStepCot', 0]]);
  assert.equal(request.prefill, '');
  const prompt = request.messages.map(m => m.content).join('\n');
  for (const fact of ['黄昏','小广场','黄铜搭扣','艾洛拉','请求温柔','从眼前的物件','<choice/>']) {
    assert.ok(prompt.includes(fact), fact);
  }
  const [system, user] = request.messages;
  for (const phrase of ['Identity Confirmation:', '<core_features>', '<fiction_style>', '<Writing_style>',
    '每框 1～2 句短句', '幕数随戏伸缩', '<anti_cliche>', '禁止角色自报人设标签词', '严禁降智乱编与捧一踩一', '当前房间定镜演出', '跨地点转场选项', '禁止说明文与书面汇报腔', '拒绝刻度比较', '<exp_rule>', '旁白绝对没有差分', '<choice/>']) {
    assert.ok(system.content.includes(phrase), phrase);
  }
  assert.match(user.content, /本轮互动方向：.*黄昏[\s\S]*<depth_anchor>本轮指定 offer[\s\S]*<think_format>[\s\S]*<planning>[\s\S]*\[LOOP: 角色名\][\s\S]*\[拟态废案\][\s\S]*\[本音矫正\][\s\S]*\[定稿录入\][\s\S]*\[END LOOP\][\s\S]*<\/planning>$/);
  assert.doesNotMatch(prompt, /原三段结构|三段合计|沿用原预设|tell, don't show|ROLEPLAY INSTRUCTION|Yuma|露缇|<lutie_cue|日本語原文|双语台词/);
  assert.ok(!/外挂牌局标记|slot:3:0:cleared|registeredPatrol|\{\{getvar/.test(prompt));
  assert.deepEqual(request.loreBooks[0].entries.filter(e => e.active).map(e => e.id),
    ['world','current','elora','player']);
  assert.equal(data('writer_response')[0].fullRaw, raw);
  assert.equal(result.page.rawText, raw);
  assert.deepEqual(result.value, value);
  assert.deepEqual(result.page.blocks.map(b => b.text), value.lines.map(line => line.text));
  assert.deepEqual(result.page.blocks.map(b => b.cues.emotion), [undefined,'smile','serious',undefined]);
  assert.equal(result.page.blocks[1].speaker, '艾洛拉');
  assert.equal(result.page.blocks[1].text, '「下次巡守时，能帮我找找那只空药箱吗？」');
  assert.equal(value.choices.length, 3);
  assert.ok(!/今度の|apiKey|lowMaterial|writer_request|providerId|<cue /.test(JSON.stringify(snapshot.view)));
}
