// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
// On-chain multi-chain links: wallet helpers, publish errors, and the
// /api/wallet/name + faucet lockdown (on-chain links only, set-addrs retired,
// no public key in GET).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

const BTC = 'miqBrMMrH3nz2cfHLj14ySukPGBJ5GwBpn'
const EVM = '0x722b793432e8c36B54764eF42414FE1984F0c24D'
const XRP = 'rwvPAZyzCvbrZeG6W8bSkR8FzdwwCpBqZK'

describe('localExternalAddrs / missingOnChainLinks', () => {
  it('maps the wallet to btc, eth, bnb (same EVM key) and xrp', async () => {
    const { localExternalAddrs } = await import('@/lib/pl-external-addrs')
    expect(localExternalAddrs({ btcAddress: BTC, evmAddress: EVM, xrplClassicAddress: XRP })).toEqual({
      btc: BTC,
      eth: EVM,
      bnb: EVM,
      xrp: XRP,
    })
    expect(localExternalAddrs({ btcAddress: ' ', evmAddress: null })).toEqual({})
  })

  it('returns every chain missing or different on-chain (not BTC only)', async () => {
    const { localExternalAddrs, missingOnChainLinks } = await import('@/lib/pl-external-addrs')
    const local = localExternalAddrs({ btcAddress: BTC, evmAddress: EVM, xrplClassicAddress: XRP })
    // Today's live state for scott.reynolds.123: only btc on-chain.
    expect(missingOnChainLinks(local, { btc: BTC })).toEqual({ eth: EVM, bnb: EVM, xrp: XRP })
    expect(missingOnChainLinks(local, { btc: 'n1other', eth: EVM, bnb: EVM, xrp: XRP })).toEqual({ btc: BTC })
    expect(missingOnChainLinks(local, { btc: BTC, eth: EVM, bnb: EVM, xrp: XRP })).toEqual({})
    expect(missingOnChainLinks(local, undefined)).toEqual(local)
  })
})

describe('onChainLinkForAsset', () => {
  it('USDC uses the eth link, BNB falls back to eth, missing is null', async () => {
    const { onChainLinkForAsset } = await import('@/lib/pl-external-addrs')
    const onChain = { btc: BTC, eth: EVM }
    expect(onChainLinkForAsset('btc', onChain)).toEqual({ chain: 'btc', address: BTC })
    expect(onChainLinkForAsset('usdc', onChain)).toEqual({ chain: 'eth', address: EVM })
    expect(onChainLinkForAsset('eth', onChain)).toEqual({ chain: 'eth', address: EVM })
    expect(onChainLinkForAsset('bnb', onChain)).toEqual({ chain: 'eth', address: EVM })
    expect(onChainLinkForAsset('xrp', onChain)).toBeNull()
    expect(onChainLinkForAsset('eth', undefined)).toBeNull()
    expect(onChainLinkForAsset('fbtc', onChain)).toBeNull()
  })
})

describe('publishExternalAddrsOnChain', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('@/lib/pl-wallet-sign')
  })

  it('publishes btc, eth, bnb, xrp in order with consecutive sequences', async () => {
    const sign = vi.fn(async (o: { chain: string; sequence: number }) => ({
      tx_id: `tx-${o.chain}`,
      rawJson: '{}',
    }))
    vi.doMock('@/lib/pl-wallet-sign', () => ({ signPlSetExternalAddr: sign }))
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) })))
    const { publishExternalAddrsOnChain } = await import('@/lib/pl-external-addrs')
    const out = await publishExternalAddrsOnChain({
      account: 'a',
      falconSecret: 's',
      sequence: 10,
      addrs: { btc: BTC, eth: EVM, bnb: EVM, xrp: XRP },
      networkKey: 'testnet',
    })
    expect(out.published.map((p) => p.chain)).toEqual(['btc', 'eth', 'bnb', 'xrp'])
    expect(sign.mock.calls.map((c) => [c[0].chain, c[0].sequence])).toEqual([
      ['btc', 10],
      ['eth', 11],
      ['bnb', 12],
      ['xrp', 13],
    ])
    expect(out.nextSequence).toBe(14)
  })

  it('a failed chain throws LinkPublishError naming what already linked', async () => {
    vi.doMock('@/lib/pl-wallet-sign', () => ({
      signPlSetExternalAddr: vi.fn(async (o: { chain: string }) => ({ tx_id: `tx-${o.chain}`, rawJson: '{}' })),
    }))
    let n = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        n += 1
        return n === 1
          ? { ok: true, json: async () => ({ success: true }) }
          : { ok: false, status: 400, json: async () => ({ error: 'insufficient balance for fee' }) }
      }),
    )
    const { publishExternalAddrsOnChain, LinkPublishError } = await import('@/lib/pl-external-addrs')
    const err = await publishExternalAddrsOnChain({
      account: 'a',
      falconSecret: 's',
      sequence: 1,
      addrs: { btc: BTC, eth: EVM },
      networkKey: 'testnet',
    }).catch((e) => e)
    expect(err).toBeInstanceOf(LinkPublishError)
    expect(err.chain).toBe('eth')
    expect(err.published.map((p: { chain: string }) => p.chain)).toEqual(['btc'])
    expect(String(err.message)).toMatch(/ETH link failed: insufficient balance for fee \(already linked: BTC\)/)
  })
})

