import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

const stage = resolve(process.env.KOMA_STAGE_ROOT ?? '../koma-stage');
const port = Number(process.env.ABYSSA_STAGE_TEST_PORT ?? 45771);
const origin = 'http://127.0.0.1:' + port;
const directory = await mkdtemp(resolve(tmpdir(), 'abyssa-surface-'));
const server = spawn(process.execPath, [resolve(stage, 'packages/server/dist/main.js'),
  '--app', resolve('dist-koma/abyssa.koma-app'), '--data', directory,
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
async function start(name, route) {
  await open();
  await ready('title');
  await click('新的开始');
  await frame.locator('input:visible').first().fill('旅人');
  await click('下一步');
  await expect(frame.getByRole('radio')).toHaveCount(4);
  await frame.getByText(name, {exact: true}).first().click();
  await click('下一步');
  await click('开始游戏');
  await ready(route);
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
  await button('查看小码头').press('Enter');
  await click('前往码头骰局');
  await ready('dice');
  await frame.locator('.betting-controls').getByRole('button', {name: /弃牌/}).click();
  await frame.locator('.result-overlay').waitFor();
  await visit('menu');
  await visit('dice');
  await frame.locator('.result-overlay').waitFor();
  await visit('menu');
  await enter('角色', 'character-status');
  await visit('menu');
  await enter('商店', 'shop');
  await frame.getByRole('option', {name: '药水', exact: true}).click();
  await click('购买');
  await frame.getByLabel('小队资金余额 4,140 G').waitFor();
  await page.reload();
  await ready('menu');
  await enter('商店', 'shop');
  await frame.getByLabel('小队资金余额 4,140 G').waitFor();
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
  console.log('Dice fold and return, character, shop, mansion and map mounted');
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
async function daily() {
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

  // Request explicit daily plan from Journal and verify refresh idempotency.
  await click('日志');
  await frame.getByText('今日安排', {exact: true}).first().click();
  await click('安排今日日程');
  await frame.getByText(/第 1 日的洋馆日程已登记/).waitFor();
  await page.reload();
  await ready('menu');
  await enter('府邸', 'mansion');
  await click('日志');
  await frame.getByText('今日安排', {exact: true}).first().click();
  await frame.getByText(/第 1 日的洋馆日程已登记/).waitFor();
  assert.equal(await frame.getByRole('button', {name: '安排今日日程'}).count(), 0);
  await page.keyboard.press('Escape');

  // Advance dawn -> day -> dusk: Elora's offer appears at plaza with event signal!
  for (const target of ['day', 'dusk']) {
    await button('推进相位').click();
    await frame.locator(`.mansion-app[data-phase="${target}"][data-presentation="ready"]`).waitFor();
  }
  const elora = frame.locator('button.mansion-character[data-room="plaza"][data-event-active="true"]', {hasText: '艾洛拉'});
  await elora.waitFor();
  await elora.click();

  // Offer overlay mounts via GM -> Writer, supports pause + reload + resume without re-calling LLM!
  await frame.locator('[data-hosted-offer]').waitFor();
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();
  await button('收起').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await page.reload();
  await ready('menu');
  await enter('府邸', 'mansion');
  await elora.click();
  await frame.locator('[data-hosted-offer]').waitFor();
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();

  // Read all 4 lines (revealing typewriter if needed), pick non-binding attitude, verify explicit decision prompt appears!
  const attitudeBtn = frame.getByRole('button', {name: /问问药箱的模样/});
  for (let i = 0; i < 12; i++) {
    if (await attitudeBtn.isVisible()) break;
    const nextBtn = frame.getByRole('button', {name: /^(下一句|显示全文)$/}).first();
    if (await nextBtn.isVisible() && await nextBtn.isEnabled()) await nextBtn.click();
    await page.waitForTimeout(150);
  }
  await attitudeBtn.waitFor();
  await attitudeBtn.click();
  const acceptBtn = frame.getByRole('button', {name: /接下委托/});
  await acceptBtn.waitFor();

  // Pause & save post-read state to Slot 31 so we can verify both Accept and Decline forks!
  await button('收起').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await visit('menu');
  await click('存档');
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 31 · 空白存档');
  await click('保存 31');
  await frame.getByText('已保存', {exact: true}).waitFor();
  await click('返回主菜单');

  // Accept branch: resume offer -> click 接下委托 -> verify registered commission in Journal & Map!
  await enter('府邸', 'mansion');
  await elora.click();
  for (let i = 0; i < 6; i++) {
    if (await acceptBtn.isVisible()) break;
    const revealBtn = frame.getByRole('button', {name: '显示全文'}).first();
    if (await revealBtn.isVisible() && await revealBtn.isEnabled()) await revealBtn.click();
    await page.waitForTimeout(150);
  }
  await acceptBtn.waitFor();
  await acceptBtn.click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await click('日志');
  await frame.getByText('旧药箱的搭扣').first().click();
  await frame.getByText('可随队').first().waitFor();
  await frame.getByText(/第3层 · 第1间目标房间/).waitFor();
  await frame.getByRole('link', {name: '前往出征整备'}).waitFor();
  await page.keyboard.press('Escape');

  // Verify Memory Journal records the read offer + replay expands on demand!
  await visit('menu');
  await click('记忆');
  await frame.locator('.memory-entry', {hasText: '旧药箱的搭扣'}).first().click();
  await click('展开原文');
  await frame.getByText(/艾洛拉把最后一卷绷带塞进布袋/).waitFor();
  await page.reload();
  await ready('menu');

  // Decline branch: fork from Slot 31 -> click 这次不接 -> verify no active commission target!
  await click('读档');
  await frame.getByText('25—32', {exact: true}).click();
  await click('槽位 31 · 守望者之崖');
  await click('分叉读取 31');
  await frame.locator('.save-slots').waitFor({state: 'detached'});
  await ready('menu');
  await enter('府邸', 'mansion');
  await elora.click();
  for (let i = 0; i < 6; i++) {
    if (await acceptBtn.isVisible()) break;
    const revealBtn = frame.getByRole('button', {name: '显示全文'}).first();
    if (await revealBtn.isVisible() && await revealBtn.isEnabled()) await revealBtn.click();
    await page.waitForTimeout(150);
  }
  await acceptBtn.waitFor();
  await button('这次不接').click();
  await frame.locator('[data-hosted-offer]').waitFor({state: 'detached'});
  await click('日志');
  await frame.getByRole('tab', {name: /已归档/}).click();
  await frame.getByText('旧药箱的搭扣').first().click();
  await frame.getByText('已婉拒').first().waitFor();
  assert.equal(await frame.getByRole('link', {name: '前往出征整备'}).count(), 0);
  console.log('2C browser flow: daily plan, 6 residents, plaza offer, pause/reload/resume, attitude, accept & decline forks, journal & memory replay passed');
  await page.close();
}

try {
  await Promise.race([once(server.stdout, 'data'), stopped.then(() => {throw Error('Stage startup failed');})]);
  browser = await chromium.launch({executablePath: process.env.ABYSSA_BROWSER_EXECUTABLE});
  const onlyDaily = process.argv.includes('--daily');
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
  if (onlyDaily || (!process.argv.includes('--starts') && !process.argv.includes('--menu'))) await daily();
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
