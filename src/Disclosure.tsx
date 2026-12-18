import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutAnimation, type GestureResponderEvent } from 'react-native';
import { Icon } from './chrome';

const Motion = createContext({ reduced: true, anchor: (_y: number) => {} });

export function DisclosureProvider({ anchor, children }: { anchor: (y: number) => void; children: ReactNode }) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduced(value); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { active = false; listener.remove(); };
  }, []);
  const value = useMemo(() => ({ reduced, anchor }), [reduced, anchor]);
  return <Motion.Provider value={value}>{children}</Motion.Provider>;
}

export function useDisclosure() {
  const [open, setOpen] = useState(false);
  const { reduced, anchor } = useContext(Motion);
  function toggle(event: GestureResponderEvent) {
    anchor(event.nativeEvent.pageY);
    if (!reduced) LayoutAnimation.configureNext(LayoutAnimation.create(190, 'easeInEaseOut', 'opacity'));
    setOpen(previous => !previous);
  }
  return { open, toggle, reveal: () => setOpen(true) };
}

export function DisclosureArrow({ open, color, inline = false }: {
  open: boolean; color: string; inline?: boolean;
}) {
  const { reduced } = useContext(Motion);
  const phase = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) return phase.setValue(open ? 1 : 0);
    const animation = Animated.timing(phase, {
      toValue: open ? 1 : 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [open, reduced, phase]);
  const rotate = phase.interpolate({ inputRange: [0, 1], outputRange: inline ? ['90deg', '270deg'] : ['0deg', '90deg'] });
  return <Animated.View pointerEvents="none" style={{ transform: [{ rotate }] }}>
    <Icon name="chevron" size={inline ? 12 : 11} color={color} />
  </Animated.View>;
}
