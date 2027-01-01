// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { describe, it, expect } from 'vitest'
import {
  BTC4_MIN_WITHDRAW_SATS,
  classifyBtc4WithdrawalStatus,
  parseBtc4WithdrawalsForAccount,
  validateBtc4WithdrawAmount,
} from '@/lib/btc4-withdrawal-status'

describe('btc4-withdrawal-status', () => {
  it('allows any odd amount above 10,000 sats with no fixed-size restriction', () => {
    expect(BTC4_MIN_WITHDRAW_SATS).toBe(10_000)
    expect(validateBtc4WithdrawAmount(0.0001, 0.5, 1.0)).toBeNull()
    expect(validateBtc4WithdrawAmount(0.05123456, 0.5, 1.0)).toBeNull()
    expect(validateBtc4WithdrawAmount(0.000312, 0.5, 1.0)).toBeNull()
    expect(validateBtc4WithdrawAmount(0.00009999, 0.5, 1.0)).toMatch(/Minimum withdrawal/)
    expect(validateBtc4WithdrawAmount(0.6, 0.5, 1.0)).toMatch(/Insufficient fBTC/)
    expect(validateBtc4WithdrawAmount(1.5, 2.0, 1.0)).toMatch(/operator capacity/)
  })

  it('maps pending, paid, challenged, and refunded statuses cleanly', () => {
    expect(classifyBtc4WithdrawalStatus('AwaitingPegout')).toEqual({ label: 'Pending', tone: 'amber' })
    expect(classifyBtc4WithdrawalStatus('open')).toEqual({ label: 'Pending', tone: 'amber' })
    expect(classifyBtc4WithdrawalStatus('ClaimPosted')).toEqual({ label: 'Paid (confirming)', tone: 'sky' })
    expect(classifyBtc4WithdrawalStatus('PaidOptimistic')).toEqual({ label: 'Paid', tone: 'emerald' })
    expect(classifyBtc4WithdrawalStatus('Refunded')).toEqual({ label: 'Refunded', tone: 'slate' })
    expect(classifyBtc4WithdrawalStatus('Challenged')).toEqual({ label: 'Challenged', tone: 'rose' })
  })

  it('filters BTC4 withdrawals by account and preserves exact amounts and statuses', () => {
    const payload = {
      rails: [
        { asset: 'USDC', withdrawals: [{ id: 'out:u1', kind: 'bridge_out', account: 'scott', amount: '1000', status: 'open' }] },
        {
          asset: 'BTC4',
          withdrawals: [
            { id: 'out:n1', kind: 'bridge_out', account: 'scott', amount: '31200', external: 'tb1qabc', status: 'AwaitingPegout' },
            { id: 'out:n2', kind: 'bridge_out', account: 'other', amount: '50000', external: 'tb1qxyz', status: 'PaidOptimistic' },
            { id: 'out:n3', kind: 'bridge_out', account: 'scott', amount: '51000', external: 'tb1qdef', status: 'PaidOptimistic' },
            { id: 'out:n4', kind: 'bridge_out', account: 'scott', amount: '15777', external: 'tb1qghi', status: 'Refunded' },
          ],
        },
      ],
    }
    const rows = parseBtc4WithdrawalsForAccount(payload, 'scott')
    expect(rows).toHaveLength(3)
    expect(rows[0].noteId).toBe('n4')
    expect(rows[0].label).toBe('Refunded')
    expect(rows[0].amountBtc).toBe('0.00015777')
    expect(rows[1].noteId).toBe('n3')
    expect(rows[1].label).toBe('Paid')
    expect(rows[2].noteId).toBe('n1')
    expect(rows[2].label).toBe('Pending')
  })
  it('reads the live rails-pools withdrawals object', () => {
    const payload = {
      rails: [{
        asset: 'BTC4',
        withdrawals: {
          open: 1,
          list: [
            { id: 'out:a1', kind: 'bridge_out', asset: 'BTC4', account: 'tester', amount: '23457', external: 'tb1qabc', status: 'awaiting_pegout' },
            { id: 'out:a2', kind: 'bridge_out', asset: 'BTC4', account: 'other', amount: '31113', external: 'tb1qxyz', status: 'paid_optimistic' },
          ],
        },
      }],
    }
    const rows = parseBtc4WithdrawalsForAccount(payload, 'tester')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ noteId: 'a1', amountSats: 23457, label: 'Pending' })
  })

})
