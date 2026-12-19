import { hasLineCounts } from './patchLines';
import { DisclosureArrow, useDisclosure } from './Disclosure';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, shared, target, useUI, type IconName } from './chrome';
import type { Copy } from './copy';
import { CommandDetail, ViewedImages } from './ActivityDetail';
import { activitySummary, noticeText, readTarget, toolTitle } from './activitySummary';
import { agentSwitch } from './agentSwitch';
import { isImageView } from './timeline';
import { FilePreview } from './FilePreview';
import { useState } from 'react';
import { reviewText } from './requests';
import { ThinkingOrb } from './ThinkingOrb';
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
    default: return ['info', copy.notice];
  }
}

function details(message: VeilMessage, copy: Copy) {
  const item = message.item;
  const cmd = item?.command, tool = item?.toolCall, child = tool?.subagent;
  if (cmd) return [cmd.command, cmd.exitCode != null && copy.exit + ' ' + cmd.exitCode,
    cmd.durationMs && cmd.durationMs + ' ms'].filter(Boolean).join(' · ');
  if (tool) return [toolTitle(tool.tool, copy), child?.name ?? child?.driver, child?.toolCount && copy.tools + ' ' + child.toolCount]
    .filter(Boolean).join(' · ');
  return message.text || noticeText(message, copy);
}

export function transcriptLine(message: VeilMessage, copy: Copy) {
  if (message.role === 'switch') {
    const { title, summary, handoff } = agentSwitch(message, copy);
    return [title, summary, handoff].filter(Boolean).join('\n');
  }
  const item = message.item;
  const label = message.role === 'user' ? copy.you :
    message.role === 'assistant' ? copy.assistant : descriptor(message, copy)[1];
  return [label, details(message, copy), item?.plan?.explanation,
    ...item?.plan?.steps?.map(step => step.text) ?? [],
    ...item?.attachments?.map(file => file.fileName) ?? [],
    ...item?.fileChanges?.map(file => hasLineCounts(file)
      ? file.path + ' +' + (file.additions ?? 0) + ' −' + (file.deletions ?? 0) : file.path) ?? [],
    ...item?.historyAnswers?.map(pair => [pair.question, pair.answer].join('\n')) ?? [],
  ].filter(Boolean).join('\n');
}

function sizeLabel(bytes: string) {
  const value = Number(bytes);
  if (value < 1024) return value + ' B';
  if (value < 1048576) return Math.ceil(value / 1024) + ' KB';
  return Number((value / 1048576).toFixed(1)) + ' MB';
}

export function MessageExtras({ message, foldAttachments = true }: { message: VeilMessage; foldAttachments?: boolean }) {
  const { copy, t } = useUI();
  const { open: expanded, toggle } = useDisclosure();
  const attachments = message.item?.attachments ?? [];
  const foldable = foldAttachments && message.role === 'user' && attachments.length > 4;
  const shown = foldable && !expanded ? attachments.slice(0, 3) : attachments;
  return <>
    {shown.map((file, index) => <View key={index} style={[shared.bar, s.extra]}>
      <Icon name="file" size={16} color={t.secondary} />
      <Text style={[shared.meta, { color: t.ink, flexShrink: 1 }]} numberOfLines={2}>{file.fileName || copy.attachment}</Text>
      {file.byteSize && <Text style={[shared.small, { color: t.secondary }]}>{sizeLabel(file.byteSize)}</Text>}
    </View>)}
    {foldable && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={toggle} hitSlop={9}
      style={({ pressed }) => [s.extraToggle, { backgroundColor: t.paper, opacity: pressed ? 0.65 : 1 }]}>
      <Text style={[shared.small, { color: t.secondary }]}>{
        expanded ? copy.collapse : copy.moreAttachments.replace('{n}', String(attachments.length - shown.length))
      }</Text>
    </Pressable>}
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
      style={({ pressed }) => [shared.bar, { minHeight: target }, pressed && shared.pressed]}>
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
  const [icon, label] = readTarget(message.item?.toolCall?.tool)
    ? ['book' as const, copy.readTarget] : descriptor(message, copy);
  const detail = details(message, copy);
  const [selected, setSelected] = useState<number>();
  const { anchor } = useDisclosure();
  const filesOnly = !!message.item?.fileChanges?.length && !detail &&
    (!message.item.status || message.item.status === 'ITEM_STATUS_COMPLETED');
  const inline = !!detail && detail.length <= 36 && !detail.includes('\n');
  return <View style={s.step}>
    {!filesOnly && <View style={shared.bar}>
      <Icon name={icon} size={16} color={t.secondary} />
      <Text selectable style={[shared.flex, shared.meta, { color: t.secondary }]}>
        <Text style={[s.strong, { color: t.ink }]}>{label}</Text>
        {inline && <Text style={message.item?.command ? shared.mono : undefined}>{'  ' + detail}</Text>}
      </Text>
      <Outcome message={message} />
    </View>}
    {!inline && !!detail && <Text selectable style={[s.indent, shared.meta, message.item?.command && shared.mono, { color: t.secondary }]}>
      {detail}
    </Text>}
    {message.item?.fileChanges?.map((file, i) => <Pressable key={i} accessibilityRole="button"
      accessibilityState={{ expanded: selected === i }} testID={'file-preview-' + message.id + '-' + i}
      onPress={event => {
        anchor(event.nativeEvent.pageY);
        setSelected(previous => previous === i ? undefined : i);
      }}
      style={({ pressed }) => [shared.bar, !filesOnly && s.indent, { minHeight: target }, pressed && shared.pressed]}>
      <Text style={[shared.small, { color: t.secondary }]}>{file.kind === 'FILE_CHANGE_KIND_ADD' ? copy.addedFile :
        file.kind === 'FILE_CHANGE_KIND_DELETE' ? copy.deletedFile : file.kind === 'FILE_CHANGE_KIND_MOVE' ?
          copy.movedFile : copy.editedFile}</Text>
      <Text style={[shared.flex, shared.meta, { color: t.ink }]}>{reviewText([file.movedFrom, file.path].filter(Boolean).join(' → '))}</Text>
      {hasLineCounts(file) && <Text style={[shared.small, { color: t.addition }]}>+{file.additions ?? 0}
        <Text style={{ color: t.danger }}>  −{file.deletions ?? 0}</Text>
      </Text>}
      <DisclosureArrow open={selected === i} color={t.secondary} />
    </Pressable>)}
    {selected != null && <FilePreview key={message.item?.status} item={message.id} index={selected}
      select={setSelected}
      listedPaths={message.item?.fileChanges?.map(file => file.path ?? '')}
      proposal={message.item?.status === 'ITEM_STATUS_IN_PROGRESS'} />}
    <MessageExtras message={message} />
  </View>;
}

