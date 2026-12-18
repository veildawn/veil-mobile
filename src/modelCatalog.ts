import type { ModelRoute } from './transport.ts';

import { strings, type Copy } from './copy.ts';

export type Model = {
  id: string; displayName?: string; isDefault?: boolean;
  providerId?: string; providerName?: string; efforts?: string[]; defaultEffort?: string;
};
export type Provider = {
  account?: { plan?: string };
  preferences?: { defaultModel?: string; defaultEffort?: string };
  id: string; driver: string; displayName?: string; isDefault?: boolean;
  capabilities?: { isSynthetic?: boolean; accountUsage?: boolean; permissionModes?: string[]; modeSupport?: { mode: string; nativeID?: string; nativeId?: string; nativeName?: string }[] };
  models?: Model[];
};
export type Selection = { instanceId: string; model?: string; options?: { effort?: string } };

const names: Record<string, string> = {
  codex: 'Codex', claude: 'Claude', zcode: 'ZCode', pi: 'Pi', opencode: 'OpenCode', kimi: 'Kimi', gemini: 'Gemini', grok: 'Grok',
};

// Keep these labels in sync with VeilUI's account.plan strings.
const plans: Record<string, string> = {
  business: 'Business', edu: 'Edu', enterprise: 'Enterprise', free: 'Free', 'free-tier': 'Free',
  'g1-pro-tier': 'Google AI Pro', 'g1-ultra-tier': 'Google AI Ultra', go: 'Go', lite: 'Lite',
  max: 'Max', plus: 'Plus', power: 'Power', pro: 'Pro', pro_plus: 'Pro+', prolite: 'Pro Lite',
  'standard-tier': 'Standard', supergrok: 'SuperGrok', supergrok_heavy: 'SuperGrok Heavy',
  supergrok_lite: 'SuperGrok Lite', supergrok_plus: 'SuperGrok Plus', team: 'Team',
  x_basic: 'X Basic', x_premium: 'X Premium', x_premium_plus: 'X Premium+', zdr_team: 'ZDR Team',
};
const zhPlans: Record<string, string> = {
  edu: '教育版', enterprise: '企业版', free: '免费版', 'free-tier': '免费版',
  'standard-tier': '标准版', zdr_team: 'ZDR 团队版',
};

export function planLabel(provider: Provider, copy: Copy) {
  const raw = provider.account?.plan?.trim() ?? '';
  const key = raw.toLowerCase();
  if (copy === strings('zh') && Object.hasOwn(zhPlans, key)) return zhPlans[key]!;
  return Object.hasOwn(plans, key) ? plans[key]! : raw;
}

export function agentLabel(provider: Provider, providers: Provider[]) {
  const name = provider.displayName?.trim() || provider.driver;
  const peers = providers.filter(p => p.driver === provider.driver && (p.displayName?.trim() || p.driver) === name);
  if (peers.length <= 1) return name;
  let length = 6;
  while (length < provider.id.length && peers.some(p => p.id !== provider.id && p.id.slice(-length) === provider.id.slice(-length))) length++;
  return name + ' · ' + provider.id.slice(-length);
}

const efforts: Record<string, string> = {
  default: '默认', high: '高', low: '低', max: '最高', medium: '中', minimal: '极低', none: '无',
  off: '关闭', on: '开启', ultra: '极致', xhigh: '超高',
};
export function effortLabel(value: string, copy: Copy) {
  if (copy === strings('zh') && Object.hasOwn(efforts, value)) return efforts[value]!;
  return value === 'xhigh' ? 'Extra high' : value.charAt(0).toUpperCase() + value.slice(1);
}

// Only remove the routing prefix for display. The model itself can contain slashes.
export function modelIdLabel(model: Model, driver?: string) {
  const id = model.id.trim();
  if (model.providerId) {
    const prefix = model.providerId + '/';
    return id.startsWith(prefix) && id.length > prefix.length ? id.slice(prefix.length) : id;
  }
  if (id.startsWith('account:') || driver === 'zcode' || driver === 'pi' || driver === 'opencode') {
    return id.replace(/^[^/]+\/(?=.)/, '');
  }
  return id;
}

export function modelLabel(model: Model, driver?: string) {
  const name = model.displayName?.trim();
  const supplier = model.providerName || model.providerId;
  const suffix = supplier && ' · ' + supplier;
  const label = suffix && name?.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
  return label && label !== model.id ? label : modelIdLabel(model, driver);
}

