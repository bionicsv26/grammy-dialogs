import assert from 'node:assert/strict';
import { createDialogKit, DialogManager } from '@bionicsv/grammy-dialogs';
import { createDialogTest } from '@bionicsv/grammy-dialogs/testing';

// ─── 1. kit + initialData + onEnter(startData) ──────────────────────────────
const { dialog } = createDialogKit();

const counter = dialog({
  id: 'counter',
  initialData: () => ({ n: 0 }),
  windows: [
    {
      id: 'w',
      onEnter: (ctx, _m, _t, startData) => {
        ctx.data.n = startData.n + 1;
      },
      render: (ctx) => ({ text: 'n=' + ctx.data.n }),
    },
  ],
});

const t1 = await createDialogTest({
  dialogs: [counter],
  setup: (bot, m) => {
    bot.command('start', (ctx) => m.startDialog(ctx, 'counter', { startData: { n: 41 } }));
  },
});
await t1.sendText('/start');

assert.equal(t1.lastText(), 'n=42', 'onEnter должен получить startData четвёртым аргументом');
assert.equal(t1.frame()?.window, 'w');

// ─── 2. контракт: результат доходит до родителя ────────────────────────────
const child = dialog({
  id: 'child',
  windows: [
    {
      id: 'c',
      render: () => ({ text: 'child' }),
      actions: { finish: (ctx, m) => m.done(ctx, { ok: true }) },
    },
  ],
});

const parent = dialog({
  id: 'parent',
  windows: [
    {
      id: 'p',
      render: (ctx) => ({ text: 'got:' + String(ctx.data.ok) }),
      actions: { open: (ctx, m) => m.startDialog(ctx, 'child') },
      onDialogResult: async (ctx, m, _t, result) => {
        ctx.data.ok = result.ok;
        await m.show(ctx);
      },
    },
  ],
});

const t2 = await createDialogTest({ dialogs: [parent, child], rootDialogId: 'parent' });
await t2.sendText('/start');
await t2.click('open');
await t2.click('finish');

assert.equal(t2.lastText(), 'got:true', 'результат поддиалога должен дойти до onDialogResult');
assert.equal(t2.stack().length, 1, 'фрейм поддиалога должен быть снят');

// ─── 3. экспорты на месте ───────────────────────────────────────────────────
assert.equal(typeof DialogManager, 'function');
assert.equal(typeof createDialogKit, 'function');
assert.equal(typeof createDialogTest, 'function');

console.log('OK: kit, initialData, onEnter(startData), contract result, testing subpath');