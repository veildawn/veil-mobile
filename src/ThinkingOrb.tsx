import { useIsFocused } from '@react-navigation/native';
import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, View, useColorScheme } from 'react-native';
import { orbDots, staticGlyph } from './orbGeometry';
import { vector } from './Glyph';

const referenceDate = Date.UTC(2001, 0, 1);
const size = 18;
const scale = size / 20;

export const ThinkingOrb = memo(function ThinkingOrb() {
  const focused = useIsFocused();
  const color = useColorScheme() === 'dark' ? '#349AFC' : '#2F86EE';
  const [reduced, setReduced] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [dots, setDots] = useState(staticGlyph);
  const origin = useRef(Date.now());

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (mounted) setReduced(enabled); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const state = AppState.addEventListener('change', next => setActive(next === 'active'));
    return () => { mounted = false; motion.remove(); state.remove(); };
  }, []);

  useEffect(() => {
    if (reduced || !active || !focused) return;
    let last = -1;
    let frame: number;
    function tick() {
      const now = Date.now();
      const elapsed = Math.max(0, now - origin.current);
      const index = Math.floor(elapsed * 0.03);
      if (index !== last) {
        last = index;
        setDots(orbDots(elapsed / 1000, (now - referenceDate) / 1000));
      }
      frame = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [active, focused, reduced]);

  const points = reduced ? staticGlyph : dots;
  const svg = vector;
  return <View style={s.container} pointerEvents="none" aria-hidden testID="thinking-orb">
    {svg ? <svg.Svg width={size} height={size} viewBox="0 0 20 20">
      {points.map(p => <svg.Circle key={p.i} cx={p.x} cy={p.y} r={0.55} fill={color} opacity={p.opacity} />)}
    </svg.Svg> : points.map(p => <View key={p.i} style={[s.dot, {
      backgroundColor: color, opacity: p.opacity, left: (p.x - 0.55) * scale, top: (p.y - 0.55) * scale,
    }]} />)}
  </View>;
});

const s = StyleSheet.create({
  container: { width: size, height: size },
  dot: { position: 'absolute', width: 1.1 * scale, height: 1.1 * scale, borderRadius: scale * 0.55 },
});
