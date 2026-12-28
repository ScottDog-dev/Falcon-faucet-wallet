// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
'use client'

import { useCallback, useEffect, useState } from 'react'
import type { StoredWallet } from '@/lib/wallet-store'
import { plAccountId } from '@/lib/pl-names'
import { authenticatePasskey } from '@/lib/passkey'
import { decryptSeed } from '@/lib/wallet-crypto'
import {
  baseCheckpointReady,
  baseVaultReady,
  claimBaseWithdrawal,
  depositBase,
  fetchBaseClaims,
  fetchBaseProofBundle,
  fetchBaseSepoliaConfig,
  fetchCheckpointStatus,
  fmtEth,
  fmtUsdc,
  formatCountdown,
  parseClaimBundle,
  BASE_SEPOLIA_DEFAULTS,
  type BaseClaimSummary,
  type BaseSepoliaBridgeConfig,
  type CheckpointStatus,
} from '@/lib/base-bridge'

/**
 * Base Sepolia bridge for fETH and fUSDC (FalconBaseVault + CheckpointBridge).
 * Shows live checkpoint status, Base deposits, and finalized-checkpoint withdrawals.
 * Until the Base Sepolia contracts are deployed and configured, deposits and claims are disabled.
 */
export function BaseBridgePanel({ wallet }: { wallet: StoredWallet }) {
  const [cfg, setCfg] = useState<BaseSepoliaBridgeConfig>(BASE_SEPOLIA_DEFAULTS)
  const [status, setStatus] = useState<CheckpointStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  const [asset, setAsset] = useState<'ETH' | 'USDC'>('ETH')
  const [amount, setAmount] = useState('')
  const [claims, setClaims] = useState<BaseClaimSummary[]>([])
  const [proofApiReady, setProofApiReady] = useState(false)
  const [noteLookup, setNoteLookup] = useState('')
  const [fetchingProof, setFetchingProof] = useState(false)
  const [bundleText, setBundleText] = useState('')
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const falconId = plAccountId(wallet)
  const hasEvm = !!(wallet.evmAddress && wallet.evmEncrypted)
  const vaultReady = baseVaultReady(cfg)
  const checkpointReady = baseCheckpointReady(cfg)

  const refreshStatus = useCallback(async (c: BaseSepoliaBridgeConfig) => {
    if (!baseCheckpointReady(c)) {
      setStatus(null)
      return
    }
    try {
      setStatus(await fetchCheckpointStatus(c))
      setStatusError(null)
    } catch (e: unknown) {
      setStatusError(e instanceof Error ? e.message : 'Checkpoint status unavailable')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const c = await fetchBaseSepoliaConfig()
      if (cancelled) return
      setCfg(c)
      await refreshStatus(c)
      try {
        const res = await fetchBaseClaims(falconId)
        if (!cancelled) {
          setProofApiReady(res.configured)
          setClaims(res.claims)
        }
      } catch {
        // proof API optional; manual JSON paste remains available
      }
    })()
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => {
      cancelled = true
      clearInterval(t)
    }
  }, [refreshStatus])

  async function evmKey(): Promise<string> {
    const { keyBytes } = await authenticatePasskey(wallet.credentialId, wallet.hasPrf)
    return decryptSeed(wallet.evmEncrypted!, keyBytes)
  }

  async function onDeposit() {
    if (busy || !vaultReady) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const key = await evmKey()
      const r = await depositBase({
        cfg,
        evmPrivateKey: key,
        asset,
        amount,
        falconAccount: falconId,
        onStep: setStep,
      })
      setDone(
        'Deposit confirmed: ' + r.txHash + (r.depositId ? ' · deposit id ' + r.depositId : ''),
      )
      setAmount('')
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Deposit failed')
    } finally {
      setBusy(false)
      setStep(null)
    }
  }

  async function onFetchProof(targetNoteId?: string, epoch?: number | null) {
    const nid = (targetNoteId ?? noteLookup).trim()
    if (!nid || fetchingProof) return
    setFetchingProof(true)
    setError(null)
    try {
      const b = await fetchBaseProofBundle(nid, epoch ? { epoch } : undefined)
      setBundleText(JSON.stringify(b, null, 2))
      setNoteLookup(nid)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not fetch proof bundle')
    } finally {
      setFetchingProof(false)
    }
  }

  async function onClaim() {
    if (busy || !vaultReady) return
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const bundle = parseClaimBundle(bundleText)
      const key = await evmKey()
      const r = await claimBaseWithdrawal({ cfg, evmPrivateKey: key, bundle, onStep: setStep })
      setDone('Withdrawal paid on Base Sepolia: ' + r.txHash)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Claim failed')
    } finally {
      setBusy(false)
      setStep(null)
    }
  }

  const remaining = status
    ? Math.max(0, status.windowRemainingSecs - (now - status.checkedAt))
    : 0

  return (
    <section className="card p-4 space-y-3" data-testid="base-bridge-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">Base Sepolia bridge · fETH and fUSDC</h3>
        <span className="text-[10px] uppercase tracking-wide text-slate-500">chain {cfg.chain_id}</span>
      </div>

      {!vaultReady && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          The Base Sepolia bridge is not deployed yet. Deposits and withdrawals open here once its contracts are live.
        </p>
      )}

      <div className="rounded-xl border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-xs text-slate-300 space-y-1" data-testid="base-checkpoint-status">
        <div className="flex justify-between">
          <span className="text-slate-500">Checkpoint status</span>
          {checkpointReady && (
            <button type="button" className="text-brand-500" onClick={() => void refreshStatus(cfg)}>
              Refresh
            </button>
          )}
        </div>
        {!checkpointReady ? (
          <p>No checkpoint bridge configured yet.</p>
        ) : statusError ? (
          <p className="text-red-400">{statusError}</p>
        ) : !status ? (
          <p>Loading…</p>
        ) : (
          <>
            <p>
              Latest checkpoint: epoch {status.latestEpoch} · Falcon height {status.latestHeight}
            </p>
            <p>
              Latest finalized epoch:{' '}
              {status.latestFinalizedEpoch === null ? 'none yet' : status.latestFinalizedEpoch}
            </p>
            <p>
              {status.frozen
                ? 'Latest checkpoint is frozen after a challenge. Withdrawals against it are blocked.'
                : status.pending
                  ? remaining > 0
                    ? 'Challenge window: ' + formatCountdown(remaining) + ' left before epoch ' + status.latestEpoch + ' can finalize'
                    : 'Challenge window closed. Epoch ' + status.latestEpoch + ' is ready to finalize.'
                  : 'Latest checkpoint is finalized.'}
            </p>
          </>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-[10px] uppercase tracking-wide text-slate-500 font-medium">Bridge in from Base Sepolia</div>
        <div className="flex gap-2">
          <select
            value={asset}
            aria-label="Base deposit asset"
            onChange={(e) => setAsset(e.target.value === 'USDC' ? 'USDC' : 'ETH')}
            className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-2 text-xs text-slate-200"
            disabled={busy || !vaultReady}
          >
            <option value="ETH">ETH → fETH</option>
            <option value="USDC">USDC → fUSDC</option>
          </select>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            min="0"
            step="any"
            aria-label="Base deposit amount"
            className="input-field flex-1"
            disabled={busy || !vaultReady}
          />
        </div>
        <p className="text-[11px] text-slate-500">
          Credited to Falcon account {falconId}. Paid from your EVM wallet on Base Sepolia, so it needs Base Sepolia ETH for gas.
        </p>
        <button
          type="button"
          onClick={() => void onDeposit()}
          disabled={busy || !vaultReady || !hasEvm || !(parseFloat(amount) > 0)}
          className="btn-primary w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40"
        >
          {busy ? step ?? 'Working…' : 'Deposit on Base Sepolia'}
        </button>
      </div>

      <div className="space-y-2">
        <div className="text-[10px] uppercase tracking-wide text-slate-500 font-medium">Bridge out to Base Sepolia</div>
        <p className="text-[11px] text-slate-500">
          Paid only after the Falcon checkpoint that includes the withdrawal is finalized. Fetch a proof by note ID or paste a proof bundle JSON.
        </p>
        {proofApiReady && claims.length > 0 && (
          <div className="space-y-1.5" data-testid="base-pending-claims">
            {claims.map((c) => (
              <div
                key={c.noteId}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-700/60 bg-slate-900/50 px-2.5 py-1.5 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="text-slate-200 font-medium truncate">
                    {c.isUsdc ? fmtUsdc(BigInt(c.amount), cfg.usdc_decimals) + ' USDC' : fmtEth(BigInt(c.amount)) + ' ETH'}
                    {c.isRefund ? ' (refund)' : ''} · h={c.height}
                  </div>
                  <div className="text-slate-500 font-mono truncate">{c.noteId.slice(0, 18)}…</div>
                </div>
                <button
                  type="button"
                  disabled={!c.ready || fetchingProof || busy}
                  onClick={() => void onFetchProof(c.noteId, c.checkpointEpoch)}
                  className="shrink-0 rounded-md bg-slate-800 px-2 py-1 text-[11px] text-brand-400 hover:bg-slate-700 disabled:opacity-40"
                >
                  {c.ready ? (fetchingProof ? 'Loading…' : 'Fetch proof') : 'Awaiting cp'}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <input
            type="text"
            value={noteLookup}
            onChange={(e) => setNoteLookup(e.target.value)}
            placeholder="0x… withdrawal note ID (auto-fetch proof)"
            aria-label="Base withdrawal note ID"
            spellCheck={false}
            className="input-field flex-1 font-mono text-xs"
            disabled={busy || fetchingProof}
          />
          <button
            type="button"
            onClick={() => void onFetchProof()}
            disabled={busy || fetchingProof || !noteLookup.trim()}
            className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            {fetchingProof ? 'Fetching…' : 'Fetch proof'}
          </button>
        </div>
        <textarea
          value={bundleText}
          onChange={(e) => setBundleText(e.target.value)}
          placeholder="Withdrawal proof bundle (JSON)"
          aria-label="Withdrawal proof bundle"
          spellCheck={false}
          rows={4}
          className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 font-mono text-xs text-slate-200"
          disabled={busy || !vaultReady}
        />
        <button
          type="button"
          onClick={() => void onClaim()}
          disabled={busy || !vaultReady || !hasEvm || !bundleText.trim()}
          className="btn-primary w-full disabled:opacity-40"
        >
          {busy ? step ?? 'Working…' : 'Claim withdrawal on Base Sepolia'}
        </button>
      </div>

      {!hasEvm && <p className="text-xs text-slate-500">Open Multi-chain ETH first to create your EVM wallet.</p>}
      {error && <p className="text-xs text-red-400 break-words">{error}</p>}
      {done && (
        <p className="text-xs text-emerald-400 break-all">
          {done.split('0x').length > 1 ? (
            <>
              {done.slice(0, done.indexOf('0x'))}
              <a
                className="underline"
                href={cfg.explorer_url + '/tx/0x' + done.split('0x')[1].split(' ')[0]}
                target="_blank"
                rel="noreferrer"
              >
                {'0x' + done.split('0x')[1].split(' ')[0]}
              </a>
              {done.slice(done.indexOf('0x') + 2 + done.split('0x')[1].split(' ')[0].length)}
            </>
          ) : (
            done
          )}
        </p>
      )}
    </section>
  )
}
