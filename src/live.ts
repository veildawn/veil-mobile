import type { Library, LiveTransport, PairedHost, ThreadState, VeilHostTransport, VeilThread } from './transport.ts';
import type { Update } from './timeline.ts';

// A paired Mac closes only the affected device's VP sessions when access
// changes. Reopen to receive the new grant, including when the list is empty.
type AccessTransport = Pick<VeilHostTransport, 'subscribeAccess' | 'waitForAccessChange' | 'endThread' | 'listHosts'>;

export function watchAccess(
  transport: AccessTransport, host: string, deliver: (current: PairedHost) => void,
) {
  let stopped = false, subscription: string | undefined, retries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  function close() {
    const id = subscription;
    subscription = undefined;
    if (id) void transport.endThread(id).catch(() => {});
  }
  async function connect() {
    try {
      const id = await transport.subscribeAccess(host);
      subscription = id;
      if (stopped) return;
      const current = (await transport.listHosts()).find(row => row.id === host);
      if (stopped || !current) return;
      deliver(current);
      retries = 0;
      await transport.waitForAccessChange(id);
    } catch {
      // Never increase permissions based on a disconnect or an offline cache.
    } finally {
      close();
    }
    if (!stopped) retry = setTimeout(connect, Math.min(15000, 500 * 2 ** retries++));
  }
  void connect();
  return () => { stopped = true; clearTimeout(retry); close(); };
}

// Streamed text arrives faster than the display refreshes. Apply the updates
// received within a frame in one render. Snapshots flush immediately.
export function frameBatch<T>(flush: (items: T[]) => void,
  schedule: (run: () => void) => number = requestAnimationFrame, unschedule: (id: number) => void = cancelAnimationFrame) {
  let pending: T[] = [], frame: number | undefined;
  function run() {
    frame = undefined;
    const items = pending;
    pending = [];
    if (items.length) flush(items);
  }
  return {
    push(item: T, immediate = false) {
      pending.push(item);
      if (!immediate) frame ??= schedule(run);
      else {
        if (frame != null) unschedule(frame);
        run();
      }
    },
    cancel() {
      if (frame != null) unschedule(frame);
      frame = undefined;
      pending = [];
    },
  };
}

// Only one read is outstanding. The next promise resolves when VP pushes a
// frame. A stale read cannot deliver content into a different conversation.
export function watchConversation(
  transport: LiveTransport, host: string, thread: string,
  deliver: (update: Update) => void, disconnected: () => void,
) {
  return watchStream(transport, () => transport.subscribeThread(host, thread), async (id, initial) => {
    const update: Update = JSON.parse(await transport.nextThreadUpdate(id));
    if (initial && update.snapshot?.thread?.id !== thread) throw new Error('Expected a thread snapshot');
    return update;
  }, deliver, disconnected);
}

function watchStream<T>(
  transport: Pick<LiveTransport, 'endThread'>, open: () => Promise<string>,
  read: (id: string, initial: boolean) => Promise<T>, deliver: (update: T) => void, disconnected?: () => void,
) {
  let stopped = false, subscription: string | undefined, retries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  function close() {
    const id = subscription;
    subscription = undefined;
    if (id) void transport.endThread(id).catch(() => {});
  }
  async function connect() {
    try {
      const id = await open();
      subscription = id;
      if (stopped) return close();
      let ready = false;
      while (!stopped) {
        const update = await read(id, !ready);
        if (stopped) break;
        ready = true;
        retries = 0;
        deliver(update);
      }
    } catch {
      close();
      if (stopped) return;
      disconnected?.();
      retry = setTimeout(connect, Math.min(15000, 800 * 2 ** retries++));
    }
  }
  void connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    close();
  };
}

function mergeState(row: VeilThread, state: ThreadState) {
  if (row.status === state.status && row.pending === state.pending && row.lifecycle === state.lifecycle &&
      row.title === state.title && row.pinned === state.pinned) return row;
  // Only thread.list supplies the Mac's group. Keep it for metadata-only edits.
  const needsYou = row.status === state.status && row.pending === state.pending ? row.needsYou :
    state.pending > 0 || state.status === 'waitingAnswer' || state.status === 'waitingApproval';
  return { ...row, ...state, needsYou };
}

type RowTransport = Pick<VeilHostTransport, 'library' | 'subscribeThreadStatuses' | 'nextThreadStatus' | 'endThread'>;

export function threadMonitor(transport: RowTransport, host: string, apply: (update: (old: Library) => Library) => void,
  connected?: (live: boolean) => void) {
  let visible: string[] = [], stop: (() => void) | undefined;
  const latest = new Map<string, ThreadState>();
  let changes = new Map<string, ThreadState>();

  function show(ids: readonly string[]) {
    // Reordering the same rows (e.g. moving into Needs You) must not
    // interrupt the feed. The host bounds each batch to 24 summaries.
    const next = [...new Set(ids)].slice(0, 24).sort();
    if (visible.length === next.length && visible.every((id, i) => id === next[i])) return;
    stop?.();
    connected?.(false);
    visible = next;
    for (const id of latest.keys()) if (!next.includes(id)) latest.delete(id);
    stop = !next.length ? undefined : watchStream(transport, () => transport.subscribeThreadStatuses(host, next),
      async (sub, initial) => {
        const state = await transport.nextThreadStatus(sub);
        if (!next.includes(state.id)) throw new Error('Unexpected thread status');
        return { state, initial };
      }, ({ state, initial }) => {
        if (initial) connected?.(true);
        const id = state.id;
        latest.set(id, state);
        changes.set(id, state);
        apply(old => {
          const index = old.threads.findIndex(row => row.id === id);
          const row = old.threads[index];
          if (!row) return old;
          const next = mergeState(row, state);
          if (next === row) return old;
          const threads = old.threads.slice();
          threads[index] = next;
          return { ...old, threads };
        });
      }, () => connected?.(false));
  }

  async function load() {
    // Never let a slow paginated list overwrite a push received during the read.
    // Single-conversation grants only include a title and ID in thread.list.
    const pushed = changes = new Map<string, ThreadState>();
    const library = await transport.library(host);
    return { ...library, threads: library.threads.map(row => {
      const state = pushed.get(row.id) ?? (row.status === 'unknownStatus' ? latest.get(row.id) : undefined);
      return state ? mergeState(row, state) : row;
    }) };
  }
  return { show, load };
}
