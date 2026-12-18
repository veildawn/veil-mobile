import * as Clipboard from 'expo-clipboard';
import type { MarkedToken, Token } from 'marked';
import { memo, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, findNodeHandle, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View,
} from 'react-native';
import { Icon, Menu, MenuItem, shared, target, useUI } from './chrome';
import { MessageAction } from './MessageAction';
import { diffLines, markdown, safeLink } from './message';
import type { TimelineRow } from './timeline';
import { Activity, EventRow, MessageExtras, Outcome } from './Activity';

export function CopyButton({ text, standalone }: { text: string; standalone?: boolean }) {
  const { copy } = useUI();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <MessageAction standalone={standalone} name={copied ? 'check' : 'copy'} label={copied ? copy.copied : copy.copy}
    onPress={async () => {
      try {
        await Clipboard.setStringAsync(text);
        setCopied(true);
        AccessibilityInfo.announceForAccessibility(copy.copied);
      } catch { Alert.alert(copy.copyFailed); }
    }} />;
}

function CodeBlock({ language, text }: { language?: string; text: string }) {
  const { t, copy } = useUI();
  const name = language?.trim().split(/\s+/)[0] || copy.code;
  const [open, setOpen] = useState(() => text.length < 1200 && text.split('\n', 13).length <= 12);
  const diff = useMemo(() => /^(diff|patch)$/i.test(name) ? diffLines(text) : undefined, [name, text]);
  return <View style={[s.codeBlock, { borderColor: t.line }]}>
    <View style={s.codeBar}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityHint={open ? copy.collapse : copy.expand} onPress={() => setOpen(value => !value)}
        style={({ pressed }) => [s.codeToggle, pressed && { opacity: 0.5 }]}>
        <Icon name="file" size={16} color={t.secondary} />
        <Text style={[shared.meta, s.codeHeading, { color: t.ink }]} numberOfLines={1}>{name}</Text>
        {diff && <Text style={[shared.meta, { color: t.addition }]}>+{diff.added}
          <Text style={{ color: t.danger }}>  −{diff.removed}</Text>
        </Text>}
        <Icon name={open ? 'up' : 'down'} size={12} color={t.secondary} />
      </Pressable>
      <CopyButton standalone text={text} />
    </View>
    {open && <ScrollView horizontal contentContainerStyle={s.codePadding}
      style={{ backgroundColor: t.paper, borderColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }}>
      <Text selectable style={[shared.mono, s.pre, { color: t.ink }]}>
        {diff ? diff.lines.map(({ line, kind }, index) =>
          <Text key={index} style={{ color: t[kind] }}>{index ? '\n' : ''}{line}</Text>) : text}
      </Text>
    </ScrollView>}
  </View>;
}

function RichText({ text }: { text: string }) {
  const { t, copy } = useUI();
  const tokens = useMemo(() => markdown(text), [text]);
  const body = [s.text, { color: t.ink }];

  function openLink(href: string) {
    Alert.alert(copy.openLink, href, [
      { text: copy.cancel, style: 'cancel' },
      { text: copy.open, onPress: () => void Linking.openURL(href).catch(() => Alert.alert(copy.linkFailed)) },
    ]);
  }

  function inline(items: Token[], depth = 0): ReactNode {
    return items.map((item, i) => {
      const token = item as MarkedToken;
      if (depth > 12) return token.raw;
      const children = () => 'tokens' in token && token.tokens ? inline(token.tokens, depth + 1) : token.raw;
      switch (token.type) {
        case 'br': return '\n';
        case 'strong': return <Text key={i} style={s.bold}>{children()}</Text>;
        case 'em': return <Text key={i} style={s.italic}>{children()}</Text>;
        case 'del': return <Text key={i} style={s.strike}>{children()}</Text>;
        case 'codespan': return <Text key={i} style={[shared.mono, s.inlineCode, { backgroundColor: t.paper }]}>{token.text}</Text>;
        case 'link': return safeLink(token.href)
          ? <Text key={i} accessibilityRole="link" style={s.underline} onPress={() => openLink(token.href)}>{children()}</Text>
          : token.raw;
        case 'text': return token.tokens ? children() : token.text;
        case 'escape': return token.text;
        default: return token.raw;
      }
    });
  }

  function blocks(items: Token[], depth = 0): ReactNode {
    return items.map((item, i) => {
      const token = item as MarkedToken;
      if (depth > 6) return <Text selectable key={i} style={body}>{token.raw}</Text>;
      switch (token.type) {
        case 'space': return null;
        case 'heading': return <Text key={i} selectable accessibilityRole="header"
          style={[body, s.bold, token.depth <= 2 && s.heading]}>{inline(token.tokens)}</Text>;
        case 'hr': return <View key={i} style={{ height: 1, backgroundColor: t.line }} />;
        case 'blockquote': return <View key={i} style={[s.blocks, s.quote, { borderColor: t.line }]}>
          {blocks(token.tokens, depth + 1)}
        </View>;
        case 'list': return <View key={i} style={s.items}>{token.items.map((entry, index) =>
          <View key={index} style={s.listRow}>
            <Text style={[s.text, { color: t.secondary }]}>{token.ordered ? Number(token.start) + index + '.' : '•'}</Text>
            <View style={[shared.flex, s.items]}>{blocks(entry.tokens, depth + 1)}</View>
          </View>)}</View>;
        case 'table': return <ScrollView key={i} horizontal style={[s.table, { borderColor: t.line }]}
          contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ flexGrow: 1 }}>{[token.header, ...token.rows].map((row, r) =>
            <View key={r} style={[s.tableRow, r ? { borderColor: t.line, borderTopWidth: StyleSheet.hairlineWidth } : { backgroundColor: t.paper }]}>
              {row.map((cell, c) => <Text selectable key={c} style={[body, s.cell, !r && s.bold, { textAlign: cell.align ?? 'left' }]}>{inline(cell.tokens)}</Text>)}
            </View>)}</View>
        </ScrollView>;
        case 'code': return <CodeBlock key={i} language={token.lang} text={token.text} />;
        case 'paragraph':
        case 'text': return <Text key={i} selectable style={body}>{token.tokens ? inline(token.tokens) : token.text}</Text>;
        default: return <Text key={i} selectable style={body}>{token.raw}</Text>;
      }
    });
  }

  return <View style={s.blocks}>{blocks(tokens)}</View>;
}

