import { requireOptionalNativeModule, useEvent } from 'expo';
import { createContext, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, IconButton, shared, useUI } from './chrome';
import type { VideoPlayer } from 'expo-video';
import type { Media } from './markdownMedia';

type Reader = (item: string, path: string) => { uri: Promise<string>; release: () => void };
export const MediaReader = createContext<Reader | undefined>(undefined);

function useMediaFile(item: string, path: string, enabled: boolean) {
  const read = useContext(MediaReader);
  const [attempt, setAttempt] = useState(0);
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setUri(undefined);
    setFailed(false);
    if (!read || !enabled) return;
    let active = true;
    const file = read(item, path);
    void file.uri.then(value => {
      if (active) setUri(value);
      else file.release();
    }, () => { if (active) setFailed(true); });
    return () => { active = false; file.release(); };
  }, [item, path, read, attempt, enabled]);
  return { allowed: !!read, uri: read && enabled ? uri : undefined, failed, attempt,
    fail: () => setFailed(true), retry: () => setAttempt(n => n + 1) };
}

function ErrorRow({ label, retry }: { label: string; retry?: () => void }) {
  const { t, copy } = useUI();
  return <View style={[shared.bar, s.note]}>
    <Text style={[shared.small, shared.flex, { color: t.secondary }]}>{label}</Text>
    {retry && <IconButton name="retry" label={copy.retry} onPress={retry} />}
  </View>;
}

// A tool thumbnail stays visible until the original has decoded. Markdown
// images already have the original file and reuse it without another read.
export function FullImage({ item, thumbnail, uri, close }: {
  item: string; thumbnail?: string; uri?: string; close: () => void;
}) {
  const { t, copy } = useUI();
  const file = useMediaFile(item, '', !uri);
  const original = uri || file.uri;
  const [loaded, setLoaded] = useState<string>();
  return <Modal visible animationType="fade" onRequestClose={close}>
    <SafeAreaView style={[shared.flex, { backgroundColor: t.canvas }]} onAccessibilityEscape={close}>
      <View style={s.close}><IconButton name="close" label={copy.close} onPress={close} /></View>
      <ScrollView style={shared.flex} maximumZoomScale={6} minimumZoomScale={1} centerContent contentContainerStyle={s.zoom}>
        <View style={shared.flex}>
          {thumbnail && (!original || original !== loaded) && <Image style={StyleSheet.absoluteFill}
            resizeMode="contain" source={{ uri: thumbnail }} />}
          {original && <Image key={original + file.attempt} style={StyleSheet.absoluteFill} resizeMode="contain"
            source={{ uri: original }} accessibilityLabel={copy.image} onLoad={() => setLoaded(original)} onError={file.fail} />}
        </View>
      </ScrollView>
      {!uri && !file.allowed ? <ErrorRow label={copy.mediaFailed} /> :
        file.failed ? <ErrorRow label={copy.missingImage} retry={file.retry} /> :
        (!original || original !== loaded) && <ActivityIndicator style={s.note} color={t.secondary} />}
    </SafeAreaView>
  </Modal>;
}

function timestamp(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function AudioControls({ player, title }: { player: VideoPlayer; title: string }) {
  const { copy, t } = useUI();
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate');
  const [width, setWidth] = useState(0);
  const duration = Number.isFinite(player.duration) ? player.duration : 0;
  const elapsed = time?.currentTime || 0;
  const progress = duration > 0 ? Math.min(1, elapsed / duration) : 0;
  return <View style={[shared.bar, s.audio, { backgroundColor: t.paper }]}>
    <IconButton name={isPlaying ? 'pause' : 'running'} size={28} color={t.disclosure} label={isPlaying ? copy.pause : copy.play}
      onPress={() => {
        if (isPlaying) player.pause();
        else if (duration && player.currentTime >= duration - 0.1) player.replay();
        else player.play();
      }} />
    <View style={shared.flex}>
      <View style={shared.bar}>
        <Text style={[shared.meta, shared.flex, { color: t.ink }]} numberOfLines={1}>{title}</Text>
        <Text style={[shared.small, s.time, { color: t.secondary }]}>{timestamp(elapsed)} / {timestamp(duration)}</Text>
      </View>
      <Pressable accessibilityRole="adjustable" accessibilityLabel={title}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => player.seekBy(e.nativeEvent.actionName === 'increment' ? 5 : -5)}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        onPress={e => { if (width && duration) player.currentTime = Math.min(1, Math.max(0, e.nativeEvent.locationX / width)) * duration; }}
        style={s.scrub}>
        <View pointerEvents="none" style={[s.track, { backgroundColor: t.line }]}>
          <View style={[s.track, { width: `${progress * 100}%`, backgroundColor: t.disclosure }]} />
        </View>
      </Pressable>
    </View>
  </View>;
}

