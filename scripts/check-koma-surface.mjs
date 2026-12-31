import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

const stage = resolve(process.env.KOMA_STAGE_ROOT ?? '../koma-stage');
const port = Number(process.env.ABYSSA_STAGE_TEST_PORT ?? 45771);
const origin = 'http://127.0.0.1:' + port;
const chapter = process.argv.includes('--chapter');
const returning = chapter && process.argv.includes('--return');
if (returning) assert.ok(process.env.ABYSSA_STAGE_SOURCE, 'Supply a chapter handoff directory');
const directory = await mkdtemp(resolve(tmpdir(), 'abyssa-surface-'));
if (returning) await copyFile(resolve(process.env.ABYSSA_STAGE_SOURCE, 'stage.sqlite'), resolve(directory, 'stage.sqlite'));
const server = spawn(process.execPath, [resolve(stage, 'packages/server/dist/main.js'),
  '--app', resolve(chapter ? 'dist-koma/chapter/abyssa.koma-app' : 'dist-koma/abyssa.koma-app'), '--data', directory,
  '--port', String(port), '--surface-port', String(port + 1)], {stdio: ['ignore', 'pipe', 'inherit']});
const stopped = once(server, 'exit');
const errors = [];
let browser, page, frame;
const button = (name, target = frame) => target.getByRole('button', {name, exact: true}).first();
const click = name => button(name).click();

async function open(resume = false) {
  page = await browser.newPage({viewport: {width: 1600, height: 900}, reducedMotion: 'reduce'});
  page.setDefaultTimeout(30000);
  await page.addInitScript(surfacePort => {
    if (location.port !== surfacePort) return;
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) {
      Object.defineProperty(window, key, {get() {
        console.error('Forbidden storage: ' + key);
        throw Error(key);
      }});
    }
    Object.defineProperty(navigator, 'serviceWorker', {get() {
      console.error('Forbidden storage: serviceWorker');
      throw Error('serviceWorker');
    }});
  }, String(port + 1));
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 180));
  });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && ![origin, 'http://127.0.0.1:' + (port + 1)].includes(url.origin))
      errors.push('Unexpected network origin ' + url.origin);
  });
  await page.goto(origin);
  if (resume) await button('继续最近观测', page).click();
  else {
    await button('新建观测会话', page).click();
    await button('创建并进入', page).click();
  }
  frame = page.frameLocator('iframe');
}
async function ready(route) {
  await frame.locator(`html[data-game-page="${route}"]:not([data-scene-transition])`).waitFor();
  const url = new URL(page.frames()[1].url());
  assert.equal(url.searchParams.get('hostOrigin'), origin);
  assert.equal(url.searchParams.get('hosted'), '1');
  assert.ok(url.searchParams.get('release'));
  assert.doesNotMatch(url.hash, /[?&](save|epoch)=/);
}
async function start(name, route, holdPlan) {
  await open();
  await ready('title');
  await click('新的开始');
  await frame.locator('input:visible').first().fill('旅人');
  await click('下一步');
  await expect(frame.getByRole('radio')).toHaveCount(4);
  await frame.getByText(name, {exact: true}).first().click();
  await click('下一步');
  if (holdPlan) await page.route('**/api/command', holdPlan);
  await click('开始游戏');
  await ready(route);
  if (route === 'menu' && !holdPlan) await frame.getByRole('dialog', {name:'今日编排'}).waitFor({state:'hidden'});
  console.log('Opened', name, route);
}

