import { requireOptionalNativeModule, useEvent, useEventListener } from 'expo';
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, IconButton, shared, useUI } from './chrome';
import type { VideoPlayer } from 'expo-video';
import { mediaTime, type Media } from './markdownMedia';

type Reader = (item: string, path: string) => { uri: Promise<string>; release: () => void };
export const MediaReader = createContext<Reader | undefined>(undefined);

type Preview = { imageJpeg?: string; mobileMediaDurationMs?: string; mediaSize?: string };
type PreviewRead = (item: string, path: string) => Promise<Preview | undefined>;
export const PreviewReader = createContext<PreviewRead | undefined>(undefined);

// Wait until a card enters the viewport before doing work on the Mac.
// Older native shells without the observer can still open media on demand.
function useVisible() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(ref.current as unknown as Element);
    return () => observer.disconnect();
  }, []);
  return { ref, visible };
}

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
export function FullImage({ item, thumbnail, uri, title, close }: {
  item: string; thumbnail?: string; uri?: string; title?: string; close: () => void;
}) {
  const { t, copy } = useUI();
  const file = useMediaFile(item, '', !uri);
  const original = uri || file.uri;
  const [loaded, setLoaded] = useState<string>();
  return <Modal visible animationType="fade" onRequestClose={close}>
    <SafeAreaView style={[shared.flex, { backgroundColor: t.canvas }]} onAccessibilityEscape={close}>
      <View style={[shared.bar, s.close]}>
        <Text style={[shared.flex, shared.meta, { color: t.ink }]} numberOfLines={1}>{title || copy.image}</Text>
        <IconButton name="close" label={copy.close} onPress={close} />
      </View>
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

// Native players live in separate rows. Starting one should silence the
// previous one even when both controls are visible in the same reply.
let playing: VideoPlayer | undefined;

function AudioControls({ player, title }: { player: VideoPlayer; title: string }) {
  const { copy, t } = useUI();
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate');
  const [width, setWidth] = useState(0);
  const duration = Number.isFinite(player.duration) ? player.duration : 0;
  const elapsed = time?.currentTime || 0;
  const ended = !isPlaying && duration > 0 && elapsed >= duration - 0.1;
  const progress = duration > 0 ? Math.min(1, elapsed / duration) : 0;
  return <View style={[shared.bar, s.audio, { backgroundColor: t.shell, borderColor: t.line }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? copy.pause : copy.play}
      hitSlop={6} style={({ pressed }) => [shared.center, s.disc, { backgroundColor: t.action }, pressed && shared.pressed]} onPress={() => {
        if (isPlaying) player.pause();
        else if (ended) player.replay();
        else player.play();
      }}>
      <Icon name={isPlaying ? 'pauseFill' : ended ? 'retry' : 'playFill'} size={17} color={t.actionInk} />
    </Pressable>
    <View style={shared.flex}>
      <View style={shared.bar}>
        <Text style={[shared.meta, shared.flex, s.title, { color: t.ink }]} numberOfLines={1}>{title}</Text>
        <Text style={[shared.small, s.time, { color: t.secondary }]}>
          {mediaTime(ended ? Math.round(duration) : elapsed)} / {mediaTime(Math.round(duration))}
        </Text>
      </View>
      <Pressable accessibilityRole="adjustable" accessibilityLabel={title}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => player.seekBy(e.nativeEvent.actionName === 'increment' ? 5 : -5)}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        onPress={e => { if (width && duration) player.currentTime = Math.min(1, Math.max(0, e.nativeEvent.locationX / width)) * duration; }}
        style={s.scrub} hitSlop={5}>
        <View pointerEvents="none" style={[s.track, { backgroundColor: t.line }]}>
          <View style={[s.track, { width: `${progress * 100}%`, backgroundColor: t.disclosure }]} />
          <View style={[s.thumb, { left: `${progress * 100}%`, backgroundColor: t.disclosure }]} />
        </View>
      </Pressable>
    </View>
  </View>;
}

function Player({ uri, audio, fail }: { uri: string; audio?: string; fail: () => void }) {
  const { useVideoPlayer, VideoView } = require('expo-video') as typeof import('expo-video');
  const player = useVideoPlayer(uri, instance => {
    if (audio) instance.timeUpdateEventInterval = 0.25;
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (isPlaying) {
      if (playing && playing !== player) playing.pause();
      playing = player;
    } else if (playing === player) playing = undefined;
  });
  useEffect(() => {
    player.play();
    return () => { if (playing === player) playing = undefined; };
  }, [player]);
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => { if (status === 'error') fail(); }, [status, fail]);
  if (audio) return <AudioControls player={player} title={audio} />;
  return <View style={s.video}>
    <VideoView player={player} nativeControls contentFit="contain" style={StyleSheet.absoluteFill} />
    {status === 'loading' && <ActivityIndicator pointerEvents="none" color="white" />}
  </View>;
}