export function composerModel(providers: Provider[] | undefined, selection: Selection, fallbackDriver: string | undefined, copy: Copy) {
  const { instanceId, model } = selection;
  const provider = providers?.find(p => p.id === instanceId);
  const driver = provider?.driver || fallbackDriver;
  const entry = provider?.models?.find(m => model ? m.id === model : m.isDefault);
  const name = modelLabel(entry ?? { id: model ?? '' }, driver) || copy.defaultModel;
  return { name, driver };
}

export type Choice = { provider: Provider; model: Model; supplier: string; name: string };
export function choicesFor(provider: Provider, models: Model[]): Choice[] {
  const driver = Object.hasOwn(names, provider.driver) ? names[provider.driver]! : provider.driver;
  return models.map(model => ({
    provider, model, supplier: JSON.stringify([provider.driver, model.providerId || model.providerName || '']),
    name: model.providerName || model.providerId || driver,
  }));
}

function normalized(text: string) {
  return text.toLowerCase().replace(/[ _-]+/g, '-');
}

export function modelSections(choices: Choice[], copy: Copy) {
  const suppliers = new Map<string, Map<string, Choice[]>>();
  for (const choice of choices) {
    const { supplier, provider } = choice;
    let accounts = suppliers.get(supplier);
    if (!accounts) {
      accounts = new Map();
      suppliers.set(supplier, accounts);
    }
    const models = accounts.get(provider.id);
    if (models) models.push(choice);
    else accounts.set(provider.id, [choice]);
  }
  return Array.from(suppliers.values()).flatMap(accounts => {
    const peers = Array.from(accounts.values(), models => models[0]!.provider);
    return Array.from(accounts.values(), models => {
      const { supplier, name, provider } = models[0]!;
      const account = agentLabel(provider, peers);
      const plan = planLabel(provider, copy);
      const detail = [account.toLowerCase() !== name.toLowerCase() && account, plan].filter(Boolean).join(' · ');
      const data = models.map(choice => {
        const label = modelLabel(choice.model, provider.driver) || copy.defaultModel;
        const id = modelIdLabel(choice.model, provider.driver);
        return { choice, label, detail: normalized(id) !== normalized(label) ? id : '' };
      });
      return { key: JSON.stringify([supplier, provider.id]), provider, name, detail, data };
    });
  });
}

// As in the Mac picker, browsing an account never changes the draft selection.
// One agent account can expose several model suppliers (e.g. ZCode).
export function pickerAccounts(sections: ReturnType<typeof modelSections>, copy: Copy) {
  const peers = [...new Map(sections.map(s => [s.provider.id, s.provider])).values()];
  return peers.sort(compareProviders).map(provider => {
    const driver = Object.hasOwn(names, provider.driver) ? names[provider.driver]! : provider.driver;
    const alias = agentLabel(provider, peers);
    const name = alias.toLowerCase() === driver.toLowerCase() ? driver : alias;
    const detail = [name !== driver && driver, planLabel(provider, copy)].filter(Boolean).join(' · ');
    return { provider, name, detail };
  });
}

// A single account may offer the same display name through different suppliers.
// Keep the selected supplier visible when browsing another account or searching.
export function selectionCaption(sections: ReturnType<typeof modelSections>, item: Choice, account: string) {
  const group = sections.find(s => s.provider.id === item.provider.id && s.data.some(row => row.choice === item));
  const row = group?.data.find(row => row.choice === item);
  if (!group || !row) return account;
  const ambiguous = sections.some(s => s !== group && s.provider.id === item.provider.id &&
    s.data.some(other => other.label === row.label));
  return ambiguous && group.name !== account ? account + ' · ' + group.name : account;
}

export function filterModels(sections: ReturnType<typeof modelSections>, query: string, accountId?: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return accountId ? sections.filter(s => s.provider.id === accountId) : sections;
  return sections.flatMap(section => {
    const group = [section.name, section.detail, section.provider.driver].join(' ').toLowerCase();
    const missing = terms.filter(term => !group.includes(term));
    if (!missing.length) return [section];
    const data = section.data.filter(({ choice, label }) => {
      const model = (label + ' ' + choice.model.id).toLowerCase();
      return missing.every(term => model.includes(term));
    });
    return data.length ? [{ ...section, data }] : [];
  });
}

export function modelEffort(model: Model, previous?: string) {
  const effort = previous && model.efforts?.includes(previous) ? previous : model.defaultEffort;
  return effort && model.efforts?.includes(effort) ? effort : undefined;
}

export function selectRoute(choice: Choice, previous?: string): ModelRoute {
  const { provider, model } = choice;
  const effort = modelEffort(model, previous);
  return { instanceId: provider.id, model: model.id, driver: provider.driver,
    displayName: model.displayName && modelLabel(model, provider.driver),
    ...(effort ? { effort } : {}) };
}

