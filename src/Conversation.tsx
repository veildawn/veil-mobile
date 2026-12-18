import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  StyleSheet, Text, View, type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Icon, IconButton, LoadingRows, Menu, NavBar, Notice, shared, target, ToolbarButton, useUI, type ToolbarMenuSection,
} from './chrome';
import { effortLabel } from './modelCatalog';
import { ModelMenu, NewConversation } from './Models';
import { useSession } from './session';
import { Composer } from './Composer';
import { appendToDraft, quoteReply } from './message';
import { MessageBody } from './MessageBody';
import type { Page } from './session';
import { timelineRows, type TimelineRow } from './timeline';
import { Glass } from './Glass';
import { DetailReader } from './ActivityDetail';
import { DisclosureProvider } from './Disclosure';
import { ActivityStep, MessageExtras, transcriptLine } from './Activity';
import { ThinkingOrb } from './ThinkingOrb';
import { PermissionMenu, RenameThread } from './ThreadSettings';
import type { ThreadAction } from './transport';
import { newRequestId, useConversation } from './useConversation';

const maintainPosition = { minIndexForVisible: 1 };

function ConversationTitle({ title, mac, project, signal }: {
  title: string; mac: string; project?: string; signal?: 'live' | 'reconnecting';
}) {
  const { t, copy } = useUI();
  const reconnecting = signal === 'reconnecting';
  const label = [title, mac, project, signal && copy[signal]].filter(Boolean).join(', ');
  const subtitleStyle = [s.subtitle, { color: t.secondary }];
  return <View accessible accessibilityRole="header" accessibilityLabel={label} style={s.titleArea} testID="conversation-title">
    <View>
      <Text numberOfLines={1} ellipsizeMode="clip" style={[s.title, { color: t.ink }]}>{title}</Text>
      <View pointerEvents="none" style={[s.titleFade, {
        backgroundImage: `linear-gradient(to right, ${t.canvas}00, ${t.canvas})`,
      }]} />
    </View>
    {reconnecting ? <Text numberOfLines={1} style={[s.subtitle, { color: t.warning }]}>{copy.reconnecting}</Text> :
      <View style={s.context}>
        {!!mac && <Text numberOfLines={1} style={[subtitleStyle, { flexShrink: 1 }]}>{mac}</Text>}
        {!!mac && !!project && <Text style={subtitleStyle}>·</Text>}
        {!!project && <Text numberOfLines={1} style={[subtitleStyle, !!mac && s.project]}>{project}</Text>}
      </View>}
  </View>;
}

