// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatUnits, parseUnits } from 'ethers'
import type { StoredWallet } from '@/lib/wallet-store'
import { plAccountId } from '@/lib/pl-names'
import { authenticatePasskey } from '@/lib/passkey'
import { decryptSeed } from '@/lib/wallet-crypto'
import { signBaseWithdraw, signEthPqWithdraw } from '@/lib/pl-wallet-sign'
import { fetchSequenceInfo } from '@/lib/wallet-submit'
import { loadPendingPegOut, submitExact } from '@/lib/pl-dest-lock'
import type { NetworkKey } from '@/lib/networks'
import { fetchBridgeFalconBalance, pollBridgeFalconBalance } from '@/lib/bridge-balance-poll'
import {
  BASE_SEPOLIA_BUNDLED,
  ETH_SEPOLIA_PQ_BUNDLED,
  baseCheckpointReady,
  baseVaultReady,
  checkBaseClaim,
  claimBaseWithdrawal,
  estimateBridgeDepositGas,
  depositBase,
  fetchBaseBalances,
  fetchBaseClaims,
  fetchBaseProofBundle,
  fetchBaseSepoliaConfig,
  fetchEthSepoliaPqConfig,
  fetchCheckpointStatus,
  formatCountdown,
  parseClaimBundle,
  type BaseClaimCheck,
  type BaseClaimSummary,
  type CheckpointStatus,
} from '@/lib/base-bridge'

import {
  cachedClaimTx,
  checkClaimsPaid,
  claimKey,
  findClaimTransactions,
  rememberClaimTx,
} from '@/lib/bridge-claim-status'

type Asset = 'ETH' | 'USDC'
interface PendingBurn {
  rawJson: string
  txId: string
  sequence: number
  amount: string
  previousNotes: string[] | null
}

function fmt(n: string | number | bigint, decimals = 6): string {
  const v = Number(n)
  return Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: decimals }) : '—'
}
function enteredEth(text: string): bigint {
  try {
    const v = parseUnits(text.trim() || '0', 18)
    return v > 0n ? v : 0n
  } catch {
    return 0n
  }
}
function formatGasEth(wei: bigint): string {
  const v = Number(formatUnits(wei, 18))
  if (v > 0 && v < 0.00000001) return v.toExponential(2)
  return Number(v.toPrecision(2)).toLocaleString(undefined, { maximumFractionDigits: 10 })
}
function norm(n: string): string {
  return n.toLowerCase().startsWith('0x') ? n.toLowerCase() : '0x' + n.toLowerCase()
}
function message(e: unknown, fallback: string): string {
  const m = e instanceof Error ? e.message : fallback
  if (/NotAllowedError|timed out or was not allowed/i.test(m)) return 'Passkey prompt was cancelled or timed out. Try again.'
  const short = (e as { shortMessage?: unknown } | null)?.shortMessage
  return typeof short === 'string' ? short : m
}
function readPending(key: string): PendingBurn | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as PendingBurn) : null
  } catch {
    return null
  }
}

