import { Image, View, useColorScheme, type ImageSourcePropType } from 'react-native';
import { Icon, shared, useUI } from './chrome';
import { modelIcon } from './projects';
import type { Copy } from './copy';
import type { PairedHost } from './transport';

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
  const permission = host.canSend === false ? copy.readAccess : host.canManage ? copy.manageAccess : host.canCreate ? copy.createAccess : copy.pairedMac;
  return [path, permission].filter(Boolean).join(' · ');
}

export function Computer({ host, size = 42 }: { host: PairedHost; size?: number }) {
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

export function Agent({ driver, size = 16 }: { driver?: string; size?: number }) {
  const dark = useColorScheme() === 'dark';
  const { t } = useUI();
  if (!driver || !Object.prototype.hasOwnProperty.call(agents, driver)) return <Icon name="agent" size={size} color={t.secondary} />;
  const monochrome = ['grok', 'zcode', 'opencode'].includes(driver) ||
    (driver === 'kimi' && dark);
  return <Image style={{ width: size, height: size, tintColor: monochrome ? t.ink : undefined }}
    source={agents[driver]} resizeMode="contain" accessibilityIgnoresInvertColors />;
}
