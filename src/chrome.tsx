import { requireOptionalNativeModule } from 'expo';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { createContext, useContext, type ReactNode } from 'react';
import {
  ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet,
  Text, View, type StyleProp, type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Glass, GlassButton, GlassToolbarButton, hasGlass, IOSGlass } from './Glass';
import { drawGlyph } from './Glyph';
import { strings } from './copy';
import { theme } from './theme';

export const Appearance = createContext({ t: theme(null), copy: strings(null) });
export const useUI = () => useContext(Appearance);

export const target = Platform.OS === 'android' ? 48 : 44;
const symbols = {
  add: ['plus', 'add'],
  back: ['chevron.left', 'arrow_back'],
  close: ['xmark', 'close'],
  more: ['ellipsis', 'more_horiz'],
  refresh: ['arrow.clockwise', 'refresh'],
  search: ['magnifyingglass', 'search'],
  clear: ['xmark.circle.fill', 'cancel'],
  chevron: ['chevron.right', 'chevron_right'],
  down: ['chevron.down', 'keyboard_arrow_down'],
  up: ['chevron.up', 'keyboard_arrow_up'],
  latest: ['arrow.down', 'arrow_downward'],
  send: ['arrow.up', 'arrow_upward'],
  retry: ['arrow.clockwise', 'refresh'],
  mac: ['laptopcomputer', 'laptop_mac'],
  relay: ['globe', 'language'],
  folder: ['folder', 'folder'],
  recent: ['clock', 'schedule'],
  folderOpen: ['folder.fill', 'folder_open'],
  pin: ['pin.fill', 'push_pin'],
  terminal: ['terminal', 'terminal'],
  reasoning: ['lightbulb', 'lightbulb'],
  tool: ['wrench.and.screwdriver', 'build'],
  info: ['info.circle', 'info'],
  switch: ['arrow.left.arrow.right', 'swap_horiz'],
  circle: ['circle', 'radio_button_unchecked'],
  complete: ['checkmark.circle.fill', 'check_circle'],
  progress: ['circle.lefthalf.filled', 'timelapse'],
  task: ['checklist', 'checklist'],
  filter: [IOSGlass ? 'line.3.horizontal.decrease' : 'line.3.horizontal.decrease.circle', 'filter_list'],
  bell: ['bell', 'notifications'],
  agent: ['cpu', 'smart_toy'],
  running: ['play.circle', 'play_circle'],
  pair: ['macbook.and.iphone', 'devices'],
  photo: ['photo.on.rectangle', 'photo_library'],
  qr: ['qrcode.viewfinder', 'qr_code_scanner'],
  keyboard: ['keyboard', 'keyboard'],
  hideKeyboard: ['keyboard.chevron.compact.down', 'keyboard_hide'],
  read: ['lock', 'lock'],
  check: ['checkmark', 'check'],
  thread: ['bubble.left', 'chat_bubble'],
  draft: ['square.and.pencil', 'edit_square'],
  trash: ['trash', 'delete'],
  copy: ['doc.on.doc', 'content_copy'],
  quote: ['quote.opening', 'format_quote'],
  share: ['square.and.arrow.up', 'share'],
  paste: ['doc.on.clipboard', 'content_paste'],
  code: ['chevron.left.forwardslash.chevron.right', 'code'],
  file: ['doc.text', 'description'],
  shield: ['checkmark.shield', 'verified_user'],
  warning: ['exclamationmark.circle', 'error'],
} satisfies Record<string, [SFSymbol, AndroidSymbol]>;

export type IconName = keyof typeof symbols;

export function Icon({ name, size = 20, color, strong }: {
  name: IconName; size?: number; color?: string; strong?: boolean;
}) {
  const { t } = useUI();
  const glyph = drawGlyph(name, size, color ?? t.ink);
  if (glyph) return glyph;
  const [ios, android] = symbols[name];
  return <SymbolView name={{ ios, android }} size={size} tintColor={color ?? t.ink}
    weight={strong ? 'semibold' : 'regular'} aria-hidden accessible={false} pointerEvents="none" />;
}

