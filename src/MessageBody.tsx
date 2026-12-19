import * as Clipboard from 'expo-clipboard';
import type { MarkedToken, Token } from 'marked';
import { memo, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo, Alert, useWindowDimensions, findNodeHandle, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View, type StyleProp, type TextStyle,
} from 'react-native';
import { Icon, IconButton, Menu, MenuItem, shared, target, useUI } from './chrome';
import { splitMedia } from './markdownMedia';
import { MessageMedia } from './MessageMedia';
import { QuoteBlock } from './QuoteBlock';
import { ThinkingOrb } from './ThinkingOrb';
import { CopyButton, MessageAction } from './MessageAction';
import { columnWidths, diffLines, markdown, promptBlocks, safeLink } from './message';
import type { TimelineRow } from './timeline';
import { Activity, EventRow, MessageExtras, Outcome } from './Activity';
import { AgentSwitchRow } from './AgentSwitchRow';

function CodeBlock({ language, text }: { language?: string; text: string }) {
  const { t, copy } = useUI();
  const [wrap, setWrap] = useState(true);
  const name = language?.trim().split(/\s+/)[0] || copy.code;
  const diff = useMemo(() => /^(diff|patch)$/i.test(name) ? diffLines(text) : undefined, [name, text]);
  const content = <Text selectable style={[shared.mono, s.pre, { color: t.ink }]}>
    {diff ? diff.lines.map(({ line, kind }, index) =>
      <Text key={index} style={{ color: t[kind] }}>{index ? '\n' : ''}{line}</Text>) : text}
  </Text>;
  return <View style={[s.codeBlock, { borderColor: t.line }]}>
    <View style={s.codeBar}>
      <View style={s.codeTitle}>
        <Icon name="file" size={16} color={t.secondary} />
        <Text style={[shared.meta, s.codeHeading, { color: t.ink }]} numberOfLines={1}>{name}</Text>
        {diff && <Text style={[shared.meta, { color: t.addition }]}>+{diff.added}
          <Text style={{ color: t.danger }}>  −{diff.removed}</Text>
        </Text>}
      </View>
      <IconButton name={wrap ? 'unwrap' : 'wrap'} label={wrap ? copy.unwrap : copy.wrap}
        onPress={() => setWrap(value => !value)} testID="code-wrap" size={18} />
      <CopyButton standalone text={text} />
    </View>
    <View style={{ backgroundColor: t.paper, borderColor: t.line, borderTopWidth: StyleSheet.hairlineWidth }}>
      {wrap ? <View style={s.codePadding}>{content}</View> :
        <ScrollView horizontal contentContainerStyle={s.codePadding}>{content}</ScrollView>}
    </View>
  </View>;
}

function MessageTable({ rows, cell }: {
  rows: { text: string }[][]; cell: (row: number, column: number) => ReactNode;
}) {
  const { t, copy } = useUI();
  const { fontScale, width: screen } = useWindowDimensions();
  // Start at the reading column width so measuring the table doesn't add
  // another line to the bottom of a newly opened conversation.
  const [width, setWidth] = useState(() => Math.min(screen, 740) - 2 * 24 - 2);
  const widths = columnWidths(rows, width, fontScale);
  const overflow = width > 0 && widths.reduce((sum, w) => sum + w, 0) > width + 1;
  return <View style={[s.table, { borderColor: t.line }]}>
    <ScrollView horizontal onLayout={e => setWidth(e.nativeEvent.layout.width)}
      contentContainerStyle={{ flexGrow: 1 }} scrollEnabled={overflow}>
      <View style={{ flexGrow: 1 }}>{rows.map((row, r) =>
        <View key={r} style={[s.tableRow, r ? { borderColor: t.line, borderTopWidth: StyleSheet.hairlineWidth } : { backgroundColor: t.paper }]}>
          {row.map((_, c) => <View key={c} style={[s.cell, { width: widths[c] }]}>{cell(r, c)}</View>)}
        </View>)}</View>
    </ScrollView>
    {overflow && <Text style={[s.hint, shared.small, { color: t.secondary }]}>{copy.scrollTable}  ↔</Text>}
  </View>;
}

