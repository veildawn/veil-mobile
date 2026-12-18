import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Icon, IconButton, Menu, MenuItem, Notice, shared, useUI } from './chrome';
import { Agent } from './LibraryIcons';
import { useSession } from './session';
import { newRequestId } from './useConversation';
import type { ModelRoute, PairedHost, Project, VeilThread } from './transport';
import { strings, type Copy } from './copy';
import { agentLabel, choicesFor, conversationModels, effortLabel, matches, modelOptions, planLabel, selectRoute, type Choice, type Provider, type Selection } from './modelCatalog';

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

export function useProviders(host: PairedHost) {
  const { transport } = useSession();
  const [providers, set] = useState<Provider[]>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    void transport?.providers?.(host.id).then(raw => {
      if (active) set(JSON.parse(raw).providers ?? []);
    }).catch(() => { if (active) set([]); });
    return () => { active = false; };
  }, [host.id, transport, attempt]);
  const updatePlan = useCallback((id: string, plan: string) => {
    set(list => list?.map(p => p.id === id && p.account?.plan !== plan
      ? { ...p, account: { ...p.account, plan } } : p));
  }, []);
  return { providers, updatePlan, reload: () => retry(n => n + 1) };
}

function period(window: Window, copy: Copy) {
  const minutes = Number(window.windowMinutes);
  if (!minutes) return window.kind === 'KIND_MONTHLY' ? copy.monthly : '';
  if (!(minutes % 1440)) return minutes / 1440 + copy.days;
  return minutes % 60 ? minutes + copy.minutes : minutes / 60 + copy.hours;
}

