import assert from 'node:assert/strict';
import test from 'node:test';
import { strings } from '../src/copy.ts';
import { hostDetail, hostMonitor } from '../src/hostStatus.ts';
import type { HostStatus } from '../src/transport.ts';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

function fixture() {
  const started: string[] = [], closed: string[] = [];
  const reads = new Map<string, (status: HostStatus) => void>();
  const monitor = hostMonitor({
    async startRelayPresence() { return ''; },
    nextRelayPresence: () => new Promise<never>(() => {}),
    async startHostStatus(host) {
      started.push(host);
      return String(started.length);
    },
    nextHostStatus: id => new Promise(resolve => reads.set(id, resolve)),
    async endThread(id) { closed.push(id); },
  });
  return { monitor: { ...monitor, show: (ids: string[]) => monitor.show(ids.map(id => ({ id, mode: 'direct' }))) }, started, closed, reads };
}

test('only the send flag selects the access label', () => {
  const mac = { id: 'a', name: 'A', canSend: true, singleThread: false };
  const zh = strings('zh');
  assert.equal(hostDetail(mac, 'unknown', zh), '可发消息、派任务');
  assert.equal(hostDetail({ ...mac, canSend: false }, 'unknown', zh), '只读');
});

test('neither a configured route nor the last successful route is evidence of being online', () => {
  const mac = { id: 'a', name: 'A', mode: 'automatic', canSend: false, singleThread: false } as const;
  const zh = strings('zh');
  assert.equal(hostDetail(mac, 'unknown', zh), zh.readAccess);
  assert.equal(hostDetail(mac, 'offline', zh), '离线 · ' + zh.readAccess);
  assert.equal(hostDetail(mac, 'direct', zh), '在线 · 直连 · ' + zh.readAccess);
  assert.match(hostDetail(mac, 'relay', strings('en')), /^Online · Relay · /);
});

test('live path changes, disconnects and reconnects only notify the affected row', async () => {
  const { monitor, reads, started, closed } = fixture();
  const states: HostStatus[] = [];
  const unsubscribe = monitor.subscribe('a', () => states.push(monitor.get('a')));
  monitor.show(['a', 'b']);
  await tick();
  reads.get('2')!('direct');
  for (const state of ['relay', 'direct', 'relay', 'offline'] as const) {
    reads.get('1')!(state);
    await tick();
  }
  assert.deepEqual(states, ['checking', 'relay', 'direct', 'relay', 'offline']);
  assert.equal(monitor.get('b'), 'direct');
  monitor.retry();
  await tick();
  reads.get('3')!('direct');
  await tick();
  assert.deepEqual(started, ['a', 'b', 'a']);
  assert.equal(monitor.get('a'), 'direct');
  unsubscribe();
  monitor.show([]);
  assert.deepEqual(closed, ['1', '3', '2']);
});

test('only visible Macs connect, handshakes are bounded and scrolling drops queued work', async () => {
  const { monitor, reads, started, closed } = fixture();
  const hosts = Array.from({ length: 10000 }, (_, i) => String(i));
  monitor.show(hosts.slice(0, 14));
  await tick();
  assert.deepEqual(started, hosts.slice(0, 6));
  reads.get('1')!('relay');
  await tick();
  assert.equal(started.length, 7);
  monitor.show(hosts.slice(-4));
  assert.equal(closed.length, 7);
  for (let i = 1; i <= 7; i++) reads.get(String(i))!('offline');
  await tick();
  assert.deepEqual(started.slice(7), hosts.slice(-4));
  monitor.show([]);
  assert.equal(closed.length, 11);
});

test('returning to a row ignores the old stream, even if its reply arrives after a new one', async () => {
  const { monitor, reads, closed } = fixture();
  monitor.show(['a']);
  await tick();
  monitor.show([]);
  monitor.show(['a']);
  await tick();
  reads.get('2')!('direct');
  reads.get('1')!('offline');
  await tick();
  assert.equal(monitor.get('a'), 'direct');
  monitor.show(['b']);
  monitor.show([]);
  await tick();
  assert.deepEqual(closed, ['1', '2', '3']);
});

test('offline retries wait behind Macs that have never had a connection slot', async () => {
  const { monitor, started, reads } = fixture();
  const ids = Array.from({ length: 18 }, (_, i) => String(i));
  monitor.show(ids);
  await tick();
  for (let i = 1; i <= 12; i++) {
    reads.get(String(i))!('offline');
    await tick();
    monitor.retry();
  }
  assert.deepEqual(started, ids);
  monitor.show([]);
});

type Snapshot = Record<string, 'relay' | 'offline' | 'probe'>;
const relayHost = (id: string, address = 'https://one.example/') => ({ id, address, mode: 'automatic' as const });

function relayFixture() {
  const started: string[][] = [], peers: string[] = [], closed: string[] = [];
  const reads = new Map<string, (snapshot: Snapshot) => void>();
  const monitor = hostMonitor({
    async startRelayPresence(ids) {
      started.push(ids);
      return String(started.length);
    },
    nextRelayPresence: id => new Promise(resolve => reads.set(id, resolve)),
    async startHostStatus(host) {
      peers.push(host);
      return 'peer';
    },
    nextHostStatus: () => new Promise(() => {}),
    async endThread(id) { closed.push(id); },
  });
  return { monitor, started, reads, peers, closed };
}

test('visible Macs share one presence stream per relay, only local candidates open a peer connection', async () => {
  const { monitor, started, reads, peers, closed } = relayFixture();
  const rows = [relayHost('a'), relayHost('b'), relayHost('c', 'https://two.example/')];
  monitor.show(rows);
  await tick();
  monitor.show([rows[1]!, rows[0]!, rows[2]!]);
  assert.deepEqual(started, [['a', 'b'], ['c']]);
  reads.get('1')!({ a: 'relay', b: 'offline' });
  reads.get('2')!({ c: 'probe' });
  await tick();
  assert.deepEqual(peers, ['c']);
  assert.equal(monitor.get('a'), 'relay');
  assert.equal(monitor.get('b'), 'offline');
  reads.get('1')!({ b: 'relay' });
  await tick();
  assert.equal(monitor.get('a'), 'unknown');
  assert.equal(monitor.get('b'), 'relay');
  assert.deepEqual(peers, ['c']);
  monitor.show([]);
  assert.deepEqual(closed.sort(), ['1','2','peer']);
});

test('missing or ended relay feeds hide status and never fall back to old route metadata', async () => {
  const row = { ...relayHost('a'), name: 'A', canSend: false, singleThread: false };
  const { monitor, reads, peers } = relayFixture();
  const zh = strings('zh');
  monitor.show([row]);
  await tick();
  assert.equal(hostDetail(row, monitor.get('a'), zh), zh.readAccess);
  reads.get('1')!({ a: 'relay' });
  await tick();
  reads.get('1')!({});
  await tick();
  assert.equal(hostDetail(row, monitor.get('a'), zh), zh.readAccess);
  assert.deepEqual(peers, []);
  monitor.show([]);
});

test('relay payloads are bounded and stale snapshots after scrolling are ignored', async () => {
  const { monitor, started, reads } = relayFixture();
  monitor.show(Array.from({ length: 100 }, (_, i) => relayHost(String(i))));
  await tick();
  assert.deepEqual(started.map(ids => ids.length), [48, 48, 4]);
  monitor.show([relayHost('0')]);
  await tick();
  reads.get('4')!({ '0': 'offline' });
  reads.get('1')!({ '0': 'relay' });
  await tick();
  assert.equal(monitor.get('0'), 'offline');
  monitor.show([]);
});
