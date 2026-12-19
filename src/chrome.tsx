import { requireOptionalNativeModule } from 'expo';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet,
  Text, View, type StyleProp, type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Glass, GlassButton, GlassToolbarButton, hasGlass, IOSGlass } from './Glass';
import type { SwiftToolbarAction } from './SwiftButton';
import { drawGlyph, drawMenuGlyph, drawToolbarGlyph, toolbarIconSize, type MenuGlyph, type ToolbarGlyph } from './Glyph';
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
  offline: ['minus.circle.fill', 'do_not_disturb_on'],
  folder: ['folder', 'folder'],
  recent: ['clock', 'schedule'],
  folderOpen: ['folder.fill', 'folder_open'],
  pin: ['pin.fill', 'push_pin'],
  book: ['book', 'menu_book'],
  terminal: ['terminal', 'terminal'],
  wrap: ['return', 'wrap_text'],
  unwrap: ['arrow.right', 'arrow_forward'],
  reasoning: ['lightbulb', 'lightbulb'],
  tool: ['wrench.and.screwdriver', 'build'],
  info: ['info.circle', 'info'],
  circle: ['circle', 'radio_button_unchecked'],
  complete: ['checkmark.circle.fill', 'check_circle'],
  progress: ['circle.lefthalf.filled', 'timelapse'],
  task: ['checklist', 'checklist'],
  filter: ['line.3.horizontal.decrease', 'filter_list'],
  bell: ['bell', 'notifications'],
  agent: ['cpu', 'smart_toy'],
  model: ['square.3.layers.3d', 'layers'],
  running: ['play.circle', 'play_circle'],
  pause: ['pause.circle', 'pause_circle'],
  playFill: ['play.fill', 'play_arrow'],
  pauseFill: ['pause.fill', 'pause'],
  waveform: ['waveform', 'graphic_eq'],
  expandMedia: ['arrow.up.left.and.arrow.down.right', 'fullscreen'],
  pair: ['macbook.and.iphone', 'devices'],
  photo: ['photo.on.rectangle', 'photo_library'],
  camera: ['camera', 'photo_camera'],
  photos: ['photo', 'photo'],
  files: ['paperclip', 'attach_file'],
  supervisedMode: ['hand.raised', 'back_hand'],
  editMode: ['pencil.and.outline', 'edit'],
  autoMode: ['wand.and.stars', 'auto_fix_high'],
  fullMode: ['exclamationmark.shield', 'gpp_maybe'],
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
  pencil: ['pencil', 'edit'],
  archive: ['archivebox', 'archive'],
  subagents: ['cpu', 'smart_toy'],
  changes: ['arrow.triangle.branch', 'account_tree'],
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

const toolbarSize = target;
const toolbarInset = 19;

export const shared = StyleSheet.create({
  toolbar: { width: '100%', maxWidth: 740, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    minHeight: toolbarSize + 8, paddingBottom: 8, paddingHorizontal: toolbarInset, gap: 11 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boundary: { flex: 1, width: '100%', maxWidth: 740, alignSelf: 'center' },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.75 },
  label: { fontSize: 17, fontWeight: '600', letterSpacing: -0.25 },
  body: { fontSize: 16, lineHeight: 24 },
  meta: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.55 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  shadow: {
    shadowColor: '#000000', shadowOpacity: 0.095, shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
});

type IconButtonProps = {
  name: IconName; label: string; onPress: () => void; disabled?: boolean;
  busy?: boolean; size?: number; color?: string; testID?: string; strong?: boolean;
};

export function IconButton({ name, label, onPress, disabled, busy, size, color, testID, strong }: IconButtonProps) {
  const { t } = useUI();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID}
    onPress={onPress} disabled={disabled || busy} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
    style={({ pressed }) => [s.target, { opacity: pressed ? 0.5 : disabled && !busy ? 0.38 : 1 }]}>
    {busy ? <ActivityIndicator color={color ?? t.secondary} /> :
      <Icon name={name} size={size} color={color} strong={strong} />}
  </Pressable>;
}

type ToolbarAction = Pick<IconButtonProps, 'label' | 'onPress' | 'disabled' | 'busy' | 'testID'> & {
  name: ToolbarGlyph;
};

export type ToolbarMenuSection = {
  title?: string;
  items: { label: string; icon: MenuGlyph; onPress: () => void; destructive?: boolean }[];
};

type ToolbarMenuTrigger = {
  name: 'more'; label: string; testID: string; menu: ToolbarMenuSection[];
};

