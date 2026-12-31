// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
/**
 * Wallet catalogs:
 * - Falcon Wallet = native FPL + Falcon f-assets (fUSDC, fETH, fBTC, fBNB)
 * - Multi-chain = native deposit rows (ETH, USDC, BTC, BNB, classic XRP)
 *   USDC is its own row (Ethereum USDC), not nested under ETH.
 *   XRP is today’s XRPL (secp/ed25519) — separate r… from Falcon-512.
 */

export type FalconAssetId = 'falcon' | 'fusdc' | 'feth' | 'fusdc-base' | 'feth-base' | 'fbtc' | 'fbnb'
export type NativeChainId = 'eth' | 'btc' | 'bnb' | 'xrp'
/** Multi-chain tab display rows (USDC separate from ETH; XRP = classic XRPL). */
export type BaseChainRowId = 'base-eth' | 'base-usdc'
export type MultiChainRowId = 'eth' | 'usdc' | BaseChainRowId | 'btc' | 'bnb' | 'xrp'

export type MultiChainAssetId = FalconAssetId | NativeChainId | 'usdc' | BaseChainRowId

export function isBaseChainRow(id: string): id is BaseChainRowId {
  return id === 'base-eth' || id === 'base-usdc'
}
export type MultiChainAssetStatus = 'live' | 'coming_soon'

export interface FalconAssetDef {
  id: FalconAssetId
  symbol: string
  subtitle: string
  status: MultiChainAssetStatus
  canSend: boolean
  canReceive: boolean
  canBridge: boolean
  isNative?: boolean
  currency?: string
}

/** Falcon PL balances (r…). */
export const FALCON_WALLET_ASSETS: FalconAssetDef[] = [
  {
    id: 'falcon',
    symbol: 'FPL',
    subtitle: 'Native · Falcon PL',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: false,
    isNative: true,
  },
  {
    id: 'fusdc',
    symbol: 'fUSDC',
    subtitle: 'Bridged USDC on Falcon (Ethereum Sepolia · daily checkpoints)',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
    currency: 'QUC',
  },
  {
    id: 'feth',
    symbol: 'fETH',
    subtitle: 'Bridged ETH on Falcon (Ethereum Sepolia · daily checkpoints)',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
    currency: 'ETH',
  },
  {
    id: 'fusdc-base',
    symbol: 'fUSDC.b',
    subtitle: 'Bridged USDC on Falcon (Base Sepolia · ~75m checkpoints)',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
    currency: 'BASE_USDC',
  },
  {
    id: 'feth-base',
    symbol: 'fETH.b',
    subtitle: 'Bridged ETH on Falcon (Base Sepolia · ~75m checkpoints)',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
    currency: 'BASE_ETH',
  },
  {
    id: 'fbtc',
    symbol: 'fBTC',
    subtitle: 'Bridged BTC on Falcon (SPV light client · multi-chain BTC → fBTC)',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
    currency: 'BTC',
  },
  {
    id: 'fbnb',
    symbol: 'fBNB',
    subtitle: 'Not a public bridge on Falcon testnet',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: false,
    currency: 'BNB',
  },
]

export interface NativeChainWalletDef {
  id: MultiChainRowId
  symbol: string
  chainLabel: string
  subtitle: string
  status: MultiChainAssetStatus
  /** Same secp256k1 key as ETH for BNB / USDC (BIP-44 coin 60). */
  sharesEthKey?: boolean
  /** Native gas asset on that address (ETH/BNB/BTC). USDC is an ERC-20 on ETH. */
  isToken?: boolean
  canSend: boolean
  canReceive: boolean
  canBridge: boolean
}

/**
 * Multi-chain tab = one row per asset users care about.
 * USDC is separate from ETH (same 0x deposit address, own balance + bridge path).
 */
export const NATIVE_CHAIN_WALLETS: NativeChainWalletDef[] = [
  {
    id: 'eth',
    symbol: 'ETH',
    chainLabel: 'Ethereum',
    subtitle: 'ETH on Ethereum Sepolia · new deposits here are paused',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
  },
  {
    id: 'usdc',
    symbol: 'USDC',
    chainLabel: 'Ethereum',
    subtitle: 'USDC on Ethereum Sepolia · same 0x as ETH · new deposits here are paused',
    status: 'live',
    sharesEthKey: true,
    isToken: true,
    canSend: true,
    canReceive: true,
    canBridge: true,
  },
  {
    id: 'base-eth',
    symbol: 'ETH · Base',
    chainLabel: 'Base Sepolia',
    subtitle: 'ETH on Base Sepolia · same 0x as ETH · Bridge → fETH',
    status: 'live',
    sharesEthKey: true,
    canSend: false,
    canReceive: true,
    canBridge: true,
  },
  {
    id: 'base-usdc',
    symbol: 'USDC · Base',
    chainLabel: 'Base Sepolia',
    subtitle: 'USDC on Base Sepolia · same 0x as ETH · Bridge → fUSDC',
    status: 'live',
    sharesEthKey: true,
    isToken: true,
    canSend: false,
    canReceive: true,
    canBridge: true,
  },
  {
    id: 'btc',
    symbol: 'BTC',
    chainLabel: 'Bitcoin',
    subtitle: 'Native BTC · testnet P2PKH · SPV Bridge → fBTC',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
  },
  {
    id: 'bnb',
    symbol: 'BNB',
    chainLabel: 'BNB Smart Chain',
    subtitle: 'Same 0x as ETH · BSC testnet (no public Falcon bridge)',
    status: 'live',
    sharesEthKey: true,
    canSend: true,
    canReceive: true,
    canBridge: false,
  },
  {
    id: 'xrp',
    symbol: 'XRP',
    chainLabel: 'XRP Ledger (classic)',
    subtitle: 'Today’s XRPL · own r… · Bridge In → FXRP on Falcon',
    status: 'live',
    canSend: true,
    canReceive: true,
    canBridge: true,
  },
]

/** @deprecated — multi-chain is native chains, not F-tokens */
export const MULTI_CHAIN_ASSETS = NATIVE_CHAIN_WALLETS

export type MultiChainAssetDef = FalconAssetDef | NativeChainWalletDef

export function falconAssetById(id: FalconAssetId): FalconAssetDef | undefined {
  return FALCON_WALLET_ASSETS.find((a) => a.id === id)
}

export function nativeChainById(id: MultiChainRowId): NativeChainWalletDef | undefined {
  return NATIVE_CHAIN_WALLETS.find((a) => a.id === id)
}

export function multiChainAssetById(id: MultiChainAssetId): MultiChainAssetDef | undefined {
  return (
    FALCON_WALLET_ASSETS.find((a) => a.id === id) ||
    NATIVE_CHAIN_WALLETS.find((a) => a.id === id)
  )
}