/** Inner form for the existing ETH and USDC options in the shared Bridge panel. */
export function BaseBridgeForm({
  wallet,
  asset,
  chain = 'base',
  direction,
  networkKey,
  falconBalance: currentFalconBalance,
  legacyFalconBalance,
  falconLoading,
  falconError,
  onRefreshFalcon,
  onBusyChange,
  legacy,
}: {
  wallet: StoredWallet
  asset: Asset
  chain?: 'base' | 'ethereum'
  direction: 'deposit' | 'withdraw'
  networkKey: NetworkKey
  falconBalance: number
  legacyFalconBalance?: number
  falconLoading: boolean
  falconError: string | null
  onRefreshFalcon: () => void
  onBusyChange: (busy: boolean) => void
  legacy?: ReactNode
}) {
  const isEth = chain === 'ethereum'
  const bundled = isEth ? ETH_SEPOLIA_PQ_BUNDLED : BASE_SEPOLIA_BUNDLED
  const chainLabel = isEth ? 'Ethereum Sepolia' : 'Base Sepolia'
  const [cfg, setCfg] = useState(bundled)
  const [status, setStatus] = useState<CheckpointStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  const [balances, setBalances] = useState<{ eth: bigint; usdc: bigint } | null>(null)
  const [gasRequired, setGasRequired] = useState<bigint | null>(null)
  const [gasInsufficient, setGasInsufficient] = useState(false)
  const [balanceLoading, setBalanceLoading] = useState(false)
  const [balanceError, setBalanceError] = useState(false)
  const [amount, setAmount] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [claims, setClaims] = useState<BaseClaimSummary[]>([])
  const [paymentStates, setPaymentStates] = useState<Record<string, { paid: boolean | null; tx?: string }>>({})
  const [noteLookup, setNoteLookup] = useState('')
  const [fetchingProof, setFetchingProof] = useState(false)
  const [bundleText, setBundleText] = useState('')
  const [claimCheck, setClaimCheck] = useState<BaseClaimCheck | null>(null)
  const [claimCheckError, setClaimCheckError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ text: string; tx?: string } | null>(null)
  const lock = useRef(false)

  const falconId = plAccountId(wallet)
  const hasEvm = !!(wallet.evmAddress && wallet.evmEncrypted)
  const ready = baseVaultReady(cfg)
  const decimals = asset === 'ETH' ? 18 : cfg.usdc_decimals
  const [separateActive, setSeparateActive] = useState<boolean | null>(null)
  const legacyBase = !isEth && separateActive === false
  const falconBalance = legacyBase && legacyFalconBalance !== undefined ? legacyFalconBalance : currentFalconBalance
  const falconSymbol = isEth || legacyBase ? (asset === 'ETH' ? 'fETH' : 'fUSDC') : (asset === 'ETH' ? 'fETH.b' : 'fUSDC.b')
  const sourceLabel = isEth ? 'Ethereum' : 'Base'
  // Keep the original Base key so withdrawals saved before the split are not lost.
  const pendingKey = isEth
    ? 'falcon-evm-withdraw-pending-v1|' + chain + '|' + bundled.vault.toLowerCase() + '|' + falconId.toLowerCase() + '|' + asset
    : 'falcon-base-withdraw-pending-v1|' + bundled.vault.toLowerCase() + '|' + falconId.toLowerCase() + '|' + asset
  const [pending, setPending] = useState<PendingBurn | null>(null)

  const loadClaims = useCallback(async () => {
    // /base-claims also reports activation and is available through the existing gateway.
    const activation = fetchBaseClaims(falconId, 'base');
    const claimsReq = chain === 'base' ? activation : fetchBaseClaims(falconId, chain);
    await Promise.all([
      activation.then((s) => {
        if (s.configured) setSeparateActive(s.separateActive === true);
      }).catch(() => {
        // The action itself checks activation again before signing.
      }),
      claimsReq.then((res) => {
        setClaims(res.claims.filter((c) => (c.isUsdc ? 'USDC' : 'ETH') === asset));
      }).catch(() => {
        // Manual note ID and pasted proof remain available.
      }),
    ]);
  }, [falconId, asset, chain]);

  const refreshStatus = useCallback(async () => {
    try {
      const c = isEth ? await fetchEthSepoliaPqConfig() : await fetchBaseSepoliaConfig()
      setCfg(c)
      setStatus(await fetchCheckpointStatus(c))
      setStatusError(null)
    } catch (e) {
      setStatusError(message(e, 'Checkpoint status unavailable'))
    }
  }, [isEth])

  const refreshBalances = useCallback(async () => {
    if (!wallet.evmAddress) return
    setBalanceLoading(true)
    try {
      setBalances(await fetchBaseBalances(cfg, wallet.evmAddress))
      setBalanceError(false)
    } catch {
      setBalanceError(true)
    } finally {
      setBalanceLoading(false)
    }
  }, [cfg, wallet.evmAddress])

  useEffect(() => {
    setPending(readPending(pendingKey))
    void refreshStatus()
    void loadClaims()
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    const p = setInterval(() => {
      void refreshStatus()
      void loadClaims()
    }, 60000)
    return () => {
      clearInterval(t)
      clearInterval(p)
    }
  }, [pendingKey, refreshStatus, loadClaims])

  useEffect(() => {
    void refreshBalances()
  }, [refreshBalances])

  useEffect(() => {
    if (direction !== 'withdraw' || !baseVaultReady(cfg) || claims.length === 0) return
    let cancelled = false
    const current = cfg
    void (async () => {
      const states = await checkClaimsPaid(current, claims)
      if (cancelled) return
      setPaymentStates((prev) => {
        const next = { ...prev }
        for (const c of claims) {
          const key = claimKey(current, c.noteId)
          // A temporary RPC failure must not turn a confirmed payment back into an unpaid one.
          const paid = prev[key]?.paid === true ? true : states[key] ?? null
          next[key] = { paid, tx: paid ? cachedClaimTx(current, c.noteId) : undefined }
        }
        return next
      })
      const paidClaims = claims.filter((c) => states[claimKey(current, c.noteId)] === true)
      if (!paidClaims.length) return
      await findClaimTransactions(current, paidClaims).catch(() => {})
      if (cancelled) return
      setPaymentStates((prev) => {
        const next = { ...prev }
        for (const c of paidClaims) {
          const key = claimKey(current, c.noteId)
          next[key] = { paid: true, tx: cachedClaimTx(current, c.noteId) }
        }
        return next
      })
    })()
    return () => { cancelled = true }
    // Config is refreshed periodically; only restart when its network changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claims, direction, cfg.chain_id, cfg.rpc_url, cfg.vault])

  function paymentFor(note: string) {
    return paymentStates[claimKey(cfg, note)]
  }

  const falconCurrency = isEth || legacyBase ? asset : asset === 'ETH' ? 'BASE_ETH' : 'BASE_USDC'
  const refreshFalconRef = useRef(onRefreshFalcon)
  refreshFalconRef.current = onRefreshFalcon
  const refreshSourceRef = useRef(refreshBalances)
  refreshSourceRef.current = refreshBalances
  const falconBalanceRef = useRef(falconBalance)
  falconBalanceRef.current = falconBalance
  const stopPollingRef = useRef<(() => void) | null>(null)
  const followUpTimers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => () => {
    stopPollingRef.current?.()
    followUpTimers.current.forEach((t) => clearTimeout(t))
    followUpTimers.current = []
  }, [])

  function refreshAfterSubmit(action: 'deposit' | 'withdraw' | 'claim') {
    stopPollingRef.current?.()
    stopPollingRef.current = null
    followUpTimers.current.forEach((t) => clearTimeout(t))
    followUpTimers.current = []
    void refreshSourceRef.current()
    refreshFalconRef.current()
    followUpTimers.current.push(setTimeout(() => {
      void refreshSourceRef.current()
      refreshFalconRef.current()
    }, 4000))
    if (action === 'claim') return
    const before = falconBalanceRef.current
    stopPollingRef.current = pollBridgeFalconBalance({
      direction: action,
      before,
      read: async () => {
        // The initial refresh may already have picked up the new balance.
        if (falconBalanceRef.current !== before) return falconBalanceRef.current
        return fetchBridgeFalconBalance(falconId, networkKey, falconCurrency)
      },
      onChange: () => {
        refreshFalconRef.current()
        void refreshSourceRef.current()
      },
    })
  }

  const [gasNonce, setGasNonce] = useState(0)
  useEffect(() => {
    setGasRequired(null)
    setGasInsufficient(false)
  }, [cfg.chain_id, asset, wallet.evmAddress])

  useEffect(() => {
    if (direction !== 'deposit' || !ready || !wallet.evmAddress) return
    let cancelled = false
    const address = wallet.evmAddress
    const timer = setTimeout(() => {
      estimateBridgeDepositGas({ cfg, address, falconAccount: falconId, asset, amount })
        .then((estimate) => {
          if (cancelled) return
          setGasRequired(estimate.required)
          setGasInsufficient(false)
        })
        .catch((e: unknown) => {
          if (cancelled) return
          const code = (e as { code?: string } | null)?.code
          const detail = e instanceof Error ? e.message : ''
          if (code === 'INSUFFICIENT_FUNDS' || /insufficient funds/i.test(detail)) {
            setGasInsufficient(true)
          }
          // If the RPC is briefly unavailable, keep the last estimate rather than inventing a threshold.
        })
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [direction, ready, wallet.evmAddress, cfg, falconId, asset, amount, gasNonce])

  // Re-estimate when the wallet's balances change or the user refreshes them.
  useEffect(() => {
    if (balances) setGasNonce((n) => n + 1)
  }, [balances])

  useEffect(() => {
    if (direction !== 'deposit') return
    const t = setInterval(() => setGasNonce((n) => n + 1), 60000)
    return () => clearInterval(t)
  }, [direction])

  useEffect(() => {
    setError(null)
    setDone(null)
  }, [direction])

  let bundle = null
  let bundleError: string | null = null
  if (bundleText.trim()) {
    try {
      bundle = parseClaimBundle(bundleText)
      if (bundle.isUsdc !== (asset === 'USDC')) {
        bundleError = 'This proof is for ' + (bundle.isUsdc ? 'fUSDC' : 'fETH') + '. Select that asset to claim it.'
        bundle = null
      }
    } catch (e) {
      bundleError = message(e, 'Proof bundle is not valid')
    }
  }

  useEffect(() => {
    let cancelled = false
    setClaimCheck(null)
    setClaimCheckError(null)
    if (!bundleText.trim()) return
    const t = setTimeout(() => {
      let b
      try {
        b = parseClaimBundle(bundleText)
      } catch {
        return
      }
      void checkBaseClaim(cfg, b)
        .then((c) => { if (!cancelled) setClaimCheck(c) })
        .catch((e) => { if (!cancelled) setClaimCheckError(message(e, 'Could not check this withdrawal')) })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [bundleText, cfg, status?.checkedAt])

  async function evmKey(): Promise<string> {
    const { keyBytes } = await authenticatePasskey(wallet.credentialId, wallet.hasPrf)
    return decryptSeed(wallet.evmEncrypted!, keyBytes)
  }

  async function run(fallback: string, fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    onBusyChange(true)
    setError(null)
    setDone(null)
    try {
      await fn()
    } catch (e) {
      setError(message(e, fallback))
    } finally {
      lock.current = false
      setBusy(false)
      onBusyChange(false)
      setStep(null)
    }
  }

  const source = balances ? (asset === 'ETH' ? balances.eth : balances.usdc) : null
  const sourceText = source === null ? '' : formatUnits(source, decimals)

  function exactAmount(text: string): bigint {
    try {
      const v = parseUnits(text.trim(), decimals)
      if (v <= 0n || v > 18446744073709551615n) throw new Error('range')
      return v
    } catch {
      throw new Error(asset === 'ETH' ? 'Enter a valid ETH amount (up to 18.44 ETH per transfer).' : 'Enter a valid USDC amount.')
    }
  }

  async function onDeposit() {
    await run('Deposit failed', async () => {
      if (!ready || !hasEvm) throw new Error('Open Multi-chain ETH first')
      const v = exactAmount(amount)
      if (isEth) {
        const s = await fetchBaseClaims(falconId, 'base')
        if (s.configured) setSeparateActive(s.separateActive === true)
        if (!s.separateActive) throw new Error('The Ethereum Sepolia bridge is not active yet. Try again later.')
      }
      if (source !== null && v > source) throw new Error('Not enough ' + asset + ' on ' + chainLabel)
      setStep('Waiting for passkey…')
      const key = await evmKey()
      const r = await depositBase({
        cfg,
        evmPrivateKey: key,
        asset,
        amount: amount.trim(),
        falconAccount: falconId,
        onStep: setStep,
      })
      setDone({ text: 'Deposit confirmed. ' + falconSymbol + ' will be credited to ' + falconId + '.', tx: r.txHash })
      setAmount('')
      refreshAfterSubmit('deposit')
    })
  }

  function clearPending() {
    localStorage.removeItem(pendingKey)
    setPending(null)
  }

  async function finishBurn(p: PendingBurn) {
    // Link the new withdrawal to its proof when Falcon has recorded it.
    for (let i = 0; i < 8; i++) {
      try {
        const res = await fetchBaseClaims(falconId, chain)
        const mine = res.claims.filter((c) => (c.isUsdc ? 'USDC' : 'ETH') === asset)
        setClaims(mine)
        if (p.previousNotes) {
          const found = mine.find(
            (c) => !c.isRefund && !p.previousNotes!.includes(norm(c.noteId)) && BigInt(c.amount) === BigInt(p.amount),
          )
          if (found) {
            setNoteLookup(norm(found.noteId))
            return
          }
        }
      } catch {
        // The withdrawal list refreshes separately.
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
  }

  async function onWithdraw() {
    await run('Bridge out failed', async () => {
      if (!ready || !baseCheckpointReady(cfg) || !hasEvm) throw new Error('Open Multi-chain ETH first')
      if (loadPendingPegOut(falconId, asset)) {
        throw new Error('An earlier ' + falconSymbol + ' withdrawal is still pending. Finish it before starting a new one.')
      }
      let p = readPending(pendingKey)
      if (p) {
        const seq = await fetchSequenceInfo(falconId, networkKey)
        if (seq.sequence <= p.sequence) {
          setStep('Resending withdrawal…')
          await submitExact(p.rawJson, networkKey)
        }
      } else {
        const v = exactAmount(withdrawAmount)
        const activation = await fetchBaseClaims(falconId, 'base')
        if (!activation.configured && isEth) {
          throw new Error('Could not check whether the Ethereum Sepolia bridge is active. Try again.')
        }
        // An unconfigured proof service keeps the previous Base behaviour only if
        // the separated balance is absent; prefer checking activation when possible.
        const active = activation.configured ? activation.separateActive === true : true
        if (activation.configured) setSeparateActive(active)
        if (isEth && !active) throw new Error('The Ethereum Sepolia bridge is not active yet. Try again later.')
        const useLegacyBase = !isEth && !active
        const available = useLegacyBase && legacyFalconBalance !== undefined ? legacyFalconBalance : currentFalconBalance
        if (Number(withdrawAmount) > available) {
          throw new Error('Not enough ' + falconSymbol + ' on Falcon')
        }
        setStep('Waiting for passkey…')
        const { keyBytes } = await authenticatePasskey(wallet.credentialId, wallet.hasPrf)
        const falconSecret = await decryptSeed(wallet.encrypted, keyBytes)
        const seq = await fetchSequenceInfo(falconId, networkKey)
        let previousNotes: string[] | null = null
        try {
          previousNotes = (await fetchBaseClaims(falconId, chain)).claims.map((c) => norm(c.noteId))
        } catch {
          previousNotes = null
        }
        const tx = isEth
          ? await signEthPqWithdraw({
              account: falconId,
              sequence: seq.sequence,
              asset,
              amount: v,
              externalTo: wallet.evmAddress!,
              falconSecret,
            })
          : await signBaseWithdraw({
              account: falconId,
              sequence: seq.sequence,
              asset: !active ? asset : asset === 'ETH' ? 'BASE_ETH' : 'BASE_USDC',
              amount: v,
              externalTo: wallet.evmAddress!,
              falconSecret,
            })
        if (!tx.rawJson) throw new Error('Could not sign withdrawal')
        p = { rawJson: tx.rawJson, txId: tx.tx_id, sequence: seq.sequence, amount: v.toString(), previousNotes }
        // Store before broadcasting so an uncertain response can only resend the same signed transaction.
        localStorage.setItem(pendingKey, JSON.stringify(p))
        setPending(p)
        setStep('Sending withdrawal on Falcon testnet…')
        const res = await fetch('/api/wallet/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tx_json: p.rawJson, network: networkKey }),
        })
        const out = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string; message?: string }
        if (!res.ok || out.success === false) {
          if (res.status === 422 || res.status === 403 || res.status === 429) clearPending()
          throw new Error(out.error || out.message || 'Withdrawal submission failed (' + res.status + ')')
        }
      }
      clearPending()
      setWithdrawAmount('')
      setBundleText('')
      setDone({ text: 'Bridge out submitted. Once Falcon includes it in a finalized checkpoint, you can claim ' + asset + ' on ' + chainLabel + ' here.' })
      refreshAfterSubmit('withdraw')
      setStep('Looking for your withdrawal…')
      await finishBurn(p)
      refreshFalconRef.current()
      void refreshSourceRef.current()
    })
  }

  async function onFetchProof() {
    const nid = noteLookup.trim()
    if (!nid || fetchingProof) return
    setFetchingProof(true)
    setError(null)
    setBundleText('')
    try {
      const found = claims.find((c) => norm(c.noteId) === norm(nid))
      const b = await fetchBaseProofBundle(nid, { ...(found?.checkpointEpoch ? { epoch: found.checkpointEpoch } : {}), chain })
      setBundleText(JSON.stringify(b, null, 2))
    } catch (e) {
      setError(message(e, 'Could not fetch proof bundle'))
    } finally {
      setFetchingProof(false)
    }
  }

  async function onClaim() {
    await run('Claim failed', async () => {
      const b = parseClaimBundle(bundleText)
      if (b.isUsdc !== (asset === 'USDC')) throw new Error('This proof is for a different asset')
      const current = cfg
      const checked = await checkClaimsPaid(current, [{ noteId: b.noteId, isRefund: b.isRefund === true, dest: b.dest }])
      const keyId = claimKey(current, b.noteId)
      if (checked[keyId] === true || paymentFor(b.noteId)?.paid === true) {
        setPaymentStates((prev) => ({ ...prev, [keyId]: { paid: true, tx: cachedClaimTx(current, b.noteId) } }))
        void loadClaims()
        throw new Error('This withdrawal has already been paid')
      }
      setStep('Waiting for passkey…')
      const key = await evmKey()
      // claimBaseWithdrawal resolves the checkpoint index on Base; the API proof's cpIndex is not used.
      const r = await claimBaseWithdrawal({ cfg, evmPrivateKey: key, bundle: b, onStep: setStep })
      rememberClaimTx(current, b.noteId, r.txHash)
      setPaymentStates((prev) => ({ ...prev, [keyId]: { paid: true, tx: r.txHash } }))
      setDone({ text: 'Withdrawal paid on ' + chainLabel + '.', tx: r.txHash })
      setBundleText('')
      setNoteLookup('')
      refreshAfterSubmit('claim')
      void loadClaims()
    })
  }

  const remaining = status ? Math.max(0, status.windowRemainingSecs - (now - status.checkedAt)) : 0
  // Keep the previous reserve only until a live gas estimate is available.
  const gasReserve = gasRequired ?? 1500000000000000n
  const lowGas =
    balances !== null &&
    (gasInsufficient ||
      balances.eth === 0n ||
      (gasRequired !== null && balances.eth < gasRequired) ||
      (gasRequired !== null && asset === 'ETH' && enteredEth(amount) + gasRequired > balances.eth))

  return (
    <div className="space-y-4" data-testid="base-bridge-form">
      {isEth && separateActive === false && (
        <p className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
          The Ethereum Sepolia bridge will be available after the next Falcon testnet upgrade.
        </p>
      )}
      {direction === 'deposit' ? (
        <>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-emerald-300">{asset} ({sourceLabel}) → {falconSymbol}</div>
              <button
                type="button"
                onClick={() => { void refreshBalances(); onRefreshFalcon(); void refreshStatus() }}
                disabled={balanceLoading || falconLoading}
                className="text-xs px-2.5 py-1 rounded-md bg-slate-800 text-emerald-400 hover:bg-slate-700 disabled:opacity-40"
              >
                {balanceLoading || falconLoading ? '…' : 'Refresh'}
              </button>
            </div>
            <div className="text-2xl font-bold text-white font-mono">
              {source === null ? (balanceLoading ? '…' : '—') : fmt(sourceText)} {asset}
            </div>
            <p className="text-xs text-slate-500">Available on Multi-chain · {chainLabel}</p>
            {lowGas && (
              <p className="text-xs text-amber-400/90">
                Low ETH for gas on {chainLabel}
                {gasRequired !== null && <> · estimated up to {formatGasEth(gasRequired)} ETH</>}
              </p>
            )}
            {balanceError && <p className="text-xs text-amber-400/90">Could not load balance</p>}
          </div>

          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-200/90 flex justify-between gap-2">
            <span>{falconSymbol} ready</span>
            <span className="font-mono tabular-nums">{falconLoading ? '…' : fmt(falconBalance)}</span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-medium">Amount</div>
            <label htmlFor="base-deposit-amount" className="text-xs text-slate-400">{asset}</label>
            <input
              id="base-deposit-amount"
              type="number"
              value={amount}
              onChange={(e) => { setAmount(e.target.value); setError(null) }}
              placeholder="0.00"
              min="0.000001"
              step="any"
              className="input-field"
              disabled={busy || !ready || !hasEvm}
            />
            <div className="flex justify-between text-xs text-slate-600">
              <span>{source !== null ? 'Available ' + fmt(sourceText) + ' ' + asset : ''}</span>
              {ready && hasEvm && source !== null && (asset === 'ETH' ? source > gasReserve : source > 0n) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    let max = asset === 'ETH' ? source - gasReserve : source
                    if (max > 18446744073709551615n) max = 18446744073709551615n
                    setAmount(formatUnits(max, decimals))
                  }}
                  className="text-brand-500"
                >
                  Max
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onDeposit()}
            disabled={busy || !ready || !hasEvm || !(parseFloat(amount) > 0)}
            className="btn-primary flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500"
          >
            {busy ? step ?? 'Signing…' : 'Bridge in'}
          </button>
        </>
      ) : (
        <>
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-amber-300">{falconSymbol} → {asset} ({sourceLabel})</div>
              <button
                type="button"
                onClick={() => { onRefreshFalcon(); void loadClaims(); void refreshStatus() }}
                disabled={falconLoading}
                className="text-xs px-2.5 py-1 rounded-md bg-slate-800 text-amber-400 hover:bg-slate-700 disabled:opacity-40"
              >
                {falconLoading ? '…' : 'Refresh'}
              </button>
            </div>
            <div className="text-2xl font-bold text-white font-mono">
              {falconLoading ? '…' : fmt(falconBalance, asset === 'ETH' ? 8 : 4)} {falconSymbol}
            </div>
            <p className="text-xs text-slate-500">Available on Falcon</p>
            {falconError && <p className="text-xs text-amber-400/90">Could not load Falcon balance</p>}
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-medium">Amount</div>
            <label htmlFor="base-withdraw-amount" className="text-xs text-slate-400">{falconSymbol}</label>
            <input
              id="base-withdraw-amount"
              type="number"
              value={pending ? formatUnits(pending.amount, decimals) : withdrawAmount}
              onChange={(e) => { setWithdrawAmount(e.target.value); setError(null) }}
              placeholder="0.00"
              min="0.000001"
              step="any"
              className="input-field"
              disabled={busy || !ready || !!pending}
            />
            <div className="flex justify-between text-xs text-slate-600">
              <span>{falconBalance > 0 ? 'Available: ' + fmt(falconBalance, asset === 'ETH' ? 8 : 4) + ' ' + falconSymbol : 'No ' + falconSymbol + ' balance'}</span>
              {falconBalance > 0 && !pending && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const d = Math.min(decimals, 12)
                    const scale = 10 ** d
                    const fixed = (Math.floor(falconBalance * scale) / scale).toFixed(d).replace(/\.?0+$/, '')
                    setWithdrawAmount(fixed)
                  }}
                  className="text-brand-500"
                >
                  Max
                </button>
              )}
            </div>
          </div>
          {wallet.evmAddress && (
            <p className="text-[11px] text-slate-500 font-mono truncate" title={wallet.evmAddress}>
              → {wallet.evmAddress.slice(0, 10)}…{wallet.evmAddress.slice(-6)} · {chainLabel}
            </p>
          )}
          <button
            type="button"
            onClick={() => void onWithdraw()}
            disabled={busy || !ready || !hasEvm || (!pending && (!(parseFloat(withdrawAmount) > 0) || parseFloat(withdrawAmount) > falconBalance))}
            className="btn-primary flex items-center justify-center gap-2"
          >
            {busy ? step ?? 'Signing…' : pending ? 'Retry pending Bridge out' : 'Bridge out'}
          </button>

          <div className="space-y-2" data-testid="base-claim-section">
            <div className="text-[10px] uppercase tracking-wide text-slate-500 font-medium">Claim withdrawal</div>
            <p className="text-[11px] text-slate-500">
              Paid only after the Falcon checkpoint that includes the withdrawal is finalized. Fetch a proof by note ID or paste a proof bundle.
            </p>
            {claims.length > 0 && (
              <div className="space-y-1.5" data-testid="base-pending-claims">
                {claims.map((c) => (
                  <div key={c.noteId} className="flex items-center justify-between gap-2 rounded-lg border border-slate-700/60 bg-slate-900/50 px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-slate-200 font-medium truncate">
                        {formatUnits(BigInt(c.amount), decimals)} {asset}{c.isRefund ? ' (refund)' : ''} · h={c.height}
                      </div>
                      <div className="text-slate-500 font-mono truncate">{c.noteId.slice(0, 18)}…</div>
                    </div>
                    {paymentFor(c.noteId)?.paid ? (
                      <div className="shrink-0 text-right text-emerald-300" data-testid="base-claim-paid">
                        <div className="font-medium">{c.isRefund ? 'Refunded' : 'Paid'}</div>
                        {paymentFor(c.noteId)?.tx && (
                          <a
                            className="underline"
                            href={cfg.explorer_url + '/tx/' + paymentFor(c.noteId)?.tx}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View claim transaction
                          </a>
                        )}
                      </div>
                    ) : (
                      <div className="shrink-0 text-right">
                      <button
                        type="button"
                        disabled={!c.ready || fetchingProof || busy || !paymentFor(c.noteId)}
                        onClick={() => {
                          setNoteLookup(norm(c.noteId))
                          setFetchingProof(true)
                          setError(null)
                          setBundleText('')
                          void fetchBaseProofBundle(c.noteId, { ...(c.checkpointEpoch ? { epoch: c.checkpointEpoch } : {}), chain })
                            .then((b) => setBundleText(JSON.stringify(b, null, 2)))
                            .catch((e) => setError(message(e, 'Could not fetch proof bundle')))
                            .finally(() => setFetchingProof(false))
                        }}
                        className="shrink-0 rounded-md bg-slate-800 px-2 py-1 text-[11px] text-brand-400 hover:bg-slate-700 disabled:opacity-40"
                      >
                        {!paymentFor(c.noteId) ? 'Checking…' : c.ready ? 'Fetch proof' : 'Awaiting checkpoint'}
                      </button>
                        {paymentFor(c.noteId)?.paid === null && (
                          <div className="mt-1 text-amber-400">Payment status unavailable</div>
                        )}
                      </div>
                    )}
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
                aria-label={sourceLabel + ' withdrawal note ID'}
                spellCheck={false}
                className="input-field flex-1 min-w-0 font-mono text-xs"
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
              rows={bundleText ? 4 : 2}
              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 font-mono text-xs text-slate-200"
              disabled={busy || !ready}
            />
            {bundle && (
              <div className="text-xs text-slate-300 space-y-1" data-testid="base-claim-check">
                <p>Proof for {formatUnits(BigInt(bundle.amount), decimals)} {asset}{bundle.epoch ? ' · epoch ' + bundle.epoch : ''}</p>
                {claimCheckError ? (
                  <p className="text-amber-400">{claimCheckError}</p>
                ) : !claimCheck ? (
                  <p className="text-slate-500">Checking on {chainLabel}…</p>
                ) : claimCheck.paid ? (
                  <p>
                    This withdrawal has already been paid.{' '}
                    {cachedClaimTx(cfg, bundle.noteId) && (
                      <a className="underline" href={cfg.explorer_url + '/tx/' + cachedClaimTx(cfg, bundle.noteId)} target="_blank" rel="noopener noreferrer">View claim transaction</a>
                    )}
                  </p>
                ) : claimCheck.frozen ? (
                  <p className="text-amber-400">This checkpoint is frozen after a challenge. Withdrawals against it are blocked.</p>
                ) : claimCheck.finalized ? (
                  <p className="text-emerald-300">Ready to claim on {chainLabel}.</p>
                ) : (
                  <p className="text-amber-400">
                    {claimCheck.waitSecs > 0
                      ? 'Waiting for checkpoint finalization. Challenge window: ' + formatCountdown(claimCheck.waitSecs) + ' left.'
                      : 'Waiting for checkpoint finalization.'}
                  </p>
                )}
              </div>
            )}
            {bundleError && <p className="text-xs text-amber-400">{bundleError}</p>}
            <button
              type="button"
              onClick={() => void onClaim()}
              disabled={
                busy || fetchingProof || !ready || !hasEvm || !bundle ||
                Boolean(bundle && paymentFor(bundle.noteId)?.paid) ||
                (!!claimCheck && (claimCheck.paid || claimCheck.frozen || !claimCheck.finalized))
              }
              className="btn-primary w-full disabled:opacity-40"
            >
              {busy ? step ?? 'Working…' : bundle && (paymentFor(bundle.noteId)?.paid || claimCheck?.paid) ? 'Paid' : 'Claim withdrawal on ' + chainLabel}
            </button>
          </div>
        </>
      )}

      {!ready && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          The {chainLabel} bridge is not available right now.
        </p>
      )}

      <details className="text-[10px] text-slate-500">
        <summary className="cursor-pointer hover:text-slate-300">Details</summary>
        <div className="mt-2 space-y-1.5">
          <div>
            Lock:{' '}
            <a href={cfg.explorer_url + '/address/' + cfg.vault} target="_blank" rel="noopener noreferrer" className="text-brand-400 hover:text-brand-300 font-mono break-all" data-testid="base-vault">
              {cfg.vault}
            </a>
          </div>
          <div>
            Checkpoint bridge:{' '}
            <a href={cfg.explorer_url + '/address/' + cfg.checkpoint_bridge} target="_blank" rel="noopener noreferrer" className="text-brand-400 hover:text-brand-300 font-mono break-all">
              {cfg.checkpoint_bridge}
            </a>
          </div>
          <div>{chainLabel} deposits are credited to Falcon account {falconId} as {falconSymbol}. You need {chainLabel} ETH for gas. {isEth ? 'Daily checkpoints + 6h safety window.' : 'Base deposits usually credit within a few minutes. Withdrawals wait for the next ~75m checkpoint plus a 6h safety window.'}</div>
        </div>
      </details>

      <div className="rounded-xl border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-xs text-slate-300 space-y-1" data-testid="base-checkpoint-status">
        <div className="flex justify-between">
          <span className="text-slate-500">Checkpoint status</span>
          <button type="button" className="text-brand-500" onClick={() => void refreshStatus()}>Refresh</button>
        </div>
        {statusError ? (
          <p className="text-red-400 break-words">{statusError}</p>
        ) : !status ? (
          <p>Loading…</p>
        ) : (
          <>
            <p>Latest checkpoint: epoch {status.latestEpoch} · Falcon height {status.latestHeight}</p>
            <p>Latest finalized epoch: {status.latestFinalizedEpoch === null ? 'none yet' : status.latestFinalizedEpoch}</p>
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

      {direction === 'withdraw' && legacy && (
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer hover:text-slate-300">Earlier Sepolia claims and refunds</summary>
          <div className="mt-2 space-y-3">{legacy}</div>
        </details>
      )}

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-400 break-words" role="alert">{error}</div>}
      {done && (
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300 break-all" role="status">
          {done.text}{' '}
          {done.tx && <a className="underline" href={cfg.explorer_url + '/tx/' + done.tx} target="_blank" rel="noopener noreferrer">View transaction</a>}
        </div>
      )}
    </div>
  )
}
