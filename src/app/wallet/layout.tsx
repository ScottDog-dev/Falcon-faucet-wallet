// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import SrOnlyH1 from '@/components/SrOnlyH1'
import { privatePageMeta } from '@/lib/seo'

export const metadata = privatePageMeta(
  '/wallet',
  'Wallet',
  'Falcon PL testnet wallet: passkey-secured, post-quantum Falcon-512 signing in your browser. Send, receive and manage test FPL.',
)

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SrOnlyH1 path="/wallet">Falcon PL testnet wallet</SrOnlyH1>
      {children}
    </>
  )
}
