// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
/**
 * Public shape of an off-chain name record (GET /api/wallet/name and the
 * reserve / activate replies). Drops the stored Falcon public key, the
 * passkey credential hash and any off-chain multi-chain links: links are
 * served from on-chain `Account.external_addrs` only.
 */
export function publicNameView<T extends object>(view: T): Omit<T, 'publicKey' | 'credentialHash' | 'externalAddrs'> {
  const out = { ...view } as Record<string, unknown>
  delete out.publicKey
  delete out.credentialHash
  delete out.externalAddrs
  return out as Omit<T, 'publicKey' | 'credentialHash' | 'externalAddrs'>
}
