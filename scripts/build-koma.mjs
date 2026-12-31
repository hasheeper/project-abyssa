import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rm, copyFile, readdir, access, stat } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { build } from 'vite';
import { manifest } from '@koma/protocol';
import { mansionRuntimeFiles } from '../config/vite/game-startup.mjs';
import { createTargetConfig } from '../config/vite/create-config.mjs';
import { buildKomaAssets } from './lib/koma-assets.mjs';

const chapter = process.argv.includes('--chapter');
const define = {'import.meta.env.ABYSSA_CHAPTER': chapter ? '"1"' : '"0"'};
const root = resolve(chapter ? 'dist-koma/chapter/abyssa.koma-app' : 'dist-koma/abyssa.koma-app');
const web = resolve(root, 'web');
const server = resolve(root, 'server');
const webManifest = resolve(web, '.vite/manifest.json');
const entry = 'server/index.mjs';

// Bind the two platform ports at build time. Browser persistence and generation
// modules must never be imported into the work's dependency graph.
const bindings = {
  'game-shell/main.tsx': 'koma-app/surface.tsx',
  'game-runtime/browser': 'koma-app/runtime.ts',
  'game-runtime/browser-reader': 'koma-app/runtime.ts',
  'game-client/manual-save': 'koma-app/runtime.ts',
  'game-client/observe-commits': 'koma-app/runtime.ts',
  'game-client/SaveSlotsPanel': 'koma-app/Slots.tsx',
  'game-runtime/airp-commission-view': 'koma-app/commissions.ts',
  'game-client/airp-game/expedition-port': 'koma-app/ExpeditionPort.tsx',
  'game-client/airp-director/mansion-port': 'koma-app/MansionPort.tsx',
  'game-client/airp-director/DirectorScene': 'koma-app/MansionOfferOverlay.tsx',
  'game-client/airp-director/DirectorJournal': 'koma-app/DirectorJournal.tsx',
  'apps/dice/useDiceRound': 'apps/dice/useHostedDiceRound.ts',
  'apps/title/TitleArchive': 'koma-app/TitleArchive.tsx',
  'apps/title/useTitleArchive': 'koma-app/TitleArchive.tsx',
  'game-client/settings/sections/AiServiceSection': 'koma-app/ModelSettings.tsx',
};

