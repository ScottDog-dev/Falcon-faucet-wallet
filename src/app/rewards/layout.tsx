// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { privatePageMeta } from '@/lib/seo'

export const metadata = privatePageMeta(
  '/rewards',
  'Claim rewards',
  'Claim Falcon PL testnet rewards to your wallet.',
)

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
