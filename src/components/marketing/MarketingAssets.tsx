// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
'use client'

import { useEffect } from 'react'

/**
 * Loads the existing marketing stylesheet and interactions, then removes them
 * on leave so the homepage reset does not leak onto wallet and other routes.
 */
export default function MarketingAssets() {
  useEffect(() => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/marketing/styles.css'
    link.id = 'marketing-styles'
    document.head.appendChild(link)

    const script = document.createElement('script')
    script.src = '/marketing/main.js'
    script.async = true
    script.id = 'marketing-main'
    document.body.appendChild(script)

    return () => {
      document.getElementById('marketing-styles')?.remove()
      document.getElementById('marketing-main')?.remove()
      document.body.style.overflow = ''
    }
  }, [])

  return (
    <noscript>
      {/* Without JS the marketing stylesheet never loads, so keep the copy visible. */}
      <style>{`.marketing-root .reveal,.marketing-root .reveal-load{opacity:1;transform:none}`}</style>
    </noscript>
  )
}
