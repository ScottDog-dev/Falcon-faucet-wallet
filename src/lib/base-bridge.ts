// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
/**
 * Base Sepolia (chain 84532) token bridge: FalconBaseVault + CheckpointBridge.
 *
 * Config lives in public/config/pl-2300-bridge.json under "base_sepolia".
 * The same public config is bundled as a fallback for offline or stale caches.
 *
 * Deposits: vault.depositEth(dest20) / vault.depositUsdc(dest20, amount), dest20 =
 * sha256(lowercase Falcon account)[:20], same as v3.
 * Withdrawals: vault.claimWithdrawal(...) with a proof bundle (header opening, MMR
 * proof, claim-tree path), fetched by note ID or pasted as JSON.
 */
import { Contract, JsonRpcProvider, Wallet, formatEther, formatUnits, parseEther, parseUnits } from 'ethers'
import { prepareUsdcDeposit } from '@/lib/bridge-usdc-approval'
import { dest20FromAccount } from '@/lib/pl-dest-lock'
import bridgeManifest from '../../public/config/pl-2300-bridge.json'

export interface BaseSepoliaBridgeConfig {
  chain_id: number
  chain_name: string
  rpc_url: string
  explorer_url: string
  usdc_token: string
  usdc_decimals: number
  /** FalconBaseVault. Empty until deployed. */
  vault: string
  /** CheckpointBridge. Empty until deployed. */
  checkpoint_bridge: string
}

export const BASE_SEPOLIA_DEFAULTS: BaseSepoliaBridgeConfig = {
  chain_id: 84532,
  chain_name: 'Base Sepolia',
  rpc_url: 'https://sepolia.base.org',
  explorer_url: 'https://sepolia.basescan.org',
  usdc_token: '',
  usdc_decimals: 6,
  vault: '',
  checkpoint_bridge: '',
}

const ADDR = /^0x[a-fA-F0-9]{40}$/

export function isAddr(a: unknown): a is string {
  return typeof a === 'string' && ADDR.test(a) && !/^0x0{40}$/i.test(a)
}

export async function fetchBaseSepoliaConfig(): Promise<BaseSepoliaBridgeConfig> {
  try {
    const res = await fetch('/config/pl-2300-bridge.json', { cache: 'no-store' })
    if (!res.ok) return BASE_SEPOLIA_BUNDLED
    const j = (await res.json()) as { base_sepolia?: Partial<BaseSepoliaBridgeConfig> }
    const c = { ...BASE_SEPOLIA_DEFAULTS, ...(j.base_sepolia ?? {}) }
    // A pre-launch or superseded config must never disable the live bridge or
    // send funds to an old vault. Use the deployment shipped with this build.
    if (
      !baseVaultReady(c) ||
      !baseCheckpointReady(c) ||
      c.vault.toLowerCase() !== BASE_SEPOLIA_BUNDLED.vault.toLowerCase() ||
      c.checkpoint_bridge.toLowerCase() !== BASE_SEPOLIA_BUNDLED.checkpoint_bridge.toLowerCase()
    ) {
      return BASE_SEPOLIA_BUNDLED
    }
    return c
  } catch {
    return BASE_SEPOLIA_BUNDLED
  }
}

/** Public deployment config shipped with this build; never depends on a browser cache. */
export const BASE_SEPOLIA_BUNDLED: BaseSepoliaBridgeConfig = {
  ...BASE_SEPOLIA_DEFAULTS,
  ...bridgeManifest.base_sepolia,
}

export const ETH_SEPOLIA_PQ_DEFAULTS: BaseSepoliaBridgeConfig = {
  chain_id: 11155111,
  chain_name: 'Ethereum Sepolia',
  rpc_url: 'https://ethereum-sepolia-rpc.publicnode.com',
  explorer_url: 'https://sepolia.etherscan.io',
  usdc_token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  usdc_decimals: 6,
  vault: '',
  checkpoint_bridge: '',
}

export const ETH_SEPOLIA_PQ_BUNDLED: BaseSepoliaBridgeConfig = {
  ...ETH_SEPOLIA_PQ_DEFAULTS,
  ...(bridgeManifest as { eth_sepolia_pq?: Partial<BaseSepoliaBridgeConfig> }).eth_sepolia_pq,
}

