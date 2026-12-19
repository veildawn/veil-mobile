import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, AppState, FlatList, Image, Keyboard, Pressable, RefreshControl, StyleSheet, Text, TextInput,
  useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button, EmptyState, Icon, IconButton, InputSurface, LoadingRows, MacTitle, Menu, MenuItem, NavBar,
  Notice, shared, target, ToolbarButton, useUI,
} from './chrome';
import { IOSGlass } from './Glass';
import { threadMonitor, watchAccess } from './live';
import { ConnectionForm } from './Connect';
import { Agent } from './LibraryIcons';
import { HostList, largeHostList } from './HostList';
import { closed, inProgress, libraryRows, statusColor, threadStatus, type Filter, type LibraryRow } from './projects';
import { useSession, type Page } from './session';
import { draftKey, initialHost, projectDraftKey } from './state';
import type { Library, PairedHost } from './transport';

function useList<T>(fetch: () => Promise<T> | undefined, apply: (rows: T) => void,
  nextRefresh?: (rows: T) => number) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed' | 'retrying'>('loading');
  const [synced, setSynced] = useState<Date>();
  const reload = useRef(() => {});
  useFocusEffect(useCallback(() => {
    let active = true, pending = false, generation = 0, failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function read(silent = false) {
      if (pending || !active || (silent && AppState.currentState !== 'active')) return;
      clearTimeout(timer);
      pending = true;
      const request = generation;
      // A foreground refresh after a failure should also show progress on the retry button.
      setStatus(current => {
        if (current === 'failed' || current === 'retrying') return 'retrying';
        return silent ? current : 'loading';
      });
      try {
        const rows = await fetch();
        if (!active || request !== generation) return;
        failures = 0;
        setStatus('ready');
        if (rows) {
          apply(rows);
          if (nextRefresh) setSynced(new Date());
          if (nextRefresh) timer = setTimeout(() => void read(true), nextRefresh(rows));
        }
      } catch {
        if (!active || request !== generation) return;
        if (!silent || failures > 0) setStatus('failed');
        if (nextRefresh) timer = setTimeout(() => void read(true), Math.min(15000, 2000 * 2 ** failures++));
      } finally {
        if (request === generation) pending = false;
      }
    }
    reload.current = () => void read();
    void read();
    const subscription = nextRefresh && AppState.addEventListener('change', state => {
      if (state === 'active') void read(true);
      else {
        generation++;
        pending = false;
        clearTimeout(timer);
      }
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription?.remove();
    };
  }, [fetch, apply, nextRefresh]));
  return {
    loading: status === 'loading' || status === 'retrying',
    synced,
    failed: status === 'failed' || status === 'retrying',
    reload: () => reload.current(),
  };
}

// Push covers visible rows. Reconcile new conversations, groups and offscreen changes.
const threadViewability = { itemVisiblePercentThreshold: 1, minimumViewTime: 150 };
function threadRefreshDelay({ threads }: Library) {
  return threads.some(inProgress) ? 3000 : 5000;
}

