import assert from 'node:assert/strict';
import test from 'node:test';
import { draftKey, updateDrafts } from '../src/state.ts';

const key = draftKey('mac', 'one');
const other = draftKey('mac', 'two');
const remote = draftKey('mac-2', 'one');
const initial = [key, other, remote].reduce((state, key) =>
  updateDrafts(state, { type: 'edit', key, text: 'Hello' }), new Map());
const sending = updateDrafts(initial, { type: 'send', key, requestId: 'request' });

test('late acknowledgement clears only the matching conversation and request', () => {
  assert.equal(updateDrafts(sending, { type: 'sent', key, requestId: 'old' }), sending);
  const result = updateDrafts(sending, { type: 'sent', key, requestId: 'request' });
  assert.deepEqual([...result.keys()], [other, remote]);
  assert.equal(sending.get(key)?.status, 'sending');
});

test('unchanged retries keep their request ID until the message changes', () => {
  const failed = updateDrafts(sending, { type: 'failed', key, requestId: 'request' });
  const retry = updateDrafts(failed, { type: 'edit', key, text: ' Hello ' });
  assert.equal(retry.get(key)?.requestId, 'request');
  assert.equal(retry.get(key)?.status, 'failed');
  const edited = updateDrafts(retry, { type: 'edit', key, text: 'Hello again' });
  assert.deepEqual(edited.get(key), { text: 'Hello again', status: 'editing' });
  assert.equal(updateDrafts(edited, { type: 'edit', key, text: '' }).has(key), false);
});

test('forgetting a Mac removes its drafts even if a send later fails', () => {
  const forgotten = updateDrafts(sending, { type: 'forget', hostId: 'mac' });
  assert.deepEqual([...forgotten.keys()], [remote]);
  assert.equal(updateDrafts(forgotten, { type: 'failed', key, requestId: 'request' }), forgotten);
});

test('an unconfirmed send retains its single-turn model for an idempotent retry', () => {
  const route = { instanceId: 'example', model: 'sample' };
  const queued = updateDrafts(initial, { type: 'send', key, requestId: 'one', route });
  const failed = updateDrafts(queued, { type: 'failed', key, requestId: 'one' });
  assert.deepEqual(failed.get(key)?.route, route);
  assert.equal(updateDrafts(failed, { type: 'edit', key, text: 'Different' }).get(key)?.route, undefined);
});
