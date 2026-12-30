import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { nativePreset } from '@koma/protocol';
import { readLoreBooks } from '@koma/protocol/lore-files';

const hash = text => createHash('sha256').update(text).digest('hex');
const book = {bookId: 'abyssa-core', name: '守望者之崖', scope: 'primary'};
const appendix = {bookId: 'abyssa-reference', name: '守望者之崖 · 典籍', scope: 'auxiliary', order: 1};
const before = 'world_lore_before';
const after = 'world_lore_after';

function householdNotes(source) {
  const text = source.text.replaceAll('\r\n', '\n');
  const anchors = [...text.matchAll(/^### (F\d\d) ([^\n]+)\n([\s\S]*?)(?=^##)/gm)];
  const seeds = [...text.matchAll(/^\| (R\d\d) \| (.+?) \| (.+?) \| (.+?) \|$/gm)];
  assert.equal(anchors.length, 6);
  assert.equal(seeds.length, 14);
  const conditions = {
    F01: {actors: 'marietta'}, F02: {actors: 'abyssa'}, F03: {returnThread: true},
    F04: {protoplasm: true}, F05: {actors: ['marietta', 'abyssa']}, F06: {housekeeping: true},
  };
  return [
    // Only the daily planner needs the complete author instructions.
    {id: source.id, title: '洋馆生活双库 · 日度规划', body: text, activation: 'conditional', match: {task: 'daily'}},
    ...anchors.map(([,id,title,body]) => ({
      id, title, body, activation: 'conditional', match: {household: true, ...conditions[id]},
    })),
    ...seeds.map(([,id,situation,variation,basis]) => ({
      id, title: situation, body: [situation,variation,basis].join('\n'), activation: 'gm',
      when: situation + '。' + basis, match: {household: true},
    })),
  ];
}

// Slice at checked author headings. Never approximate section ends by character count.
function sections(text, ...headers) {
  const cuts = [0];
  for (const header of headers) {
    const index = text.indexOf('\n' + header, cuts.at(-1));
    assert.ok(index >= 0, 'Missing or out-of-order source heading: ' + header);
    cuts.push(index + 1);
  }
  return cuts.map((start, i) => text.slice(start, cuts[i + 1]));
}

const reference = (id, title, body) => ({
  id, title, body, knownBy: [], activation: 'conditional', match: {task: 'reference'},
});
const optional = (id, title, body) => ({id, title, body, activation: 'gm', when: '涉及' + title});
const supplement = (id, title, body) => ({...optional(id, title, body), bookId: appendix.bookId});
const archive = (id, title, body) => ({...reference(id, title, body), bookId: appendix.bookId});

function characterNotes({id, path, text}, voice) {
  const [profile, relations, past, skills, speech, examples, end] = sections(text,
    '  relationships:', '  background:', id === 'tibby' ? '  ancient_contract_goods:' : '  abilities:',
    '  speaking_style:', '  dialogue_examples:', '</');
  const title = path.split('/').at(-1).replace(/\.txt$/, '');
  let publicProfile = profile;
  let history = past;
  if (id === 'marietta') {
    const [visible, motive] = sections(profile, '      - trait: "守护宅邸的执念"');
    publicProfile = visible;
    history = motive + past;
  }
  if (id === 'abyssa') {
    const [identity, origin, appearance] = sections(profile, '    aliases_and_perception:', '  appearance:');
    publicProfile = identity + appearance;
    history = origin + past;
  }
  const personal = (part, label, body, match = {}) => ({
    ...optional(id + '-' + part, title + ' · ' + label, body),
    knownBy: [id], match: {actors: id, household: true, ...match},
  });
  return [
    {id, title, body: publicProfile + speech + end + (voice ? '\n\n【对白口径】' + voice : ''),
      activation: 'conditional', match: id === 'tibby' ? {tibby: true} : {actors: id}},
    personal('relations', '个人关系', relations),
    id === 'abyssa' ? reference(id + '-past', title + ' · 来历', history)
      : personal('past', '个人往事', history, id === 'marietta' ? {manorMemory: true} : {}),
    {id: id + '-abilities', title: title + ' · 能力', body: skills, activation: 'conditional',
      match: id === 'tibby' ? {tibby: true} : {actors: id, task: 'expedition'}, knownBy: [id]},
    reference(id + '-examples', title + ' · 对白示例', examples),
  ];
}

function notes(source, voices) {
  const {id, kind, text} = source;
  if (id === 'household-guidance') return householdNotes(source);
  if (kind === 'character') return characterNotes(source, voices.get(source.path));
  const title = source.path.split('/').at(-1).replace(/\.txt$/, '');
  const base = body => ({id, title, body, activation: 'constant'});
  if (kind === 'player') {
    const [profile, past] = sections(text, '  background_summary:');
    return [base('本档玩家姓名为 {{user}}。设定中的凯尔指本档玩家，演出时使用本档姓名。\n' + profile),
      archive('player-past', '凯尔 · 过去与能力', past)];
  }
  if (id === 'world') {
    const [grounding, layers, access, law, cosmos, life, crisis] = sections(text,
      '    layers_of_knowledge:', '    witnesses_and_access:', '  supreme_law:', '  cosmology:',
      '  mortal_life_ontology:', '  current_crisis:');
    return [base(grounding + access), archive('world-knowledge', '知情层级', layers),
      archive('world-law', '天平与源力', law), archive('world-cosmos', '宇宙与神阶', cosmos),
      archive('world-life', '凡界与文明', life), archive('world-crisis', '危机与解法', crisis)];
  }
  if (id === 'current') {
    const [home, safeguards, patrols, personal, party, ecology] = sections(text, '  household_safeguards:',
      '  party_mandate:', '  the_hero_perspective:', '  the_party_dynamic:', '  overall_ecology:');
    return [base(home + ecology), supplement('safeguards', '归还线、口袋原生质与契约符', safeguards),
      supplement('patrols', '近域巡查与深远征伐', patrols), archive('perspectives', '凯尔与艾比希斯的视界', personal),
      archive('party', '小队归属', party)];
  }
  if (id === 'economy') {
    const [metals, coins, exchange, accounts, trade, gear, crystals] = sections(text,
      '  monetary_history:', '  reminting_and_exchange:', '  dual_account_system:',
      '  trade_under_cold_peace:', '  ordinary_equipment_economy:', '  the_crystal_economy:');
    return [optional(id, '维稳公款与小队资金', accounts), supplement('metals', '贵金属本位', metals),
      supplement('coins', '旧币与里拉标准', coins), supplement('exchange', '重熔与汇兑', exchange),
      supplement('trade', '跨境商路', trade), supplement('gear', '装备维护', gear),
      archive('crystals', '远古晶石与成长', crystals)];
  }
  if (id === 'abyssal-court') {
    const [court, rules, seats, factions, war, codex, strategy] = sections(text, '  covenant_of_rule:',
      '  the_current_regents:', '  internal_political_ecology:', '  involvement_in_apocryphal_crusade:',
      '  secret_archive_and_public_rule:', '  current_strategy_and_bluff:');
    return [optional(id, '深渊王庭与领主', court), supplement('covenant', '贡赋与禁约', rules),
      supplement('seats', '四席职掌', seats), archive('factions', '王庭派系', factions),
      archive('court-war', '王庭与圣战', war), archive('court-archive', '王庭密档', codex),
      archive('court-strategy', '王庭与驻地', strategy)];
  }
  if (id === 'human-realms') {
    const [realms, regency, war] = sections(text, '  the_regency_government:', '  involvement_in_apocryphal_crusade:');
    return [optional(id, '人类诸国与权力构成', realms), archive('regency', '摄政府', regency),
      archive('realms-war', '诸国与圣战', war)];
  }
  if (id === 'institutions') {
    const [law, publicFaith, other] = sections(text, '  public_orthodoxies:', '  knowledge_outside_the_pulpit:');
    return [optional(id, '公开教义', publicFaith), archive('proxies', '法位与代理人', law),
      archive('heresy', '教义之外', other)];
  }
  if (id === 'history') {
    const [history, modern] = sections(text, '  the_fourth_era:');
    return [reference(id, '往世纪元', history), archive('fourth-era', '第四纪元', modern)];
  }
  if (id === 'prequel') {
    const [setup, phases] = sections(text, '  chronicle_phases:');
    return [reference(id, '伪典圣战缘起', setup), archive('crusade', '伪典圣战经过', phases)];
  }
  assert.equal(id, 'dice');
  return [optional(id, '明暗骰', text)];
}

async function buildBook(root, documents) {
  for (const manifest of [book, appendix]) {
    const directory = resolve(root, manifest.bookId);
    await rm(directory, {recursive: true, force: true});
    await mkdir(directory, {recursive: true});
    await writeFile(resolve(directory, 'book.json'), JSON.stringify(manifest, null, 2));
  }
  const entries = [];
  const sources = [];
  const guide = documents.find(d => d.id === 'voice-guide').text;
  const voices = new Map([...guide.matchAll(/\]\(\.\.\/\.\.\/(st\/setting\/char\/[^)]+)\) \| (.+?) \|$/gm)]
    .map(([,path,voice]) => [path,voice]));
  assert.equal(voices.size, 5);
  for (const source of documents) {
    const original = await readFile(source.path, 'utf8');
    assert.equal(hash(original), source.sha256, source.path);
    assert.equal(hash(source.text), source.sha256, source.id);
    const mapped = {path: source.path, id: source.id, sha256: source.sha256, entries: []};
    sources.push(mapped);
    if (source.kind === 'guideline') {
      mapped.target = source.id === 'voice-guide' ? [...voices.keys()] : 'output_protocol · 玩家选择与姓名';
      continue;
    }
    const folder = source.id === 'household-guidance' ? 'household' : source.kind;
    for (const {body, bookId = book.bookId, knownBy = '*', ...meta} of notes(source, voices)) {
      const directory = resolve(root, bookId, folder);
      await mkdir(directory, {recursive: true});
      const slot = folder === 'world' ? before : after;
      const header = {...meta, order: entries.length, slot, knownBy};
      await writeFile(resolve(directory, meta.id + '.md'), '---\n' + JSON.stringify(header) + '\n---\n' + body);
      mapped.entries.push({bookId, ...header});
      entries.push([bookId, meta.id, hash(body.replaceAll('\r\n','\n').trim())]);
    }
  }
  const books = readLoreBooks(root);
  assert.deepEqual(books.map(b => b.bookId), [book.bookId, appendix.bookId]);
  for (const {bookId, entries: actual} of books) {
    assert.deepEqual(actual.map(e => [bookId, e.id, hash(e.body)]), entries.filter(([id]) => id === bookId));
  }
  return sources;
}

