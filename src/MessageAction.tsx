import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, shared, target, useUI } from './chrome';

export function MessageAction({ name, label, onPress, standalone }: {
  name: 'copy' | 'quote' | 'share' | 'check'; standalone?: boolean; label: string; onPress: () => void;
}) {
  const { t } = useUI();
  const color = name === 'check' ? t.addition : t.secondary;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={[styles.target, shared.center, standalone && styles.standalone]}>
    {({ pressed }) => <View pointerEvents="none" style={[styles.feedback, shared.center, pressed && { backgroundColor: t.paper }]}>
      <Icon name={name} size={16} color={color} />
    </View>}
  </Pressable>;
}

const styles = StyleSheet.create({
  target: { width: 30, height: target, paddingBottom: target - 36 },
  standalone: { width: target, paddingBottom: 0 },
  feedback: { width: 28, height: 28, borderRadius: 14 },
});
