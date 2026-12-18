import { Button, Host, Label, ProgressView } from '@expo/ui/swift-ui';
import {
  accessibilityLabel, buttonStyle, controlSize, disabled, foregroundStyle, frame, tint,
} from '@expo/ui/swift-ui/modifiers';
import type { SFSymbol } from 'expo-symbols';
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