async function menu() {
  await start('自由行动', 'menu');
  await click('存档');
  await click('保存 01');
  await frame.getByText('已保存', {exact: true}).waitFor();
  await click('保存 01');
  await frame.getByText('再次点击以覆盖存档', {exact: true}).waitFor();
  await click('保存 01');
  await frame.getByText('已保存', {exact: true}).waitFor();
  await button('槽位 01 · 守望者之崖').hover();
  await click('删除槽位 01');
  await click('确认删除');
  await button('槽位 01 · 空白存档').waitFor();
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 32 · 空白存档');
  await click('保存 32');
  await frame.getByText('已保存', {exact: true}).waitFor();
  await frame.getByLabel('存档注记').fill('出发前');
  await click('保存注记');
  await frame.getByText('注记已更新', {exact: true}).waitFor();
  await click('返回主菜单');
  await click('读档');
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 32 · 守望者之崖');
  await expect(frame.getByLabel('存档注记')).toHaveValue('出发前');
  await click('分叉读取 32');
  await frame.locator('.save-slots').waitFor({state: 'detached'});
  await ready('menu');
  await click('记忆');
  await frame.locator('.memory-entry').first().click();
  await click('展开原文');
  await frame.locator('[data-memory-reader-item="block-0"]').first().waitFor();
  console.log('Folio, note, fork and on-demand replay passed');
  await page.reload();
  await ready('menu');
  await page.close();
  await open(true);
  await ready('menu');
  const visit = async route => {
    await page.frames()[1].evaluate(target => {location.hash = '/' + target;}, route);
    await ready(route);
    assert.equal(await frame.locator('.game-client-gate').count(), 0);
  };
  async function enter(label, route) {
    const dial = frame.getByRole('button', {name: new RegExp('^' + label + ' · ')});
    if (await dial.getAttribute('aria-pressed') !== 'true') await dial.click();
    await dial.click();
    await ready(route);
    assert.equal(await frame.locator('.game-client-gate').count(), 0);
  }
  await enter('府邸', 'mansion');
  await expect(frame.getByText('维稳公款', {exact: true})).toHaveCount(0);
  await button('查看厨房').press('Enter');
  await frame.getByText('被动福利', {exact: true}).waitFor();
  await button('关闭房间详情').click();
  await button('查看小码头').press('Enter');
  await expect(frame.getByRole('button', {name: '前往码头骰局', exact: true})).toHaveCount(0);
  await page.frames()[1].evaluate(() => { location.hash = '/dice'; });
  await ready('mansion');
  await visit('menu');
  await enter('角色', 'character-status');
  await frame.getByRole('button', {name:/玛丽埃塔/}).first().click();
  await frame.getByRole('tab', {name:'记事'}).click();
  await expect(frame.getByRole('region', {name:'玛丽埃塔回忆战'})).toHaveCount(0);
  await visit('menu');
  await enter('商店', 'shop');
  await expect(frame.getByRole('option', {name: '卦签', exact: true})).toHaveCount(0);
  await expect(frame.getByRole('option', {name: '保养工具', exact: true})).toHaveCount(0);
  await expect(frame.getByRole('option', {name: '药水', exact: true})).toHaveCount(0);
  await frame.getByRole('option', {name: '护符', exact: true}).click();
  await click('购买');
  await frame.getByLabel('小队资金余额 4,000 G').waitFor();
  await page.reload();
  await ready('menu');
  await enter('商店', 'shop');
  await frame.getByLabel('小队资金余额 4,000 G').waitFor();
  await visit('menu');
  await click('读档');
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 32 · 守望者之崖');
  await click('原地读取');
  await frame.getByText('再次点击以回到原分支的存档位置', {exact: true}).waitFor();
  await click('原地读取');
  await frame.locator('.save-slots').waitFor({state: 'detached'});
  await ready('menu');
  await enter('商店', 'shop');
  await frame.getByLabel('小队资金余额 4,400 G').waitFor();
  console.log('Shop payment, reload and original branch balance passed');
  await visit('menu');
  await enter('出征', 'map');
  await visit('settings');
  await visit('menu');
  console.log('Dock dice retired, character, shop, mansion and map mounted');
  await click('图鉴');
  await frame.locator('.codex-panel').waitFor();
  await page.reload();
  await ready('menu');
  await click('设置');
  await frame.locator('#settings-tab-ai').click();
  await click('打开 Koma Stage 模型中心');
  await page.getByRole('region', {name: '模型与供应商'}).waitFor();
  console.log('Refresh, fresh context, codex and model settings passed');
  await page.close();
}
async function expedition(patrol, afterReturn) {
  if (!patrol) {
    await start('自由行动', 'menu');
    const sortie = button('出征 · 编队并进入副本');
    if (await sortie.getAttribute('aria-pressed') !== 'true') await sortie.click();
    await sortie.click();
  }
  await ready('map');
  await frame.locator('.map-board[data-map-intro="ready"]').waitFor();
  const manor = patrol || process.argv.includes('--unplanned');
  const outcome = process.argv.includes('--wipe') ? 'wipe' : patrol || process.argv.includes('--extract') ? 'extracted' : 'cleared';
  const db = new DatabaseSync(resolve(directory, 'stage.sqlite'), {readOnly:true});
  const countModels = () => db.prepare("SELECT count(*) AS n FROM execution_events WHERE kind='model_start'").get().n;
  const before = countModels();
  const canvas = frame.locator('.abyssa-map-scene canvas');
  const bounds = await canvas.boundingBox();
  await canvas.click({position: {x: bounds.width * (manor ? .48 : .76), y: bounds.height * (manor ? .495 : .30)}});
  await click('出发');
  if (patrol) {
    await button('确认出发').waitFor();
    await expect(frame.locator('.expedition-dialog')).toContainText('旧药箱的搭扣');
    await click('确认出发');
  }
  await ready('battle');
  console.log(patrol ? 'Patrol with accepted commission' : 'Direct departure', outcome);
  const {checkBattleUI} = await import('./lib/check-koma-battle-ui.mjs');
  await checkBattleUI({directory, page, frame, patrol, manor, outcome, encounter, ready, button, click});
  const calls = countModels() - before;
  console.log('Expedition model calls', calls);
  assert.equal(calls, patrol ? 3 + Number(process.argv.includes('--custom')) : 0);
  db.close();
  if (afterReturn) await afterReturn();
  await page.close();
}

