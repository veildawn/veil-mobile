import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon, IconButton, InputSurface, LoadingRows, MenuItem, Notice, shared, target, useUI } from './chrome';
import { hostDetail, hostMonitor } from './hostStatus';
import { Computer } from './LibraryIcons';
import { useSession } from './session';
import type { PairedHost } from './transport';

const viewabilityConfig = { itemVisiblePercentThreshold: 1 };
const key = (host: PairedHost) => host.id;
export const largeHostList = 7;

type Actions = {
  open: (host: PairedHost) => void;
  options?: (host: PairedHost) => void;
  selected?: string;
};

function HostRow({ host, monitor, open, options, selected }: Actions & {
  host: PairedHost; monitor: ReturnType<typeof hostMonitor>;
}) {
  const { t, copy } = useUI();
  const status = useSyncExternalStore(
    useCallback(listener => monitor.subscribe(host.id, listener), [monitor, host.id]),
    () => monitor.get(host.id),
  );
  const detail = hostDetail(host, status, copy);
  if (!options) return <MenuItem leading={<Computer host={host} status={status} size={36} />} label={host.name}
    detail={detail} selected={host.id === selected} onPress={() => open(host)} />;
  return <View style={[s.row, { borderColor: t.line }]}>
    <Pressable accessibilityRole="button" style={({ pressed }) => [s.host, pressed && s.pressed]}
      accessibilityLabel={host.name + ', ' + detail} onPress={() => open(host)}>
      <Computer host={host} status={status} />
      <View style={shared.flex}>
        <Text style={[shared.label, { color: t.ink }]} numberOfLines={2}>{host.name}</Text>
        <Text style={[shared.meta, s.note, { color: t.secondary }]}>{detail}</Text>
      </View>
    </Pressable>
    <IconButton name="more" color={t.secondary} label={copy.macOptions + ', ' + host.name} onPress={() => options(host)} />
  </View>;
}

export function HostList({ reload, loading, failed, ...actions }: Actions & {
  reload?: () => void; loading?: boolean; failed?: boolean;
}) {
  const { t, copy } = useUI();
  const { hosts, transport } = useSession();
  const monitor = useMemo(() => hostMonitor(transport), [transport]);
  const visible = useRef<PairedHost[]>([]);
  const active = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const list = useRef<FlatList<PairedHost>>(null);
  const [query, setQuery] = useState('');
  const searchable = hosts.length >= largeHostList;
  const search = useDeferredValue(query.trim().toLowerCase());
  const rows = useMemo(() => searchable && search ? hosts.filter(host => host.name.toLowerCase().includes(search)) : hosts,
    [hosts, searchable, search]);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: PairedHost }[] }) => {
    visible.current = viewableItems.map(row => row.item);
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      if (active.current) monitor.show(visible.current);
    }, 150);
  }, [monitor]);
  // FlatList skips viewability callbacks when a search returns zero rows.
  useEffect(() => {
    if (!rows.length) {
      visible.current = [];
      monitor.show([]);
    }
  }, [monitor, rows]);
  useFocusEffect(useCallback(() => {
    function sync(foreground: boolean) {
      active.current = foreground;
      monitor.show(foreground ? visible.current : []);
    }
    sync(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', state => sync(state === 'active'));
    return () => { clearTimeout(settle.current); subscription.remove(); sync(false); };
  }, [monitor]));

  function refresh() { monitor.retry(); reload?.(); }
  function filter(value: string) {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setQuery(value);
  }
  return <>
    {searchable && <InputSurface style={[s.search, actions.options && s.inset]}>
      <Icon name="search" size={17} color={t.secondary} />
      <TextInput style={[s.input, { color: t.ink }]} value={query} placeholder={copy.searchMacs}
        onChangeText={filter} placeholderTextColor={t.secondary} accessibilityLabel={copy.searchMacs}
        selectionColor={t.ink} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
      {!!query && <IconButton name="clear" label={copy.clear} size={17} color={t.secondary} onPress={() => filter('')} />}
    </InputSurface>}
    <FlatList ref={list} data={rows} keyExtractor={key} contentContainerStyle={actions.options && s.content}
      style={!actions.options && !searchable ? s.compact : undefined} keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets windowSize={5} initialNumToRender={12}
      viewabilityConfig={viewabilityConfig} onViewableItemsChanged={onViewableItemsChanged}
      refreshControl={transport && reload ? <RefreshControl refreshing={!!loading && hosts.length > 0} onRefresh={refresh}
        tintColor={t.secondary} colors={[t.ink]} /> : undefined}
      ListHeaderComponent={actions.options && rows.length ? <Text accessibilityRole="header"
        style={[shared.meta, s.section, { color: t.secondary }]}>{copy.yourMacs}</Text> : undefined}
      ListEmptyComponent={loading ? <LoadingRows /> : search ? <Text style={[shared.meta, s.section, { color: t.secondary }]}>
        {copy.noMatches}</Text> : undefined}
      ListFooterComponent={failed ? <Notice message={copy.hostsFailed} retry={refresh} /> : undefined}
      renderItem={({ item }) => <HostRow host={item} monitor={monitor} {...actions} />} />
  </>;
}

const s = StyleSheet.create({
  section: { fontWeight: '500', paddingTop: 18, paddingBottom: 5 },
  content: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 20 },
  compact: { flexGrow: 0 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center' },
  host: { flex: 1, gap: 16, flexDirection: 'row', alignItems: 'center', minHeight: 78, paddingVertical: 14 },
  pressed: { opacity: 0.5 },
  note: { marginTop: 3 },
  inset: { marginHorizontal: 18 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingLeft: 14, marginVertical: 4 },
  input: { flex: 1, minHeight: target, fontSize: 16, paddingVertical: 10, paddingRight: 12 },
});
