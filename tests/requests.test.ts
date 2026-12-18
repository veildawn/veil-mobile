import assert from 'node:assert/strict';
import test from 'node:test';
import { choices, decisionFor, initialAnswer, reviewText, selectAnswer, type RuntimeRequest } from '../src/requests.ts';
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
