import * as Clipboard from 'expo-clipboard';
import { useRef, useState, type RefObject } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, Pressable, StyleSheet, Text, TextInput, View,
  useWindowDimensions, type TextInputInstance,
} from 'react-native';
import { Icon, IconButton, Menu, MenuItem, shared, target, useUI } from './chrome';
import { Glass, hasGlass } from './Glass';
import { Agent } from './LibraryIcons';
import { insertCode, tooLong } from './message';
import type { Draft } from './state';

export function Composer({ draft, onEdit, onSend, input, quoteLast, refresh, refreshing, jumpToLatest, unread, model, empty }: {
  unread: boolean;
  empty: boolean;
  model?: { name: string; driver?: string; open: () => void };
  draft?: Draft;
  onEdit: (text: string) => void;
  onSend: () => void;
  input: RefObject<TextInputInstance | null>;
  quoteLast?: () => void;
  refresh: () => void;
  refreshing: boolean;
  jumpToLatest?: () => void;
}) {
  const { t, copy } = useUI();
  const { height, width } = useWindowDimensions();
  const compact = width < 370 || (width < 410 && !!jumpToLatest && !unread);
  const selection = useRef({ start: 0, end: 0 });
  const [focused, setFocused] = useState(false);
  const [menu, setMenu] = useState(false);
  const value = draft?.text ?? '';
  const sending = draft?.status === 'sending';
  const retry = draft?.status === 'failed';
  const overLimit = tooLong(value.trim());
  const disabled = !value.trim() || sending || overLimit;

  function edit(text: string, caret: number) {
    onEdit(text);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelection(caret, caret);
    });
  }

  function code(fromMenu = false) {
    const { start, end } = fromMenu || input.current?.isFocused() ? selection.current : { start: value.length, end: value.length };
    const result = insertCode(value, start, end);
    edit(result.text, result.caret);
  }

  async function paste() {
    setMenu(false);
    const pasted = await Clipboard.getStringAsync().catch(() => '');
    if (!input.current) return;
    if (!pasted) return Alert.alert(copy.clipboardEmpty);
    const { start, end } = selection.current;
    edit(value.slice(0, start) + pasted + value.slice(end), start + pasted.length);
  }

  return <View style={s.wrap}>
    {jumpToLatest && unread && <Pressable accessibilityRole="button" testID="conversation-unread"
      onPress={jumpToLatest} style={[s.unread, shared.bar, { backgroundColor: t.action }]}>
      <Icon name="latest" size={14} strong color={t.actionInk} />
      <Text style={[shared.small, { color: t.actionInk, fontWeight: '600' }]}>{copy.newContent}</Text>
    </Pressable>}
    {(retry || overLimit) && <Text style={[shared.meta, s.error, { color: t.danger }]} accessibilityLiveRegion="polite">
      {overLimit ? copy.tooLong : copy.sendFailed}
    </Text>}
    <View style={[s.box, !hasGlass && shared.shadow, { borderColor: focused ? t.secondary : hasGlass ? 'transparent' : t.line }]}>
      <Glass radius={25} style={s.content} color={t.surface} material="composer">
        <TextInput ref={input} multiline editable={!sending} testID="conversation-message"
          accessibilityLabel={empty ? copy.firstMessage : copy.message} placeholder={empty ? copy.firstMessage : copy.message} placeholderTextColor={t.secondary}
          selectionColor={t.ink} value={value} onChangeText={onEdit} onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)} onSelectionChange={e => { selection.current = e.nativeEvent.selection; }}
          style={[s.input, { color: t.ink, maxHeight: height < 500 ? 68 : 144 }]} />
        <View style={s.tools}>
          <IconButton name="add" label={copy.insert} onPress={() => {
            if (!focused) selection.current = { start: value.length, end: value.length };
            Keyboard.dismiss();
            setMenu(true);
          }} disabled={sending} size={16} testID="composer-add" />
          {(!model || !compact) && <IconButton name="code" label={copy.insertCode} color={t.secondary}
            size={16} onPress={() => code()} disabled={sending} testID="composer-code" />}
          {model && <Pressable testID="composer-model" accessibilityRole="button" hitSlop={{ top: 5, bottom: 5 }}
            accessibilityLabel={copy.modelQuota + ', ' + model.name} onPress={model.open}
            style={({ pressed }) => [s.model, { backgroundColor: pressed ? t.tint : t.paper }]}>
            <Agent driver={model.driver} />
            <Text numberOfLines={1} style={[shared.small, s.modelName, { color: t.ink }]}>{model.name}</Text>
            <Icon name="down" size={10} strong color={t.secondary} />
          </Pressable>}
          <View style={{ flexGrow: 1, minWidth: 2 }} />
          {jumpToLatest && !unread && <IconButton name="latest" label={copy.latest} onPress={jumpToLatest}
            testID="conversation-latest" size={17} strong />}
          {focused && (!jumpToLatest || unread || !compact) && <IconButton name="hideKeyboard" label={copy.hideKeyboard} size={16}
            color={t.secondary} onPress={Keyboard.dismiss} />}
          {!model && <IconButton name="refresh" label={copy.refresh} color={t.secondary} onPress={refresh}
            busy={refreshing} disabled={sending} size={17} testID="conversation-refresh" />}
          <Pressable accessibilityRole="button" accessibilityLabel={sending ? copy.sending : retry ? copy.retry : copy.send}
            testID="conversation-send" disabled={disabled} accessibilityState={{ disabled, busy: sending }}
            onPress={onSend} style={({ pressed }) => [s.sendTarget, pressed && { opacity: 0.65 }]}>
            <View style={[s.send, { backgroundColor: disabled && !sending ? t.disabled : t.action }]}>
              {sending ? <ActivityIndicator color={t.actionInk} /> :
                <Icon name={retry ? 'retry' : 'send'} size={16} strong color={t.actionInk} />}
            </View>
          </Pressable>
        </View>
      </Glass>
    </View>
    {menu && <Menu title={copy.insert} close={() => setMenu(false)}>
      <MenuItem icon="paste" label={copy.paste} onPress={() => void paste()} />
      {compact && model && <MenuItem icon="code" label={copy.insertCode} onPress={() => { setMenu(false); code(true); }} />}
      {quoteLast && <MenuItem icon="quote" label={copy.quoteLast} onPress={() => { setMenu(false); quoteLast(); }} />}
    </Menu>}
  </View>;
}

const s = StyleSheet.create({
  unread: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, minHeight: target,
    borderRadius: 25, marginBottom: 6, gap: 6 },
  model: { minHeight: 35, flexShrink: 1, marginLeft: 4, borderRadius: 18, gap: 6, paddingHorizontal: 11,
    flexDirection: 'row', alignItems: 'center' },
  modelName: { flexShrink: 1, fontWeight: '500' },
  wrap: { paddingHorizontal: 12, paddingTop: 7, paddingBottom: 7 },
  error: { paddingHorizontal: 8, paddingBottom: 8 },
  box: { borderWidth: 1, borderRadius: 26 },
  content: { paddingHorizontal: 4, paddingVertical: 3 },
  input: { fontSize: 17, lineHeight: 24, flexShrink: 1, paddingVertical: 11, paddingHorizontal: 8, marginHorizontal: 4, minHeight: 48 },
  tools: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 3, paddingBottom: 1 },
  sendTarget: { width: target, height: target, alignItems: 'center', justifyContent: 'center' },
  send: { width: 31, height: 31, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
