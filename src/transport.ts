import type { PairingCode } from './pairing.ts';

export type Mode = 'automatic' | 'direct' | 'relay';

export type HostStatus = 'checking' | 'unknown' | 'offline' | 'online' | 'direct' | 'relay';

export interface PairedHost {
  model?: string;
  mode?: Mode;
  address?: string;
  id: string;
  name: string;
  canSend?: boolean;
  canCreate?: boolean;
  canManage?: boolean;
  canViewDetails?: boolean;
  canViewMedia?: boolean;
}

export interface VeilThread {
  id: string;
  title: string;
  projectId?: string;
  projectName?: string;
  updatedAtMs?: number;
  lifecycle?: 'active' | 'done' | 'archived' | 'later';
  status?: 'idle' | 'queued' | 'running' | 'failed' | 'blocked' | 'waiting' | 'handback';
  driver?: string;
  pending?: number;
  needsYou?: boolean;
  pinned?: boolean;
  task?: boolean;
  delegated?: boolean;
}

export interface VeilMessage {
  id: string;
  text: string;
  role: 'user' | 'assistant' | 'activity' | 'plan' | 'notice' | 'error' | 'switch';
  item?: VPItem;
}

// SwiftProtobuf ProtoJSON names. UInt64 ordinals stay decimal strings through JS.
export interface VPItem {
  id: string;
  threadId: string;
  turnId?: string;
  ordinal?: string;
  kind?: string;
  status?: string;
  text?: string;
  textTruncated?: boolean;
  command?: { command?: string; exitCode?: number; durationMs?: string };
  fileChanges?: { path?: string; movedFrom?: string; kind?: string; additions?: number; deletions?: number }[];
  toolCall?: { tool?: string; subagent?: { driver?: string; name?: string; toolCount?: number; stepCount?: string } };
  plan?: { explanation?: string; steps?: { text?: string; status?: string }[] };
  notice?: { code?: string; args?: { from?: string; to?: string } };
  error?: { code?: string };
  attachments?: { fileName?: string; mediaType?: string; byteSize?: string }[];
  historyAnswers?: { question?: string; answer?: string }[];
}

export interface LiveTransport {
  subscribeThread(host: string, thread: string): Promise<string>;
  nextThreadUpdate(subscription: string): Promise<string>;
  endThread(subscription: string): Promise<void>;
  threadPage(host: string, thread: string, before: string): Promise<string>;
}

export function supportsLive(transport: VeilHostTransport | null): transport is VeilHostTransport & LiveTransport {
  return !!transport && typeof transport.subscribeThread === 'function' &&
    typeof transport.nextThreadUpdate === 'function' && typeof transport.endThread === 'function' &&
    typeof transport.threadPage === 'function';
}

export interface ConversationPage {
  messages: VeilMessage[];
  olderCursor?: string;
}

/**
 * Local app-to-native boundary only. These methods are not HTTP/WebSocket
 * routes. A real bridge must own the secure channel, endpoint identity,
 * credential storage and host-side permission checks. Tokens and device
 * keys never become persisted JS data.
 */
export type Project = { id: string; name: string };
export type Library = { threads: VeilThread[]; projects: Project[] };
export type ModelRoute = { effort?: string; instanceId: string; model: string; driver?: string; displayName?: string };

export type ThreadAction = 'pin' | 'archive' | 'rename' | 'mode';
export type Upload = { name: string; type: string; base64: string };

interface LibraryTransport extends Partial<LiveTransport> {
  messageMedia?(host: string, thread: string, item: string, path: string, id: string): Promise<string>;
  releaseMedia?(id: string): Promise<void>;
  activityDetail?(host: string, thread: string, item: string): Promise<string>;
  startRelayPresence?(hosts: string[]): Promise<string>;
  nextRelayPresence?(subscription: string): Promise<Record<string, 'relay' | 'offline' | 'probe'>>;
  startHostStatus?(host: string): Promise<string>;
  nextHostStatus?(subscription: string): Promise<HostStatus>;
  subscribeAccess?(host: string): Promise<string>;
  waitForAccessChange?(subscription: string): Promise<void>;
  library?(host: string): Promise<Library>;
  providers?(host: string): Promise<string>;
  usage?(host: string, instance: string): Promise<string>;
  createThread?(host: string, project: string, title: string, instance: string, model: string, key: string, effort?: string): Promise<string>;
  setThreadModel?(host: string, id: string, instance: string, model: string, key: string, effort?: string): Promise<void>;
  manageThread?(host: string, id: string, action: ThreadAction, value: string, key: string): Promise<void>;
  sendTurn?(host: string, id: string, text: string, key: string, selection: Record<string, string>, files: Upload[]): Promise<void>;
  sendWithModel?(host: string, id: string, text: string, key: string, instance: string, model: string): Promise<void>;
  fingerprint?(): Promise<string>;
  listHosts(): Promise<PairedHost[]>;
  forget(hostId: string): Promise<void>;
  listThreads(hostId: string): Promise<VeilThread[]>;
  conversation(hostId: string, threadId: string, before?: string): Promise<ConversationPage>;
  send(hostId: string, threadId: string, text: string, requestId: string): Promise<void>;
}

// Keep existing devices readable until the native build has been updated.
// A legacy bridge must never silently ignore the chosen connection settings.
export type VeilHostTransport = LibraryTransport & (
  | { readonly contractVersion: 1; pair(code: PairingCode): Promise<PairedHost> }
  | {
      readonly contractVersion: 2;
      validAddress(mode: Mode, address: string): Promise<boolean>;
      pairConfigured(code: PairingCode, mode: Mode, address: string, expectedId: string | null):
        Promise<PairedHost | { mismatch: true }>;
    }
);

export function compatibleTransport(value: unknown): VeilHostTransport | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (item.contractVersion !== 1 && item.contractVersion !== 2) return null;
  const pairing = item.contractVersion === 2 ? ['validAddress', 'pairConfigured'] : ['pair'];
  const required = ['listHosts', 'forget', 'listThreads', 'conversation', 'send', ...pairing];
  if (!required.every((method) => typeof item[method] === 'function')) {
    return null;
  }
  return value as VeilHostTransport;
}