export const MessageBody = memo(function MessageBody({ message, quote, reuse }: {
  message: TimelineRow; quote?: (value: string) => void; reuse?: (value: string) => void;
}) {
  const { t, copy } = useUI();
  const share = useRef<ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState(false);
  if (message.role === 'user') {
    return <View style={[s.bubble, { backgroundColor: t.paper }]}>
      {!!message.text && <Pressable testID={'user-message-' + message.id} accessibilityRole="button"
        accessibilityHint={copy.actions} delayLongPress={350} onLongPress={() => setMenu(true)} hitSlop={9}
        onPress={() => setMenu(true)}
        style={({ pressed }) => pressed && { opacity: 0.65 }}>
        <Text style={[s.text, { color: t.ink }]}>{message.text}</Text>
      </Pressable>}
      {menu && <Menu title={copy.yourMessage} close={() => setMenu(false)}>
        <MenuItem label={copy.copy} icon="copy" onPress={async () => {
          setMenu(false);
          try {
            await Clipboard.setStringAsync(message.text);
            AccessibilityInfo.announceForAccessibility(copy.copied);
          } catch { Alert.alert(copy.copyFailed); }
        }} />
        {reuse && <MenuItem label={copy.reuse} testID="reuse-message" icon="add"
          onPress={() => { setMenu(false); reuse(message.text); }} />}
        <Text selectable style={[s.preview, shared.meta, { color: t.secondary }]}>{message.text}</Text>
      </Menu>}
      <MessageExtras message={message} />
      <Outcome message={message} />
    </View>;
  }

  if (message.activity) return <Activity messages={message.activity} />;
  if (message.role !== 'assistant') return <EventRow message={message} />;
  return <View style={s.answer}>
    <RichText text={message.text} />
    <MessageExtras message={message} />
    {message.item?.status === 'ITEM_STATUS_IN_PROGRESS' ? <View style={[shared.bar, s.streaming]}>
      <ActivityIndicator color={t.secondary} size="small" />
      <Text style={[shared.meta, { color: t.secondary }]}>{copy.streaming}</Text>
    </View> : <Outcome message={message} />}
    {!!message.text && message.item?.status !== 'ITEM_STATUS_IN_PROGRESS' && <View style={s.actions}>
      <CopyButton text={message.text} />
      {quote && <MessageAction name="quote" label={copy.quote}
        onPress={() => quote(message.text)} />}
      <View ref={share} collapsable={false}>
        <MessageAction name="share" label={copy.share}
          onPress={() => void Share.share({ message: message.text }, { anchor: findNodeHandle(share.current) ?? undefined }).catch(() => Alert.alert(copy.shareFailed))} />
      </View>
    </View>}
  </View>;
});

const s = StyleSheet.create({
  text: { fontSize: 17, lineHeight: 26 },
  bubble: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 11, marginVertical: 12 },
  answer: { marginTop: 12, marginBottom: 6 },
  preview: { marginHorizontal: 12, marginBottom: 12 },
  streaming: { marginVertical: 12, gap: 8 },
  blocks: { gap: 15 },
  items: { gap: 7 },
  listRow: { flexDirection: 'row', gap: 10 },
  heading: { fontSize: 19, lineHeight: 28 },
  bold: { fontWeight: '600' },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  underline: { textDecorationLine: 'underline' },
  inlineCode: { fontSize: 15 },
  quote: { borderLeftWidth: 3, paddingLeft: 12 },
  table: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { paddingVertical: 9, paddingHorizontal: 14, width: 146, flexGrow: 1, fontSize: 15, lineHeight: 22 },
  codeBlock: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  codeBar: { flexDirection: 'row', alignItems: 'center', paddingRight: 2 },
  codeToggle: { flex: 1, flexDirection: 'row', paddingLeft: 13, paddingVertical: 6, gap: 9, alignItems: 'center', minHeight: target + 2 },
  codeHeading: { fontWeight: '600', flex: 1 },
  codePadding: { paddingHorizontal: 14, paddingVertical: 12 },
  pre: { fontSize: 14, lineHeight: 22 },
  actions: { flexDirection: 'row', alignSelf: 'flex-start', marginStart: -8 },
});
