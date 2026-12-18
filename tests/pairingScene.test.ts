import assert from 'node:assert/strict';
import test from 'node:test';
import { pairingScene } from '../src/pairing.ts';

const entry = { busy: false, manual: false, advanced: false, fingerprint: 'a2d9b7e901' };

test('a preloaded fingerprint does not imply a pending pairing request', () => {
  assert.equal(pairingScene(entry), 'scan');
  assert.equal(pairingScene({ ...entry, advanced: true }), 'router');
  assert.equal(pairingScene({ ...entry, advanced: true, manual: true }), 'code');
});

test('the waiting screen distinguishes reading, missing and available fingerprints', () => {
  const pending = { ...entry, busy: true, manual: true };
  assert.equal(pairingScene({ ...pending, fingerprint: undefined }), 'inspect');
  assert.equal(pairingScene({ ...pending, fingerprint: null }), 'problem');
  assert.equal(pairingScene(pending), 'approval');
});

test('code recognition in preview mode is distinct from Mac approval', () => {
  assert.equal(pairingScene({ ...entry, notice: 'info' }), 'invitation');
  assert.equal(pairingScene({ ...entry, manual: true, notice: 'error' }), 'problem');
});
