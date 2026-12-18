import { Button, Host, HStack, Label, ProgressView, RNHostView, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel, buttonBorderShape, buttonStyle, controlSize, disabled, foregroundStyle, frame, tint,
} from '@expo/ui/swift-ui/modifiers';
import type { SFSymbol } from 'expo-symbols';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import type { Theme } from './theme';

export function SwiftButton({ t, label, onPress, symbol, secondary, busy, inactive, testID }: {
  t: Theme; label: string; onPress: () => void; symbol?: SFSymbol; secondary?: boolean;
  busy?: boolean; inactive?: boolean; testID?: string;
}) {
  const ink = secondary ? t.ink : t.actionInk;
  return <Host matchContents={{ vertical: true }} style={{ alignSelf: 'stretch', minHeight: 52 }} alignment="center">
    <Button testID={testID} onPress={onPress} modifiers={[
      buttonStyle(secondary ? 'glass' : 'glassProminent'), controlSize('large'),
      tint(secondary ? t.ink : t.action), disabled(!!inactive || !!busy), accessibilityLabel(label),
    ]}>
      {busy ? <ProgressView modifiers={[tint(ink), frame({ maxWidth: Infinity })]} /> :
        <Label title={label} systemImage={symbol} modifiers={[
          foregroundStyle(ink), frame({ maxWidth: Infinity, minHeight: 24 }),
        ]} />}
    </Button>
  </Host>;
}

// Give icon-only controls their own square host so the SwiftUI button owns
// hit testing, VoiceOver and the native press animation.
export function SwiftToolbarButton({ label, icon, onPress, testID, ink, inactive, busy, caption, camera }: {
  label: string; icon: ReactElement; onPress: () => void; testID?: string; ink: string;
  inactive?: boolean; busy?: boolean; caption?: boolean; camera?: boolean;
}) {
  const glyph = <RNHostView matchContents>
    <View collapsable={false} pointerEvents="none">{icon}</View>
  </RNHostView>;
  return <Host alignment="center" colorScheme={camera ? 'dark' : undefined}
    fitContents={caption} style={caption ? { minHeight: 44, flexShrink: 1 } : { width: 48, height: 48 }}>
    <Button testID={testID} onPress={onPress} modifiers={[
      buttonStyle('glass'), buttonBorderShape(caption ? 'capsule' : 'circle'), controlSize('large'),
      tint(ink), disabled(!!inactive || !!busy), accessibilityLabel(label),
    ]}>
      {busy ? <ProgressView modifiers={[tint(ink), frame({ width: 20, height: 20 })]} /> : caption ?
        <HStack spacing={7}>{glyph}<Text modifiers={[foregroundStyle(ink)]}>{label}</Text></HStack> : glyph}
    </Button>
  </Host>;
}
