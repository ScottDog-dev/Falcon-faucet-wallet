// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
/** Shared wallet UI helpers — token colours, totals, filters */

import type { FalconAssetId } from '@/lib/multi-chain-assets'
import type { MultiChainRowId } from '@/lib/wallet-row-visibility'

export const TOKEN_CHIP: Record<string, string> = {
  falcon: 'from-brand-400 to-brand-600 text-slate-950',
  fusdc: 'from-sky-400 to-blue-600 text-white',
  feth: 'from-violet-400 to-indigo-600 text-white',
  'fusdc-base': 'from-cyan-400 to-blue-600 text-white',
  'feth-base': 'from-indigo-400 to-blue-600 text-white',
  fbtc: 'from-orange-400 to-amber-600 text-slate-950',
  fbnb: 'from-yellow-300 to-amber-500 text-slate-950',
  eth: 'from-violet-400 to-indigo-600 text-white',
  usdc: 'from-sky-400 to-blue-600 text-white',
  'base-eth': 'from-violet-400 to-indigo-600 text-white',
  'base-usdc': 'from-sky-400 to-blue-600 text-white',
  btc: 'from-orange-400 to-amber-600 text-slate-950',
  bnb: 'from-yellow-300 to-amber-500 text-slate-950',
  xrp: 'from-indigo-400 to-violet-600 text-white',
}

export function tokenChipClass(id: string): string {
  return TOKEN_CHIP[id] ?? 'from-slate-500 to-slate-700 text-white'
}

export function shortTokenLabel(id: string): string {
  const map: Record<string, string> = {
    falcon: 'F',
    fusdc: 'U',
    feth: 'E',
    'fusdc-base': 'U',
    'feth-base': 'E',
    fbtc: '₿',
    fbnb: 'B',
    eth: 'E',
    usdc: 'U',
    'base-eth': 'E',
    'base-usdc': 'U',
    btc: '₿',
    bnb: 'B',
    xrp: 'X',
  }
  return map[id] ?? '?'
}

export type FalconBalances = {
  falcon: number
  fusdc: number
  feth: number
  'fusdc-base': number
  'feth-base': number
  fbtc: number
  fbnb: number
}

export function parseFalconBalances(account: {
  balance: number
  assets?: {
    fusdc?: { balance: number }
    fbtc?: { balance: number }
    tokens?: Array<{ currency: string; symbol: string; balance: number }>
  }
} | null): FalconBalances {
  const tokens = account?.assets?.tokens ?? []
  const find = (currency: string, ...symbols: string[]) =>
    tokens.find((t) => t.currency === currency || symbols.includes(t.symbol))?.balance ?? 0
  return {
    falcon: account?.balance ?? 0,
    fusdc: account?.assets?.fusdc?.balance ?? 0,
    feth: find('ETH', 'ETH', 'FETH', 'fETH'),
    'fusdc-base': find('BASE_USDC', 'BASE_USDC', 'fUSDC.b', 'FUSDC_B'),
    'feth-base': find('BASE_ETH', 'BASE_ETH', 'fETH.b', 'FETH_B'),
    fbtc: account?.assets?.fbtc?.balance ?? find('BTC4', 'BTC4', 'BTC', 'FBTC', 'fBTC'),
    fbnb: find('BNB', 'BNB', 'FBNB', 'fBNB'),
  }
}

export function falconRowBalance(id: FalconAssetId, b: FalconBalances): number {
  return b[id] ?? 0
}

export function multiRowBalance(
  id: MultiChainRowId,
  vals: {
    eth: number | null
    usdc: number | null
    btc: number | null
    bnb: number | null
    xrp?: number | null
    baseEth?: number | null
    baseUsdc?: number | null
  },
): number | null {
  if (id === 'eth') return vals.eth
  if (id === 'usdc') return vals.usdc
  if (id === 'base-eth') return vals.baseEth ?? null
  if (id === 'base-usdc') return vals.baseUsdc ?? null
  if (id === 'btc') return vals.btc
  if (id === 'xrp') return vals.xrp ?? null
  return vals.bnb
}
