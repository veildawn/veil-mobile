import { AttachmentMenu, AttachmentStrip } from './Attachments';
import { useState, type RefObject } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  useWindowDimensions, type TextInputInstance,
} from 'react-native';
import { Button, Menu, Icon, IconButton, shared, target, useUI } from './chrome';
import { Glass, hasGlass } from './Glass';
import { Agent } from './LibraryIcons';
import type { useQuota } from './Models';
import { EffortButton, type ComposerPopup } from './ModelOptions';
import { modeLabel } from './modelCatalog';
import { hasReply, quoteReply, quoteText, splitDraft, tooLong } from './message';
import { QuoteBlock } from './QuoteBlock';
import type { Draft, DraftFile } from './state';

function QuoteEditor({ text, replace, close }: { text: string; replace: (s: string) => void; close: () => void }) {
  const { t, copy } = useUI();
  const [selected, setSelected] = useState('');
  return <Menu title={copy.excerpt} subtitle={copy.quoteLength.replace('{n}', String(Array.from(text).length))}
    large expandable virtualized close={close}
    footer={<Button label={copy.useExcerpt} disabled={!selected.trim()} onPress={() => replace(selected)} />}>
    <TextInput value={text} multiline showSoftInputOnFocus={false} autoCorrect={false} autoComplete="off"
      accessibilityLabel={copy.excerpt} testID="quote-select" textAlignVertical="top"
      style={[shared.flex, shared.body, { color: t.ink, padding: 12 }]}
      onSelectionChange={({ nativeEvent: { selection } }) => setSelected(text.slice(selection.start, selection.end))} />
  </Menu>;
}

