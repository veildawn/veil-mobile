import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, shared, target, useUI } from './chrome';

export function QuoteBlock({ text, draft, children, open }: {
  text: string; draft?: boolean; open?: () => void; children?: ReactNode;
}) {
  const { t, copy } = useUI();
  const ink = draft ? t.composerInk : t.bubbleInk;
  return <View style={[s.row, draft && s.draft]}>
    <View style={draft ? s.draftMark : s.mark}>
      <Icon name="quote" size={draft ? 17 : 15} color={ink + '99'} />
    </View>
    {draft ? <Pressable disabled={!open} onPress={open} accessibilityRole="button"
      style={({ pressed }) => [shared.flex, s.draftText, pressed && shared.pressed]} testID="quote-preview">
      <Text style={[shared.small, { color: t.disclosure }]}>{copy.quoteLength.replace('{n}', String(Array.from(text).length))}  ›</Text>
      <Text numberOfLines={2} style={[shared.meta, { color: ink + 'B8' }]}>{text}</Text>
    </Pressable> : <Text accessibilityLabel={copy.quote + ', ' + text}
      style={[shared.meta, s.text, { color: ink + 'B8' }]}>
      {text}
    </Text>}
    {children}
  </View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  mark: { paddingTop: 2 },
  draft: { alignItems: 'center', gap: 0 },
  draftMark: { width: target, alignItems: 'center' },
  draftText: { paddingHorizontal: 5, paddingVertical: 6 },
  text: { flexShrink: 1, flexGrow: 1 },
});
