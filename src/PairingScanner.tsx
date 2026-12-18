import { useIsFocused } from '@react-navigation/native';
import { CameraView } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, AppState, Easing, Pressable, StyleSheet, Text,
  View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, shared, target, useUI } from './chrome';
import { GlassToolbarButton } from './Glass';
import { PairingArtwork } from './PairingArtwork';

const shade = 'rgba(5, 9, 15, 0.60)';
const corners = ['0deg', '90deg', '180deg', '270deg'] as const;

function Guide({ size }: { size: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);
  useEffect(() => {
    if (reduceMotion) return;
    const sweep = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 2600, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false,
    }));
    sweep.start();
    return () => sweep.stop();
  }, [progress, reduceMotion]);

  return <View pointerEvents="none" style={{ width: size, height: size }}>
    {corners.map(rotate => <View key={rotate} style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
      <View style={s.clip}><View style={s.roundMask} /></View>
      <View style={s.corner} />
    </View>)}
    {!reduceMotion && <Animated.View style={[s.sweep, {
      opacity: progress.interpolate({ inputRange: [0, 0.22, 0.78, 1], outputRange: [0, 0.85, 0.85, 0] }),
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [14, size - 16] }) }],
    }]} />}
  </View>;
}

export function PairingScanner({ opening, cameraAvailable, notice, close, photo, manual, scanned, unavailable }: {
  opening: boolean;
  cameraAvailable: boolean;
  notice?: string;
  close: () => void;
  photo: () => void;
  manual: () => void;
  scanned: (data: string) => void;
  unavailable: () => void;
}) {
  const { copy, t } = useUI();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [bounds, setBounds] = useState({ width: window.width, height: window.height });
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => listener.remove();
  }, []);
  const live = cameraAvailable && focused && active && !opening;
  const height = bounds.height - insets.top - insets.bottom;
  const width = bounds.width - insets.left - insets.right;
  const compact = height < 450;
  const controls = compact ? 138 : 268;
  const size = Math.max(96, Math.floor(Math.min(384, width * 0.72, height * 0.52, height - controls)));
  return <View style={[shared.flex, { backgroundColor: t.camera }]} testID="pairing-scanner"
    onLayout={({ nativeEvent: { layout } }) => setBounds({ width: layout.width, height: layout.height })}
    onAccessibilityEscape={close}>
    <StatusBar style="light" />
    {live && <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      onMountError={unavailable} onBarcodeScanned={({ data }) => scanned(data)} />}
    <View style={[s.shade, s.above, { paddingTop: insets.top + 8, paddingLeft: insets.left + 18,
      paddingRight: insets.right + 18 }]}>
      <View style={s.header}>
        {GlassToolbarButton ? <GlassToolbarButton camera ink="#FFFFFF" icon={<Icon name="back" color="#FFFFFF" />}
          label={copy.back} testID="pairing-close" onPress={close} /> :
          <Pressable accessibilityRole="button" accessibilityLabel={copy.back} testID="pairing-close"
            onPress={close} style={({ pressed }) => [s.control, s.back, pressed && s.pressed]}>
            <Icon name="back" strong size={17} color="#fff" />
          </Pressable>}
        {compact && <Text accessibilityLiveRegion="polite" numberOfLines={3} adjustsFontSizeToFit
          testID={notice ? 'pairing-notice' : undefined} style={[s.compactTitle, !!notice && s.notice]}>
          {notice ?? copy.scan}
        </Text>}
        {GlassToolbarButton ? <GlassToolbarButton camera caption busy={opening} ink="#FFFFFF" icon={<Icon name="photo" color="#FFFFFF" />}
          label={copy.photo} testID="pairing-photo" onPress={photo} /> :
          <Pressable accessibilityRole="button" accessibilityLabel={copy.photo} testID="pairing-photo"
            disabled={opening} accessibilityState={{ disabled: opening, busy: opening }} onPress={photo}
            style={({ pressed }) => [s.control, s.photo, pressed && s.pressed]}>
            {opening ? <ActivityIndicator size="small" color="#141519" /> : <Icon name="photo" size={16} color="#141519" />}
            <Text style={s.photoLabel}>{copy.photo}</Text>
          </Pressable>}
      </View>
      {!compact && <View style={s.intro}>
        <Text accessibilityRole="header" style={s.title} maxFontSizeMultiplier={1.35}>{copy.scan}</Text>
        <Text accessibilityLiveRegion="polite" testID={notice ? 'pairing-notice' : undefined}
          style={[s.hint, !!notice && s.notice]} maxFontSizeMultiplier={1.35}>
          {notice ?? copy.scanPrompt}
        </Text>
      </View>}
    </View>
    <View style={s.band} pointerEvents="none">
      <View style={s.shade} />
      {live ? <Guide size={size} /> :
        <View style={[s.fallback, { width: size, height: size }]}>
          {!cameraAvailable && <PairingArtwork scene="problem" size={Math.min(size * .56, 94)} />}
        </View>}
      <View style={s.shade} />
    </View>
    <View style={[s.shade, s.below, { paddingBottom: insets.bottom + (compact ? 8 : 24),
      paddingHorizontal: Math.max(insets.left, insets.right) + 20 }]}>
      {GlassToolbarButton ? <GlassToolbarButton camera caption inactive={opening} ink="#FFFFFF" icon={<Icon name="keyboard" color="#FFFFFF" />}
        label={copy.manual} testID="pairing-manual" onPress={manual} /> :
        <Pressable accessibilityRole="button" accessibilityLabel={copy.manual} testID="pairing-manual"
          disabled={opening} onPress={manual} style={({ pressed }) => [s.control, s.manual, pressed && s.pressed]}>
          <Icon name="keyboard" size={17} color="#fff" />
          <Text style={s.manualLabel}>{copy.manual}</Text>
        </Pressable>}
    </View>
  </View>;
}

