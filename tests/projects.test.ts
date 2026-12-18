import assert from 'node:assert/strict';
import test from 'node:test';
import { strings } from '../src/copy.ts';
import { libraryRows, modelIcon, type LibraryRow } from '../src/projects.ts';
import { compatibleTransport } from '../src/transport.ts';

const labels = strings('zh');
const threads = [
  { id: 'a', projectId: 'p1', projectName: 'Example', title: 'Earlier', updatedAtMs: 2 },
  { id: 'b', projectId: 'p2', projectName: 'Example', title: 'Another', updatedAtMs: 3 },
  { id: 'c', projectId: 'p1', projectName: 'Example', title: 'Latest', updatedAtMs: 4 },
  { id: 'd', title: '' },
];
const keys = (rows: LibraryRow[]) => rows.map(row => row.key);
const browse = (...expanded: [string, boolean][]) =>
  libraryRows(threads, 'all', '', new Map(expanded), labels);

test('recent comes first, with distinct same-name projects and no repeated conversations', () => {
  assert.deepEqual(keys(browse()), ['recent', 't:c', 't:b', 't:a', 't:d', 'projects', 'p:p1', 'p:p2']);
  assert.deepEqual(browse().flatMap(row => row.kind === 'project' ? row.count : []), [2, 1]);
  assert.deepEqual(keys(browse(['p:p1', true])), ['recent', 't:b', 't:d', 'projects', 'p:p1', 't:c', 't:a', 'p:p2']);
  assert.deepEqual(keys(browse(['p:p1', true], ['projects', false])), ['recent', 't:c', 't:b', 't:a', 't:d', 'projects']);
  assert.equal(threads[0]?.id, 'a');
});

test('search matches names, titles and localized fallback labels across collapsed groups', () => {
  const search = (query: string) => keys(libraryRows(threads, 'all', query, new Map(), labels));
  assert.deepEqual(search(' EXAMPLE '), ['t:c', 't:b', 't:a']);
  assert.deepEqual(search('latest'), ['t:c']);
  assert.deepEqual(search(labels.untitled), ['t:d']);
  assert.deepEqual(search(labels.ungrouped), ['t:d']);
  assert.deepEqual(search('absent'), []);
});

test('attention, pinning, delegates, lifecycle and filters follow the Mac sidebar', () => {
  const data = [
    { id: 'a', title: 'A', needsYou: true, status: 'waiting' },
    { id: 'b', title: 'B', pinned: true, pending: 2 },
    { id: 'c', title: 'C', delegated: true, status: 'queued' },
    { id: 'd', title: 'D', pinned: true, delegated: true },
    { id: 'e', title: 'E', lifecycle: 'archived', pending: 1 },
    { id: 'f', title: 'F', updatedAtMs: 10, status: 'running' },
  ] as const;
  const rows = libraryRows(data, 'all', '', new Map([['closed', true]]), labels);
  assert.deepEqual(keys(rows), ['needsYou', 't:b', 't:a', 'recent', 't:d', 't:f', 'closed', 't:e']);
  assert.deepEqual(keys(libraryRows(data, 'running', '', new Map(), labels)), ['t:f', 't:c', 't:a']);
  assert.deepEqual(keys(libraryRows(data, 'needsYou', '', new Map(), labels)), ['t:b', 't:a']);
  assert.deepEqual(keys(libraryRows(data, 'all', 'C', new Map(), labels)), ['t:c']);
});

test('duplicate titles show their project while legacy lists work without any metadata', () => {
  const rows = libraryRows(threads.map(t => ({ ...t, title: 'Shared' })), 'all', '', new Map(), labels);
  assert.deepEqual(rows.flatMap(row => row.kind === 'thread' ? row.subtitle : []),
    ['Example', 'Example', 'Example', labels.ungrouped]);
  assert.deepEqual(keys(libraryRows([{ id: 'old', title: 'Earlier' }], 'all', '', new Map(), labels)),
    ['recent', 't:old']);
});

test('recent preview expands in order and never truncates search results', () => {
  const data = Array.from({ length: 8 }, (_, i) => ({ ...threads[0]!, id: String(i), updatedAtMs: i }));
  const count = (query: string, more = false) =>
    libraryRows(data, 'all', query, new Map([['more', more]]), labels).filter(r => r.kind === 'thread').length;
  assert.equal(count(''), 5);
  assert.equal(count('', true), 8);
  assert.equal(count('earlier'), 8);
});

test('use hardware family before custom host names and support old pairing records', () => {
  assert.equal(modelIcon({ id: '1', name: 'Office', model: 'Mac Studio' }), 'studio');
  assert.equal(modelIcon({ id: '2', name: 'Home MacBook Air' }), 'air');
  assert.equal(modelIcon({ id: '3', name: 'mac-mini' }), 'mini');
  assert.equal(modelIcon({ id: '4', name: 'Office' }), 'unknown');
});

test('configured pairing needs both validation and the route-aware native method', () => {
  const stub = async () => {};
  const current = { contractVersion: 2, listHosts: stub, forget: stub, listThreads: stub,
    conversation: stub, send: stub, validAddress: stub, pairConfigured: stub };
  assert.equal(compatibleTransport(current), current);
  assert.equal(compatibleTransport({ ...current, validAddress: undefined }), null);
  assert.equal(compatibleTransport({ ...current, pairConfigured: undefined, pair: stub }), null);
});

test('projects authorized for creation stay visible before the first conversation exists', () => {
  const projects = [{ id: 'empty', name: 'New project' }];
  const rows = libraryRows([], 'all', '', new Map([['p:empty', true]]), labels, projects);
  assert.deepEqual(keys(rows), ['projects', 'p:empty', 'empty:empty']);
  assert.equal(rows[1]?.kind === 'project' && rows[1].count, 0);
});

test('creation comes first in each open, writable project and is absent in flat results', () => {
  const open = new Map([['p:p1', true], ['p:zero', true]]);
  const projects = [{ id: 'zero', name: 'Empty' }];
  const list = (allowed: boolean, query = '') =>
    libraryRows(threads, 'all', query, open, labels, projects, allowed);
  const rows = list(true);
  const project = rows.findIndex(row => row.key === 'p:p1');
  assert.deepEqual(keys(rows.slice(project, project + 4)), ['p:p1', 'new:p1', 't:c', 't:a']);
  assert.deepEqual(rows[project + 1], { kind: 'create', key: 'new:p1', project: { id: 'p1', name: 'Example' } });
  const empty = rows.findIndex(row => row.key === 'p:zero');
  assert.deepEqual(keys(rows.slice(empty, empty + 3)), ['p:zero', 'new:zero', 'empty:zero']);
  assert.ok(!keys(rows).includes('new:p2'));
  assert.ok(!list(false).some(row => row.kind === 'create'));
  assert.ok(!list(true, 'Example').some(row => row.kind === 'create'));
});

test('recent header can reveal the full list when a legacy host omits project metadata', () => {
  const data = Array.from({ length: 6 }, (_, i) => ({ ...threads[0]!, id: String(i) }));
  const rows = libraryRows(data, 'all', '', new Map(), labels);
  assert.ok(rows[0]?.kind === 'section' && rows[0].key === 'recent' && rows[0].more);
  assert.equal(rows.filter(row => row.kind === 'thread').length, 5);
});