export function Activity({ messages }: { messages: VeilMessage[] }) {
  const { copy, t } = useUI();
  const { open, toggle } = useDisclosure();
  const message = messages[0]!;
  const item = message.item;
  const image = isImageView(message);
  const command = item?.kind === 'ITEM_KIND_COMMAND';
  const running = item?.status === 'ITEM_STATUS_IN_PROGRESS';
  const thinking = running && item?.kind === 'ITEM_KIND_REASONING';
  const changes = messages.flatMap(m => m.item?.status === 'ITEM_STATUS_COMPLETED' ? m.item.fileChanges ?? [] : []);
  const summary = activitySummary(message, messages.length, copy);
  const [icon, fallback] = descriptor(message, copy);
  const name = item?.toolCall ? toolTitle(item.toolCall.tool, copy) : fallback;
  const count = String(messages.length);
  const showImages = image && (!item?.status || item.status === 'ITEM_STATUS_COMPLETED');
  const imageLabel = running ? copy.viewingImage : !showImages ? copy.image :
    messages.length === 1 ? copy.viewedOne : copy.viewedMany.replace('{n}', count);
  const distinct = new Set(changes.map(file => file.path).filter(Boolean));
  const group = distinct.size > 1 && distinct.size === changes.length
    ? copy.editedGroup.replace('{n}', String(distinct.size)) : undefined;
  const label = group ?? (image ? imageLabel : summary?.label ??
    (messages.length === 1 ? name : name + ' ' + copy.times.replace('{n}', count)));
  const expandable = command || showImages || !!readTarget(item?.toolCall?.tool) || messages.some(m => m.text.trim() || m.item?.textTruncated ||
    m.item?.fileChanges?.length || m.item?.toolCall?.subagent || m.item?.attachments?.length || m.item?.historyAnswers?.length);
  const heading = <>
    {thinking ? <ThinkingOrb /> :
      <Icon name={image ? 'photos' : summary?.icon ?? icon} size={17} color={t.activityIcon} />}
    <Text numberOfLines={2} style={[shared.body, s.summaryText, { color: t.activity }]}>{label}</Text>
    {!open && !!changes.length && changes.every(hasLineCounts) && <Text style={[shared.small, { color: t.addition }]}>
      +{changes.reduce((n, file) => n + (file.additions ?? 0), 0)}
      <Text style={{ color: t.danger }}>  −{changes.reduce((n, file) => n + (file.deletions ?? 0), 0)}</Text>
    </Text>}
    {!running && <Outcome message={message} />}
    {running && !thinking && !command && !image && <ActivityIndicator size="small" color={t.secondary} />}
  </>;
  if (!expandable) return <View style={s.summary}>{heading}</View>;
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      accessibilityHint={open ? copy.collapse : copy.expand}
      testID={'toggle-activity-' + message.id}
      onPress={toggle} style={({ pressed }) => [s.summary, pressed && { backgroundColor: t.tint }]}>
      {heading}
      <DisclosureArrow open={open} color={open ? t.secondary : t.activityIcon} />
    </Pressable>
    {open && <View style={s.detail}>
      {command ? <CommandDetail messages={messages} /> :
        showImages ? <ViewedImages messages={messages} /> :
        messages.map(m => m.item?.toolCall?.subagent || m.item?.fileChanges?.length || readTarget(m.item?.toolCall?.tool) ?
          <ActivityStep key={m.id} message={m} /> :
          <View key={m.id} style={s.indent}>
            {!!m.text && <Text selectable style={[shared.meta, { color: t.secondary }]}>{m.text}</Text>}
            <MessageExtras message={m} />
          </View>)}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  plan: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 16, paddingTop: 3, paddingBottom: 12, marginVertical: 10 },
  track: { height: 3, borderRadius: 2 },
  planBody: { marginTop: 13, gap: 10, paddingBottom: 3 },
  summary: { flexDirection: 'row', alignItems: 'center', minHeight: 32, paddingVertical: 4, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 9, gap: 6 },
  summaryText: { flexShrink: 1, marginLeft: 5 },
  detail: { marginVertical: 5, gap: 10 },
  step: { gap: 4 },
  strong: { fontWeight: '600', fontSize: 15 },
  extra: { marginVertical: 4, gap: 5 },
  extraToggle: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, marginVertical: 4 },
  event: { paddingVertical: 10 },
  indent: { marginLeft: 26 },
});