const s = StyleSheet.create({
  shade: { flex: 1, backgroundColor: shade },
  above: { justifyContent: 'space-between', backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.38), transparent)' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  control: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8,
    minHeight: target, borderRadius: 28, backgroundColor: 'rgba(17,18,23,0.65)',
    borderColor: 'rgba(255,255,255,0.24)', borderWidth: 1 },
  pressed: { opacity: 0.68 },
  back: { width: target },
  photo: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: 'rgba(255,255,255,0.96)', flexShrink: 1 },
  photoLabel: { fontSize: 15, fontWeight: '600', color: '#141519', flexShrink: 1 },
  intro: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  title: { color: '#fff', fontSize: 27, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center' },
  compactTitle: { color: '#fff', flexShrink: 1, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  hint: { color: '#fff', fontSize: 16, lineHeight: 23, textAlign: 'center', maxWidth: 380 },
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: shade },
  band: { flexDirection: 'row' },
  clip: { width: 22, height: 22, overflow: 'hidden' },
  roundMask: { top: -22, left: -22, width: 88, height: 88, borderRadius: 44, borderWidth: 22, borderColor: shade },
  corner: { position: 'absolute', width: 42, height: 42, borderTopLeftRadius: 22, borderColor: '#fff',
    borderTopWidth: 4, borderLeftWidth: 4 },
  sweep: { position: 'absolute', left: 10, right: 10, height: 2, borderRadius: 1,
    backgroundImage: 'linear-gradient(to right, transparent, #77ffdf, #ddfffc, #77ffdf, transparent)' },
  below: { alignItems: 'center', justifyContent: 'flex-end',
    backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.50), transparent)' },
  notice: { color: '#ffe1a8', fontWeight: '600', fontSize: 15, lineHeight: 20 },
  manual: { paddingHorizontal: 22, paddingVertical: 12, minHeight: 50 },
  manualLabel: { color: '#fff', fontSize: 16, fontWeight: '600', flexShrink: 1 },
});
