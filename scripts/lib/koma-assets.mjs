import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { nativePreset } from '@koma/protocol';
import { readLoreBooks } from '@koma/protocol/lore-files';

const hash = text => createHash('sha256').update(text).digest('hex');
const book = {bookId: 'abyssa-core', name: '守望者之崖', scope: 'primary'};
const before = 'world_lore_before';
const after = 'world_lore_after';

function householdNotes(source) {
  const text = source.text.replaceAll('\r\n', '\n');
  const anchors = [...text.matchAll(/^### (F\d\d) ([^\n]+)\n([\s\S]*?)(?=^##)/gm)];
  const seeds = [...text.matchAll(/^\| (R\d\d) \| (.+?) \| (.+?) \| (.+?) \|$/gm)];
  assert.equal(anchors.length, 6);
  assert.equal(seeds.length, 14);
  return [
    // Only the daily planner needs the complete author instructions.
    {id: source.id, title: '洋馆生活双库 · 日度规划', body: text, activation: 'conditional', match: {task: 'daily'}},
    ...anchors.map(([,id,title,body]) => ({
      id, title, body, activation: 'conditional', match: {household: true},
    })),
    ...seeds.map(([,id,situation,variation,basis]) => ({
      id, title: situation, body: [situation,variation,basis].join('\n'), activation: 'gm',
      when: situation + '。' + basis, match: {household: true},
    })),
  ];
}

function notes(source, voices) {
  const {id, kind, text, activation} = source;
  const base = {id, title: source.path.split('/').at(-1).replace(/\.txt$/, ''), body: text};
  if (id === 'household-guidance') return householdNotes(source);
  if (kind === 'character') {
    const voice = voices.get(source.path);
    if (voice) base.body += '\n\n【对白口径】' + voice;
    return [{...base, activation: 'conditional', match: id === 'tibby' ? {tibby: true} : {actors: id}}];
  }
  if (kind === 'player') return [{...base, activation: 'constant',
    body: '本档玩家姓名为 {{user}}。设定中的凯尔指本档玩家，演出时使用本档姓名。\n' + text}];
  if (activation.always) return [{...base, activation: 'constant'}];
  return [{...base, activation: 'gm', when: '本场涉及' + activation.keywords.join('、') + '时查用'}];
}

async function buildBook(root, documents) {
  const directory = resolve(root, book.bookId);
  await rm(directory, {recursive: true, force: true});
  await mkdir(directory, {recursive: true});
  await writeFile(resolve(directory, 'book.json'), JSON.stringify(book, null, 2));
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
    await mkdir(resolve(directory, folder), {recursive: true});
    for (const {body, ...meta} of notes(source, voices)) {
      const slot = folder === 'world' ? before : after;
      const header = {...meta, order: entries.length, slot};
      await writeFile(resolve(directory, folder, meta.id + '.md'), '---\n' + JSON.stringify(header) + '\n---\n' + body);
      mapped.entries.push(header);
      entries.push([meta.id, hash(body.replaceAll('\r\n','\n').trim())]);
    }
  }
  const [primary] = readLoreBooks(root);
  assert.equal(primary?.bookId, book.bookId);
  assert.deepEqual(primary.entries.map(e => [e.id,hash(e.body)]), entries);
  return sources;
}

// Convert the frozen order once, keeping the source and obsolete prompt wrappers out of the server.
async function buildPreset(load) {
  const {parsePreset, createMacroCompiler} = await load('game-application/airp-generation/preset');
  const {contextualRoleplayGuide, elasticProseLength, PROSE_SETTING_ID, PROSE_ROLEPLAY_ID} =
    await load('game-application/airp-low/prose-v1');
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
  const slots = {
    worldInfoBefore: before, worldInfoAfter: after, scenario: 'character_and_scene',
    agentTask: 'gm_notes', chatHistory: 'chat_history', 'airp-native-choice-output': 'output_protocol',
  };
  const handled = {
    agentSystemPrompt: 'agent.skill', agentResults: 'run_writer',
    personaDescription: 'player lore', charDescription: 'character lore', charPersonality: 'character lore',
    dialogueExamples: '原槽为空，角色示例随人物卡',
    'a443f257-0f5d-4286-a1ff-f60653ed6400': '外部示例仅存原件',
    main: '宿主指令边界', jailbreak: '宿主交付格式', enhanceDefinitions: '移除虚构助手答复',
    'airp-native-performance-plan': 'output_protocol · 双语与演出',
    'airp-native-expression-output': 'character_and_scene · 差分白名单',
    'airp-native-player-boundary': 'output_protocol · 玩家选择',
  };
  const sequence = [];
  const expand = createMacroCompiler({'正文内容': ''});
  for (const {identifier: id} of enabled) {
    const m = parsed.modules.find(item => item.identifier === id);
    const row = mapping.get(id);
    assert.equal(m.unsupported.length, 0);
    const base = {id, title: m.name, role: m.role, placement: {kind: 'sequence'}};
    if (Object.hasOwn(handled, id)) {
      row.target = handled[id];
    } else if (Object.hasOwn(slots, id)) {
      row.target = slots[id];
      sequence.push({...base, kind: 'marker', marker: slots[id]});
    } else if (m.content.startsWith('{{setvar::')) {
      assert.equal(expand(m.content).trim(), '');
      row.target = '宏展开';
    } else if (id === 'fd9adcfd-bbbe-447e-8be6-4f1d87e50da7') {
      row.target = '保留三段节奏，交付仅含演出';
    } else {
      assert.ok(!m.marker, 'Unknown r8 slot ' + id);
      let text = m.content;
      if (id === 'd07b0943-0502-41b7-b126-a15998d4eca0') text = '{{getvar::rule}}\n{{getvar::writingstyle}}';
      if (id === PROSE_SETTING_ID) text = text.replace('三段合计约600字，全篇共20个左右自然段', elasticProseLength());
      if (id === PROSE_ROLEPLAY_ID) text = contextualRoleplayGuide(text).split('</char_guide>')[0] + '</char_guide>';
      text = expand(text).trim();
      assert.ok(text && !text.includes('{{'), 'Unresolved r8 module ' + id);
      row.target = 'sequence';
      sequence.push({...base, kind: 'text', text});
    }
  }
  const preset = nativePreset.parse({
    schemaVersion: 1, presetId: 'abyssa-r8', codecRef: 'abyssa-cues-v1', sequence,
    assistantPrefill: data.assistant_prefill, mergePolicy: 'merge_adjacent_role',
  });
  const audit = {
    source: R8_PRESET_HASH, order: '100001', modules: [...mapping.values()], enabled: enabled.map(e => e.identifier),
    sequence: sequence.map(({text, ...node}) => node), assistantPrefill: preset.assistantPrefill ?? '',
    sampling: {...parsed.sampling, stream: data.stream_openai, reasoning: data.reasoning_effort, n: data.n,
      frequencyPenalty: data.frequency_penalty, presencePenalty: data.presence_penalty},
  };
  return {preset, audit};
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
    const {preset, audit} = await buildPreset(load);
    await writeFile(resolve(root, '../assembly.json'), JSON.stringify({sources, r8: audit}, null, 2) + '\n');
    return preset;
  } finally {
    await vite.close();
  }
}