let answered = 0;
async function encounter() {
  await click('查看见闻');
  const reader = frame.locator('[data-hosted-encounter]');
  await reader.waitFor();
  await reader.getByText(/身旁的脚步停了下来/).waitFor();
  await click('下一句');
  await reader.getByText(/要在这儿歇口气吗/).waitFor();
  await page.reload();
  await ready('battle');
  await reader.getByText(/要在这儿歇口气吗/).waitFor();
  await click('确认本段已读');
  const custom = ++answered === 2 && process.argv.includes('--custom');
  if (custom) {
    await reader.getByRole('textbox', {name:'自由回应'}).fill('先把鞋带系好。');
    await reader.getByRole('button', {name:'回应', exact:true}).click();
  } else await reader.getByText('点头应一声', {exact: true}).click();
  await reader.getByText(custom ? /听见啦/ : /那你坐这边/).waitFor();
  await click('下一句');
  const tail = reader.getByText(custom ? /紧了紧靴带/ : /干净的石头/);
  await tail.waitFor();
  await page.reload();
  await ready('battle');
  await tail.waitFor();
  await click('继续探索');
  await reader.waitFor({state: 'detached'});
  console.log('Read, reload and respond to hosted encounter passed');
}

function checkAutoSettlement() {
  const db = new DatabaseSync(resolve(directory, 'stage.sqlite'), {readOnly:true});
  try {
    const {stateJson} = db.prepare('SELECT stateJson FROM checkpoints ORDER BY rowid DESC LIMIT 1').get();
    const state = JSON.parse(stateJson);
    assert.ok(!state.settlement);
    const decision = state.game.airpDirector.stageSettlement.memories.at(-1).scope.boundaryId;
    const actions = db.prepare(`SELECT data->>'action' AS action FROM execution_events
      WHERE kind='running' AND data->>'$.payload.decisionId'=? ORDER BY action`).all(decision);
    assert.deepEqual(actions.map(row => row.action), ['confirmSceneSettlement','submitSceneSettlement']);
  } finally {
    db.close();
  }
}

function sceneReader() {
  const freeInput = frame.locator('[data-scene-free-input="true"]');
  const readCurrentTurn = async () => {
    for (let i = 0; i < 16; i++) {
      if (await freeInput.isVisible()) break;
      const nextBtn = frame.getByRole('button', {name: /^(下一句|显示全文)$/}).first();
      if (await nextBtn.isVisible()) {
        // The last line can finish rendering and replace the button with the input mid-click.
        try {
          await nextBtn.click({timeout: 5000});
        } catch (error) {
          if (error.name !== 'TimeoutError' || !await freeInput.isVisible()) throw error;
        }
      }
      await page.waitForTimeout(150);
    }
    await freeInput.waitFor();
  };
  return {freeInput, readCurrentTurn};
}

