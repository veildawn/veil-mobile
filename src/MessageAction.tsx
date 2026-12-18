import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Icon, shared, target, useUI } from './chrome';

export function CopyButton({ text, standalone, label }: { text: string; label?: string; standalone?: boolean }) {
  const { copy } = useUI();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <MessageAction standalone={standalone} name={copied ? 'check' : 'copy'} label={copied ? copy.copied : label ?? copy.copy}
    onPress={async () => {
      try {
        await Clipboard.setStringAsync(text);
        setCopied(true);
        AccessibilityInfo.announceForAccessibility(copy.copied);
      } catch { Alert.alert(copy.copyFailed); }
    }} />;
}

export function MessageAction({ name, label, onPress, standalone }: {
  name: 'copy' | 'quote' | 'share' | 'check'; standalone?: boolean; label: string; onPress: () => void;
}) {
  const { t } = useUI();
  const color = name === 'check' ? t.addition : t.secondary;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={[styles.target, shared.center, standalone && styles.standalone]}>
    {({ pressed }) => <View pointerEvents="none" style={[styles.feedback, shared.center, pressed && { backgroundColor: t.paper }]}>
      <Icon name={name} size={standalone ? 19 : 16} color={color} />
    </View>}
  </Pressable>;
}

const styles = StyleSheet.create({
  target: { width: 30, height: target, paddingBottom: target - 36 },
  standalone: { width: target, paddingBottom: 0 },
  feedback: { width: 28, height: 28, borderRadius: 14 },
});
