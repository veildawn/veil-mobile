import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, IconButton, Menu, MenuItem, Notice, shared, useUI } from './chrome';
import { Agent } from './LibraryIcons';
import { useSession } from './session';
import { newRequestId } from './useConversation';
import type { ModelRoute, PairedHost, Project, VeilThread } from './transport';
import { strings, type Copy } from './copy';

type Provider = {
  id: string; driver: string; capabilities?: { accountUsage?: boolean; permissionModes?: string[] };
  models?: { id: string; displayName?: string; isDefault?: boolean }[];
};
type Window = {
  scope?: string; kind?: string; windowMinutes?: string; resetsAtMs?: string;
  preciseUsedPercent?: number; usedPercent?: number; remainingAmount?: string;
  usedAmount?: string; limitAmount?: string;
};
type Account = {
  usage?: Window[];
  credits?: { amount?: string; unlimited?: boolean; available?: boolean };
};

function useProviders(host: PairedHost) {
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
  return { providers, reload: () => retry(n => n + 1) };
}

function period(window: Window, copy: Copy) {
  const minutes = Number(window.windowMinutes);
  if (!minutes) return window.kind === 'KIND_MONTHLY' ? copy.monthly : '';
  if (!(minutes % 1440)) return minutes / 1440 + copy.days;
  return minutes % 60 ? minutes + copy.minutes : minutes / 60 + copy.hours;
}

function Quota({ host, instance }: { host: PairedHost; instance: string }) {
  const { copy, t } = useUI();
  const { transport } = useSession();
  const [account, set] = useState<Account | null>();
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    void transport?.usage?.(host.id, instance).then(raw => {
      if (active) set(JSON.parse(raw).account ?? {});
    }).catch(() => { if (active) set(null); });
    return () => { active = false; };
  }, [attempt, host.id, instance, transport]);
  const zh = copy === strings('zh');
  const credit = account?.credits;
  return <View style={s.inset}>
    <View style={shared.bar}>
      <Text style={[s.heading, shared.flex, { color: t.ink }]}>{copy.quota}</Text>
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
export function ModelMenu({ host, selection, chosen, canChange, choose, close }: MenuProps & {
  selection: { instanceId: string; model?: string }; chosen?: ModelRoute;
  canChange: boolean; choose: (route?: ModelRoute) => void;
}) {
  const { copy, t } = useUI();
  const { providers, reload } = useProviders(host);
  const provider = providers?.find(p => p.id === selection.instanceId);
  const current = selection.model || provider?.models?.find(m => m.isDefault)?.id;
  const models = provider?.models ?? [];
  return <Menu title={copy.modelQuota} subtitle={host.name} close={close}>
    {!providers ? <ActivityIndicator /> : !provider ? <Notice message={copy.noModels} retry={reload} /> : <>
      {provider.capabilities?.accountUsage ? <Quota host={host} instance={provider.id} /> :
        <Text style={[s.inset, shared.meta, { color: t.secondary }]}>{copy.quotaMissing}</Text>}
      <View style={[s.inset, s.modelHeader, { borderColor: t.line }]}>
        <Text style={[s.heading, { color: t.ink }]}>{copy.model}</Text>
        {canChange && models.length > 1 && <Text style={[shared.meta, { color: t.secondary }]}>{copy.nextOnly}</Text>}
      </View>
      {(!current || !models.some(m => m.id === current)) && <MenuItem label={current || copy.defaultModel}
        leading={<Agent driver={provider.driver} />} selected={!chosen} detail={copy.current}
        onPress={() => { if (canChange) choose(); close(); }} />}
      {models.filter(m => canChange || m.id === current).map(m => <MenuItem key={m.id}
        label={m.displayName || m.id} detail={m.id === current ? copy.current : undefined}
        leading={<Agent driver={provider.driver} />} selected={m.id === (chosen?.model ?? current)}
        onPress={() => {
          if (canChange) choose(m.id === current ? undefined : { instanceId: provider.id, model: m.id });
          close();
        }} />)}
    </>}
  </Menu>;
}

export function NewConversation({ host, project, close, open }: MenuProps & {
  project: Project; open: (thread: VeilThread) => void;
}) {
  const { t, copy } = useUI();
  const { transport } = useSession();
  const { providers, reload } = useProviders(host);
  const [title, setTitle] = useState('');
  const [choice, select] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const request = useRef<{ payload: string; key: string } | null>(null);
  const options = providers?.filter(p => p.capabilities?.permissionModes?.includes('RUNTIME_MODE_SUPERVISED'))
    .flatMap(provider => (provider.models?.length ? provider.models : [{ id: '', displayName: copy.defaultModel }])
      .map(model => ({ provider, model, key: JSON.stringify([provider.id, model.id]) }))) ?? [];
  const selected = options.find(o => o.key === choice) ?? options.find(o => o.model.isDefault) ?? options[0];
  async function create() {
    if (locked.current || !selected || !transport?.createThread) return;
    locked.current = true;
    Keyboard.dismiss();
    setFailed(false);
    setBusy(true);
    const payload = JSON.stringify([selected.key, title.trim()]);
    if (request.current?.payload !== payload) request.current = { payload, key: newRequestId() };
    try {
      const id = await transport.createThread(host.id, project.id, title.trim(), selected.provider.id,
        selected.model.id, request.current.key);
      open({ id, title: title.trim(), projectId: project.id, projectName: project.name, driver: selected.provider.driver });
    } catch { setFailed(true); }
    finally { locked.current = false; setBusy(false); }
  }
  return <Menu title={copy.newThread} subtitle={project.name} close={() => { if (!locked.current) close(); }}>
    <View style={[s.inset, s.form]}>
      <TextInput value={title} onChangeText={setTitle} editable={!busy} placeholder={copy.createTitle}
        accessibilityLabel={copy.createTitle} testID="new-thread-title" maxLength={64} returnKeyType="done"
        placeholderTextColor={t.secondary} style={[s.field, { color: t.ink, backgroundColor: t.paper }]} />
      <Text style={[shared.meta, { color: t.secondary }]}>{copy.supervised}</Text>
      {failed && <Notice message={copy.createFailed} />}
      <Button label={copy.create} testID="create-thread" disabled={!selected} busy={busy} onPress={() => void create()} />
      <Text style={[s.heading, { color: t.ink }]}>{copy.model}</Text>
    </View>
    {!providers ? <ActivityIndicator /> : !options.length ? <Notice message={copy.noModels} retry={reload} /> :
      options.map(({ provider, model, key }) => <MenuItem key={key} selected={key === selected?.key}
        label={model.displayName || model.id} detail={providers.filter(p => p.driver === provider.driver).length > 1 ?
          provider.driver + ' · ' + provider.id.slice(-6) : provider.driver} leading={<Agent driver={provider.driver} />}
        onPress={() => { if (!busy) select(key); }} />)}
  </Menu>;
}

const s = StyleSheet.create({
  inset: { marginHorizontal: 14, marginVertical: 8 },
  heading: { fontSize: 15, fontWeight: '600' },
  window: { gap: 6, marginBottom: 15 },
  rail: { height: 5, borderRadius: 4 },
  modelHeader: { paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, gap: 6 },
  field: { paddingHorizontal: 16, minHeight: 48, fontSize: 16, borderRadius: 14 },
  form: { gap: 14 },
});
