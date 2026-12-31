import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { expect } from '@playwright/test';

// Read the last saved position solely to pick legal moves. Every write goes through the UI.
export async function checkBattleUI({directory, page, frame, patrol, manor, outcome, encounter, ready, button, click}) {
  const db = new DatabaseSync(resolve(directory, 'stage.sqlite'), {readOnly: true});
  const latest = db.prepare('SELECT stateJson FROM checkpoints ORDER BY rowid DESC LIMIT 1');
  const game = () => JSON.parse(latest.get().stateJson).game;
  const vite = await createServer({configFile:false, optimizeDeps:{noDiscovery:true},
    server:{middlewareMode:true, ws:false, hmr:false, watch:null}, appType:'custom'});
  const anchor = id => frame.locator('[data-tutorial-anchor="battle.' + id + '"]');
  const changed = revision => expect.poll(() => game().head.revision, {timeout: 15000}).toBeGreaterThan(revision);
  async function move(op, record) {
    if (op.type === 'resume-run') return;
    if (op.type === 'advance-room') return click('继续前进');
    if (op.type === 'choose-event') return click(op.choiceId === 'skip' ? '绕行' : '阅读迎宾簿');
    if (op.type === 'choose-exit') return click(outcome === 'extracted' ? '带宝离场' : '继续深入');
    if (op.type === 'use-item') {
      const index = record.snapshot.run.state.run.supplies.findIndex(s => s.instanceId === op.instanceId);
      await click('打开道具坞');
      await frame.locator('.item-dock__slots button').nth(index).click();
      const names = {kael: /^(旅人|你)$/, elora: '艾洛拉', eustice: '尤斯缇丝', kororo: '柯萝萝', norma: '诺玛'};
      await frame.locator('.item-dock__target-list').getByRole('button', {name:names[op.target.id], exact:true}).click();
      await changed(record.head.revision);
      await click('返回行动');
      return;
    }
    assert.equal(op.type, 'battle-command');
    const c = op.command;
    if (c.type === 'roll' || c.type === 'end-turn') return click(c.type === 'roll' ? 'ROLL' : 'END TURN');
    await expect(button('END TURN')).toBeEnabled({timeout:15000});
    if (c.type === 'toggle-load') return anchor('die:' + c.actorId).click();
    assert.equal(c.type, 'act');
    const member = anchor('member:' + c.actorId);
    if (await member.getAttribute('data-held') !== 'true') {
      await member.click();
      // A shield or heal already in hand can resolve by clicking a teammate.
      if (await member.getAttribute('data-held') !== 'true') return;
    }
    if (c.choice === 'guard-all') return frame.locator('[data-tutorial-anchor^="battle.intent:"]:not([aria-disabled="true"])').first().click();
    const kind = c.choice === 'heal' ? 'member' : c.choice === 'guard' ? 'intent' : 'enemy';
    await anchor(kind + ':' + c.targetId).click();
  }
  try {
    const {nextD5PlayCommand} = await vite.ssrLoadModule('/src/game-application/testing/d5-playthrough.ts');
    const catalogs = await vite.ssrLoadModule('/src/game-runtime/estate-context.ts');
    const catalog = game().contentRef.contentVersion === 31 ? catalogs.CHAPTER_CATALOG : catalogs.DAILY_AIRP_CATALOG;
    if (patrol) await encounter();
    let seen = false;
    for (let i = 0; i < 700; i++) {
      const record = game();
      const state = record.snapshot.run?.state;
      if (!state || state.node === 'finished') break;
      if (!seen && patrol && state.node === 'room-complete' && state.run.layer === 3 && state.run.room === 0) {
        await encounter();
        seen = true;
        continue;
      }
      if (!patrol && i === 0) {
        await expect(frame.getByRole('button', {name: '查看见闻', exact: true})).toHaveCount(0);
      }
      await frame.locator('.game-client-status[data-status="ready"][data-revision="' + record.head.revision + '"]').waitFor({state:'attached', timeout:5000}).catch(error => {
        if (game().head.revision === record.head.revision) throw error;
      });
      if (game().head.revision !== record.head.revision) continue;
      const skip = button('跳过本段对白');
      const board = frame.locator('.abyssa-expedition[aria-busy="false"]').first();
      await board.or(skip).first().waitFor();
      if (await skip.isVisible()) {
        await skip.click();
        await click('返回行动');
        await board.waitFor();
      }
      if (game().head.revision !== record.head.revision) continue;
      const op = nextD5PlayCommand(catalog, record, outcome === 'wipe');
      if (i % 25 === 0) console.log('UI battle', state.run.routeId, state.run.layer, state.run.room, i);
      try {
        await move(op, record);
        await changed(record.head.revision);
      } catch (error) {
        console.error('Last UI action', op, state.node, state.run.layer, state.run.room);
        throw error;
      }
    }
    if (patrol) assert.ok(seen);
    else assert.equal(seen, false);
    await click('返回洋馆');
    await expect.poll(() => game().snapshot.run === null, {timeout:15000}).toBe(true);
    const saved = game();
    const terminal = saved.snapshot.campaign.settlements.at(-1);
    assert.equal(terminal.routeId, manor ? 'old-manor.maintenance' : 'tide-reef.ordinary');
    assert.equal(terminal.outcome, outcome);
    assert.equal(terminal.deepestLayer, outcome === 'wipe' ? 1 : outcome === 'extracted' ? (manor ? 3 : 2) : (manor ? 5 : 3));
    assert.equal(saved.snapshot.campaign.manor.takeover, null);
    if (patrol) {
      assert.equal(saved.airpDirector.questItems[0].status, 'owned');
      assert.equal(saved.airpDirector.events.find(e => e.delivery)?.delivery.status, 'pending');
    } else if (outcome === 'cleared') {
      await page.reload();
      if (catalog.ref.contentVersion === 31) {
        await ready('mansion');
        const reader = frame.locator('[data-reef-return]');
        await reader.getByText(/铜丝/).first().waitFor();
        await click('下一句');
        await reader.getByText(/王都黑街/).waitFor();
        await page.reload();
        await ready('mansion');
        await reader.getByText(/王都黑街/).waitFor();
        for (const text of [/指甲/, /背着篓子/, /生面孔/, /棒棒糖/, /采潮的人/]) {
          await click('下一句');
          await reader.getByText(text).waitFor();
        }
        await click('回到洋馆');
        await reader.waitFor({state:'detached'});
        const gift = frame.getByRole('button', {name:'与玛丽埃塔交谈 · 领取准备礼'});
        await gift.locator('[data-event-kind="mainline"]').waitFor();
        await gift.click();
        await click('稍后继续');
        await expect.poll(() => game().snapshot.campaign.stories.some(s => s.deferred)).toBe(true);
        await click('日志');
        await expect(frame.getByRole('tab', {name:/尚未开放/})).toHaveCount(0);
        await expect(frame.locator('[data-journal-entry="chapter:manor"]')).toHaveCount(1);
        await frame.getByRole('tab', {name:/已归档/}).click();
        await frame.getByText('栈道上的铜丝', {exact:true}).first().click();
        await frame.getByText(/王都黑街/).first().waitFor();
        await frame.getByRole('tab', {name:/当前主线/}).click();
        await click('继续 · 把空着的那一手用起来');
        await click('稍后继续');
        await expect.poll(() => game().snapshot.campaign.stories.some(s => s.deferred)).toBe(true);
        await click('日志');
        await frame.getByRole('link', {name:'前往潮声溶洞'}).click();
        await ready('map');
        await page.reload();
        await ready('menu');
        await frame.getByText(/待鉴定 \d+/).first().waitFor();
        console.log('Chapter copper wire replay, gift badge, deferred journal, map and appraisal passed');
      } else await ready('menu');
      const shop = frame.getByRole('button', {name:/^商店 · /});
      if (await shop.getAttribute('aria-pressed') !== 'true') await shop.click();
      await shop.click();
      await ready('shop');
      await frame.getByRole('tab', {name:'鉴定', exact:true}).click();
      const items = frame.getByRole('option');
      await items.first().waitFor();
      const count = await items.count();
      assert.ok(count >= 1, 'Expected at least 1 unappraised authored item from free farming run');
      for (let n = 0; n < count; n++) {
        await items.first().click();
        await click('鉴定');
        await click('收好');
        await click('去出售');
        const revision = game().head.revision;
        await click('出售');
        await changed(revision);
        await frame.getByRole('tab', {name:'鉴定', exact:true}).click();
        await expect(items).toHaveCount(count - n - 1);
      }
    }
    console.log('UI return', terminal.routeId, terminal.outcome);
  } finally {
    db.close();
    await vite.close();
  }
}
