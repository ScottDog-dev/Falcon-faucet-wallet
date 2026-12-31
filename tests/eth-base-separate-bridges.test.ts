// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest'
import {
  BASE_SEPOLIA_BUNDLED,
  ETH_SEPOLIA_PQ_BUNDLED,
  baseCheckpointReady,
  baseVaultReady,
  ethPqCheckpointReady,
  ethPqVaultReady,
} from '@/lib/base-bridge'
import { FALCON_WALLET_ASSETS } from '@/lib/multi-chain-assets'
import { FALCON_ROW_LABELS, PUBLIC_FALCON_ROW_IDS } from '@/lib/wallet-row-visibility'
import { parseFalconBalances } from '@/lib/wallet-ui'

describe('Ethereum Sepolia PQ + Base Sepolia separate bridges', () => {
  it('bundles live Ethereum Sepolia PQ and Base Sepolia contracts separately', () => {
    expect(ETH_SEPOLIA_PQ_BUNDLED.chain_id).toBe(11155111)
    expect(ETH_SEPOLIA_PQ_BUNDLED.vault.toLowerCase()).toBe('0xe08863c39202e6bab89a90b052dd49bf8346affd')
    expect(ETH_SEPOLIA_PQ_BUNDLED.checkpoint_bridge.toLowerCase()).toBe('0x60f8e0162b431af2dd20dcda26f2ecbb112bfe04')
    expect(ethPqVaultReady(ETH_SEPOLIA_PQ_BUNDLED)).toBe(true)
    expect(ethPqCheckpointReady(ETH_SEPOLIA_PQ_BUNDLED)).toBe(true)

    expect(BASE_SEPOLIA_BUNDLED.chain_id).toBe(84532)
    expect(BASE_SEPOLIA_BUNDLED.vault.toLowerCase()).toBe('0xc58e92a263ea6f783e20a397a9af6a34ec3d9687')
    expect(BASE_SEPOLIA_BUNDLED.checkpoint_bridge.toLowerCase()).toBe('0x37ac3b1e4563df70fdecabb9ba4fd174378bae03')
    expect(baseVaultReady(BASE_SEPOLIA_BUNDLED)).toBe(true)
    expect(baseCheckpointReady(BASE_SEPOLIA_BUNDLED)).toBe(true)
    expect(ethPqVaultReady(BASE_SEPOLIA_BUNDLED)).toBe(false)
  })

  it('exposes separate fETH/fUSDC (Ethereum) and fETH.b/fUSDC.b (Base) Falcon rows', () => {
    expect(PUBLIC_FALCON_ROW_IDS).toContain('feth')
    expect(PUBLIC_FALCON_ROW_IDS).toContain('fusdc')
    expect(PUBLIC_FALCON_ROW_IDS).toContain('feth-base')
    expect(PUBLIC_FALCON_ROW_IDS).toContain('fusdc-base')
    expect(FALCON_ROW_LABELS['feth-base']).toBe('fETH.b')
    expect(FALCON_ROW_LABELS['fusdc-base']).toBe('fUSDC.b')

    const baseEthDef = FALCON_WALLET_ASSETS.find((a) => a.id === 'feth-base')
    const baseUsdcDef = FALCON_WALLET_ASSETS.find((a) => a.id === 'fusdc-base')
    expect(baseEthDef?.currency).toBe('BASE_ETH')
    expect(baseUsdcDef?.currency).toBe('BASE_USDC')
  })

  it('parses BASE_ETH and BASE_USDC separately from Ethereum ETH and USDC balances', () => {
    const b = parseFalconBalances({
      balance: 100,
      assets: {
        fusdc: { balance: 25.5 },
        tokens: [
          { currency: 'ETH', symbol: 'fETH', balance: 1.25 },
          { currency: 'BASE_ETH', symbol: 'fETH.b', balance: 0.042 },
          { currency: 'BASE_USDC', symbol: 'fUSDC.b', balance: 60 },
        ],
      },
    })
    expect(b.feth).toBe(1.25)
    expect(b.fusdc).toBe(25.5)
    expect(b['feth-base']).toBe(0.042)
    expect(b['fusdc-base']).toBe(60)
  })
})
