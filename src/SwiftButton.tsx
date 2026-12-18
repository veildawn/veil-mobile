import { Button, Host, HStack, Label, ProgressView, RNHostView, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel, buttonStyle, contentShape, controlSize, disabled, foregroundStyle, frame, glassEffect,
  lineLimit, padding, shapes, tint,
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

export type SwiftToolbarAction = {
  label: string; icon: ReactElement; onPress: () => void; testID?: string; ink: string;
  disabled?: boolean; busy?: boolean;
};

// Size the labels explicitly. SwiftUI's standard glass button padding varies with control size.
export function SwiftToolbarButton({ actions, width, height, caption, camera }: {
  actions: SwiftToolbarAction[]; width: number; height: number; caption?: boolean; camera?: boolean;
}) {
  return <Host alignment="center" colorScheme={camera ? 'dark' : undefined}
    fitContents={caption} style={caption ? { height, flexShrink: 1 } : { width: width * actions.length, height }}>
    <HStack spacing={0} modifiers={[glassEffect({ glass: { variant: 'regular', interactive: true }, shape: 'capsule' })]}>
      {actions.map(({ label, icon, onPress, testID, ink, disabled: inactive, busy }) => {
        const content = <HStack spacing={7} modifiers={[
          ...(caption ? [padding({ horizontal: 16 }), frame({ height })] : [frame({ width, height })]),
          contentShape(shapes.rectangle()),
        ]}>
          {busy ? <ProgressView modifiers={[tint(ink), frame({ width: 22, height: 22 })]} /> :
            <RNHostView matchContents>
              <View collapsable={false} pointerEvents="none">{icon}</View>
            </RNHostView>}
          {caption && <Text modifiers={[foregroundStyle(ink), lineLimit(1)]}>{label}</Text>}
        </HStack>;
        const modifiers = [buttonStyle('plain'), disabled(!!inactive || !!busy), accessibilityLabel(label)];
        return <Button key={testID ?? label} testID={testID} onPress={onPress} modifiers={modifiers}>
          {content}
        </Button>;
      })}
    </HStack>
  </Host>;
}
