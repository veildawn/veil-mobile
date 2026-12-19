import assert from 'node:assert/strict';
import test from 'node:test';
import { threadMonitor } from '../src/live.ts';
import { libraryRows } from '../src/projects.ts';
import { strings } from '../src/copy.ts';
import type { Library, ThreadState } from '../src/transport.ts';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const running: ThreadState = {
  id: 'a', title: 'Example', lifecycle: 'active', status: 'running', pending: 0, pinned: false,
};
const waiting: ThreadState = { ...running, status: 'waitingAnswer', pending: 1 };
const initial: Library = {
  threads: [{ ...running, projectName: 'Veil', updatedAtMs: 7 }, { id: 'b', title: 'B' }], projects: [],
};

function fixture() {
  const opened: string[] = [], closed: string[] = [];
  const reads = new Map<string, (row: ThreadState) => void>();
  const list = Promise.withResolvers<Library>();
  let current = initial;
  const monitor = threadMonitor({
    library: () => list.promise,
    subscribeThreadStatuses: async (host, id) => {
      opened.push(host + '/' + id.join(','));
      return String(opened.length);
    },
    nextThreadStatus: id => new Promise(resolve => reads.set(id, resolve)),
    endThread: async id => { closed.push(id); },
  }, 'mac', update => { current = update(current); });
  return { ...monitor, opened, closed, list, reads, current: () => current };
}

test('push moves a visible conversation between sections before a slow list reload finishes', async () => {
  const monitor = fixture();
  const keys = () => libraryRows(monitor.current().threads, 'all', '', new Map(), strings('zh')).map(r => r.key);
  monitor.show(['a']);
  await tick();
  monitor.reads.get('1')!(running);
  await tick();
  assert.equal(monitor.current(), initial);
  const loading = monitor.load();
  monitor.reads.get('1')!(waiting);
  await tick();
  assert.deepEqual(keys(), ['needsYou', 't:a', 'recent', 't:b']);
  assert.equal(monitor.current().threads[0]?.status, 'waitingAnswer');
  assert.equal(monitor.current().threads[1], initial.threads[1]);
  monitor.list.resolve(initial);
  const loaded = await loading;
  assert.deepEqual(loaded, monitor.current());
  assert.equal(loaded.threads[0]?.projectName, 'Veil');
  assert.equal(loaded.threads[0]?.updatedAtMs, 7);
  monitor.reads.get('1')!(running);
  await tick();
  assert.deepEqual(keys(), ['recent', 't:a', 't:b']);
  monitor.show([]);
});

test('changing visible rows reuses streams, closes late opens and ignores stale pushes', async () => {
  const monitor = fixture();
  monitor.show(['a', 'a']);
  await tick();
  monitor.show(['b', 'a']);
  monitor.show(['a', 'b']);
  monitor.show([]);
  monitor.reads.get('1')!(waiting);
  await tick();
  assert.equal(monitor.current(), initial);
  assert.deepEqual(monitor.opened, ['mac/a', 'mac/a,b']);
  assert.deepEqual(monitor.closed, ['1', '2']);
});

test('a title-only list cannot erase a single-conversation status', async () => {
  const monitor = fixture();
  monitor.show(['a']);
  await tick();
  monitor.reads.get('1')!(waiting);
  await tick();
  monitor.list.resolve({ threads: [{ id: 'a', title: 'Example', status: 'unknownStatus' }], projects: [] });
  assert.equal((await monitor.load()).threads[0]?.status, 'waitingAnswer');
  monitor.show([]);
});

test('visible rows share one channel and still receive independent state updates', async () => {
  const monitor = fixture();
  monitor.show(['b', 'a', 'b']);
  await tick();
  monitor.reads.get('1')!(waiting);
  await tick();
  monitor.show(['a', 'b']);
  monitor.reads.get('1')!({ ...running, id: 'b' });
  await tick();
  assert.deepEqual(monitor.opened, ['mac/a,b']);
  assert.deepEqual(monitor.current().threads.map(row => row.status), ['waitingAnswer', 'running']);
  monitor.show([]);
  assert.deepEqual(monitor.closed, ['1']);
});
