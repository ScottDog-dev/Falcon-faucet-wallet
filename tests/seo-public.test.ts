// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import robots from '@/app/robots'
import sitemap from '@/app/sitemap'

const ROOT = join(__dirname, '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')

describe('public SEO surfaces', () => {
  it('home page is a server component with unique metadata', () => {
    const page = read('src/app/page.tsx')
    expect(page).not.toContain("'use client'")
    expect(page).toContain('Falcon PL — A quantum-safe participation ledger')
    expect(page).toContain('alternates: { canonical:')
    expect(page).toContain('openGraph:')
  })

  it('shop is server-rendered instead of bailing out to client-only HTML', () => {
    const client = read('src/app/shop/ShopClient.tsx')
    expect(client).not.toContain('ssr: false')
    expect(read('src/app/shop/page.tsx')).toContain('loadShopCatalogue')
  })

  it('sitemap lists public pages and omits wallet, API, and admin routes', () => {
    const urls = sitemap().map((e) => e.url)
    expect(urls).toContain('https://falcon-fpl.com')
    expect(urls).toContain('https://falcon-fpl.com/shop')
    expect(urls).toContain('https://falcon-fpl.com/faucet')
    expect(urls).toContain('https://falcon-fpl.com/scan')
    expect(urls).toContain('https://falcon-fpl.com/developers')
    for (const blocked of ['/wallet', '/swap', '/pool', '/lend', '/vault', '/rewards', '/api/', '/first-35/admin']) {
      expect(urls.some((u) => u.includes(blocked))).toBe(false)
    }
  })

  it('robots.txt points at the sitemap and blocks private routes', () => {
    const r = robots()
    expect(r.sitemap).toBe('https://falcon-fpl.com/sitemap.xml')
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules
    const disallow = rule?.disallow ?? []
    const list = Array.isArray(disallow) ? disallow : [disallow]
    expect(list).toEqual(expect.arrayContaining(['/api/', '/wallet', '/first-35/admin']))
  })
})