export function MessageMedia({ item, media, pending }: { item: string; media: Media; pending: boolean }) {
  const { ref, visible } = useVisible();
  const read = useContext(PreviewReader);
  const { t, copy } = useUI();
  const { target, kind, label, remote } = media;
  const [requested, setRequested] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [ratio, setRatio] = useState(16 / 9);
  const [full, setFull] = useState(false);
  const file = useMediaFile(item, target, !pending && !remote && (kind === 'image' ? visible : requested));
  const title = label || copy[kind];
  const uri = remote && requested ? target : file.uri;
  useEffect(() => {
    setPreview(undefined);
    if (!visible || remote || pending || !read || kind === 'image') return;
    let current = true;
    void read(item, target).then(result => { if (current) setPreview(result); }).catch(() => {});
    return () => { current = false; };
  }, [visible, remote, pending, read, kind, item, target]);
  useEffect(() => {
    if (!file.allowed) { setRequested(false); setFull(false); }
  }, [file.allowed]);
  const duration = Number(preview?.mobileMediaDurationMs);
  const size = Number(preview?.mediaSize);
  const subtitle = remote ? copy.loadMedia + ' · ' + new URL(target).hostname :
    [copy[kind], size > 0 && (size >= 1048576 ? (size / 1048576).toFixed(1) + ' MB' : Math.ceil(size / 1024) + ' KB')]
      .filter(Boolean).join(' · ');
  const loading = requested && !uri;
  function content() {
    if (pending) return <Text style={[shared.meta, { color: t.secondary }]}>{title}</Text>;
    if (!remote && !file.allowed) return <ErrorRow label={title + ' · ' + copy.mediaFailed} />;
    if (file.failed) return <ErrorRow label={title + ' · ' + copy.mediaFailed} retry={file.retry} />;
    if (uri && kind !== 'image') return requireOptionalNativeModule('ExpoVideo')
      ? <Player key={file.attempt} uri={uri} audio={kind === 'audio' ? title : undefined} fail={file.fail} />
      : <ErrorRow label={copy.updateBuild} />;
    if (kind === 'video' && !remote) return <Pressable accessibilityRole="button"
      accessibilityLabel={[copy.play, title, copy.video, duration && mediaTime(Math.round(duration / 1000))].filter(Boolean).join(', ')}
      testID="media-video" disabled={loading} onPress={() => setRequested(true)}
      style={({ pressed }) => [s.video, pressed && { opacity: 0.8 }]}>
      {preview?.imageJpeg && <Image source={{ uri: 'data:image/jpeg;base64,' + preview.imageJpeg }}
        style={StyleSheet.absoluteFill} resizeMode="contain" />}
      <View style={[shared.center, s.videoPlay]}>
        {loading ? <ActivityIndicator color="white" /> : <Icon name="playFill" color="white" size={21} />}
      </View>
      <View style={[shared.bar, s.caption]}>
        <Text style={[shared.meta, shared.flex, s.white]} numberOfLines={1}>{title}</Text>
        {duration > 0 && <Text style={[shared.small, s.white, s.time]}>{mediaTime(Math.round(duration / 1000))}</Text>}
      </View>
    </Pressable>;
    if (!uri && (remote || kind === 'audio')) return <Pressable accessibilityRole="button" testID={'media-' + kind}
      disabled={loading} onPress={() => setRequested(true)}
      style={({ pressed }) => [shared.bar, s.audio, { borderColor: t.line, backgroundColor: t.shell, opacity: pressed ? 0.65 : 1 }]}>
      <View style={[shared.center, s.disc, { backgroundColor: t.action }]}>
        {loading ? <ActivityIndicator color={t.actionInk} /> :
          <Icon name={kind === 'image' ? 'photo' : 'playFill'} color={t.actionInk} size={17} />}
      </View>
      <View style={shared.flex}>
        <Text style={[shared.meta, s.title, { color: t.ink }]} numberOfLines={1}>{title}</Text>
        <Text style={[shared.small, { color: t.secondary }]} numberOfLines={1}>{loading ? copy.loading : subtitle}</Text>
      </View>
      {kind === 'audio' && <Icon name="waveform" color={t.secondary} size={16} />}
      {duration > 0 && <Text style={[shared.small, s.time, { color: t.secondary }]}>{mediaTime(Math.round(duration / 1000))}</Text>}
    </Pressable>;
    if (!uri) return <View style={[shared.center, s.picture, { aspectRatio: ratio, backgroundColor: t.shell }]}>
      <ActivityIndicator color={t.secondary} />
    </View>;
    return <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={title} testID="media-image" onPress={() => setFull(true)}
        style={({ pressed }) => pressed && { opacity: 0.8 }}>
        <Image key={file.attempt} source={{ uri }}
          style={[s.picture, { aspectRatio: ratio, backgroundColor: t.shell }]} resizeMode="contain"
          onLoad={({ nativeEvent: { source } }) => {
            // Keep the reserved height for wide images. Give portrait screenshots
            // enough space to read, without allowing them to fill several screens.
            if (source.width > 0 && source.height > 0) setRatio(Math.min(16 / 9, Math.max(0.5, source.width / source.height)));
          }} onError={file.fail} />
        <View style={[s.expand, shared.center]}><Icon name="expandMedia" size={14} color="white" /></View>
      </Pressable>
      {full && <FullImage item={item} uri={uri} title={title} close={() => setFull(false)} />}
    </>;
  }
  return <View ref={ref} collapsable={false}>{content()}</View>;
}

const s = StyleSheet.create({
  title: { fontWeight: '600' },
  picture: { width: '100%', borderRadius: 14 },
  expand: { position: 'absolute', right: 8, bottom: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: '#0008' },
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden',
    backgroundColor: '#19191B', alignItems: 'center', justifyContent: 'center' },
  videoPlay: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#0009', borderWidth: 1, borderColor: '#FFF6' },
  caption: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: '#0009' },
  white: { color: '#FFF', fontWeight: '500' },
  disc: { width: 44, height: 44, borderRadius: 22 },
  audio: { minHeight: 76, paddingHorizontal: 13, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth },
  time: { fontVariant: ['tabular-nums'] },
  scrub: { paddingVertical: 12 },
  track: { height: 4, borderRadius: 2 },
  thumb: { position: 'absolute', width: 10, height: 10, top: -3, marginLeft: -5, borderRadius: 5 },
  close: { marginLeft: 20, marginRight: 10 },
  zoom: { width: '100%', height: '100%' },
  note: { minHeight: 44, paddingHorizontal: 12 },
});
