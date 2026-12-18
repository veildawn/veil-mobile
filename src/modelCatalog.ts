import type { ModelRoute } from './transport.ts';

import { strings, type Copy } from './copy.ts';

export type Model = {
  id: string; displayName?: string; isDefault?: boolean;
  providerId?: string; providerName?: string; efforts?: string[]; defaultEffort?: string;
};
export type Provider = {
  account?: { plan?: string };
  id: string; driver: string; displayName?: string; isDefault?: boolean; capabilities?: { accountUsage?: boolean; permissionModes?: string[]; modeSupport?: { mode: string; nativeID?: string; nativeId?: string; nativeName?: string }[] };
  models?: Model[];
};
export type Selection = { instanceId: string; model?: string; options?: { effort?: string } };

const names: Record<string, string> = {
  codex: 'Codex', claude: 'Claude', opencode: 'OpenCode', kimi: 'Kimi', gemini: 'Gemini', grok: 'Grok',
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

export type Choice = { provider: Provider; model: Model; supplier: string; name: string };
export function choicesFor(provider: Provider, models: Model[]): Choice[] {
  const driver = Object.hasOwn(names, provider.driver) ? names[provider.driver]! : provider.driver;
  return models.map(model => ({
    provider, model, supplier: JSON.stringify([provider.driver, model.providerId || model.providerName || '']),
    name: model.providerName || model.providerId || driver,
  }));
}

export function selectRoute(choice: Choice, previous?: string): ModelRoute {
  const { provider, model } = choice;
  const effort = previous && model.efforts?.includes(previous) ? previous : model.defaultEffort;
  return { instanceId: provider.id, model: model.id, driver: provider.driver, displayName: model.displayName,
    ...(effort && model.efforts?.includes(effort) ? { effort } : {}) };
}

export function matches(choice: Choice, route?: ModelRoute) {
  return choice.provider.id === route?.instanceId && choice.model.id === route.model;
}

export function modelOptions(provider: Provider): Model[] {
  return provider.models?.length ? provider.models : [{ id: '' }];
}

// The host filters its catalog. An empty list with a compatible permission mode
// means the agent accepts its default model without an explicit model ID.
export function conversationModels(providers: Provider[], selection: Selection, canChange: boolean,
  runtimeMode?: string, chosen?: ModelRoute) {
  const active = providers.find(p => p.id === selection.instanceId);
  const current = selection.model || active?.models?.find(m => m.isDefault)?.id || '';
  return providers.flatMap(provider => {
    const same = provider === active;
    const supportsMode = runtimeMode && provider.capabilities?.permissionModes?.includes(runtimeMode);
    // Older hosts omit the mode and only accept named models on the current agent.
    const available = canChange && (supportsMode || (!runtimeMode && same));
    if (!same && !available) return [];
    const models = available ? (same ? [...provider.models ?? []] : modelOptions(provider)) : [];
    if (same && !models.some(m => m.id === current)) {
      models.unshift(provider.models?.find(m => m.id === current) ?? { id: current });
    }
    const rows = models.map(model => {
      const isCurrent = same && model.id === current;
      const selected = chosen ? provider.id === chosen.instanceId && model.id === chosen.model : isCurrent;
      const route = { instanceId: provider.id, model: model.id, driver: provider.driver, displayName: model.displayName };
      return { route, model, isCurrent, selected };
    });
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
