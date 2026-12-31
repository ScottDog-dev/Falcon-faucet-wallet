import { describe, expect, it, vi } from 'vitest'
import { buildSavedPlActivity } from '@/lib/pl-activity-history'
import { prepareUsdcDeposit } from '@/lib/bridge-usdc-approval'

const now = Date.UTC(2026, 11, 31, 18, 20)
const minute = 60_000
const ripple = (ms: number) => Math.floor(ms / 1000) - 946_684_800
const input = {
  self: 'fm52qx42m',
  recentTxs: [{ tx_id: 'old', height: 100, kind: 'lend_supply', account: 'fm52qx42m', market_id: 'lend-usdc', amount: '100000' }],
  fills: [],
  orders: [],
  tip: 1000,
  nowMs: now,
}
const submitted = [
  { tx_id: 'old', account: 'fm52qx42m', kind: 'lend_supply', meta: {}, at: now - 60 * minute },
  { tx_id: 'send', account: 'fm52qx42m', kind: 'asset_pay', meta: { asset: 'BASE_ETH', amount: '10000000000000', destination: 'alice' }, at: now - 18 * minute },
  { tx_id: 'bridge', account: 'fm52qx42m', kind: 'eth_pq_withdraw', meta: { asset: 'USDC', amount: '10000', external_to: '0xb093e3e9dD1D4f80f26F4332a644bEa69C759517' }, at: now - 15 * minute },
]

describe('persistent wallet Activity', () => {
  it('restores submitted transactions missing from the node without duplicating existing ones', () => {
    const rows = buildSavedPlActivity(input, { submitted, observed: [] })
    expect(rows.map((r) => r.hash)).toEqual(['bridge', 'send', 'old'])
    expect(rows[0].label).toBe('Bridged out to Ethereum Sepolia')
    expect(rows[0].amountLabel).toBe('−0.01 fUSDC')
    expect(rows[0].height).toBeUndefined()
    expect(rows[1].amount).toBe('0.00001')
    expect(rows[1].amountAsset).toBe('fETH.b')
    expect(rows[2].date).toBe(ripple(now - 60 * minute))
    expect(rows[2].height).toBe(100)
  })

  it('retains previously observed incoming transactions', () => {
    const observed = [{ tx_id: 'incoming', height: 110, kind: 'pay', account: 'alice', destination: 'fm52qx42m', amount: '3' }]
    const rows = buildSavedPlActivity({ ...input, recentTxs: [] }, { submitted: [], observed })
    expect(rows.map((r) => r.hash)).toEqual(['incoming'])
  })

  it('orders submitted transactions by time even when the node returns nothing', () => {
    const rows = buildSavedPlActivity({ ...input, recentTxs: [] }, { submitted, observed: [] })
    expect(rows.map((r) => r.hash)).toEqual(['bridge', 'send', 'old'])
  })
})

describe('USDC deposit after approval', () => {
  it('waits for lagging RPC reads and simulations', async () => {
    const readAllowance = vi.fn().mockResolvedValueOnce(0n).mockResolvedValue(10000n)
    const estimateDeposit = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('execution reverted'), { shortMessage: 'execution reverted: "ERC20: transfer amount exceeds allowance"' }))
      .mockResolvedValue(90000n)
    const sleep = vi.fn().mockResolvedValue(undefined)
    await expect(prepareUsdcDeposit({ amount: 10000n, readAllowance, estimateDeposit, sleep })).resolves.toBe(90000n)
    expect(readAllowance).toHaveBeenCalledTimes(3)
    expect(estimateDeposit).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it('stops with a clear error if the allowance never appears', async () => {
    await expect(prepareUsdcDeposit({
      amount: 1n,
      readAllowance: async () => 0n,
      estimateDeposit: async () => 1n,
      sleep: async () => {},
    })).rejects.toThrow('No deposit was sent')
  })

  it('does not retry unrelated errors', async () => {
    const estimateDeposit = vi.fn().mockRejectedValue(new Error('execution reverted: paused'))
    await expect(prepareUsdcDeposit({
      amount: 1n,
      readAllowance: async () => 1n,
      estimateDeposit,
      sleep: async () => {},
    })).rejects.toThrow('paused')
    expect(estimateDeposit).toHaveBeenCalledTimes(1)
  })
})