export async function fetchEthSepoliaPqConfig(): Promise<BaseSepoliaBridgeConfig> {
  try {
    const res = await fetch('/config/pl-2300-bridge.json', { cache: 'no-store' })
    if (!res.ok) return ETH_SEPOLIA_PQ_BUNDLED
    const j = (await res.json()) as { eth_sepolia_pq?: Partial<BaseSepoliaBridgeConfig> }
    const c = { ...ETH_SEPOLIA_PQ_DEFAULTS, ...(j.eth_sepolia_pq ?? {}) }
    if (
      !ethPqVaultReady(c) ||
      !ethPqCheckpointReady(c) ||
      c.vault.toLowerCase() !== ETH_SEPOLIA_PQ_BUNDLED.vault.toLowerCase() ||
      c.checkpoint_bridge.toLowerCase() !== ETH_SEPOLIA_PQ_BUNDLED.checkpoint_bridge.toLowerCase()
    ) {
      return ETH_SEPOLIA_PQ_BUNDLED
    }
    return c
  } catch {
    return ETH_SEPOLIA_PQ_BUNDLED
  }
}

const SUPERSEDED_VAULTS = new Set(['0xf0c9d12eac11de839eb446c8e4833df87915a694'])
const SUPERSEDED_CHECKPOINTS = new Set(['0x5a35febf9d3c19f8397d1ebbccb9c3efd85cde53'])
export function baseVaultReady(cfg: BaseSepoliaBridgeConfig | null | undefined): boolean {
  return !!cfg && (cfg.chain_id === 84532 || cfg.chain_id === 11155111) && isAddr(cfg.vault) && !SUPERSEDED_VAULTS.has(cfg.vault.toLowerCase())
}

export function baseCheckpointReady(cfg: BaseSepoliaBridgeConfig | null | undefined): boolean {
  return !!cfg && (cfg.chain_id === 84532 || cfg.chain_id === 11155111) && isAddr(cfg.checkpoint_bridge) && !SUPERSEDED_CHECKPOINTS.has(cfg.checkpoint_bridge.toLowerCase())
}

export function ethPqVaultReady(cfg: BaseSepoliaBridgeConfig | null | undefined): boolean {
  return !!cfg && cfg.chain_id === 11155111 && isAddr(cfg.vault)
}

export function ethPqCheckpointReady(cfg: BaseSepoliaBridgeConfig | null | undefined): boolean {
  return !!cfg && cfg.chain_id === 11155111 && isAddr(cfg.checkpoint_bridge)
}

export const VAULT_ABI = [
  'function depositEth(bytes20 dest20) payable returns (bytes32)',
  'function depositUsdc(bytes20 dest20, uint256 amount) returns (bytes32)',
  'function claimWithdrawal(bytes32 noteId, address dest, uint256 amount, bool isUsdc, (bytes32 innerHash, bytes32 nextCommitteeRoot, bytes32 claimRoot, bytes32 headerMmrRoot) header, (uint256 cpIndex, uint64 index, bytes32[] siblings, bytes isRight, uint8 peakIndex, bytes32[] otherPeaks) mmrProof, uint256 leafCount, uint256 claimIndex, bytes32[] claimSiblings)',
  'function paid(bytes32 noteId) view returns (bool)',
  'function ethPool() view returns (uint256)',
  'function usdcPool() view returns (uint256)',
  'event Deposit(bytes32 indexed depositId, address indexed sender, bytes20 dest20, address token, uint256 amount, uint64 timestamp)',
] as const

export const CHECKPOINT_ABI = [
  'function checkpointCount() view returns (uint256)',
  'function latestFinalized() view returns ((uint64 epoch, uint64 height, uint64 mmrSize, bytes32 ledgerHash, bytes32 headerMmrRoot, bytes32 nextCommitteeRoot, uint64 submittedAt, bool finalized, bool frozen))',
  'function checkpoint(uint256 i) view returns (uint64 epoch, uint64 height, uint64 mmrSize, bytes32 ledgerHash, bytes32 headerMmrRoot, bytes32 nextCommitteeRoot, uint64 submittedAt, bool finalized, bool frozen)',
  'function challengeWindow() view returns (uint256)',
  'function genesisEpoch() view returns (uint64)',
  'function indexOfEpoch(uint64 epoch) view returns (uint256)',
] as const

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
] as const

