import { afterEach, describe, expect, it, vi } from 'vitest'
import { assetLabel, buildPlActivity, formatAssetAmount } from '@/lib/pl-activity'
import { bridgeGasCost } from '@/lib/base-bridge'
import { bridgePollDelay, pollBridgeFalconBalance } from '@/lib/bridge-balance-poll'

const NOW = Date.UTC(2026, 11, 31, 18, 0)
const to = '0xb093e3e9dD1D4f80f26F4332a644bEa69C759517'
const build = (tx: Record<string, unknown>) =>
  buildPlActivity({
    self: 'fm52qx42m',
    tip: 1_591_000,
    nowMs: NOW,
    fills: [],
    orders: [],
    recentTxs: [{ tx_id: 'x', height: 1_590_994, account: 'fm52qx42m', ...tx }],
  })[0]

const cases: Array<[string, string, string, string]> = [
  ['FPL', '16', '16', 'FPL'],
  ['ETH', '100000000000000', '0.0001', 'fETH'],
  ['USDC', '1250000', '1.25', 'fUSDC'],
  ['BASE_ETH', '100000000000000', '0.0001', 'fETH.b'],
  ['BASE_USDC', '2500000', '2.5', 'fUSDC.b'],
  ['BTC4', '12345', '0.00012345', 'fBTC'],
  ['BTC', '100000000', '1', 'fBTC'],
  ['BNB', '500000000000000000', '0.5', 'fBNB'],
  ['XRP', '1500000', '1.5', 'fXRP'],
]

describe('Activity asset formatting', () => {
  it.each(cases)('formats %s sends with the right decimals and symbol', (asset, raw, shown, label) => {
    expect(formatAssetAmount(raw, asset)).toBe(shown)
    expect(assetLabel(asset)).toBe(label)
    const row = build({ kind: 'asset_pay', asset, amount: raw, destination: 'alice' })
    expect(row.amount).toBe(shown)
    expect(row.amountAsset).toBe(label)
  })

  it('formats Base assets in swaps and liquidity', () => {
    expect(build({ kind: 'swap', token_in: 'BASE_USDC', token_out: 'BASE_ETH', amount_in: '3000000' }).label)
      .toBe('Swapped fUSDC.b → fETH.b')
    const row = buildPlActivity({
      self: 'fm52qx42m', tip: 1_591_000, nowMs: NOW, fills: [], orders: [],
      pools: [{ id: 'base_eth-fpl', asset_a: 'FPL', asset_b: 'BASE_ETH' }],
      recentTxs: [{ tx_id: 'l', height: 1_590_994, kind: 'add_liquidity', pool_id: 'base_eth-fpl', amt_a: '5', amt_b: '2000000000000000', account: 'fm52qx42m' }],
    })[0]
    expect(row.amountLabel).toBe('5 FPL + 0.002 fETH.b')
  })
})

describe('Activity bridge withdrawals', () => {
  it.each(cases)('labels withdrawals of %s', (asset, raw, shown, label) => {
    for (const [kind, chain] of [['eth_pq_withdraw', 'Ethereum Sepolia'], ['base_withdraw', 'Base Sepolia']]) {
      const row = build({ kind, asset, amount: raw, external_to: to })
      expect(row.type).toBe('BridgeWithdraw')
      expect(row.label).toBe('Bridged out to ' + chain)
      expect(row.direction).toBe('out')
      expect(row.party).toBe('0xb093e3e9…759517')
      expect(row.amountLabel).toBe('−' + shown + ' ' + label)
    }
  })

  it('labels bridge deposits', () => {
    const row = build({ kind: 'base_deposit', asset: 'BASE_USDC', amount: '5000000' })
    expect(row.label).toBe('Bridged in from Base Sepolia')
    expect(row.amountLabel).toBe('+5 fUSDC.b')
  })
})

describe('bridge gas and balance refresh', () => {
  afterEach(() => vi.useRealTimers())

  it('uses twice the estimated gas cost', () => {
    const required = bridgeGasCost(255_617n, 6_000_000n, 100_000n)
    expect(required).toBe((255_617n * 6_000_000n + 100_000n) * 2n)
    expect(required < 999_000_000_000_000n).toBe(true)
    expect(bridgeGasCost(1_000_000n, 100_000_000_000n)).toBe(200_000_000_000_000_000n)
  })

  it('refreshes when the Falcon balance changes after a withdrawal', async () => {
    vi.useFakeTimers()
    let value = 0.521094
    const onChange = vi.fn()
    const stop = pollBridgeFalconBalance({ direction: 'withdraw', before: value, read: async () => value, onChange })
    await vi.advanceTimersByTimeAsync(6_000)
    expect(onChange).not.toHaveBeenCalled()
    value = 0.511094
    await vi.advanceTimersByTimeAsync(3_000)
    expect(onChange).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(onChange).toHaveBeenCalledTimes(1)
    stop()
  })

  it('stops polling when cancelled and after the time limit', async () => {
    vi.useFakeTimers()
    const readBalance = vi.fn(async () => 1)
    const onChange = vi.fn()
    const stop = pollBridgeFalconBalance({ direction: 'deposit', before: 1, read: readBalance, onChange })
    stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(readBalance).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(bridgePollDelay('withdraw', 120_000)).toBeNull()
    expect(bridgePollDelay('deposit', 20 * 60_000)).toBeNull()
  })
})
