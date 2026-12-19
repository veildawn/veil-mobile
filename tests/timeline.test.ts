import assert from 'node:assert/strict';
import test from 'node:test';
import { frameBatch, watchAccess, watchConversation } from '../src/live.ts';
import { applyUpdate, needsPreviousPage, readingPosition, readPage, timelineRows, type Timeline, type TimelineRow } from '../src/timeline.ts';
import type { VeilHostTransport, VPItem } from '../src/transport.ts';

test('permission changes reconnect only the selected host and late grants are ignored', async () => {
  const closed: string[] = [];
  const delivered: boolean[] = [];
  let n = 0;
  const change = Promise.withResolvers<void>();
  const next = Promise.withResolvers<void>();
  const transport: Pick<VeilHostTransport, 'subscribeAccess' | 'waitForAccessChange' | 'endThread' | 'listHosts'> = {
    subscribeAccess: async () => String(++n),
    listHosts: async () => [
      { id: 'other', name: 'Other', canSend: true, singleThread: false },
      { id: 'mac', name: 'Mac', canSend: n === 2, singleThread: false },
    ],
    waitForAccessChange: id => id === '1' ? change.promise : next.promise,
    endThread: async id => { closed.push(id); },
  };
  const ready = Promise.withResolvers<void>();
  const stop = watchAccess(transport, 'mac', row => {
    delivered.push(!!row.canSend);
    if (delivered.length === 2) ready.resolve();
  });
  await new Promise(r => setImmediate(r));
  change.resolve();
  await ready.promise;
  stop();
  next.resolve();
  const stopEarly = watchAccess(transport, 'mac', () => assert.fail('stale access'));
  stopEarly();
  await new Promise(r => setImmediate(r));
  assert.deepEqual(closed, ['1', '2', '3']);
  assert.deepEqual(delivered, [false, true]);
});

function item(id: string, kind = 'ASSISTANT_MESSAGE', text = ''): VPItem {
  return { id, threadId: 't', turnId: 'one', ordinal: id, text, kind: 'ITEM_KIND_' + kind };
}
const empty = { messages: [] };
const snapshot = (items: VPItem[], old: Timeline = empty) =>
  applyUpdate(old, { snapshot: { items, thread: { id: 't' }, hasMoreBefore: true } }, 't');

test('all desktop item kinds map to the timeline, including grouped activity and agent switches', () => {
  const items = ['USER_MESSAGE', 'AGENT_SWITCH', 'REASONING', 'COMMAND', 'FILE_CHANGE', 'WEB_SEARCH',
    'TOOL_CALL', 'PLAN', 'ASSISTANT_MESSAGE', 'NOTICE', 'ERROR'].map((k, i) => item(String(i + 1), k));
  const rows = timelineRows(snapshot(items).messages);
  assert.deepEqual(rows.map(r => r.role), ['switch', 'user', 'activity', 'activity', 'activity',
    'activity', 'activity', 'plan', 'assistant', 'notice', 'error']);
  assert.deepEqual(rows.flatMap(row => row.activity?.map(m => m.id) ?? []), ['3', '4', '5', '6', '7']);
  const split = timelineRows(snapshot([item('1', 'COMMAND'), { ...item('2', 'COMMAND'), turnId: 'two' }]).messages);
  assert.equal(split.length, 2);
});

test('metadata updates retain text and apply ordered append, replacement and new items', () => {
  const first = snapshot([item('1', 'USER_MESSAGE', 'question'), item('3', 'ASSISTANT_MESSAGE', 'a')]);
  const result = applyUpdate(first, { delta: {
    items: [item('2', 'COMMAND'), { ...item('3'), status: 'ITEM_STATUS_COMPLETED' }],
    appends: [{ itemId: '3', text: 'b' }, { itemId: '3', text: 'c' }, { itemId: 'missing', text: 'ignored' }],
  } }, 't');
  assert.deepEqual(result.messages.map(m => m.text), ['question', '', 'abc']);
  assert.equal(first.messages[1]?.text, 'a');
  assert.equal(result.messages[2]?.item?.status, 'ITEM_STATUS_COMPLETED');
  assert.equal(result.messages[0], first.messages[0]);
  const next = applyUpdate(result, { delta: { appends: [{ itemId: '3', replace: true }, { itemId: '3', text: 'new' }] } }, 't');
  assert.equal(next.messages[2]?.text, 'new');
});

test('truncated text requires a replacement before more appends', () => {
  const first = snapshot([{ ...item('1', 'REASONING', 'partial'), textTruncated: true }]);
  const next = applyUpdate(first, { delta: { appends: [{ itemId: '1', text: 'gap' }] } }, 't');
  assert.equal(next.messages[0]?.text, 'partial');
  const full = applyUpdate(next, { delta: { appends: [
    { itemId: '1', text: 'correct', replace: true }, { itemId: '1', text: 'ed' }] } }, 't');
  assert.equal(full.messages[0]?.text, 'corrected');
  assert.equal(full.messages[0]?.item?.textTruncated, false);
});

test('reconnect preserves overlapping pages, ignores stale thread data, handles 64-bit ordering', () => {
  const old = snapshot([item('1'), item('3')]);
  const current = snapshot([item('3'), item('4')], old);
  assert.deepEqual(current.messages.map(m => m.id), ['1', '3', '4']);
  assert.equal(current.olderCursor, '1');
  assert.equal(applyUpdate(current, { snapshot: { thread: { id: 'wrong' } } }, 't'), current);
  const latest = snapshot([item('9007199254740993')], current);
  const next = applyUpdate(latest, { delta: { items: [item('9007199254740992')] } }, 't');
  assert.deepEqual(next.messages.map(m => m.id), ['9007199254740992', '9007199254740993']);
  assert.equal(readPage({ items: [item('9007199254740993'), item('9007199254740992')],
    hasMoreBefore: true }, 't').olderCursor, '9007199254740992');
});

