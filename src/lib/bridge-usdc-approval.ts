// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
// Public RPCs are load-balanced: a successful approval receipt can be followed
// by a read from a node that has not seen that approval yet.
type Sleep = (ms: number) => Promise<void>
const wait: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function isAllowanceError(e: unknown): boolean {
  const seen = new Set<unknown>()
  function scan(v: unknown, depth: number): boolean {
    if (v == null || depth > 4) return false
    if (typeof v === 'string') return /transfer amount exceeds allowance|insufficient allowance|allowance.*exceeded/i.test(v)
    if (typeof v !== 'object' || seen.has(v)) return false
    seen.add(v)
    const o = v as Record<string, unknown>
    return ['message', 'shortMessage', 'reason', 'info', 'error', 'cause'].some((k) => scan(o[k], depth + 1))
  }
  return scan(e, 0)
}

/** Only read-only checks are retried here. Never retry a submitted deposit. */
export async function prepareUsdcDeposit(opts: {
  amount: bigint
  readAllowance: () => Promise<bigint>
  estimateDeposit: () => Promise<bigint>
  onWait?: () => void
  sleep?: Sleep
}): Promise<bigint> {
  const sleep = opts.sleep ?? wait
  for (let i = 0; i < 10; i++) {
    if (i > 0) {
      opts.onWait?.()
      await sleep(Math.min(1000 + i * 500, 3000))
    }
    try {
      const allowance = await opts.readAllowance()
      if (allowance < opts.amount) continue
      return await opts.estimateDeposit()
    } catch (e) {
      if (!isAllowanceError(e)) throw e
    }
  }
  throw new Error('USDC approval has not become visible on the network yet. No deposit was sent. Please try again in a moment; you will not need to approve again.')
}