function baseProvider(cfg: BaseSepoliaBridgeConfig): JsonRpcProvider {
  return new JsonRpcProvider(cfg.rpc_url, cfg.chain_id, { staticNetwork: true })
}

export interface CheckpointStatus {
  count: number
  latestEpoch: number
  latestHeight: number
  latestFinalizedEpoch: number | null
  pending: boolean
  frozen: boolean
  /** Seconds until the pending checkpoint can be finalized (0 if none pending). */
  windowRemainingSecs: number
  challengeWindowSecs: number
  checkedAt: number
}

export function summarizeCheckpoints(
  rows: Array<{ epoch: number; height: number; submittedAt: number; finalized: boolean; frozen: boolean }>,
  challengeWindowSecs: number,
  nowSecs: number,
): CheckpointStatus {
  const latest = rows[rows.length - 1]
  let latestFinalizedEpoch: number | null = null
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i].finalized && !rows[i].frozen) {
      latestFinalizedEpoch = rows[i].epoch
      break
    }
  }
  const pending = !!latest && !latest.finalized && !latest.frozen
  const windowRemainingSecs = pending
    ? Math.max(0, latest.submittedAt + challengeWindowSecs - nowSecs)
    : 0
  return {
    count: rows.length,
    latestEpoch: latest ? latest.epoch : 0,
    latestHeight: latest ? latest.height : 0,
    latestFinalizedEpoch,
    pending,
    frozen: !!latest && latest.frozen,
    windowRemainingSecs,
    challengeWindowSecs,
    checkedAt: nowSecs,
  }
}

export async function fetchCheckpointStatus(cfg: BaseSepoliaBridgeConfig): Promise<CheckpointStatus> {
  if (!baseCheckpointReady(cfg)) throw new Error('Base checkpoint bridge is not deployed yet')
  const p = baseProvider(cfg)
  const c = new Contract(cfg.checkpoint_bridge, CHECKPOINT_ABI, p)
  const [countRaw, windowRaw, block] = await Promise.all([
    c.checkpointCount() as Promise<bigint>,
    c.challengeWindow() as Promise<bigint>,
    p.getBlock('latest'),
  ])
  const count = Number(countRaw)
  // Only the tail matters for status: latest, and the most recent finalized one.
  const from = Math.max(0, count - 8)
  const rows = []
  for (let i = from; i < count; i++) {
    const r = await c.checkpoint(i)
    rows.push({
      epoch: Number(r.epoch),
      height: Number(r.height),
      submittedAt: Number(r.submittedAt),
      finalized: Boolean(r.finalized),
      frozen: Boolean(r.frozen),
    })
  }
  const summary = summarizeCheckpoints(rows, Number(windowRaw), block?.timestamp ?? Math.floor(Date.now() / 1000))
  // With a 6-hour challenge window, more than eight checkpoints can be pending.
  if (summary.latestFinalizedEpoch === null && from > 0) {
    try {
      const f = await c.latestFinalized()
      if (f.finalized && !f.frozen) summary.latestFinalizedEpoch = Number(f.epoch)
    } catch {
      // No finalized checkpoint yet.
    }
  }
  summary.count = count
  return summary
}

export async function fetchBaseBalances(
  cfg: BaseSepoliaBridgeConfig,
  address: string,
): Promise<{ eth: bigint; usdc: bigint }> {
  if (!baseVaultReady(cfg)) throw new Error('The Base Sepolia bridge is not configured')
  const p = baseProvider(cfg)
  await assertBaseChain(p, cfg.chain_id, cfg.chain_name)
  const token = new Contract(cfg.usdc_token, ['function balanceOf(address) view returns (uint256)'], p)
  const [eth, usdc] = await Promise.all([
    p.getBalance(address),
    isAddr(cfg.usdc_token) ? (token.balanceOf(address) as Promise<bigint>) : Promise.resolve(0n),
  ])
  return { eth, usdc: BigInt(usdc) }
}

