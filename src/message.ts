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

// Only fold completed quotes at the start of a draft. Keep the exact Markdown
// for sending, including line breaks, and leave an unfinished quote editable.
export function splitDraft(text: string) {
  const quotes: string[] = [];
  const block = /(?:> [^\r\n]*\r?\n)+\r?\n/y;
  let offset = 0;
  while (block.test(text)) {
    quotes.push(text.slice(offset, block.lastIndex));
    offset = block.lastIndex;
  }
  return { quotes, body: text.slice(offset) };
}

export function hasReply(body: string, attachments: number) {
  return !!body.trim() || attachments > 0;
}

export function addDraftQuote(draft: string, text: string) {
  const { quotes, body } = splitDraft(draft);
  return quotes.join('') + quoteReply('', text) + body;
}

export function quoteText(raw: string) {
  return raw.replace(/^> /gm, '').trimEnd();
}

// Preserve literal prompts (including code fences) around top-level quotes.
export function promptBlocks(text: string) {
  const blocks: { quoted: boolean; text: string }[] = [];
  if (!/^> /m.test(text)) return [{ quoted: false, text }];
  let plain = '';
  for (const token of markdown(text)) {
    if (token.type === 'blockquote' && token.raw.startsWith('> ')) {
      if (plain.trim()) blocks.push({ quoted: false, text: plain.replace(/^\n+|\n+$/g, '') });
      blocks.push({ quoted: true, text: quoteText(token.raw) });
      plain = '';
    } else {
      plain += token.raw;
    }
  }
  if (!blocks.length) return [{ quoted: false, text }];
  if (plain.trim()) blocks.push({ quoted: false, text: plain.replace(/^\n+/, '') });
  return blocks;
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
  // Tokenize without injecting HTML. The renderer handles media separately.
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

// Preserve a readable minimum for prose. Short labels should not consume an
// equal share of the screen when the last column contains paths or test IDs.
export function columnWidths(rows: { text: string }[][], width: number, scale: number) {
  const weights = (rows[0] ?? []).map((_, i) => {
    let longest = 0;
    for (const row of rows) {
      const value = row[i]?.text ?? '';
      let length = 0;
      for (const ch of value.slice(0, 48)) length += ch.charCodeAt(0) > 255 ? 15 : 8;
      longest = Math.max(longest, length);
    }
    return Math.max(60, Math.min(220, longest + 22)) * scale;
  });
  const floors = weights.map(value => Math.min(value, 114 * scale));
  const sum = (a: number[]) => a.reduce((n, value) => n + value, 0);
  const minimum = sum(floors), room = sum(weights) - minimum;
  const ratio = room ? Math.min(1, Math.max(0, (width - minimum) / room)) : 0;
  return weights.map((value, index) => Math.floor(floors[index]! + (value - floors[index]!) * ratio));
}