async function recoverChapter() {
  const db = new DatabaseSync(resolve(directory, 'stage.sqlite'), {readOnly:true});
  const row = db.prepare('SELECT stateJson FROM checkpoints ORDER BY rowid DESC LIMIT 1');
  const campaign = () => JSON.parse(row.get().stateJson).game.snapshot.campaign;
  try {
    assert.equal(campaign().manor.story.status, 'pending');
    await open(true);
    await ready('battle');
    const story = frame.getByRole('main', {name:'家宴落幕'});
    for (let step = 0; step <= 4; step++) {
      await story.waitFor();
      assert.equal(campaign().chapterClaim, null);
      assert.equal(campaign().manor.story.step, step);
      await click('跳过本段对白');
      await click(step === 4 ? '完成阅读' : '继续');
      await expect.poll(() => {
        const {manor} = campaign();
        return manor.story.status === 'viewed' || manor.story.step > step;
      }, {timeout:15000}).toBe(true);
      if (step === 1) {
        await page.reload();
        await ready('battle');
      }
    }
    if (campaign().chapterStory) {
      await ready('mansion');
      const council = frame.locator('[data-chapter-beat="council"]');
      await council.waitFor();
      const vote = council.getByText(/先守好家/).first();
      for (let n = 0; n < 20 && !await vote.isVisible(); n++) {
        const next = council.getByRole('button', {name:/^(下一句|显示全文|继续)$/}).first();
        if (await next.isVisible() && await next.isEnabled()) await next.click();
        await page.waitForTimeout(250);
      }
      await vote.click();
      const seal = frame.locator('[data-chapter-beat="seal"]');
      await seal.waitFor();
      await seal.locator('.abyssa-live').waitFor({state:'attached'});
      await click('跳过本段');
      await frame.getByRole('button', {name:/规矩与旧物/}).click();
      const {freeInput, readCurrentTurn} = sceneReader();
      await frame.locator('[data-hosted-offer][data-scene-turn="1"]').waitFor();
      await readCurrentTurn();
      const answer = '因为家里还有人等着大家回去。';
      await freeInput.fill(answer);
      await click('发送');
      await frame.locator('[data-hosted-offer][data-scene-turn="2"]').waitFor();
      await readCurrentTurn();
      await click('记下这次回答');
      await frame.locator('[data-chapter-beat="epilogue"]').waitFor();
      const mark = JSON.parse(row.get().stateJson).game.airpDirector.imprints.at(-1);
      assert.equal(mark.answer, answer);
      await click('跳过本段');
      await frame.locator('[data-chapter-beat]').waitFor({state:'detached'});
      assert.equal(campaign().chapterStory.readings.find(r => r.beat === 'council').stance, 'guard');
    } else {
      await click('返回洋馆');
      await ready('mansion');
    }
    const {chapterClaim, chapterCompletion, availableCharacterIds} = campaign();
    assert.equal(chapterClaim.completionId, chapterCompletion.id);
    assert.equal(availableCharacterIds.filter(id => id === 'marietta').length, 1);
    console.log('Chapter return resumed after reload, completed once and returned to mansion');
    await page.close();
  } finally {
    db.close();
  }
}

