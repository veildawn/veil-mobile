import { PairingSheet } from './PairingSheet';
import { useSession, type Page } from './session';
import type { PairedHost } from './transport';

export function Connect({ navigation, route }: Page<'Connect'>) {
  return <ConnectionForm host={route.params.host} back={navigation.goBack}
    open={host => navigation.replace('Threads', { host })} />;
}

export function ConnectionForm({ host, back, open }: {
  host?: PairedHost; back?: () => void; open: (host: PairedHost) => void;
}) {
  const { transport, setHosts } = useSession();
  return <PairingSheet transport={transport} host={host} close={back} paired={mac => {
    setHosts(current => [mac, ...current.filter(item => item.id !== mac.id)]);
    open(mac);
  }} />;
}
