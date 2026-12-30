import test from 'node:test'
import assert from 'node:assert/strict'

// Inline mirror check via tsx or direct logic verification; run with node --experimental-strip-types
import { tn4AwaitingSignatureDeposits } from '../src/lib/pending-bridged-deposits.ts'

test('tn4AwaitingSignatureDeposits summarizes active awaiting_signature rows only', () => {
  const rows = [
    { id: 'd1', state: 'awaiting_signature', funding_sats: 100_000 },
    { id: 'd2', state: 'awaiting_signature', funding_sats: '250000' },
    { id: 'd3', state: 'awaiting_signature', funding_sats: 50_000, last_error: 'stage_timeout' },
    { id: 'd4', state: 'minted', funding_sats: 999_999 },
    { id: 'd5', state: 'funded', funding_sats: 50_000 },
  ]
  const res = tn4AwaitingSignatureDeposits(rows)
  assert.equal(res.count, 2)
  assert.equal(res.totalSats, 350_000)
  assert.deepEqual(res.ids, ['d1', 'd2'])
})

test('tn4AwaitingSignatureDeposits handles empty and invalid inputs', () => {
  assert.deepEqual(tn4AwaitingSignatureDeposits(null), { count: 0, totalSats: 0, ids: [] })
  assert.deepEqual(tn4AwaitingSignatureDeposits([]), { count: 0, totalSats: 0, ids: [] })
})
