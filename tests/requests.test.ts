import assert from 'node:assert/strict';
import test from 'node:test';
import { strings } from '../src/copy.ts';
import { hasLineCounts, patchLines } from '../src/patchLines.ts';
import { approvalDetails, choiceDetail, choiceLabel, choices, decisionFor, initialAnswer, reviewText, selectAnswer, type RuntimeRequest } from '../src/requests.ts';
import { applyUpdate } from '../src/timeline.ts';

const question: RuntimeRequest = {
  id: 'one', kind: 'REQUEST_KIND_QUESTION', status: 'REQUEST_STATUS_OPEN', presentThreadId: 'a',
  questions: [{ id: 'q', text: 'Which?', options: [{ label: 'A' }, { label: 'B' }], allowOther: true }],
};
const approval: RuntimeRequest = {
  id: 'two', kind: 'REQUEST_KIND_COMMAND_APPROVAL', status: 'REQUEST_STATUS_OPEN', presentThreadId: 'a',
  options: [{ kind: 'DECISION_KIND_ACCEPT_FOR_SESSION', id: 'session' }, { kind: 'DECISION_KIND_DECLINE', id: 'no' }],
};

test('snapshot and request-only deltas maintain the open queue of the presenting conversation', () => {
  const snapshot = { thread: { id: 'a' }, requests: [question, { ...approval, presentThreadId: 'other' }] };
  let page = applyUpdate({ messages: [] }, { snapshot }, 'a');
  assert.deepEqual(page.requests, [question]);
  page = applyUpdate(page, { delta: { requests: [question, approval] } }, 'a');
  assert.deepEqual(page.requests, [question, approval]);
  page = applyUpdate(page, { delta: { requests: [{ ...question, status: 'REQUEST_STATUS_RESOLVED' }] } }, 'a');
  assert.deepEqual(page.requests, [approval]);
  page = applyUpdate(page, { delta: { requests: [{ ...approval, status: 'REQUEST_STATUS_CANCELLED' }] } }, 'a');
  assert.deepEqual(page.requests, []);
  page = applyUpdate(page, { snapshot }, 'a');
  page = applyUpdate(page, { snapshot: { thread: { id: 'a' } } }, 'a');
  assert.deepEqual(page.requests, []);
});

test('multiple questions require complete answers, including custom choices and protected text', () => {
  const single = question.questions![0]!;
  const multi = { ...single, id: 'multi', multiSelect: true };
  const secret = { id: 'secret', secret: true, prefill: 'ignored' };
  const request = { ...question, questions: [single, multi, secret] };
  const answer = choices(request)[0]!;
  const drafts = new Map([
    ['q', selectAnswer(single, { selected: ['A'], text: 'other' }, 'B')],
    ['multi', selectAnswer(multi, { selected: ['A'], text: ' C ' }, 'B')],
    ['secret', initialAnswer(secret)],
  ]);
  assert.equal(decisionFor(request, answer, drafts, ''), undefined);
  drafts.set('secret', { selected: [], text: ' example ' });
  const result = decisionFor(request, answer, drafts, 'never send with answer');
  assert.equal(result?.feedback, undefined);
  assert.deepEqual(result?.answers, [
    { questionId: 'q', values: ['B'] }, { questionId: 'multi', values: ['A', 'B', 'C'] },
    { questionId: 'secret', values: [' example '] },
  ]);
});

test('unknown requests have no default approval and direction overrides are visible', () => {
  assert.deepEqual(choices({ ...approval, kind: 'REQUEST_KIND_UNKNOWN' }), []);
  assert.equal(reviewText('first\nsecond\u202E'), 'first\nsecond⟦U+202E⟧');
});

test('approval options retain native IDs and only decline sends feedback', () => {
  const options = choices(approval);
  assert.deepEqual(options, approval.options);
  assert.deepEqual(decisionFor(approval, options[0]!, new Map(), 'note'),
    { kind: 'DECISION_KIND_ACCEPT_FOR_SESSION', optionId: 'session' });
  assert.deepEqual(decisionFor(approval, options[1]!, new Map(), ' note '),
    { kind: 'DECISION_KIND_DECLINE', optionId: 'no', feedback: 'note' });
});

test('Devin project and global approvals are distinct from session grants', () => {
  const zh = strings('zh');
  for (const [id, label, expected] of [
    ['allow_session', 'Yes, allow `python3` commands (this session)', zh.allowSession],
    ['allow_always', 'Yes, always allow `python3` commands in `example`', zh.allowThisProject],
    ['allow_always_global', 'Yes, always allow `python3` commands in all projects', zh.allowAllProjects],
    ['allow_always', 'Yes, allow edits in /example and memory for this session', zh.allowSession],
  ] as const) {
    const option = { ...approval.options![0]!, id, label };
    assert.equal(choiceLabel(option, approval, zh), expected);
    assert.equal(decisionFor(approval, option, new Map(), '')?.optionId, id);
  }
});

test('one-time approval comes first, unknown provider scopes are preserved and IDs stay intact', () => {
  const ordered = choices({ ...approval, options: [...approval.options!, { kind: 'DECISION_KIND_ACCEPT', id: 'once' }] });
  assert.deepEqual(ordered.map(o => o.id), ['once', 'session', 'no']);
  assert.equal(choiceDetail({ ...ordered[1]!, label: "Yes, and don't ask again for bash commands" }, strings('zh')),
    '本次会话的所有 Shell 命令');
  assert.equal(choiceDetail({ ...ordered[0]!, label: 'Allow extra access' }, strings('zh')), 'Allow extra access');
});

test('file review keeps proposed lines separate from checkpoint changes and escapes invisible controls', () => {
  const file = { patch: '-a\r\n+b\u202E', turnFile: { hunks: [{ oldStart: 1, newStart: 1,
    lines: [{ kind: 'DIFF_LINE_KIND_REMOVED', text: 'a' }, { kind: 'DIFF_LINE_KIND_ADDED', text: 'c' }] }] } };
  assert.deepEqual(patchLines(file, false), ['-a', '+b⟦U+202E⟧']);
  assert.deepEqual(patchLines(file, true), ['@@ −1 +1 @@', '-a', '+c']);
  assert.deepEqual(patchLines({}, true), []);
});

test('approval details keep distinct scopes and descriptions, but only show each command or path once', () => {
  const command = 'python3 -m unittest';
  assert.deepEqual(approvalDetails({ command, paths: [command, 'python3 *'], reason: command }),
    { paths: ['python3 *'], reason: undefined });
  const path = '/example/prices.py';
  assert.deepEqual(approvalDetails({ paths: [path, path, 'src/prices.py'], reason: path }),
    { paths: [path, 'src/prices.py'], reason: undefined });
  assert.equal(approvalDetails({ paths: [path], reason: 'Update prices' }).reason, 'Update prices');
});

test('compact only redundant OpenCode headers and omit unavailable line counts', () => {
  const header = 'Index: /example/a.py\n===\n--- /example/a.py\n+++ /example/a.py\n';
  const body = '@@ -1 +1 @@\n--- a\n+++ b';
  assert.deepEqual(patchLines({ path: 'a.py', patch: header + body }, false), body.split('\n'));
  const rename = header.replace('+++ /example/a.py', '+++ /example/b.py') + body;
  assert.equal(patchLines({ path: 'a.py', patch: rename }, false).join('\n'), rename);
  assert.equal(hasLineCounts({}), false);
  assert.equal(hasLineCounts({ additions: 0, deletions: 0 }), false);
  assert.equal(hasLineCounts({ deletions: 1 }), true);
});