export const shared = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boundary: { flex: 1, width: '100%', maxWidth: 740, alignSelf: 'center' },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.75 },
  label: { fontSize: 17, fontWeight: '600', letterSpacing: -0.25 },
  body: { fontSize: 16, lineHeight: 24 },
  meta: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  shadow: {
    shadowColor: '#000000', shadowOpacity: 0.095, shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
});

export function IconButton({ name, label, onPress, raised, disabled, busy, size, color, testID, strong }: {
  name: IconName; label: string; onPress: () => void; raised?: boolean; disabled?: boolean;
  busy?: boolean; size?: number; color?: string; testID?: string; strong?: boolean;
}) {
  const { t } = useUI();
  if (raised && GlassToolbarButton) return <GlassToolbarButton label={label} icon={<Icon name={name} color={color} strong={strong} />}
    ink={color ?? t.ink} onPress={onPress} testID={testID} inactive={disabled} busy={busy} />;
  const content = busy ? <ActivityIndicator color={t.secondary} /> :
    <Icon name={name} size={size} color={color} strong={strong} />;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID}
    onPress={onPress} disabled={disabled || busy} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
    style={({ pressed }) => [s.target, { opacity: pressed ? 0.5 : disabled && !busy ? 0.38 : 1 }]}>
    {raised ? <Glass radius={17} color={t.surface} style={[shared.center, s.raised, !hasGlass && shared.shadow]}>
      {content}
    </Glass> : content}
  </Pressable>;
}

// Share a single surface with inline actions such as Clear and Paste.
export function InputSurface({ children, style, fallback }: {
  children: ReactNode; style: StyleProp<ViewStyle>; fallback?: StyleProp<ViewStyle>;
}) {
  const { t } = useUI();
  if (IOSGlass) return <IOSGlass glassEffectStyle="regular" style={[style, s.fieldGlass]}>
    {children}
  </IOSGlass>;
  return <View style={[style, { backgroundColor: t.paper }, fallback]}>{children}</View>;
}

export function NavBar({ title, subtitle, back, right, onTitlePress, titleAction, signal }: {
  signal?: 'live' | 'reconnecting';
  title: string; subtitle?: string; back?: () => void; right?: ReactNode; onTitlePress?: () => void; titleAction?: string;
}) {
  const { t, copy } = useUI();
  const content = <>
    <Text numberOfLines={2} accessibilityRole="header" style={[shared.label, s.centerText, { color: t.ink }]}>{title}</Text>
    {subtitle && <View style={s.subtitle}>
      {signal && <View accessibilityLabel={signal === 'live' ? copy.live : copy.reconnecting} style={{
        width: 6, height: 6, borderRadius: 3, marginRight: 2,
        backgroundColor: signal === 'live' ? t.addition : t.warning }} />}
      <Text numberOfLines={1} style={[shared.small, { color: t.secondary, flexShrink: 1 }]}>{subtitle}</Text>
      {onTitlePress && <Icon name="down" size={10} color={t.secondary} strong />}
    </View>}
  </>;
  const titleButton = onTitlePress && <Pressable style={({ pressed }) => [
    IOSGlass ? s.titlePadding : s.navText, pressed && s.pressed,
  ]} onPress={onTitlePress} accessibilityRole="button" testID={titleAction ? 'thread-models' : 'switch-mac'}
    accessibilityLabel={[title, subtitle, signal === 'live' && copy.live, titleAction ?? copy.switchMac].filter(Boolean).join(', ')}>
    {content}
  </Pressable>;
  return <View style={s.nav}>
    <View style={s.navAction}>{back && <IconButton name="back" label={copy.back} onPress={back}
      raised strong size={16} testID="nav-back" />}</View>
    {!titleButton ? <View style={s.navText}>{content}</View> : IOSGlass ?
      <View style={[shared.flex, shared.center]}>
        <IOSGlass isInteractive style={s.titleGlass}>{titleButton}</IOSGlass>
      </View> : titleButton}
    <View style={s.navAction}>{right}</View>
  </View>;
}

