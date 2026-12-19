import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { IconButton, shared, useUI } from './chrome';
import { Agent } from './LibraryIcons';
import { ModelPicker } from './ModelPicker';
import { useSession } from './session';
import type { ModelRoute, PairedHost } from './transport';
import { strings, type Copy } from './copy';
import {
  agentLabel, choicesFor, conversationModels, matches, planLabel,
  selectRoute, type Provider, type Selection,
} from './modelCatalog';

type Window = {
  scope?: string; kind?: string; windowMinutes?: string; resetsAtMs?: string;
  preciseUsedPercent?: number; usedPercent?: number; remainingAmount?: string;
  usedAmount?: string; limitAmount?: string;
};
type Account = {
  plan?: string;
  usage?: Window[];
  credits?: { amount?: string; unlimited?: boolean; available?: boolean };
};

export function useProviders(host: PairedHost, enabled = true) {
  const { transport } = useSession();
  const [providers, set] = useState<Provider[]>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    if (!enabled || !transport) return;
    void transport.providers(host.id).then(raw => {
      if (active) set(JSON.parse(raw).providers ?? []);
    }).catch(() => { if (active) set([]); });
    return () => { active = false; };
  }, [host.id, transport, attempt, enabled]);
  const updatePlan = useCallback((id: string, plan: string) => {
    set(list => list?.map(p => p.id === id && p.account?.plan !== plan
      ? { ...p, account: { ...p.account, plan } } : p));
  }, []);
  function reload() {
    set(undefined);
    retry(n => n + 1);
  }
  return { providers, updatePlan, reload };
}

function period(window: Window, copy: Copy) {
  const minutes = Number(window.windowMinutes);
  if (!minutes) return window.kind === 'KIND_MONTHLY' ? copy.monthly : '';
  if (!(minutes % 1440)) return minutes / 1440 + copy.days;
  return minutes % 60 ? minutes + copy.minutes : minutes / 60 + copy.hours;
}

function left(window: Window) {
  return Math.min(100, Math.max(0, 100 - (window.preciseUsedPercent ?? window.usedPercent ?? 0)));
}