async function recoverDay() {
  const plans = [];
  let advance;
  await start('自由行动', 'menu', route => {
    const command = route.request().postDataJSON();
    if (command.action === 'planDay') plans.push(route);
    else if (command.action === 'play' && command.payload.type === 'advance-phase') advance = route;
    else return route.continue();
  });
  const dialog = frame.getByRole('dialog', {name:'今日编排'});
  await dialog.waitFor();
  await expect.poll(() => plans.length).toBe(1);
  await click('跳过编排');
  await dialog.waitFor({state:'hidden'});
  const late = await plans[0].fetch();
  assert.match(await late.text(), /HEAD_STALE/);
  const branch = button('当前分支', page);
  async function mansion() {
    await ready('menu');
    await page.frames()[1].evaluate(() => {location.hash = '/mansion';});
    await ready('mansion');
    await frame.locator('.mansion-app[data-presentation="ready"]').waitFor();
  }
  await page.reload();
  await ready('menu');
  await button('打开观测工作台', page).click();
  await branch.click();
  await page.getByRole('menuitem', {name:'从当前处分叉'}).click();
  await expect(branch).not.toHaveAttribute('data-tip', '开局 1');
  await button('收起工作台', page).click();
  await mansion();
  await click('日志');
  await frame.getByText('今日安排', {exact:true}).first().click();
  assert.equal(plans.length, 1);
  await click('补排今日日程');
  await expect.poll(() => plans.length).toBe(2);
  const response = await plans[1].fetch();
  assert.ok(response.ok());
  assert.ok((await response.json()).receipt.result.ok);
  await page.reload(); // Lose the HTTP response after the SQLite commit.
  await mansion();
  const signal = frame.locator('.mansion-phasebar__slot[data-activity]');
  await signal.waitFor();
  assert.equal(plans.length, 2);

  // Hold an actual advance receipt while switching to the skipped branch.
  await click('推进相位');
  await expect.poll(() => !!advance, {timeout:15000}).toBe(true);
  const delayedAdvance = advance;
  const committed = await delayedAdvance.fetch();
  assert.ok((await committed.json()).receipt.result.ok);
  await button('打开观测工作台', page).click();
  await branch.click();
  await page.getByRole('menuitemradio', {name:'开局 1', exact:true}).click();
  await expect(branch).toHaveAttribute('data-tip', '开局 1');
  await button('收起工作台', page).click();
  await ready('menu');
  await delayedAdvance.fulfill({response:committed});
  await mansion();
  await expect(frame.locator('.mansion-app')).toHaveAttribute('data-phase', 'dawn');
  await expect(signal).toHaveCount(0);
  await expect(dialog).not.toBeVisible();
  assert.equal(plans.length, 2);

  // Change branches in the other direction while a GM request is in flight.
  await click('日志');
  await frame.getByText('今日安排', {exact:true}).first().click();
  await click('补排今日日程');
  await expect.poll(() => plans.length).toBe(3);
  await dialog.waitFor();
  await button('打开观测工作台', page).click();
  await branch.click();
  await page.getByRole('menuitemradio', {checked:false}).click();
  await expect(branch).not.toHaveAttribute('data-tip', '开局 1');
  await button('收起工作台', page).click();
  const stale = await plans[2].fetch();
  assert.match(await stale.text(), /MOUNT_STALE|HEAD_STALE/);
  await mansion();
  await expect(dialog).not.toBeVisible();
  await expect(frame.locator('.mansion-app')).not.toHaveAttribute('data-phase', 'dawn');
  await expect(frame.locator('.day-plan-notice')).toHaveCount(0);
  assert.equal(plans.length, 3);
  await page.close();
  console.log('Skip, stale arrival, reload, explicit retry, lost receipt and branch switch passed');
}

