import { requireOptionalNativeModule } from 'expo';
import { useCameraPermissions, scanFromURLAsync } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import {
  BackHandler, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, IconButton, InputSurface, shared, target, useUI } from './chrome';
import { maxPairingCharacters, pairingRoute, pairingScene, readPairingQR, readPairingText } from './pairing';
import { PairingArtwork } from './PairingArtwork';
import { PairingScanner } from './PairingScanner';
import { pickPairingPhoto } from './pairingPhoto';
import type { PairedHost, VeilHostTransport } from './transport';

type Source = 'camera' | 'photo' | 'manual';
type Notice = { text: string; kind: 'error' | 'info' };

export function PairingSheet({
  host, transport, close, paired,
}: {
  host?: PairedHost;
  transport: VeilHostTransport | null;
  close?: () => void;
  paired: (host: PairedHost) => void;
}) {
  const { t, copy } = useUI();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 650 || fontScale > 1.3;
  const [advanced, setAdvanced] = useState(false);
  const [address, setAddress] = useState('');
  const route = pairingRoute(address);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [scanning, setScanning] = useState<'camera' | 'unavailable' | null>(null);
  const [manual, setManual] = useState(false);
  const [opening, setOpening] = useState<Source>();
  const [busy, setBusy] = useState(false);
  const [fingerprint, setFingerprint] = useState<string | null>();
  const [fingerprintAttempt, retryFingerprint] = useState(0);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLock = useRef(true);
  const submitLock = useRef(false);
  const revision = useRef(0);

  useEffect(() => () => { revision.current++; scanLock.current = true; }, []);

  useEffect(() => {
    let active = true;
    setFingerprint(undefined);
    if (transport?.fingerprint) {
      void transport.fingerprint().then((value) => {
        if (active) setFingerprint(/^[0-9a-f]{10}$/.test(value) ? value : null);
      }).catch(() => { if (active) setFingerprint(null); });
    }
    return () => { active = false; };
  }, [transport, fingerprintAttempt]);

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!manual && !scanning && !busy) return false;
      requestClose();
      return true;
    });
    return () => handler.remove();
  }, [manual, scanning, busy]);

  async function paste() {
    const attempt = revision.current;
    try {
      const pasted = await Clipboard.getStringAsync();
      if (attempt !== revision.current) return;
      if (!pasted) {
        setNotice({ text: copy.clipboardEmpty, kind: 'error' });
      } else {
        setText(pasted.slice(0, maxPairingCharacters + 1));
        setNotice(undefined);
      }
    } catch {
      if (attempt === revision.current) setNotice({ text: copy.clipboardEmpty, kind: 'error' });
    }
  }

  function cameraUnavailable() {
    scanLock.current = true;
    setScanning('unavailable');
    setNotice(undefined);
  }

  function acceptScan(result: ReturnType<typeof readPairingQR>) {
    if (result.error) {
      if (scanning === 'camera') scanLock.current = false;
      const text = copy[result.error];
      setNotice(current => current?.text === text ? current : { text, kind: 'error' });
      return;
    }
    scanLock.current = true;
    setScanning(null);
    void submit(result.code);
  }

  async function begin(source: Source) {
    if (opening || submitLock.current) return;
    Keyboard.dismiss();
    scanLock.current = true;
    const attempt = ++revision.current;
    setOpening(source);
    setNotice(undefined);
    try {
      if (transport?.contractVersion === 2 && route.mode !== 'automatic') {
        const valid = await transport.validAddress(route.mode, route.address);
        if (attempt !== revision.current) return;
        if (!valid) {
          setScanning(null);
          setNotice({ text: route.mode === 'direct' ? copy.invalidDirect : copy.invalidRelay, kind: 'error' });
          setAdvanced(true);
          return;
        }
      }
      if (source === 'photo') {
        if (!requireOptionalNativeModule('ExponentImagePicker')) {
          setScanning(null);
          setNotice({ text: copy.updateBuild, kind: 'error' });
          return;
        }
        const result = await pickPairingPhoto();
        if (attempt !== revision.current) return;
        if (result) acceptScan(result);
        else if (scanning === 'camera') scanLock.current = false;
        return;
      }
      if (source === 'manual') {
        setScanning(null);
        setManual(true);
        return;
      }
      if (__DEV__ && Platform.OS === 'ios') {
        // QA build only. Still exercise Expo's actual iOS image decoder and the
        // exact same one-shot event handler as the live camera.
        const fixture = requireOptionalNativeModule<{ simulatorQR?: string }>('VeilHostTransport')?.simulatorQR;
        if (fixture?.startsWith('file:///')) {
          const results = await scanFromURLAsync(fixture, ['qr']);
          if (attempt !== revision.current) return;
          acceptScan(readPairingQR(results));
          return;
        }
      }
      const authorized = permission?.granted ||
        (permission?.canAskAgain !== false && (await requestPermission()).granted);
      if (attempt !== revision.current) return;
      if (!authorized) return cameraUnavailable();
      scanLock.current = false;
      setScanning('camera');
    } catch {
      if (attempt !== revision.current) return;
      if (source === 'photo') {
        if (scanning === 'camera') scanLock.current = false;
        setNotice({ text: copy.photoFailed, kind: 'error' });
      } else cameraUnavailable();
    } finally {
      if (attempt === revision.current) setOpening(undefined);
    }
  }

  async function submit(value: string = text) {
    if (submitLock.current) return;
    Keyboard.dismiss();
    const parsed = readPairingText(value);
    if (!parsed.ok) {
      setNotice({ text: parsed.reason === 'empty' ? copy.codeEmpty : copy.codeInvalid, kind: 'error' });
      return;
    }
    if (!transport) {
      setNotice({ text: copy.codeRecognized, kind: 'info' });
      return;
    }

    if (transport.contractVersion !== 2) {
      setNotice({ text: copy.updateBuild, kind: 'error' });
      return;
    }
    submitLock.current = true;
    setOpening(undefined);
    setText('');
    setBusy(true);
    setNotice(undefined);
    const attempt = ++revision.current;
    try {
      const result = await transport.pairConfigured(parsed.code, route.mode, route.address, host?.id ?? null);
      if (attempt !== revision.current) return;
      if ('mismatch' in result) {
        setNotice({ text: copy.routeMismatch, kind: 'error' });
      } else {
        paired(result);
      }
    } catch {
      if (attempt === revision.current) setNotice({ text: copy.pairFailed, kind: 'error' });
    } finally {
      if (attempt === revision.current) {
        submitLock.current = false;
        setBusy(false);
      }
    }
  }

  function requestClose() {
    scanLock.current = true;
    if (!busy) {
      revision.current++;
      setOpening(undefined);
    }
    if (scanning) {
      setNotice(undefined);
      setScanning(null);
    } else if (manual && !busy) {
      setText('');
      setManual(false);
      setNotice(undefined);
    } else if (!busy) {
      close?.();
    }
  }

  if (scanning) return <PairingScanner opening={!!opening} cameraAvailable={scanning === 'camera'}
    notice={notice?.text ?? (scanning === 'unavailable' ? copy.cameraDenied : undefined)} close={requestClose}
    photo={() => void begin('photo')} manual={() => void begin('manual')}
    unavailable={() => { if (!scanLock.current) cameraUnavailable(); }}
    scanned={data => {
      if (!scanLock.current && !submitLock.current) acceptScan(readPairingQR([{ data }]));
    }} />;

  const approval = !transport?.fingerprint ? copy.fingerprintUnavailable :
    fingerprint ? copy.approve : fingerprint === null ? copy.fingerprintFailed : copy.fingerprintPending;
  const scene = pairingScene({ busy, fingerprint: transport?.fingerprint ? fingerprint : null,
    manual, advanced, notice: notice?.kind });
  const approvalTitle = scene === 'problem' ? copy.checkFailed : scene === 'inspect' ? copy.readingFingerprint : copy.pairing;
  const title = busy ? approvalTitle : manual ? copy.manual :
    host?.name ?? (transport ? copy.pairingTitle : copy.previewAction);
  const help = busy ? approval : manual ? copy.manualBody : host ? copy.changeAddress : copy.pairingBody;
  const entry = !busy && !manual;
  const roomy = busy || (entry && !advanced);
  const artSize = scene === 'scan' ? Math.min(compact ? 90 : 136, (width - 48) / 1.5) :
    compact ? 60 : roomy ? 104 : 80;
  return <SafeAreaView style={[shared.flex, { backgroundColor: t.canvas }]} onAccessibilityEscape={requestClose}>
    <KeyboardAvoidingView style={shared.flex} behavior={Platform.OS === 'android' ? 'height' : undefined}>
      {!busy && <View style={s.top}>
        {manual || close ?
          <IconButton name="back" label={copy.back} raised testID="pairing-close"
            size={16} strong onPress={requestClose} /> :
          <View style={s.brand}>
            <Image source={require('../assets/Veil.png')} style={s.logo} accessible={false} />
            <Text style={[s.wordmark, { color: t.ink }]}>{copy.brand}</Text>
          </View>}
      </View>}
      <ScrollView key={busy ? 'approval' : manual ? 'manual' : 'entry'}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.container, roomy && s.distributed]}>
        <View style={[s.intro, roomy && s.hero, entry && roomy && s.entry]}>
          <PairingArtwork scene={scene} size={artSize} />
          <Text accessibilityRole="header" accessibilityLiveRegion="polite"
            style={[s.title, { color: t.ink }]}>{title}</Text>
          {busy && fingerprint && <View style={[s.fingerprint, { backgroundColor: t.paper }]} accessible
            accessibilityLabel={copy.compareFingerprint + ', ' + fingerprint.split('').join(' ')}>
            <Text style={[shared.meta, s.centerText, { color: t.secondary }]}>{copy.compareFingerprint}</Text>
            <Text selectable numberOfLines={1} adjustsFontSizeToFit
              style={[shared.mono, s.fingerprintValue, { color: t.ink }]}>{fingerprint}</Text>
          </View>}
          <Text style={[s.help, s.centerText, { color: t.secondary }]}>{help}</Text>
          {busy && fingerprint === null && transport?.fingerprint && <View style={s.retry}>
            <Button secondary label={copy.retry} icon="refresh"
              onPress={() => { setFingerprint(undefined); retryFingerprint(n => n + 1); }} />
          </View>}
        </View>
        {manual && !busy && <InputSurface style={s.inputRow} fallback={{ borderWidth: StyleSheet.hairlineWidth, borderColor: t.line }}>
          <TextInput testID="pairing-code" accessibilityLabel={copy.pairingField}
            placeholder={copy.pairingField} placeholderTextColor={t.secondary} selectionColor={t.ink}
            style={[s.field, { color: t.ink }]} value={text} editable={!opening}
            onChangeText={next => { setText(next); setNotice(undefined); }}
            autoCorrect={false} autoCapitalize="none" autoComplete="off" secureTextEntry
            returnKeyType="done" onSubmitEditing={() => void submit()}
            maxLength={maxPairingCharacters + 1} />
          <Pressable accessibilityRole="button" style={({ pressed }) => [s.touch, pressed && { opacity: 0.5 }]}
            disabled={!!opening} onPress={() => void paste()}>
            <Text style={[shared.meta, { color: t.ink, fontWeight: '600' }]}>{copy.paste}</Text>
          </Pressable>
        </InputSurface>}
        {notice && <Text accessibilityLiveRegion="polite" testID="pairing-notice"
          style={[shared.meta, s.centerText, { color: notice.kind === 'error' ? t.danger : t.secondary }]}>
          {notice.text}
        </Text>}
        {!busy && (manual ?
          <Button label={transport ? copy.pair : copy.checkCode} testID="pairing-submit"
            disabled={!!opening} onPress={() => void submit()} /> :
          <>
            <Button label={copy.scan} icon="qr" testID="pairing-scan" onPress={() => void begin('camera')}
              busy={opening === 'camera'} disabled={!!opening && opening !== 'camera'} />
            <Button secondary label={copy.manual} icon="keyboard" testID="pairing-manual"
              onPress={() => void begin('manual')} disabled={!!opening} />
            {transport?.contractVersion === 2 && <>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: advanced }}
                testID="advanced" disabled={!!opening} onPress={() => { Keyboard.dismiss(); setAdvanced(!advanced); setNotice(undefined); }}
                style={[s.touch, shared.bar, s.advanced]}>
                <Text style={[shared.meta, { color: t.secondary, flexShrink: 1 }]} numberOfLines={2}>
                  {address.trim() ? copy[route.mode] + ' · ' + address.trim() : copy.advanced}
                </Text>
                <Icon name={advanced ? 'up' : 'down'} size={11} color={t.secondary} />
              </Pressable>
              {advanced && <>
                <InputSurface style={s.addressRow}>
                  <TextInput testID="connection-address" accessibilityLabel={copy.address}
                    style={[s.field, s.override, { color: t.ink }]}
                    value={address} editable={!opening} onChangeText={value => { setAddress(value); setNotice(undefined); }}
                    autoCorrect={false} autoComplete="off" autoCapitalize="none" keyboardType="url"
                    placeholder={copy.fromCode} placeholderTextColor={t.secondary}
                    clearButtonMode="while-editing" returnKeyType="done" />
                </InputSurface>
                <Text style={[shared.meta, { color: t.secondary }]}>{copy.addressHelp}</Text>
              </>}
            </>}
          </>)}
        <View style={!busy && roomy && s.footer}>
          <View style={s.scope}>
            <Icon name="shield" size={14} color={t.secondary} />
            <Text style={[shared.small, { flexShrink: 1, color: t.secondary }]}>
              {transport ? copy.scope : copy.transportDetail}
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  top: { minHeight: 58, paddingHorizontal: 17, alignItems: 'flex-start', justifyContent: 'center',
    width: '100%', maxWidth: 492, alignSelf: 'center' },
  brand: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingLeft: 6 },
  logo: { width: 23, height: 23, borderRadius: 6 },
  wordmark: { fontSize: 20, fontWeight: '700', letterSpacing: -0.7 },
  distributed: { flexGrow: 1 },
  hero: { flexGrow: 1, justifyContent: 'center' },
  entry: { justifyContent: 'flex-end', paddingBottom: 12 },
  advanced: { alignSelf: 'center' },
  footer: { flexGrow: 1, paddingTop: 12, justifyContent: 'flex-end' },
  addressRow: { borderRadius: 16, justifyContent: 'center' },
  override: { paddingHorizontal: 16, paddingVertical: 12, flex: 0 },
  container: { width: '100%', maxWidth: 492, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 24, gap: 12 },
  intro: { alignItems: 'center', gap: 9, marginTop: 14, marginBottom: 16 },
  title: { fontSize: 23, fontWeight: '600', letterSpacing: -0.45, textAlign: 'center', marginTop: 5 },
  help: { fontSize: 15, lineHeight: 22 },
  centerText: { textAlign: 'center' },
  touch: { minHeight: target, minWidth: target, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 4 },
  field: { flex: 1, minHeight: 48, fontSize: 16, paddingHorizontal: 10 },
  retry: { alignSelf: 'stretch', marginTop: 16 },
  fingerprint: { width: '100%', maxWidth: 268, marginVertical: 10, borderRadius: 15, padding: 15, gap: 4 },
  fingerprintValue: { fontSize: 23, letterSpacing: 1.8, fontWeight: '600', textAlign: 'center' },
  scope: { flexDirection: 'row', gap: 7, justifyContent: 'center', paddingHorizontal: 4, marginTop: 6 },
});
