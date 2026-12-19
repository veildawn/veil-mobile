import assert from 'node:assert/strict';
import test from 'node:test';
import { activitySummary, noticeText } from '../src/activitySummary.ts';
import { strings } from '../src/copy.ts';
import { blockedReason, readPage, timelineRows } from '../src/timeline.ts';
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
  assert.equal(activitySummary(tool('Read ingest/orders.py'), 1, zh)?.label, '已读取 ingest/orders.py');
  assert.equal(activitySummary(tool('Read ../outside/orders.py'), 1, zh)?.label, '已读取 orders.py');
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

test('compact provider labels remove paths and quote marks, grouping consecutive reads by turn', () => {
  const first = tool('Read ' + '\x60/tmp/Example/report.py\x60');
  const second = tool('Reading \x60tests/test_report.py\x60');
  assert.equal(activitySummary(first, 1, zh)?.label, '已读取 report.py');
  assert.equal(activitySummary(tool('List \x60/tmp/Example/\x60'), 1, zh)?.label, '已浏览目录 Example');
  assert.doesNotMatch(activitySummary(tool('.'), 1, zh)!.label, /\./);
  const rows = timelineRows([first, second, tool('Read third.py', 'ITEM_STATUS_FAILED')]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0]?.activity, [first, second]);
  assert.equal(activitySummary(first, 2, zh)?.label, '已读取 2 个文件');
});

test('test counts and reasoning duration require explicit data', () => {
  const command = activity({ kind: 'ITEM_KIND_COMMAND', command: { command: 'python3', testRun: true, passedTests: 5 } });
  assert.equal(activitySummary(command, 1, zh)?.label, '已运行测试 · 5 项通过');
  assert.equal(timelineRows([command, command]).length, 2);
  assert.equal(activitySummary(activity({ kind: 'ITEM_KIND_REASONING', createdAtMs: '1000', updatedAtMs: '13000' }), 1, zh)?.label,
    '思考 · 12 秒');
  assert.equal(activitySummary(activity({ kind: 'ITEM_KIND_REASONING' }), 1, en), undefined);
});

test('failed test runs are labeled as tests without claiming success', () => {
  const row = activity({ kind: 'ITEM_KIND_COMMAND', status: 'ITEM_STATUS_FAILED',
    command: { command: 'python3', testRun: true, exitCode: 1 } });
  assert.equal(activitySummary(row, 1, zh)?.label, '运行测试');
  assert.equal(activitySummary(row, 1, en)?.label, 'Tests');
});

test('interrupted and signed-out agents show localized advice, cleared when the thread is running', () => {
  const thread = { id: 'a', status: 'THREAD_STATUS_CANNOT_RUN', statusError: { code: 'provider.not_logged_in' } };
  assert.equal(blockedReason(thread, zh), zh.signInOnMac);
  const unavailable = { id: 'a', status: 'THREAD_STATUS_FAILED', statusError: { code: 'provider.model_unavailable' } };
  assert.match(blockedReason(unavailable, zh)!, /换一个模型/);
  assert.equal(blockedReason({ ...unavailable, status: 'THREAD_STATUS_RUNNING' }, zh), undefined);
  assert.equal(blockedReason({ ...thread, status: 'THREAD_STATUS_RUNNING' }, zh), undefined);
  assert.equal(blockedReason({ ...thread, statusError: undefined }, en), en.cannotRun);
  const notice = (code: string) => activity({ kind: 'ITEM_KIND_NOTICE', notice: { code } });
  assert.equal(noticeText(notice('switch.recommended'), zh), zh.switchRecommended);
  assert.equal(noticeText(notice('switch.auto_applied'), en), en.autoSwitched);
  assert.doesNotMatch(noticeText(notice('unknown.provider_code'), zh)!, /provider_code/);
});
