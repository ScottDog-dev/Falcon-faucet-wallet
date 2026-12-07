// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
/**
 * Publish Multi-chain receive addresses onto Falcon PL Account.external_addrs
 * (v2.10+ SetExternalAddrs). The on-chain map is the only source native
 * send-by-name and the faucet trust; the off-chain walletd name store no
 * longer takes or serves links (see docs/ONCHAIN-MULTICHAIN-LINKS.md).
 *
 * Product path: on first wallet unlock publish every Multi-chain address
 * (btc, eth, bnb, xrp) whose on-chain link is missing or differs.
 */

import { signPlSetExternalAddr, type SignedPlTx } from '@/lib/pl-wallet-sign'
import type { NetworkKey } from '@/lib/networks'

export type ExternalAddrMap = Partial<Record<'btc' | 'eth' | 'bnb' | 'xrp', string>>

/** Chains a Falcon wallet links on-chain, in publish order. */
export const ONCHAIN_LINK_CHAINS = ['btc', 'eth', 'bnb', 'xrp'] as const
export type LinkChain = (typeof ONCHAIN_LINK_CHAINS)[number]

/** Multi-chain receive addresses this wallet holds, keyed by on-chain chain id. */
export function localExternalAddrs(w: {
  btcAddress?: string | null
  evmAddress?: string | null
  xrplClassicAddress?: string | null
}): ExternalAddrMap {
  const out: ExternalAddrMap = {}
  const btc = w.btcAddress?.trim()
  const evm = w.evmAddress?.trim()
  const xrp = w.xrplClassicAddress?.trim()
  if (btc) out.btc = btc
  if (evm) {
    out.eth = evm
    out.bnb = evm
  }
  if (xrp) out.xrp = xrp
  return out
}

/** Chains whose on-ledger link is missing or differs from `local`. */
export function missingOnChainLinks(
  local: ExternalAddrMap,
  already?: Record<string, string> | null,
): ExternalAddrMap {
  const out: ExternalAddrMap = {}
  for (const chain of ONCHAIN_LINK_CHAINS) {
    const want = local[chain]?.trim()
    if (!want) continue
    const have = already?.[chain]?.trim()
    if (!have || have !== want) out[chain] = want
  }
  return out
}

/**
 * On-chain link to use for a native send of `asset` (USDC rides on the eth
 * address; BNB falls back to the eth link, which is the same EVM key). Only
 * on-chain `external_addrs` may be passed in.
 */
export function onChainLinkForAsset(
  asset: string,
  onChain?: Record<string, string> | null,
): { chain: LinkChain; address: string } | null {
  const a = asset.toLowerCase()
  const pick = (chain: LinkChain) => {
    const v = onChain?.[chain]?.trim()
    return v ? { chain, address: v } : null
  }
  if (a === 'btc') return pick('btc')
  if (a === 'xrp') return pick('xrp')
  if (a === 'bnb') return pick('bnb') ?? pick('eth')
  if (a === 'eth' || a === 'usdc') return pick('eth')
  return null
}

/** Thrown when a multi-chain publish stops part-way; `published` already sealed or pending. */
export class LinkPublishError extends Error {
  constructor(
    message: string,
    readonly chain: string,
    readonly published: Array<{ chain: string; address: string; txId: string }>,
  ) {
    super(message)
    this.name = 'LinkPublishError'
  }
}

async function submitSigned(tx: SignedPlTx, networkKey: NetworkKey): Promise<{ txId: string }> {
  const res = await fetch('/api/wallet/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      tx.rawJson ? { tx_json: tx.rawJson, network: networkKey } : { tx, network: networkKey },
    ),
  })
  const out = (await res.json().catch(() => ({}))) as {
    error?: string
    message?: string
    success?: boolean
  }
  if (!res.ok || out.error || out.success === false) {
    throw new Error(out.error || out.message || `Submit failed (HTTP ${res.status})`)
  }
  return { txId: tx.tx_id }
}

/** True when on-ledger BTC receive address is missing or differs from local Multi-chain BTC. */
export function needsOnChainBtcLink(
  localBtc: string | undefined | null,
  already?: Record<string, string> | null,
): boolean {
  const want = localBtc?.trim()
  if (!want) return false
  const onChain = already?.btc?.trim()
  return !onChain || onChain !== want
}

export async function publishExternalAddrsOnChain(opts: {
  account: string
  falconSecret: string
  /** Next account sequence (increments by one per chain published). */
  sequence: number
  addrs: ExternalAddrMap
  networkKey: NetworkKey
  fee?: number
  networkId?: number
  /** Skip chains already equal on-ledger (case-sensitive trim match). */
  already?: Record<string, string>
}): Promise<{ published: Array<{ chain: string; address: string; txId: string }>; nextSequence: number }> {
  const published: Array<{ chain: string; address: string; txId: string }> = []
  let seq = opts.sequence
  const order: Array<keyof ExternalAddrMap> = ['btc', 'eth', 'bnb', 'xrp']
  for (const chain of order) {
    const address = opts.addrs[chain]?.trim()
    if (!address) continue
    const prior = opts.already?.[chain]?.trim()
    if (prior && prior === address) continue
    const signed = await signPlSetExternalAddr({
      account: opts.account,
      chain,
      address,
      sequence: seq,
      fee: opts.fee,
      networkId: opts.networkId,
      falconSecret: opts.falconSecret,
    })
    let txId: string
    try {
      ;({ txId } = await submitSigned(signed, opts.networkKey))
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      const done = published.map((p) => p.chain.toUpperCase()).join(', ')
      throw new LinkPublishError(
        `${chain.toUpperCase()} link failed: ${why}${done ? ` (already linked: ${done})` : ''}`,
        chain,
        published,
      )
    }
    published.push({ chain, address, txId })
    seq += 1
  }
  return { published, nextSequence: seq }
}

/** BTC-only publish (kept for callers that link BTC alone; the wallet links every chain). */
export async function publishBtcExternalAddrOnChain(opts: {
  account: string
  falconSecret: string
  sequence: number
  btcAddress: string
  networkKey: NetworkKey
  fee?: number
  networkId?: number
  already?: Record<string, string>
}): Promise<{ published: boolean; txId?: string; nextSequence: number }> {
  const result = await publishExternalAddrsOnChain({
    account: opts.account,
    falconSecret: opts.falconSecret,
    sequence: opts.sequence,
    addrs: { btc: opts.btcAddress },
    networkKey: opts.networkKey,
    fee: opts.fee,
    networkId: opts.networkId,
    already: opts.already,
  })
  const btc = result.published.find((p) => p.chain === 'btc')
  return {
    published: Boolean(btc),
    txId: btc?.txId,
    nextSequence: result.nextSequence,
  }
}
