import { lexer, type Token } from 'marked';

// The native queue checks UTF-8 bytes, whereas TextInput counts UTF-16 units.
export function tooLong(text: string) {
  if (text.length * 3 <= 16_384) return false;
  let bytes = 0;
  for (const char of text) {
    const value = char.codePointAt(0)!;
    bytes += value <= 0x7f ? 1 : value <= 0x7ff ? 2 : value <= 0xffff ? 3 : 4;
    if (bytes > 16_384) return true;
  }
  return false;
}

export function appendToDraft(draft: string, text: string) {
  return draft ? draft + '\n\n' + text : text;
}

export function quoteReply(draft: string, text: string) {
  const quote = text.trim().split(/\r?\n/).map(line => '> ' + line).join('\n');
  return appendToDraft(draft, quote) + '\n\n';
}

export function insertCode(draft: string, start: number, end: number) {
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  const selected = draft.slice(start, end);
  const fence = '`'.repeat(Math.max(3, ...(selected.match(/`+/g) ?? []).map(run => run.length + 1)));
  const prefix = before + (before && !before.endsWith('\n') ? '\n' : '') + fence + '\n';
  const text = prefix + selected + '\n' + fence + '\n' + after;
  return { text, caret: selected ? text.length - after.length : prefix.length };
}

export function markdown(text: string): Token[] {
  // Render only text and local UI. Never inject HTML or load remote images.
  if (text.length <= 100_000) {
    try { return lexer(text); } catch { /* incomplete or deeply nested markdown */ }
  }
  return [{ type: 'text', raw: text, text }];
}

export function safeLink(value: string) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

export function diffLines(text: string) {
  let added = 0;
  let removed = 0;
  const lines = text.split('\n').map(line => {
    if (line.startsWith('+') && !/^\+\+\+(\s|$)/.test(line)) {
      added++;
      return { line, kind: 'addition' as const };
    }
    if (line.startsWith('-') && !/^---(\s|$)/.test(line)) {
      removed++;
      return { line, kind: 'danger' as const };
    }
    return { line, kind: 'ink' as const };
  });
  return { lines, added, removed };
}
