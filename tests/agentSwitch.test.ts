import assert from 'node:assert/strict';
import test from 'node:test';
import { agentSwitch } from '../src/agentSwitch.ts';
import { strings } from '../src/copy.ts';
import { readPage } from '../src/timeline.ts';

function presentation(args: Record<string, string>, code = 'agent.switched', status = 'COMPLETED',
  language = 'zh', text = '', textTruncated = false) {
  const [message] = readPage({ items: [{
    id: 'switch', threadId: 't', kind: 'ITEM_KIND_AGENT_SWITCH', status: 'ITEM_STATUS_' + status,
    notice: { code, args }, text, textTruncated,
  }] }, 't').messages;
  return agentSwitch(message!, strings(language));
}

test('the mobile projection uses desktop agent names and omits absent handoffs', () => {
  const row = presentation({ from: 'codex', to: 'claude' });
  assert.equal(row.title, '从 Codex 切换到 Claude Code');
  assert.deepEqual(row.sides, [
    { prefix: '从', driver: 'codex', label: 'Codex' },
    { prefix: '切换到', driver: 'claude', label: 'Claude Code' },
  ]);
  assert.equal(row.summary, undefined);
  assert.equal(row.handoff, '');
  const model = presentation({}, 'model.switched');
  assert.equal(model.title, '切换模型');
  assert.equal(model.sides, undefined);
});

test('context sync shows only the destination and a live preparation message', () => {
  const row = presentation({ from: 'pi', to: 'kiro' }, 'context.sync', 'IN_PROGRESS');
  assert.equal(row.title, '为 Kiro 补充线程上下文');
  assert.equal(row.sides, undefined);
  assert.equal(row.summary, '正在整理交接内容…');
  assert.equal(presentation({ mode: 'resumed' }, 'context.sync', 'INTERRUPTED').summary, undefined);
});

test('account, display model, model id and localized effort follow Mac precedence', () => {
  const row = presentation({ from: 'codex', from_name: 'Studio', from_model_name: 'GPT', from_model: 'gpt',
    to: 'other', to_model: 'mini' }, 'agent.switched', 'COMPLETED', 'en');
  assert.equal(row.title, 'Switched from Studio · GPT to other · mini');
  assert.equal(presentation({ from: 'pi', from_model: 'GPT', from_effort: 'high',
    to: 'pi', to_model: 'GPT', to_effort: 'xhigh' }, 'model.switched').title, '从 GPT · 高 切换到 GPT · 超高');
});

test('handoff summary orders counts, skips nonpositive values and strips only outer wrapper lines', () => {
  const row = presentation({ mode: 'resumed', request: '1', plan: '1', messages: '3', commands: '0',
    errors: '1', files: '-1', omitted: '2' }, 'agent.switched', 'COMPLETED', 'en',
    '<veil_handoff version="1">\nHello\n\nWorld\n</veil_handoff>\n', true);
  assert.equal(row.summary, 'Resumed its earlier session and caught it up on the original request, the current plan, 3 recent messages, and 1 error · 2 earlier entries left out');
  assert.equal(row.handoff, 'Hello\n\nWorld\n…');
  assert.equal(presentation({ mode: 'fresh', commands: '1' }).summary, '带上了1 条命令结果');
  assert.equal(presentation({ mode: 'resumed' }).summary, '恢复了它原来的会话');
  assert.equal(presentation({ mode: 'fresh' }).summary, '没有需要补充的内容');
});