function Quota({ host, instance, label, updatePlan }: {
  host: PairedHost; instance: string; label: string; updatePlan: (id: string, plan: string) => void;
}) {
  const { copy, t } = useUI();
  const { transport } = useSession();
  const [account, set] = useState<Account | null>();
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    void transport?.usage?.(host.id, instance).then(raw => {
      if (!active) return;
      const account: Account = JSON.parse(raw).account ?? {};
      set(account);
      if (account.plan?.trim()) updatePlan(instance, account.plan.trim());
    }).catch(() => { if (active) set(null); });
    return () => { active = false; };
  }, [attempt, host.id, instance, transport, updatePlan]);
  const zh = copy === strings('zh');
  const credit = account?.credits;
  return <View style={s.inset}>
    <View style={shared.bar}>
      <Text style={[s.heading, shared.flex, { color: t.ink }]}>{copy.quota} · {label}</Text>
      <IconButton name="refresh" size={16} color={t.secondary} label={copy.refresh}
        busy={account === undefined} onPress={() => refresh(n => n + 1)} />
    </View>
    {account !== undefined && !credit && !account?.usage?.length &&
      <Text style={[shared.meta, { color: t.secondary }]}>{account ? copy.quotaMissing : copy.usageFailed}</Text>}
    {account?.usage?.map((window, i) => {
      const remaining = Math.min(100, Math.max(0, 100 - (window.preciseUsedPercent ?? window.usedPercent ?? 0)));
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
}

type MenuProps = { host: PairedHost; close: () => void };
type PickerProps = {
  choices: Choice[]; item: Choice; current?: Choice; route: ModelRoute;
  setRoute: (route: ModelRoute) => void; locked: boolean;
};

function RoutePicker({ choices, item, current, route, setRoute, locked }: PickerProps) {
  const { copy, t } = useUI();
  const [list, setList] = useState<'account' | 'model'>();
  const [query, setQuery] = useState('');
  const suppliers = [...new Map(choices.map(c => [c.supplier, c])).values()];
  const group = choices.filter(c => c.supplier === item.supplier);
  const accounts = [...new Map(group.map(c => [c.provider.id, c.provider])).values()];
  const models = group.filter(c => c.provider.id === item.provider.id);
  const levels = item.model.efforts ?? [];
  const accountName = (p: Provider) => agentLabel(p, accounts);
  const modelName = (c: Choice) => c.model.displayName || c.model.id || copy.defaultModel;
  function browse(next?: typeof list) {
    setList(next);
    setQuery('');
  }
  function change(options: Choice[]) {
    const selected = options.find(c => c.provider.id === route.instanceId && c.model.id === route.model) ??
      options.find(c => c.model.id === route.model) ?? options.find(c => c === current) ??
      options.find(c => c.provider.isDefault && c.model.isDefault) ?? options.find(c => c.model.isDefault) ?? options[0];
    if (selected) setRoute(selectRoute(selected, route.effort));
    browse();
  }
  function field(kind: 'account' | 'model', value: string, count: number) {
    const expanded = list === kind;
    const plan = kind === 'account' ? planLabel(item.provider, copy) : '';
    const disabled = locked || count < 2;
    const rows = kind === 'account' ? accounts.map(provider => ({
      id: provider.id, label: accountName(provider), selected: provider.id === item.provider.id,
      detail: [planLabel(provider, copy), current?.provider.id === provider.id && copy.current,
        provider.isDefault && copy.defaultOption].filter(Boolean).join(' · '),
      choose: () => change(group.filter(c => c.provider.id === provider.id)),
    })) : models.map(c => ({
      id: c.model.id, label: modelName(c), selected: c === item,
      detail: [c === current && copy.current, c.model.displayName && c.model.displayName !== c.model.id && c.model.id]
        .filter(Boolean).join(' · '),
      choose: () => change([c]),
    }));
    const filtered = rows.filter(r => [r.label, r.detail, r.id].some(v => v?.toLowerCase().includes(query.trim().toLowerCase())));
    return <>
      <Pressable testID={'choose-' + kind} disabled={disabled} accessibilityRole="button"
        accessibilityLabel={[copy[kind], value, plan].filter(Boolean).join(', ')} accessibilityState={{ expanded, disabled }}
        onPress={() => browse(expanded ? undefined : kind)}
        style={({ pressed }) => [shared.bar, s.field, { borderColor: t.line }, pressed && { opacity: 0.55 }]}>
        <Text style={[shared.meta, { color: t.secondary }]}>{copy[kind]}</Text>
        <View style={shared.flex}>
          <Text numberOfLines={1} ellipsizeMode="middle" style={[s.value, { color: t.ink }]}>{value}</Text>
          {!!plan && <Text numberOfLines={1} style={[shared.small, { textAlign: 'right', color: t.secondary }]}>{plan}</Text>}
        </View>
        {!disabled && <Icon name={expanded ? 'up' : 'down'} size={12} color={t.secondary} />}
      </Pressable>
      {expanded && !disabled && <View style={[s.options, { backgroundColor: t.paper }]}>
        {rows.length > 5 && <TextInput value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none"
          placeholder={kind === 'account' ? copy.searchAccounts : copy.searchModels} placeholderTextColor={t.secondary}
          style={[shared.body, s.search, { color: t.ink, backgroundColor: t.surface }]} />}
        {!filtered.length && <Text style={[s.inset, shared.meta, { color: t.secondary }]}>{copy.noMatches}</Text>}
        {filtered.map(row => <MenuItem keepOpen key={row.id} testID={kind + '-' + row.id} label={row.label}
          detail={row.detail} selected={row.selected}
          leading={kind === 'account' ? <Agent driver={item.provider.driver} /> : undefined} onPress={row.choose} />)}
      </View>}
    </>;
  }
  return <View style={s.inset}>
    <Text style={[s.heading, { color: t.secondary }]}>{copy.supplier}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.agents} keyboardShouldPersistTaps="handled">
      {suppliers.map(c => {
        const selected = c.supplier === item.supplier;
        const options = choices.filter(v => v.supplier === c.supplier);
        const count = new Set(options.map(v => v.provider.id)).size;
        return <Pressable key={c.supplier} testID={'provider-' + c.provider.driver} disabled={locked} accessibilityRole="tab"
          accessibilityLabel={c.name + ', ' + count + ' ' + copy.accounts} accessibilityState={{ selected }}
          onPress={() => change(options)}
          style={[shared.bar, s.agent, { backgroundColor: selected ? t.tint : t.surface, borderColor: selected ? t.ink : t.line }]}>
          <Agent driver={c.provider.driver} size={18} />
          <Text style={[s.heading, { color: t.ink }]}>{c.name}</Text>
          {count > 1 && <Text style={[shared.small, { color: t.secondary }]}>{count}</Text>}
        </Pressable>;
      })}
    </ScrollView>
    {field('account', accountName(item.provider), accounts.length)}
    {field('model', modelName(item), models.length)}
    {!!levels.length && <View style={s.levels}>
      <Text style={[s.heading, { color: t.secondary }]}>{copy.effort}</Text>
      <View style={s.levelRow}>
        {levels.map(value => {
          const selected = value === route.effort;
          return <Pressable key={value} disabled={locked} accessibilityRole="radio" accessibilityState={{ checked: selected }}
            testID={'effort-' + value} onPress={() => setRoute({ ...route, effort: value })}
            style={[s.level, { backgroundColor: selected ? t.action : t.paper }]}>
            <Text style={[s.heading, { color: selected ? t.actionInk : t.ink }]}>{effortLabel(value, copy)}</Text>
          </Pressable>;
        })}
      </View>
    </View>}
  </View>;
}

export function ModelMenu({ host, threadId, selection, runtimeMode, chosen, canChange, choose, close }: MenuProps & {
  threadId: string; selection: Selection; runtimeMode?: string; chosen?: ModelRoute;
  canChange: boolean; choose: (route?: ModelRoute) => void;
}) {
  const { copy, t } = useUI();
  const { transport } = useSession();
  const { providers, reload, updatePlan } = useProviders(host);
  const [draft, setDraft] = useState<ModelRoute>();
  const [once, setOnce] = useState(!!chosen);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const canSave = !!runtimeMode && !!transport?.setThreadModel;
  const groups = conversationModels(providers ?? [], selection, canChange, runtimeMode);
  const choices = groups.flatMap(g => choicesFor(g.provider, g.rows.map(r => r.model)));
  const currentModel = groups.find(g => g.provider.id === selection.instanceId)?.rows.find(r => r.isCurrent)?.model;
  const current = choices.find(c => c.provider.id === selection.instanceId && c.model === currentModel);
  const initial = current && selectRoute(current, selection.options?.effort);
  const pending = draft ?? chosen ?? initial;
  const item = choices.find(c => matches(c, pending)) ?? current ?? choices[0];
  const route = item && selectRoute(item, matches(item, pending) ? pending?.effort : undefined);
  const same = item === current && route?.effort === initial?.effort;
  const available = canChange && (choices.length > 1 || !!item?.model.efforts?.length || !!chosen);

  async function apply() {
    if (locked.current || !route || !canChange) return;
    if (same || once || !canSave) {
      choose(same ? undefined : route);
      close();
      return;
    }
    if (!transport?.setThreadModel) return;
    locked.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await transport.setThreadModel(host.id, threadId, route.instanceId, route.model, newRequestId(), route.effort ?? '');
      choose();
      close();
    } catch { setFailed(true); }
    finally { locked.current = false; setBusy(false); }
  }
  return <Menu expandable large busy={busy} title={copy.modelQuota} subtitle={host.name} close={close}
    footer={available && <View style={[s.inset, s.form]}>
      {failed && <Notice message={copy.modelFailed} retry={() => { setFailed(false); reload(); }} />}
      {canSave ? <View style={shared.bar}>
        <Text style={[shared.body, shared.flex, { color: t.ink }]}>{copy.onlyNext}</Text>
        <Switch testID="model-next-only" accessibilityLabel={copy.onlyNext} disabled={busy} value={once} onValueChange={setOnce} />
      </View> : <Text style={[shared.meta, { color: t.secondary }]}>{copy.nextOnly}</Text>}
      <Button label={copy.apply} testID="model-apply" busy={busy} disabled={!route || (same && !chosen)} onPress={() => void apply()} />
    </View>}>
    {!providers ? <ActivityIndicator /> : !item || !route ? <Notice message={copy.noModels} retry={reload} /> : <>
      <RoutePicker choices={choices} current={current} item={item} route={route} locked={busy || !canChange}
        setRoute={next => { setDraft(next); setFailed(false); }} />
      <View style={[s.usage, { borderColor: t.line }]}>
        {item.provider.capabilities?.accountUsage ?
          <Quota key={item.provider.id} host={host} instance={item.provider.id} updatePlan={updatePlan}
            label={agentLabel(item.provider, providers)} /> :
          <Text style={[s.inset, shared.meta, { color: t.secondary }]}>{copy.quotaMissing}</Text>}
      </View>
    </>}
  </Menu>;
}

