import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { agentSwitch } from './agentSwitch';
import { shared, useUI } from './chrome';
import { useDisclosure } from './Disclosure';
import { Agent } from './LibraryIcons';
import type { VeilMessage } from './transport';

export function AgentSwitchRow({ message }: { message: VeilMessage }) {
  const { copy, t } = useUI();
  const { fontScale } = useWindowDimensions();
  const { open, toggle } = useDisclosure();
  const { title, sides, summary, handoff, show, hide } = agentSwitch(message, copy);
  const rule = <View style={[s.rule, { backgroundColor: t.line }]} />;
  return <View style={s.row}>
    <View accessible accessibilityLabel={title} style={s.heading}>
      {rule}
      {sides ? <View style={s.title}>
        {sides.map((side, index) => <View key={index} style={[s.side, fontScale > 1.6 && s.stacked]}>
          <Text style={[s.label, { color: t.activity }]}>{side.prefix}</Text>
          <View style={s.side}>
            <Agent driver={side.driver} size={13 * fontScale} />
            <Text style={[s.label, s.name, { color: index ? t.ink : t.secondary }]}>{side.label}</Text>
          </View>
        </View>)}
      </View> : <Text style={[s.label, s.name, { color: t.secondary }]}>{title}</Text>}
      {rule}
    </View>
    {!!summary && <View style={s.summary}>
      <Text style={[s.caption, { color: t.activity }]}>{summary}</Text>
      {!!handoff && <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        testID={'toggle-handoff-' + message.id} hitSlop={16} onPress={toggle}
        style={({ pressed }) => pressed && shared.pressed}>
        <Text style={[s.caption, s.link, { color: t.composerFocus }]}>{open ? hide : show}</Text>
      </Pressable>}
    </View>}
    {open && !!handoff && <ScrollView nestedScrollEnabled style={[s.detail, { backgroundColor: t.paper }]}
      contentContainerStyle={s.padding}>
      <Text selectable style={[shared.mono, s.body, { color: t.secondary }]}>{handoff}</Text>
    </ScrollView>}
  </View>;
}

const s = StyleSheet.create({
  row: { marginVertical: 12, gap: 6 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rule: { height: 1, flex: 1, minWidth: 12 },
  title: { flexDirection: 'row', flexShrink: 1, flexWrap: 'wrap', justifyContent: 'center', gap: 5 },
  side: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', flexShrink: 1, gap: 4 },
  stacked: { flexDirection: 'column', width: '100%' },
  label: { fontSize: 12, fontWeight: '500' },
  name: { flexShrink: 1, textAlign: 'center' },
  summary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8, rowGap: 4 },
  caption: { fontSize: 11.5, textAlign: 'center' },
  link: { fontWeight: '500' },
  detail: { maxHeight: 320, borderRadius: 10, borderCurve: 'continuous' },
  padding: { padding: 12 },
  body: { fontSize: 12, lineHeight: 17 },
});