function RichText({ message }: { message: TimelineRow }) {
  const { text } = message;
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
        case 'image': return token.text || token.href;
        case 'br': return '\n';
        case 'strong': return <Text key={i} style={s.bold}>{children()}</Text>;
        case 'em': return <Text key={i} style={s.italic}>{children()}</Text>;
        case 'del': return <Text key={i} style={s.strike}>{children()}</Text>;
        case 'codespan': return <Text key={i} style={[shared.mono, s.inlineCode, { color: t.disclosure }]}>{token.text}</Text>;
        case 'link': return safeLink(token.href)
          ? <Text key={i} accessibilityRole="link" style={s.underline} onPress={() => openLink(token.href)}>{children()}</Text>
          : token.raw;
        case 'text': return token.tokens ? children() : token.text;
        case 'escape': return token.text;
        default: return token.raw;
      }
    });
  }

  function paragraph(items: Token[], key: number, style?: StyleProp<TextStyle>, heading = false) {
    const parts = splitMedia(items);
    return <View key={key} style={s.items}>{parts.map((part, index) => {
      if ('media' in part) return <MessageMedia key={JSON.stringify([index, part.media.target])}
        item={message.id} media={part.media} pending={message.item?.status === 'ITEM_STATUS_IN_PROGRESS'} />;
      const content = inline(part.tokens);
      if (parts.length > 1 && Array.isArray(content)) {
        if (typeof content[0] === 'string') content[0] = content[0].replace(/^\s+/, '');
        const last = content.length - 1;
        if (typeof content[last] === 'string') content[last] = content[last].replace(/\s+$/, '');
        if (!content.some(Boolean)) return null;
      }
      return <Text key={index} selectable accessibilityRole={heading ? 'header' : undefined}
        style={[body, style]}>{content}</Text>;
    })}</View>;
  }

  function blocks(items: Token[], depth = 0): ReactNode {
    return items.map((item, i) => {
      const token = item as MarkedToken;
      if (depth > 6) return <Text selectable key={i} style={body}>{token.raw}</Text>;
      switch (token.type) {
        case 'space': return null;
        case 'heading': return paragraph(token.tokens, i, [s.bold, token.depth <= 2 && s.heading], true);
        case 'html': return paragraph([token], i);
        case 'hr': return <View key={i} style={{ height: 1, backgroundColor: t.line }} />;
        case 'blockquote': return <View key={i} style={s.quote}>
          <Icon name="quote" size={16} color={t.secondary} />
          <View style={[s.blocks, shared.flex]}>{blocks(token.tokens, depth + 1)}</View>
        </View>;
        case 'list': return <View key={i} style={s.items}>{token.items.map((entry, index) =>
          <View key={index} style={s.listRow}>
            <Text style={[s.text, { color: t.secondary }]}>{token.ordered ? Number(token.start) + index + '.' : '•'}</Text>
            <View style={[shared.flex, s.items]}>{blocks(entry.tokens, depth + 1)}</View>
          </View>)}</View>;
        case 'table': {
          const rows = [token.header, ...token.rows];
          return <MessageTable key={i} rows={rows} cell={(r, c) => {
            const cell = rows[r]![c]!;
            return paragraph(cell.tokens, c, [s.cellText, !r && s.bold, { textAlign: cell.align ?? 'left' }]);
          }} />;
        }
        case 'code': return <CodeBlock key={i} language={token.lang} text={token.text} />;
        case 'paragraph':
        case 'text': return paragraph(token.tokens ?? [token], i);
        default: return <Text key={i} selectable style={body}>{token.raw}</Text>;
      }
    });
  }

  return <View style={s.blocks}>{blocks(tokens)}</View>;
}

export const MessageBody = memo(function MessageBody({ message, quote, reuse, interim }: {
  message: TimelineRow; interim?: boolean; quote?: (value: string) => void; reuse?: (value: string) => void;
}) {
  const { t, copy } = useUI();
  const share = useRef<ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState(false);
  const [actions, setActions] = useState(false);
  const prompt = useMemo(() => message.role === 'user' ? promptBlocks(message.text) : [], [message.role, message.text]);
  if (message.role === 'user') {
    return <View style={[s.bubble, { backgroundColor: t.bubble }]}>
      {!!message.text && <Pressable testID={'user-message-' + message.id} accessibilityRole="button"
        accessibilityHint={copy.actions} delayLongPress={350} onLongPress={() => setMenu(true)} hitSlop={9}
        onPress={() => setMenu(true)} style={({ pressed }) => [s.prompt, pressed && { opacity: 0.65 }]}>
        {prompt.map((block, i) => block.quoted ? <QuoteBlock key={i} text={block.text} /> :
          <View key={i} style={i > 0 && [s.reply, { borderColor: t.bubbleInk + '26' }]}>
            <Text style={[s.text, { color: t.bubbleInk }]}>{block.text}</Text>
          </View>)}
      </Pressable>}
      <MessageExtras message={message} />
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
      <Outcome message={message} />
    </View>;
  }

  if (message.activity) return <Activity messages={message.activity} />;
  if (message.role === 'switch') return <AgentSwitchRow message={message} />;
  if (message.role !== 'assistant') return <EventRow message={message} />;
  const reply = <RichText message={message} />;
  return <View style={s.answer}>
    {interim ? <Pressable accessible={false} onPress={() => setActions(value => !value)}>{reply}</Pressable> : reply}
    <MessageExtras message={message} />
    {message.item?.status === 'ITEM_STATUS_IN_PROGRESS' ? <View style={[shared.bar, s.streaming]}>
      <ThinkingOrb />
      <Text style={[shared.meta, { color: t.secondary }]}>{copy.streaming}</Text>
    </View> : <Outcome message={message} />}
    {(!interim || actions) && !!message.text && message.item?.status !== 'ITEM_STATUS_IN_PROGRESS' && <View style={s.actions}>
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
  text: { fontSize: 16.5, lineHeight: 26 },
  prompt: { gap: 8 },
  reply: { paddingTop: 7, borderTopWidth: StyleSheet.hairlineWidth },
  bubble: { alignSelf: 'flex-end', maxWidth: '68%', borderRadius: 20, paddingHorizontal: 15, paddingVertical: 9, marginVertical: 6 },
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
  quote: { flexDirection: 'row', gap: 8 },
  table: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  tableRow: { flexDirection: 'row' },
  cell: { paddingVertical: 9, paddingHorizontal: 10, flexGrow: 1 },
  hint: { paddingHorizontal: 10, paddingVertical: 6, textAlign: 'right' },
  cellText: { fontSize: 15, lineHeight: 22 },
  codeBlock: { borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  codeBar: { flexDirection: 'row', alignItems: 'center', paddingRight: 2 },
  codeTitle: { flex: 1, flexDirection: 'row', paddingLeft: 13, paddingVertical: 6, gap: 9, alignItems: 'center', minHeight: target + 2 },
  codeHeading: { fontWeight: '600', flex: 1 },
  codePadding: { paddingHorizontal: 14, paddingVertical: 12 },
  pre: { fontSize: 14, lineHeight: 22 },
  actions: { flexDirection: 'row', alignSelf: 'flex-start', marginStart: -8 },
});