export function NewConversation({ host, project, close, open }: MenuProps & {
  project: Project; open: (thread: VeilThread) => void;
}) {
  const { t, copy } = useUI();
  const { transport } = useSession();
  const { providers, reload } = useProviders(host);
  const [choice, select] = useState<ModelRoute>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const request = useRef<{ payload: string; key: string } | null>(null);
  const choices = providers?.filter(p => p.capabilities?.permissionModes?.includes('RUNTIME_MODE_SUPERVISED'))
    .flatMap(p => choicesFor(p, modelOptions(p))) ?? [];
  const item = choices.find(c => matches(c, choice)) ?? choices.find(c => c.provider.isDefault && c.model.isDefault) ??
    choices.find(c => c.model.isDefault) ?? choices[0];
  const selected = item && selectRoute(item, choice?.effort);
  async function create() {
    if (locked.current || !selected || !transport?.createThread) return;
    locked.current = true;
    setFailed(false);
    setBusy(true);
    const payload = JSON.stringify(selected);
    if (request.current?.payload !== payload) request.current = { payload, key: newRequestId() };
    try {
      const id = await transport.createThread(host.id, project.id, '', selected.instanceId, selected.model, request.current.key, selected.effort ?? '');
      open({ id, title: '', projectId: project.id, projectName: project.name, driver: selected.driver });
    } catch { setFailed(true); }
    finally { locked.current = false; setBusy(false); }
  }
  return <Menu expandable large busy={busy} title={copy.newThread} subtitle={project.name} close={close}
    footer={<View style={[s.inset, s.form]}>
      {failed && <Notice message={copy.createFailed} />}
      <Button label={copy.create} testID="create-thread" disabled={!selected} busy={busy} onPress={() => void create()} />
    </View>}>
    <Text style={[s.inset, shared.meta, { color: t.secondary }]}>{copy.supervised}</Text>
    {!providers ? <ActivityIndicator /> : !item || !selected ? <Notice message={copy.noModels} retry={reload} /> :
      <RoutePicker choices={choices} item={item} route={selected} setRoute={select} locked={busy} />}
  </Menu>;
}

const s = StyleSheet.create({
  inset: { marginHorizontal: 14, marginVertical: 8 },
  heading: { fontSize: 15, fontWeight: '600' },
  value: { fontSize: 16, fontWeight: '500', textAlign: 'right' },
  field: { minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  options: { borderRadius: 18, marginVertical: 5, paddingVertical: 5 },
  search: { marginHorizontal: 10, marginVertical: 6, minHeight: 42, paddingHorizontal: 12, borderRadius: 14 },
  window: { gap: 6, marginBottom: 15 },
  rail: { height: 5, borderRadius: 4 },
  agents: { gap: 8, paddingVertical: 12 },
  agent: { minHeight: 42, paddingHorizontal: 14, borderRadius: 21, borderWidth: 1, gap: 7 },
  levels: { gap: 12, marginTop: 20 },
  levelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  level: { flexGrow: 1, paddingHorizontal: 12, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  usage: { paddingTop: 5, marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  form: { gap: 14 },
});
