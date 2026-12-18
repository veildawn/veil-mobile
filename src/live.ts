import type { LiveTransport } from './transport.ts';
import type { Update } from './timeline.ts';

// Only one read is outstanding. The next promise resolves when VP pushes a
// frame. A stale read cannot deliver content into a different conversation.
export function watchConversation(
  transport: LiveTransport, host: string, thread: string,
  deliver: (update: Update) => void, disconnected: () => void,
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
      const id = await transport.subscribeThread(host, thread);
      subscription = id;
      if (stopped) return close();
      let ready = false;
      while (!stopped) {
        const raw = await transport.nextThreadUpdate(id);
        if (stopped) break;
        const update: Update = JSON.parse(raw);
        if (!ready && update.snapshot?.thread?.id !== thread) throw new Error('Expected a thread snapshot');
        ready = true;
        retries = 0;
        deliver(update);
      }
    } catch {
      close();
      if (stopped) return;
      disconnected();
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
