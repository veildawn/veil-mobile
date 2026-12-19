import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FilePreview } from './FilePreview';
import { Icon, Menu, Notice, shared, target, useUI } from './chrome';
import {
  approvalDetails, choiceDetail, choiceLabel, choices, decisionFor, initialAnswer, requestTitle, reviewText, selectAnswer,
  type AnswerDraft, type Decision, type Question, type RuntimeRequest,
} from './requests';

type Respond = (request: RuntimeRequest, decision: Decision) => Promise<void>;

export function RequestDock({ requests, respond }: { requests: RuntimeRequest[]; respond?: Respond }) {
  const { t, copy } = useUI();
  const [open, setOpen] = useState(false);
  const first = requests[0];
  if (!first) return null;
  return <>
    <Pressable accessibilityRole="button" testID="review-requests" disabled={!respond}
      onPress={() => { Keyboard.dismiss(); setOpen(true); }}
      style={({ pressed }) => [shared.bar, s.dock, { backgroundColor: pressed ? t.tint : t.attention }]}>
      <Icon name="bell" color={t.warning} size={18} />
      <View style={shared.flex}>
        <Text style={[shared.meta, s.bold, { color: t.warning }]}>
          {requestTitle(first, copy)}{requests.length > 1 ? ' · ' + requests.length : ''}
        </Text>
        <Text numberOfLines={1} style={[shared.small, { color: t.ink }]}>
          {reviewText(first.questions?.[0]?.text || first.command || first.reason || first.paths?.[0] || copy.reviewRequest)}
        </Text>
      </View>
      {respond ? <Icon name="chevron" size={13} color={t.warning} /> : <ActivityIndicator />}
    </Pressable>
    {open && <Menu title={copy.needsYou + (requests.length > 1 ? ' · ' + requests.length : '')}
      large expandable close={() => setOpen(false)}>
      {requests.map(request => <RequestForm key={request.id} request={request} respond={respond} />)}
    </Menu>}
  </>;
}

function QuestionField({ q, value, edit, disabled }: {
  q: Question; value: AnswerDraft; edit: (value: AnswerDraft) => void; disabled: boolean;
}) {
  const { t, copy } = useUI();
  const placeholder = q.placeholder || (q.options?.length ? copy.otherText : copy.answerText);
  return <View style={s.block}>
    {!!q.header && !!q.text && <Text style={[shared.meta, { color: t.secondary }]}>{reviewText(q.header)}</Text>}
    <Text style={[shared.label, { color: t.ink }]}>{reviewText(q.text || q.header || copy.answerText)}</Text>
    {q.multiSelect && <Text style={[shared.small, { color: t.secondary }]}>{copy.multiple}</Text>}
    {q.options?.map((option, index) => {
      const selected = value.selected.includes(option.label);
      return <Pressable key={index} testID={'answer-' + q.id + '-' + index}
        accessibilityRole={q.multiSelect ? 'checkbox' : 'radio'} accessibilityState={{ checked: selected }}
        disabled={disabled} onPress={() => edit(selectAnswer(q, value, option.label))}
        style={({ pressed }) => [shared.bar, s.option, { backgroundColor: selected ? t.tint : t.paper,
          opacity: disabled ? 0.5 : pressed ? 0.65 : 1 }]}>
        <Icon name={selected ? 'complete' : 'circle'} size={19} color={selected ? t.ink : t.secondary} />
        <View style={shared.flex}>
          <Text style={[shared.body, { color: t.ink }]}>{reviewText(option.label)}
            {option.recommended && <Text style={[shared.small, { color: t.secondary }]}>{' · ' + copy.recommended}</Text>}
          </Text>
          {!!option.description && <Text style={[shared.meta, { color: t.secondary }]}>{reviewText(option.description)}</Text>}
        </View>
      </Pressable>;
    })}
    {(!q.options?.length || q.allowOther) && <TextInput value={value.text} editable={!disabled}
      testID={'answer-' + q.id} accessibilityLabel={placeholder} placeholder={placeholder}
      secureTextEntry={!!q.secret} multiline={!!q.multiline && !q.secret} autoComplete="off" autoCorrect={false}
      autoCapitalize="none" placeholderTextColor={t.secondary}
      style={[shared.body, s.option, { backgroundColor: t.paper, color: t.ink }]}
      onChangeText={text => edit({ selected: q.multiSelect ? value.selected : [], text })} />}
  </View>;
}

