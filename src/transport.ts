import type { PairingCode } from './pairing.ts';

export type Mode = 'automatic' | 'direct' | 'relay';

export type HostStatus = 'checking' | 'unknown' | 'offline' | 'online' | 'direct' | 'relay';

export interface PairedHost {
  model?: string;
  mode?: Mode;
  address?: string;
  id: string;
  name: string;
  canSend: boolean;
  singleThread: boolean;
}

export interface VeilThread {
  id: string;
  title: string;
  projectId?: string;
  projectName?: string;
  updatedAtMs?: number;
  lifecycle?: 'active' | 'done' | 'archived' | 'later';
  status?: 'idle' | 'queued' | 'preparing' | 'starting' | 'running' | 'waitingApproval' | 'waitingAnswer'
    | 'waitingGate' | 'failed' | 'limited' | 'cannotRun' | 'interrupted' | 'handback' | 'unknownStatus';
  driver?: string;
  pending?: number;
  needsYou?: boolean;
  pinned?: boolean;
  task?: boolean;
  delegated?: boolean;
}

// The thread stream does not contain the library's project, group or timestamps.
export type ThreadState = Required<Pick<VeilThread, 'id' | 'title' | 'pinned' | 'status' | 'lifecycle' | 'pending'>>;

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
  createdAtMs?: string;
  updatedAtMs?: string;
  kind?: string;
  status?: string;
  text?: string;
  textTruncated?: boolean;
  command?: { command?: string; exitCode?: number; durationMs?: string; testRun?: boolean; passedTests?: number };
  fileChanges?: { path?: string; movedFrom?: string; kind?: string; additions?: number; deletions?: number }[];
  toolCall?: { tool?: string; subagent?: { driver?: string; name?: string; toolCount?: number; stepCount?: string } };
  plan?: { explanation?: string; steps?: { text?: string; status?: string }[] };
  notice?: { code?: string; args?: Record<string, string> };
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

export interface LibraryTransport extends LiveTransport {
  mediaPreview?(host: string, thread: string, item: string, path: string): Promise<string>;
  messageMedia(host: string, thread: string, item: string, path: string, id: string): Promise<string>;
  releaseMedia(id: string): Promise<void>;
  activityDetail(host: string, thread: string, item: string): Promise<string>;
  startRelayPresence(hosts: string[]): Promise<string>;
  nextRelayPresence(subscription: string): Promise<Record<string, 'relay' | 'offline' | 'probe'>>;
  startHostStatus(host: string): Promise<string>;
  nextHostStatus(subscription: string): Promise<HostStatus>;
  subscribeAccess(host: string): Promise<string>;
  waitForAccessChange(subscription: string): Promise<void>;
  subscribeThreadStatuses(host: string, threads: string[]): Promise<string>;
  nextThreadStatus(subscription: string): Promise<ThreadState>;
  library(host: string): Promise<Library>;
  providers(host: string): Promise<string>;
  usage(host: string, instance: string): Promise<string>;
  createThread(host: string, project: string, title: string, instance: string, model: string, key: string, effort?: string): Promise<string>;
  setThreadModel(host: string, id: string, instance: string, model: string, key: string, effort?: string): Promise<void>;
  manageThread(host: string, id: string, action: ThreadAction, value: string, key: string): Promise<void>;
  respondToRequest(host: string, thread: string, request: string, decision: string, key: string): Promise<void>;
  sendTurn(host: string, id: string, text: string, key: string, selection: Record<string, string>, files: Upload[]): Promise<void>;
  sendWithModel(host: string, id: string, text: string, key: string, instance: string, model: string): Promise<void>;
  fingerprint(): Promise<string>;
  listHosts(): Promise<PairedHost[]>;
  forget(hostId: string): Promise<void>;
  listThreads(hostId: string): Promise<VeilThread[]>;
  conversation(hostId: string, threadId: string, before?: string): Promise<ConversationPage>;
  send(hostId: string, threadId: string, text: string, requestId: string): Promise<void>;
}

export type VeilHostTransport = LibraryTransport & {
  readonly contractVersion: 2;
  validAddress(mode: Mode, address: string): Promise<boolean>;
  pairConfigured(code: PairingCode, mode: Mode, address: string, expectedId: string | null):
    Promise<PairedHost | { mismatch: true }>;
};

const methods = [
  'subscribeThread', 'nextThreadUpdate', 'endThread', 'threadPage',
  'messageMedia', 'releaseMedia', 'activityDetail',
  'startRelayPresence', 'nextRelayPresence', 'startHostStatus', 'nextHostStatus',
  'subscribeAccess', 'waitForAccessChange', 'subscribeThreadStatuses', 'nextThreadStatus',
  'library', 'providers', 'usage',
  'createThread', 'setThreadModel', 'manageThread', 'respondToRequest', 'sendTurn', 'sendWithModel',
  'fingerprint',
  'listHosts', 'forget', 'listThreads', 'conversation', 'send',
  'validAddress', 'pairConfigured',
] as const;

// Only the current native bridge contract is accepted. Older development
// clients fall back to the preview UI instead of running with missing methods.
export function currentTransport(value: unknown): VeilHostTransport | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (item.contractVersion !== 2) return null;
  return methods.every((method) => typeof item[method] === 'function') ? value as VeilHostTransport : null;
}
