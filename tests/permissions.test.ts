import assert from 'node:assert/strict';
import test from 'node:test';
import { permissionOptions } from '../src/modelCatalog.ts';
import { strings } from '../src/copy.ts';

const copy = strings('zh');
const supervised = 'RUNTIME_MODE_SUPERVISED';
const auto = 'RUNTIME_MODE_AUTO';
test('the mode menu uses the active provider’s order, support and Codex descriptions', () => {
  const options = permissionOptions({ id: 'one', driver: 'codex', capabilities: {
    permissionModes: [auto, supervised, 'UNKNOWN'],
    modeSupport: [
      { mode: auto, nativeId: 'approvalPolicy=on-request; sandbox=workspace-write' },
      { mode: supervised, nativeId: 'approvalPolicy=untrusted; sandbox=read-only' },
    ],
  } }, copy);
  assert.deepEqual(options.rows.map(r => [r.label, r.detail]), [[copy.autoMode, copy.reviewMode], [copy.supervisedMode, copy.readOnlyMode]]);
  assert.equal(options.notice, false);
});
test('native labels and supervised warnings match the Mac for non-Codex agents', () => {
  const options = permissionOptions({ id: 'two', driver: 'other', capabilities: {
    permissionModes: [supervised], modeSupport: [{ mode: supervised, nativeId: 'edit', nativeName: 'Ask before running tools' }],
  } }, copy);
  assert.equal(options.notice, true);
  assert.equal(options.rows[0]?.detail, 'Ask before running tools');
  assert.equal(permissionOptions({ id: 'empty', driver: 'offline' }, copy).rows.length, 0);
});
