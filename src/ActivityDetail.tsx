import { createContext, useContext, useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { IconButton, shared, useUI } from './chrome';
import { CopyButton } from './MessageAction';
import type { VeilMessage } from './transport';

type Detail = { command?: string; text?: string; truncated?: boolean; imageJpeg?: string };
type Reader = (item: string) => Promise<Detail>;
export const DetailReader = createContext<Reader | undefined>(undefined);

// Mount only under an open disclosure. Discard late reads on close, loss of
// access, or a status change. Completed commands replace their live snapshot.
function useDetail(read: Reader, message: VeilMessage) {
  const [data, setData] = useState<Detail>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const running = message.item?.status === 'ITEM_STATUS_IN_PROGRESS';
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const next = await read(message.id);
        if (cancelled) return;
        setData(next);
        if (running) timer = setTimeout(update, 2000);
      } catch {
        if (!cancelled) {
          setData(undefined);
          setFailed(true);
        }
      }
    }
    setFailed(false);
    void update();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [read, message.id, running, attempt]);
  return { data, failed, retry: () => setAttempt(n => n + 1) };
}

function LoadState({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { t, copy } = useUI();
  return failed ? <View style={shared.bar}>
    <Text style={[shared.small, { color: t.danger, flexShrink: 1 }]}>{copy.detailFailed}</Text>
    <IconButton name="retry" label={copy.retry} color={t.secondary} size={17} onPress={retry} />
  </View> : <ActivityIndicator size="small" color={t.secondary} style={s.loading} />;
}

function ShellOutput({ data }: { data: Detail }) {
  const { t, copy } = useUI();
  const [wrap, setWrap] = useState(true);
  const text = <Text selectable style={[shared.mono, s.code, { color: t.secondary }]}>{data.text || copy.noOutput}</Text>;
  return <>
    <View style={[s.bar, s.separator, { borderColor: t.line }]}>
      <Text style={[shared.small, shared.flex, { color: t.secondary }]}>{copy.output}</Text>
      {!!data.text && <>
        <IconButton name={wrap ? 'unwrap' : 'wrap'} label={wrap ? copy.unwrap : copy.wrap} size={19}
          testID="toggle-output-wrap" color={t.secondary} onPress={() => setWrap(value => !value)} />
        <CopyButton standalone label={copy.copyOutput} text={data.text} />
      </>}
    </View>
    {data.truncated && <Text style={[shared.small, { color: t.warning }]}>{copy.outputCut}</Text>}
    <ScrollView nestedScrollEnabled style={s.output} bounces={false}>
      {wrap ? text : <ScrollView horizontal>{text}</ScrollView>}
    </ScrollView>
  </>;
}

function CommandCard({ message, data, loading }: {
  message: VeilMessage; data?: Detail; loading?: React.ReactNode;
}) {
  const { t, copy } = useUI();
  const item = message.item, exit = item?.command?.exitCode;
  const command = data?.command || item?.command?.command;
  const status = item?.status;
  const result = status === 'ITEM_STATUS_DECLINED' ? copy.declined : status === 'ITEM_STATUS_INTERRUPTED' ? copy.interrupted :
    status === 'ITEM_STATUS_IN_PROGRESS' ? copy.running : status === 'ITEM_STATUS_FAILED' || (exit != null && exit !== 0) ?
      copy.commandFailed : status === 'ITEM_STATUS_COMPLETED' || exit === 0 ? copy.success : '';
  return <View testID={'shell-' + message.id} style={[s.card, { backgroundColor: t.shell, borderColor: t.tint }]}>
    <View style={s.bar}>
      <Text style={[shared.small, shared.flex, s.title, { color: t.secondary }]}>Shell</Text>
      {!!command && <CopyButton standalone label={copy.copyCommand} text={command} />}
    </View>
    {!!command && <Text selectable style={[shared.mono, s.code, { color: t.ink }]}>{'$ ' + command}</Text>}
    {data ? <ShellOutput data={data} /> : loading}
    {!!result && <Text style={[s.result, { color: result === copy.commandFailed ? t.danger : t.secondary }]}>
      {exit != null && exit !== 0 ? copy.exit + ' ' + exit + ' · ' : ''}{result}
    </Text>}
  </View>;
}

function AuthorizedCommand({ message, read }: { message: VeilMessage; read: Reader }) {
  const state = useDetail(read, message);
  return <CommandCard message={message} data={state.data} loading={<LoadState {...state} />} />;
}

function ImagePreview({ message, read }: { message: VeilMessage; read: Reader }) {
  const { copy, t } = useUI();
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState(36);
  const state = useDetail(read, message);
  if (!state.data) return <LoadState {...state} />;
  if (!state.data.imageJpeg) return <Text style={[shared.small, { color: t.secondary }]}>{copy.missingImage}</Text>;
  const source = { uri: 'data:image/jpeg;base64,' + state.data.imageJpeg };
  return <>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={copy.image} onPress={() => setFull(true)}
      testID={'preview-' + message.id} style={({ pressed }) => [s.thumb, pressed && { opacity: 0.6 }]}>
      <Image source={source} resizeMode="contain" style={[s.picture, { width }]}
        onLoad={({ nativeEvent: { source } }) => {
          if (source.height > 0) setWidth(Math.min(128, Math.max(36, Math.round(78 * source.width / source.height))));
        }} />
    </Pressable>
    {full && <Modal visible animationType="fade" onRequestClose={() => setFull(false)}>
      <SafeAreaView style={[shared.flex, { backgroundColor: t.canvas }]} onAccessibilityEscape={() => setFull(false)}>
        <View style={s.close}><IconButton name="close" label={copy.close} onPress={() => setFull(false)} /></View>
        <ScrollView maximumZoomScale={5} minimumZoomScale={1} centerContent contentContainerStyle={s.zoom}>
          <Image source={source} style={shared.flex} resizeMode="contain" accessibilityLabel={copy.image} />
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}

export function CommandDetail({ message }: { message: VeilMessage }) {
  const { copy, t } = useUI();
  const read = useContext(DetailReader);
  return read ? <AuthorizedCommand message={message} read={read} /> :
    <CommandCard message={message} loading={<Text style={[shared.small, s.note, { color: t.secondary }]}>{copy.allowDetails}</Text>} />;
}

export function ViewedImages({ messages }: { messages: VeilMessage[] }) {
  const { copy, t } = useUI();
  const read = useContext(DetailReader);
  if (!read) return <Text style={[shared.small, { color: t.secondary }]}>{copy.allowDetails}</Text>;
  return <FlatList horizontal data={messages} keyExtractor={item => item.id} showsHorizontalScrollIndicator={false}
    style={{ flexGrow: 0 }} contentContainerStyle={s.images} initialNumToRender={5} maxToRenderPerBatch={4} windowSize={3}
    renderItem={({ item }) => <ImagePreview read={read} message={item} />} />;
}

const s = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 15, paddingTop: 4, paddingBottom: 12 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginRight: -11 },
  separator: { marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  code: { fontSize: 13, lineHeight: 18 },
  title: { fontWeight: '500' },
  output: { maxHeight: 340, flexGrow: 0 },
  result: { marginTop: 14, textAlign: 'right', fontSize: 12, lineHeight: 16 },
  note: { marginTop: 10 },
  loading: { marginVertical: 12, minWidth: 44 },
  images: { alignItems: 'center', gap: 6, minHeight: 78 },
  thumb: { minWidth: 44, height: 78, alignItems: 'center' },
  picture: { height: 78, borderRadius: 7 },
  close: { alignSelf: 'flex-end', marginHorizontal: 12 },
  zoom: { width: '100%', height: '100%' },
});
