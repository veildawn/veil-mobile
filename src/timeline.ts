import { strings, type Copy } from './copy.ts';
import { timelineCopy } from './timelineCopy.ts';
import { readTarget } from './activitySummary.ts';
import { refreshMessages } from './state.ts';
import { openRequests, type RuntimeRequest } from './requests.ts';
import type { ConversationPage, VeilMessage, VPItem } from './transport.ts';

type Summary = { statusError?: { code?: string }; pinned?: boolean; selection?: import('./modelCatalog.ts').Selection; workMode?: string; runtimeMode?: string; driver?: string; id: string; title?: string; lifecycle?: string; status?: string; pendingRequests?: number };
type VPPage = { items?: VPItem[]; hasMoreBefore?: boolean; thread?: Summary; requests?: RuntimeRequest[] };
type Delta = VPPage & { appends?: { itemId: string; text?: string; replace?: boolean }[] };
export type Update = { snapshot?: VPPage; delta?: Delta };
export type Timeline = ConversationPage & { thread?: Summary; requests?: RuntimeRequest[] };

export function blockedReason(thread: Summary | undefined, copy: Copy) {
  const code = thread?.statusError?.code;
  if (thread?.status !== 'THREAD_STATUS_CANNOT_RUN' &&
      !(thread?.status === 'THREAD_STATUS_FAILED' && code === 'provider.model_unavailable')) return;
  if (code === 'provider.not_logged_in') return copy.signInOnMac;
  return timelineCopy['error.' + code]?.[copy === strings('zh') ? 1 : 0] ?? copy.cannotRun;
}

function role(item: VPItem): VeilMessage['role'] {
  switch (item.kind) {
    case 'ITEM_KIND_USER_MESSAGE': return 'user';
    case 'ITEM_KIND_ASSISTANT_MESSAGE': return 'assistant';
    case 'ITEM_KIND_COMMAND':
    case 'ITEM_KIND_REASONING':
    case 'ITEM_KIND_FILE_CHANGE':
    case 'ITEM_KIND_TOOL_CALL':
    case 'ITEM_KIND_WEB_SEARCH': return 'activity';
    case 'ITEM_KIND_PLAN': return 'plan';
    case 'ITEM_KIND_AGENT_SWITCH': return 'switch';
    case 'ITEM_KIND_ERROR': return 'error';
    default: return 'notice';
  }
}

function compare(a: string, b: string) {
  return a.length - b.length || (a === b ? 0 : a < b ? -1 : 1);
}

export function readPage(page: VPPage, id: string): ConversationPage {
  let olderCursor: string | undefined;
  const messages: VeilMessage[] = [];
  for (const item of page.items ?? []) {
    // Older hosts may only include the ordinal for a hidden row.
    if (page.hasMoreBefore && item.ordinal && item.ordinal !== '0' &&
        (!olderCursor || compare(item.ordinal, olderCursor) < 0)) olderCursor = item.ordinal;
    if (item.id && item.threadId === id) messages.push({ id: item.id, text: item.text ?? '', role: role(item), item });
  }
  return { messages, olderCursor };
}

// Mirrors VeilClientRuntime's item upsert followed by ordered text operations.
export function applyUpdate(current: Timeline, update: Update, id: string): Timeline {
  if (update.snapshot) {
    if (update.snapshot.thread?.id !== id) return current;
    const page = readPage(update.snapshot, id);
    const history = refreshMessages(current, page, !!page.olderCursor);
    return { ...history, thread: update.snapshot.thread, requests: openRequests(id, [], update.snapshot.requests) };
  }
  const delta = update.delta;
  if (!delta || (delta.thread && delta.thread.id !== id)) return current;
  const thread = delta.thread ?? current.thread;
  const requests = openRequests(id, current.requests ?? [], delta.requests);
  if (!delta.items?.length && !delta.appends?.length) return { ...current, thread, requests };
  const byId = new Map(current.messages.map(m => [m.id, m]));
  let reorder = false;
  for (const item of delta.items ?? []) {
    if (!item.id || item.threadId !== id) continue;
    const prior = byId.get(item.id);
    if (!prior || prior.item?.ordinal !== item.ordinal) reorder = true;
    const text = prior?.text ?? item.text ?? '';
    byId.set(item.id, { id: item.id, role: role(item), text,
      item: prior ? { ...item, textTruncated: prior.item?.textTruncated } : item });
  }
  for (const op of delta.appends ?? []) {
    const prior = byId.get(op.itemId);
    if (!prior || (!op.replace && prior.item?.textTruncated)) continue;
    const text = (op.replace ? '' : prior.text) + (op.text ?? '');
    const item = op.replace && prior.item ? { ...prior.item, textTruncated: false } : prior.item;
    byId.set(op.itemId, { ...prior, text, item });
  }
  const messages = Array.from(byId.values());
  if (reorder) messages.sort((a, b) => compare(a.item?.ordinal ?? '0', b.item?.ordinal ?? '0'));
  return { ...current, messages, thread, requests };
}