export function useQuota(host: PairedHost, instanceId: string | undefined, catalog: ReturnType<typeof useProviders>) {
  const { providers, updatePlan } = catalog;
  const provider = providers?.find(row => row.id === instanceId);
  const instance = provider?.capabilities?.accountUsage ? provider.id : undefined;
  const { copy, t } = useUI();
  const { transport } = useSession();
  const [result, set] = useState<{ instance: string; account: Account | null }>();
  const account = result && result.instance === instance ? result.account : undefined;
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    if (!instance || !transport) return;
    void transport.usage(host.id, instance).then(raw => {
      if (!active) return;
      const account: Account = JSON.parse(raw).account ?? {};
      set({ instance, account });
      if (account.plan?.trim()) updatePlan(instance, account.plan.trim());
    }).catch(() => { if (active) set({ instance, account: null }); });
    return () => { active = false; };
  }, [attempt, host.id, instance, transport, updatePlan]);
  if (!instance || !provider || !transport) return;
  const label = agentLabel(provider, providers ?? []);
  const primary = account?.usage?.[0];
  const remaining = primary && left(primary);
  const zh = copy === strings('zh');
  const credit = account?.credits;
  const details = <View style={s.inset} testID="quota-details">
    <View style={[shared.bar, s.account]}>
      <Agent driver={provider.driver} size={22} />
      <View style={shared.flex}>
        <Text accessibilityRole="header" style={[shared.label, { color: t.ink }]}>{copy.quota}</Text>
        <Text style={[shared.small, { color: t.secondary }]}>{[label, planLabel(provider, copy)].filter(Boolean).join(' · ')}</Text>
      </View>
      <IconButton name="refresh" size={17} testID="quota-refresh" color={t.secondary} label={copy.refresh}
        busy={account === undefined} onPress={() => refresh(n => n + 1)} />
    </View>
    {account !== undefined && !credit && !account?.usage?.length &&
      <Text style={[shared.meta, { color: t.secondary }]}>{account ? copy.quotaMissing : copy.usageFailed}</Text>}
    {account?.usage?.map((window, i) => {
      const remaining = left(window);
      const resets = Number(window.resetsAtMs);
      const amount = window.remainingAmount || (window.limitAmount && window.usedAmount ?
        window.usedAmount + ' / ' + window.limitAmount : undefined);
      return <View key={i} style={s.window}>
        <View style={shared.bar}>
          <Text style={[shared.meta, shared.flex, { color: t.ink }]}>
            {[window.scope, period(window, copy)].filter(Boolean).join(' · ') || copy.quota}
          </Text>
          <Text style={[s.heading, { color: remaining <= 10 ? t.danger : t.ink }]}>
            {zh ? copy.remaining + ' ' : ''}{Number(remaining.toFixed(1))}%{zh ? '' : ' ' + copy.remaining}
          </Text>
        </View>
        <View style={[s.rail, { backgroundColor: t.tint }]}>
          <View style={[s.rail, { width: `${remaining}%`, backgroundColor: remaining <= 10 ? t.danger : t.addition }]} />
        </View>
        {!!amount && <Text style={[shared.small, { color: t.secondary }]}>{window.remainingAmount ? copy.remaining + ' ' : ''}{amount}</Text>}
        {resets > 0 && <Text style={[shared.small, { color: t.secondary }]}>{copy.resets} {new Date(resets).toLocaleString(zh ? 'zh-CN' : 'en',
          { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>}
      </View>;
    })}
    {credit && <Text style={[shared.meta, { color: t.ink }]}>
      {copy.credits} · {credit.unlimited ? copy.unlimited : credit.amount || (credit.available ? copy.available : copy.exhausted)}
    </Text>}
  </View>;
  return { details, remaining, label, loading: account === undefined };
}

export function ModelMenu({ catalog, selection, runtimeMode, canChange, choose, close }: {
  catalog: ReturnType<typeof useProviders>;
  selection: Selection; runtimeMode?: string;
  canChange: boolean; choose: (route: ModelRoute) => Promise<void>; close: () => void;
}) {
  const { providers, reload } = catalog;
  const [draft, setDraft] = useState<ModelRoute>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const groups = conversationModels(providers ?? [], selection, canChange, runtimeMode);
  const choices = groups.flatMap(g => choicesFor(g.provider, g.rows.map(r => r.model)));
  const currentModel = groups.find(g => g.provider.id === selection.instanceId)?.rows.find(r => r.isCurrent)?.model;
  const current = choices.find(c => c.provider.id === selection.instanceId && c.model === currentModel);
  const initial = current && selectRoute(current, selection.options?.effort);
  const pending = draft ?? initial;
  const item = choices.find(c => matches(c, pending)) ?? current ?? choices[0];
  const route = item && selectRoute(item, matches(item, pending) ? pending?.effort : undefined);
  const same = item === current && route?.effort === initial?.effort;
  const available = canChange && (choices.length > 1 || (item?.model.efforts?.length ?? 0) > 1);

  async function apply() {
    if (locked.current || !route || !canChange) return;
    locked.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await choose(route);
      close();
    } catch { setFailed(true); }
    finally { locked.current = false; setBusy(false); }
  }
  return <ModelPicker runtimeMode={runtimeMode} close={close} busy={busy} loading={!providers}
    reload={reload} choices={choices} item={item} route={route} locked={busy || !canChange}
    setRoute={next => { setDraft(next); setFailed(false); }}
    apply={available ? same ? close : () => void apply() : undefined} failed={failed} />;
}

const s = StyleSheet.create({
  inset: { paddingHorizontal: 19, paddingVertical: 18, gap: 15 },
  account: { marginRight: -8 },
  heading: { fontSize: 15, fontWeight: '600' },
  window: { gap: 6 },
  rail: { height: 5, borderRadius: 4 },
});
