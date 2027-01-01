// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import type { Metadata } from 'next'

export const SITE_URL = 'https://falcon-fpl.com'
export const SITE_NAME = 'Falcon PL'

/** Per-route metadata: title (templated), description, canonical, OG/Twitter. */
export function pageMeta(
  path: string,
  title: string,
  description: string,
  opts?: { index?: boolean },
): Metadata {
  const index = opts?.index !== false
  return {
    // Absolute title + template: keeps "%s · Falcon PL" working for nested routes.
    title: { absolute: `${title} · ${SITE_NAME}`, template: `%s · ${SITE_NAME}` },
    description,
    alternates: { canonical: path },
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      title: `${title} · ${SITE_NAME}`,
      description,
      url: path,
      type: 'website',
      siteName: SITE_NAME,
      images: ['/assets/images/brand/og-image.jpg'],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} · ${SITE_NAME}`,
      description,
      images: ['/assets/images/brand/og-image.jpg'],
    },
  }
}

/** Wallet, claim, and other signed-in surfaces: keep a tab title, never index. */
export function privatePageMeta(path: string, title: string, description: string): Metadata {
  return pageMeta(path, title, description, { index: false })
}
