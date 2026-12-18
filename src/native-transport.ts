import { requireOptionalNativeModule } from 'expo';
import { compatibleTransport } from './transport';

export const hostTransport = compatibleTransport(requireOptionalNativeModule('VeilHostTransport'));
