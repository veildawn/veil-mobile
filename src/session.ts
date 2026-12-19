import { createContext, useContext, type Dispatch, type SetStateAction } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ReadingPosition } from './timeline';
import type { Drafts, updateDrafts } from './state';
import type { ModelRoute, PairedHost, VeilHostTransport, VeilThread } from './transport';

export type Routes = {
  Hosts: undefined;
  Connect: { host?: PairedHost };
  Threads: { host: PairedHost };
  Conversation: { host: PairedHost; thread: VeilThread };
};
export type Page<Name extends keyof Routes> = NativeStackScreenProps<Routes, Name>;

type Session = {
  positions: Map<string, ReadingPosition>;
  hosts: PairedHost[];
  setHosts: Dispatch<SetStateAction<PairedHost[]>>;
  transport: VeilHostTransport | null;
  lastModels: Map<string, ModelRoute>;
  drafts: Drafts;
  dispatch: Dispatch<Parameters<typeof updateDrafts>[1]>;
};

export const SessionContext = createContext<Session | null>(null);
export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('Missing Veil session');
  return session;
}
