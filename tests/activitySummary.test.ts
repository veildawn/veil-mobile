import assert from 'node:assert/strict';
import test from 'node:test';
import { activitySummary } from '../src/activitySummary.ts';
import { strings } from '../src/copy.ts';
import { readPage, timelineRows } from '../src/timeline.ts';
import type { VPItem } from '../src/transport.ts';

const zh = strings('zh');
const en = strings('en');
function activity(item: Partial<VPItem>) {
  const row = { threadId: 't', turnId: 'one', id: '1', status: 'ITEM_STATUS_COMPLETED', ...item };
  return readPage({ items: [row] }, 't').messages[0]!;
}
function tool(tool: string, status = 'ITEM_STATUS_COMPLETED') {
  return activity({ kind: 'ITEM_KIND_TOOL_CALL', toolCall: { tool }, status });
}

test('summarize only the data supplied by the mobile host', () => {
  assert.deepEqual(activitySummary(tool('Read'), 2, zh), { icon: 'book', label: '已读取文件 2 次' });
  assert.deepEqual(activitySummary(tool('read_file'), 1, en), { icon: 'book', label: 'Read a file' });
  assert.equal(activitySummary(tool('Reading /Users/person/project/notes.md'), 1, zh)?.label, '已读取 notes.md');
  assert.equal(activitySummary(tool('Grep'), 1, zh)?.label, '已搜索代码');
  assert.equal(activitySummary(tool('Searching for foo.*bar'), 1, zh)?.label, '已搜索代码 foo.*bar');
  assert.equal(activitySummary(tool('Glob'), 1, zh)?.label, '已查找文件');
  assert.equal(activitySummary(tool('custom_tool'), 1, zh), undefined);
  assert.equal(activitySummary(activity({ kind: 'ITEM_KIND_TOOL_CALL',
    toolCall: { tool: 'Read', subagent: { name: 'Child' } } }), 1, zh), undefined);
});

test('running and unsuccessful actions never claim completion', () => {
  assert.equal(activitySummary(tool('Read', 'ITEM_STATUS_IN_PROGRESS'), 1, zh)?.label, '正在读取文件');
  for (const status of ['ITEM_STATUS_FAILED', 'ITEM_STATUS_INTERRUPTED', 'ITEM_STATUS_DECLINED']) {
    assert.equal(activitySummary(tool('Read', status), 1, zh)?.label, '读取文件');
    assert.equal(activitySummary(activity({ kind: 'ITEM_KIND_COMMAND', command: { command: 'cd' }, status }), 1, zh)?.label, 'cd');
  }
  assert.equal(activitySummary(activity({ kind: 'ITEM_KIND_WEB_SEARCH', text: 'expo' }), 1, zh)?.label, '已搜索网页 expo');
  assert.equal(activitySummary(activity({ kind: 'ITEM_KIND_FILE_CHANGE', fileChanges: [{ path: 'App.tsx' }] }), 1, zh)?.label,
    '已修改文件 App.tsx');
});

test('only identical consecutive command summaries share a row, retaining every output ID and no elapsed time', () => {
  const messages = ['cd', 'cd', 'rg', 'pwd'].map((command, i) => activity({ id: String(i),
    kind: 'ITEM_KIND_COMMAND', command: { command, durationMs: '4242' } }));
  const rows = timelineRows(messages);
  assert.deepEqual(rows.map(r => r.activity?.map(m => m.id)), [['0', '1'], ['2'], ['3']]);
  assert.deepEqual(activitySummary(rows[0]!, 2, zh), { icon: 'terminal', label: '已运行 cd 2 次' });
  assert.deepEqual(activitySummary(rows[1]!, 1, en), { icon: 'search', label: 'Ran rg' });
  assert.equal(activitySummary(rows[2]!, 1, zh)?.label, '已运行 pwd');
});
