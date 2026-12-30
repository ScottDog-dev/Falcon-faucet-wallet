// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
'use client'

import { formatPendingBtc, type Tn4AwaitingSignatureSummary } from '@/lib/pending-bridged-deposits'

type Props = {
  summary: Tn4AwaitingSignatureSummary
  onOpenConfirm: () => void
}

/**
 * Non-dismissible wallet prompt shown whenever one or more BTC4 peg-ins are
 * waiting for the user's depositor signature so deposits never sit stuck.
 */
export default function Btc4PendingSignatureBanner({ summary, onOpenConfirm }: Props) {
  if (summary.count <= 0) return null
  const btcLabel = formatPendingBtc(summary.totalSats)
  const heading =
    summary.count === 1
      ? 'BTC deposit waiting for your signature'
      : `${summary.count} BTC deposits waiting for your signature`

  return (
    <div
      role="alert"
      data-testid="btc4-pending-signature-banner"
      className="mb-4 rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <p className="text-sm font-semibold text-amber-200">
            {heading}
            {btcLabel ? ` (${btcLabel} BTC)` : ''}
          </p>
        </div>
        <p className="text-xs text-amber-100/80 mt-1 leading-snug">
          Your BTC4 peg-in ceremony is ready. Confirm and sign now so your deposit does not sit stuck in the queue.
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenConfirm}
        className="shrink-0 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs px-3.5 py-2 transition-colors"
      >
        Confirm &amp; Sign →
      </button>
    </div>
  )
}
