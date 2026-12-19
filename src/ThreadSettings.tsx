import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Icon, Menu, Notice, shared, useUI } from './chrome';
import { useProviders } from './Models';
import { permissionOptions } from './modelCatalog';
import type { PairedHost } from './transport';

type SettingsProps = { close: () => void; busy: boolean; save: (value: string) => void };

export function RenameThread({ title, close, save, busy }: SettingsProps & { title: string }) {
  const { t, copy } = useUI();
  const [value, set] = useState(title);
  const next = value.trim();
  const tooLong = new TextEncoder().encode(next).length > 256;
  const disabled = busy || !next || tooLong || next === title;
  return <Menu title={copy.rename} close={close} busy={busy}
    footer={<Button label={copy.save} busy={busy} disabled={disabled} onPress={() => save(next)} />}>
    <TextInput accessibilityLabel={copy.rename} testID="thread-title" autoFocus selectTextOnFocus editable={!busy}
      value={value} onChangeText={set} returnKeyType="done" onSubmitEditing={() => !disabled && save(next)}
      style={[shared.body, s.field, { backgroundColor: t.paper, color: t.ink }]} />
    {tooLong && <Notice message={copy.nameLimit} />}
  </Menu>;
}

export function PermissionMenu({ host, instance, mode, close, save, busy }: SettingsProps & {
  host: PairedHost; instance: string; mode?: string;
}) {
  const { t, copy } = useUI();
  const { providers, reload } = useProviders(host);
  const provider = providers?.find(p => p.id === instance);
  const options = provider && permissionOptions(provider, copy);
  const [help, setHelp] = useState(false);
  function choose(value: string) {
    if (value === mode) return close();
    if (!host.canSend) return close();
    if (value !== 'RUNTIME_MODE_FULL_ACCESS') return save(value);
    Alert.alert(copy.fullPrompt, copy.fullWarning, [
      { text: copy.cancel, style: 'cancel' },
      { text: copy.fullMode, style: 'destructive', onPress: () => save(value) },
    ]);
  }
  return <Menu title={copy.permissions} close={close} busy={busy} header={<View style={s.heading}>
    <Text accessibilityRole="header" style={[s.title, { color: t.ink }]}>{copy.permissions}</Text>
    <Pressable hitSlop={13} accessibilityRole="button" accessibilityState={{ expanded: help }} onPress={() => setHelp(!help)}
      style={({ pressed }) => pressed && shared.pressed}>
      <Text style={[s.learn, { color: t.disclosure }]}>{copy.learnMore}</Text>
    </Pressable>
  </View>}>
    {help && <Text style={[shared.meta, s.note, { color: t.secondary }]}>{copy.permissionHelp}</Text>}
    {!providers ? <ActivityIndicator /> : !options?.rows.length ? <Notice message={copy.noModels} retry={reload} /> :
      <View style={[s.group, { backgroundColor: t.ink + '0C' }]}>
        {options.rows.map(({ mode: value, label, detail, icon }, index) => {
          const selected = mode === value;
          const full = icon === 'fullMode';
          const ink = full ? t.fullAccess : t.ink;
          return <Pressable key={value} testID={'mode-' + icon} accessibilityRole="button"
            disabled={busy} accessibilityState={{ selected, disabled: busy }} onPress={() => choose(value)}
            style={({ pressed }) => [s.row, pressed && { backgroundColor: t.tint }]}>
            <Icon name={icon} color={ink} size={21} />
            <View style={[shared.flex, s.text, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.ink + '20' }]}>
              <View style={shared.flex}>
                <Text style={[s.label, { color: ink }]}>{label}</Text>
                {!!detail && <Text style={[shared.meta, { color: full ? ink : t.secondary }]}>{detail}</Text>}
              </View>
              {selected && <Icon name="check" size={17} />}
            </View>
          </Pressable>;
        })}
      </View>}
    {options?.notice && <Text style={[shared.small, s.note, { color: t.secondary }]}>{copy.supervisedNotice}</Text>}
    {busy && <ActivityIndicator />}
  </Menu>;
}

const s = StyleSheet.create({
  field: { marginHorizontal: 8, marginBottom: 14, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16 },
  heading: { alignItems: 'center', paddingTop: 9, paddingBottom: 15 },
  title: { fontWeight: '600', fontSize: 15, lineHeight: 19 },
  learn: { fontSize: 14, lineHeight: 19, fontWeight: '500' },
  group: { marginHorizontal: 11, marginBottom: 12, borderRadius: 25, borderCurve: 'continuous', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, gap: 13 },
  text: { flexDirection: 'row', alignItems: 'center', minHeight: 64, gap: 9, paddingVertical: 10, paddingRight: 18 },
  label: { fontSize: 17, lineHeight: 22 },
  note: { marginHorizontal: 18, marginBottom: 12 },
});