async function daily(patrol = false) {
  await start('自由行动', 'menu');
  const enter = async (label, route) => {
    const dial = frame.getByRole('button', {name: new RegExp('^' + label + ' · ')});
    if (await dial.getAttribute('aria-pressed') !== 'true') await dial.click();
    await dial.click();
    await ready(route);
    assert.equal(await frame.locator('.game-client-gate').count(), 0);
  };
  const visit = async route => {
    await page.frames()[1].evaluate(target => {location.hash = '/' + target;}, route);
    await ready(route);
    assert.equal(await frame.locator('.game-client-gate').count(), 0);
  };
  await enter('府邸', 'mansion');
  // 6 narrative residents present in mansion (including Marietta & Abyssa).
  await button('与玛丽埃塔交谈').waitFor();
  await button('与艾比希斯交谈').waitFor();

  const planCount = () => {
    const db = new DatabaseSync(resolve(directory, 'stage.sqlite'), {readOnly:true});
    try {
      return db.prepare("SELECT count(*) n FROM execution_events WHERE kind='running' AND data->>'action'='planDay'").get().n;
    } finally { db.close(); }
  };
  const planned = planCount();
  assert.ok(planned >= 1);
  const duskSignal = frame.locator('.mansion-phasebar__slot[data-activity]', {hasText:'昏'});
  await duskSignal.waitFor();
  await expect(frame.getByText('旧药箱的搭扣')).toHaveCount(0);
  // First free action automatically scheduled the day. Reopening must not repeat it.
  await click('日志');
  const locked = frame.getByRole('tab', {name:/尚未开放/});
  await frame.getByRole('navigation', {name:'日志条目'}).waitFor();
  await expect(locked).toHaveCount(0);
  await expect(frame.getByText('停下来的钟声')).toHaveCount(0);
  await frame.getByText('今日安排', {exact: true}).first().click();
  await frame.getByText(/第 1 日的洋馆日程已登记/).waitFor();
  await page.reload();
  await ready('menu');
  await enter('府邸', 'mansion');
  await click('日志');
  await frame.getByText('今日安排', {exact: true}).first().click();
  await frame.getByText(/第 1 日的洋馆日程已登记/).waitFor();
  assert.equal(await frame.getByRole('button', {name: '补排今日日程'}).count(), 0);
  assert.equal(planCount(), planned);
  await page.keyboard.press('Escape');

  await button('推进相位').click();
  await frame.locator('.mansion-app[data-phase="dusk"][data-presentation="ready"]').waitFor();
  await click('推进相位');
  await click('再看看');
  const elora = frame.locator('button.mansion-character[data-room="plaza"][data-event-active="true"]', {hasText: '艾洛拉'});
  await elora.waitFor();
  await click('日志');
  await frame.getByText('旧药箱的搭扣').first().click();
  await button('前往邀约').evaluate(button => { button.click(); button.click(); });
  await ready('mansion');

  // Offer overlay mounts via GM -> Writer, supports pause + reload + resume without re-calling LLM!
  await frame.locator('[data-hosted-offer]').waitFor();
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();
  const manifest = JSON.parse(await readFile('dist-koma/abyssa.koma-app/web/.vite/manifest.json', 'utf8'));
  const plaza = manifest['src/assets/backgrounds/mansion/bg.exterior.village-campfire-square.base.webp'];
  const backdrop = frame.locator('[data-hosted-offer] .rp-adv__bg');
  assert.ok((await backdrop.evaluate(el => getComputedStyle(el).backgroundImage)).includes(plaza.file));
  await button('收起').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await expect(button('推进相位')).toBeDisabled();
  await click('回到场景');
  await frame.locator('[data-hosted-offer]').waitFor();
  await button('收起').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await page.reload();
  await ready('menu');
  await enter('府邸', 'mansion');
  await elora.click();
  await frame.locator('[data-hosted-offer]').waitFor();
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();

  await button('收起').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await click('日志');
  await frame.getByText('旧药箱的搭扣').first().click();
  await click('继续邀约');
  await frame.locator('[data-hosted-offer]').waitFor();
  await page.reload();
  await ready('mansion');
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();

  // Read Turn 1 completely (revealing typewriter if needed), verify free-text input & continuation choices appear!
  const {freeInput, readCurrentTurn} = sceneReader();
  await readCurrentTurn();

  // Turn 2: free-text input (routes through GM agent -> Writer, returns suggestClose hint!)
  await freeInput.fill('那只药箱上有什么好认的记号吗？');
  await button('发送').click();
  await frame.locator('[data-hosted-offer][data-scene-turn="2"]').waitFor();
  await frame.getByText(/艾洛拉顺着你的话停下手里的绷带/).waitFor();
  await frame.locator('[data-suggest-close="true"]').waitFor();
  await readCurrentTurn();

  // Turn 3: refuse close suggestion & continue with deterministic option (direct_writer!)
  await frame.getByRole('button', {name: /记下黄铜搭扣的特征/}).click();
  await frame.locator('[data-hosted-offer][data-scene-turn="3"]').waitFor();
  await frame.getByText(/艾洛拉微微颔首，眼底的紧绷松开了几分/).waitFor();
  await readCurrentTurn();

  // Pause & save post-3-turn state to Slot 31 so we can verify Accept vs Decline after automatic settlement.
  await button('收起').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await visit('menu');
  await click('存档');
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 31 · 空白存档');
  await click('保存 31');
  await frame.getByText('已保存', {exact: true}).waitFor();
  await click('返回主菜单');

  // Accept branch: resume -> click 接下委托 -> silent auto-settlement in background -> verify commission & Memory Journal!
  await enter('府邸', 'mansion');
  await elora.click();
  await frame.locator('[data-hosted-offer][data-scene-turn="3"]').waitFor();
  await button('接下委托').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await frame.locator('[data-hosted-settlement]').waitFor({state: 'detached'});
  checkAutoSettlement();
  await click('日志');
  await frame.getByText('旧药箱的搭扣').first().click();
  await frame.getByText('可随队').first().waitFor();
  await frame.getByText(/第3层 · 第1间目标房间/).waitFor();
  if (patrol) {
    await frame.getByRole('link', {name: '前往出征整备'}).click();
    return expedition(true, process.argv.includes('--story') ? story : undefined);
  }
  await frame.getByRole('link', {name: '前往出征整备'}).waitFor();
  await page.keyboard.press('Escape');

  await button('打开观测工作台', page).click();
  const published = page.locator('[data-delivery][data-pending="false"]');
  await expect(published).toHaveCount(2);
  const schedule = published.filter({hasText: '第 1 日日程安排'});
  await expect(schedule).toHaveCount(1);
  const archive = published.filter({hasText: '细谈与约定'});
  await archive.locator('summary').first().click();
  await archive.getByLabel('实际生效差分', {exact: true}).filter({hasText: '/relations/elora'}).waitFor();
  await archive.locator('dd button').first().click();
  await page.getByRole('region', {name: '场景子区'}).waitFor();
  await button('收起工作台', page).click();

  // Verify Memory Journal records all 3 turns + free-text input and expands on demand with zero model calls!
  await visit('menu');
  await click('记忆');
  await frame.locator('.memory-entry', {hasText: '旧药箱的搭扣'}).first().click();
  await click('展开原文');
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();
  await frame.getByText(/那只药箱上有什么好认的记号吗？/).waitFor();
  await page.reload();
  await ready('menu');

  async function story() {
    async function advance(target) {
      if (target === 'dawn') await frame.getByRole('button', {name:/^结束今日 · 进入第/}).click();
      else await click('推进相位');
      await frame.locator(`.mansion-app[data-phase="${target}"][data-presentation="ready"]`).waitFor();
    }
    async function finish(text, decision) {
      await frame.locator('[data-hosted-offer]').waitFor();
      await readCurrentTurn();
      await frame.getByText(text).first().waitFor();
      await click(decision);
      await frame.locator('[data-hosted-offer]').waitFor({state:'detached'});
      await frame.locator('[data-hosted-settlement]').waitFor({state:'detached'});
    }
    await page.reload();
    await ready('menu');
    await enter('府邸', 'mansion');
    await advance('dawn');
    await frame.getByText(/炉火烧得正旺/).first().waitFor();
    await frame.locator('button.mansion-character[data-room="hall"]', {hasText:'艾比希斯'}).waitFor();
    assert.equal(planCount(), planned + 1);
    await duskSignal.waitFor();
    await advance('dusk');
    await elora.click();
    await frame.getByText('旧药箱的搭扣').first().click();
    await click('稍后交付');
    await click('日志');
    await frame.getByText('旧药箱的搭扣').first().click();
    await click('确认交付');
    await finish(/绷带和药瓶能分开放了/, '确认结果');
    await click('日志');
    await frame.getByRole('tab', {name:/已归档/}).click();
    await frame.getByText('旧药箱的搭扣').first().click();
    await frame.getByText('已完成').first().waitFor();
    await page.keyboard.press('Escape');
    await visit('menu');
    await click('记忆');
    await frame.locator('.memory-entry', {hasText:'旧药箱的搭扣'}).last().click();
    await click('展开原文');
    await frame.getByRole('button', {name:/选择回想的幕/}).click();
    await frame.getByRole('button', {name:/事情的结果/}).click();
    await frame.getByText(/确认交付「旧药箱的搭扣」/).first().waitFor();
    await frame.getByText(/绷带和药瓶能分开放了/).first().waitFor();
    console.log('Explicit delivery, result and journal passed');
    await page.reload();
    await ready('menu');
    await enter('府邸','mansion');
    await advance('night');
    await advance('dawn');
    await duskSignal.waitFor();
    assert.equal(planCount(), planned + 2);
    await advance('dusk');
    await elora.click();
    await finish(/上回你带回来的药箱/, '结束这段日常');
    console.log('Next-day followup with Elora passed');
  }

  // Decline branch: fork from Slot 31 -> click 这次不接 -> silent background settlement -> verify Archive tab shows 已婉拒!
  await click('读档');
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 31 · 守望者之崖');
  await click('分叉读取 31');
  await frame.locator('.save-slots').waitFor({state: 'detached'});
  await ready('menu');
  await enter('府邸', 'mansion');
  await elora.click();
  await frame.locator('[data-hosted-offer][data-scene-turn="3"]').waitFor();
  await button('这次不接').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await frame.locator('[data-hosted-settlement]').waitFor({state: 'detached'});
  checkAutoSettlement();
  await click('日志');
  await frame.getByRole('tab', {name: /已归档/}).click();
  await frame.getByText('旧药箱的搭扣').first().click();
  await frame.getByText('已婉拒').first().waitFor();
  assert.equal(await frame.getByRole('link', {name: '前往出征整备'}).count(), 0);
  console.log('2C/2D browser flow: daily plan, 6 residents, 3-turn dual-serial scene, suggestClose refusal, silent auto-settlement, forks & memory replay passed');
  await page.close();
}

