import { strings, type Copy } from './copy.ts';
import { timelineCopy } from './timelineCopy.ts';
import type { VeilMessage } from './transport.ts';

// The mobile stream carries tool names, not argument JSON. Some providers
// include the target in the title. Never infer it from nearby messages.
const reads = new Set(['read', 'readfile', 'readfilecontent', 'readfilelines', 'viewfile', 'openfile',
  'fileread', 'notebookread', 'viewfileoutline', 'viewcodeitem']);
const codeSearches = new Set(['grep', 'grepsearch', 'ripgrep', 'rg', 'search', 'searchcode', 'codesearch',
  'searchfiles', 'findinfiles', 'codebasesearch', 'textsearch']);
const fileSearches = new Set(['glob', 'findbyname', 'findfiles',
  'listdir', 'ls', 'listfiles', 'filesearch', 'listdirectory', 'globsearch']);
const edits = new Set(['edit', 'multiedit', 'write', 'editfile', 'writefile', 'applypatch', 'notebookedit']);
const web = new Set(['websearch', 'searchweb']);

function target(value: string) {
  const clean = value.trim().replace(/^[\x60'"]+|[\x60'"]+$/g, '').replace(/[\\/]+$/, '');
  return clean.split(/[\\/]/).pop()?.replace(/^[\x60'"]+|[\x60'"]+$/g, '') || '';
}

export function readTarget(name = '') {
  const file = /^(?:read(?: file)?|file|reading|view file)\s+(.+)$/i.exec(name.trim())?.[1];
  if (!file || reads.has(name.toLowerCase().replace(/[ _-]/g, ''))) return;
  const clean = file.trim().replace(/^[`'"]+|[`'"]+$/g, '');
  if (clean.startsWith('/') || clean.startsWith('~') || /[:\\]/.test(clean) || clean.split('/').includes('..')) {
    return target(file);
  }
  return clean.replace(/^\.\//, '');
}

export function toolTitle(name: string | undefined, copy: Copy) {
  if (!name || /^[\s.\x60]+$/.test(name)) return copy.tool;
  const file = readTarget(name);
  if (file) return file;
  return name.replace(/\x60([^\x60]*)\x60/g, '$1').replace(/(?:[A-Za-z]:)?[\\/](?:[^\s\\/]+[\\/])+[^\s]*/g, target);
}

type Summary = { icon: 'reasoning' | 'search' | 'book' | 'terminal' | 'pencil'; label: string };

export function activitySummary(message: VeilMessage, count: number, copy: Copy): Summary | undefined {
  const item = message.item;
  const running = item?.status === 'ITEM_STATUS_IN_PROGRESS';
  const done = !item?.status || item.status === 'ITEM_STATUS_COMPLETED';
  const label = (idle: string, active: string, completed: string, subject?: string) =>
    [running ? active : done ? completed : idle, subject, count > 1 && copy.times.replace('{n}', String(count))]
      .filter(Boolean).join(' ');

  if (item?.kind === 'ITEM_KIND_REASONING' && done) {
    const ms = Number(item.updatedAtMs) - Number(item.createdAtMs);
    if (ms >= 1000 && Number(item.createdAtMs) > 0) {
      return { icon: 'reasoning', label: copy.reasoning + ' · ' + copy.timeSpent.replace('{n}', String(Math.round(ms / 1000))) };
    }
  }
  if (item?.kind === 'ITEM_KIND_COMMAND') {
    const line = item.command?.command?.trim().split('\n')[0];
    const name = line?.split(/\s/)[0];
    const search = name && (codeSearches.has(name) || fileSearches.has(name));
    const icon = search ? 'search' : name === 'cat' || name === 'less' ? 'book' : 'terminal';
    if (item.command?.testRun) {
      if (running) return { icon, label: copy.runningTests };
      if (!done || (item.command.exitCode ?? 0) !== 0) return { icon, label: copy.testAction };
      const passed = item.command.passedTests;
      return { icon, label: passed == null ? copy.ranTests : copy.ranTests + ' · ' + copy.passedCount.replace('{n}', String(passed)) };
    }
    if (running) return { icon, label: copy.runningCommand };
    if (!done) return { icon, label: line || copy.command };
    if (!line) return { icon, label: count > 1 ? copy.ranMany.replace('{n}', String(count)) : copy.ranOne };
    return { icon, label: label(copy.command, copy.runningCommand, copy.ran, line) };
  }
  if (item?.kind === 'ITEM_KIND_FILE_CHANGE') {
    const files = item.fileChanges ?? [];
    const file = count === 1 && files.length === 1 ? files[0] : undefined;
    const action = file?.kind === 'FILE_CHANGE_KIND_ADD' ? copy.addedFile :
      file?.kind === 'FILE_CHANGE_KIND_DELETE' ? copy.deletedFile :
      file?.kind === 'FILE_CHANGE_KIND_MOVE' ? copy.movedFile : copy.changedFiles;
    return { icon: 'pencil', label: label(copy.changes, copy.editingFiles, action, file?.path) };
  }
  const name = item?.toolCall?.tool?.trim() ?? '';
  const key = name.toLowerCase().replace(/[ _-]/g, '');
  if (item?.toolCall?.subagent) return;
  const webQuery = /^search(?:ed|ing) (?:the )?web for (.+)$/i.exec(name)?.[1];
  if (item?.kind === 'ITEM_KIND_WEB_SEARCH' || web.has(key) || webQuery) {
    return { icon: 'search', label: label(copy.web, copy.searchingWeb, copy.searchedWeb, message.text.trim() || webQuery) };
  }
  if (!name) return;
  const directory = /^(?:list(?:ing|ed)?(?: directory)?|ls)\s+(.+)$/i.exec(name);
  if (directory) {
    const folder = target(directory[1]!);
    return { icon: 'search', label: label(copy.viewFolder, copy.browsingFolder, copy.viewedFolder,
      folder && folder !== '.' ? folder : undefined) };
  }
  if (/^[.\s\x60]+$/.test(name)) return { icon: 'search', label: copy.tool };
  if (fileSearches.has(key)) return { icon: 'search', label: label(copy.searchFiles, copy.searchingFiles, copy.searchedFiles) };
  const file = readTarget(name);
  if (reads.has(key) || file) {
    if (file && count > 1 && done) return { icon: 'book', label: copy.readGroup.replace('{n}', String(count)) };
    return { icon: 'book', label: label(copy.readFile, copy.readingFile, file ? copy.readTarget : copy.didReadFile, file) };
  }
  const search = /^(?:grep|search(?:ing)?(?: for)?)\s+(.+)$/i.exec(name);
  if (codeSearches.has(key) || search) {
    return { icon: 'search', label: label(copy.searchCode, copy.searchingCode, copy.searchedCode,
      codeSearches.has(key) ? undefined : search?.[1]) };
  }
  if (edits.has(key)) return { icon: 'pencil', label: label(copy.changes, copy.editingFiles, copy.changedFiles) };
  if (key === 'bash' || key === 'shell' || key === 'execcommand') {
    return { icon: 'terminal', label: label(copy.command, copy.runningCommand, copy.ranOne) };
  }
}

export function noticeText(message: VeilMessage, copy: Copy) {
  const item = message.item;
  const code = message.role === 'error' ? item?.error?.code : item?.notice?.code;
  if (!code) return undefined;
  if (message.role === 'notice' && code === 'switch.recommended') return copy.switchRecommended;
  if (message.role === 'notice' && code === 'switch.auto_applied') return copy.autoSwitched;
  const suffix = item?.status === 'ITEM_STATUS_IN_PROGRESS' ? 'in_progress' :
    item?.status === 'ITEM_STATUS_FAILED' ? 'failed' : 'completed';
  const key = message.role + '.' + (code === 'compaction' ? code + '.' + suffix : code);
  const fallback = message.role === 'error' ? 'error.unknown' : 'notice.unknown';
  return (timelineCopy[key] ?? timelineCopy[fallback])?.[copy === strings('zh') ? 1 : 0];
}
