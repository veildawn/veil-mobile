import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  StyleSheet, Text, View, type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Icon, IconButton, LoadingRows, Menu, NavBar, Notice, shared, target, ToolbarButton, useUI, type ToolbarMenuSection,
} from './chrome';
import { choicesFor, composerModel, modelEffort, newThreadModel, selectRoute, supervised } from './modelCatalog';
import { EffortOptions, OptionsOverlay, type ComposerPopup } from './ModelOptions';
import { ModelMenu, useProviders, useQuota } from './Models';
import type { CellRendererProps } from '@react-native/virtualized-lists';
import { draftKey } from './state';
import { useSession } from './session';
import { Composer } from './Composer';
import { addDraftQuote, appendToDraft, splitDraft } from './message';
import { MessageBody } from './MessageBody';
import type { Page } from './session';
import { blockedReason, needsPreviousPage, pageSize, readingPosition, timelineRows, type RowLayout, type TimelineRow } from './timeline';
import { Glass } from './Glass';
import { MediaReader, PreviewReader } from './MessageMedia';
import { DetailReader } from './ActivityDetail';
import { DisclosureProvider } from './Disclosure';
import { ActivityStep, MessageExtras, transcriptLine } from './Activity';
import { ThinkingOrb } from './ThinkingOrb';
import { RequestDock } from './RequestDock';
import { PermissionMenu, RenameThread } from './ThreadSettings';
import type { ModelRoute, ThreadAction } from './transport';
import { newRequestId, useConversation } from './useConversation';

const maintainPosition = { minIndexForVisible: 1 };