test('a stopped subscription neither delivers late frames nor leaks an opening stream', async () => {
  for (const early of [true, false]) {
    const closed: string[] = [];
    const { promise, resolve } = Promise.withResolvers<string>();
    let delivered = 0;
    const stop = watchConversation({
      subscribeThread: async () => 'sub',
      nextThreadUpdate: () => promise,
      threadPage: async () => '',
      endThread: async id => { closed.push(id); },
    }, 'h', 't', () => delivered++, () => assert.fail());
    if (!early) await Promise.resolve();
    stop();
    resolve('{"snapshot":{"thread":{"id":"t"}}}');
    await new Promise(r => setImmediate(r));
    assert.deepEqual(closed, ['sub']);
    assert.equal(delivered, 0);
  }
});

test('a later item in the same turn finishes stale reasoning in the UI only', () => {
  const thinking = { ...item('1', 'REASONING', 'working'), status: 'ITEM_STATUS_IN_PROGRESS' };
  const message = item('2', 'ASSISTANT_MESSAGE', 'done');
  const page = snapshot([thinking, message]);
  assert.equal(timelineRows(page.messages)[0]?.activity?.[0]?.item?.status, 'ITEM_STATUS_COMPLETED');
  assert.equal(page.messages[0]?.item?.status, 'ITEM_STATUS_IN_PROGRESS');
  const other = snapshot([thinking, { ...message, turnId: 'two' }]);
  assert.equal(timelineRows(other.messages)[0]?.item?.status, 'ITEM_STATUS_IN_PROGRESS');
  assert.equal(timelineRows(snapshot([{ ...thinking, text: ' ' }, message]).messages).length, 1);
  assert.equal(timelineRows(snapshot([{ ...thinking, text: '', textTruncated: true }, message]).messages).length, 2);
});

test('group only successive completed operations of one type and keep live and failed rows visible', () => {
  const image = (id: string, tool: string) => ({ ...item(id, 'TOOL_CALL'), toolCall: { tool } });
  const page = snapshot([item('1', 'COMMAND'), item('2', 'COMMAND'), image('3', 'imageView'),
    image('4', 'view_image'), image('5', 'image_view'), image('6', 'generate_image'),
    item('7', 'COMMAND'), { ...item('8', 'COMMAND'), status: 'ITEM_STATUS_IN_PROGRESS' },
    { ...item('9', 'COMMAND'), status: 'ITEM_STATUS_FAILED' }, item('10', 'COMMAND')]);
  assert.deepEqual(timelineRows(page.messages).map(row => row.activity?.map(m => m.id)),
    [['1', '2'], ['3', '4', '5'], ['6'], ['7'], ['8'], ['9'], ['10']]);
  assert.equal(page.messages.length, 10);
});

test('the reading anchor follows a visible row across pagination and keeps the header reachable', () => {
  const rows: TimelineRow[] = ['a', 'b'].map(id => ({ id, text: '', role: 'assistant' }));
  const cells = new Map([['a', { y: 50, height: 70 }], ['b', { y: 120, height: 60 }]]);
  assert.equal(readingPosition(rows, cells, -20)?.inset, -50);
  assert.equal(readingPosition(rows, cells, 120)?.id, 'b');
  const anchor = readingPosition(rows, cells, 150)!;
  assert.equal(anchor.inset, 30);
  cells.set('b', { y: 820, height: 60 });
  assert.equal(readingPosition(rows, cells, 850)?.id, anchor.id);
  assert.equal(needsPreviousPage('9007199254740992', '9007199254740993'), true);
  assert.equal(needsPreviousPage('1', '61'), true);
  assert.equal(needsPreviousPage('1', '62'), false);
  assert.equal(needsPreviousPage('100', '60'), false);
  assert.equal(needsPreviousPage('1'), false);
});

test('streaming one message keeps the identity of every other row', () => {
  const page = snapshot([item('1', 'COMMAND'), item('2', 'COMMAND'), item('3', 'USER_MESSAGE'),
    { ...item('4', 'REASONING', 'thinking'), turnId: 'two' }, { ...item('5'), turnId: 'two' }]);
  const rows = timelineRows(page.messages);
  const next = applyUpdate(page, { delta: { appends: [{ itemId: '5', text: 'more' }] } }, 't');
  const updated = timelineRows(next.messages, rows);
  assert.deepEqual(updated.map((row, i) => row === rows[i]), [true, true, true, false]);
  assert.equal(updated[3]?.text, 'more');
  const grown = applyUpdate(next, { delta: { items: [{ ...item('6', 'COMMAND'), turnId: 'two' }] } }, 't');
  assert.deepEqual(timelineRows(grown.messages, updated).map((row, i) => row === updated[i]), [true, true, true, true, false]);
});

test('updates within a frame are applied together and a snapshot is not delayed', () => {
  const flushed: number[][] = [];
  let scheduled: (() => void) | undefined, cancelled = 0;
  const batch = frameBatch<number>(items => flushed.push(items), run => { scheduled = run; return 1; }, () => { cancelled++; });
  batch.push(1);
  batch.push(2);
  assert.deepEqual(flushed, []);
  scheduled!();
  assert.deepEqual(flushed, [[1, 2]]);
  batch.push(3);
  batch.push(4, true);
  assert.deepEqual([flushed[1], cancelled], [[3, 4], 1]);
  batch.push(5);
  batch.cancel();
  batch.push(6, true);
  assert.deepEqual(flushed[2], [6]);
});