describe('publicNameView', () => {
  it('drops public key, credential hash and off-chain links', async () => {
    const { publicNameView } = await import('@/lib/pl-name-public')
    expect(
      publicNameView({
        name: 'x',
        status: 'activated',
        publicKey: 'FB09',
        credentialHash: 'c',
        externalAddrs: { eth: EVM },
        fee: 1,
      }),
    ).toEqual({ name: 'x', status: 'activated', fee: 1 })
  })
})

describe('/api/wallet/name lockdown', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => {
    vi.doUnmock('@/lib/pl-rpc')
    vi.doUnmock('@/lib/pl-name-store')
    vi.doUnmock('@/lib/seat-names')
    vi.doUnmock('@/lib/origin')
    vi.doUnmock('fs')
  })

  async function load(onChain: Record<string, string> | undefined) {
    const setNameAddrs = vi.fn()
    const activateName = vi.fn(() => ({ name: 'alice2', publicKey: 'FB09', activated: true, externalAddrs: { eth: '0xevil' } }))
    const reserveName = vi.fn(() => ({ name: 'alice2', publicKey: 'FB09', reservedUntil: 1 }))
    vi.doMock('fs', async (orig) => ({ ...(await orig<typeof import('fs')>()), existsSync: () => true }))
    vi.doMock('@/lib/pl-name-store', () => ({
      viewName: () => ({
        name: 'alice2',
        available: false,
        status: 'activated',
        fee: 100,
        publicKey: 'FB09'.padEnd(64, 'A'),
        externalAddrs: { eth: '0xOFFCHAIN', btc: 'mOFFCHAIN' },
      }),
      setNameAddrs,
      activateName,
      reserveName,
    }))
    vi.doMock('@/lib/pl-rpc', () => ({
      plAccount: async () => ({ exists: true, sequence: 3, key_fp: 'f', external_addrs: onChain ?? {} }),
    }))
    vi.doMock('@/lib/seat-names', () => ({ isSeatName: async () => false, SEAT_NAME_ERROR: 'seat' }))
    vi.doMock('@/lib/origin', () => ({ isOriginAllowed: () => true }))
    const mod = await import('@/app/api/wallet/name/route')
    return { ...mod, setNameAddrs, activateName, reserveName }
  }

  it('GET serves on-chain links only and never the public key', async () => {
    const { GET } = await load({ btc: BTC })
    const r = await GET(new NextRequest('http://x/api/wallet/name?name=alice2&network=testnet'))
    const d = await r.json()
    expect(d.externalAddrs).toEqual({ btc: BTC })
    expect(d.publicKey).toBeUndefined()
    expect(d.credentialHash).toBeUndefined()
    expect(JSON.stringify(d)).not.toContain('OFFCHAIN')
  })

  it('GET with no on-chain links returns no externalAddrs (name-send fails closed)', async () => {
    const { GET } = await load(undefined)
    const d = await (await GET(new NextRequest('http://x/api/wallet/name?name=alice2&network=testnet'))).json()
    expect(d.externalAddrs).toBeUndefined()
  })

  it('POST set-addrs is retired (410) and never writes', async () => {
    const { POST, setNameAddrs } = await load(undefined)
    const r = await POST(
      new NextRequest('http://x/api/wallet/name', {
        method: 'POST',
        body: JSON.stringify({ action: 'set-addrs', name: 'alice2', publicKey: 'FB09', externalAddrs: { eth: '0xevil' } }),
      }),
    )
    expect(r.status).toBe(410)
    expect(setNameAddrs).not.toHaveBeenCalled()
  })

  it('POST activate / reserve ignore externalAddrs and do not echo the key', async () => {
    const { POST, activateName, reserveName } = await load(undefined)
    const ra = await POST(
      new NextRequest('http://x/api/wallet/name', {
        method: 'POST',
        body: JSON.stringify({ action: 'activate', name: 'alice2', publicKey: 'FB09', externalAddrs: { eth: '0xevil' } }),
      }),
    )
    const da = await ra.json()
    expect(activateName).toHaveBeenCalledWith('alice2', 'FB09', expect.any(Number))
    expect(da.publicKey).toBeUndefined()
    expect(da.externalAddrs).toBeUndefined()
    await POST(
      new NextRequest('http://x/api/wallet/name', {
        method: 'POST',
        body: JSON.stringify({ action: 'reserve', name: 'alice2', publicKey: 'FB09', externalAddrs: { eth: '0xevil' } }),
      }),
    )
    expect(reserveName.mock.calls[0][0]).not.toHaveProperty('externalAddrs')
  })
})

describe('faucet BTC-by-name resolver', () => {
  it('reads on-chain external_addrs only (no walletd / local-store fallback)', () => {
    const src = readFileSync(join(__dirname, '..', 'src/app/api/faucet/route.ts'), 'utf8')
    const fn = src.slice(src.indexOf('async function resolveLinkedBtcAddress'), src.indexOf('export async function POST'))
    expect(fn).toContain('plAccount(norm)')
    expect(fn).not.toMatch(/name-status|viewName|externalAddrs/)
  })
})

describe('wallet client', () => {
  const src = readFileSync(join(__dirname, '..', 'src/app/wallet/WalletClient.tsx'), 'utf8')
  it('never posts set-addrs and never silently drops a link failure', () => {
    expect(src).not.toContain("action: 'set-addrs'")
    expect(src).not.toContain('publishBtcExternalAddrOnChain')
    expect(src).toContain('publishExternalAddrsOnChain')
    expect(src).not.toMatch(/best-effort multi-chain address link/)
  })
  it('auto-provisions missing multi-chain keys', () => {
    expect(src).toContain('provisionMultiChainWallets(wallet)')
  })
})
