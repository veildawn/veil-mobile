import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  StyleSheet, Text, View, type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Icon, IconButton, LoadingRows, Menu, MenuItem, NavBar, Notice, shared, target, useUI,
} from './chrome';
import { ModelMenu } from './Models';
import { useSession } from './session';
import { Composer } from './Composer';
import { appendToDraft, quoteReply } from './message';
import { MessageBody } from './MessageBody';
import type { Page } from './session';
import { timelineRows, type TimelineRow } from './timeline';
import { transcriptLine } from './Activity';
import { useConversation } from './useConversation';

const maintainPosition = { minIndexForVisible: 1 };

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
  const [modelMenu, setModelMenu] = useState(false);
  const selection = chat.thread?.selection;
  const models = transport?.providers && selection?.instanceId;
  const modelLabel = chat.model ? copy.nextModel + ' ' + chat.model.model : selection?.model || chat.thread?.driver || copy.model;
  const subtitle = chat.reconnecting ? copy.reconnecting :
    [thread.projectName, host.name].filter(Boolean).join(' · ');
  const signal = chat.reconnecting ? 'reconnecting' : chat.live && chat.thread ? 'live' : undefined;
  function openModels() {
    Keyboard.dismiss();
    setModelMenu(true);
  }
  const pending = chat.thread?.pendingRequests || chat.thread?.status === 'THREAD_STATUS_WAITING_APPROVAL' ||
    chat.thread?.status === 'THREAD_STATUS_WAITING_ANSWER';
  const starting = fresh && !failed && !chat.reconnecting && !chat.working && !pending && !chat.waiting;
  const [compact, setCompact] = useState(false);
  const [menu, setMenu] = useState(false);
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

  const lastAnswer = messages.findLast(message => message.role === 'assistant');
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

  async function copyAll() {
    const text = messages.map(m => transcriptLine(m, copy)).join('\n\n');
    setMenu(false);
    try {
      await Clipboard.setStringAsync(text);
      setCopied(true);
    } catch { Alert.alert(copy.copyFailed); }
  }

  return <SafeAreaView style={shared.flex}>
    <KeyboardAvoidingView style={shared.boundary} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <NavBar title={starting ? '' : title} subtitle={starting ? undefined : subtitle} titleAction={copy.modelQuota} signal={signal}
        onTitlePress={!starting && models ? openModels : undefined} back={navigation.goBack}
        right={<IconButton name="more" label={copy.actions} onPress={() => { Keyboard.dismiss(); setMenu(true); }}
          size={16} raised strong testID="conversation-options" />} />
      {failed && <View style={s.inset}><Notice message={copy.conversationFailed} retry={chat.refresh} /></View>}
      <View style={shared.flex} onLayout={({ nativeEvent }) => {
        viewport.current = nativeEvent.layout.height;
        setCompact(viewport.current < 400);
        if (follow.current && messages.length) latest(false);
      }}>
        <FlatList ref={list} data={rows} keyExtractor={message => message.id} style={shared.flex}
          keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          maintainVisibleContentPosition={maintainPosition} contentContainerStyle={[s.timeline, !rows.length && s.emptyTimeline]}
          onScrollBeginDrag={() => { gesture.current = true; follow.current = false; }}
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
            if (follow.current && rows.length) {
              list.current?.scrollToOffset({ offset: Math.max(0, height - viewport.current), animated: false });
            }
          }}
          onScroll={({ nativeEvent: e }) => {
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
          renderItem={({ item }) => <MessageBody message={item} quote={canSend && !sending ? quote : undefined}
            reuse={canSend && !sending ? reuse : undefined} />}
          ListFooterComponent={pending ? <Text style={[shared.meta, { color: t.secondary }]}>{copy.onMac}</Text> :
            chat.waiting || (chat.working && !rows.some(row =>
              row.activity?.some(m => m.item?.status === 'ITEM_STATUS_IN_PROGRESS') ||
              row.item?.status === 'ITEM_STATUS_IN_PROGRESS')) ? <View style={s.waiting}>
            <ActivityIndicator color={t.secondary} />
            <Text accessibilityLiveRegion="polite" style={[shared.meta, { color: t.secondary }]}>{chat.live ? copy.working : copy.waitingReply}</Text>
          </View> : undefined} />
        {copied && <View style={[s.toast, { backgroundColor: t.action }]}>
          <Text style={[shared.meta, { color: t.actionInk }]} accessibilityLiveRegion="polite">{copy.copied}</Text>
        </View>}
      </View>
      {canSend ? <Composer draft={draft} empty={fresh} unread={unread}
        model={models ? { name: modelLabel, driver: chat.thread?.driver || thread.driver, open: openModels } : undefined} input={input} onEdit={edit}
        quoteLast={lastAnswer ? () => quote(lastAnswer.text) : undefined}
        jumpToLatest={showLatest ? () => latest() : undefined}
        refresh={chat.refresh} refreshing={loading === 'refresh'}
        onSend={() => { latest(); void chat.send(); }} /> :
        <View style={[s.readOnly, { backgroundColor: t.paper }]}>
          <Icon name="read" size={16} color={t.secondary} />
          <Text style={[shared.meta, shared.flex, { color: t.secondary }]}>{host.canSend !== false && chat.inactive ? copy.closedNotice : copy.readOnly}</Text>
          {showLatest && <IconButton name="latest" label={copy.latest} onPress={() => latest()}
            testID="conversation-latest" size={17} strong />}
          <IconButton name="refresh" label={copy.refresh} onPress={chat.refresh} busy={!!loading} size={18} />
        </View>}
    </KeyboardAvoidingView>
    {modelMenu && selection && <ModelMenu host={host} selection={selection}
      chosen={chat.model} canChange={canSend && !draft?.requestId && !!transport?.sendWithModel &&
        chat.thread?.workMode === 'WORK_MODE_DIRECT'} choose={chat.setModel} close={() => setModelMenu(false)} />}
    {menu && <Menu title={title} subtitle={chat.live ? subtitle : copy.needBuild} close={() => setMenu(false)}>
      {models && <MenuItem label={copy.modelQuota} icon="agent" detail={modelLabel} onPress={() => {
        setMenu(false);
        setModelMenu(true);
      }} />}
      {!loading && !sending && <MenuItem icon="refresh" label={copy.refresh}
        onPress={() => { setMenu(false); chat.refresh(); }} />}
      {messages.length > 0 && <MenuItem icon="copy" label={copy.copyThread} onPress={() => void copyAll()} />}
      {showLatest && <MenuItem icon="latest" label={copy.latest} onPress={() => { setMenu(false); latest(); }} />}
      <MenuItem icon="thread" label={copy.threads} onPress={() => { setMenu(false); navigation.goBack(); }} />
    </Menu>}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  timeline: { paddingHorizontal: 19, paddingTop: 6, paddingBottom: 14 },
  emptyTimeline: { flexGrow: 1, justifyContent: 'center' },
  empty: { gap: 10, paddingHorizontal: 12 },
  compact: { gap: 6 },
  folder: { width: 123, height: 82 },
  smallFolder: { width: 84, height: 56 },
  emptyTitle: { fontSize: 21, lineHeight: 28, fontWeight: '600', letterSpacing: -0.4, textAlign: 'center' },
  smallTitle: { fontSize: 18, lineHeight: 24 },
  inset: { paddingHorizontal: 16 },
  toast: { position: 'absolute', bottom: 10, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  older: { alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: target },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 10 },
  readOnly: { marginHorizontal: 14, marginVertical: 8, paddingLeft: 16, paddingRight: 4, gap: 9,
    minHeight: 54, flexDirection: 'row', alignItems: 'center', borderRadius: 22 },
});
