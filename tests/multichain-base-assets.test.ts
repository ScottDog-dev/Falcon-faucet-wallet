// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NATIVE_CHAIN_WALLETS } from '@/lib/multi-chain-assets'
import { loadMultiVisibility, PUBLIC_MULTI_ROW_IDS } from '@/lib/wallet-row-visibility'
import { multiRowBalance } from '@/lib/wallet-ui'
import { multiChainUsdTotal } from '@/lib/wallet-prices'

afterEach(() => vi.unstubAllGlobals())

describe('Base assets in Multi-chain', () => {
  it('adds Base rows and keeps the Ethereum rows', () => {
    expect(PUBLIC_MULTI_ROW_IDS).toEqual(['eth', 'usdc', 'base-eth', 'base-usdc', 'btc', 'xrp'])
    for (const id of ['base-eth', 'base-usdc']) {
      const row = NATIVE_CHAIN_WALLETS.find((c) => c.id === id)!
      expect(row.chainLabel).toBe('Base Sepolia')
      expect(row.sharesEthKey).toBe(true)
      expect(row.canBridge).toBe(true)
      // Existing direct-send screens use Ethereum Sepolia.
      expect(row.canSend).toBe(false)
    }
  })

  it('shows Base rows for people with previously saved visibility settings', () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify({ eth: true, usdc: false, btc: true, xrp: true }),
    })
    const visible = loadMultiVisibility()
    expect(visible.usdc).toBe(false)
    expect(visible['base-eth']).toBe(true)
    expect(visible['base-usdc']).toBe(true)
  })

  it('keeps Ethereum and Base balances separate and includes both in the total', () => {
    const bals = { eth: 1, usdc: 2140, baseEth: 2, baseUsdc: 10, btc: 0, bnb: 0 }
    expect(multiRowBalance('usdc', bals)).toBe(2140)
    expect(multiRowBalance('base-usdc', bals)).toBe(10)
    expect(multiRowBalance('base-eth', bals)).toBe(2)
    expect(multiRowBalance('base-eth', { ...bals, baseEth: null })).toBeNull()
    expect(multiChainUsdTotal(bals, { eth: 100, usdc: 1, btc: 0, bnb: 0, xrp: 0 })).toBe(2450)
  })
})