export function Conversation({ navigation, route }: Page<'Conversation'>) {
  const { t, copy } = useUI();
  const { thread } = route.params;
  const { transport, hosts } = useSession();
  const host = hosts.find(item => item.id === route.params.host.id) ?? route.params.host;
  const chat = useConversation(host, thread);
  const { messages, loading, failed, canSend, sending, draft, edit } = chat;
  const fresh = !messages.length && !chat.olderCursor && canSend;
  const title = (chat.thread ? chat.thread.title : thread.title) || (fresh ? copy.newThread : copy.untitled);
  const rows = useMemo(() => timelineRows(messages), [messages]);
  const [panel, setPanel] = useState<'permissions' | 'rename' | 'models' | 'new' | 'subagents' | 'changes' | 'files'>();
  const selection = chat.thread?.selection;
  const models = transport?.providers && selection?.instanceId;
  const effort = chat.model ? chat.model.effort : selection?.options?.effort;
  const modelName = chat.model ? copy.nextModel + ' ' + (chat.model.displayName || chat.model.model || copy.defaultModel)
    : selection?.model || chat.thread?.driver || copy.model;
  const modelLabel = effort ? modelName + ' · ' + effortLabel(effort, copy) : modelName;
  const project = host.canCreate && host.canSend !== false && transport?.createThread && transport.providers && thread.projectId
    ? { id: thread.projectId, name: thread.projectName || copy.unknownProject } : undefined;
  const signal = chat.reconnecting ? 'reconnecting' : chat.live && chat.thread ? 'live' : undefined;
  function openModels() {
    Keyboard.dismiss();
    setPanel('models');
  }
  const pending = chat.thread?.pendingRequests || chat.thread?.status === 'THREAD_STATUS_WAITING_APPROVAL' ||
    chat.thread?.status === 'THREAD_STATUS_WAITING_ANSWER';
  const starting = fresh && !failed && !chat.reconnecting && !chat.working && !pending && !chat.waiting;
  const [compact, setCompact] = useState(false);
  const details = useMemo(() => ({
    subagents: messages.filter(m => m.item?.toolCall?.subagent),
    changes: messages.filter(m => m.item?.fileChanges?.length),
    files: messages.filter(m => m.item?.attachments?.length),
  }), [messages]);
  const [showLatest, setShowLatest] = useState(false);
  const [copied, setCopied] = useState(false);
  const list = useRef<FlatList<TimelineRow>>(null);
  const input = useRef<TextInputInstance>(null);
  const follow = useRef(true);
  const gesture = useRef(false);
  const [unread, setUnread] = useState(false);
  const lastRow = rows.at(-1);
  const tail = lastRow?.activity?.at(-1) ?? lastRow;
  const seen = useRef(tail);
  useEffect(() => {
    if (!follow.current && seen.current && tail && (seen.current.id !== tail.id || seen.current.text !== tail.text)) {
      setUnread(true);
    }
    seen.current = tail;
  }, [tail]);
  const viewport = useRef(0);
  const viewportView = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  const disclosureLimit = useRef<number | null>(null);
  // Reveal the tapped row's contents without scrolling its heading offscreen.
  // Keep the limit through asynchronous detail loads, until scrolling or a new reply.
  const anchorActivity = useCallback((pageY: number) => {
    const top = viewportView.current?.getBoundingClientRect().y ?? 0;
    disclosureLimit.current = offset.current + Math.max(0, pageY - top - viewport.current * 0.3);
  }, []);
  useEffect(() => { disclosureLimit.current = null; }, [tail?.id, tail?.text]);

  const currentText = useRef('');
  currentText.current = draft?.text ?? '';

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const insert = useCallback((result: string) => {
    edit(result);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelection(result.length, result.length);
    });
  }, [edit]);
  const quote = useCallback((text: string) => insert(quoteReply(currentText.current, text)), [insert]);
  const reuse = useCallback((text: string) => insert(appendToDraft(currentText.current, text)), [insert]);

  function latest(animated = true) {
    disclosureLimit.current = null;
    gesture.current = false;
    setUnread(false);
    follow.current = true;
    setShowLatest(false);
    list.current?.scrollToEnd({ animated });
  }

  function trackPosition(distance: number, settled: boolean) {
    // Layout/streaming events never re-enable follow while reading history.
    const near = distance < 40;
    if (settled) follow.current = near;
    setShowLatest(!near);
    if (near) setUnread(false);
  }

  async function copyText(text: string) {
    try {
      await Clipboard.setStringAsync(text);
      setCopied(true);
    } catch { Alert.alert(copy.copyFailed); }
  }

  const copyLoaded = messages.length ? () => void copyText(messages.map(m => transcriptLine(m, copy)).join('\n\n')) : undefined;

  function createThread() {
    if (project) setPanel('new');
    else Alert.alert(copy.newChat, host.canCreate && !thread.projectId ? copy.chooseProject : copy.upgradeCreation);
  }

  const copyId = () => void copyText(thread.id);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const pinned = chat.thread ? !!chat.thread.pinned : !!thread.pinned;
  const pin = pinned ? copy.unpin : copy.pin;
  function allowed() {
    if (host.canManage && transport?.manageThread) return true;
    Alert.alert(copy.manageAccess, transport?.manageThread ? copy.manageOnMac : copy.updateBuild);
    return false;
  }
  async function manage(action: ThreadAction, value: string) {
    if (savingRef.current || !allowed() || !transport?.manageThread) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await transport.manageThread(host.id, thread.id, action, value, newRequestId());
      setPanel(undefined);
      chat.refresh();
    } catch { Alert.alert(copy.changeFailed); }
    finally { savingRef.current = false; setSaving(false); }
  }
  function toggleArchive() {
    if (!allowed()) return;
    if (archived) return void manage('archive', 'false');
    Alert.alert(copy.archivePrompt, title, [
      { text: copy.cancel, style: 'cancel' },
      { text: copy.archive, style: 'destructive', onPress: () => void manage('archive', 'true') },
    ]);
  }
  const archived = chat.thread?.lifecycle ? chat.thread.lifecycle === 'THREAD_LIFECYCLE_ARCHIVED' : thread.lifecycle === 'archived';
  const archive = archived ? copy.restore : copy.archive;
  const menu: ToolbarMenuSection[] = [
    { items: [{ icon: 'draft', label: copy.newChat, onPress: createThread }] },
    { title, items: [
      { icon: 'pin', label: pin, onPress: () => void manage('pin', String(!pinned)) },
      { icon: 'pencil', label: copy.rename, onPress: () => { if (allowed()) setPanel('rename'); } },
      { icon: 'copy', label: copy.copyThreadId, onPress: copyId },
      { icon: 'archive', label: archive, destructive: !archived, onPress: toggleArchive },
    ] },
    { items: [
      { icon: 'subagents', label: copy.subagents, onPress: () => setPanel('subagents') },
      { icon: 'changes', label: copy.threadChanges, onPress: () => setPanel('changes') },
      { icon: 'folder', label: copy.files, onPress: () => setPanel('files') },
    ] },
  ];

  return <SafeAreaView style={shared.flex}>
    <KeyboardAvoidingView style={shared.boundary} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar back={navigation.goBack}
        right={<ToolbarButton name="refresh" label={copy.refresh} testID="conversation-refresh"
          busy={!!loading || saving} disabled={sending} onPress={chat.refresh}
          trailing={{ name: 'more', label: copy.actions, testID: 'conversation-options', menu }} />}>
        {starting ? <View style={shared.flex} /> :
          <ConversationTitle title={title} mac={host.name} project={thread.projectName} signal={signal} />}
      </NavBar>
      {failed && <View style={s.inset}><Notice message={copy.conversationFailed} retry={chat.refresh} /></View>}
      <View ref={viewportView} style={shared.flex} onLayout={({ nativeEvent }) => {
        viewport.current = nativeEvent.layout.height;
        setCompact(viewport.current < 400);
        if (follow.current && messages.length) latest(false);
      }}>
        <DisclosureProvider anchor={anchorActivity}>
        <DetailReader.Provider value={chat.readDetail}>
        <FlatList ref={list} data={rows} keyExtractor={message => message.id} style={shared.flex}
          keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          maintainVisibleContentPosition={maintainPosition} contentContainerStyle={[s.timeline, !rows.length && s.emptyTimeline]}
          onScrollBeginDrag={() => { disclosureLimit.current = null; gesture.current = true; follow.current = false; }}
          onMomentumScrollBegin={() => { gesture.current = true; follow.current = false; }}
          onScrollEndDrag={({ nativeEvent: e }) => {
            gesture.current = false;
            trackPosition(e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y, true);
          }}
          onMomentumScrollEnd={({ nativeEvent: e }) => {
            if (gesture.current) trackPosition(e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y, true);
            gesture.current = false;
          }}
          onContentSizeChange={(_, height) => {
            // A streaming answer grows without changing its item ID.
            const bottom = Math.max(0, height - viewport.current);
            if (follow.current && rows.length) {
              const next = Math.min(bottom, disclosureLimit.current ?? bottom);
              list.current?.scrollToOffset({ offset: next, animated: false });
              if (disclosureLimit.current != null) trackPosition(bottom - next, true);
            } else if (disclosureLimit.current != null && bottom <= offset.current) {
              trackPosition(0, true);
            }
          }}
          onScroll={({ nativeEvent: e }) => {
            offset.current = e.contentOffset.y;
            if (gesture.current) trackPosition(e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y, false);
          }} scrollEventThrottle={32}
          ListHeaderComponent={<View>
            {chat.olderCursor && <Pressable accessibilityRole="button" accessibilityLabel={copy.older} testID="conversation-older"
              style={s.older} disabled={!!loading || chat.waiting}
              onPress={() => { follow.current = false; setShowLatest(true); void chat.older(); }}>
              {loading === 'older' ? <ActivityIndicator color={t.secondary} /> :
                <Icon name="up" color={t.secondary} size={12} />}
              <Text style={[shared.meta, { color: t.secondary }]}>{copy.older}</Text>
            </Pressable>}
          </View>}
          ListEmptyComponent={failed || chat.olderCursor || chat.working || chat.reconnecting || pending || chat.waiting
            ? undefined : loading ? <LoadingRows /> :
            <View style={[shared.center, compact ? s.compact : s.empty]} testID="conversation-empty">
              <Image source={require('../assets/illustrations/project.png')} style={compact ? s.smallFolder : s.folder}
                resizeMode="contain" accessible={false} />
              <Text accessibilityRole="header" numberOfLines={2} ellipsizeMode="middle"
                style={[s.emptyTitle, compact && s.smallTitle, { color: t.ink }]}>
                {starting ? thread.projectName?.trim() || title : copy.noMessages}
              </Text>
            </View>}
          renderItem={({ item, index }) => <MessageBody message={item}
            interim={item.role === 'assistant' && !!rows[index + 1]?.activity && item.item?.turnId === rows[index + 1]?.item?.turnId}
            quote={canSend && !sending ? quote : undefined}
            reuse={canSend && !sending ? reuse : undefined} />}
          ListFooterComponent={pending ? <Text style={[shared.meta, { color: t.secondary }]}>{copy.onMac}</Text> :
            chat.waiting || (chat.working && !rows.some(row =>
              row.activity?.some(m => m.item?.status === 'ITEM_STATUS_IN_PROGRESS') ||
              row.item?.status === 'ITEM_STATUS_IN_PROGRESS')) ? <View style={s.waiting}>
            <ThinkingOrb />
            <Text accessibilityLiveRegion="polite" style={[shared.meta, { color: t.secondary }]}>{chat.live ? copy.working : copy.waitingReply}</Text>
          </View> : undefined} />
        </DetailReader.Provider>
        </DisclosureProvider>
        {canSend && showLatest && !unread && !copied && <View style={s.jump}>
          <Glass radius={target / 2} color={t.surface}>
            <IconButton name="latest" testID="conversation-latest" label={copy.latest} size={18} onPress={() => latest()} />
          </Glass>
        </View>}
        {copied && <View style={[s.toast, { backgroundColor: t.action }]}>
          <Text style={[shared.meta, { color: t.actionInk }]} accessibilityLiveRegion="polite">{copy.copied}</Text>
        </View>}
      </View>
      {canSend ? <Composer draft={draft} empty={fresh}
        model={models ? { name: modelLabel, open: openModels } : undefined} input={input} onEdit={edit}
        setFiles={chat.setFiles} canAttach={!!host.canManage && !!transport?.sendTurn}
        permissions={models && !thread.delegated && chat.thread?.workMode === 'WORK_MODE_DIRECT' ? {
          mode: chat.thread.runtimeMode,
          open: () => { Keyboard.dismiss(); setPanel('permissions'); },
        } : undefined}
        jumpToUnread={showLatest && unread ? () => latest() : undefined}
        onSend={() => { latest(); void chat.send(); }} /> :
        <View style={[s.readOnly, { backgroundColor: t.paper }]}>
          <Icon name="read" size={16} color={t.secondary} />
          <Text style={[shared.meta, shared.flex, { color: t.secondary }]}>{host.canSend !== false && chat.inactive ? copy.closedNotice : copy.readOnly}</Text>
          {showLatest && <IconButton name="latest" label={copy.latest} onPress={() => latest()}
            testID="conversation-latest" size={17} strong />}
          {copyLoaded && <IconButton name="copy" label={copy.copyThread} onPress={copyLoaded} size={18} />}
          <IconButton name="refresh" label={copy.refresh} onPress={chat.refresh} busy={!!loading} size={18} />
        </View>}
    </KeyboardAvoidingView>
    {panel === 'models' && selection && <ModelMenu host={host} threadId={thread.id} selection={selection} runtimeMode={chat.thread?.runtimeMode}
      chosen={chat.model} canChange={canSend && !draft?.requestId && !!transport?.sendWithModel &&
        !thread.delegated && chat.thread?.workMode === 'WORK_MODE_DIRECT'} choose={chat.setModel} close={() => setPanel(undefined)} />}
    {panel === 'new' && project && <NewConversation host={host} project={project} close={() => setPanel(undefined)}
      open={created => {
        setPanel(undefined);
        navigation.replace('Conversation', { host, thread: created });
      }} />}
    {panel === 'rename' && <RenameThread title={title} busy={saving} close={() => setPanel(undefined)}
      save={next => void manage('rename', next)} />}
    {panel === 'permissions' && selection && <PermissionMenu host={host} instance={selection.instanceId}
      mode={chat.thread?.runtimeMode} busy={saving} close={() => setPanel(undefined)}
      save={next => void manage('mode', next)} />}
    {(panel === 'files' || panel === 'changes' || panel === 'subagents') && <Menu
      title={panel === 'changes' ? copy.threadChanges : copy[panel]} subtitle={copy.loadedMessages} close={() => setPanel(undefined)}
      expandable>
      <View style={[s.inset, s.details]}>
        {!details[panel].length && <Text style={[shared.body, { color: t.secondary }]}>
          {panel === 'files' ? copy.noFiles : panel === 'changes' ? copy.noChanges : copy.noAgents}
        </Text>}
        {details[panel].map(message => panel === 'files' ? <MessageExtras key={message.id} message={message} /> :
          <ActivityStep key={message.id} message={message} />)}
      </View>
    </Menu>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  details: { gap: 14, paddingVertical: 12 },
  titleArea: { flex: 1, minHeight: target, justifyContent: 'center', gap: 1 },
  title: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  titleFade: { position: 'absolute', top: 0, bottom: 0, right: 0, width: 18 },
  context: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  subtitle: { fontSize: 12, lineHeight: 16 },
  project: { maxWidth: '55%' },
  timeline: { paddingHorizontal: 24, paddingTop: 6, paddingBottom: 14 },
  emptyTimeline: { flexGrow: 1, justifyContent: 'center' },
  empty: { gap: 10, paddingHorizontal: 12 },
  compact: { gap: 6 },
  folder: { width: 123, height: 82 },
  smallFolder: { width: 84, height: 56 },
  emptyTitle: { fontSize: 21, lineHeight: 28, fontWeight: '600', letterSpacing: -0.4, textAlign: 'center' },
  smallTitle: { fontSize: 18, lineHeight: 24 },
  inset: { paddingHorizontal: 16 },
  jump: { position: 'absolute', bottom: 5, alignSelf: 'center', borderRadius: target / 2, ...shared.shadow },
  toast: { position: 'absolute', bottom: 10, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  older: { alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: target },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 10 },
  readOnly: { marginHorizontal: 14, marginVertical: 8, paddingLeft: 16, paddingRight: 4, gap: 9,
    minHeight: 54, flexDirection: 'row', alignItems: 'center', borderRadius: 22 },
});
