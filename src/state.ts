import type { ConversationPage, ModelRoute, PairedHost, VeilThread } from './transport.ts';

export type Screen =
  | { kind: 'hosts' }
  | { kind: 'threads'; host: PairedHost }
  | { kind: 'conversation'; host: PairedHost; thread: VeilThread };

export function parentScreen(screen: Screen): Screen {
  return screen.kind === 'conversation' ? { kind: 'threads', host: screen.host } : { kind: 'hosts' };
}

/** A late response must not reopen a screen that the user already left. */
export function sameScreen(left: Screen, right: Screen): boolean {
  if (left.kind === 'hosts' || right.kind === 'hosts') return left.kind === right.kind;
  if (left.kind === 'threads' || right.kind === 'threads') return left.kind === right.kind && left.host.id === right.host.id;
  return left.host.id === right.host.id && left.thread.id === right.thread.id;
}

export function mergeById<T extends { id: string }>(older: readonly T[], current: readonly T[]): T[] {
  const items = new Map<string, T>();
  for (const value of [...older, ...current]) items.set(value.id, value);
  return Array.from(items.values());
}

export type DraftFile = { name: string; type: string; uri: string; size: number };
export const fileLimit = 6 * 1024 * 1024;
export function validFiles(files: DraftFile[]) {
  return files.length <= 10 && files.every(f => f.size > 0) && files.reduce((n, f) => n + f.size, 0) <= fileLimit;
}

export type Draft = { files?: DraftFile[]; text: string; route?: ModelRoute; requestId?: string; status: 'editing' | 'sending' | 'failed' };
export type Drafts = Map<string, Draft>;

export function draftKey(hostId: string, threadId: string) {
  return JSON.stringify([hostId, threadId]);
}

export function projectDraftKey(hostId: string, projectId: string) {
  return JSON.stringify([hostId, 'new', projectId]);
}

type Action =
  | { type: 'forget'; hostId: string }
  | { type: 'created'; key: string; target: string; requestId: string }
  | { type: 'files'; key: string; files: DraftFile[] }
  | { type: 'edit'; key: string; text: string }
  | { type: 'send' | 'failed' | 'sent'; route?: ModelRoute; key: string; requestId: string };

export function updateDrafts(current: Drafts, action: Action): Drafts {
  if (action.type === 'forget') {
    return new Map([...current].filter(([key]) => JSON.parse(key)[0] !== action.hostId));
  }
  const { key } = action;
  const draft = current.get(key);
  if ((action.type === 'sent' || action.type === 'failed') && draft?.requestId !== action.requestId) return current;
  const next = new Map(current);
  if (action.type === 'created') {
    if (draft?.requestId !== action.requestId || draft.status !== 'sending') return current;
    next.delete(key);
    // Only retries of the creation command need its original model.
    next.set(action.target, { ...draft, route: undefined });
  } else if (action.type === 'files') {
    if (draft?.status === 'sending' || !validFiles(action.files)) return current;
    if (!action.files.length && !draft?.text) next.delete(key);
    else next.set(key, { text: draft?.text ?? '', files: action.files, status: 'editing' });
  } else if (action.type === 'edit') {
    if (draft?.status === 'sending') return current;
    if (!action.text && !draft?.files?.length) next.delete(key);
    else if (draft && draft.text.trim() === action.text.trim()) next.set(key, { ...draft, text: action.text });
    else next.set(key, { text: action.text, ...(draft?.files && { files: draft.files }), status: 'editing' });
  } else if (draft && action.type === 'send') {
    next.set(key, { ...draft, route: action.route, requestId: action.requestId, status: 'sending' });
  } else if (draft && draft.requestId === action.requestId) {
    if (action.type === 'sent') next.delete(key);
    else next.set(key, { ...draft, status: 'failed' });
  }
  return next;
}

export function initialHost(hosts: readonly PairedHost[], firstLoad: boolean): PairedHost | undefined {
  return firstLoad && hosts.length === 1 ? hosts[0] : undefined;
}

// A refresh of the newest page must not discard the history being read.
// Only stitch pages when they overlap, so we never silently hide a gap.
export function refreshMessages(current: ConversationPage, latest: ConversationPage, keepHistory: boolean): ConversationPage {
  if (!keepHistory || !current.messages.length) return latest;
  const incoming = new Set(latest.messages.map(message => message.id));
  const overlap = current.messages.findIndex(message => incoming.has(message.id));
  if (overlap < 0) return latest;
  return { messages: [...current.messages.slice(0, overlap), ...latest.messages], olderCursor: current.olderCursor };
}
