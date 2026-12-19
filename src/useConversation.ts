import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { frameBatch, watchConversation } from './live';
import { applyUpdate, readPage, type Timeline, type Update } from './timeline';
import type { Decision, RuntimeRequest } from './requests';
import { hasReply, splitDraft, tooLong } from './message';
import { useSession } from './session';
import { submitMessage } from './submitMessage';
import { draftKey, projectDraftKey, mergeById, type DraftFile } from './state';
import type { ModelRoute, PairedHost, VeilThread } from './transport';

export function newRequestId() {
  // Queue idempotency key. The native layer handles authentication.
  return globalThis.crypto?.randomUUID?.() ??
    [Date.now().toString(36), Math.random().toString(36).slice(2), Math.random().toString(36).slice(2)].join('-');
}

export function useConversation(host: PairedHost, thread: VeilThread, created: (thread: VeilThread) => void) {
  const { transport, dispatch, drafts, setHosts } = useSession();
  const [page, setPage] = useState<Timeline>({ messages: [] });
  const [loading, setLoading] = useState<'refresh' | 'older' | null>(thread.id ? 'refresh' : null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const generation = useRef(0);
  const paginated = useRef(false);
  const submitted = useRef(false);
  const key = thread.id ? draftKey(host.id, thread.id) : projectDraftKey(host.id, thread.projectId ?? '');
  const draft = drafts.get(key);
  const sending = draft?.status === 'sending';
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [reconnecting, setReconnecting] = useState(false);
  const live = !!transport;
  const lifecycle = page.thread?.lifecycle;
  const inactive = lifecycle ? lifecycle !== 'THREAD_LIFECYCLE_ACTIVE' : !!thread.lifecycle && thread.lifecycle !== 'active';
  const canSend = !!transport && host.canSend && !inactive &&
    (!!thread.id || !!(thread.projectId && !host.singleThread));

  useEffect(() => {
    const listener = AppState.addEventListener('change', value => setForeground(value === 'active'));
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!thread.id || !transport || !focused || !foreground) return;
    const current = ++generation.current;
    setLoading('refresh');
    setFailed(false);
    const batch = frameBatch<Update>(updates => setPage(old =>
      updates.reduce((page, update) => applyUpdate(page, update, thread.id), old)));
    const stop = watchConversation(transport, host.id, thread.id, update => {
      batch.push(update, !!update.snapshot);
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
    return () => { generation.current++; stop(); batch.cancel(); };
  }, [transport, live, focused, foreground, host.id, thread.id, reload, setHosts]);

  function refresh() {
    setReload(n => n + 1);
  }

  async function setModel({ instanceId, model, effort }: ModelRoute) {
    if (!thread.id || !transport) throw new Error('Model selection unavailable');
    await transport.setThreadModel(host.id, thread.id, instanceId, model, newRequestId(), effort ?? '');
    // The Mac has accepted the change. Reopening the picker needn't wait for
    // the next live snapshot, which remains authoritative for later changes.
    const selection = { instanceId, model, options: { effort } };
    setPage(old => old.thread?.id === thread.id ? { ...old, thread: { ...old.thread, selection } } : old);
    refresh();
  }

  async function older() {
    const cursor = page.olderCursor;
    if (!transport || !cursor || loading) return;
    const current = generation.current;
    setLoading('older');
    setFailed(false);
    try {
      const earlier = readPage(JSON.parse(await transport.threadPage(host.id, thread.id, cursor)), thread.id);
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
    if (!transport || !canSend || sending || submitted.current || tooLong(text) ||
        !hasReply(splitDraft(draft?.text ?? '').body, files?.length ?? 0)) return;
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
    } catch {
      dispatch({ type: 'failed', key: sendingKey, requestId });
    } finally {
      submitted.current = false;
    }
  }

  const working = ['THREAD_STATUS_QUEUED', 'THREAD_STATUS_PREPARING', 'THREAD_STATUS_STARTING',
    'THREAD_STATUS_RUNNING'].includes(page.thread?.status ?? '');
  const readDetail = useCallback(async (item: string) => {
    if (!transport) throw new Error('Unavailable');
    return JSON.parse(await transport.activityDetail(host.id, thread.id, item));
  }, [transport, host.id, thread.id]);
  const previewMedia = useCallback(async (item: string, path: string) => {
    if (!transport?.mediaPreview) return;
    return JSON.parse(await transport.mediaPreview(host.id, thread.id, item, path));
  }, [transport, host.id, thread.id]);
  const readMedia = useCallback((item: string, path: string) => {
    if (!transport) throw new Error('Unavailable');
    const id = newRequestId();
    const uri = transport.messageMedia(host.id, thread.id, item, path, id);
    return { uri, release: () => { void transport.releaseMedia(id).catch(() => {}); } };
  }, [transport, host.id, thread.id]);
  const active = focused && foreground && !reconnecting && live && page.thread?.id === thread.id;
  async function respond(request: RuntimeRequest, decision: Decision) {
    if (!transport || !active || !canSend || request.presentThreadId !== thread.id ||
        !page.requests?.some(row => row.id === request.id)) throw new Error('Request unavailable');
    await transport.respondToRequest(host.id, thread.id, request.id, JSON.stringify(decision), newRequestId());
    // The resolution may have already arrived on the live stream.
    setPage(old => old.requests?.some(row => row.id === request.id)
      ? { ...old, requests: old.requests.filter(row => row.id !== request.id) } : old);
  }
  const detailsAvailable = active && !!transport;
  const mediaAvailable = active && !!transport;
  return { ...page,
    respond: active && canSend && loading !== 'refresh' ? respond : undefined,
    readDetail: detailsAvailable ? readDetail : undefined,
    readMedia: mediaAvailable ? readMedia : undefined,
    previewMedia: mediaAvailable && transport.mediaPreview ? previewMedia : undefined,
    live, inactive, reconnecting, working,
    canSend, draft, edit, setFiles, setModel, send, sending, loading, failed, refresh, older };
}
