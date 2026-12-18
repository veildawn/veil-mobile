import { strings, type Copy } from './copy.ts';
import { effortLabel } from './modelCatalog.ts';
import { timelineCopy } from './timelineCopy.ts';
import type { VeilMessage } from './transport.ts';

type Args = Record<string, string>;
type Language = 0 | 1;

function label(args: Args, side: 'from' | 'to', copy: Copy, lang: Language) {
  const driver = args[side] || '';
  const provider = args[side + '_name'] || timelineCopy['driver.' + driver]?.[lang] || driver;
  const model = args[side + '_model_name'] || args[side + '_model'];
  const effort = args[side + '_effort'];
  if (!model) return provider;
  if (effort) return model + ' · ' + effortLabel(effort, copy);
  return provider ? provider + ' · ' + model : model;
}

function handoffSummary(args: Args, lang: Language) {
  const part = (key: string) => timelineCopy['switch.part.' + key]![lang];
  function count(key: string) {
    const n = Number(args[key]);
    if (Number.isSafeInteger(n) && n > 0) return part(key + (n === 1 ? '.one' : '.other')).replace('%lld', String(n));
  }
  const parts = [
    args.request === '1' && part('request'), args.plan === '1' && part('plan'),
    count('messages'), count('commands'), count('errors'), count('files'),
  ].filter((value): value is string => !!value);
  const key = args.mode === 'resumed' ? 'switch.resumed' : 'switch.carried';
  let summary = timelineCopy[key + '.nothing']![lang];
  if (parts.length) {
    // Hermes lacks Intl.ListFormat. Use the desktop conjunctions for both locales.
    const last = parts.pop()!;
    const separator = lang ? '和' : parts.length > 1 ? ', and ' : ' and ';
    const list = parts.length ? parts.join(lang ? '、' : ', ') + separator + last : last;
    summary = timelineCopy[key]![lang].replace('%@', list);
  }
  return [summary, count('omitted')].filter(Boolean).join(' · ');
}

function handoffText(text: string, truncated?: boolean) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.startsWith('<veil_handoff')) lines.shift();
  if (lines.at(-1) === '' && lines.at(-2) === '</veil_handoff>') lines.pop();
  if (lines.at(-1) === '</veil_handoff>') lines.pop();
  if (truncated) lines.push('…');
  return lines.join('\n');
}

// Match VeilUI.AgentSwitchRowView while allowing hosts to omit private fields.
export function agentSwitch(message: VeilMessage, copy: Copy) {
  const lang = copy === strings('zh') ? 1 : 0;
  const { code, args = {} } = message.item?.notice ?? {};
  const from = label(args, 'from', copy, lang), to = label(args, 'to', copy, lang);
  const context = code === 'context.sync';
  const format = timelineCopy['switch.title']![lang];
  const [prefix, between] = format.split(/%[12]\$@/);
  const sides = !context && from && to ? [
    { prefix: prefix!.trim(), driver: args.from, label: from },
    { prefix: between!.trim(), driver: args.to, label: to },
  ] : undefined;
  const fallback = context ? copy.contextSync : code === 'model.switched' ? copy.modelSwitch : copy.switch;
  const title = sides ? format.replace(/%([12])\$@/g, (_, n) => n === '1' ? from : to)
    : context && to ? timelineCopy['switch.context']![lang].replace('%@', () => to)
    : [fallback, to || from].filter(Boolean).join(' · ');

  let summary: string | undefined;
  if (code === 'agent.switched' || code === 'model.switched' || context) {
    if (message.item?.status === 'ITEM_STATUS_IN_PROGRESS') summary = timelineCopy['switch.preparing']![lang];
    if (message.item?.status === 'ITEM_STATUS_COMPLETED' && args.mode != null) summary = handoffSummary(args, lang);
  }
  const handoff = summary && message.text ? handoffText(message.text, message.item?.textTruncated) : '';
  return { title, sides, summary, handoff, show: timelineCopy['switch.show']![lang], hide: timelineCopy['switch.hide']![lang] };
}
