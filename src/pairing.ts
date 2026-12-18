export const maxPairingCharacters = 4096;
export type PairingCode = string & { readonly __pairingCode: unique symbol };
export type PairingValidation =
  | { ok: true; code: PairingCode }
  | { ok: false; reason: 'empty' | 'invalid' };

/** Bounds and normalizes input without guessing the host's wire format. */
export function readPairingText(input: string): PairingValidation {
  const trimmed = input.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };
  // Keep opaque codes byte-for-byte after trimming. Native pairing owns schema
  // parsing and authentication; this check never tells the user a host is valid.
  if (trimmed.length > maxPairingCharacters || /[\p{C}\p{Zl}\p{Zp}]/u.test(trimmed)) {
    return { ok: false, reason: 'invalid' };
  }
  return { ok: true, code: trimmed as PairingCode };
}

/** An empty override lets iroh use every route supplied by the Mac. */
export function pairingRoute(input: string) {
  const address = input.trim();
  const mode = !address ? 'automatic' : address.includes('://') ? 'relay' : 'direct';
  return { mode, address } as const;
}

/** Only an unambiguous Veil QR can start pairing. The native transport verifies its contents. */
export function readPairingQR(results: readonly { data?: string }[]) {
  const codes = new Set<string>();
  for (const { data } of results) {
    if (data && data.length <= maxPairingCharacters && /^veilpair1:[A-Za-z0-9_-]+$/.test(data)) {
      codes.add(data);
    }
  }
  if (codes.size > 1) return { error: 'multipleCodes' } as const;
  const [code] = codes;
  return code ? { code } as const : { error: 'missingCode' } as const;
}

export type PairingScene = 'scan' | 'code' | 'approval' | 'problem' | 'router' | 'inspect' | 'invitation';

export function pairingScene({ busy, fingerprint, manual, advanced, notice }: {
  busy: boolean; fingerprint: string | null | undefined; manual: boolean; advanced: boolean; notice?: 'error' | 'info';
}): PairingScene {
  // A fingerprint can arrive before submission. Only the pending request may display it.
  if (busy) return fingerprint === null ? 'problem' : fingerprint ? 'approval' : 'inspect';
  if (notice) return notice === 'error' ? 'problem' : 'invitation';
  if (manual) return 'code';
  return advanced ? 'router' : 'scan';
}
