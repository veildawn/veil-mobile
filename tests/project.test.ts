import assert from 'node:assert/strict';
import test from 'node:test';
import { maxPairingCharacters, pairingRoute, readPairingText } from '../src/pairing.ts';
import { mergeById, parentScreen, sameScreen, type Screen } from '../src/state.ts';
import { compatibleTransport, type VeilHostTransport } from '../src/transport.ts';

test('pairing input remains opaque; surrounding clipboard whitespace is stripped', () => {
  assert.deepEqual(readPairingText('  VEIL-Ficture-AbC31  \n'), { ok: true, code: 'VEIL-Ficture-AbC31' });
});

test('pairing input rejects empty, overlong, injected line breaks and hidden control characters', () => {
  assert.deepEqual(readPairingText('  \n  '), { ok: false, reason: 'empty' });
  assert.deepEqual(readPairingText('a'.repeat(maxPairingCharacters + 1)), { ok: false, reason: 'invalid' });
  assert.deepEqual(readPairingText('first\nsecond'), { ok: false, reason: 'invalid' });
  assert.deepEqual(readPairingText('first\u202Esecond'), { ok: false, reason: 'invalid' });
});

test('missing, malformed or incompatible bridges are not presented as connections', () => {
  const stub = async (): Promise<never> => { throw new Error('not called'); };
  const full: VeilHostTransport = {
    contractVersion: 1,
    listHosts: stub,
    pair: stub,
    forget: stub,
    listThreads: stub,
    conversation: stub,
    send: stub,
  };
  assert.equal(compatibleTransport(null), null);
  assert.equal(compatibleTransport({ contractVersion: 1 }), null);
  assert.equal(compatibleTransport({ ...full, contractVersion: 2 }), null);
  assert.equal(compatibleTransport(full), full);
});

test('conversation route identity includes host and message pagination does not duplicate IDs', () => {
  const screen: Screen = {
    kind: 'conversation', host: { id: 'host-a', name: 'Fixture Mac' },
    thread: { id: 'thread-1', title: 'Fixture' },
  };
  assert.equal(sameScreen(screen, { ...screen, host: { ...screen.host, id: 'host-b' } }), false);
  assert.deepEqual(parentScreen(screen), { kind: 'threads', host: screen.host });
  assert.deepEqual(mergeById(
    [{ id: '1', text: 'older' }, { id: '2', text: 'stale' }],
    [{ id: '2', text: 'current' }, { id: '3', text: 'new' }],
  ), [{ id: '1', text: 'older' }, { id: '2', text: 'current' }, { id: '3', text: 'new' }]);
});

test('pairing is automatic unless a direct socket or a relay origin was explicitly entered', () => {
  assert.deepEqual(pairingRoute('  '), { mode: 'automatic', address: '' });
  assert.deepEqual(pairingRoute(' [2001:db8::1]:1234 '), { mode: 'direct', address: '[2001:db8::1]:1234' });
  assert.deepEqual(pairingRoute('https://relay.example.com'), { mode: 'relay', address: 'https://relay.example.com' });
});