if (!process.argv.includes('--server')) {
  await rm(root, { recursive: true, force: true });
  const config = createTargetConfig('game');
  config.mode = 'koma';
  config.define = {...config.define, ...define};
  config.build.outDir = web;
  config.build.copyPublicDir = false;
  config.build.assetsInlineLimit = 0;
  config.logLevel = 'error';
  config.build.rollupOptions.treeshake = {
    moduleSideEffects: id => !/\/src\/(game-client\/(airp-|Airp)|game-runtime\/airp-).*\.tsx?$/.test(id),
  };
  config.plugins = config.plugins.filter(plugin => plugin.name !== 'abyssa-game-startup');
  config.plugins.unshift({
    name: 'abyssa-hosted-ports', enforce: 'pre',
    resolveId(id, importer) {
      const path = id.startsWith('/src/') ? id.slice(5) :
        importer && id.startsWith('.') ? relative(resolve('src'), resolve(importer, '..', id)).replaceAll('\\', '/') : '';
      if (Object.hasOwn(bindings, path)) return resolve('src', bindings[path]);
    },
  });
  config.plugins.push({
    name: 'abyssa-hosted-boundary',
    generateBundle(_, bundle) {
      const blocked = /\b(indexedDB|localStorage|sessionStorage|serviceWorker)\b|\bcaches\s*\.|\/chat\/completions|浏览器直连/;
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        const found = output.code.match(blocked);
        if (found) throw Error(output.fileName + ' includes ' + found[0]);
        for (const file of Object.keys(output.modules)) {
          if (/\/src\/(game-infrastructure\/(storage|airp|airp-direct)\/|game-client\/airp-generation\/background-tasks\.|.*\/testing\/)/.test(file))
            throw Error('Unexpected surface dependency: ' + file);
        }
      }
    },
  });
  await build(config);
  for (const file of await readdir(web)) {
    if (file.endsWith('.html') && file !== 'index.html') await rm(resolve(web, file));
  }
  const rig = resolve('../layer-rig');
  if (chapter && existsSync(resolve(rig, 'examples/abyssa/koma-work.json')) &&
      existsSync(resolve(rig, 'packages/rig-renderer/dist/runtime/player.js'))) {
    execFileSync(process.execPath, ['apps/rig-cli/rig.mjs', 'export-work', 'examples/abyssa', resolve(web, 'live/abyssa'),
      '--scale', '0.5', '--no-poster', '--runtime', resolve(web, 'live/runtime')], {cwd: rig});
    const index = resolve(web, 'index.html');
    const html = await readFile(index, 'utf8');
    await writeFile(index, html.replace('<head>', '<head><meta name="abyssa-live" content="live/">'));
  }
  const map = await mansionRuntimeFiles();
  if (map.size < 3) throw Error('Missing mansion layers');
  await mkdir(resolve(web, 'mansion-map/layers'), {recursive: true});
  for (const file of map) await copyFile(resolve('public', file), resolve(web, file));
  const {emotes} = JSON.parse(await readFile(resolve(web, 'emote-art/manifest.json'), 'utf8'));
  if (!emotes.length) throw Error('Empty emote manifest');
  for (const emote of emotes) {
    const image = resolve(web, 'emote-art', emote.id + '.png');
    if ((await stat(image)).size !== emote.bytes) throw Error('Invalid emote ' + emote.id);
    await access(resolve(web, 'emote-art', emote.id + '-still.png'));
  }
  await access(resolve(web, 'character-art'));
  await mkdir(resolve(web, 'licenses/fonts'), { recursive: true });
  for (const name of ['OFL-Cinzel.txt', 'OFL-NotoSerifSC.txt', 'OFL-LXGWWenKai.txt']) {
    await copyFile(resolve('src/assets/fonts', name), resolve(web, 'licenses/fonts', name));
  }
}

// The same authored images are used in replays and on the surface. Resolve
// their Vite URLs against the already emitted artwork instead of copying it.
const assets = JSON.parse(await readFile(webManifest, 'utf8'));
await buildKomaAssets(root);
await build({
  configFile: false, mode: 'koma', define, publicDir: false, logLevel: 'error',
  ssr: { noExternal: true },
  plugins: [{
    name: 'abyssa-replay-assets', enforce: 'pre',
    load(id) {
      const path = relative(process.cwd(), id.split('?')[0]).replaceAll('\\', '/');
      if (!/\.(png|jpe?g|webp|svg)$/i.test(path) || id.includes('?raw')) return;
      if (!assets[path]) throw Error('Missing surface asset: ' + path);
      return 'export default ' + JSON.stringify('./' + assets[path].file);
    },
  }],
  build: {
    ssr: 'src/koma-app/server-entry.ts', target: 'esnext', outDir: server, emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } },
  },
});
const sha256 = createHash('sha256').update(await readFile(resolve(root, entry))).digest('hex');
const info = manifest.parse({
  appId: 'abyssa', release: JSON.parse(await readFile('config/game-release.json', 'utf8')).version, saveLine: chapter ? 'abyssa-d5-31' : 'abyssa-d5-30', minStageVersion: '0.6.0',
  protocolVersion: 1, viewSchemaVersion: 1, catalog: { title: '伺候魔王也算拯救世界吗？' },
  entries: { surface: 'web/index.html', publicDirs: ['web'], lorebooks: 'lorebooks', server: {path: entry, sha256} },
});
await writeFile(resolve(root, 'manifest.json'), JSON.stringify(info, null, 2) + '\n');
console.log('Built', root, sha256);