export interface BridgeGasEstimate {
  gas: bigint
  gasPrice: bigint
  l1Fee: bigint
  /** Estimated cost with a 2× margin for gas price changes. */
  required: bigint
}

export function bridgeGasCost(gas: bigint, gasPrice: bigint, l1Fee = 0n): bigint {
  return (gas * gasPrice + l1Fee) * 2n
}

const BASE_GAS_ORACLE = '0x420000000000000000000000000000000000000F'

/** Read-only estimate of the ETH needed to pay for a deposit on Base Sepolia or Ethereum Sepolia. */
export async function estimateBridgeDepositGas(opts: {
  cfg: BaseSepoliaBridgeConfig
  address: string
  falconAccount: string
  asset: 'ETH' | 'USDC'
  amount?: string
}): Promise<BridgeGasEstimate> {
  const { cfg, address, falconAccount, asset } = opts
  if (!baseVaultReady(cfg)) throw new Error(cfg.chain_name + ' bridge is not configured')
  const p = baseProvider(cfg)
  try {
    const vault = new Contract(cfg.vault, VAULT_ABI, p)
    const dest = dest20FromAccount(falconAccount)
    const feePromise = p.getFeeData()
    // Attach a handler now so a later rejection doesn't go unhandled if estimation fails first.
    void feePromise.catch(() => undefined)
    let units = 1n
    try {
      const parsed = parseUnits((opts.amount ?? '').trim() || '0', asset === 'ETH' ? 18 : cfg.usdc_decimals)
      if (parsed > 0n) units = parsed
    } catch {
      units = 1n
    }
    const ethDepositGas = () => vault.depositEth.estimateGas(dest, { from: address, value: asset === 'ETH' ? units : 1n }) as Promise<bigint>
    let gas: bigint
    if (asset === 'ETH') {
      gas = await ethDepositGas()
    } else {
      const token = new Contract(
        cfg.usdc_token,
        [...ERC20_ABI, 'function transfer(address to, uint256 amount) returns (bool)'],
        p,
      )
      const allowance = BigInt(await token.allowance(address, cfg.vault))
      if (allowance >= units) {
        gas = await vault.depositUsdc.estimateGas(dest, units, { from: address })
      } else {
        // The USDC deposit can't be simulated before approval. Estimate the approval,
        // the vault deposit, and the additional token transfer the deposit performs.
        const [approval, deposit, transfer] = await Promise.all([
          token.approve.estimateGas(cfg.vault, units, { from: address }) as Promise<bigint>,
          ethDepositGas(),
          (token.transfer.estimateGas(cfg.vault, units, { from: address }) as Promise<bigint>).catch(() => 0n),
        ])
        gas = approval + deposit + transfer
      }
    }
    const fee = await feePromise
    const gasPrice = fee.gasPrice ?? fee.maxFeePerGas
    if (gasPrice == null || gasPrice <= 0n) throw new Error('Gas price unavailable')
    let l1Fee = 0n
    if (cfg.chain_id === 84532) {
      try {
        const oracle = new Contract(
          BASE_GAS_ORACLE,
          ['function getL1FeeUpperBound(uint256 unsignedTxSize) view returns (uint256)'],
          p,
        )
        // Allow for up to two transactions (approval + deposit).
        l1Fee = BigInt(await oracle.getL1FeeUpperBound(320)) * (asset === 'USDC' ? 2n : 1n)
      } catch {
        l1Fee = 0n
      }
    }
    let required = bridgeGasCost(gas, gasPrice, l1Fee)
    if (fee.maxFeePerGas != null) {
      const maxCost = gas * fee.maxFeePerGas + l1Fee
      if (maxCost > required) required = maxCost
    }
    return { gas, gasPrice, l1Fee, required }
  } finally {
    p.destroy()
  }
}

export interface BaseClaimCheck {
  paid: boolean
  finalized: boolean
  frozen: boolean
  checkpointIndex: string
  waitSecs: number
}

