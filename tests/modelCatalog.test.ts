import assert from 'node:assert/strict';
import test from 'node:test';
import { strings } from '../src/copy.ts';
import {
  agentLabel, choicesFor, composerModel, conversationModels, filterModels, matches, modelLabel, modelSections,
  planLabel, pickerAccounts, newThreadModel, selectionCaption, selectRoute, type Provider,
} from '../src/modelCatalog.ts';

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

test('the initial catalog exposes all models and groups each supplier’s accounts without merging routes', () => {
  const model = { id: 'shared', displayName: 'Small', providerId: 'alpha', providerName: 'Alpha' };
  const other = { ...model, id: 'other', providerId: 'beta', providerName: 'Beta' };
  const groups = modelSections([
    ...choicesFor({ ...providers[1]!, displayName: 'Work', account: { plan: 'pro' } }, [model, other]),
    ...choicesFor({ ...providers[2]!, displayName: 'Personal' }, [model]),
  ], strings('en'));
  assert.deepEqual(filterModels(groups, '').map(g => [g.name, g.detail]),
    [['Alpha', 'Work · Pro'], ['Alpha', 'Personal'], ['Beta', 'Work · Pro']]);
  const [personal] = filterModels(groups, ' ALPHA  small Personal ');
  assert.deepEqual(filterModels(groups, '', 'c'), [personal]);
  assert.deepEqual(filterModels(groups, 'Work', 'c'), [groups[0], groups[2]]);
  assert.equal(filterModels(groups, 'shared', 'c').length, 2);
  assert.equal(pickerAccounts(groups, strings('en')).length, 2);
  assert.equal(selectionCaption(groups, groups[0]!.data[0]!.choice, 'Work'), 'Work · Alpha');
  assert.equal(selectionCaption(groups, groups[2]!.data[0]!.choice, 'Work'), 'Work · Beta');
  assert.equal(selectionCaption(groups, personal!.data[0]!.choice, 'Personal'), 'Personal');
  assert.equal(selectRoute(personal!.data[0]!.choice).instanceId, 'c');
  assert.equal(filterModels(groups, 'pro').length, 2);
});

test('catalog search keeps default routes and disambiguates accounts with identical names', () => {
  const groups = modelSections(['instance-123456', 'instance-222222'].flatMap(id =>
    choicesFor({ id, displayName: 'Codex', driver: 'codex' }, [{ id: '' }])), strings('zh'));
  assert.equal(groups[0]?.data[0]?.label, '默认模型');
  assert.equal(filterModels(groups, '222222 默认')[0]?.provider.id, 'instance-222222');
  assert.equal(filterModels(groups, 'missing').length, 0);
});

test('new conversations use the last compatible account and model, otherwise Mac ordering and defaults', () => {
  const a = { ...providers[0]!, id: 'main', isDefault: true };
  const b = { ...providers[0]!, id: 'second', preferences: { defaultModel: 'small' } };
  const synthetic = { ...providers[0]!, driver: 'aaa', capabilities: { ...capabilities, isSynthetic: true } };
  const catalog = [synthetic, b, a, providers[3]!];
  assert.equal(newThreadModel(catalog)?.instanceId, 'main');
  assert.equal(newThreadModel(catalog, { instanceId: 'd', model: '' })?.instanceId, 'main');
  assert.equal(newThreadModel(catalog, { instanceId: 'second', model: 'gone' })?.model, 'small');
  assert.equal(newThreadModel(catalog, { instanceId: 'second', model: 'shared' })?.model, 'shared');
  assert.equal(newThreadModel(providers)?.instanceId, 'b');
  assert.equal(newThreadModel([providers[2]!])?.model, '');
  assert.equal(newThreadModel(providers.slice(3)), undefined);
  const model = { id: 'large', efforts: ['low', 'high'], defaultEffort: 'low', isDefault: true };
  const provider = { ...a, models: [{ id: 'first' }, model] };
  const route = newThreadModel([provider])!;
  assert.equal(route.model, 'large');
  assert.equal(route.effort, 'low');
  assert.equal(newThreadModel([provider], { ...route, effort: 'high' })?.effort, 'high');
  assert.equal(newThreadModel([provider], { ...route, effort: 'retired' })?.effort, 'low');
});

test('the composer and picker hide account routing without changing the model sent to the host', () => {
  const providerId = 'account:bigmodel-individual-coding-plan';
  const providerName = 'BigModel Individual Coding Plan';
  const model = { id: providerId + '/GLM-5.3', providerId, providerName, displayName: 'GLM-5.3 · ' + providerName };
  const provider = { id: 'z', driver: 'zcode', models: [model] };
  const current = { instanceId: 'z', model: model.id, options: { effort: 'high' } };
  const zh = strings('zh');
  const expected = { name: 'GLM-5.3', driver: 'zcode' };
  assert.deepEqual(composerModel(undefined, current, 'zcode', zh), expected);
  assert.deepEqual(composerModel([provider], current, 'codex', zh), expected);
  assert.equal(modelLabel(model), 'GLM-5.3');
  const chosen = selectRoute(choicesFor(provider, [model])[0]!);
  assert.equal(chosen.model, model.id);
  assert.deepEqual(composerModel([provider], chosen, 'codex', zh), expected);
  assert.equal(modelLabel({ id: providerId + '/family/a' }), 'family/a');
  assert.equal(modelLabel({ id: 'family/a' }), 'family/a');
});

test('the composer resolves defaults and saved choices by instance, including the icon', () => {
  const en = strings('en');
  const chosen = selectRoute(choicesFor(providers[1]!, providers[1]!.models!)[0]!);
  assert.deepEqual(composerModel(providers, selection, undefined, en), { name: 'shared', driver: 'codex' });
  assert.deepEqual(composerModel(providers, chosen, 'codex', en), { name: 'Shared', driver: 'claude' });
  assert.deepEqual(composerModel(providers, { instanceId: 'c' }, 'codex', en),
    { name: 'Default model', driver: 'claude' });
});

test('the picker reopens on the saved account even when its model ID matches another account’s default', () => {
  const saved = { instanceId: 'b', model: 'shared' };
  const groups = conversationModels(providers, saved, true, mode);
  assert.deepEqual(groups.map(g => g.provider.id), ['a', 'b', 'c']);
  const selected = groups.flatMap(g => g.rows.filter(r => r.isCurrent).map(r =>
    ({ instanceId: g.provider.id, model: r.model.id })));
  assert.deepEqual(selected, [saved]);
  const implicit = conversationModels(providers, selection, true, mode);
  assert.deepEqual(implicit[0]?.rows.filter(r => r.isCurrent).map(r => r.model.id), ['shared']);
  assert.equal(agentLabel(providers[1]!, providers), 'claude · b');
  assert.equal(agentLabel(providers[2]!, providers), 'claude · c');
});

test('agents without a catalog accept the empty default ID when the host allows it', () => {
  const groups = conversationModels(providers, { instanceId: 'c', model: '' }, true, mode);
  const selected = groups.find(g => g.provider.id === 'c')?.rows.find(r => r.isCurrent);
  assert.equal(selected?.model.id, '');
});

test('read-only, locked and older conversations only expose their current model', () => {
  const current = { instanceId: 'a', model: 'retired' };
  const locked = conversationModels(providers, current, false, mode);
  assert.deepEqual(locked.flatMap(g => g.rows.map(r => r.model.id)), ['retired']);
  const legacy = conversationModels(providers, current, true);
  assert.deepEqual(legacy.map(g => g.provider.id), ['a']);
  assert.deepEqual(legacy[0]?.rows.map(r => r.model.id), ['retired']);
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
