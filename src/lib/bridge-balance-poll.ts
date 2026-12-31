// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import type { NetworkKey } from '@/lib/networks'
import { withNetworkQuery } from '@/lib/network-query'

/** Read one Falcon balance quietly, without putting the bridge card into its loading state. */
export async function fetchBridgeFalconBalance(
  account: string,
  networkKey: NetworkKey,
  currency: 'ETH' | 'USDC' | 'BASE_ETH' | 'BASE_USDC',
): Promise<number | null> {
  try {
    const res = await fetch(withNetworkQuery(`/api/wallet/assets?address=${encodeURIComponent(account)}`, networkKey), { cache: 'no-store' })
    if (!res.ok) return null
    const data = (await res.json()) as { assets?: { tokens?: Array<{ currency?: string; balance?: number }> } }
    if (!data.assets) return null
    const token = (data.assets.tokens ?? []).find((t) => t.currency === currency)
    return token ? Number(token.balance ?? 0) : 0
  } catch {
    return null
  }
}

/** Delays between checks: frequent while a Falcon block is expected, slower while a deposit waits to mint. */
export function bridgePollDelay(direction: 'deposit' | 'withdraw', elapsedMs: number): number | null {
  if (direction === 'withdraw') {
    if (elapsedMs >= 120_000) return null
    return elapsedMs < 60_000 ? 3_000 : 10_000
  }
  if (elapsedMs >= 20 * 60_000) return null
  if (elapsedMs < 60_000) return 5_000
  if (elapsedMs < 5 * 60_000) return 15_000
  return 30_000
}

/**
 * Falcon includes submitted transactions in a later block, and deposits are minted later still.
 * Watch quietly for the Falcon balance to change, then refresh the bridge card.
 */
export function pollBridgeFalconBalance(opts: {
  direction: 'deposit' | 'withdraw'
  before: number
  read: () => Promise<number | null>
  onChange: () => void
}): () => void {
  const started = Date.now()
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    if (stopped) return
    const delay = bridgePollDelay(opts.direction, Date.now() - started)
    if (delay == null) {
      opts.onChange()
      return
    }
    timer = setTimeout(async () => {
      if (stopped) return
      const value = await opts.read().catch(() => null)
      if (stopped) return
      if (value != null && value !== opts.before) {
        opts.onChange()
        stopped = true
        return
      }
      schedule()
    }, delay)
  }
  schedule()
  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
  }
}
