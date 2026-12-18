import { AttachmentMenu, AttachmentStrip } from './Attachments';
import { useState, type RefObject } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, Pressable, StyleSheet, Text, TextInput, View,
  useWindowDimensions, type TextInputInstance,
} from 'react-native';
import { Icon, IconButton, shared, target, useUI } from './chrome';
import { Glass, hasGlass } from './Glass';
import { modeLabel } from './modelCatalog';
import { tooLong } from './message';
import type { Draft, DraftFile } from './state';

export function Composer({ draft, onEdit, onSend, input, permissions, canAttach, setFiles, jumpToUnread, model, empty }: {
  empty: boolean;
  model?: { name: string; open: () => void };
  draft?: Draft;
  onEdit: (text: string) => void;
  onSend: () => void;
  input: RefObject<TextInputInstance | null>;
  permissions?: { mode?: string; open: () => void };
  canAttach: boolean;
  setFiles: (files: DraftFile[]) => void;
  jumpToUnread?: () => void;
}) {
  const { t, copy } = useUI();
  const { height } = useWindowDimensions();
  const full = permissions?.mode === 'RUNTIME_MODE_FULL_ACCESS';
  const [focused, setFocused] = useState(false);
  const [menu, setMenu] = useState(false);
  const [bottom, setBottom] = useState(110);
  const files = draft?.files ?? [];
  const value = draft?.text ?? '';
  const sending = draft?.status === 'sending';
  const retry = draft?.status === 'failed';
  const overLimit = tooLong(value.trim());
  const disabled = (!value.trim() && !files.length) || sending || overLimit;

  return <View style={s.wrap} onLayout={e => setBottom(e.nativeEvent.layout.height)}>
    {jumpToUnread && <Pressable accessibilityRole="button" testID="conversation-unread"
      onPress={jumpToUnread} style={[s.unread, shared.bar, { backgroundColor: t.action }]}>
      <Icon name="latest" size={14} strong color={t.actionInk} />
      <Text style={[shared.small, { color: t.actionInk, fontWeight: '600' }]}>{copy.newContent}</Text>
    </Pressable>}
    {(retry || overLimit) && <Text style={[shared.meta, s.error, { color: t.danger }]} accessibilityLiveRegion="polite">
      {overLimit ? copy.tooLong : copy.sendFailed}
    </Text>}
    <View style={[s.box, !hasGlass && shared.shadow, { borderColor: focused ? t.composerFocus : hasGlass ? 'transparent' : t.line }]}>
      <Glass radius={25} style={s.content} color={t.composer} material="composer">
        {!!files.length && <AttachmentStrip files={files} change={setFiles} sending={sending} />}
        <View style={s.inputRow}>
          <IconButton name="add" label={copy.insert} onPress={() => { Keyboard.dismiss(); setMenu(true); }}
            disabled={sending} color={t.composerInk + 'AD'} size={20} testID="composer-add" />
          <TextInput ref={input} multiline editable={!sending} testID="conversation-message"
            accessibilityLabel={empty ? copy.firstMessage : copy.message} placeholder={empty ? copy.firstMessage : copy.message}
            placeholderTextColor={t.composerInk + 'AD'} selectionColor={t.composerFocus} value={value} onChangeText={onEdit}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={[s.input, { color: t.composerInk, maxHeight: height < 500 ? 68 : 144 }]} />
          <Pressable accessibilityRole="button" accessibilityLabel={sending ? copy.sending : retry ? copy.retry : copy.send}
            testID="conversation-send" disabled={disabled} accessibilityState={{ disabled, busy: sending }}
            onPress={files.length && !canAttach ? () => Alert.alert(copy.insert, copy.manageOnMac) : onSend}
            style={({ pressed }) => [s.sendTarget, pressed && { opacity: 0.65 }]}>
            <View style={[s.send, { backgroundColor: disabled && !sending ? t.sendDisabled : t.send }]}>
              {sending ? <ActivityIndicator color="#FFFFFF" /> :
                <Icon name={retry ? 'retry' : 'send'} size={20} color="#FFFFFF" />}
            </View>
          </Pressable>
        </View>
      </Glass>
    </View>
    {(model || focused) && <View style={s.tools}>
      {model && <Selector icon="model" title={model.name} label={copy.modelQuota} open={model.open} testID="composer-model" />}
      {permissions && <Selector icon={full ? 'fullMode' : 'shield'} title={modeLabel(permissions.mode, copy)}
        label={copy.permissions} open={permissions.open} testID="composer-permissions" />}
      <View style={{ flexGrow: 1 }} />
      {focused && <IconButton name="hideKeyboard" label={copy.hideKeyboard} size={20} onPress={Keyboard.dismiss} />}
    </View>}
    {menu && <AttachmentMenu files={files} bottom={bottom} change={setFiles} allowed={canAttach} close={() => setMenu(false)} />}
  </View>;
}

function Selector({ icon, title, label, testID, open }: {
  icon: 'model' | 'shield' | 'fullMode'; title: string; label: string; testID: string; open: () => void;
}) {
  const { t } = useUI();
  const color = icon === 'fullMode' ? t.fullAccess : t.ink;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label + ', ' + title} onPress={open}
    style={({ pressed }) => [s.selector, pressed && { opacity: 0.55 }]}>
    <View style={[s.pill, { backgroundColor: icon === 'fullMode' ? t.fullAccess + '14' : t.paper }]}>
      <Icon name={icon} size={20} color={color} />
      <Text numberOfLines={1} style={[shared.meta, s.name, { color }]}>{title}</Text>
      <Icon name="down" size={11} color={color} />
    </View>
  </Pressable>;
}

const s = StyleSheet.create({
  unread: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, minHeight: target,
    borderRadius: 25, marginBottom: 6, gap: 6 },
  wrap: { paddingHorizontal: 18, paddingTop: 7, paddingBottom: 5 },
  error: { paddingHorizontal: 8, paddingBottom: 8 },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26 },
  content: { paddingHorizontal: 2, paddingVertical: 2 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end' },
  input: { flex: 1, minHeight: target, fontSize: 17, lineHeight: 24, paddingVertical: (target - 24) / 2,
    paddingHorizontal: 5, textAlignVertical: 'center' },
  sendTarget: { width: target, height: target, alignItems: 'center', justifyContent: 'center' },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3 },
  selector: { minHeight: target, flexShrink: 1, justifyContent: 'center', minWidth: target },
  pill: { flexDirection: 'row', alignItems: 'center', minHeight: 34, gap: 6, paddingHorizontal: 11, borderRadius: 18 },
  name: { flexShrink: 1, fontWeight: '500' },
});
