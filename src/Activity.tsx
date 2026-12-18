import { DisclosureArrow, useDisclosure } from './Disclosure';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, shared, target, useUI, type IconName } from './chrome';
import { strings, type Copy } from './copy';
import { CommandDetail, ViewedImages } from './ActivityDetail';
import { isImageView } from './timeline';
import { ThinkingOrb } from './ThinkingOrb';
import { timelineCopy } from './timelineCopy';
import type { VeilMessage } from './transport';

function descriptor(message: VeilMessage, copy: Copy): [IconName, string] {
  const item = message.item;
  switch (item?.kind) {
    case 'ITEM_KIND_REASONING': return ['reasoning', copy.reasoning];
    case 'ITEM_KIND_COMMAND': return ['terminal', copy.command];
    case 'ITEM_KIND_FILE_CHANGE': return ['file', copy.changes];
    case 'ITEM_KIND_TOOL_CALL': return ['tool', copy.tool];
    case 'ITEM_KIND_WEB_SEARCH': return ['relay', copy.web];
    case 'ITEM_KIND_PLAN': return ['task', copy.plan];
    case 'ITEM_KIND_ERROR': return ['warning', copy.error];
    case 'ITEM_KIND_AGENT_SWITCH':
      return ['switch', item.notice?.code === 'context.sync' ? copy.contextSync :
        item.notice?.code === 'model.switched' ? copy.modelSwitch : copy.switch];
    default: return ['info', copy.notice];
  }
}

function noticeText(message: VeilMessage, copy: Copy) {
  const item = message.item, args = item?.notice?.args;
  if (message.role === 'switch') {
    return [args?.from, args?.to].map(driver => driver === 'codex' ? 'Codex' :
      driver === 'claude' ? 'Claude' : driver).filter(Boolean).join(' → ');
  }
  const code = message.role === 'error' ? item?.error?.code : item?.notice?.code;
  if (!code) return undefined;
  const suffix = item?.status === 'ITEM_STATUS_IN_PROGRESS' ? 'in_progress' :
    item?.status === 'ITEM_STATUS_FAILED' ? 'failed' : 'completed';
  const key = message.role + '.' + (code === 'compaction' ? code + '.' + suffix : code);
  return timelineCopy[key]?.[copy === strings('zh') ? 1 : 0] ?? code;

}

function details(message: VeilMessage, copy: Copy) {
  const item = message.item;
  const cmd = item?.command, tool = item?.toolCall, child = tool?.subagent;
  if (cmd) return [cmd.command, cmd.exitCode != null && copy.exit + ' ' + cmd.exitCode,
    cmd.durationMs && cmd.durationMs + ' ms'].filter(Boolean).join(' · ');
  if (tool) return [tool.tool, child?.name ?? child?.driver, child?.toolCount && copy.tools + ' ' + child.toolCount]
    .filter(Boolean).join(' · ');
  return message.text || noticeText(message, copy);
}

export function transcriptLine(message: VeilMessage, copy: Copy) {
  const item = message.item;
  const label = message.role === 'user' ? copy.you :
    message.role === 'assistant' ? copy.assistant : descriptor(message, copy)[1];
  return [label, details(message, copy), item?.plan?.explanation,
    ...item?.plan?.steps?.map(step => step.text) ?? [],
    ...item?.attachments?.map(file => file.fileName) ?? [],
    ...item?.fileChanges?.map(file => file.path + ' +' + (file.additions ?? 0) + ' −' + (file.deletions ?? 0)) ?? [],
    ...item?.historyAnswers?.map(pair => [pair.question, pair.answer].join('\n')) ?? [],
  ].filter(Boolean).join('\n');
}

function sizeLabel(bytes: string) {
  const value = Number(bytes);
  if (value < 1024) return value + ' B';
  if (value < 1048576) return Math.ceil(value / 1024) + ' KB';
  return Number((value / 1048576).toFixed(1)) + ' MB';
}

export function MessageExtras({ message }: { message: VeilMessage }) {
  const { copy, t } = useUI();
  return <>
    {message.item?.attachments?.map((file, index) => <View key={index} style={[shared.bar, s.extra]}>
      <Icon name="file" size={16} color={t.secondary} />
      <Text style={[shared.meta, { color: t.ink, flexShrink: 1 }]} numberOfLines={2}>{file.fileName || copy.attachment}</Text>
      {file.byteSize && <Text style={[shared.small, { color: t.secondary }]}>{sizeLabel(file.byteSize)}</Text>}
    </View>)}
    {message.item?.historyAnswers?.map((pair, index) => <View key={index} style={s.extra}>
      <Text selectable style={[shared.meta, { color: t.secondary }]}>{pair.question}</Text>
      <Text selectable style={[shared.meta, s.strong, { color: t.ink }]}>{pair.answer}</Text>
    </View>)}
    {message.item?.textTruncated && <Text style={[shared.small, { color: t.secondary }]}>{copy.truncated}</Text>}
  </>;
}

