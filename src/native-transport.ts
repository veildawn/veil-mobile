import { requireOptionalNativeModule } from 'expo';
import { currentTransport } from './transport';

export const hostTransport = currentTransport(requireOptionalNativeModule('VeilHostTransport'));