// Trace every frozen source to its current use without compiling the old prose into live requests.
async function auditPreset(load) {
  const {parsePreset} = await load('game-application/airp-generation/preset');
  const {mansionPreset} = await load('koma-app/writer-preset');
  const {R8_PRESET_HASH} = await load('game-application/airp-low/native');
  const raw = await readFile('docs/baselines/airp-style-r8/preset.json', 'utf8');
  const data = JSON.parse(raw);
  assert.equal(hash(JSON.stringify(data, null, 2)), R8_PRESET_HASH);
  const parsed = parsePreset(raw);
  const order = parsed.orders.find(o => o.id === '100001').entries;
  const enabled = order.filter(e => e.enabled);
  assert.equal(parsed.modules.length, 59);
  assert.equal(enabled.length, 34);
  const mapping = new Map(parsed.modules.map(m => [m.identifier, {
    id: m.identifier, title: m.name, role: m.role,
    target: order.some(e => e.identifier === m.identifier) ? 'disabled' : 'outside-order',
  }]));
  const targets = {
    worldInfoBefore: before, worldInfoAfter: after, scenario: 'character_and_scene',
    agentTask: 'gm_notes', chatHistory: 'chat_history', 'airp-native-choice-output': 'output_protocol',
    agentSystemPrompt: 'agent.skill', agentResults: 'run_writer',
    personaDescription: 'player lore', charDescription: 'character lore', charPersonality: 'character lore',
    dialogueExamples: '原槽为空，角色示例随人物卡',
    'a443f257-0f5d-4286-a1ff-f60653ed6400': '外部示例仅存原件',
    '0322500e-ee0e-4afb-ba06-2228307b74c5': '原宏仅存档',
    'a411becb-0397-4779-b38a-ec6d222d1f87': 'fictionStyle · 第三人称',
    '98a649d4-dc29-4cca-a174-152ff190c9f9': 'antiCliche',
    'c5ee4b21-9512-4c6c-8168-57855323f7ac': 'coreFeatures',
    '7855d8d5-4c7a-4157-9284-d9b30c13ccfa': 'fictionStyle',
    'f67b3638-2808-4cc0-a167-4f8ecc464e30': 'visualNovelStyle',
    'd07b0943-0502-41b7-b126-a15998d4eca0': 'identity · coreFeatures',
    '6f5da9db-ad9b-4fc3-a290-13118474064f': '世界书原包装仅存档',
    '10ee0833-1b61-47e0-b05a-7418b0704972': '世界书原包装仅存档',
    '72f85eed-2728-4ffc-a34f-bc04bced2cf2': '旧禁词表存档，现用 antiCliche',
    '864e1016-b9d5-4f0a-8a74-9258330c8d75': '历史原包装仅存档',
    '93d5e5ab-c598-4780-b21b-fcc5cb071f94': '历史原包装仅存档',
    'fd9adcfd-bbbe-447e-8be6-4f1d87e50da7': 'twoStepCot',
    '451043ae-17bf-4162-a45f-2f80eb42ba67': 'visualNovelStyle · direction',
    '7e39767c-e29b-4543-8f38-1f96d340ca39': 'coreFeatures · antiCliche',
    main: '宿主指令边界', jailbreak: '宿主交付格式', enhanceDefinitions: '移除虚构助手答复',
    'airp-native-performance-plan': 'output_protocol · 纯中文演出',
    'airp-native-expression-output': 'expRule · character_and_scene',
    'airp-native-player-boundary': 'voice · output_protocol',
  };
  for (const {identifier: id} of enabled) {
    const m = parsed.modules.find(item => item.identifier === id);
    assert.equal(m.unsupported.length, 0);
    assert.ok(Object.hasOwn(targets, id), 'Unknown r8 module ' + id);
    mapping.get(id).target = targets[id];
  }
  const preset = nativePreset.parse(mansionPreset('offer', 1));
  return {
    source: R8_PRESET_HASH, order: '100001', modules: [...mapping.values()], enabled: enabled.map(e => e.identifier),
    sequence: preset.sequence.map(({text, ...node}) => node), assistantPrefill: preset.assistantPrefill ?? '',
    sampling: {...parsed.sampling, stream: data.stream_openai, reasoning: data.reasoning_effort, n: data.n,
      frequencyPenalty: data.frequency_penalty, presencePenalty: data.presence_penalty},
  };
}

export async function buildKomaAssets(root) {
  const vite = await createServer({configFile: false, logLevel: 'error', optimizeDeps: {noDiscovery: true},
    server: {middlewareMode: true, hmr: false, watch: null, ws: false}});
  const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
  try {
    const {householdDirectorDocuments} = await load('content/presentation/airp/household-documents');
    const {tibbyAppraisalReference: tibby} = await load('content/presentation/airp/appraisal-reference');
    assert.equal(householdDirectorDocuments.length, 19);
    const sources = await buildBook(resolve(root, 'lorebooks'), [...householdDirectorDocuments,
      {...tibby, path: 'st/setting/char/3-tibby.txt', sha256: tibby.digest}]);
    const audit = await auditPreset(load);
    await writeFile(resolve(root, '../assembly.json'), JSON.stringify({sources, r8: audit}, null, 2) + '\n');
  } finally {
    await vite.close();
  }
}