export function isImageView(message: VeilMessage) {
  const item = message.item;
  return item?.kind === 'ITEM_KIND_TOOL_CALL' &&
    ['imageview', 'image_view', 'view_image'].includes(item.toolCall?.tool?.trim().toLowerCase() ?? '');
}

// Never bury an unfinished or unsuccessful operation in a completed count.
function sameActivity(a: VeilMessage, b: VeilMessage) {
  const first = a.item, next = b.item;
  if (!first || !next || first.turnId !== next.turnId || first.kind !== next.kind ||
      first.status !== next.status || (first.status && first.status !== 'ITEM_STATUS_COMPLETED')) return false;
  if (first.kind === 'ITEM_KIND_TOOL_CALL') {
    if (first.toolCall?.subagent || next.toolCall?.subagent) return false;
    if (readTarget(first.toolCall?.tool) && readTarget(next.toolCall?.tool)) return true;
    return first.toolCall?.tool === next.toolCall?.tool || (isImageView(a) && isImageView(b));
  }
  // The host may redact different shell invocations to the same executable.
  // Keep each output individually accessible within that one summary.
  if (first.kind === 'ITEM_KIND_COMMAND') return !first.command?.testRun && !next.command?.testRun &&
    first.command?.command === next.command?.command;
  return first.kind === 'ITEM_KIND_FILE_CHANGE';
}

export type TimelineRow = VeilMessage & { activity?: VeilMessage[] };

export type ReadingPosition = { id: string; ordinal?: string; inset: number };
export type RowLayout = { y: number; height: number };
export const pageSize = 60; // PhoneTransport.subscribe and threadPage.

export function readingPosition(rows: TimelineRow[], cells: Map<string, RowLayout>, offset: number): ReadingPosition | undefined {
  const top = Math.max(0, offset);
  for (const row of rows) {
    const cell = cells.get(row.id);
    if (!cell || cell.height <= 0 || cell.y + cell.height <= top) continue;
    return { id: row.id, ordinal: row.item?.ordinal, inset: top - cell.y };
  }
}

export function needsPreviousPage(ordinal?: string, cursor?: string) {
  if (!ordinal || !cursor) return false;
  const gap = BigInt(cursor) - BigInt(ordinal);
  return gap > 0n && gap <= BigInt(pageSize);
}

// A superseded thought is shown as finished. Keep one copy per source message.
const finished = new WeakMap<VeilMessage, VeilMessage>();

// Pass the prior result so unchanged groups keep their identity and memoized
// rows skip rendering while another message streams.
export function timelineRows(messages: VeilMessage[], previous?: TimelineRow[]): TimelineRow[] {
  const rows: TimelineRow[] = [];
  // Match VeilUI.TimelineRow without changing the source items used by the next delta.
  const lastByTurn = new Map<string, VeilMessage>();
  for (const message of messages) {
    if (message.item?.turnId) lastByTurn.set(message.item.turnId, message);
  }
  for (let message of messages) {
    if (message.role === 'user' && message.item?.status === 'ITEM_STATUS_INTERRUPTED') continue;
    const last = rows.at(-1);
    const turn = message.item?.turnId;
    if (message.role === 'activity') {
      const item = message.item;
      if (item?.kind === 'ITEM_KIND_REASONING') {
        if (item.status === 'ITEM_STATUS_IN_PROGRESS' && turn && lastByTurn.get(turn) !== message) {
          let copy = finished.get(message);
          if (!copy) finished.set(message, copy = { ...message, item: { ...item, status: 'ITEM_STATUS_COMPLETED' } });
          message = copy;
        }
        if (message.item?.status === 'ITEM_STATUS_COMPLETED' && !item.textTruncated && !message.text.trim()) continue;
      }
      if (last?.activity && sameActivity(last, message)) last.activity.push(message);
      else rows.push({ ...message, activity: [message] });
    } else if (message.role === 'switch' && turn && last?.role === 'user' && last.item?.turnId === turn) {
      rows.splice(rows.length - 1, 0, message);
    } else rows.push(message);
  }
  if (!previous?.length) return rows;
  const prior = new Map(previous.map(row => [row.id, row]));
  return rows.map(row => {
    const old = prior.get(row.id)?.activity, next = row.activity;
    return old && next && old.length === next.length && old.every((m, i) => m === next[i]) ? prior.get(row.id)! : row;
  });
}
