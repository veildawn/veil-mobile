import assert from 'node:assert/strict';
import test from 'node:test';
import { strings } from '../src/copy.ts';
import { agentLabel, choicesFor, conversationModels, matches, planLabel, selectRoute, type Provider } from '../src/modelCatalog.ts';

const mode = 'RUNTIME_MODE_SUPERVISED';
const capabilities = { permissionModes: [mode] };
const providers: Provider[] = [
  { id: 'a', driver: 'codex', capabilities, models: [{ id: 'shared', isDefault: true }, { id: 'small' }] },
  { id: 'b', driver: 'claude', capabilities, models: [{ id: 'shared', displayName: 'Shared' }] },
  { id: 'c', driver: 'claude', capabilities },
  { id: 'd', driver: 'other', capabilities: { permissionModes: ['RUNTIME_MODE_AUTO'] } },
  { id: 'e', driver: 'offline', models: [{ id: 'unavailable' }] },
];
const selection = { instanceId: 'a' };

test('a pending model belongs to an agent even when its ID matches the current default', () => {
  const chosen = { instanceId: 'b', model: 'shared' };
  const groups = conversationModels(providers, selection, true, mode, chosen);
  assert.deepEqual(groups.map(g => g.provider.id), ['a', 'b', 'c']);
  const rows = groups.flatMap(g => g.rows);
  assert.deepEqual(rows.filter(r => r.isCurrent).map(r => r.route.instanceId), ['a']);
  assert.deepEqual(rows.filter(r => r.selected).map(r => r.route), [{ ...chosen, driver: 'claude', displayName: 'Shared' }]);
  assert.equal(agentLabel(providers[1]!, providers), 'claude · b');
  assert.equal(agentLabel(providers[2]!, providers), 'claude · c');
});

test('agents without a catalog accept the empty default ID when the host allows it', () => {
  const groups = conversationModels(providers, selection, true, mode, { instanceId: 'c', model: '' });
  const [selected] = groups.flatMap(g => g.rows).filter(r => r.selected);
  assert.equal(selected?.route.instanceId, 'c');
  assert.equal(selected?.route.model, '');
  assert.equal(selected?.isCurrent, false);
});

test('read-only, locked and older conversations never offer another agent', () => {
  const current = { instanceId: 'a', model: 'retired' };
  const locked = conversationModels(providers, current, false, mode);
  assert.deepEqual(locked.flatMap(g => g.rows.map(r => r.route.model)), ['retired']);
  const legacy = conversationModels(providers, current, true);
  assert.deepEqual(legacy.map(g => g.provider.id), ['a']);
  assert.deepEqual(legacy[0]?.rows.map(r => r.route.model), ['retired', 'shared', 'small']);
});

test('switching away remains possible when the selected provider is unavailable', () => {
  const groups = conversationModels(providers, { instanceId: 'e', model: 'old' }, true, mode);
  assert.equal(groups.find(g => g.provider.id === 'e')?.rows.length, 1);
  assert.ok(groups.some(g => g.provider.id === 'b'));
});

test('group accounts by supplier and keep identical model IDs separate across accounts', () => {
  const model = { id: 'shared', providerId: 'alpha', providerName: 'Alpha' };
  const a = choicesFor(providers[1]!, [model, { ...model, id: 'other', providerId: 'beta' }]);
  const [b] = choicesFor(providers[2]!, [model]);
  assert.equal(a[0]!.supplier, b!.supplier);
  assert.notEqual(a[0]!.supplier, a[1]!.supplier);
  assert.equal(matches(a[0]!, selectRoute(b!)), false);
  assert.equal(matches(b!, selectRoute(b!)), true);
});

test('aliases only get an ID suffix when needed, extending beyond a shared ending', () => {
  const peers = ['one-123456', 'two-123456', 'third'].map((id, i) => ({
    driver: 'codex', id, displayName: i === 2 ? 'Personal' : 'Work',
  }));
  assert.equal(agentLabel(peers[2]!, peers), 'Personal');
  assert.equal(agentLabel(peers[0]!, peers), 'Work · e-123456');
  assert.equal(agentLabel(peers[1]!, peers), 'Work · o-123456');
});

test('preserve supported effort, fall back to a published default and omit unsupported effort', () => {
  const [regular, basic, invalid] = choicesFor(providers[0]!, [
    { id: 'regular', efforts: ['low', 'high'], defaultEffort: 'low' },
    { id: 'basic' },
    { id: 'invalid', efforts: ['low'], defaultEffort: 'high' },
  ]);
  assert.equal(selectRoute(regular!, 'high').effort, 'high');
  assert.equal(selectRoute(regular!, 'xhigh').effort, 'low');
  assert.equal(selectRoute(basic!, 'high').effort, undefined);
  assert.equal(selectRoute(invalid!).effort, undefined);
});

test('show per-account plans using Mac labels without guessing unavailable subscriptions', () => {
  const zh = strings('zh');
  const plan = (code?: string) => ({ ...providers[0]!, account: { plan: code } });
  assert.deepEqual(['pro', 'plus', 'g1-ultra-tier', 'pro_plus', 'enterprise'].map(name => planLabel(plan(name), zh)),
    ['Pro', 'Plus', 'Google AI Ultra', 'Pro+', '企业版']);
  assert.equal(planLabel(plan('enterprise'), strings('en')), 'Enterprise');
  assert.equal(planLabel(plan('  Custom 2X  '), zh), 'Custom 2X');
  assert.equal(planLabel(plan('   '), zh), '');
  assert.equal(planLabel(providers[0]!, zh), '');
});
