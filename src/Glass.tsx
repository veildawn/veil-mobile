import { requireOptionalNativeModule } from 'expo';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, UIManager, View, type StyleProp, type ViewStyle } from 'react-native';

// Older development clients and Expo Go may not contain the native views.
// Check before loading their JS bindings, which register views at import time.
const ios = Platform.OS === 'ios' && requireOptionalNativeModule('ExpoGlassEffect')
  ? require('expo-glass-effect') as typeof import('expo-glass-effect') : null;
export const IOSGlass = ios?.isGlassEffectAPIAvailable() && ios.isLiquidGlassAvailable() ? ios.GlassView : null;
const swift = IOSGlass && requireOptionalNativeModule('ExpoUI')
  ? require('./SwiftButton') as typeof import('./SwiftButton') : null;
export const GlassButton = swift?.SwiftButton;
export const GlassToolbarButton = swift?.SwiftToolbarButton;

const AndroidGlass = Platform.OS === 'android' && UIManager.hasViewManagerConfig('LiquidGlassmorphismView')
  ? (require('react-native-liquid-glassmorphism') as typeof import('react-native-liquid-glassmorphism')).LiquidGlassView
  : null;

export const hasGlass = !!(IOSGlass || AndroidGlass);

// The theme uses six-digit hex colors. Keep the primary button and menus more
// opaque for contrast, and let the smaller controls show more of the backdrop.
const materials = {
  control: { preset: 'compactControl', alpha: '99' },
  primary: { preset: 'compactControl', alpha: 'ed' },
  composer: { preset: 'floatingTabBar', alpha: '99' },
  menu: { preset: 'frosted', alpha: 'db' },
} as const;

export function Glass({ radius, color, material = 'control', style, children }: {
  radius: number; color: string; material?: keyof typeof materials;
  style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  // Android captures the root except for the glass subtree. Sibling labels and
  // icons would be captured as backdrop and drawn a second time through the lens.
  if (AndroidGlass) {
    const { preset, alpha } = materials[material];
    const surface = <AndroidGlass style={style} preset={preset} borderRadius={radius}
      variant={material === 'composer' ? 'clear' : undefined}
      tintColor={color + alpha} legibilityFloor={0} tilt={false}>
      {children}
    </AndroidGlass>;
    if (material === 'menu' || material === 'primary') return surface;
    return <View style={{ borderRadius: radius, boxShadow: '0 2px 10px #00000012, 0 0 0 0.5px #00000014' }}>
      {surface}
    </View>;
  }
  return <View style={[style, { borderRadius: radius }, !IOSGlass && { backgroundColor: color }]}>
    {IOSGlass && <IOSGlass pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      glassEffectStyle="regular" tintColor={material === 'primary' ? color : material === 'composer' ? color + '80' : undefined}
      isInteractive={material === 'control'} />}
    {children}
  </View>;
}