export function Outcome({ message }: { message: VeilMessage }) {
  const { copy, t } = useUI();
  const status = message.item?.status;
  if (status === 'ITEM_STATUS_IN_PROGRESS') return <ActivityIndicator color={t.secondary} size="small" />;
  const label = status === 'ITEM_STATUS_FAILED' ? copy.commandFailed :
    status === 'ITEM_STATUS_DECLINED' ? copy.declined : status === 'ITEM_STATUS_INTERRUPTED' ? copy.interrupted : '';
  return label ? <Text style={[shared.small, { color: t.danger }]}>{label}</Text> : null;
}

export function EventRow({ message }: { message: VeilMessage }) {
  const { copy, t } = useUI();
  const [icon, label] = descriptor(message, copy);
  const detail = details(message, copy);
  const tone = message.role === 'error' ? t.danger : t.secondary;
  const plan = message.item?.plan, steps = plan?.steps ?? [];
  const { open: expanded, toggle } = useDisclosure();
  const completed = steps.filter(step => step.status === 'PLAN_STEP_STATUS_COMPLETED').length;
  if (message.role === 'plan') return <View style={[s.plan, { borderColor: t.line }]}>
    <Pressable testID="toggle-plan" accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityHint={expanded ? copy.hideSteps : copy.showSteps} onPress={toggle}
      style={[shared.bar, { minHeight: target }]}>
      <Icon name={icon} color={t.ink} size={17} />
      <Text style={[shared.flex, s.strong, { color: t.ink }]}>{label}</Text>
      {!!steps.length && <Text style={[shared.small, { color: tone }]}>{completed} / {steps.length}</Text>}
      <DisclosureArrow open={expanded} color={tone} />
    </Pressable>
    {!!steps.length && <View style={[s.track, { backgroundColor: t.paper }]}>
      <View style={[s.track, { backgroundColor: t.addition, width: `${completed / steps.length * 100}%` }]} />
    </View>}
    {expanded && <View style={s.planBody}>
      {!!plan?.explanation && <Text selectable style={[shared.meta, { color: tone }]}>{plan.explanation}</Text>}
      {steps.map((step, i) => {
        const done = step.status === 'PLAN_STEP_STATUS_COMPLETED';
        const active = step.status === 'PLAN_STEP_STATUS_IN_PROGRESS';
        return <View key={i} style={shared.bar}>
          <Icon name={done ? 'complete' : active ? 'progress' : 'circle'} size={16}
            color={done ? t.addition : active ? t.ink : t.secondary} />
          <Text selectable style={[shared.flex, shared.meta, active && s.strong, { color: active ? t.ink : tone }]}>
            {step.text}
          </Text>
        </View>;
      })}
    </View>}
  </View>;
  return <View style={[shared.bar, s.event]}>
    <Icon name={icon} color={tone} size={16} />
    <View style={shared.flex}>
      <Text selectable style={[shared.meta, { color: tone }]}>
        <Text style={s.strong}>{label}</Text>{detail ? '  ' + detail : ''}
      </Text>
      <MessageExtras message={message} />
    </View>
    {message.role !== 'error' && <Outcome message={message} />}
  </View>;
}

export function ActivityStep({ message }: { message: VeilMessage }) {
  const { t, copy } = useUI();
  const [icon, label] = descriptor(message, copy);
  const detail = details(message, copy);
  const inline = !!detail && detail.length <= 36 && !detail.includes('\n');
  return <View style={s.step}>
    <View style={shared.bar}>
      <Icon name={icon} size={16} color={t.secondary} />
      <Text selectable style={[shared.flex, shared.meta, { color: t.secondary }]}>
        <Text style={[s.strong, { color: t.ink }]}>{label}</Text>
        {inline && <Text style={message.item?.command ? shared.mono : undefined}>{'  ' + detail}</Text>}
      </Text>
      <Outcome message={message} />
    </View>
    {!inline && !!detail && <Text selectable style={[s.indent, shared.meta, message.item?.command && shared.mono, { color: t.secondary }]}>
      {detail}
    </Text>}
    {message.item?.fileChanges?.map((file, i) => <View key={i} style={[shared.bar, s.indent]}>
      <Text style={[shared.small, { color: t.secondary }]}>{file.kind === 'FILE_CHANGE_KIND_ADD' ? copy.addedFile :
        file.kind === 'FILE_CHANGE_KIND_DELETE' ? copy.deletedFile : file.kind === 'FILE_CHANGE_KIND_MOVE' ?
          copy.movedFile : copy.editedFile}</Text>
      <Text selectable style={[shared.flex, shared.meta, { color: t.ink }]}>{[file.movedFrom, file.path].filter(Boolean).join(' → ')}</Text>
      <Text style={[shared.small, { color: t.addition }]}>+{file.additions ?? 0}
        <Text style={{ color: t.danger }}>  −{file.deletions ?? 0}</Text>
      </Text>
    </View>)}
    <MessageExtras message={message} />
  </View>;
}