/** Read-only check of the checkpoint a fetched or pasted proof depends on. */
export async function checkBaseClaim(cfg: BaseSepoliaBridgeConfig, b: BaseClaimBundle): Promise<BaseClaimCheck> {
  if (!baseVaultReady(cfg) || !baseCheckpointReady(cfg)) throw new Error('The Base Sepolia bridge is not configured')
  const p = baseProvider(cfg)
  const index =
    typeof b.epoch === 'number' && b.epoch > 0
      ? await resolveOnChainCpIndex(cfg, b.epoch)
      : BigInt(b.mmrProof.cpIndex)
  const vault = new Contract(cfg.vault, VAULT_ABI, p)
  const c = new Contract(cfg.checkpoint_bridge, CHECKPOINT_ABI, p)
  const [paid, cp, windowRaw, block] = await Promise.all([
    vault.paid(b.noteId) as Promise<boolean>,
    c.checkpoint(index),
    c.challengeWindow() as Promise<bigint>,
    p.getBlock('latest'),
  ])
  const now = block?.timestamp ?? Math.floor(Date.now() / 1000)
  return {
    paid: Boolean(paid),
    finalized: Boolean(cp.finalized),
    frozen: Boolean(cp.frozen),
    checkpointIndex: index.toString(),
    waitSecs: Math.max(0, Number(cp.submittedAt) + Number(windowRaw) - now),
  }
}

export function formatCountdown(secs: number): string {
  const s = Math.max(0, Math.floor(secs))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? h + 'h ' + m + 'm' : m + 'm ' + (s % 60) + 's'
}

async function assertBaseChain(p: JsonRpcProvider, expectedChainId = 84532, chainName = 'Base Sepolia'): Promise<void> {
  const n = await p.getNetwork()
  if (Number(n.chainId) !== expectedChainId) throw new Error('RPC is not ' + chainName + ' (chain ' + expectedChainId + ')')
}

export async function depositBase(opts: {
  cfg: BaseSepoliaBridgeConfig
  evmPrivateKey: string
  asset: 'ETH' | 'USDC'
  amount: string
  falconAccount: string
  onStep?: (s: string) => void
}): Promise<{ txHash: string; depositId: string | null }> {
  if (!baseVaultReady(opts.cfg)) throw new Error('The Base Sepolia bridge is not deployed yet')
  if (!opts.falconAccount.trim()) throw new Error('Falcon account required')
  const dest20 = dest20FromAccount(opts.falconAccount)
  const p = baseProvider(opts.cfg)
  await assertBaseChain(p, opts.cfg.chain_id, opts.cfg.chain_name)
  const signer = new Wallet(opts.evmPrivateKey, p)
  const vault = new Contract(opts.cfg.vault, VAULT_ABI, signer)
  let tx
  if (opts.asset === 'ETH') {
    const value = parseEther(opts.amount)
    if (value <= 0n) throw new Error('Amount must be greater than zero')
    opts.onStep?.('Sending ETH deposit on Base Sepolia…')
    tx = await vault.depositEth(dest20, { value })
  } else {
    if (!isAddr(opts.cfg.usdc_token)) throw new Error('Base Sepolia USDC token is not configured')
    const amount = parseUnits(opts.amount, opts.cfg.usdc_decimals ?? 6)
    if (amount <= 0n) throw new Error('Amount must be greater than zero')
    const usdc = new Contract(opts.cfg.usdc_token, ERC20_ABI, signer)
    const allowance: bigint = await usdc.allowance(signer.address, opts.cfg.vault)
    if (allowance < amount) {
      opts.onStep?.('Approving USDC on Base Sepolia…')
      const atx = await usdc.approve(opts.cfg.vault, amount)
      const arc = await atx.wait(1)
      if (!arc || arc.status !== 1) throw new Error('USDC approval failed')
    }
    const chainLabel = opts.cfg.chain_id === 11155111 ? 'Ethereum Sepolia' : 'Base Sepolia'
    const gasLimit = await prepareUsdcDeposit({
      amount,
      readAllowance: async () => BigInt(await usdc.allowance(signer.address, opts.cfg.vault)),
      estimateDeposit: async () => BigInt(await vault.depositUsdc.estimateGas(dest20, amount)),
      onWait: () => opts.onStep?.('Waiting for USDC approval on ' + chainLabel + '…'),
    })
    opts.onStep?.('Sending USDC deposit on ' + chainLabel + '…')
    // Use the simulated gas limit so sending does not repeat the estimate against a lagging RPC.
    tx = await vault.depositUsdc(dest20, amount, { gasLimit: gasLimit + gasLimit / 5n + 10_000n })
  }
  opts.onStep?.('Waiting for Base Sepolia confirmation…')
  const rc = await tx.wait(1)
  if (!rc || rc.status !== 1) throw new Error('Deposit failed (' + tx.hash + ')')
  let depositId: string | null = null
  const vaultAddr = opts.cfg.vault.toLowerCase()
  for (const log of rc.logs) {
    if (log.address.toLowerCase() !== vaultAddr) continue
    try {
      const parsed = vault.interface.parseLog({ topics: [...log.topics], data: log.data })
      if (parsed?.name === 'Deposit') {
        depositId = String(parsed.args.depositId)
        break
      }
    } catch {
      // not a vault event
    }
  }
  return { txHash: tx.hash as string, depositId }
}

