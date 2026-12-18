import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, AppState, FlatList, Keyboard, Pressable, RefreshControl, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button, EmptyState, Icon, IconButton, InputSurface, LoadingRows, Menu, MenuItem, NavBar, Notice, shared, target, useUI,
} from './chrome';
import { IOSGlass } from './Glass';
import { NewConversation } from './Models';
import { watchAccess } from './live';
import { ConnectionForm } from './Connect';
import { Computer, Agent, hostDetail } from './LibraryIcons';
import { closed, libraryRows, type Filter } from './projects';
import { useSession, type Page } from './session';
import { draftKey, initialHost } from './state';
import type { Library, PairedHost, Project, VeilThread } from './transport';

function useList<T>(fetch: () => Promise<T> | undefined, apply: (rows: T) => void,
  nextRefresh?: (rows: T) => number) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const reload = useRef(() => {});
  useFocusEffect(useCallback(() => {
    let active = true, pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function read(silent = false) {
      if (pending || !active || (silent && AppState.currentState !== 'active')) return;
      clearTimeout(timer);
      pending = true;
      if (!silent) setLoading(true);
      try {
        const rows = await fetch();
        if (!active) return;
        setFailed(false);
        if (rows) {
          apply(rows);
          if (nextRefresh) timer = setTimeout(() => void read(true), nextRefresh(rows));
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    }
    reload.current = () => void read();
    void read();
    const subscription = nextRefresh && AppState.addEventListener('change', state => {
      if (state === 'active') void read(true);
      else clearTimeout(timer);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription?.remove();
    };
  }, [fetch, apply, nextRefresh]));
  return { loading, failed, reload: () => reload.current() };
}

function threadRefreshDelay({ threads: rows }: Library) {
  return rows.some(row => !closed(row) && (row.status === 'running' || row.status === 'queued')) ? 15000 : 60000;
}

export function Hosts({ navigation }: Page<'Hosts'>) {
  const { t, copy } = useUI();
  const { transport, hosts, setHosts, dispatch } = useSession();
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
      <View style={s.homeBar}>
        <Text accessibilityRole="header" style={[shared.title, shared.flex, { color: t.ink }]}>{copy.brand}</Text>
        {(hosts.length > 0 || failed) && <IconButton name="add" label={copy.addMac} testID="host-add"
          raised size={17} onPress={() => navigation.navigate('Connect', {})} />}
      </View>
      <FlatList data={hosts} keyExtractor={host => host.id} contentContainerStyle={s.content}
        refreshControl={transport ? <RefreshControl refreshing={loading && hosts.length > 0} onRefresh={reload}
          tintColor={t.secondary} colors={[t.ink]} /> : undefined}
        ListHeaderComponent={hosts.length ? <Text accessibilityRole="header"
          style={[shared.meta, s.section, { color: t.secondary }]}>{copy.yourMacs}</Text> : undefined}
        ListEmptyComponent={loading ? <LoadingRows /> : undefined}
        ListFooterComponent={failed ? <Notice message={copy.hostsFailed} retry={reload} /> : undefined}
        renderItem={({ item }) => <View style={[s.row, { borderColor: t.line }]}>
          <Pressable accessibilityRole="button" style={({ pressed }) => [s.host, pressed && s.pressed]}
            accessibilityLabel={item.name + ', ' + hostDetail(item, copy)}
            onPress={() => navigation.navigate('Threads', { host: item })}>
            <Computer host={item} />
            <View style={shared.flex}>
              <Text style={[shared.label, { color: t.ink }]} numberOfLines={2}>{item.name}</Text>
              <Text style={[shared.meta, s.note, { color: t.secondary }]}>
                {hostDetail(item, copy)}
              </Text>
            </View>
          </Pressable>
          <IconButton name="more" color={t.secondary} label={copy.macOptions + ', ' + item.name}
            onPress={() => setSelected(item)} />
        </View>} />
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

export function Threads({ navigation, route }: Page<'Threads'>) {
  const { t, copy } = useUI();
  const { transport, hosts, drafts, setHosts } = useSession();
  const host = hosts.find(item => item.id === route.params.host.id) ?? route.params.host;
  const { bottom } = useSafeAreaInsets();
  const [{ threads, projects }, setLibrary] = useState<Library>({ threads: [], projects: [] });
  const [creating, setCreating] = useState<Project>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [filtering, setFiltering] = useState(false);
  const [expansion, setExpansion] = useState(new Map<string, boolean>());
  const [switching, setSwitching] = useState(false);
  const load = useCallback(() => transport?.library?.(host.id) ??
    transport?.listThreads(host.id).then(threads => ({ threads, projects: [] })), [transport, host.id, host.canCreate]);
  const { loading, failed, reload } = useList(load, setLibrary, threadRefreshDelay);
  const canCreate = !!(host.canSend !== false && host.canCreate && transport?.createThread);
  useEffect(() => { if (!canCreate) setCreating(undefined); }, [canCreate]);
  useFocusEffect(useCallback(() => {
    if (!transport?.subscribeAccess) return;
    let stop: (() => void) | undefined;
    function sync(active: boolean) {
      stop?.();
      stop = active && transport ? watchAccess(transport, host.id, current => {
        setHosts(rows => rows.map(item => item.id === current.id ? current : item));
      }) : undefined;
    }
    sync(AppState.currentState === 'active');
    const events = AppState.addEventListener('change', state => sync(state === 'active'));
    return () => { events.remove(); stop?.(); };
  }, [host.id, transport, setHosts]));
  const rows = useMemo(() => libraryRows(threads, filter, query, expansion, copy, projects, canCreate),
    [threads, filter, query, expansion, copy, projects, canCreate]);
  const filtered = !!query.trim() || filter !== 'all';
  const now = new Date();
  function toggle(id: string, expanded: boolean) {
    setExpansion(current => new Map(current).set(id, !expanded));
  }
  function switchMac() {
    Keyboard.dismiss();
    setSwitching(true);
    // The latest successful request may have selected a different transport.
    void transport?.listHosts().then(setHosts).catch(() => {});
  }
  const multi = hosts.length > 1;
  const activeFilter = filter !== 'all' && <Pressable accessibilityRole="button" onPress={() => setFilter('all')}
    style={[shared.bar, s.filter]} accessibilityLabel={copy[filter] + ', ' + copy.clearFilter}>
    <Text style={[shared.meta, { color: t.ink }]}>{copy[filter]} · {rows.length}</Text>
    <Icon name="clear" size={14} color={t.secondary} />
  </Pressable>;
  const filterButton = <IconButton name="filter" raised={!!IOSGlass} label={copy.filter} size={17}
    color={filter === 'all' ? t.secondary : t.ink}
    onPress={() => { Keyboard.dismiss(); setFiltering(true); }} testID="thread-filter" />;

  return <SafeAreaView style={shared.flex} edges={['top', 'left', 'right']}>
    <View style={shared.boundary}>
      <NavBar title={copy.threads} subtitle={host.name} back={navigation.goBack}
        onTitlePress={multi ? switchMac : undefined}
        right={<IconButton name="refresh" label={copy.refresh} onPress={reload} busy={loading}
          size={16} raised testID="threads-refresh" />} />
      {(threads.length > 0 || !!query) && <View style={s.searchRow}>
        <InputSurface style={s.search}>
          <Icon name="search" size={17} color={t.secondary} />
          <TextInput style={[s.searchInput, { color: t.ink }]} value={query} placeholder={copy.search}
            onChangeText={setQuery} testID="thread-search" placeholderTextColor={t.secondary} accessibilityLabel={copy.search}
            selectionColor={t.ink} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
          {!!query && <IconButton name="clear" label={copy.clear} size={17} color={t.secondary} onPress={() => setQuery('')} />}
          {!IOSGlass && filterButton}
        </InputSurface>
        {!!IOSGlass && filterButton}
      </View>}
      {activeFilter && IOSGlass ? <IOSGlass isInteractive style={s.filterGlass}>{activeFilter}</IOSGlass> : activeFilter}
      <FlatList data={rows} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        keyExtractor={item => item.key} contentContainerStyle={[s.content, { paddingBottom: bottom + 20 }]}
        refreshControl={<RefreshControl refreshing={loading && threads.length > 0} onRefresh={reload}
          tintColor={t.secondary} colors={[t.ink]} />}
        ListEmptyComponent={failed ? undefined : loading ? <LoadingRows /> :
          <EmptyState icon={filtered ? 'search' : 'thread'} title={filtered ? copy.noResults : copy.noThreads}
            body={filtered ? undefined : copy.noThreadsDetail}>
            {filtered && <Button secondary label={copy.resetResults} onPress={() => { setQuery(''); setFilter('all'); }} />}
          </EmptyState>}
        ListFooterComponent={!filtered && host.canSend && host.canCreate === false && transport?.createThread ?
          <Text style={[shared.meta, s.empty, { color: t.secondary }]}>{copy.upgradeCreation}</Text> : undefined}
        ListHeaderComponent={failed ? <Notice message={copy.threadFailed} retry={reload} /> : undefined}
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
          if (row.kind === 'create') return <Pressable accessibilityRole="button"
            accessibilityLabel={copy.newThread + ', ' + row.project.name} testID={'new-' + row.project.id}
            onPress={() => setCreating(row.project)}
            style={({ pressed }) => [s.nested, s.create, { backgroundColor: pressed ? t.tint : t.paper }]}>
            <Icon name="add" size={15} strong />
            <Text style={[s.createLabel, { color: t.ink }]}>{copy.newThread}</Text>
          </Pressable>;
          if (row.kind === 'empty') return <Text style={[s.empty, shared.meta, { color: t.secondary }]}>{copy.emptyProject}</Text>;
          const item = row.thread;
          const draft = host.canSend === false ? undefined : drafts.get(draftKey(host.id, item.id));
          const status = draft?.status === 'sending' ? copy.sending : copy.draft;
          const attention = !closed(item) && !!(item.needsYou || (item.pinned && item.pending));
          const timestamp = lastActivity(item.updatedAtMs, now);
          const project = row.nested ? undefined : row.subtitle ?? item.projectName?.trim();
          const state = closed(item) ? item.lifecycle : item.status !== 'idle' ? item.status : undefined;
          const stateColor = state === 'failed' ? t.danger : state === 'running' ? t.addition :
            attention || state === 'waiting' || state === 'blocked' ? t.warning : t.secondary;
          const label = [item.title || copy.untitled, item.projectName, item.driver, item.pinned && copy.pinned,
            item.task && copy.task, state && copy[state], item.pending, draft && status, timestamp].filter(Boolean).join(', ');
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
              {!!(project || state) && <View style={[s.line, s.note]}>
                {!!project && <Text style={[shared.small, s.projectHint, { color: t.secondary }]} numberOfLines={1}>{project}</Text>}
                {!!state && <>
                  <View style={[s.dot, { backgroundColor: stateColor }]} />
                  <Text style={[shared.small, { color: stateColor, flexShrink: 1 }]}>{copy[state]}</Text>
                </>}
              </View>}
              {draft && <Text style={[shared.meta, s.note, { color: draft.status === 'failed' ? t.danger : t.secondary }]}
                numberOfLines={1}>{status} · {draft.text.trim().replace(/\s+/g, ' ')}</Text>}
            </View>
            <View style={s.trailing}>
              {timestamp && <Text style={[shared.small, s.count, { color: t.secondary }]}>{timestamp}</Text>}
              {!!item.pending && <Text style={[s.badge, { backgroundColor: t.action, color: t.actionInk }]}>{item.pending}</Text>}
            </View>
          </Pressable>;
        }} />
    </View>
    {canCreate && creating && <NewConversation host={host} project={creating} close={() => setCreating(undefined)}
      open={thread => {
        setCreating(undefined);
        navigation.navigate('Conversation', { host, thread });
      }} />}
    {filtering && <Menu title={copy.filter} close={() => setFiltering(false)}>
      {(['all', 'needsYou', 'running'] as const).map(key =>
        <MenuItem key={key} label={copy[key]} selected={filter === key} testID={'filter-' + key}
          icon={key === 'all' ? 'thread' : key === 'running' ? 'running' : 'bell'}
          onPress={() => { setFilter(key); setFiltering(false); }} />)}
    </Menu>}
    {switching && <Menu title={copy.switchMac} close={() => setSwitching(false)}>
      {hosts.map(item => <MenuItem key={item.id} leading={<Computer host={item} size={36} />} label={item.name}
        detail={hostDetail(item, copy)} selected={item.id === host.id}
        onPress={() => {
          setSwitching(false);
          if (item.id !== host.id) navigation.replace('Threads', { host: item });
        }} />)}
    </Menu>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  homeBar: { flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingLeft: 20, paddingRight: IOSGlass ? 16 : 13 },
  section: { fontWeight: '500', paddingTop: 18, paddingBottom: 5 },
  content: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 20 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center' },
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
  host: { flex: 1, gap: 16, flexDirection: 'row', alignItems: 'center', minHeight: 78, paddingVertical: 14 },
  thread: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 9,
    borderRadius: 12, paddingHorizontal: 4, minHeight: target },
  threadName: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '500' },
  attention: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, marginVertical: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  projectHint: { flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  trailing: { alignItems: 'flex-end', gap: 4, maxWidth: '32%' },
  badge: { fontSize: 12, fontWeight: '600', minWidth: 19, lineHeight: 19, textAlign: 'center',
    borderRadius: 10, paddingHorizontal: 5, overflow: 'hidden' },
  pressed: { opacity: 0.5 },
  note: { marginTop: 3 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 8, marginBottom: 2 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingLeft: 14 },
  searchInput: { flex: 1, minHeight: target, fontSize: 16, paddingVertical: 10, paddingRight: 12 },
});
