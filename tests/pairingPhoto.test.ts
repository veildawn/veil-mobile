import assert from 'node:assert/strict';
import test from 'node:test';
import { maxPairingCharacters, readPairingQR } from '../src/pairing.ts';

const code = 'veilpair1:TestPhoto_123';

test('one distinct Veil QR is accepted even with irrelevant codes or duplicate detections', () => {
  assert.deepEqual(readPairingQR([{ data: code }]), { code });
  assert.deepEqual(readPairingQR([{ data: 'https://example.org' }, { data: code }, { data: code }]), { code });
});

test('a photo with two distinct pairing codes requires disambiguation', () => {
  assert.deepEqual(readPairingQR([{ data: code }, { data: 'veilpair1:Another-Test' }]), { error: 'multipleCodes' });
});

test('empty photos, non-text QR, unsupported payloads and oversized codes cannot initiate pairing', () => {
  assert.deepEqual(readPairingQR([]), { error: 'missingCode' });
  assert.deepEqual(readPairingQR([{}, ...['', 'veilpair1:', 'https://example.org', 'veilpair1:bad+',
    ' ' + code, code + '\n', code + 'x'.repeat(maxPairingCharacters)].map(data => ({ data }))]),
    { error: 'missingCode' });
});
