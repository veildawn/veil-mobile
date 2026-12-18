import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Image, StyleSheet, View } from 'react-native';
import type { PairingScene } from './pairing';

const pictures = {
  scan: require('../assets/illustrations/pairing.png'),
  code: require('../assets/illustrations/pair-code.png'),
  approval: require('../assets/illustrations/pair-approval.png'),
  problem: require('../assets/illustrations/pair-problem.png'),
  router: require('../assets/illustrations/pair-router.png'),
  inspect: require('../assets/illustrations/pair-inspect.png'),
  invitation: require('../assets/illustrations/pair-invitation.png'),
} satisfies Record<PairingScene, number>;

// Each light follows a feature on the original art. Coordinates are fractions of the uncropped image.
const sweeps = {
  scan: { x: .781, y: .446, width: .066, travel: .092, tilt: '3deg' },
  approval: { x: .31, y: .345, width: .405, travel: .366, tilt: '0deg' },
  invitation: { x: .355, y: .30, width: .236, travel: .20, tilt: '-4deg' },
};

function Lights({ scene, phase, size }: { scene: PairingScene; phase: Animated.Value; size: number }) {
  if (scene === 'problem' || scene === 'inspect') return null;
  if (scene === 'router' || scene === 'code') {
    const router = scene === 'router';
    return <>{[0, 1, 2, 3].map(i => {
      const start = i * .155;
      const lit = phase.interpolate({ inputRange: [start, start + .11, start + .29, start + .48],
        outputRange: [0, 1, 1, 0], extrapolate: 'clamp' });
      return <Animated.View key={i} style={[s.light, {
        left: size * (router ? .34 + .097 * i : .385 + .089 * i),
        top: size * (router ? .672 : .535 - .002 * i),
        width: size * (router ? .055 : .05), height: size * (router ? .019 : .05),
        backgroundColor: router ? '#FFFFFF' : '#6DEBFF', opacity: lit,
      }]} />;
    })}</>;
  }
  const beam = sweeps[scene];
  return <Animated.View style={[s.beam, {
    left: (beam.x * 100 + '%') as `${number}%`, top: beam.y * size,
    width: (beam.width * 100 + '%') as `${number}%`,
    opacity: phase.interpolate({ inputRange: [0, .12, .7, .88, 1], outputRange: [0, 1, 1, 0, 0] }),
    transform: [{ translateY: phase.interpolate({ inputRange: [0, .88], outputRange: [0, beam.travel * size],
      extrapolate: 'clamp' }) }, { rotate: beam.tilt }],
  }]} />;
}

export function PairingArtwork({ scene, size }: { scene: PairingScene; size: number }) {
  const phase = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  const animate = focused && active && !reduceMotion;
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const state = AppState.addEventListener('change', next => setActive(next === 'active'));
    return () => { mounted = false; motion.remove(); state.remove(); };
  }, []);
  useEffect(() => {
    phase.setValue(0);
    if (!animate) return;
    const loop = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: scene === 'problem' ? 3600 : 2700, easing: Easing.linear,
      isInteraction: false, useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [animate, phase, scene]);

  const lift = phase.interpolate({ inputRange: [0, .25, .5, .75, 1], outputRange: [0, -1.5, -3, -1.5, 0] });
  const travel = phase.interpolate({ inputRange: [0, .25, .5, .75, 1], outputRange: [0, 5, 0, -5, 0] });
  const transform = scene === 'inspect' ? [{ translateX: travel }, { translateY: lift }] : [{ translateY: lift }];
  return <View pointerEvents="none" aria-hidden testID={'pair-art-' + scene}
    style={{ height: size, width: size * (scene === 'scan' ? 1.5 : 1) }}>
    {animate && scene === 'problem' && <Animated.View style={[s.ripple, {
      borderRadius: size / 2,
      opacity: phase.interpolate({ inputRange: [0, .2, .7, 1], outputRange: [0, .65, 0, 0] }),
      transform: [{ scale: phase.interpolate({ inputRange: [0, 1], outputRange: [.56, 1.5] }) }],
    }]} />}
    <Animated.View style={[StyleSheet.absoluteFill, animate && { transform }]}>
      <Image key={scene} source={pictures[scene]} fadeDuration={0} resizeMode="contain"
        style={s.picture} accessible={false} />
      {animate && <Lights scene={scene} phase={phase} size={size} />}
    </Animated.View>
  </View>;
}

const s = StyleSheet.create({
  picture: { width: '100%', height: '100%' },
  light: { position: 'absolute', borderRadius: 30, shadowColor: '#2BEAFF', shadowOpacity: 1,
    shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  beam: { position: 'absolute', height: 1.8, borderRadius: 2, backgroundColor: '#DFFFFF',
    shadowColor: '#04E7FF', shadowOpacity: 1, shadowRadius: 4, shadowOffset: { width: 0, height: -1 } },
  ripple: { ...StyleSheet.absoluteFill, borderWidth: 1.25, borderColor: '#FF965A' },
});