function RequestForm({ request, respond }: { request: RuntimeRequest; respond?: Respond }) {
  const { t, copy } = useUI();
  const [drafts, setDrafts] = useState(new Map<string, AnswerDraft>());
  const [note, setNote] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const high = request.risk === 'RISK_HIGH';
  const risk = high ? copy.highRisk : request.risk === 'RISK_MEDIUM' ? copy.mediumRisk : undefined;
  const options = choices(request);
  const scope = request.threadReadScope;
  const { reason, paths } = approvalDetails(request);
  const restricted = busy || !respond;
  async function send(decision: Decision) {
    if (sending.current || !respond) return;
    sending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await respond(request, decision);
    } catch {
      setFailed(true);
      setBusy(false);
      sending.current = false;
    }
  }
  return <View style={[s.card, { borderColor: t.line }]}>
    <View style={shared.bar}>
      <Text style={[shared.label, shared.flex, { color: t.ink }]}>{requestTitle(request, copy)}</Text>
      {!!risk && <Text style={[shared.meta, s.bold, { color: high ? t.danger : t.warning }]}>{risk}</Text>}
    </View>
    {!!request.sourceLabel && <Text style={[shared.meta, { color: t.secondary }]}>{reviewText(request.sourceLabel)}</Text>}
    {!!reason && <Text selectable style={[shared.body, { color: t.ink }]}>{reviewText(reason)}</Text>}
    {!!request.command && <Text selectable style={[shared.meta, shared.mono, s.code,
      { backgroundColor: t.shell, color: t.ink }]}>{reviewText(request.command)}</Text>}
    {!!request.cwd && <Text selectable style={[shared.small, shared.mono, { color: t.secondary }]}>{reviewText(request.cwd)}</Text>}
    {!!paths.length && <Text selectable style={[shared.meta, shared.mono, { color: t.ink }]}>
      {paths.map(reviewText).join('\n')}
    </Text>}
    {request.kind === 'REQUEST_KIND_FILE_CHANGE_APPROVAL' && <FilePreview proposal listedPaths={paths}
      item={request.threadId === request.presentThreadId ? request.itemId : undefined} />}
    {scope && <Text selectable style={[shared.meta, { color: t.secondary }]}>{[
      copy.readScope, scope.targetThreadId, scope.afterOrdinal && copy.afterRow + ' ' + scope.afterOrdinal,
      scope.beforeOrdinal && copy.beforeRow + ' ' + scope.beforeOrdinal, scope.limit && copy.rowLimit + ' ' + scope.limit,
      scope.queryHidden && copy.hiddenQuery, scope.incomplete && copy.partialScope,
    ].filter(Boolean).join(' · ')}</Text>}
    {request.questions?.map(q => <QuestionField key={q.id} q={q} value={drafts.get(q.id) ?? initialAnswer(q)}
      disabled={restricted} edit={value => setDrafts(old => new Map(old).set(q.id, value))} />)}
    {note === undefined ? <Pressable accessibilityRole="button" disabled={restricted} onPress={() => setNote('')}
      style={({ pressed }) => [s.note, (pressed || restricted) && shared.pressed]}><Text style={[shared.meta, { color: t.secondary }]}>{copy.declineNote}</Text></Pressable> :
      <TextInput multiline autoFocus value={note} onChangeText={setNote} editable={!restricted}
        placeholder={copy.declineNote} placeholderTextColor={t.secondary} accessibilityLabel={copy.declineNote}
        style={[shared.body, s.option, { backgroundColor: t.paper, color: t.ink }]} />}
    {failed && <Notice message={copy.decisionFailed} />}
    {!options.length && <Notice message={copy.requestMissing} />}
    {options.map((option, index) => {
      const decision = decisionFor(request, option, drafts, note ?? '');
      const positive = option.kind === 'DECISION_KIND_ACCEPT' || option.kind === 'DECISION_KIND_ACCEPT_FOR_SESSION';
      const confirm = positive && (high || option.kind === 'DECISION_KIND_ACCEPT_FOR_SESSION' ||
        request.kind === 'REQUEST_KIND_SURFACE_ACCESS');
      const primary = option.kind === 'DECISION_KIND_ANSWER' || option.kind === 'DECISION_KIND_ACCEPT';
      const label = choiceLabel(option, request, copy);
      const duplicate = options.some(other => other !== option && other.kind === option.kind && other.label === option.label);
      const localized = choiceDetail(option, copy);
      const detail = [localized !== label && localized, duplicate && option.id].filter(Boolean).join(' · ');
      const disabled = restricted || !decision;
      return <Pressable key={index} testID={'decision-' + index} accessibilityRole="button" disabled={disabled}
        accessibilityState={{ disabled }} onPress={() => {
          if (!decision) return;
          if (!confirm) return void send(decision);
          Alert.alert(copy.confirmDecision, [reviewText(detail), copy.checkDecision].filter(Boolean).join('\n\n'), [
            { text: copy.cancel, style: 'cancel' }, { text: label, style: 'destructive', onPress: () => void send(decision) },
          ]);
        }}
        style={({ pressed }) => [shared.center, s.option, { backgroundColor: primary ? t.action : t.paper,
          opacity: disabled || pressed ? 0.5 : 1 }]}>
        <Text style={[shared.body, s.bold, { color: primary ? t.actionInk : t.ink }]}>{label}</Text>
        {!!detail && <Text style={[shared.small, { color: primary ? t.actionInk : t.secondary }]}>
          {reviewText(detail)}
        </Text>}
      </Pressable>;
    })}
    {busy && <ActivityIndicator />}
  </View>;
}

const s = StyleSheet.create({
  dock: { marginHorizontal: 14, marginVertical: 5, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 17 },
  card: { gap: 10, paddingHorizontal: 10, paddingTop: 14, paddingBottom: 24, borderBottomWidth: StyleSheet.hairlineWidth },
  block: { gap: 9, marginTop: 6 },
  bold: { fontWeight: '600' },
  code: { padding: 13, borderRadius: 12 },
  option: { minHeight: target, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 },
  note: { minHeight: target, justifyContent: 'center' },
});
