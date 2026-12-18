import { scanFromURLAsync } from 'expo-camera';
import { File, Paths } from 'expo-file-system';
import { readPairingQR } from './pairing';

export async function pickPairingPhoto() {
  // Load on demand so an older development build can still open the camera.
  const { launchImageLibraryAsync } = await import('expo-image-picker');
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (result.canceled) return;
  const uri = result.assets[0]?.uri;
  if (!uri) throw new Error('Missing picker image');
  try {
    return readPairingQR(await scanFromURLAsync(uri, ['qr']));
  } finally {
    // The picker creates a temporary copy. Never remove the source in Photos.
    if (uri.startsWith(Paths.cache.uri.replace(/\/$/, '') + '/')) {
      try { new File(uri).delete(); } catch { /* The OS also purges its cache. */ }
    }
  }
}