export function matches(choice: Choice, route?: ModelRoute) {
  return choice.provider.id === route?.instanceId && choice.model.id === route.model;
}

export function modelOptions(provider: Provider): Model[] {
  return provider.models?.length ? provider.models : [{ id: '' }];
}

export const supervised = 'RUNTIME_MODE_SUPERVISED';

function compareProviders(a: Provider, b: Provider) {
  const synthetic = (p: Provider) => Number(p.capabilities?.isSynthetic || p.driver === 'replay');
  return synthetic(a) - synthetic(b) || a.driver.localeCompare(b.driver) || Number(!!b.isDefault) - Number(!!a.isDefault) ||
    (a.displayName ?? '').toLowerCase().localeCompare((b.displayName ?? '').toLowerCase()) || a.id.localeCompare(b.id);
}

// Match ModelCatalog.ordered and NewThreadDefaultsResolver with the mobile grant's
// filtered list. A nonempty mobile catalog requires an explicit model ID.
export function newThreadModel(providers: Provider[], last?: ModelRoute): ModelRoute | undefined {
  const available = providers.filter(p => p.capabilities?.permissionModes?.includes(supervised));
  const provider = available.find(p => p.id === last?.instanceId) ?? available.sort(compareProviders)[0];
  if (!provider) return;
  const models = modelOptions(provider);
  const previous = last?.instanceId === provider.id && models.find(m => m.id === last.model);
  const model = previous || models.find(m => m.id === provider.preferences?.defaultModel) ||
    models.find(m => m.isDefault) || models[0]!;
  return selectRoute(choicesFor(provider, [model])[0]!, previous ? last?.effort : provider.preferences?.defaultEffort);
}

// The host filters its catalog. An empty list with a compatible permission mode
// means the agent accepts its default model without an explicit model ID.
export function conversationModels(providers: Provider[], selection: Selection, canChange: boolean, runtimeMode?: string) {
  const active = providers.find(p => p.id === selection.instanceId);
  const current = selection.model || active?.models?.find(m => m.isDefault)?.id || '';
  return providers.flatMap(provider => {
    const same = provider === active;
    const supportsMode = runtimeMode && provider.capabilities?.permissionModes?.includes(runtimeMode);
    // Without a runtime mode the grant cannot save a thread selection.
    const available = canChange && supportsMode;
    if (!same && !available) return [];
    const models = available ? (same ? [...provider.models ?? []] : modelOptions(provider)) : [];
    if (same && !models.some(m => m.id === current)) {
      models.unshift(provider.models?.find(m => m.id === current) ?? { id: current });
    }
    const rows = models.map(model => ({ model, isCurrent: same && model.id === current }));
    return [{ provider, rows }];
  });
}

const modeLabels = {
  RUNTIME_MODE_SUPERVISED: 'supervisedMode',
  RUNTIME_MODE_AUTO_ACCEPT_EDITS: 'editMode',
  RUNTIME_MODE_AUTO: 'autoMode',
  RUNTIME_MODE_FULL_ACCESS: 'fullMode',
} as const;

export function modeLabel(mode: string | undefined, copy: Copy) {
  return mode && Object.hasOwn(modeLabels, mode) ? copy[modeLabels[mode as keyof typeof modeLabels]] : copy.permissions;
}

// Match VeilMac ModeMenu. The agent supplies the order and native mode names.
export function permissionOptions(provider: Provider, copy: Copy) {
  const { permissionModes = [], modeSupport = [] } = provider.capabilities ?? {};
  let notice = false;
  const rows = permissionModes.flatMap(mode => {
    if (!Object.hasOwn(modeLabels, mode)) return [];
    const icon = modeLabels[mode as keyof typeof modeLabels];
    const support = modeSupport.find(row => row.mode === mode);
    const native = support?.nativeId || support?.nativeID || '';
    const codex = native.startsWith('approvalPolicy=');
    const readOnly = codex && native.endsWith('sandbox=read-only');
    if (icon === 'supervisedMode' && !readOnly) notice = true;
    const summaries = {
      supervisedMode: readOnly ? copy.readOnlyMode : '', editMode: copy.workspaceMode,
      autoMode: copy.reviewMode, fullMode: copy.unrestrictedMode,
    };
    const detail = (codex && summaries[icon]) || support?.nativeName || native;
    return [{ mode, icon, label: copy[icon], detail: detail === copy[icon] ? '' : detail }];
  });
  return { rows, notice };
}
