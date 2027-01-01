// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import type { Metadata } from 'next'
import MarketingHomePage from '@/components/marketing/MarketingHome'
import { SITE_NAME, SITE_URL } from '@/lib/seo'

const HOME_TITLE = 'Falcon PL — A quantum-safe participation ledger'
const HOME_DESCRIPTION =
  'Pre-public Falcon testnet. Test tokens have no cash value. Post-quantum signatures from genesis. Try the wallet, faucet and explorer on Falcon testnet.'

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    url: '/',
    type: 'website',
    siteName: SITE_NAME,
    images: ['/assets/images/brand/og-image.jpg'],
  },
  twitter: {
    card: 'summary_large_image',
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    images: ['/assets/images/brand/og-image.jpg'],
  },
  metadataBase: new URL(SITE_URL),
}

export default function HomePage() {
  return <MarketingHomePage />
}
