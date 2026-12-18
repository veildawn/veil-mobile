import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon, shared, target, useUI } from './chrome';

export function QuoteBlock({ text, draft, children }: {
  text: string; draft?: boolean; children?: ReactNode;
}) {
  const { t, copy } = useUI();
  const ink = draft ? t.composerInk : t.promptInk;
  return <View style={[s.row, draft && s.draft]}>
    <View style={draft ? s.draftMark : s.mark}>
      <Icon name="quote" size={draft ? 17 : 15} color={ink + '99'} />
    </View>
    <Text accessibilityLabel={copy.quote + ', ' + text} numberOfLines={draft ? 2 : undefined}
      style={[shared.meta, s.text, draft && s.draftText, { color: ink + 'B8' }]}>
      {text}
    </Text>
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