function activityLabel(message: VeilMessage, count: number, copy: Copy) {
  const item = message.item;
  const running = item?.status === 'ITEM_STATUS_IN_PROGRESS';
  const done = !item?.status || item.status === 'ITEM_STATUS_COMPLETED';
  if (isImageView(message)) {
    if (running) return copy.viewingImage;
    if (!done) return copy.image;
    return count === 1 ? copy.viewedOne : copy.viewedMany.replace('{n}', String(count));
  }
  if (item?.kind === 'ITEM_KIND_COMMAND') {
    if (running) return copy.runningCommand;
    if (count > 1) return copy.ranMany.replace('{n}', String(count));
    const line = item.command?.command?.trim().split('\n')[0];
    if (!done) return line || copy.command;
    const ms = Number(item.command?.durationMs);
    const elapsed = ms > 0 ? copy.elapsed.replace('{n}', String(Math.max(0.1, Math.round(ms / 100) / 10))) : '';
    return (line ? copy.ran + ' ' + line : copy.ranOne) + elapsed;
  }
  const name = item?.toolCall?.tool || descriptor(message, copy)[1];
  return count === 1 ? name : name + ' · ' + count;
}

export function Activity({ messages, nested = false }: { messages: VeilMessage[]; nested?: boolean }) {
  const { copy, t } = useUI();
  const { open, toggle } = useDisclosure();
  const message = messages[0]!;
  const item = message.item;
  const image = isImageView(message);
  const command = item?.kind === 'ITEM_KIND_COMMAND';
  const running = item?.status === 'ITEM_STATUS_IN_PROGRESS';
  const reasoning = item?.kind === 'ITEM_KIND_REASONING';
  const thinking = running && reasoning;
  const changes = messages.flatMap(m => m.item?.status === 'ITEM_STATUS_COMPLETED' ? m.item.fileChanges ?? [] : []);
  const grouped = command && messages.length > 1;
  const label = activityLabel(message, messages.length, copy);
  const showImages = image && (!item?.status || item.status === 'ITEM_STATUS_COMPLETED');
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      accessibilityHint={open ? copy.collapse : copy.expand}
      testID={(nested ? 'toggle-command-' : 'toggle-activity-') + message.id}
      onPress={toggle} style={({ pressed }) => [s.summary, pressed && { backgroundColor: t.tint }]}>
      {thinking ? <ThinkingOrb /> :
        <Icon name={image ? 'photos' : descriptor(message, copy)[0]} size={17} color={t.activity} />}
      <Text numberOfLines={1} style={[shared.body, s.summaryText, { color: t.activity }]}>{label}</Text>
      {!open && !!changes.length && <Text style={[shared.small, { color: t.addition }]}>
        +{changes.reduce((n, file) => n + (file.additions ?? 0), 0)}
        <Text style={{ color: t.danger }}>  −{changes.reduce((n, file) => n + (file.deletions ?? 0), 0)}</Text>
      </Text>}
      {!running && <Outcome message={message} />}
      {running && !thinking && !command && !image && <ActivityIndicator size="small" color={t.secondary} />}
      <DisclosureArrow open={open} color={open ? t.secondary : t.activity} />
    </Pressable>
    {open && <View style={[s.branch, { borderColor: t.line }, !grouped && s.detail]}>
      {grouped ? messages.map(m => <Activity key={m.id} messages={[m]} nested />) :
        command ? <CommandDetail message={message} /> :
        showImages ? <ViewedImages messages={messages} /> :
        reasoning ? <>
          {!!message.text && <Text selectable style={[shared.meta, { color: t.secondary }]}>{message.text}</Text>}
          <MessageExtras message={message} />
        </> :
        messages.map(m => <ActivityStep key={m.id} message={m} />)}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  plan: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 16, paddingTop: 3, paddingBottom: 12, marginVertical: 10 },
  track: { height: 3, borderRadius: 2 },
  planBody: { marginTop: 13, gap: 10, paddingBottom: 3 },
  summary: { flexDirection: 'row', alignItems: 'center', minHeight: 32, paddingVertical: 4, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 9, gap: 6 },
  summaryText: { flexShrink: 1, marginLeft: 3 },
  branch: { borderLeftWidth: StyleSheet.hairlineWidth, marginLeft: 8, paddingLeft: 15 },
  detail: { marginVertical: 5, gap: 10 },
  step: { gap: 4 },
  strong: { fontWeight: '600', fontSize: 15 },
  extra: { marginVertical: 4, gap: 5 },
  event: { paddingVertical: 10 },
  indent: { marginLeft: 26 },
});
