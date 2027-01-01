// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { id } from 'ethers'
import { BASE_SEPOLIA_BUNDLED, ETH_SEPOLIA_PQ_BUNDLED, VAULT_ABI } from '@/lib/base-bridge'
import { Interface } from 'ethers'
import {
  cachedClaimTx,
  checkClaimsPaid,
  claimKey,
  DEPOSIT_REFUNDED_TOPIC,
  findClaimTransactions,
  WITHDRAWAL_PAID_TOPIC,
} from '@/lib/bridge-claim-status'
import { buildCsp } from '@/lib/csp'

const note = (n: number) => '0x' + n.toString(16).padStart(64, '0')
const tx = (n: number) => '0x' + (n + 1000).toString(16).padStart(64, '0')
const dest = '0x0000000000000000000000000000000000000001'
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe.each([
  ['Base', BASE_SEPOLIA_BUNDLED, 100],
  ['Ethereum', ETH_SEPOLIA_PQ_BUNDLED, 200],
] as const)('%s withdrawal payment status', (_name, cfg, offset) => {
  it('uses the vault paid mapping and keeps RPC failures unknown', async () => {
    const claims = [1, 2, 3].map((n) => ({ noteId: note(offset + n), isRefund: false, dest }))
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe(cfg.rpc_url)
      const q = JSON.parse(String(init.body))
      expect(q.method).toBe('eth_call')
      expect(q.params[0].to).toBe(cfg.vault)
      if (q.params[0].data.endsWith(claims[2].noteId.slice(2))) throw new Error('offline')
      return json({ result: note(q.params[0].data.endsWith(claims[0].noteId.slice(2)) ? 1 : 0) })
    }))
    const result = await checkClaimsPaid(cfg, claims)
    expect(result[claimKey(cfg, claims[0].noteId)]).toBe(true)
    expect(result[claimKey(cfg, claims[1].noteId)]).toBe(false)
    expect(result[claimKey(cfg, claims[2].noteId)]).toBeNull()
  })

  it('finds and caches withdrawal and refund transactions from the correct vault', async () => {
    const withdrawal = { noteId: note(offset + 10), isRefund: false, dest }
    const refund = { noteId: note(offset + 11), isRefund: true, dest }
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const q = JSON.parse(String(init.body))
      if (q.method === 'eth_blockNumber') return json({ result: '0x10000' })
      expect(q.method).toBe('eth_getLogs')
      const isRefund = q.params[0].topics[0] === DEPOSIT_REFUNDED_TOPIC
      const logs = isRefund
        ? [{ address: cfg.vault, topics: [DEPOSIT_REFUNDED_TOPIC, note(9), refund.noteId], transactionHash: tx(offset + 11) }]
        : [
            { address: dest, topics: [WITHDRAWAL_PAID_TOPIC, withdrawal.noteId], transactionHash: tx(1) },
            { address: cfg.vault, topics: [WITHDRAWAL_PAID_TOPIC, withdrawal.noteId], transactionHash: tx(offset + 10) },
          ]
      return json({ result: logs })
    })
    vi.stubGlobal('fetch', fetchMock)
    await findClaimTransactions(cfg, [withdrawal, refund])
    expect(cachedClaimTx(cfg, withdrawal.noteId)).toBe(tx(offset + 10))
    expect(cachedClaimTx(cfg, refund.noteId)).toBe(tx(offset + 11))
    const calls = fetchMock.mock.calls.length
    await findClaimTransactions(cfg, [withdrawal, refund])
    expect(fetchMock.mock.calls.length).toBe(calls)
  })

  it('uses indexed history when the payout is older than the RPC log range', async () => {
    const c = { noteId: note(offset + 20), isRefund: false, dest }
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('blockscout.com')) {
        expect(url).toContain(cfg.chain_id === 84532 ? 'base-sepolia.blockscout.com' : 'eth-sepolia.blockscout.com')
        return json({ result: [{ address: cfg.vault, topics: [WITHDRAWAL_PAID_TOPIC, c.noteId], transactionHash: tx(offset + 20) }] })
      }
      const q = JSON.parse(String(init?.body))
      if (q.method === 'eth_blockNumber') return json({ result: '0x10000' })
      throw new Error('history unavailable')
    }))
    await findClaimTransactions(cfg, [c])
    expect(cachedClaimTx(cfg, c.noteId)).toBe(tx(offset + 20))
  })
})

describe('shared claim status integration', () => {
  it('matches the bridge contract ABI and permits the lookup services', () => {
    const iface = new Interface(VAULT_ABI as unknown as string[])
    expect(iface.getFunction('paid')!.selector).toBe('0xadd89bb2')
    expect(id('WithdrawalPaid(bytes32,address,uint256,bool,uint64)')).toBe(WITHDRAWAL_PAID_TOPIC)
    expect(id('DepositRefunded(bytes32,bytes32,address,uint256,bool)')).toBe(DEPOSIT_REFUNDED_TOPIC)
    const csp = buildCsp('nonce', { VERCEL_ENV: 'production' })
    expect(csp).toContain('https://base-sepolia-rpc.publicnode.com')
    expect(csp).toContain('https://base-sepolia.blockscout.com')
    const form = readFileSync(path.join(__dirname, '../src/components/BaseBridgeForm.tsx'), 'utf8')
    expect(form).toContain('checkClaimsPaid(current, claims)')
    expect(form).toContain('data-testid="base-claim-paid"')
  })
})
