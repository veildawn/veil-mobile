import type { Copy } from './copy.ts';

export type Question = {
  id: string; header?: string; text?: string; placeholder?: string; prefill?: string;
  allowOther?: boolean; secret?: boolean; multiSelect?: boolean; multiline?: boolean;
  options?: { label: string; description?: string; recommended?: boolean }[];
};

const decisionLabels = {
  DECISION_KIND_ACCEPT: 'allowOnce',
  DECISION_KIND_ACCEPT_FOR_SESSION: 'allowSession',
  DECISION_KIND_DECLINE: 'declineRequest',
  DECISION_KIND_DECLINE_FOR_SESSION: 'declineSession',
  DECISION_KIND_CANCEL: 'stopRequest',
  DECISION_KIND_ANSWER: 'sendAnswer',
} as const;
export type Choice = { kind: keyof typeof decisionLabels; id?: string; label?: string };
export type Decision = {
  kind: Choice['kind']; optionId?: string; feedback?: string;
  answers?: { questionId: string; values: string[] }[];
};
export type RuntimeRequest = {
  id: string; presentThreadId: string; status: string; kind?: string; risk?: string;
  threadId?: string; itemId?: string; sourceLabel?: string; command?: string; cwd?: string;
  paths?: string[]; reason?: string; questions?: Question[]; options?: Choice[];
  threadReadScope?: { targetThreadId?: string; afterOrdinal?: string; beforeOrdinal?: string;
    limit?: string; queryHidden?: boolean; incomplete?: boolean };
};

// Make hidden controls visible when reviewing agent-provided text. Decisions
// still use the original option IDs and values, never the formatted strings.
export function reviewText(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, char => char === '\n' || char === '\t' ? char :
    '⟦U+' + char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0') + '⟧');
}

// Only suppress exact repeats. A permission pattern may authorize a wider
// scope than the command or the file shown in the preview.
export function approvalDetails({ command, paths, reason }: Pick<RuntimeRequest, 'command' | 'paths' | 'reason'>) {
  const targets = [...new Set(paths)].filter(path => path !== command);
  return { paths: targets, reason: reason && reason !== command && !targets.includes(reason) ? reason : undefined };
}

export function openRequests(thread: string, current: RuntimeRequest[], changes: RuntimeRequest[] = []) {
  if (!changes.length) return current;
  const rows = new Map(current.map(request => [request.id, request]));
  for (const request of changes) {
    if (!request.id || request.presentThreadId !== thread) continue;
    if (request.status === 'REQUEST_STATUS_OPEN') rows.set(request.id, request);
    else rows.delete(request.id);
  }
  return [...rows.values()];
}

const titles: Record<string, keyof Copy> = {
  REQUEST_KIND_QUESTION: 'waitingAnswer', REQUEST_KIND_COMMAND_APPROVAL: 'reviewCommand',
  REQUEST_KIND_FILE_CHANGE_APPROVAL: 'reviewFiles', REQUEST_KIND_PERMISSION_APPROVAL: 'reviewPermission',
  REQUEST_KIND_MCP_ELICITATION: 'reviewMCP', REQUEST_KIND_GATE: 'reviewGate',
  REQUEST_KIND_SWITCH_SUGGESTION: 'reviewSwitch', REQUEST_KIND_BROWSER_HANDOFF: 'reviewHandoff',
  REQUEST_KIND_BROWSER_SITE: 'reviewSite', REQUEST_KIND_BROWSER_PERMISSION: 'reviewBrowserPermission',
  REQUEST_KIND_SURFACE_ACCESS: 'reviewSurface',
};

export function requestTitle(request: RuntimeRequest, copy: Copy) {
  return copy[titles[request.kind ?? ''] ?? 'needsYou'];
}

