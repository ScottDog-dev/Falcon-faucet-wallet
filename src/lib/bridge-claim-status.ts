// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import type { BaseSepoliaBridgeConfig, BaseClaimSummary } from '@/lib/base-bridge'

export type ClaimConfig = Pick<BaseSepoliaBridgeConfig, 'chain_id' | 'rpc_url' | 'vault'>
type Claim = Pick<BaseClaimSummary, 'noteId' | 'isRefund' | 'dest'>

const PAID_SELECTOR = '0xadd89bb2'
export const WITHDRAWAL_PAID_TOPIC = '0x4cd8ffac43545372d7651c7ffe1779636cfed6a5d8d17614cb8af3f95071c4d6'
export const DEPOSIT_REFUNDED_TOPIC = '0x44527eab0177e00cfbdd3951d58d057862da6641ab5c37fae99551daf1233068'
const HASH = /^0x[0-9a-fA-F]{64}$/

export function claimNote(n: string): string {
  const s = n.trim().toLowerCase()
  return s.startsWith('0x') ? s : '0x' + s
}
export function claimScope(cfg: ClaimConfig): string {
  return cfg.chain_id + '|' + cfg.vault.toLowerCase()
}
export function claimKey(cfg: ClaimConfig, note: string): string {
  return claimScope(cfg) + '|' + claimNote(note)
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error('Bridge RPC returned ' + res.status)
  const j = (await res.json()) as { result?: T; error?: unknown }
  if (j.error || j.result === undefined || j.result === null) throw new Error('Bridge RPC request failed')
  return j.result
}

/** The destination vault is the authoritative payout record on both Base and Ethereum. */
export async function checkClaimsPaid(cfg: ClaimConfig, claims: Claim[]): Promise<Record<string, boolean | null>> {
  const out: Record<string, boolean | null> = {}
  const queue = Array.from(new Set(claims.map((c) => claimNote(c.noteId))))
  let next = 0
  async function worker() {
    while (next < queue.length) {
      const n = queue[next++]
      try {
        if (!HASH.test(n)) throw new Error('Invalid note ID')
        const result = await rpc<string>(cfg.rpc_url, 'eth_call', [
          { to: cfg.vault, data: PAID_SELECTOR + n.slice(2) },
          'latest',
        ])
        if (!HASH.test(result)) throw new Error('Invalid payment status')
        const value = BigInt(result)
        out[claimKey(cfg, n)] = value === 1n ? true : value === 0n ? false : null
      } catch {
        out[claimKey(cfg, n)] = null
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, () => worker()))
  return out
}

const memory = new Map<string, string>()
const storageKey = (key: string) => 'falcon-bridge-claim-tx-v1|' + key

export function rememberClaimTx(cfg: ClaimConfig, note: string, tx: string): void {
  if (!HASH.test(tx) || !HASH.test(claimNote(note))) return
  const key = claimKey(cfg, note)
  memory.set(key, tx)
  try { localStorage.setItem(storageKey(key), tx) } catch { /* Cache is optional. */ }
}

export function cachedClaimTx(cfg: ClaimConfig, note: string): string | undefined {
  const key = claimKey(cfg, note)
  const m = memory.get(key)
  if (m) return m
  try {
    const s = localStorage.getItem(storageKey(key))
    if (s && HASH.test(s)) {
      memory.set(key, s)
      return s
    }
  } catch { /* Cache is optional. */ }
  return undefined
}

interface Log {
  address?: string
  topics?: (string | null)[]
  transactionHash?: string
  removed?: boolean
}

const inflight = new Map<string, Promise<void>>()

/** Find payout transactions without changing the authoritative paid status. */
export async function findClaimTransactions(cfg: ClaimConfig, claims: Claim[]): Promise<void> {
  const pending = claims.filter((c) => !cachedClaimTx(cfg, c.noteId))
  if (!pending.length) return
  const lock = claimScope(cfg) + '|' + pending.map((c) => claimNote(c.noteId) + ':' + Number(c.isRefund)).sort().join(',')
  const existing = inflight.get(lock)
  if (existing) return existing
  const work = lookup(cfg, pending).finally(() => inflight.delete(lock))
  inflight.set(lock, work)
  return work
}

async function lookup(cfg: ClaimConfig, claims: Claim[]): Promise<void> {
  const isBase = cfg.chain_id === 84532
  const logRpc = isBase ? 'https://base-sepolia-rpc.publicnode.com' : cfg.rpc_url
  const span = 10_000
  const missing = () => claims.filter((c) => !cachedClaimTx(cfg, c.noteId))

  for (const refund of [false, true]) {
    const group = () => missing().filter((c) => Boolean(c.isRefund) === refund)
    if (!group().length) continue
    const topic = refund ? DEPOSIT_REFUNDED_TOPIC : WITHDRAWAL_PAID_TOPIC
    const noteIndex = refund ? 2 : 1

    function accept(logs: Log[]) {
      for (const l of logs) {
        if (!l || l.removed || l.address?.toLowerCase() !== cfg.vault.toLowerCase()) continue
        if (l.topics?.[0]?.toLowerCase() !== topic || !l.transactionHash || !HASH.test(l.transactionHash)) continue
        const n = l.topics?.[noteIndex]?.toLowerCase()
        const c = claims.find((x) => Boolean(x.isRefund) === refund && claimNote(x.noteId) === n)
        if (c) rememberClaimTx(cfg, c.noteId, l.transactionHash)
      }
    }

    try {
      const latest = Number(BigInt(await rpc<string>(logRpc, 'eth_blockNumber', [])))
      let end = latest
      // Base blocks are frequent, so start with a wider range there.
      let width = isBase ? 49_999 : span
      for (let i = 0; i < 8 && end >= 0 && group().length; i++) {
        const start = Math.max(0, end - width + 1)
        const topics: (string | string[] | null)[] = [topic]
        const notes = group().map((c) => claimNote(c.noteId))
        if (refund) topics.push(null, notes)
        else topics.push(notes)
        try {
          const logs = await rpc<Log[]>(logRpc, 'eth_getLogs', [{
            address: cfg.vault,
            fromBlock: '0x' + start.toString(16),
            toBlock: '0x' + end.toString(16),
            topics,
          }])
          if (Array.isArray(logs)) accept(logs)
          end = start - 1
        } catch {
          if (width <= 1000) break
          width = Math.max(1000, Math.floor(width / 5))
        }
        // Older Base payouts are available from the indexed explorer.
        if (isBase) break
      }
    } catch { /* Fall back to the explorer below. */ }

    if (!group().length) continue
    const explorer = isBase ? 'https://base-sepolia.blockscout.com' : 'https://eth-sepolia.blockscout.com'
    // One indexed query per event type covers all remaining notes. Narrow by the
    // indexed topic when only one note remains.
    try {
      const qs = new URLSearchParams({
        module: 'logs',
        action: 'getLogs',
        fromBlock: '0',
        toBlock: 'latest',
        address: cfg.vault,
        topic0: topic,
      })
      const rest = group()
      if (rest.length === 1) {
        qs.set('topic' + noteIndex, claimNote(rest[0].noteId))
        qs.set('topic0_' + noteIndex + '_opr', 'and')
      }
      const res = await fetch(explorer + '/api?' + qs.toString(), {
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      })
      if (res.ok) {
        const j = (await res.json()) as { result?: Log[] }
        if (Array.isArray(j.result)) accept(j.result)
      }
    } catch { /* The withdrawal remains paid even if its transaction link is unavailable. */ }
  }
}