export function Button({ label, onPress, icon, secondary, busy, disabled, testID }: {
  label: string; onPress: () => void; icon?: IconName; secondary?: boolean; busy?: boolean;
  disabled?: boolean; testID?: string;
}) {
  const { t } = useUI();
  if (GlassButton) return <GlassButton t={t} label={label} onPress={onPress} symbol={icon && symbols[icon][0]}
    secondary={secondary} inactive={disabled} busy={busy} testID={testID} />;
  const color = secondary ? t.ink : t.actionInk;
  return <Pressable onPress={onPress} testID={testID} disabled={disabled || busy}
    accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
    style={({ pressed }) => (pressed || disabled) ? s.pressed : undefined}>
    <Glass radius={28} style={s.button} color={secondary ? t.paper : t.action} material={secondary ? 'control' : 'primary'}>
      {busy ? <ActivityIndicator color={color} /> : icon && <Icon name={icon} color={color} size={16} />}
      <Text style={[s.buttonText, { color }]}>{label}</Text>
    </Glass>
  </Pressable>;
}

export function EmptyState({ icon, title, body, children }: {
  icon: IconName; title: string; body?: string; children?: ReactNode;
}) {
  const { t } = useUI();
  return <View style={s.empty}>
    <Icon name={icon} size={32} />
    <Text accessibilityRole="header" style={[s.heading, { color: t.ink }]}>{title}</Text>
    {body && <Text style={[shared.body, s.centerText, { color: t.secondary }]}>{body}</Text>}
    {children && <View style={s.emptyAction}>{children}</View>}
  </View>;
}

export function Notice({ message, retry }: { message: string; retry?: () => void }) {
  const { t, copy } = useUI();
  return <View style={[s.notice, { backgroundColor: t.paper }]}>
    <Icon name="warning" size={18} color={t.danger} />
    <Text style={[shared.meta, shared.flex, { color: t.danger }]} accessibilityLiveRegion="polite">{message}</Text>
    {retry && <Pressable accessibilityRole="button" onPress={retry} style={s.retry}>
      <Text style={[shared.meta, { color: t.ink, fontWeight: '600' }]}>{copy.retry}</Text>
    </Pressable>}
  </View>;
}

export function LoadingRows() {
  const { t, copy } = useUI();
  return <View style={s.loading} accessible accessibilityRole="progressbar" accessibilityLabel={copy.loading}>
    {[0.7, 0.92, 0.5].map(width =>
      <View key={width} style={[s.skeleton, { backgroundColor: t.paper, width: (width * 100 + '%') as ViewStyle['width'] }]} />)}
  </View>;
}

const SwiftSheet = Platform.OS === 'ios' && requireOptionalNativeModule('ExpoUI')
  ? (require('./SwiftSheet') as typeof import('./SwiftSheet')).SwiftSheet : null;
const MenuAction = createContext((action: () => void) => action());

