import { describe, expect, it } from 'vitest'
import cfg from '../public/config/pl-2300-bridge.json'
import {
  baseCheckpointReady,
  baseVaultReady,
  formatCountdown,
  parseClaimBundle,
  summarizeCheckpoints,
  BASE_SEPOLIA_DEFAULTS,
} from '@/lib/base-bridge'
import { v3DepositsPaused } from '@/lib/pl-dest-lock'

describe('Base Sepolia bridge config', () => {
  it('targets chain 84532 and stays inactive until contracts are configured', () => {
    const b = (cfg as { base_sepolia: typeof BASE_SEPOLIA_DEFAULTS }).base_sepolia
    expect(b.chain_id).toBe(84532)
    expect(baseVaultReady({ ...BASE_SEPOLIA_DEFAULTS, ...b })).toBe(false)
    expect(baseCheckpointReady({ ...BASE_SEPOLIA_DEFAULTS, ...b })).toBe(false)
    expect(baseVaultReady({ ...BASE_SEPOLIA_DEFAULTS, vault: '0x' + '12'.repeat(20) })).toBe(true)
  })

  it('keeps v3 Sepolia deposits paused', () => {
    expect(v3DepositsPaused(cfg as never)).toBe(true)
  })
})

describe('checkpoint status', () => {
  it('reports latest epoch, latest finalized epoch and challenge countdown', () => {
    const s = summarizeCheckpoints(
      [
        { epoch: 1255, height: 0, submittedAt: 0, finalized: true, frozen: false },
        { epoch: 1256, height: 1507200, submittedAt: 1000, finalized: true, frozen: false },
        { epoch: 1257, height: 1508400, submittedAt: 5000, finalized: false, frozen: false },
      ],
      6 * 3600,
      5000 + 3600,
    )
    expect(s.latestEpoch).toBe(1257)
    expect(s.latestFinalizedEpoch).toBe(1256)
    expect(s.pending).toBe(true)
    expect(s.windowRemainingSecs).toBe(5 * 3600)
    expect(formatCountdown(s.windowRemainingSecs)).toBe('5h 0m')
  })

  it('flags a frozen latest checkpoint', () => {
    const s = summarizeCheckpoints(
      [{ epoch: 1256, height: 1, submittedAt: 1, finalized: false, frozen: true }],
      10,
      2,
    )
    expect(s.frozen).toBe(true)
    expect(s.latestFinalizedEpoch).toBe(null)
  })
})

describe('withdrawal proof bundle', () => {
  const h = '0x' + 'ab'.repeat(32)
  const good = {
    noteId: h,
    dest: '0x' + '11'.repeat(20),
    amount: '1000',
    isUsdc: false,
    header: { innerHash: h, nextCommitteeRoot: h, claimRoot: h, headerMmrRoot: h },
    mmrProof: { cpIndex: 1, index: 1, siblings: [], isRight: '0x', peakIndex: 0, otherPeaks: [] },
    leafCount: 1,
    claimIndex: 0,
    claimSiblings: [],
  }
  it('accepts a complete bundle and rejects malformed ones', () => {
    expect(parseClaimBundle(JSON.stringify(good)).noteId).toBe(h)
    expect(() => parseClaimBundle('{')).toThrow(/not valid JSON/)
    expect(() => parseClaimBundle(JSON.stringify({ ...good, noteId: '0x12' }))).toThrow(/noteId/)
    expect(() => parseClaimBundle(JSON.stringify({ ...good, amount: '1.5' }))).toThrow(/amount/)
  })
})
