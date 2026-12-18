import type { PairedHost, VeilHostTransport } from './transport.ts';

type RelayTransport = Pick<VeilHostTransport, 'startRelayPresence' | 'nextRelayPresence' | 'endThread'>;
export type VisibleHost = Pick<PairedHost, 'id' | 'mode' | 'address'>;
type State = 'relay' | 'offline' | 'probe';
type Batch = { ids: string[]; stop: () => void };

// Missing rows carry no status. Only the new native feed can request a peer
// check for a dual-route Mac with a candidate on the phone's local network.
export function relayPresence(transport: RelayTransport | null, changed: () => void) {
  const batches = new Map<string, Batch>();
  const states = new Map<string, State>();

  function start(ids: string[]) {
    const startFeed = transport?.startRelayPresence?.bind(transport);
    const read = transport?.nextRelayPresence?.bind(transport);
    const end = transport?.endThread?.bind(transport);
    if (!startFeed || !read || !end) return;
    let stopped = false, failures = 0, id: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const close = () => {
      clearTimeout(timer);
      if (id) void end(id).catch(() => {});
      id = undefined;
    };
    const listen = async () => {
      try {
        id = await startFeed(ids);
        while (!stopped) {
          const snapshot = await read(id);
          if (stopped || !Object.keys(snapshot).length) break;
          failures = 0;
          for (const host of ids) {
            const state = snapshot[host];
            if (state) states.set(host, state);
            else states.delete(host);
          }
          changed();
        }
      } catch {
        // Losing the feed tells us nothing about any individual Mac.
      } finally {
        close();
        if (!stopped) {
          for (const host of ids) states.delete(host);
          changed();
          timer = setTimeout(listen, Math.min(60000, 2000 * 2 ** failures++));
        }
      }
    };
    void listen();
    return () => { stopped = true; close(); };
  }

  return {
    states,
    show(hosts: readonly VisibleHost[]) {
      const groups = new Map<string, string[]>();
      for (const host of hosts) {
        if (!host.address || (host.mode !== 'relay' && host.mode !== 'automatic')) continue;
        const group = groups.get(host.address) ?? [];
        group.push(host.id);
        groups.set(host.address, group);
      }
      const next = new Map<string, string[]>();
      for (const [origin, ids] of groups) {
        ids.sort();
        for (let i = 0; i < ids.length; i += 48) {
          const slice = ids.slice(i, i + 48);
          next.set(JSON.stringify([origin, slice]), slice);
        }
      }
      for (const [key, batch] of batches) {
        if (next.has(key)) continue;
        batch.stop();
        batches.delete(key);
        for (const host of batch.ids) states.delete(host);
      }
      for (const [key, ids] of next) {
        if (batches.has(key)) continue;
        const stop = start(ids);
        if (stop) batches.set(key, { ids, stop });
      }
    },
  };
}
