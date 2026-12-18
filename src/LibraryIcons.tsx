import { ActivityIndicator, Image, StyleSheet, Text, View, useColorScheme, type ImageSourcePropType } from 'react-native';
import { Icon, shared, useUI } from './chrome';
import { modelIcon } from './projects';
import type { Copy } from './copy';
import type { PairedHost, VeilThread } from './transport';

const computers = {
  pro: require('../assets/devices/macbook-pro.png'),
  air: require('../assets/devices/macbook-air.png'),
  mini: require('../assets/devices/mac-mini.png'),
  studio: require('../assets/devices/mac-studio.png'),
  imac: require('../assets/devices/imac.png'),
  tower: require('../assets/devices/mac-pro.png'),
};
const badges = {
  direct: require('../assets/devices/direct.png'),
  relay: require('../assets/devices/relay.png'),
  automatic: require('../assets/devices/automatic.png'),
};

export function hostDetail(host: PairedHost, copy: Copy) {
  const path = host.lastPath ? copy.latestRoute + ' · ' + copy[host.lastPath] : host.mode && copy[host.mode];
  return [path, host.canSend === false ? copy.readAccess : copy.pairedMac].filter(Boolean).join(' · ');
}

export function Computer({ host, size = 54 }: { host: PairedHost; size?: number }) {
  const model = modelIcon(host);
  const route = host.lastPath || host.mode;
  const badge = Math.round(size * 0.4);
  return <View style={[shared.center, { width: size, height: size }]} aria-hidden>
    {model === 'unknown' ? <Icon name="mac" size={size * 0.75} /> :
      <Image source={computers[model]} style={{ width: size * 1.12, height: size * 1.12 }} />}
    {route && <Image source={badges[route]} style={{ position: 'absolute', width: badge, height: badge,
      bottom: 0, right: -3, borderRadius: badge / 2 }} />}
  </View>;
}

const agents: Record<string, ImageSourcePropType> = {
  antigravity: require('../assets/agents/antigravity.png'),
  claude: require('../assets/agents/claude.png'),
  codex: require('../assets/agents/codex.png'),
  devin: require('../assets/agents/devin.png'),
  dsh: require('../assets/agents/dsh.png'),
  grok: require('../assets/agents/grok.png'),
  kimi: require('../assets/agents/kimi.png'),
  kiro: require('../assets/agents/kiro.png'),
  opencode: require('../assets/agents/opencode.png'),
  pi: require('../assets/agents/pi.png'),
  zcode: require('../assets/agents/zcode.png'),
};

export function Agent({ driver }: { driver?: string }) {
  const dark = useColorScheme() === 'dark';
  const { t } = useUI();
  if (!driver || !Object.prototype.hasOwnProperty.call(agents, driver)) return <Icon name="agent" size={18} color={t.secondary} />;
  const monochrome = ['grok', 'zcode', 'opencode'].includes(driver) ||
    (driver === 'kimi' && dark);
  return <Image style={{ width: 19, height: 19, tintColor: monochrome ? t.ink : undefined }}
    source={agents[driver]} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

export function Indicators({ item }: { item: VeilThread }) {
  const { t } = useUI();
  const status = item.status;
  return <>
    {item.pinned && <Icon name="pin" size={13} color={t.secondary} />}
    {item.task && <Icon name="task" size={15} color={t.secondary} />}
    {item.pending ? <Text style={[s.badge, { backgroundColor: t.action, color: t.actionInk }]}>{item.pending}</Text> :
      status === 'running' ? <ActivityIndicator size="small" color={t.secondary} /> :
      status === 'queued' ? <Icon name="recent" size={14} color={t.secondary} /> :
      status && status !== 'idle' ? <View style={[s.dot, { backgroundColor:
        status === 'failed' ? t.danger : status === 'handback' ? t.ink : t.warning }]} /> : null}
  </>;
}

const s = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
  badge: { fontSize: 12, fontWeight: '600', minWidth: 20, lineHeight: 20, textAlign: 'center',
    borderRadius: 10, paddingHorizontal: 5, overflow: 'hidden' },
});
