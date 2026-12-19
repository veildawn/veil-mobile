import { useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DetailReader } from './ActivityDetail';
import { Icon, IconButton, Menu, shared, target, useUI } from './chrome';
import { hasLineCounts, patchLines, type FilePreview as File } from './patchLines';
import { reviewText } from './requests';

function Line({ line }: { line: string }) {
  const { t } = useUI();
  const sign = line[0] === '+' || line[0] === '-' ? line[0] : undefined;
  const color = line.startsWith('@@') ? t.disclosure : sign === '+' ? t.addition : sign === '-' ? t.danger : t.ink;
  // Keep wrapped code aligned. A continuation must never look like a new edit.
  return <View style={[s.line, { backgroundColor: color === t.ink ? t.shell : color + '14' }]}>
    <View style={[s.gutter, sign && { backgroundColor: color + '12' }]}>
      {sign && <Text accessible={false} style={[shared.mono, s.code, { color }]}>{sign}</Text>}
    </View>
    <Text selectable accessibilityLabel={line} style={[shared.mono, shared.flex, s.code, s.source, { color }]}>
      {(sign ? line.slice(1) : line) || ' '}
    </Text>
  </View>;
}

export function FilePreview({ item, index, select, proposal = false, listedPaths }: {
  item?: string; index?: number; select?: (index: number) => void; proposal?: boolean; listedPaths?: string[];
}) {
  const { t, copy } = useUI();
  const read = useContext(DetailReader);
  const [files, setFiles] = useState<File[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState(0);
  const selection = index ?? tab;
  const [full, setFull] = useState(false);
  const [showNet, setNet] = useState<boolean>();
  useEffect(() => setNet(undefined), [selection]);
  useEffect(() => {
    let current = true;
    setFailed(false);
    setFiles(undefined);
    if (read && item) void read(item).then(detail => {
      if (current) setFiles(detail.mobileFiles ?? []);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [read, item, attempt]);
  const file = files?.[selection];
  const net = showNet ?? (!file?.patch && !!file?.turnFile && !proposal);
  const lines = useMemo(() => file ? patchLines(file, net) : [], [file, net]);
  if (!read || !item || failed || (files && !file)) return <View style={shared.bar}>
    <Text style={[shared.small, shared.flex, { color: t.warning }]}>{failed ? copy.detailFailed : copy.noPatch}</Text>
    {failed && <IconButton name="retry" label={copy.retry} onPress={() => setAttempt(n => n + 1)} />}
  </View>;
  if (!files || !file) return <ActivityIndicator color={t.secondary} />;
  const path = file.path;
  const listed = path && files.length === 1 && listedPaths?.length === 1 &&
    (listedPaths[0] === path || listedPaths[0]?.endsWith('/' + path));
  const truncated = net ? file.turnFile?.bodyOmitted : file.truncated;
  const title = proposal ? copy.editPreview : copy.editRecord;
  const tabs = <>
    {files.length > 1 && (full || !select) && <ScrollView horizontal style={s.tabs} contentContainerStyle={s.tabRow}>
      {files.map((entry, i) => <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: selection === i }}
        onPress={() => (select ?? setTab)(i)}
        style={({ pressed }) => [s.tab, { backgroundColor: selection === i ? t.tint : t.shell }, pressed && shared.pressed]}>
        <Text style={[shared.small, { color: t.ink }]}>{reviewText(entry.path || String(i + 1))}</Text>
      </Pressable>)}
    </ScrollView>}
    {(full || net || !listed) && <View style={[shared.bar, s.caption]}>
      <Icon name="file" size={16} color={t.secondary} />
      <Text selectable numberOfLines={2} ellipsizeMode="middle" style={[shared.flex, shared.meta, { color: t.ink }]}>
        {reviewText(file.path ?? '')}
      </Text>
      {net && file.turnFile && hasLineCounts(file.turnFile) && <Text style={[shared.small, { color: t.addition }]}>+{file.turnFile?.additions ?? 0}
        <Text style={{ color: t.danger }}>  −{file.turnFile?.deletions ?? 0}</Text>
      </Text>}
    </View>}
    {!proposal && file.turnFile ? <View style={[s.switcher, { backgroundColor: t.tint }]}>
      {[title, copy.netDiff].map((label, i) => <Pressable key={label} accessibilityRole="button"
        accessibilityState={{ selected: net === !!i }} onPress={() => setNet(!!i)}
        style={({ pressed }) => [s.segment, net === !!i && { backgroundColor: t.surface }, pressed && { opacity: 0.6 }]}>
        <Text style={[shared.small, { color: net === !!i ? t.ink : t.secondary, fontWeight: net === !!i ? '600' : '400' }]}>{label}</Text>
      </Pressable>)}
    </View> : <Text style={[s.caption, shared.small, { color: t.secondary }]}>{title}</Text>}
    {(truncated || !lines.length) && <Text style={[s.caption, shared.small, { color: t.warning }]}>
      {truncated ? copy.partialPatch : copy.noPatch}
    </Text>}
  </>;
  return <View style={[s.frame, { backgroundColor: t.shell, borderColor: t.line }]}>
    {tabs}
    {lines.slice(0, 6).map((line, i) => <Line key={i} line={line.length > 200 ? line.slice(0, 200) + '…' : line} />)}
    {!!lines.length && <Pressable accessibilityRole="button" testID="view-full-diff"
      onPress={() => setFull(true)} style={({ pressed }) => [shared.bar, s.open, pressed && shared.pressed]}>
      <Text style={[shared.meta, { color: t.disclosure }]}>{truncated ? copy.openPreview : copy.fullDiff}</Text>
      <Icon name="chevron" color={t.disclosure} size={12} />
    </Pressable>}
    {full && <Menu title={copy.changes} large expandable virtualized close={() => setFull(false)}>
      {tabs}
      <FlatList key={selection + '-' + net} style={shared.flex} data={lines}
        keyExtractor={(_, i) => String(i)} renderItem={({ item }) => <Line line={item} />} />
    </Menu>}
  </View>;
}

const s = StyleSheet.create({
  frame: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', paddingTop: 6, paddingBottom: 4 },
  tabs: { flexGrow: 0, maxHeight: 64 },
  tabRow: { flexDirection: 'row', gap: 5, padding: 6 },
  tab: { minHeight: target, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10 },
  caption: { paddingHorizontal: 12, paddingVertical: 4 },
  switcher: { flexDirection: 'row', padding: 3, borderRadius: 12, marginVertical: 8, marginHorizontal: 8 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: target - 6, borderRadius: 9 },
  line: { flexDirection: 'row' },
  gutter: { width: 24, alignItems: 'center' },
  code: { paddingVertical: 2, fontSize: 13, lineHeight: 19 },
  source: { paddingHorizontal: 7 },
  open: { justifyContent: 'center', minHeight: target },
});
