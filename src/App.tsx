import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useLocales } from 'expo-localization';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useReducer, useState } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Appearance } from './chrome';
import { Connect } from './Connect';
import { Conversation } from './Conversation';
import { Hosts, Threads } from './Library';
import { strings } from './copy';
import { hostTransport } from './native-transport';
import type { ReadingPosition } from './timeline';
import { SessionContext, type Routes } from './session';
import { type Drafts, updateDrafts } from './state';
import { theme } from './theme';
import type { ModelRoute, PairedHost, VeilHostTransport } from './transport';

const Stack = createNativeStackNavigator<Routes>();

export function App() {
  return <VeilMobile transport={hostTransport} />;
}

export function VeilMobile({ transport }: { transport: VeilHostTransport | null }) {
  const scheme = useColorScheme();
  const t = theme(scheme);
  const copy = strings(useLocales()[0]?.languageCode ?? null);
  const appearance = useMemo(() => ({ t, copy }), [t, copy]);
  const [hosts, setHosts] = useState<PairedHost[]>([]);
  const [drafts, dispatch] = useReducer(updateDrafts, new Map() as Drafts);
  const [lastModels] = useState(() => new Map<string, ModelRoute>());
  const [positions] = useState(() => new Map<string, ReadingPosition>());
  const session = useMemo(() => ({ hosts, setHosts, transport, drafts, dispatch, lastModels, positions }),
    [hosts, transport, drafts, lastModels, positions]);
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = useMemo(() => ({
    ...base, colors: { ...base.colors, background: t.canvas, card: t.canvas, text: t.ink, primary: t.accent },
  }), [base, t]);

  return <SafeAreaProvider>
    <Appearance.Provider value={appearance}>
      <SessionContext.Provider value={session}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <NavigationContainer theme={navTheme}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Hosts" component={Hosts} />
            <Stack.Screen name="Connect" component={Connect} />
            <Stack.Screen name="Threads" component={Threads} />
            <Stack.Screen name="Conversation" component={Conversation} />
          </Stack.Navigator>
        </NavigationContainer>
      </SessionContext.Provider>
    </Appearance.Provider>
  </SafeAreaProvider>;
}