export function Menu({ title, subtitle, close, children, footer, expandable, busy }: {
  title: string; subtitle?: string; close: () => void; children: ReactNode; footer?: ReactNode;
  expandable?: boolean; busy?: boolean;
}) {
  const { t, copy } = useUI();
  function content(dismiss: () => void) {
    return <>
      <View style={[shared.bar, SwiftSheet ? s.sheetTitle : [s.menuTitle, { borderColor: t.line }]]}>
        <View style={shared.flex}>
          <Text accessibilityRole="header" style={[shared.label, SwiftSheet && s.sheetHeading, { color: t.ink }]}
            numberOfLines={3}>{title}</Text>
          {subtitle && <Text numberOfLines={2} style={[shared.meta, { color: t.secondary }]}>{subtitle}</Text>}
        </View>
        <IconButton name="close" label={copy.close} size={16} raised={!!IOSGlass} disabled={busy} onPress={dismiss} />
      </View>
      <ScrollView style={SwiftSheet && !expandable ? { flexGrow: 0 } : undefined}
        automaticallyAdjustKeyboardInsets bounces={false} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      {footer}
    </>;
  }
  if (SwiftSheet) return <SwiftSheet close={close} expandable={expandable} busy={busy}>
    {dismiss => <MenuAction.Provider value={dismiss}>{content(() => dismiss(close))}</MenuAction.Provider>}
  </SwiftSheet>;
  return <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={close}>
    <SafeAreaProvider>
      <SafeAreaView style={s.overlay} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        <Glass radius={26} style={s.menu} color={t.surface} material="menu">
          {content(close)}
        </Glass>
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

export function MenuItem({ icon, leading, label, detail, onPress, selected, destructive, testID, keepOpen }: {
  icon?: IconName; leading?: ReactNode; label: string; detail?: string; onPress: () => void;
  selected?: boolean; destructive?: boolean; testID?: string; keepOpen?: boolean;
}) {
  const { t } = useUI();
  const dismiss = useContext(MenuAction);
  const color = destructive ? t.danger : t.ink;
  return <Pressable accessibilityRole="button" accessibilityLabel={detail ? label + ', ' + detail : label}
    accessibilityState={{ selected }} testID={testID} onPress={keepOpen ? onPress : () => dismiss(onPress)}
    style={({ pressed }) => [s.item, { backgroundColor: pressed ? t.tint : 'transparent' }]}>
    {leading ?? (icon && <Icon name={icon} color={color} />)}
    <View style={shared.flex}>
      <Text style={[shared.body, { color }]}>{label}</Text>
      {detail && <Text style={[shared.meta, { color: t.secondary }]}>{detail}</Text>}
    </View>
    {selected && <Icon name="check" size={17} strong />}
  </Pressable>;
}

const s = StyleSheet.create({
  target: { width: target, height: target, alignItems: 'center', justifyContent: 'center' },
  raised: { width: 34, height: 34 },
  navAction: { width: GlassToolbarButton ? 48 : target, alignItems: 'center', justifyContent: 'center' },
  nav: { paddingHorizontal: IOSGlass ? 16 : 12, minHeight: 62, gap: IOSGlass ? 10 : 6, flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  fieldGlass: { borderRadius: 28, minHeight: 48 },
  titleGlass: { borderRadius: 26, maxWidth: '100%' },
  titlePadding: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 16, paddingVertical: 5, gap: 1 },
  navText: { flex: 1, minHeight: target, justifyContent: 'center', alignItems: 'center', gap: 2 },
  subtitle: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  centerText: { textAlign: 'center' },
  pressed: { opacity: 0.55 },
  button: { paddingVertical: 13, paddingHorizontal: 22, minHeight: 52, gap: 9,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonText: { flexShrink: 1, fontWeight: '600', fontSize: 16, textAlign: 'center' },
  empty: { paddingTop: 56, paddingBottom: 30, gap: 10, width: '100%', alignSelf: 'center',
    maxWidth: 364, paddingHorizontal: 14, alignItems: 'center' },
  heading: { textAlign: 'center', marginTop: 10, fontSize: 20, letterSpacing: -0.4, fontWeight: '600' },
  emptyAction: { marginTop: 16, alignSelf: 'stretch' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 4,
    minHeight: 52, marginVertical: 8, borderRadius: 14 },
  retry: { justifyContent: 'center', alignItems: 'center', minWidth: target, minHeight: target, maxWidth: '40%' },
  loading: { paddingTop: 24, gap: 34 },
  skeleton: { height: 16, borderRadius: 6 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'flex-end', padding: 10 },
  menu: { maxHeight: '88%', maxWidth: 510, width: '100%', alignSelf: 'center', padding: 10 },
  sheetTitle: { paddingLeft: 12, marginBottom: 8, minHeight: 50 },
  sheetHeading: { fontSize: 20, letterSpacing: -0.45 },
  menuTitle: { paddingLeft: 12, paddingBottom: 7, marginBottom: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 12,
    paddingVertical: 10, borderRadius: 14, gap: 16 },
});
