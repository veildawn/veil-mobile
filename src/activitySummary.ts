import type { Copy } from './copy.ts';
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

type Summary = { icon: 'search' | 'book' | 'terminal' | 'pencil'; label: string };

export function activitySummary(message: VeilMessage, count: number, copy: Copy): Summary | undefined {
  const item = message.item;
  const running = item?.status === 'ITEM_STATUS_IN_PROGRESS';
  const done = !item?.status || item.status === 'ITEM_STATUS_COMPLETED';
  const label = (idle: string, active: string, completed: string, subject?: string) =>
    [running ? active : done ? completed : idle, subject, count > 1 && copy.times.replace('{n}', String(count))]
      .filter(Boolean).join(' ');

  if (item?.kind === 'ITEM_KIND_COMMAND') {
    const line = item.command?.command?.trim().split('\n')[0];
    const name = line?.split(/\s/)[0];
    const search = name && (codeSearches.has(name) || fileSearches.has(name));
    const icon = search ? 'search' : name === 'cat' || name === 'less' ? 'book' : 'terminal';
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
  if (fileSearches.has(key)) return { icon: 'search', label: label(copy.searchFiles, copy.searchingFiles, copy.searchedFiles) };
  const read = /^(?:read(?: file)?|file|reading|view file)\s+(.+)$/i.exec(name);
  if (reads.has(key) || read) {
    const file = reads.has(key) ? undefined : read?.[1]?.split(/[\\/]/).pop();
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