export function Composer({ draft, onEdit, onSend, input, permissions, canAttach, setFiles, jumpToUnread, model, empty, autoFocus, ready, failure }: {
  autoFocus: boolean; ready: boolean; failure: string;
  empty: boolean;
  model?: { name: string; driver?: string; open: () => void; quota?: ReturnType<typeof useQuota>;
    effort?: string; levels?: string[]; busy: boolean; canChange: boolean;
    detail?: ComposerPopup['kind']; show: (popup: ComposerPopup) => void };
  draft?: Draft;
  onEdit: (text: string) => void;
  onSend: () => void;
  input: RefObject<TextInputInstance | null>;
  permissions?: { mode?: string; open?: () => void };
  canAttach: boolean;
  setFiles: (files: DraftFile[]) => void;
  jumpToUnread?: () => void;
}) {
  const { t, copy } = useUI();
  const { height, width, fontScale } = useWindowDimensions();
  const full = permissions?.mode === 'RUNTIME_MODE_FULL_ACCESS';
  const [preview, setPreview] = useState<number>();
  const [focused, setFocused] = useState(false);
  const [menu, setMenu] = useState(false);
  const [bottom, setBottom] = useState(110);
  const detail = model?.detail;
  const quota = model?.quota;
  const remaining = quota?.remaining;
  const usage = remaining == null ? copy.quota : Math.round(remaining) + '%';
  const levels = model?.levels;
  const compact = width / fontScale < 500 && !!(quota || levels?.length);
  const files = draft?.files ?? [];
  const value = draft?.text ?? '';
  const { quotes, body } = splitDraft(value);
  const sending = draft?.status === 'sending';
  const retry = draft?.status === 'failed';
  const overLimit = tooLong(value.trim());
  const disabled = !ready || !hasReply(body, files.length) || sending || overLimit;

  return <View style={s.wrap} onLayout={e => setBottom(e.nativeEvent.layout.height)}>
    {preview != null && quotes[preview] && <QuoteEditor text={quoteText(quotes[preview])}
      close={() => setPreview(undefined)} replace={text => {
        onEdit(quotes.map((part, i) => i === preview ? quoteReply('', text) : part).join('') + body);
        setPreview(undefined);
      }} />}
    {jumpToUnread && <Pressable accessibilityRole="button" testID="conversation-unread"
      onPress={jumpToUnread} style={({ pressed }) => [s.unread, shared.bar, { backgroundColor: t.action }, pressed && s.pressed]}>
      <Icon name="latest" size={14} strong color={t.actionInk} />
      <Text style={[shared.small, { color: t.actionInk, fontWeight: '600' }]}>{copy.newContent}</Text>
    </Pressable>}
    {(retry || overLimit) && <Text style={[shared.meta, s.error, { color: t.danger }]} accessibilityLiveRegion="polite">
      {overLimit ? copy.tooLong : failure}
    </Text>}
    <View style={[s.box, !hasGlass && shared.shadow, { borderColor: focused ? t.composerFocus : hasGlass ? 'transparent' : t.line }]}>
      <Glass radius={25} style={s.content} color={t.composer} material="composer">
        {!!files.length && <AttachmentStrip files={files} change={setFiles} sending={sending} />}
        {!!quotes.length && <ScrollView keyboardShouldPersistTaps="handled" style={s.quotes}>
          {quotes.map((raw, index) => <QuoteBlock key={index} text={quoteText(raw)} draft
            open={sending ? undefined : () => { Keyboard.dismiss(); setPreview(index); }}>
            <IconButton name="close" size={13} color={t.secondary} disabled={sending}
              label={copy.removeQuote + ', ' + (index + 1)} testID={'remove-quote-' + index}
              onPress={() => onEdit(quotes.filter((_, i) => i !== index).join('') + body)} />
          </QuoteBlock>)}
        </ScrollView>}
        {!!quotes.length && <View style={[s.quoteDivider, { backgroundColor: t.composerInk + '26' }]} />}
        <View style={s.inputRow}>
          <IconButton name="add" label={copy.insert} onPress={() => { Keyboard.dismiss(); setMenu(true); }}
            disabled={sending} color={t.composerInk + 'AD'} size={20} testID="composer-add" />
          <TextInput ref={input} autoFocus={autoFocus} multiline editable={!sending} testID="conversation-message"
            accessibilityLabel={empty ? copy.firstMessage : copy.message} placeholder={empty ? copy.firstMessage : copy.message}
            placeholderTextColor={t.composerInk + 'AD'} selectionColor={t.composerFocus} value={body}
            onChangeText={text => onEdit(quotes.join('') + text)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={[s.input, { color: t.composerInk, maxHeight: height < 500 ? 68 : 144 }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={sending ? copy.sending : retry ? copy.retry : copy.send}
            testID="conversation-send" disabled={disabled} accessibilityState={{ disabled, busy: sending }}
            onPress={files.length && !canAttach ? () => Alert.alert(copy.insert, copy.updateBuild) : onSend}
            style={({ pressed }) => [s.sendTarget, pressed && { opacity: 0.65 }]}>
            <View style={[s.send, { backgroundColor: disabled && !sending ? t.sendDisabled : t.send }]}>
              {sending ? <ActivityIndicator color="#FFFFFF" /> :
                <Icon name={retry ? 'retry' : 'send'} size={20} color="#FFFFFF" />}
            </View>
          </Pressable>
        </View>
      </Glass>
    </View>
    {(model || focused) && <View style={[s.tools, fontScale > 1.25 && { flexWrap: 'wrap' }]}>
      {model && <Selector icon="model" driver={model.driver} title={model.name} label={copy.model}
        disabled={model.busy} open={model.open} testID="composer-model" />}
      {!!levels?.length && <EffortButton value={model?.effort} busy={model?.busy} expanded={detail === 'effort'}
        open={model?.canChange && levels.length > 1 ? () => model.show({ kind: 'effort', bottom }) : undefined} />}
      {permissions && <Selector icon={full ? 'fullMode' : 'shield'} title={modeLabel(permissions.mode, copy)}
        compact={compact} label={copy.permissions} open={permissions.open}
        testID="composer-permissions" />}
      <View style={{ flexGrow: 1 }} />
      {quota && <Pressable testID="model-usage" accessibilityRole="button" accessibilityState={{ expanded: detail === 'quota' }}
        accessibilityLabel={[quota.label, copy.quota, remaining != null && copy.remaining + ' ' + usage].filter(Boolean).join(', ')}
        onPress={() => model?.show({ kind: 'quota', bottom })} style={({ pressed }) => [shared.bar, s.usage, pressed && s.pressed]}>
        {quota.loading ? <ActivityIndicator color={t.secondary} /> : <>
          <Icon name="progress" size={16} color={detail === 'quota' ? t.disclosure : t.secondary} />
          <Text style={[shared.small, s.name, { color: remaining != null && remaining <= 10 ? t.danger : t.secondary }]}>{usage}</Text>
        </>}
      </Pressable>}
      {focused && <IconButton name="hideKeyboard" label={copy.hideKeyboard} size={20} onPress={Keyboard.dismiss} />}
    </View>}
    {menu && <AttachmentMenu files={files} bottom={bottom} change={setFiles} allowed={canAttach} close={() => setMenu(false)} />}
  </View>;
}

function Selector({ icon, driver, title, label, testID, open, compact, disabled }: {
  compact?: boolean; disabled?: boolean;
  icon: 'model' | 'shield' | 'fullMode'; driver?: string; title: string; label: string; testID: string; open?: () => void;
}) {
  const { t } = useUI();
  const color = icon === 'fullMode' ? t.fullAccess : t.ink;
  if (!open) return <View accessible accessibilityLabel={label === title ? title : label + ', ' + title} style={[shared.bar, s.fixed, compact && shared.center]}>
    <Icon name={icon} size={16} color={t.secondary} />
    {!compact && <Text numberOfLines={1} style={[shared.meta, { color: t.secondary }]}>{title}</Text>}
  </View>;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label === title ? title : label + ', ' + title} onPress={open} disabled={disabled}
    style={({ pressed }) => [compact ? s.tool : s.selector, pressed && { opacity: 0.55 }]}>
    <View style={[s.pill, compact && s.compact, { backgroundColor: icon === 'fullMode' ? t.fullAccess + '14' : t.paper }]}>
      {icon === 'model' ? <Agent driver={driver} size={20} /> : <Icon name={icon} size={20} color={color} />}
      {!compact && <>
        <Text numberOfLines={1} ellipsizeMode="middle" style={[shared.meta, s.name, { color }]}>{title}</Text>
        <Icon name="down" size={11} color={color} />
      </>}
    </View>
  </Pressable>;
}

const lineHeight = 24;
const inputPadding = (target - lineHeight) / 2;
// iOS places the extra leading above the text in a multiline field.
const baselineOffset = Platform.OS === 'ios' ? 2 : 0;

const s = StyleSheet.create({
  unread: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, minHeight: target,
    borderRadius: 25, marginBottom: 6, gap: 6 },
  wrap: { paddingHorizontal: 18, paddingTop: 7, paddingBottom: 5 },
  error: { paddingHorizontal: 8, paddingBottom: 8 },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26 },
  content: { paddingHorizontal: 2, paddingVertical: 2 },
  quotes: { flexGrow: 0, maxHeight: 104, marginTop: 2 },
  quoteDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end' },
  input: { flex: 1, minHeight: target, fontSize: 17, lineHeight,
    paddingTop: inputPadding - baselineOffset, paddingBottom: inputPadding + baselineOffset,
    paddingHorizontal: 5, textAlignVertical: 'center' },
  sendTarget: { width: target, height: target, alignItems: 'center', justifyContent: 'center' },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  tool: { minHeight: target, minWidth: target, justifyContent: 'center', alignItems: 'center' },
  compact: { paddingHorizontal: 7, minWidth: 34, justifyContent: 'center' },
  usage: { minWidth: target, minHeight: target, gap: 4, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  fixed: { gap: 5, paddingHorizontal: 5, minHeight: target },
  selector: { minHeight: target, flexShrink: 1, justifyContent: 'center', minWidth: 85 },
  pill: { flexDirection: 'row', alignItems: 'center', minHeight: 34, gap: 6, paddingHorizontal: 11, borderRadius: 18 },
  name: { flexShrink: 1, fontWeight: '500' },
});