export function Hosts({ navigation }: Page<'Hosts'>) {
  const { t, copy } = useUI();
  const { transport, hosts, setHosts, dispatch, lastModels, positions } = useSession();
  const [selected, setSelected] = useState<PairedHost>();
  const firstLoad = useRef(true);
  const load = useCallback(() => transport?.listHosts(), [transport]);
  const apply = useCallback((rows: PairedHost[]) => {
    setHosts(rows);
    // Enter a sole Mac once. Returning here must always allow adding or forgetting a Mac.
    const direct = initialHost(rows, firstLoad.current);
    firstLoad.current = false;
    if (direct) navigation.navigate('Threads', { host: direct });
  }, [navigation, setHosts]);
  const { failed, loading, reload } = useList(load, apply);

  function forget(host: PairedHost) {
    setSelected(undefined);
    if (!transport) return;
    Alert.alert(copy.forgetPrompt, copy.forgetDetail, [
      { text: copy.cancel, style: 'cancel' },
      { text: copy.forget, style: 'destructive', onPress: () => {
        void transport.forget(host.id).then(() => {
          lastModels.delete(host.id);
          for (const key of positions.keys()) if (JSON.parse(key)[0] === host.id) positions.delete(key);
          dispatch({ type: 'forget', hostId: host.id });
          setHosts(current => current.filter(item => item.id !== host.id));
          reload();
        }).catch(() => Alert.alert(copy.forgetFailed));
      } },
    ]);
  }

  if (!loading && !failed && !hosts.length) {
    return <ConnectionForm open={host => navigation.navigate('Threads', { host })} />;
  }

  return <SafeAreaView style={shared.flex}>
    <View style={shared.boundary}>
      <View style={shared.toolbar}>
        <Text accessibilityRole="header" style={[shared.title, shared.flex, { color: t.ink }]}>{copy.brand}</Text>
        {(hosts.length > 0 || failed) && <ToolbarButton name="add" label={copy.addMac} testID="host-add"
          onPress={() => navigation.navigate('Connect', {})} />}
      </View>
      <HostList loading={loading} failed={failed} reload={reload} options={setSelected}
        open={host => navigation.navigate('Threads', { host })} />
    </View>
    {selected && <Menu title={selected.name} close={() => setSelected(undefined)}>
      <MenuItem icon="thread" label={copy.threads} onPress={() => {
        setSelected(undefined);
        navigation.navigate('Threads', { host: selected });
      }} />
      <MenuItem icon={selected.mode === 'relay' ? 'relay' : 'pair'} label={copy.connection}
        testID="host-connection" detail={selected.address} onPress={() => {
          setSelected(undefined);
          navigation.navigate('Connect', { host: selected });
        }} />
      <MenuItem icon="trash" label={copy.forget} destructive onPress={() => forget(selected)} />
    </Menu>}
  </SafeAreaView>;
}

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' });

function lastActivity(ms: number | undefined, now: Date) {
  if (!ms || ms < 0) return;
  const updated = new Date(ms);
  if (Number.isNaN(updated.getTime())) return;
  if (updated.toDateString() === now.toDateString()) return time.format(updated);
  return updated.getFullYear() === now.getFullYear() ? date.format(updated) : updated.toLocaleDateString();
}

function ConversationsUnavailable({ loading, retry, settings }: {
  loading: boolean; retry: () => void; settings: () => void;
}) {
  const { t, copy } = useUI();
  const { height, fontScale } = useWindowDimensions();
  const compact = height < 650 || fontScale > 1.3;
  return <View style={s.recovery}>
    <Image source={require('../assets/illustrations/conversations-unavailable.png')}
      accessible={false} resizeMode="contain" style={compact ? s.smallMac : s.mac} />
    <Text accessibilityRole="header" accessibilityLiveRegion="polite"
      style={[s.recoveryTitle, { color: t.ink }]}>{copy.threadFailed}</Text>
    <Text style={[shared.body, s.recoveryDetail, { color: t.secondary }]}>{copy.threadFailedDetail}</Text>
    <View style={s.recoveryActions}>
      <Button icon="refresh" label={loading ? copy.reconnecting : copy.retry} testID="threads-retry"
        onPress={retry} busy={loading} />
      <Pressable accessibilityRole="button" testID="threads-connection" onPress={settings}
        style={({ pressed }) => [shared.center, s.settings, pressed && s.pressed]}>
        <Text style={[shared.meta, s.settingsLabel, { color: t.secondary }]}>{copy.connection}</Text>
      </Pressable>
    </View>
  </View>;
}

