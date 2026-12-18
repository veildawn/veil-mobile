import assert from 'node:assert/strict';
import test from 'node:test';
import { submitMessage } from '../src/submitMessage.ts';
import { draftKey, projectDraftKey, updateDrafts } from '../src/state.ts';
import type { VeilHostTransport, VeilThread } from '../src/transport.ts';

const host = { id: 'host', name: 'Mac', canSend: true, singleThread: false };
const thread = { id: '', projectId: 'project', title: '' };
const route = { instanceId: 'personal', model: 'family/id', driver: 'codex', effort: 'high' };
const requestId = 'request';
const message = { host, thread, text: 'draft', requestId, route, files: [], created: () => {} };

function bridge(overrides: Partial<VeilHostTransport>): VeilHostTransport {
  return {
    contractVersion: 2, validAddress: async () => true, pairConfigured: async () => host,
    forget: async () => {}, listHosts: async () => [host],
    listThreads: async () => [], conversation: async () => ({ messages: [] }),
    send: async () => assert.fail('unexpected send'),
    sendTurn: async () => assert.fail('unexpected upload'), ...overrides,
  } as VeilHostTransport;
}

test('the first acknowledged creation moves the draft, then a send retry reuses the thread and request', async () => {
  const from = projectDraftKey(host.id, thread.projectId);
  const target = draftKey(host.id, 'new');
  let drafts = updateDrafts(new Map(), { type: 'edit', key: from, text: message.text });
  drafts = updateDrafts(drafts, { type: 'send', key: from, requestId, route });
  let createdThread: VeilThread = thread;
  let creations = 0, sends = 0;
  const transport = bridge({
    createThread: async (...args) => {
      creations++;
      assert.deepEqual(args, ['host', 'project', '', 'personal', 'family/id', requestId, 'high']);
      return 'new';
    },
    send: async (...args) => {
      assert.deepEqual(args, ['host', 'new', message.text, requestId]);
      if (++sends === 1) throw new Error('lost reply');
    },
  });
  await assert.rejects(submitMessage(transport, { ...message, created: next => {
    createdThread = next;
    drafts = updateDrafts(drafts, { type: 'created', key: from, target, requestId });
  } }), /lost reply/);
  drafts = updateDrafts(drafts, { type: 'failed', key: target, requestId });
  assert.equal(drafts.has(from), false);
  const retry = drafts.get(target)!;
  assert.equal(retry.status, 'failed');
  assert.equal(retry.text, 'draft');
  assert.equal(retry.route, undefined);
  await submitMessage(transport, { ...message, thread: createdThread, route: retry.route, requestId: retry.requestId! });
  assert.equal(creations, 1);
  assert.equal(sends, 2);
  assert.equal(updateDrafts(drafts, { type: 'sent', key: target, requestId }).size, 0);
});

test('invalid grants or missing models cannot create a thread', async () => {
  let created = false;
  const transport = bridge({ createThread: async () => { created = true; return 'new'; } });
  for (const change of [{ host: { ...host, canSend: false } }, { host: { ...host, singleThread: true } },
    { route: undefined }]) {
    await assert.rejects(submitMessage(transport, { ...message, ...change }), /unavailable/);
  }
  assert.equal(created, false);
});

test('read-only devices cannot submit text or attachments to an existing conversation', async () => {
  let calls = 0;
  const transport = bridge({ send: async () => { calls++; }, sendTurn: async () => { calls++; } });
  const existing = { ...message, thread: { ...thread, id: 'existing' }, host: { ...host, canSend: false } };
  for (const files of [[], [{ name: 'a', type: 'text/plain', base64: 'YQ==' }]]) {
    await assert.rejects(submitMessage(transport, { ...existing, files }), /Send unavailable/);
  }
  assert.equal(calls, 0);
});

test('existing conversations use their saved model and effort for text and attachments', async () => {
  const calls: unknown[][] = [];
  const transport = bridge({
    send: async (...args) => { calls.push(args); },
    sendTurn: async (...args) => { calls.push(args); },
  });
  const existing = { ...message, thread: { ...thread, id: 'existing' } };
  const files = [{ name: 'a', type: 'text/plain', base64: 'YQ==' }];
  await submitMessage(transport, existing);
  await submitMessage(transport, { ...existing, requestId: 'attachment', files });
  assert.deepEqual(calls, [
    ['host', 'existing', 'draft', requestId],
    ['host', 'existing', 'draft', 'attachment', {}, files],
  ]);
});