function Player({ uri, audio, fail }: { uri: string; audio?: string; fail: () => void }) {
  // Existing development builds can still show images without ExpoVideo.
  const { useVideoPlayer, VideoView } = require('expo-video') as typeof import('expo-video');
  const player = useVideoPlayer(uri, instance => {
    if (audio) instance.timeUpdateEventInterval = 0.25;
    instance.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => { if (status === 'error') fail(); }, [status, fail]);
  if (audio) return <AudioControls player={player} title={audio} />;
  return <VideoView player={player} nativeControls contentFit="contain" style={s.video} />;
}

export function MessageMedia({ item, media, pending }: { item: string; media: Media; pending: boolean }) {
  const { t, copy } = useUI();
  const { target, kind, label, remote } = media;
  const [requested, setRequested] = useState(false);
  const [ratio, setRatio] = useState(1.6);
  const [full, setFull] = useState(false);
  const file = useMediaFile(item, target, !pending && !remote && (kind === 'image' || requested));
  const title = label || copy[kind];
  const uri = remote && requested ? target : file.uri;
  if (pending) return <Text style={[shared.meta, { color: t.secondary }]}>{title}</Text>;
  if (!remote && !file.allowed) return <ErrorRow label={title + ' · ' + copy.mediaFailed} />;
  if (file.failed) return <ErrorRow label={title + ' · ' + copy.mediaFailed} retry={file.retry} />;
  if (!requested && (remote || kind !== 'image')) {
    return <Pressable accessibilityRole="button" onPress={() => setRequested(true)}
      style={({ pressed }) => [shared.bar, s.load, { backgroundColor: t.paper, opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={kind === 'image' ? 'photo' : 'running'} color={t.disclosure} size={25} />
      <View style={shared.flex}>
        <Text style={[shared.meta, { color: t.ink }]} numberOfLines={2}>{title}</Text>
        <Text style={[shared.small, { color: t.secondary }]} numberOfLines={1}>
          {remote ? copy.loadMedia + ' · ' + new URL(target).hostname : copy[kind]}
        </Text>
      </View>
    </Pressable>;
  }
  if (!uri) return <ActivityIndicator style={s.note} color={t.secondary} />;
  if (kind !== 'image') return requireOptionalNativeModule('ExpoVideo')
    ? <Player key={file.attempt} uri={uri} audio={kind === 'audio' ? title : undefined} fail={file.fail} />
    : <ErrorRow label={copy.updateBuild} />;
  return <>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={title} onPress={() => setFull(true)}>
      <Image key={file.attempt} source={{ uri }} style={[s.picture, { aspectRatio: ratio }]} resizeMode="contain"
        onLoad={({ nativeEvent: { source } }) => {
          if (source.width > 0 && source.height > 0) setRatio(Math.max(0.5, source.width / source.height));
        }} onError={file.fail} />
    </Pressable>
    {full && <FullImage item={item} uri={uri} close={() => setFull(false)} />}
  </>;
}

const s = StyleSheet.create({
  load: { minHeight: 58, gap: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  picture: { width: '100%', borderRadius: 10 },
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: 10 },
  audio: { minHeight: 64, gap: 5, paddingLeft: 4, paddingRight: 14, paddingTop: 6, borderRadius: 12 },
  time: { fontVariant: ['tabular-nums'] },
  scrub: { paddingVertical: 10 },
  track: { height: 4, borderRadius: 2 },
  close: { alignSelf: 'flex-end', marginHorizontal: 12 },
  zoom: { width: '100%', height: '100%' },
  note: { minHeight: 44, paddingHorizontal: 12 },
});