export function Threads({ navigation, route }: Page<'Threads'>) {
  const { t, copy } = useUI();
  const { transport, hosts, drafts, setHosts } = useSession();
  const host = hosts.find(item => item.id === route.params.host.id) ?? route.params.host;
  const { bottom } = useSafeAreaInsets();
  const [{ threads, projects }, setLibrary] = useState<Library>({ threads: [], projects: [] });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [filtering, setFiltering] = useState(false);
  const [expansion, setExpansion] = useState(new Map<string, boolean>());
  const [switching, setSwitching] = useState(false);
  const [liveRows, setLiveRows] = useState(false);
  const updateHost = useCallback((current: PairedHost) => {
    setHosts(rows => rows.map(item => item.id === current.id ? current : item));
  }, [setHosts]);
  const accessVersion = useRef(0);
  const refreshGrant = useCallback((live: boolean) => {
    const version = ++accessVersion.current;
    setLiveRows(live);
    if (live && transport) void transport.listHosts().then(hosts => {
      const current = hosts.find(row => row.id === host.id);
      if (current && version === accessVersion.current) updateHost(current);
    }).catch(() => {});
  }, [host.id, transport, updateHost]);
  const monitor = useMemo(() => transport && threadMonitor(transport, host.id, setLibrary, refreshGrant),
    [transport, host.id, refreshGrant]);
  const visible = useRef<string[]>([]);
  const syncRows = useRef<(() => void) | undefined>(undefined);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: LibraryRow }[] }) => {
    visible.current = viewableItems.flatMap(({ item }) => item.kind === 'thread' ? [item.thread.id] : []);
    syncRows.current?.();
  }, []);
  const load = useCallback(() => monitor?.load(), [monitor]);
  const { loading, failed, reload, synced } = useList(load, setLibrary, threadRefreshDelay);
  const canCreate = !!(transport && host.canSend && !host.singleThread);
  useFocusEffect(useCallback(() => {
    if (!transport || !monitor) return;
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function sync(active: boolean) {
      clearTimeout(timer);
      syncRows.current = active ? () => sync(true) : undefined;
      if (!active || visible.current.length) {
        stop?.();
        stop = undefined;
        monitor?.show(active ? visible.current : []);
      } else {
        monitor?.show([]);
        // A row subscription already observes permission changes. Only
        // hold a dedicated access watch when no rows are visible.
        timer = setTimeout(() => { if (!stop && transport) stop = watchAccess(transport, host.id, updateHost); }, 350);
      }
    }
    sync(AppState.currentState === 'active');
    const events = AppState.addEventListener('change', state => sync(state === 'active'));
    return () => { events.remove(); sync(false); };
  }, [host.id, transport, updateHost, monitor]));
  const rows = useMemo(() => libraryRows(threads, filter, query, expansion, copy, projects, canCreate),
    [threads, filter, query, expansion, copy, projects, canCreate]);
  useEffect(() => {
    if (!rows.length) {
      visible.current = [];
      syncRows.current?.();
    }
  }, [rows]);
  const filtered = !!query.trim() || filter !== 'all';
  const unavailable = failed && !threads.length && !projects.length && !filtered;
  const now = new Date();
  function toggle(id: string, expanded: boolean) {
    setExpansion(current => new Map(current).set(id, !expanded));
  }
  function switchMac() {
    Keyboard.dismiss();
    setSwitching(true);
  }
  const multi = hosts.length > 1;
  const activeFilter = filter !== 'all' && <Pressable accessibilityRole="button" onPress={() => setFilter('all')}
    style={({ pressed }) => [shared.bar, s.filter, pressed && s.pressed]} accessibilityLabel={copy[filter] + ', ' + copy.clearFilter}>
    <Text style={[shared.meta, { color: t.ink }]}>{copy[filter]} · {rows.length}</Text>
    <Icon name="clear" size={14} color={t.secondary} />
  </Pressable>;
  return <SafeAreaView style={shared.flex} edges={['top', 'left', 'right']}>
    <View style={shared.boundary}>
      <NavBar back={navigation.goBack}
        right={unavailable ? <View style={{ width: target }} /> :
          <ToolbarButton name="refresh" label={copy.refresh} onPress={reload} busy={loading}
            testID="threads-refresh" />}>
        <MacTitle title={copy.threads} subtitle={host.name} onPress={multi ? switchMac : undefined} />
      </NavBar>
      {(threads.length > 0 || !!query) && <View style={[shared.toolbar, s.searchRow]}>
        <InputSurface style={s.search}>
          <Icon name="search" size={17} color={t.secondary} />
          <TextInput style={[s.searchInput, { color: t.ink }]} value={query} placeholder={copy.search}
            onChangeText={setQuery} testID="thread-search" placeholderTextColor={t.secondary} accessibilityLabel={copy.search}
            selectionColor={t.ink} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
          {!!query && <IconButton name="clear" label={copy.clear} size={17} color={t.secondary} onPress={() => setQuery('')} />}
        </InputSurface>
        <ToolbarButton name="filter" label={copy.filter} testID="thread-filter"
          onPress={() => { Keyboard.dismiss(); setFiltering(true); }} />
      </View>}
      {activeFilter && IOSGlass ? <IOSGlass isInteractive style={s.filterGlass}>{activeFilter}</IOSGlass> : activeFilter}
      <FlatList data={rows} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        viewabilityConfig={threadViewability} onViewableItemsChanged={onViewableItemsChanged}
        keyExtractor={item => item.key}
        contentContainerStyle={[s.content, unavailable && s.centerRecovery, { paddingBottom: bottom + 20 }]}
        refreshControl={<RefreshControl refreshing={loading && threads.length > 0} onRefresh={reload}
          tintColor={t.secondary} colors={[t.ink]} />}
        ListEmptyComponent={unavailable ?
          <ConversationsUnavailable loading={loading} retry={reload}
            settings={() => navigation.navigate('Connect', { host })} /> :
          loading ? <LoadingRows /> :
          <EmptyState icon={filtered ? 'search' : 'thread'} title={filtered ? copy.noResults : copy.noThreads}
            body={filtered ? undefined : copy.noThreadsDetail}>
            {filtered && <Button secondary label={copy.resetResults} onPress={() => { setQuery(''); setFilter('all'); }} />}
          </EmptyState>}
        ListHeaderComponent={failed && !unavailable ?
          <View style={shared.bar}>
            <Text accessibilityLiveRegion="polite" style={[shared.small, shared.flex, { color: t.warning }]}>
              {[copy.staleList, synced && copy.lastSync.replace('{time}', synced.toLocaleTimeString()),
                liveRows && copy.statusLive].filter(Boolean).join(' · ')}
            </Text>
            <IconButton name="retry" label={copy.retry} onPress={reload} disabled={loading} />
          </View> : undefined}
        renderItem={({ item: row }) => {
          if (row.kind === 'section') {
            const attention = row.key === 'needsYou';
            return <View style={[shared.bar, s.heading]}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: row.expanded }}
                testID={'section-' + row.key} onPress={() => toggle(row.key, row.expanded)}
                style={({ pressed }) => [s.group, shared.flex, pressed && s.pressed]}>
                {attention && <Icon name="bell" size={18} color={t.warning} strong />}
                <Text style={[s.headingText, { color: t.ink }]}>{copy[row.key]}</Text>
                {(attention || !row.expanded) && <Text style={[shared.meta, s.count,
                  { color: attention ? t.warning : t.secondary }]}>{row.count}</Text>}
                <Icon name={row.expanded ? 'down' : 'chevron'} size={11} color={t.secondary} strong />
              </Pressable>
              {row.more && row.expanded && <Pressable testID="more-recent" accessibilityRole="button"
                accessibilityLabel={expansion.get('more') ? copy.showLess : copy.showAll}
                style={({ pressed }) => [s.moreLink, pressed && s.pressed]}
                onPress={() => toggle('more', !!expansion.get('more'))}>
                <Text style={[shared.meta, { color: t.secondary }]}>{expansion.get('more') ? copy.fewer : copy.viewAll}</Text>
              </Pressable>}
            </View>;
          }
          if (row.kind === 'project') return <Pressable accessibilityRole="button"
            accessibilityState={{ expanded: row.expanded }} testID={'project-' + row.key.slice(2)}
            onPress={() => toggle(row.key, row.expanded)}
            style={({ pressed }) => [s.group, s.folder, pressed && s.pressed]}>
            <Icon name={row.expanded ? 'folderOpen' : 'folder'} size={17} color={row.expanded ? t.ink : t.secondary} />
            <Text style={[shared.flex, s.projectName, { color: t.ink }]} numberOfLines={1} ellipsizeMode="middle">{row.name}</Text>
            <Text style={[shared.meta, s.count, { color: t.secondary }]}>{row.count}</Text>
            <Icon name={row.expanded ? 'down' : 'chevron'} size={12} color={t.secondary} strong />
          </Pressable>;
          if (row.kind === 'create') {
            const draft = drafts.get(projectDraftKey(host.id, row.project.id));
            const busy = draft?.status === 'sending';
            return <Pressable disabled={busy} accessibilityState={{ busy, disabled: busy }} accessibilityRole="button"
              accessibilityLabel={[copy.newThread, row.project.name, draft && (busy ? copy.sending : copy.draft)].filter(Boolean).join(', ')} testID={'new-' + row.project.id}
              onPress={() => navigation.navigate('Conversation', { host,
                thread: { id: '', title: '', projectId: row.project.id, projectName: row.project.name } })}
              style={({ pressed }) => [s.nested, s.create, { backgroundColor: pressed ? t.tint : t.paper }]}>
              <Icon name={draft ? 'draft' : 'add'} size={15} strong />
              <Text style={[s.createLabel, { color: t.ink }]}>{copy.newThread}</Text>
              {draft && <Text numberOfLines={1} style={[shared.small, { color: t.secondary }]}>
                {busy ? copy.sending : copy.draft}
              </Text>}
            </Pressable>;
          }
          if (row.kind === 'attention') return <Text style={[s.empty, shared.meta, { color: t.warning }]}>
            {copy.inAttention.replace('{n}', String(row.count))}
          </Text>;
          if (row.kind === 'empty') return <Text style={[s.empty, shared.meta, { color: t.secondary }]}>{copy.emptyProject}</Text>;
          const item = row.thread;
          const draft = host.canSend ? drafts.get(draftKey(host.id, item.id)) : undefined;
          const draftLabel = draft?.status === 'sending' ? copy.sending : copy.draft;
          const attention = !closed(item) && !!(item.needsYou || (item.pinned && item.pending));
          const timestamp = lastActivity(item.updatedAtMs, now);
          const project = row.nested ? undefined : row.subtitle ?? item.projectName?.trim();
          const state = threadStatus(item);
          const stateColor = t[statusColor(state)];
          const label = [item.title || copy.untitled, item.projectName, item.driver, item.pinned && copy.pinned,
            item.task && copy.task, copy[state], item.pending, draft && draftLabel, timestamp].filter(Boolean).join(', ');
          return <Pressable accessibilityRole="button" testID={'thread-' + item.id} accessibilityLabel={label}
            style={({ pressed }) => [s.thread, row.nested && s.nested, attention && s.attention,
              { backgroundColor: pressed ? t.tint : attention ? t.attention : t.canvas }]}
            onPress={() => navigation.navigate('Conversation', { host, thread: item })}>
            <Agent driver={item.driver} size={row.nested ? 17 : 20} />
            <View style={shared.flex}>
              <View style={s.line}>
                <Text style={[s.threadName, { color: closed(item) ? t.secondary : t.ink }]} numberOfLines={1}>
                  {item.title || copy.untitled}
                </Text>
                {item.pinned && <Icon name="pin" size={12} color={t.secondary} />}
                {item.task && <Icon name="task" size={14} color={t.secondary} />}
              </View>
              <View style={[s.line, s.note]}>
                <View style={[s.dot, { backgroundColor: stateColor }]} />
                <Text style={[shared.small, s.state, { color: stateColor }]}>{copy[state]}</Text>
                {!!project && <Text style={[shared.small, s.projectHint, { color: t.secondary }]} numberOfLines={1}>{project}</Text>}
              </View>
              {draft && <Text style={[shared.meta, s.note, { color: draft.status === 'failed' ? t.danger : t.secondary }]}
                numberOfLines={1}>{draftLabel} · {draft.text.trim().replace(/\s+/g, ' ') || draft.files?.[0]?.name}</Text>}
            </View>
            <View style={s.trailing}>
              {timestamp && <Text style={[shared.small, s.count, { color: t.secondary }]}>{timestamp}</Text>}
              {!!item.pending && <Text style={[s.badge, { backgroundColor: t.action, color: t.actionInk }]}>{item.pending}</Text>}
            </View>
          </Pressable>;
        }} />
    </View>
    {filtering && <Menu title={copy.filter} close={() => setFiltering(false)}>
      {(['all', 'needsYou', 'running'] as const).map(key =>
        <MenuItem key={key} label={copy[key]} selected={filter === key} testID={'filter-' + key}
          icon={key === 'all' ? 'thread' : key === 'running' ? 'running' : 'bell'}
          onPress={() => { setFilter(key); setFiltering(false); }} />)}
    </Menu>}
    {switching && <Menu title={copy.switchMac} close={() => setSwitching(false)} virtualized
      expandable={hosts.length >= largeHostList}>
      <HostList selected={host.id} open={item => {
        setSwitching(false);
        if (item.id !== host.id) navigation.replace('Threads', { host: item });
      }} />
    </Menu>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 20 },
  centerRecovery: { justifyContent: 'center' },
  recovery: { width: '100%', maxWidth: 360, alignSelf: 'center', alignItems: 'center',
    paddingTop: 16, paddingBottom: 52 },
  mac: { width: 204, height: 136 },
  smallMac: { width: 138, height: 92 },
  recoveryTitle: { marginTop: 24, fontSize: 23, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center' },
  recoveryDetail: { marginTop: 8, textAlign: 'center' },
  recoveryActions: { width: '100%', maxWidth: 248, marginTop: 28, gap: 8 },
  settings: { minHeight: target },
  settingsLabel: { textAlign: 'center', fontWeight: '500' },
  filterGlass: { borderRadius: 22, alignSelf: 'flex-start', marginLeft: 16, marginTop: 8 },
  filter: { minHeight: target, paddingHorizontal: IOSGlass ? 14 : 20 },
  heading: { paddingTop: 9, paddingHorizontal: 3 },
  headingText: { flexShrink: 1, fontSize: 19, fontWeight: '700', lineHeight: 26 },
  projectName: { fontSize: 16, fontWeight: '500' },
  group: { flexDirection: 'row', alignItems: 'center', minHeight: target, gap: 7 },
  folder: { gap: 13, paddingHorizontal: 5, minHeight: 48 },
  create: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, minHeight: target,
    paddingHorizontal: 12, paddingVertical: 9, marginVertical: 4 },
  createLabel: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  count: { fontVariant: ['tabular-nums'] },
  nested: { marginLeft: 34 },
  empty: { marginLeft: 34, paddingVertical: 10 },
  moreLink: { minHeight: target, justifyContent: 'center', maxWidth: '42%', minWidth: target },
  thread: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 9,
    borderRadius: 12, paddingHorizontal: 4, minHeight: target },
  threadName: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '500' },
  attention: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, marginVertical: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  state: { maxWidth: '94%', fontWeight: '500' },
  projectHint: { flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  trailing: { alignItems: 'flex-end', gap: 4, maxWidth: '32%' },
  badge: { fontSize: 12, fontWeight: '600', minWidth: 19, lineHeight: 19, textAlign: 'center',
    borderRadius: 10, paddingHorizontal: 5, overflow: 'hidden' },
  pressed: { opacity: 0.5 },
  note: { marginTop: 3 },
  searchRow: { marginTop: 4, marginBottom: 2 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingLeft: 14 },
  searchInput: { flex: 1, minHeight: target, fontSize: 16, paddingVertical: 10, paddingRight: 12 },
});
