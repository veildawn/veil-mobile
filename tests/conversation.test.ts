import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDraftQuote, appendToDraft, columnWidths, hasReply, diffLines, insertCode, markdown, promptBlocks, quoteReply, quoteText, safeLink,
  splitDraft, tooLong,
} from '../src/message.ts';
import { initialHost, refreshMessages } from '../src/state.ts';
import type { ConversationPage, VeilMessage } from '../src/transport.ts';

test('only the first successful device load may open a single Mac automatically', () => {
  const mac = { id: 'a', name: 'Mac', canSend: false, singleThread: false };
  assert.equal(initialHost([], true), undefined);
  assert.equal(initialHost([mac], true), mac);
  assert.equal(initialHost([mac], false), undefined);
  assert.equal(initialHost([mac, { ...mac, id: 'b' }], true), undefined);
});

test('refresh keeps a contiguous older page and updates edited replies without duplicates', () => {
  const row = (id: string, text = id): VeilMessage => ({ id, text, role: 'assistant' });
  const old: ConversationPage = { messages: [row('a'), row('b'), row('c')], olderCursor: '1' };
  const page: ConversationPage = { messages: [row('b', 'new b'), row('d')], olderCursor: '2' };
  assert.deepEqual(refreshMessages(old, page, true), { messages: [row('a'), ...page.messages], olderCursor: '1' });
  assert.equal(refreshMessages(old, page, false), page);
  const distant = { messages: [row('z')], olderCursor: '9' };
  assert.equal(refreshMessages(old, distant, true), distant);
  assert.deepEqual(refreshMessages(old, { messages: [] }, true), { messages: [] });
});

test('quoting preserves an existing draft and sets a fresh line for the answer', () => {
  assert.equal(quoteReply('draft', 'a\r\n\nb'), 'draft\n\n> a\n> \n> b\n\n');
  assert.equal(quoteReply('', '你好'), '> 你好\n\n');
});

test('quote previews leave the reply editable and retain the original Markdown for sending', () => {
  const draft = addDraftQuote(addDraftQuote('  我的草稿', '你好\r\n\nworld'), '第二条');
  const { quotes, body } = splitDraft(draft);
  assert.deepEqual(quotes.map(quoteText), ['你好\n\nworld', '第二条']);
  assert.equal(body, '  我的草稿');
  assert.equal(quotes.join('') + body, draft);
  assert.equal(quotes[1] + body, '> 第二条\n\n  我的草稿');
  assert.equal(splitDraft('> still typing\n').body, '> still typing\n');
  assert.equal(splitDraft('> quoted\r\n\r\nreply').body, 'reply');
  assert.deepEqual(promptBlocks(draft.trim()), [
    { quoted: true, text: '你好\n\nworld' },
    { quoted: true, text: '第二条' },
    { quoted: false, text: body },
  ]);
});

test('sent prompts style stand-alone and embedded quotes without formatting other text or fenced code', () => {
  const code = '```sh\n> file\n```';
  assert.deepEqual(promptBlocks(code), [{ quoted: false, text: code }]);
  assert.deepEqual(promptBlocks('> hello'), [{ quoted: true, text: 'hello' }]);
  assert.deepEqual(promptBlocks(quoteReply('**plain**', 'a\nb') + code + '\n\n> end'), [
    { quoted: false, text: '**plain**' }, { quoted: true, text: 'a\nb' },
    { quoted: false, text: code }, { quoted: true, text: 'end' },
  ]);
});

test('insert a code fence at the caret or wrap a selection, preserving embedded fences', () => {
  const empty = insertCode('', 0, 0);
  assert.equal(empty.text, '```\n\n```\n');
  assert.equal(empty.caret, 4);
  const result = insertCode('a```b', 1, 4);
  assert.equal(result.text, 'a\n````\n```\n````\nb');
  assert.equal(result.text.slice(result.caret), 'b');
});

test('render Markdown as tokens and restrict interactive links to web URLs', () => {
  const blocks = markdown('**已完成**\n\n```ts\nconst ok = true;\n```');
  assert.equal(blocks[0]?.type, 'paragraph');
  assert.equal(blocks.at(-1)?.type, 'code');
  assert.equal(safeLink('https://example.com/docs'), true);
  for (const value of ['file:///private', 'veil-mobile://', 'javascript:alert(1)', 'http://user@host', '/path']) {
    assert.equal(safeLink(value), false);
  }
  assert.equal(markdown('a'.repeat(100_001))[0]?.type, 'text');
});

test('diff counts come from changed lines and omit file headers', () => {
  const diff = diffLines('--- a/App.tsx\n+++ b/App.tsx\n@@ -1 +1,2 @@\n- before\n+ after\n+ second');
  assert.equal(diff.added, 2);
  assert.equal(diff.removed, 1);
  assert.equal(diff.lines[0]?.kind, 'ink');
});

test('send limit is the native 16384 UTF-8 bytes including CJK and supplementary characters', () => {
  for (const text of ['a'.repeat(16384), '字'.repeat(5461) + 'a', '🌱'.repeat(4096)]) {
    assert.equal(tooLong(text), false);
    assert.equal(tooLong(text + 'a'), true);
  }
});

test('reuse only appends the original message, preserving the existing draft and indentation', () => {
  assert.equal(appendToDraft('', '    code'), '    code');
  assert.equal(appendToDraft('草稿', 'a\nb'), '草稿\n\na\nb');
});

test('a folded whole reply cannot be sent alone, but the body and files still count', () => {
  const raw = addDraftQuote('', '中文\n' + 'abc'.repeat(2200));
  const body = splitDraft(raw).body;
  assert.equal(hasReply(body, 0), false);
  assert.equal(hasReply(body, 1), true);
  assert.equal(hasReply(splitDraft(raw + '回复').body, 0), true);
});

test('table gives short fields less space and preserves minimum widths at large text sizes', () => {
  const rows = [[{ text: 'id' }, { text: '一段很长的行为描述' }, { text: 'test_duplicate_id_keeps_first' }]];
  const widths = columnWidths(rows, 320, 1);
  assert.ok(widths[0]! < widths[1]! && widths[1]! <= widths[2]!);
  assert.ok(widths.reduce((a, b) => a + b) <= 320);
  assert.ok(columnWidths(rows, 320, 2).reduce((a, b) => a + b) > 320);
});
