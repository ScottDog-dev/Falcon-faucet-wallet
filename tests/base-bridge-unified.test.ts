// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import liveCfg from '../public/config/pl-2300-bridge.json'
import { fetchBaseSepoliaConfig, BASE_SEPOLIA_BUNDLED, baseVaultReady } from '@/lib/base-bridge'
import { buildCsp } from '@/lib/csp'

const src = (f: string) => readFileSync(path.join(__dirname, '..', f), 'utf8')
afterEach(() => vi.unstubAllGlobals())

describe('unified Base Sepolia bridge', () => {
  it('uses the existing ETH and USDC options inside the shared Bridge panel', () => {
    const panel = src('src/components/BridgeDepositPanel.tsx')
    const wallet = src('src/app/wallet/WalletClient.tsx')
    expect(panel).toContain("<BaseBridgeForm")
    expect(panel).toContain("asset={isFethRoute ? 'ETH' : 'USDC'}")
    expect(panel).toContain('value="feth-sepolia"')
    expect(panel).toContain('value="fusdc-sepolia"')
    expect(wallet).not.toContain('<BaseBridgePanel')
    expect(panel.match(/value="feth-sepolia"/g)).toHaveLength(1)
  })

  it('ignores stale or superseded cached configs and keeps the live contracts', async () => {
    for (const stale of [
      { base_sepolia: { ...liveCfg.base_sepolia, vault: '', checkpoint_bridge: '' } },
      { base_sepolia: { ...liveCfg.base_sepolia, vault: '0xF0C9D12EAc11de839eb446C8e4833Df87915A694' } },
      {},
    ]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(stale), { status: 200 })))
      expect(await fetchBaseSepoliaConfig()).toEqual(BASE_SEPOLIA_BUNDLED)
    }
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await fetchBaseSepoliaConfig()).toEqual(liveCfg.base_sepolia)
    expect(baseVaultReady({ ...BASE_SEPOLIA_BUNDLED, vault: '0xF0C9D12EAc11de839eb446C8e4833Df87915A694' })).toBe(false)
  })

  it('allows the production wallet to reach only the needed Base Sepolia RPC', () => {
    const csp = buildCsp('nonce', { VERCEL_ENV: 'production' })
    expect(csp.split('; ').find((d) => d.startsWith('connect-src '))).toContain('https://sepolia.base.org')
  })

  it('service worker returns fresh config instead of a cached pre-launch config', async () => {
    const handlers: Record<string, (e: any) => void> = {}
    const cached = new Response(JSON.stringify({ base_sepolia: { vault: '' } }))
    const fresh = new Response(JSON.stringify(liveCfg))
    const put = vi.fn(async () => {})
    const self = {
      location: { origin: 'https://falcon-fpl.com' },
      addEventListener: (name: string, fn: (e: any) => void) => { handlers[name] = fn },
    }
    const caches = {
      open: async () => ({ put }),
      match: async () => cached,
    }
    const fetchMock = vi.fn(async () => fresh)
    vm.runInNewContext(src('public/sw.js'), { self, caches, fetch: fetchMock, URL, AbortController, setTimeout, clearTimeout, Response })
    let response: Promise<Response> | undefined
    handlers.fetch({
      request: new Request('https://falcon-fpl.com/config/pl-2300-bridge.json'),
      respondWith: (r: Promise<Response>) => { response = r },
    })
    expect(await (await response!).json()).toEqual(liveCfg)
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    handlers.fetch({
      request: new Request('https://falcon-fpl.com/config/pl-2300-bridge.json'),
      respondWith: (r: Promise<Response>) => { response = r },
    })
    expect(await response!).toBe(cached)
  })

  it('signs an exact Base withdrawal transaction', async () => {
    vi.resetModules()
    const seen: string[] = []
    vi.doMock('@/lib/falcon-wasm', () => ({
      getFalcon512: async () => ({ sign: (m: Uint8Array) => (seen.push(new TextDecoder().decode(m)), new Uint8Array([1])) }),
    }))
    vi.doMock('@/lib/falcon-keys', () => ({
      decodeFalconSecret: () => ({ pubBlob: new Uint8Array([0xfb, 0xaa]), secretKey: new Uint8Array([9]) }),
      bytesToHex: (b: Uint8Array) => Buffer.from(b).toString('hex'),
      zeroize: (b: Uint8Array) => b.fill(0),
    }))
    const { signBaseWithdraw } = await import('@/lib/pl-wallet-sign')
    const to = '0x' + '11'.repeat(20)
    const tx = await signBaseWithdraw({ account: 'alice', sequence: 3, asset: 'ETH', amount: 500000000000000001n, externalTo: to, falconSecret: 'x' })
    const body = '{"kind":"base_withdraw","asset":"ETH","amount":500000000000000001,"external_to":"' + to + '"}'
    expect(seen[0]).toBe('pl-tx:v2|alice|3||500000000000000001|2|2300|' + body)
    expect(tx.rawJson).toContain(body)
    await expect(signBaseWithdraw({ account: 'alice', sequence: 3, asset: 'USDC', amount: 0n, externalTo: to, falconSecret: 'x' })).rejects.toThrow()
  })
})
