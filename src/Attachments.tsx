import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FloatingMenu, Icon, shared, target, useUI } from './chrome';
import { Glass } from './Glass';
import { validFiles, type DraftFile } from './state';

type Source = 'camera' | 'photos' | 'files';

async function pick(source: Source): Promise<DraftFile | undefined> {
  if (source === 'files') {
    const result = await File.pickFileAsync({});
    if (result.canceled) return;
    const file = result.result;
    return { uri: file.uri, name: file.name, type: file.type || 'application/octet-stream', size: file.size };
  }
  const picker = await import('expo-image-picker');
  if (source === 'camera' && !(await picker.requestCameraPermissionsAsync()).granted) throw new Error('Camera unavailable');
  const launch = source === 'camera' ? picker.launchCameraAsync : picker.launchImageLibraryAsync;
  const result = await launch({ mediaTypes: ['images'], quality: 0.85 });
  if (result.canceled) return;
  const asset = result.assets[0];
  if (!asset) return;
  const file = new File(asset.uri);
  return { uri: asset.uri, name: asset.fileName || file.name, type: asset.mimeType || file.type || 'image/jpeg', size: file.size };
}

type FilesProps = { files: DraftFile[]; change: (files: DraftFile[]) => void };

export function AttachmentMenu({ files, change, close, bottom, allowed }: FilesProps & {
  close: () => void; bottom: number; allowed: boolean;
}) {
  const { t, copy } = useUI();
  const { height } = useWindowDimensions();
  async function add(source: Source) {
    if (!allowed) return Alert.alert(copy.insert, copy.updateBuild);
    if (source !== 'files' && !requireOptionalNativeModule('ExponentImagePicker')) return Alert.alert(copy.updateBuild);
    try {
      const file = await pick(source);
      if (!file) return;
      const next = [...files, file];
      if (!validFiles(next)) return Alert.alert(copy.fileLimit);
      change(next);
    } catch { Alert.alert(source === 'camera' ? copy.cameraUnavailable : copy.pickFailed); }
  }
  return <FloatingMenu close={close}>{select =>
    <View pointerEvents="box-none" style={[shared.boundary, s.anchor, { paddingBottom: Math.min(bottom + 12, height * 0.42) }]}>
      <Glass radius={46} color={t.surface} material="menu" style={s.popup}>
        <ScrollView bounces={false} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
          {(['camera', 'photos', 'files'] as const).map(source =>
            <Pressable key={source} accessibilityRole="button" accessibilityLabel={copy[source]} testID={'attach-' + source}
              onPress={() => select(() => void add(source))}
              style={({ pressed }) => [shared.bar, s.row, pressed && { backgroundColor: t.tint }]}>
              <View style={[shared.center, s.circle, { backgroundColor: t.ink + '0B' }]}>
                <Icon name={source} size={20} color={t.ink} />
              </View>
              <Text style={[s.label, { color: t.ink }]}>{copy[source]}</Text>
            </Pressable>)}
        </ScrollView>
      </Glass>
    </View>}
  </FloatingMenu>;
}

export function AttachmentStrip({ files, change, sending }: FilesProps & { sending: boolean }) {
  const { t, copy } = useUI();
  return <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
    style={{ flexGrow: 0 }} contentContainerStyle={s.strip}>
    {files.map((file, i) => <View key={i} style={[shared.bar, s.chip, { backgroundColor: t.paper }]}>
      {file.type.startsWith('image/') ? <Image source={{ uri: file.uri }} style={s.thumb} /> : <Icon name="file" />}
      <Text style={[shared.meta, { color: t.ink, maxWidth: 142 }]} numberOfLines={1} ellipsizeMode="middle">{file.name}</Text>
      <Pressable disabled={sending} accessibilityRole="button" testID={'remove-file-' + i}
        accessibilityLabel={copy.removeFile + ', ' + file.name} style={({ pressed }) => [shared.center, s.remove, (pressed || sending) && shared.pressed]}
        onPress={() => change(files.filter((_, index) => index !== i))}>
        <Icon name="close" size={15} />
      </Pressable>
    </View>)}
  </ScrollView>;
}

const s = StyleSheet.create({
  anchor: { justifyContent: 'flex-end', paddingHorizontal: 26, paddingTop: 8 },
  popup: { width: 320, maxWidth: '100%', maxHeight: '100%', padding: 12, borderCurve: 'continuous',
    boxShadow: '0 10px 28px #0000001A, 0 0 0 0.5px #00000022' },
  row: { minHeight: 68, borderRadius: 34, paddingHorizontal: 16, gap: 16 },
  circle: { width: 44, height: 44, borderRadius: 22 },
  label: { fontSize: 19, lineHeight: 26, flexShrink: 1 },
  strip: { gap: 8, paddingHorizontal: 8, paddingTop: 6 },
  chip: { paddingLeft: 8, borderRadius: 14, gap: 6 },
  thumb: { width: 34, height: 34, borderRadius: 8 },
  remove: { height: target, width: 40 },
});