export interface BaseClaimSummary {
  noteId: string
  asset: 'ETH' | 'USDC' | string
  from: string
  dest: string
  amount: string
  isUsdc: boolean
  height: number
  isRefund: boolean
  depositId: string | null
  ready: boolean
  checkpointEpoch: number | null
}

export interface BaseClaimBundle {
  epoch?: number
  checkpointHeight?: number
  isRefund?: boolean
  noteId: string
  dest: string
  amount: string
  isUsdc: boolean
  header: { innerHash: string; nextCommitteeRoot: string; claimRoot: string; headerMmrRoot: string }
  mmrProof: {
    cpIndex: number | string
    index: number | string
    siblings: string[]
    isRight: string
    peakIndex: number
    otherPeaks: string[]
  }
  leafCount: number | string
  claimIndex: number | string
  claimSiblings: string[]
}

const B32 = /^0x[0-9a-fA-F]{64}$/

export function parseClaimBundle(text: string): BaseClaimBundle {
  let j: unknown
  try {
    j = JSON.parse(text)
  } catch {
    throw new Error('Proof bundle is not valid JSON')
  }
  const b = j as BaseClaimBundle
  if (!b || typeof b !== 'object') throw new Error('Proof bundle missing')
  if (!B32.test(b.noteId ?? '')) throw new Error('Proof bundle: noteId must be 32-byte hex')
  if (!/^0x[0-9a-fA-F]{40}$/.test(b.dest ?? '')) throw new Error('Proof bundle: dest must be an address')
  if (!/^\d+$/.test(String(b.amount ?? ''))) throw new Error('Proof bundle: amount must be an integer in base units')
  const h = b.header
  if (!h || ![h.innerHash, h.nextCommitteeRoot, h.claimRoot, h.headerMmrRoot].every((x) => B32.test(x ?? ''))) {
    throw new Error('Proof bundle: header opening must have four 32-byte hex fields')
  }
  const m = b.mmrProof
  if (!m || !Array.isArray(m.siblings) || !Array.isArray(m.otherPeaks) || !/^0x[0-9a-fA-F]*$/.test(m.isRight ?? '')) {
    throw new Error('Proof bundle: mmrProof is incomplete')
  }
  if (!Array.isArray(b.claimSiblings)) throw new Error('Proof bundle: claimSiblings missing')
  return { ...b, isUsdc: b.isUsdc === true }
}

/** Fetch Base withdrawal/refund notes for a Falcon account from /api/bridge/base-proof. */
export async function fetchBaseClaims(
  account: string,
  chain: 'base' | 'ethereum' = 'base',
): Promise<{ configured: boolean; claims: BaseClaimSummary[]; separateActive?: boolean }> {
  const qs = new URLSearchParams({ account })
  if (chain === 'ethereum') qs.set('chain', 'ethereum')
  const res = await fetch('/api/bridge/base-proof?' + qs.toString(), { cache: 'no-store' })
  if (res.status === 503) return { configured: false, claims: [] }
  const j = (await res.json()) as { claims?: BaseClaimSummary[]; error?: string; separate_evm_active?: boolean }
  if (!res.ok) throw new Error(j.error || 'Could not load withdrawals')
  return {
    configured: true,
    claims: Array.isArray(j.claims) ? j.claims : [],
    separateActive: j.separate_evm_active === true,
  }
}

