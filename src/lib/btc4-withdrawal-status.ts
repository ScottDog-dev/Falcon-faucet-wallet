// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
// Pure helpers for any-amount BTC4 deposits/withdrawals and live withdrawal
// status display (Pending / Paid / Challenged / Refunded). No I/O.

export const BTC4_MIN_WITHDRAW_SATS = 10_000
export const BTC4_MIN_WITHDRAW_BTC = 0.0001
export const BTC4_MIN_DEPOSIT_SATS = 10_000
export const BTC4_MIN_DEPOSIT_BTC = 0.0001

export type Btc4WithdrawalBadgeTone = 'amber' | 'sky' | 'emerald' | 'rose' | 'slate'

export type Btc4WithdrawalItem = {
  id: string
  noteId: string
  amountSats: number
  amountBtc: string
  externalTo: string
  rawStatus: string
  label: string
  tone: Btc4WithdrawalBadgeTone
}

export function classifyBtc4WithdrawalStatus(rawStatus: string): {
  label: string
  tone: Btc4WithdrawalBadgeTone
} {
  const s = (rawStatus || '').trim().toLowerCase()
  if (s === 'paidoptimistic' || s === 'paid_optimistic' || s === 'paid') {
    return { label: 'Paid', tone: 'emerald' }
  }
  if (s === 'claimposted' || s === 'claim_posted' || s === 'attested') {
    return { label: 'Paid (confirming)', tone: 'sky' }
  }
  if (s === 'refunded') {
    return { label: 'Refunded', tone: 'slate' }
  }
  if (s === 'challenged') {
    return { label: 'Challenged', tone: 'rose' }
  }
  if (s === 'disproved') {
    return { label: 'Disproved', tone: 'rose' }
  }
  return { label: 'Pending', tone: 'amber' }
}

export function formatSatsAsBtc(sats: number): string {
  const n = Math.max(0, Math.floor(Number.isFinite(sats) ? sats : 0))
  return (n / 1e8).toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
}

/**
 * Validate an any-amount BTC4 withdrawal request. No fixed-size restrictions:
 * any amount >= 0.0001 fBTC (10,000 sats) within user balance and operator
 * liquidity is allowed.
 */
export function validateBtc4WithdrawAmount(
  amountBtc: number,
  availableBtc: number,
  maxSingleBtc?: number | null,
): string | null {
  if (!Number.isFinite(amountBtc) || amountBtc <= 0) {
    return 'Enter an amount to withdraw.'
  }
  const sats = Math.round(amountBtc * 1e8)
  if (!Number.isFinite(sats) || sats < BTC4_MIN_WITHDRAW_SATS) {
    return 'Minimum withdrawal is 0.0001 fBTC (10,000 sats).'
  }
  if (amountBtc > availableBtc + 1e-12) {
    return `Insufficient fBTC balance (available ${availableBtc.toFixed(8)} fBTC).`
  }
  if (maxSingleBtc && maxSingleBtc > 0 && amountBtc > maxSingleBtc + 1e-12) {
    return `Amount exceeds largest single operator capacity (${maxSingleBtc.toFixed(8).replace(/\.?0+$/, '')} BTC). Click Max or split into smaller withdrawals.`
  }
  return null
}

/**
 * Extract BTC4 withdrawals belonging to `account` from the `/api/scan/rails-pools`
 * JSON payload.
 */
export function parseBtc4WithdrawalsForAccount(
  payload: unknown,
  account: string,
): Btc4WithdrawalItem[] {
  const acct = (account || '').trim().toLowerCase()
  if (!acct || !payload || typeof payload !== 'object') return []
  const rails = (payload as { rails?: unknown[] }).rails
  if (!Array.isArray(rails)) return []

  const btcRail = rails.find((r) => {
    if (!r || typeof r !== 'object') return false
    const asset = String((r as { asset?: unknown }).asset || '').toUpperCase()
    return asset === 'BTC4' || asset === 'BTC'
  }) as { withdrawals?: unknown; transfers?: unknown[] } | undefined
  if (!btcRail) return []

  // The live /api/scan/rails-pools feed returns withdrawals as { open, list }.
  const nested = btcRail.withdrawals && typeof btcRail.withdrawals === 'object' && !Array.isArray(btcRail.withdrawals)
    ? (btcRail.withdrawals as { list?: unknown }).list
    : undefined
  const rows: unknown[] = Array.isArray(btcRail.withdrawals)
    ? btcRail.withdrawals
    : Array.isArray(nested)
      ? nested
      : Array.isArray(btcRail.transfers)
        ? btcRail.transfers
        : []

  const out: Btc4WithdrawalItem[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    if (r.kind && r.kind !== 'bridge_out') continue
    const rowAcct = String(r.account || r.from || '').trim().toLowerCase()
    if (rowAcct !== acct) continue
    const rawId = String(r.id || r.note_id || '')
    const noteId = rawId.replace(/^out:/, '')
    const amountSats = Math.max(0, Math.floor(Number(r.amount || 0)))
    const rawStatus = String(r.status || 'AwaitingPegout')
    const { label, tone } = classifyBtc4WithdrawalStatus(rawStatus)
    out.push({
      id: rawId || `out:${noteId}`,
      noteId,
      amountSats,
      amountBtc: formatSatsAsBtc(amountSats),
      externalTo: String(r.external || r.external_to || ''),
      rawStatus,
      label,
      tone,
    })
  }
  return out.reverse()
}
