import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon, shared, target, useUI } from './chrome';
import { Glass } from './Glass';
import { effortLabel } from './modelCatalog';

export function EffortButton({ value, expanded, open, busy, inPicker }: {
  value?: string; expanded: boolean; open?: () => void; busy?: boolean; inPicker?: boolean;
}) {
  const { t, copy } = useUI();
  const label = value ? effortLabel(value, copy) : copy.defaultOption;
  return <Pressable testID={inPicker ? 'picker-effort' : 'choose-effort'} accessibilityRole="button"
    accessibilityLabel={copy.effort + ', ' + label} accessibilityState={{ expanded, disabled: !open || busy, busy }}
    disabled={!open || busy} onPress={open}
    style={({ pressed }) => [shared.center, s.target, pressed && { opacity: 0.55 }]}>
    <View style={[shared.bar, s.pill, inPicker && s.pickerPill, { backgroundColor: expanded ? t.prompt : t.paper }]}>
      {busy ? <ActivityIndicator color={t.secondary} /> : <Icon name="reasoning" size={17} />}
      <Text numberOfLines={1} style={[shared.meta, s.value, { color: t.ink }]}>{label}</Text>
      {inPicker && open && <Icon name={expanded ? 'down' : 'up'} size={11} />}
    </View>
  </Pressable>;
}

export type ComposerPopup = { kind: 'quota' | 'effort'; bottom: number };

// Stay in the presenting view so the keyboard and the model sheet keep their focus.
export function OptionsOverlay({ anchor, bottom, close, children }: {
  anchor: ComposerPopup['kind'] | 'picker'; bottom: number; close: () => void; children: ReactNode;
}) {
  const { t, copy } = useUI();
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => handler.remove();
  }, [close]);
  return <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={close}>
    <Pressable testID="options-dismiss" style={StyleSheet.absoluteFill} accessibilityRole="button"
      accessibilityLabel={copy.close} onPress={close} />
    <View pointerEvents="box-none" style={[shared.boundary, s.anchor, { paddingBottom: bottom }]}>
      <Glass radius={26} color={t.surface} material="menu" style={[s.popup, { backgroundColor: t.surface + 'DD' },
        anchor === 'quota' && s.wide, anchor === 'effort' && s.composerEffort]}>
        <ScrollView style={s.scroll} bounces={false} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </Glass>
    </View>
  </View>;
}

export function EffortOptions({ levels, value, choose }: {
  levels: string[]; value?: string; choose: (level: string) => void;
}) {
  const { t, copy } = useUI();
  return <View style={s.options} testID="effort-options">
    <Text accessibilityRole="header" style={[shared.meta, s.header, { color: t.secondary }]}>{copy.effort}</Text>
    {levels.map(level => {
      const selected = level === value;
      return <Pressable key={level} testID={'effort-' + level} accessibilityRole="radio"
        accessibilityState={{ checked: selected }} onPress={() => choose(level)}
        style={({ pressed }) => [shared.bar, s.option, { backgroundColor: pressed ? t.tint : selected ? t.prompt : 'transparent' }]}>
        <Text style={[shared.body, shared.flex, { color: selected ? t.promptInk : t.ink }, selected && s.selected]}>
          {effortLabel(level, copy)}
        </Text>
        {selected && <Icon name="check" size={16} strong color={t.disclosure} />}
      </Pressable>;
    })}
  </View>;
}

const s = StyleSheet.create({
  target: { minHeight: target, minWidth: target, maxWidth: '50%' },
  value: { flexShrink: 1, fontWeight: '500' },
  pill: { minHeight: 34, borderRadius: 18, gap: 4, paddingHorizontal: 9 },
  pickerPill: { minHeight: 38, borderRadius: 19, gap: 7, paddingHorizontal: 13 },
  anchor: { justifyContent: 'flex-end', alignItems: 'flex-end', paddingHorizontal: 18, paddingTop: 8 },
  composerEffort: { alignSelf: 'flex-start', marginLeft: '13%', maxWidth: '87%' },
  popup: { width: 222, maxWidth: '100%', maxHeight: '100%', borderCurve: 'continuous',
    boxShadow: '0 10px 28px #0000001A, 0 0 0 0.5px #00000022' },
  wide: { width: 344 },
  scroll: { flexGrow: 0, borderRadius: 26 },
  options: { padding: 7 },
  header: { paddingHorizontal: 13, paddingTop: 6, paddingBottom: 8, fontWeight: '500' },
  option: { minHeight: target, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 17 },
  selected: { fontWeight: '600' },
});
