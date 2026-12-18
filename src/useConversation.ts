import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { watchConversation } from './live';
import { applyUpdate, readPage, type Timeline } from './timeline';
import { supportsLive } from './transport';
import { tooLong } from './message';
import { useSession } from './session';
import { submitMessage } from './submitMessage';
import { draftKey, projectDraftKey, mergeById, refreshMessages, type DraftFile } from './state';
import type { ModelRoute, PairedHost, VeilThread } from './transport';

const delays = [350, 650, 1200, 2000, 3500];

export function newRequestId() {
  // Queue idempotency key. The native layer handles authentication.
  return globalThis.crypto?.randomUUID?.() ??
    [Date.now().toString(36), Math.random().toString(36).slice(2), Math.random().toString(36).slice(2)].join('-');
}

export function useConversation(host: PairedHost, thread: VeilThread, created: (thread: VeilThread) => void) {
  const { transport, dispatch, drafts, setHosts } = useSession();
  const [page, setPage] = useState<Timeline>({ messages: [] });
  const [loading, setLoading] = useState<'refresh' | 'older' | null>(thread.id ? 'refresh' : null);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const generation = useRef(0);
  const paginated = useRef(false);
  const submitted = useRef(false);
  const key = thread.id ? draftKey(host.id, thread.id) : projectDraftKey(host.id, thread.projectId ?? '');
  const draft = drafts.get(key);
  const sending = draft?.status === 'sending';
  const previous = useRef<Set<string> | undefined>(undefined);
  const resumedSend = useRef(sending);
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [reconnecting, setReconnecting] = useState(false);
  const live = supportsLive(transport);
  const lifecycle = page.thread?.lifecycle;
  const inactive = lifecycle ? lifecycle !== 'THREAD_LIFECYCLE_ACTIVE' : !!thread.lifecycle && thread.lifecycle !== 'active';
  const canSend = !!transport && host.canSend !== false && !inactive &&
    (!!thread.id || !!(thread.projectId && host.canCreate && transport.createThread && transport.providers));

  useEffect(() => {
    const listener = AppState.addEventListener('change', value => setForeground(value === 'active'));
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!thread.id || !live || !focused || !foreground) return;
    const current = ++generation.current;
    setLoading('refresh');
    setFailed(false);
    const stop = watchConversation(transport, host.id, thread.id, update => {
      setPage(old => applyUpdate(old, update, thread.id));
      if (update.snapshot) {
        // The authenticated handshake preceding each snapshot refreshed the
        // native grant. Ignore late reads after navigation or backgrounding.
        void transport.listHosts().then(rows => {
          const paired = rows.find(item => item.id === host.id);
          if (current === generation.current && paired) {
            setHosts(old => old.map(item => item.id === host.id ? paired : item));
          }
        }).catch(() => {});
        setLoading(now => now === 'refresh' ? null : now);
        setReconnecting(false);
      }
    }, () => {
      setReconnecting(true);
      setLoading(now => now === 'refresh' ? null : now);
    });
    return () => { generation.current++; stop(); };
  }, [transport, live, focused, foreground, host.id, thread.id, reload, setHosts]);

  function refresh() {
    setReload(n => n + 1);
  }

  async function setModel({ instanceId, model, effort }: ModelRoute) {
    if (!thread.id || !transport?.setThreadModel) throw new Error('Model selection unavailable');
    await transport.setThreadModel(host.id, thread.id, instanceId, model, newRequestId(), effort ?? '');
    // The Mac has accepted the change. Reopening the picker needn't wait for
    // the next live snapshot, which remains authoritative for later changes.
    const selection = { instanceId, model, options: { effort } };
    setPage(old => old.thread?.id === thread.id ? { ...old, thread: { ...old.thread, selection } } : old);
    refresh();
  }

  // The draft lives above the navigation stack. A send may finish after leaving
  // the thread and even after reopening it. Only a successful send clears it.
  useEffect(() => {
    if (live || !resumedSend.current || sending) return;
    resumedSend.current = false;
    if (!draft) {
      previous.current = new Set(page.messages.map(item => item.id));
      refresh();
    }
  }, [sending, draft, page.messages, live]);

  useEffect(() => {
    if (!thread.id || !transport || live) return;
    const current = ++generation.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let checks = 0;
    const pending = previous.current;
    setLoading('refresh');
    setWaiting(!!pending);
    setFailed(false);

    // Poll only after an acknowledged send. Never send a second time while checking.
    async function read() {
      if (!transport) return;
      try {
        const latest = await transport.conversation(host.id, thread.id);
        if (current !== generation.current) return;
        setPage(old => refreshMessages(old, latest, paginated.current || !!pending));
        const answered = pending && latest.messages.some(m => m.role === 'assistant' && !pending.has(m.id));
        if (pending && !answered && checks < delays.length) {
          timer = setTimeout(read, delays[checks++]);
        } else {
          previous.current = undefined;
          setWaiting(false);
        }
      } catch {
        if (current === generation.current) {
          setWaiting(false);
          setFailed(true);
        }
      } finally {
        if (current === generation.current) setLoading(null);
      }
    }
    void read();
    return () => {
      generation.current++;
      clearTimeout(timer);
    };
  }, [host.id, thread.id, reload, transport, live]);

  async function older() {
    const cursor = page.olderCursor;
    if (!transport || !cursor || loading || waiting) return;
    const current = generation.current;
    setLoading('older');
    setFailed(false);
    try {
      const earlier = live
        ? readPage(JSON.parse(await transport.threadPage(host.id, thread.id, cursor)), thread.id)
        : await transport.conversation(host.id, thread.id, cursor);
      if (current !== generation.current) return;
      paginated.current = true;
      setPage(now => ({
        ...now, messages: mergeById(earlier.messages, now.messages),
        olderCursor: earlier.olderCursor === cursor ? undefined : earlier.olderCursor,
      }));
    } catch {
      if (current === generation.current) setFailed(true);
    } finally {
      if (current === generation.current) setLoading(null);
    }
  }

  const edit = useCallback((text: string) => {
    if (canSend) dispatch({ type: 'edit', key, text });
  }, [dispatch, key, canSend]);

  function setFiles(files: DraftFile[]) {
    if (canSend) dispatch({ type: 'files', key, files });
  }

  async function send(initial?: ModelRoute) {
    const files = draft?.files;
    const text = draft?.text.trim() ?? '';
    if (!transport || !canSend || sending || submitted.current || (!text && !files?.length) || tooLong(text)) return;
    if (!thread.id && !initial) return;
    submitted.current = true;
    const requestId = draft?.requestId ?? newRequestId();
    const route = draft?.requestId ? draft.route : initial;
    let sendingKey = key;
    dispatch({ type: 'send', key, requestId, route });
    try {
      const uploads = await Promise.all((files ?? []).map(async ({ name, type, uri, size }) => {
        const { File } = await import('expo-file-system');
        const file = new File(uri);
        if (file.size !== size) throw new Error('Attachment changed');
        return { name, type, base64: await file.base64() };
      }));
      await submitMessage(transport, {
        host, thread, text, requestId, route, files: uploads,
        created: next => {
          sendingKey = draftKey(host.id, next.id);
          dispatch({ type: 'created', key, target: sendingKey, requestId });
          created(next);
        },
      });
      dispatch({ type: 'sent', key: sendingKey, requestId });
      if (live) return;
      previous.current = new Set(page.messages.map(item => item.id));
      refresh();
    } catch {
      dispatch({ type: 'failed', key: sendingKey, requestId });
    } finally {
      submitted.current = false;
    }
  }

  const working = ['THREAD_STATUS_QUEUED', 'THREAD_STATUS_PREPARING', 'THREAD_STATUS_STARTING',
    'THREAD_STATUS_RUNNING'].includes(page.thread?.status ?? '');
  const readDetail = useCallback(async (item: string) => {
    if (!transport?.activityDetail) throw new Error('Unavailable');
    return JSON.parse(await transport.activityDetail(host.id, thread.id, item));
  }, [transport, host.id, thread.id]);
  const readMedia = useCallback((item: string, path: string) => {
    if (!transport?.messageMedia || !transport.releaseMedia) throw new Error('Unavailable');
    const id = newRequestId();
    const uri = transport.messageMedia(host.id, thread.id, item, path, id);
    return { uri, release: () => { void transport.releaseMedia?.(id).catch(() => {}); } };
  }, [transport, host.id, thread.id]);
  const active = focused && foreground && !reconnecting && live && page.thread?.id === thread.id;
  const detailsAvailable = active && !!transport?.activityDetail;
  const mediaAvailable = active && host.canViewMedia && transport?.messageMedia && transport.releaseMedia;
  return { ...page,
    readDetail: detailsAvailable && host.canViewDetails ? readDetail : undefined,
    readThumbnail: detailsAvailable && (host.canViewDetails || host.canViewMedia) ? readDetail : undefined,
    readMedia: mediaAvailable ? readMedia : undefined,
    live, inactive, reconnecting, working,
    canSend, draft, edit, setFiles, setModel, send, sending, loading, waiting, failed, refresh, older };
}
