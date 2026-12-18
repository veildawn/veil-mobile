import { relayPresence, type VisibleHost } from './relayPresence.ts';
import type { Copy } from './copy.ts';
import type { HostStatus, PairedHost, VeilHostTransport } from './transport.ts';

export function hostDetail(host: PairedHost, status: HostStatus, copy: Copy) {
  const permission = host.canSend === false ? copy.readAccess : host.canManage ? copy.manageAccess : host.canCreate ? copy.createAccess : copy.pairedMac;
  if (status === 'unknown') return permission;
  const state = status === 'direct' || status === 'relay' ? copy.online + ' · ' + copy[status] : copy[status];
  return state + ' · ' + permission;
}

type StatusTransport = Pick<VeilHostTransport, 'startRelayPresence' | 'nextRelayPresence' | 'startHostStatus' | 'nextHostStatus' | 'endThread'>;
type Watch = {
  status: HostStatus;
  id?: string;
  connecting?: boolean;
  retry?: ReturnType<typeof setTimeout>;
  failures: number;
};

// Only visible rows hold streams. Limit simultaneous handshakes, not healthy
// connections, so one slow Mac cannot block updates from the rest of the list.
export function hostMonitor(transport: StatusTransport | null) {
  const supported = transport?.startHostStatus && transport.nextHostStatus && transport.endThread;
  const watches = new Map<string, Watch>();
  const queue = new Set<string>();
  const listeners = new Map<string, Set<() => void>>();
  let pending = 0;

  function notify(host: string) {
    listeners.get(host)?.forEach(listener => listener());
  }
  function close(watch: Watch) {
    clearTimeout(watch.retry);
    if (watch.id) void transport?.endThread?.(watch.id).catch(() => {});
    watch.id = undefined;
  }
  function pump() {
    // FIFO keeps retries from overtaking rows still waiting for a first try.
    for (const host of queue) {
      if (pending >= 6) break;
      queue.delete(host);
      const watch = watches.get(host);
      if (watch) void connect(host, watch);
    }
  }
  async function connect(host: string, watch: Watch) {
    if (!transport?.startHostStatus || !transport.nextHostStatus) return;
    const current = () => watches.get(host) === watch;
    watch.connecting = true;
    pending++;
    function ready() {
      if (!watch.connecting) return;
      watch.connecting = false;
      pending--;
      pump();
    }
    try {
      watch.id = await transport.startHostStatus(host);
      while (current()) {
        const status = await transport.nextHostStatus(watch.id);
        if (!current() || status === 'offline') break;
        ready();
        watch.failures = 0;
        if (watch.status !== status) {
          watch.status = status;
          notify(host);
        }
      }
    } catch {
      // The native subscription can also end before the first path arrives.
    } finally {
      close(watch);
      if (current()) {
        watch.retry = setTimeout(() => {
          watch.retry = undefined;
          queue.add(host);
          pump();
        }, Math.min(15000, 750 * 2 ** watch.failures++));
        if (watch.status !== 'offline') {
          watch.status = 'offline';
          notify(host);
        }
      }
      ready();
    }
  }

  let visible: readonly VisibleHost[] = [];
  const relay = relayPresence(transport, sync);
  const pushed = new Map<string, HostStatus>();

  function sync() {
    const peers = new Set<string>();
    const updates = new Map<string, HostStatus>();
    for (const host of visible) {
      const state = relay.states.get(host.id);
      if (host.mode === 'direct' || state === 'probe') peers.add(host.id);
      else if (state) updates.set(host.id, state);
    }
    for (const [host, watch] of watches) {
      if (peers.has(host)) continue;
      watches.delete(host);
      queue.delete(host);
      close(watch);
      notify(host);
    }
    for (const host of peers) {
      if (!supported || watches.has(host)) continue;
      watches.set(host, { status: 'checking', failures: 0 });
      queue.add(host);
      notify(host);
    }
    for (const host of pushed.keys()) {
      if (!updates.has(host)) {
        pushed.delete(host);
        notify(host);
      }
    }
    for (const [host, state] of updates) {
      if (pushed.get(host) !== state) {
        pushed.set(host, state);
        notify(host);
      }
    }
    pump();
  }

  return {
    show(hosts: readonly VisibleHost[]) {
      visible = hosts;
      relay.show(hosts);
      sync();
    },
    retry() {
      for (const [host, watch] of watches) {
        if (!watch.retry) continue;
        queue.add(host);
        clearTimeout(watch.retry);
        watch.retry = undefined;
        watch.failures = 0;
      }
      pump();
    },
    get(host: string): HostStatus {
      return pushed.get(host) ?? watches.get(host)?.status ?? 'unknown';
    },
    subscribe(host: string, listener: () => void) {
      const callbacks = listeners.get(host) ?? new Set();
      listeners.set(host, callbacks);
      callbacks.add(listener);
      return () => {
        callbacks.delete(listener);
        if (!callbacks.size) listeners.delete(host);
      };
    },
  };
}