// The popup shares the navigation column so it also follows the toolbar on tablets.
export function FloatingMenu({ close, children }: {
  close: () => void; children: (select: (action: () => void) => void) => ReactNode;
}) {
  const { copy } = useUI();
  const [visible, setVisible] = useState(true);
  const pending = useRef<() => void>(null);
  function select(action: () => void) {
    if (pending.current) return;
    if (Platform.OS === 'ios') {
      pending.current = action;
      setVisible(false);
    } else {
      close();
      action();
    }
  }
  return <Modal transparent visible={visible} animationType="fade" statusBarTranslucent
    onRequestClose={close} onDismiss={() => { close(); pending.current?.(); }}>
    <SafeAreaProvider>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel={copy.close} />
      <SafeAreaView style={shared.flex} pointerEvents="box-none" onAccessibilityEscape={close}>
        {children(select)}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

function ToolbarPopup({ sections, close }: { sections: ToolbarMenuSection[]; close: () => void }) {
  const { t } = useUI();
  return <FloatingMenu close={close}>{select =>
        <View style={[shared.boundary, s.popupAnchor]} pointerEvents="box-none">
          <Glass radius={32} material="menu" color={t.surface} style={s.popup}>
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
              {sections.map(({ title, items }, i) => <View key={items[0]?.label}
                style={[s.popupSection, i > 0 && { borderTopWidth: 0.75, borderColor: t.line }]}>
                {!!title && <Text style={[shared.small, s.popupLabel, { color: t.secondary }]} numberOfLines={1}>{title}</Text>}
                {items.map(({ label, icon, destructive, onPress }) => {
                  const color = destructive ? t.menuDanger : t.ink;
                  return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
                    onPress={() => select(onPress)}
                    style={({ pressed }) => [shared.bar, s.popupItem, items.length === 1 && s.popupSingle, pressed && { backgroundColor: t.tint }]}>
                    {drawMenuGlyph(icon, color) ?? <Icon name={icon} size={22} color={color} />}
                    <Text style={[shared.flex, s.popupText, { color }]}>{label}</Text>
                  </Pressable>;
                })}
              </View>)}
            </ScrollView>
          </Glass>
        </View>
  }</FloatingMenu>;
}

export function ToolbarButton({ camera, caption, trailing, ...action }: ToolbarAction & {
  camera?: boolean; caption?: boolean; trailing?: ToolbarMenuTrigger;
}) {
  const { t } = useUI();
  const [open, setOpen] = useState(false);
  const ink = camera ? theme('dark').ink : t.ink;
  const width = trailing ? 49 : toolbarSize;
  const controls: SwiftToolbarAction[] = [action, ...(trailing ? [trailing] : [])].map(({ name, ...props }) => {
    const icon = drawToolbarGlyph(name, ink) ?? <Icon name={name} color={ink} size={toolbarIconSize} strong />;
    if (!('menu' in props)) return { ...props, ink, icon };
    return {
      label: props.label, testID: props.testID, ink, icon,
      onPress: () => { Keyboard.dismiss(); setOpen(true); },
    };
  });
  return <View style={[s.toolbarControl, caption && { flexShrink: 1 }]}>
    {GlassToolbarButton ?
      <GlassToolbarButton actions={controls} width={width} height={toolbarSize} camera={camera} caption={caption} /> :
      <Glass radius={toolbarSize / 2} color={camera ? t.camera : t.surface}
        style={[s.toolbarSurface, !hasGlass && s.toolbarShadow]}>
        {controls.map(({ label, onPress, testID, busy, disabled, icon }) =>
          <Pressable key={testID ?? label} onPress={onPress} testID={testID} accessibilityRole="button"
            accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
            disabled={disabled || busy}
            style={({ pressed }) => [s.toolbarItem, caption ? s.caption : { width }, (pressed || disabled) && s.pressed]}>
            {busy ? <ActivityIndicator color={ink} /> : icon}
            {caption && <Text numberOfLines={1} style={[s.captionText, { color: ink }]}>{label}</Text>}
          </Pressable>)}
      </Glass>}
    <View pointerEvents="none" style={[s.toolbarRim, { borderColor: ink + '30' }]} />
    {open && trailing && <ToolbarPopup sections={trailing.menu} close={() => setOpen(false)} />}
  </View>;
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

export function NavBar({ back, right, children }: {
  back: () => void; right: ReactNode; children: ReactNode;
}) {
  const { copy } = useUI();
  return <View style={shared.toolbar}>
    <ToolbarButton name="back" label={copy.back} onPress={back} testID="nav-back" />
    {children}
    {right}
  </View>;
}

export function MacTitle({ title, subtitle, onPress }: {
  title: string; subtitle: string; onPress?: () => void;
}) {
  const { t, copy } = useUI();
  const content = <>
    <Text numberOfLines={2} accessibilityRole="header" style={[shared.label, s.centerText, { color: t.ink }]}>{title}</Text>
    {subtitle && <View style={s.subtitle}>
      <Text numberOfLines={1} style={[shared.small, { color: t.secondary, flexShrink: 1 }]}>{subtitle}</Text>
      {onPress && <Icon name="down" size={10} color={t.ink} strong />}
    </View>}
  </>;
  if (!onPress) return <View style={s.navText}>{content}</View>;
  const titleButton = <Pressable style={({ pressed }) => [
    IOSGlass ? s.titlePadding : s.navText, pressed && s.pressed,
  ]} onPress={onPress} accessibilityRole="button" testID="switch-mac"
    accessibilityLabel={[title, subtitle, copy.switchMac].filter(Boolean).join(', ')}>
    {content}
  </Pressable>;
  return IOSGlass ? <View style={[shared.flex, shared.center]}>
    <IOSGlass isInteractive style={s.titleGlass}>
      {titleButton}
      <View pointerEvents="none" style={[s.toolbarRim, { borderColor: t.ink + '30' }]} />
    </IOSGlass>
  </View> : titleButton;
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
    {retry && <Pressable accessibilityRole="button" onPress={retry}
      style={({ pressed }) => [s.retry, pressed && s.pressed]}>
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

export function Menu({ title, subtitle, close, children, footer, expandable, busy, large, header, virtualized }: {
  title: string; subtitle?: string; close: () => void; children: ReactNode; footer?: ReactNode; header?: ReactNode;
  expandable?: boolean; busy?: boolean; large?: boolean; virtualized?: boolean;
}) {
  const { t, copy } = useUI();
  function content(dismiss: () => void) {
    return <>
      {header ?? <View style={[shared.bar, SwiftSheet ? s.sheetTitle : [s.menuTitle, { borderColor: t.line }]]}>
        <View style={s.menuLabel}>
          <Text accessibilityRole="header" style={[shared.label, SwiftSheet && s.sheetHeading, { color: t.ink }]}
            numberOfLines={3}>{title}</Text>
          {subtitle && <Text numberOfLines={2} style={[shared.meta, { color: t.secondary }]}>{subtitle}</Text>}
        </View>
        <ToolbarButton name="close" label={copy.close} disabled={busy} onPress={dismiss} />
      </View>}
      {virtualized ? children : <ScrollView style={SwiftSheet && !expandable ? { flexGrow: 0 } : undefined}
        automaticallyAdjustKeyboardInsets bounces={false} keyboardShouldPersistTaps="handled">{children}</ScrollView>}
      {footer}
    </>;
  }
  if (SwiftSheet) return <SwiftSheet close={close} expandable={expandable} large={large} busy={busy}>
    {dismiss => <MenuAction.Provider value={dismiss}>{content(() => dismiss(close))}</MenuAction.Provider>}
  </SwiftSheet>;
  return <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={close}>
    <SafeAreaProvider>
      <SafeAreaView style={s.overlay} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        <Glass radius={26} style={[s.menu, virtualized && { height: "80%" }]} color={t.surface} material="menu">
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
  toolbarControl: { minHeight: toolbarSize, justifyContent: 'center' },
  toolbarSurface: { flexDirection: 'row', alignItems: 'center' },
  toolbarItem: { height: toolbarSize, alignItems: 'center', justifyContent: 'center' },
  toolbarRim: { ...StyleSheet.absoluteFill, borderRadius: toolbarSize / 2, borderWidth: 0.5 },
  popupAnchor: { alignItems: 'flex-end', paddingHorizontal: toolbarInset, paddingBottom: 10 },
  popup: { width: 250, maxWidth: '100%', maxHeight: '100%', paddingHorizontal: 11,
    borderCurve: 'continuous', boxShadow: '0 10px 28px #0000001A, 0 0 0 0.5px #00000022' },
  popupSection: { marginHorizontal: 12, paddingVertical: 9 },
  popupLabel: { paddingHorizontal: 4, paddingTop: 2, paddingBottom: 9, opacity: 0.8 },
  popupSingle: { minHeight: target },
  popupItem: { minHeight: Platform.OS === 'ios' ? 42 : target, marginHorizontal: -12, paddingHorizontal: 17, paddingVertical: 8, gap: 13, borderRadius: 15 },
  popupText: { fontSize: 17, lineHeight: 23 },
  toolbarShadow: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  caption: { flexDirection: 'row', paddingHorizontal: 16, gap: 7, flexShrink: 1 },
  captionText: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  fieldGlass: { borderRadius: 28, minHeight: 48 },
  titleGlass: { borderRadius: toolbarSize / 2, maxWidth: '100%' },
  titlePadding: { alignItems: 'center', justifyContent: 'center', minHeight: toolbarSize, paddingHorizontal: 16, paddingVertical: 2, gap: 1 },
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
  // A content-sized sheet measures the heading before it knows its final width.
  menuLabel: { width: 0, flexGrow: 1, flexShrink: 1 },
  sheetTitle: { paddingLeft: 12, paddingRight: 7, marginBottom: 8, minHeight: 50 },
  sheetHeading: { fontSize: 20, letterSpacing: -0.45 },
  menuTitle: { paddingLeft: 12, paddingRight: 9, paddingBottom: 7, marginBottom: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 12,
    paddingVertical: 10, borderRadius: 14, gap: 16 },
});