try {
  await Promise.race([once(server.stdout, 'data'), stopped.then(() => {throw Error('Stage startup failed');})]);
  browser = await chromium.launch({executablePath: process.env.ABYSSA_BROWSER_EXECUTABLE});
  const onlyPatrol = process.argv.includes('--patrol') || process.argv.includes('--story');
  const onlyReef = process.argv.includes('--reef') || chapter && !process.argv.includes('--starts');
  const onlyExpedition = process.argv.includes('--expedition') || onlyPatrol || onlyReef;
  const recovery = process.argv.includes('--recovery');
  const onlyDaily = process.argv.includes('--daily') || onlyExpedition || recovery;
  if (recovery) await recoverDay();
  if (returning) await recoverChapter();
  else if (onlyExpedition && !onlyPatrol) await expedition(false);
  if (!onlyDaily && !process.argv.includes('--starts')) await menu();
  if (!onlyDaily && !process.argv.includes('--menu')) {
    await start('战斗与探索教学', 'battle');
    await frame.locator('[data-status="ready"][data-revision="2"]').waitFor({state: 'attached'});
    await frame.getByText(/退潮留下的泥滩/).first().waitFor();
    await page.reload();
    await ready('battle');
    await frame.locator('[data-status="ready"][data-revision="2"]').waitFor({state: 'attached'});
    await frame.getByText(/退潮留下的泥滩/).first().waitFor();
    await page.close();
    await start('洋馆的清晨', 'mansion');
    await page.close();
    await start('序章', 'prologue');
    await button('按住跳过序幕').focus();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Backslash' : 'Control+Backslash');
    await page.getByRole('dialog', {name:'观测工作台'}).waitFor();
    console.log('Tutorial restore and inspector shortcut passed');
  }
  if (!recovery && !onlyReef && (onlyDaily || (!process.argv.includes('--starts') && !process.argv.includes('--menu')))) await daily(onlyExpedition);
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors.slice(0, 8));
  for (const context of page?.frames() ?? []) {
    console.error(context.url(), (await context.locator('body').innerText({timeout:1000}).catch(() => '')).slice(-450));
  }
  throw error;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  await stopped;
  await rm(directory, {recursive:true, force:true});
}