/** Fetch a Base or Ethereum PQ withdrawal proof bundle by 32-byte noteId from /api/bridge/base-proof. */
export async function fetchBaseProofBundle(
  noteId: string,
  opts?: { epoch?: number; cpIndex?: number; chain?: 'base' | 'ethereum' },
): Promise<BaseClaimBundle> {
  const qs = new URLSearchParams({ note_id: noteId.trim() })
  if (opts?.chain === 'ethereum') qs.set('chain', 'ethereum')
  if (opts?.epoch !== undefined) qs.set('epoch', String(opts.epoch))
  if (opts?.cpIndex !== undefined) qs.set('cp_index', String(opts.cpIndex))
  const res = await fetch('/api/bridge/base-proof?' + qs.toString(), { cache: 'no-store' })
  const j = (await res.json()) as { found?: boolean; error?: string; reason?: string }
  if (!res.ok || !j.found) {
    throw new Error(j.error || (j.reason === 'awaiting_checkpoint' ? 'Waiting for the next Falcon checkpoint' : 'Withdrawal proof not ready yet'))
  }
  return parseClaimBundle(JSON.stringify(j))
}

/** Resolve the on-chain CheckpointBridge array index (indexOfEpoch(epoch) - 1) for a Falcon epoch. */
export async function resolveOnChainCpIndex(cfg: BaseSepoliaBridgeConfig, epoch: number): Promise<bigint> {
  if (!baseCheckpointReady(cfg)) throw new Error('Base checkpoint bridge is not deployed yet')
  const p = baseProvider(cfg)
  const c = new Contract(cfg.checkpoint_bridge, CHECKPOINT_ABI, p)
  const raw = (await c.indexOfEpoch(BigInt(epoch))) as bigint
  if (raw === 0n) throw new Error('Checkpoint epoch ' + epoch + ' has not been relayed to Base Sepolia yet')
  return raw - 1n
}

export async function claimBaseWithdrawal(opts: {
  cfg: BaseSepoliaBridgeConfig
  evmPrivateKey: string
  bundle: BaseClaimBundle
  onStep?: (s: string) => void
}): Promise<{ txHash: string }> {
  if (!baseVaultReady(opts.cfg)) throw new Error('The Base Sepolia bridge is not deployed yet')
  const b = opts.bundle
  const p = baseProvider(opts.cfg)
  await assertBaseChain(p, opts.cfg.chain_id, opts.cfg.chain_name)
  const signer = new Wallet(opts.evmPrivateKey, p)
  const vault = new Contract(opts.cfg.vault, VAULT_ABI, signer)
  if (await vault.paid(b.noteId)) throw new Error('This withdrawal has already been paid')
  let cpIndex = BigInt(b.mmrProof.cpIndex)
  if (typeof b.epoch === 'number' && b.epoch > 0 && baseCheckpointReady(opts.cfg)) {
    opts.onStep?.('Resolving Base checkpoint index…')
    cpIndex = await resolveOnChainCpIndex(opts.cfg, b.epoch)
  }
  opts.onStep?.('Submitting claim on Base Sepolia…')
  const tx = await vault.claimWithdrawal(
    b.noteId,
    b.dest,
    BigInt(b.amount),
    b.isUsdc,
    [b.header.innerHash, b.header.nextCommitteeRoot, b.header.claimRoot, b.header.headerMmrRoot],
    [
      cpIndex,
      BigInt(b.mmrProof.index),
      b.mmrProof.siblings,
      b.mmrProof.isRight,
      b.mmrProof.peakIndex,
      b.mmrProof.otherPeaks,
    ],
    BigInt(b.leafCount),
    BigInt(b.claimIndex),
    b.claimSiblings,
  )
  const rc = await tx.wait(1)
  if (!rc || rc.status !== 1) throw new Error('Claim failed (' + tx.hash + ')')
  return { txHash: tx.hash as string }
}

export function fmtEth(wei: bigint): string {
  return formatEther(wei)
}
export function fmtUsdc(units: bigint, decimals = 6): string {
  return formatUnits(units, decimals)
}