export function choices(request: RuntimeRequest): Choice[] {
  if (!request.kind || !Object.hasOwn(titles, request.kind)) return [];
  if (request.options?.length) return request.options.filter(option => Object.hasOwn(decisionLabels, option.kind))
    .sort((a, b) => Number(b.kind === 'DECISION_KIND_ACCEPT') - Number(a.kind === 'DECISION_KIND_ACCEPT'));
  if (request.kind === 'REQUEST_KIND_QUESTION' || request.questions?.length) {
    return [{ kind: 'DECISION_KIND_ANSWER' }, { kind: 'DECISION_KIND_CANCEL' }];
  }
  return [{ kind: 'DECISION_KIND_ACCEPT' }, { kind: 'DECISION_KIND_DECLINE' }];
}

export function choiceLabel(choice: Choice, request: RuntimeRequest, copy: Copy) {
  if (choice.kind === 'DECISION_KIND_ACCEPT') {
    if (request.kind === 'REQUEST_KIND_BROWSER_HANDOFF') return copy.handoffDone;
    if (request.kind === 'REQUEST_KIND_SURFACE_ACCESS') return copy.allowProject;
  }
  // ACP maps persistent options to the same kind as session options.
  if (choice.kind === 'DECISION_KIND_ACCEPT_FOR_SESSION') {
    if (choice.id === 'allow_always_global') return copy.allowAllProjects;
    if (choice.id === 'allow_always' && /^Yes, always allow .+ in `[^`]+`$/.test(choice.label ?? '')) {
      return copy.allowThisProject;
    }
  }
  return copy[decisionLabels[choice.kind]];
}

// Translate only exact provider labels. Unknown permission scopes and
// security warnings must remain visible verbatim, including hidden controls.
export function choiceDetail(option: Choice, copy: Copy) {
  const raw = option.label ?? '';
  if (option.kind === 'DECISION_KIND_ACCEPT_FOR_SESSION') {
    const edit = /^Yes, allow edits in (.+) and memory for this session$/.exec(raw);
    if (edit) return copy.sessionEdits.replace('{path}', () => edit[1]!);
    if (raw === "Yes, and don't ask again for bash commands") return copy.sessionShell;
  }
  if (option.kind === 'DECISION_KIND_ACCEPT' && /^(Yes|Yes, proceed|Allow)$/.test(raw)) return '';
  if (option.kind === 'DECISION_KIND_DECLINE' && /^(No|No, and tell Grok what to do differently)$/.test(raw)) return '';
  if (option.kind === 'DECISION_KIND_DECLINE_FOR_SESSION' && raw === "No, and don't ask again for this command") {
    return copy.sessionDeclineCommand;
  }
  return raw;
}

export type AnswerDraft = { selected: string[]; text: string };
export function initialAnswer(q: Question): AnswerDraft {
  return { selected: [], text: q.secret || q.options?.length ? '' : q.prefill ?? '' };
}

export function selectAnswer(q: Question, draft: AnswerDraft, label: string): AnswerDraft {
  if (!q.multiSelect) return { selected: [label], text: '' };
  const selected = draft.selected.includes(label)
    ? draft.selected.filter(value => value !== label) : [...draft.selected, label];
  return { ...draft, selected };
}

export function decisionFor(request: RuntimeRequest, choice: Choice, drafts: ReadonlyMap<string, AnswerDraft>,
  feedback: string): Decision | undefined {
  const decision: Decision = { kind: choice.kind, optionId: choice.id };
  if (choice.kind === 'DECISION_KIND_ANSWER') {
    if (!request.questions?.length) return;
    decision.answers = [];
    for (const q of request.questions) {
      const { selected, text } = drafts.get(q.id) ?? initialAnswer(q);
      const typed = q.secret ? text : text.trim();
      const values = typed.trim() && (!q.options?.length || q.allowOther)
        ? q.multiSelect ? [...new Set([...selected, typed])] : [typed] : selected;
      if (!values.length) return;
      decision.answers.push({ questionId: q.id, values });
    }
  } else if (choice.kind !== 'DECISION_KIND_ACCEPT' && choice.kind !== 'DECISION_KIND_ACCEPT_FOR_SESSION') {
    if (feedback.trim()) decision.feedback = feedback.trim();
  }
  return decision;
}