// The popup uses the same keyboard-adjusted area as the conversation, including
// the margins outside the reading column on tablets.
function ConversationSurface({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) {
  return <KeyboardAvoidingView style={shared.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={shared.flex}>
      <View style={shared.boundary} importantForAccessibility={overlay ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {overlay}
    </View>
  </KeyboardAvoidingView>;
}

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
  const { transport, hosts, lastModels, positions } = useSession();
  const host = hosts.find(item => item.id === route.params.host.id) ?? route.params.host;
  const composing = !thread.id;
  const chat = useConversation(host, thread, created => {
    if (navigation.isFocused()) navigation.setParams({ thread: created });
  });
  const { messages, loading, failed, canSend, sending, draft, edit } = chat;
  const fresh = !messages.length && !chat.olderCursor && canSend;
  const title = (chat.thread ? chat.thread.title : thread.title) || (fresh ? copy.newThread : copy.untitled);
  const priorRows = useRef<TimelineRow[]>([]);
  const rows = useMemo(() => priorRows.current = timelineRows(messages, priorRows.current), [messages]);
  const [panel, setPanel] = useState<'permissions' | 'rename' | 'models' | 'subagents' | 'changes' | 'files'>();
  const models = canSend && !!transport && (composing || !!chat.thread?.selection?.instanceId);
  const catalog = useProviders(host, models);
  const [creationModel, setCreationModel] = useState<ModelRoute>();
  const preferred = draft?.requestId ? draft.route : creationModel ?? lastModels.get(host.id);
  const initial = useMemo(() => composing && catalog.providers
    ? newThreadModel(catalog.providers, preferred) : undefined, [composing, catalog.providers, preferred]);
  const selection = initial ? { ...initial, options: { effort: initial.effort } } : chat.thread?.selection;
  const model = models && selection && composerModel(catalog.providers, selection, chat.thread?.driver || thread.driver, copy);
  const project = !host.singleThread && host.canSend && transport && thread.projectId
    ? { id: thread.projectId, name: thread.projectName || copy.unknownProject } : undefined;
  const signal = chat.reconnecting ? 'reconnecting' : chat.live && chat.thread ? 'live' : undefined;
  const canChangeModel = canSend && !draft?.requestId && (composing || (!!transport && !!chat.thread?.runtimeMode &&
    !thread.delegated && chat.thread?.workMode === 'WORK_MODE_DIRECT'));
  const provider = catalog.providers?.find(row => row.id === selection?.instanceId);
  const entry = provider?.models?.find(row => selection?.model ? row.id === selection.model : row.isDefault);
  const quota = useQuota(host, selection?.instanceId, catalog);
  const effort = entry && modelEffort(entry, selection?.options?.effort);
  const [changingEffort, setChangingEffort] = useState(false);
  const [popup, setPopup] = useState<ComposerPopup>();
  async function chooseModel(next: ModelRoute) {
    if (!canChangeModel) return;
    if (composing) setCreationModel(next);
    else await chat.setModel(next);
    lastModels.set(host.id, next);
  }
  async function changeEffort(value: string) {
    if (!provider || !entry || changingEffort || value === effort || !entry.efforts?.includes(value)) return;
    setChangingEffort(true);
    try { await chooseModel(selectRoute(choicesFor(provider, [entry])[0]!, value)); }
    catch { Alert.alert(copy.effort, copy.modelFailed); }
    finally { setChangingEffort(false); }
  }
  function openModels() {
    Keyboard.dismiss();
    if (!provider) catalog.reload();
    setPanel('models');
  }
  const blocked = blockedReason(chat.thread, copy);
  const pending = chat.thread?.pendingRequests || chat.thread?.status === 'THREAD_STATUS_WAITING_APPROVAL' ||
    chat.thread?.status === 'THREAD_STATUS_WAITING_ANSWER';
  // Save a row and its inset, never the transcript or an absolute scroll offset.
  const positionKey = draftKey(host.id, thread.id);
  const saved = useRef(positions.get(positionKey));
  const [positioned, setPositioned] = useState(composing);
  const cells = useRef(new Map<string, RowLayout>());
  const Cell = useCallback(({ children, style, onLayout, onFocusCapture, item }: CellRendererProps<TimelineRow>) =>
    <View style={style} onFocusCapture={onFocusCapture} onLayout={event => {
      cells.current.set(item.id, event.nativeEvent.layout);
      onLayout?.(event);
    }}>{children}</View>, []);
  // Fetch at most one preceding page on return, before presenting any rows.
  const restoreOlder = !positioned && !failed && needsPreviousPage(saved.current?.ordinal, chat.olderCursor);
  useEffect(() => {
    if (restoreOlder && !loading) void chat.older();
  }, [restoreOlder, loading, chat.older]);
  const [showLatest, setShowLatest] = useState(false);
  const [copied, setCopied] = useState(false);
  const list = useRef<FlatList<TimelineRow>>(null);
  const input = useRef<TextInputInstance>(null);
  const follow = useRef(true);
  const gesture = useRef(false);
  const dragging = useRef(false);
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
  const contentHeight = useRef(0);
  const frame = useRef<number | null>(null);
  useEffect(() => () => { if (frame.current != null) cancelAnimationFrame(frame.current); }, []);
  const viewportView = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  function remember(y: number) {
    if (!thread.id) return;
    positions.delete(positionKey);
    if (follow.current) return;
    const position = readingPosition(rows, cells.current, y);
    if (position) positions.set(positionKey, position);
  }
  const disclosureLimit = useRef<number | null>(null);
  // Reveal the tapped row's contents without scrolling its heading offscreen.
  // Keep the limit through asynchronous detail loads, until scrolling or a new reply.
  const anchorActivity = useCallback((pageY: number) => {
    const top = viewportView.current?.getBoundingClientRect().y ?? 0;
    disclosureLimit.current = offset.current + Math.max(0, pageY - top - viewport.current * 0.3);
  }, []);
  // Coalesce keyboard, composer and streamed layout changes into a single
  // measured offset. A drag can cancel a pending follow before the frame runs.
  const align = useCallback(() => {
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (!viewport.current || !contentHeight.current || gesture.current) return;
      const bottom = Math.max(0, contentHeight.current - viewport.current);
      if (saved.current) {
        const { id, inset } = saved.current;
        const cell = cells.current.get(id);
        if (cell) disclosureLimit.current = Math.max(0, cell.y + Math.min(inset, cell.height - 1));
        saved.current = undefined;
      }
      setPositioned(true);
      if (follow.current) {
        const next = Math.min(bottom, disclosureLimit.current ?? bottom);
        if (Math.abs(offset.current - next) > 0.5) {
          list.current?.scrollToOffset({ offset: next, animated: false });
          offset.current = next;
        }
        if (bottom - next >= 40) {
          follow.current = false;
          setShowLatest(true);
        }
      } else if (disclosureLimit.current != null && bottom <= offset.current + 1) {
        follow.current = true;
        setShowLatest(false);
        setUnread(false);
      }
    });
  }, []);
  useEffect(() => {
    if (follow.current) disclosureLimit.current = null;
  }, [tail?.id]);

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
      const caret = splitDraft(result).body.length;
      input.current?.setSelection(caret, caret);
    });
  }, [edit]);
  const quote = useCallback((text: string) => insert(addDraftQuote(currentText.current, text)), [insert]);
  const reuse = useCallback((text: string) => insert(appendToDraft(currentText.current, text)), [insert]);

  function latest(animated = true) {
    positions.delete(positionKey);
    disclosureLimit.current = null;
    gesture.current = false;
    dragging.current = false;
    setUnread(false);
    follow.current = true;
    setShowLatest(false);
    if (frame.current != null) cancelAnimationFrame(frame.current);
    frame.current = null;
    list.current?.scrollToOffset({ offset: Math.max(0, contentHeight.current - viewport.current), animated });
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
    if (project) navigation.push('Conversation', { host,
      thread: { id: '', title: '', projectId: project.id, projectName: project.name } });
    else Alert.alert(copy.newChat, !thread.projectId ? copy.chooseProject : copy.updateBuild);
  }

  const copyId = () => void copyText(thread.id);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const pinned = chat.thread ? !!chat.thread.pinned : !!thread.pinned;
  const pin = pinned ? copy.unpin : copy.pin;
  function allowed() {
    if (!host.canSend) return false;
    if (transport) return true;
    Alert.alert(copy.actions, copy.updateBuild);
    return false;
  }
  async function manage(action: ThreadAction, value: string) {
    if (savingRef.current || !allowed() || !transport) return;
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
  const menu: ToolbarMenuSection[] = [];
  if (host.canSend && !host.singleThread) {
    menu.push({ items: [{ icon: 'draft', label: copy.newChat, onPress: createThread }] });
  }
  const copyAction = { icon: 'copy', label: copy.copyThreadId, onPress: copyId } as const;
  menu.push(
    { title, items: !host.canSend ? [copyAction] : [
      { icon: 'pin', label: pin, onPress: () => void manage('pin', String(!pinned)) },
      { icon: 'pencil', label: copy.rename, onPress: () => { if (allowed()) setPanel('rename'); } },
      copyAction,
      { icon: 'archive', label: archive, destructive: !archived, onPress: toggleArchive },
    ] },
    { items: [
      { icon: 'subagents', label: copy.subagents, onPress: () => setPanel('subagents') },
      { icon: 'changes', label: copy.threadChanges, onPress: () => setPanel('changes') },
      { icon: 'folder', label: copy.files, onPress: () => setPanel('files') },
    ] },
  );

  const details = useMemo(() => panel === 'subagents' ? messages.filter(m => m.item?.toolCall?.subagent) :
    panel === 'changes' ? messages.filter(m => m.item?.fileChanges?.length) :
    panel === 'files' ? messages.filter(m => m.item?.attachments?.length) : [], [messages, panel]);

  const options = popup?.kind === 'quota' ? quota?.details :
    popup?.kind === 'effort' && canChangeModel && entry?.efforts && <EffortOptions levels={entry.efforts} value={effort}
      choose={value => { setPopup(undefined); void changeEffort(value); }} />;
  const overlay = popup && canSend && options && <OptionsOverlay anchor={popup.kind} bottom={popup.bottom + 6}
    close={() => setPopup(undefined)}>{options}</OptionsOverlay>;

  return <SafeAreaView style={shared.flex}>
    <DetailReader.Provider value={chat.readDetail}>
    <ConversationSurface overlay={overlay}>
      <NavBar back={navigation.goBack}
        right={<ToolbarButton name="refresh" label={copy.refresh} testID="conversation-refresh"
          busy={composing ? !catalog.providers && canSend : !!loading || saving}
          disabled={sending || (composing && !canSend)} onPress={composing ? catalog.reload : chat.refresh}
          trailing={composing ? undefined : { name: 'more', label: copy.actions, testID: 'conversation-options', menu }} />}>
        <ConversationTitle title={title} mac={host.name} project={thread.projectName} signal={signal} />
      </NavBar>
      {composing && catalog.providers && !initial && <View style={s.inset}><Notice message={copy.noModels} retry={catalog.reload} /></View>}
      {!failed && !!blocked && <View style={s.inset}><Notice message={blocked} /></View>}
      {failed && <View style={s.inset}><Notice message={copy.conversationFailed} retry={chat.refresh} /></View>}
      <View ref={viewportView} style={shared.flex} onLayout={({ nativeEvent }) => {
        viewport.current = nativeEvent.layout.height;
        if (follow.current && rows.length && !restoreOlder) align();
      }}>
        <DisclosureProvider anchor={anchorActivity}>
        <MediaReader.Provider value={chat.readMedia}>
        <PreviewReader.Provider value={chat.previewMedia}>
        {restoreOlder || (!rows.length && !composing && loading && !failed && !chat.olderCursor) ? <LoadingRows /> :
        <FlatList ref={list} data={rows} keyExtractor={message => message.id}
          initialNumToRender={pageSize} CellRendererComponent={Cell}
          style={[shared.flex, !positioned && rows.length > 0 && { opacity: 0 }]}
          keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          maintainVisibleContentPosition={maintainPosition} contentContainerStyle={s.timeline}
          onScrollToTop={() => {
            // iOS status-bar taps do not produce drag events.
            disclosureLimit.current = null;
            gesture.current = dragging.current = false;
            trackPosition(contentHeight.current - viewport.current, true);
            remember(0);
          }}
          onScrollBeginDrag={() => {
            disclosureLimit.current = null;
            dragging.current = true;
            gesture.current = true;
            follow.current = false;
          }}
          onMomentumScrollBegin={() => {
            if (dragging.current) { gesture.current = true; follow.current = false; }
          }}
          onScrollEndDrag={({ nativeEvent: e }) => {
            gesture.current = false;
            trackPosition(e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y, true);
            remember(e.contentOffset.y);
          }}
          onMomentumScrollEnd={({ nativeEvent: e }) => {
            if (gesture.current) {
              trackPosition(e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y, true);
              remember(e.contentOffset.y);
            }
            dragging.current = false;
            gesture.current = false;
          }}
          onContentSizeChange={(_, height) => {
            contentHeight.current = height;
            align();
          }}
          onScroll={({ nativeEvent: e }) => {
            offset.current = e.contentOffset.y;
            if (gesture.current) trackPosition(e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y, false);
          }} scrollEventThrottle={32}
          ListHeaderComponent={<View>
            {chat.olderCursor && <Pressable accessibilityRole="button" accessibilityLabel={copy.older} testID="conversation-older"
              style={({ pressed }) => [s.older, pressed && shared.pressed]} disabled={!!loading}
              onPress={() => { follow.current = false; remember(offset.current); setShowLatest(true); void chat.older(); }}>
              {loading === 'older' ? <ActivityIndicator color={t.secondary} /> :
                <Icon name="up" color={t.secondary} size={12} />}
              <Text style={[shared.meta, { color: t.secondary }]}>{copy.older}</Text>
            </Pressable>}
          </View>}
          renderItem={({ item, index }) => <MessageBody message={item}
            interim={item.role === 'assistant' && !!rows[index + 1]?.activity && item.item?.turnId === rows[index + 1]?.item?.turnId}
            quote={canSend && !sending ? quote : undefined}
            reuse={canSend && !sending ? reuse : undefined} />}
          ListFooterComponent={!pending && chat.working && !rows.some(row =>
              row.activity?.some(m => m.item?.status === 'ITEM_STATUS_IN_PROGRESS') ||
              row.item?.status === 'ITEM_STATUS_IN_PROGRESS') ? <View style={s.waiting}>
            <ThinkingOrb />
            <Text accessibilityLiveRegion="polite" style={[shared.meta, { color: t.secondary }]}>{chat.live ? copy.working : copy.waitingReply}</Text>
          </View> : undefined} />}
        </PreviewReader.Provider>
        </MediaReader.Provider>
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
      {canSend && (chat.requests?.length ? <RequestDock requests={chat.requests} respond={chat.respond} /> :
        !!pending && !chat.reconnecting && !loading && <View style={s.inset}>
          <Notice message={copy.requestMissing} retry={chat.refresh} />
        </View>)}
      {canSend ? <Composer draft={draft} empty={fresh} autoFocus={composing} ready={!changingEffort && (!composing || !!initial)}
        failure={composing ? copy.createFailed : copy.sendFailed}
        model={model ? { ...model, open: openModels, quota, effort, levels: entry?.efforts, busy: changingEffort,
          canChange: canChangeModel, detail: popup?.kind, show: setPopup } : undefined} input={input} onEdit={edit}
        setFiles={chat.setFiles} canAttach={!!transport}
        permissions={composing ? { mode: supervised } : models && !thread.delegated && chat.thread?.workMode === 'WORK_MODE_DIRECT' ? {
          mode: chat.thread.runtimeMode,
          open: () => { Keyboard.dismiss(); setPanel('permissions'); },
        } : undefined}
        jumpToUnread={showLatest && unread ? () => latest() : undefined}
        onSend={() => {
          latest();
          if (initial) lastModels.set(host.id, initial);
          void chat.send(initial);
        }} /> :
        <View style={[s.readOnly, { backgroundColor: t.paper }]}>
          <Icon name="read" size={16} color={t.secondary} />
          <Text style={[shared.meta, shared.flex, { color: t.secondary }]}>{host.canSend && chat.inactive ? copy.closedNotice : copy.readOnly}</Text>
          {showLatest && <IconButton name="latest" label={copy.latest} onPress={() => latest()}
            testID="conversation-latest" size={17} strong />}
          {copyLoaded && <IconButton name="copy" label={copy.copyThread} onPress={copyLoaded} size={18} />}
          <IconButton name="refresh" label={copy.refresh} onPress={chat.refresh} busy={!!loading} size={18} />
        </View>}
    </ConversationSurface>
    {panel === 'models' && selection && <ModelMenu catalog={catalog} selection={selection}
      runtimeMode={composing ? supervised : chat.thread?.runtimeMode}
      canChange={canChangeModel} choose={chooseModel} close={() => setPanel(undefined)} />}
    {panel === 'rename' && <RenameThread title={title} busy={saving} close={() => setPanel(undefined)}
      save={next => void manage('rename', next)} />}
    {panel === 'permissions' && selection && <PermissionMenu host={host} instance={selection.instanceId}
      mode={chat.thread?.runtimeMode} busy={saving} close={() => setPanel(undefined)}
      save={next => void manage('mode', next)} />}
    {(panel === 'files' || panel === 'changes' || panel === 'subagents') && <Menu
      title={panel === 'changes' ? copy.threadChanges : copy[panel]} subtitle={copy.loadedMessages} close={() => setPanel(undefined)}
      expandable>
      <View style={[s.inset, s.details]}>
        {!details.length && <Text style={[shared.body, { color: t.secondary }]}>
          {panel === 'files' ? copy.noFiles : panel === 'changes' ? copy.noChanges : copy.noAgents}
        </Text>}
        {details.map(message => panel === 'files' ? <MessageExtras key={message.id} message={message} foldAttachments={false} /> :
          <ActivityStep key={message.id} message={message} />)}
      </View>
    </Menu>}
    </DetailReader.Provider>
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
  inset: { paddingHorizontal: 16 },
  jump: { position: 'absolute', bottom: 5, alignSelf: 'center', borderRadius: target / 2, boxShadow: '0 2px 10px #0002' },
  toast: { position: 'absolute', bottom: 10, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  older: { alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: target },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 10 },
  readOnly: { marginHorizontal: 14, marginVertical: 8, paddingLeft: 16, paddingRight: 4, gap: 9,
    minHeight: 54, flexDirection: 'row', alignItems: 'center', borderRadius: 22 },
});
