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
  it('targets chain 84532 with the deployed Base Sepolia vault and checkpoint bridge', () => {
    const b = (cfg as { base_sepolia: typeof BASE_SEPOLIA_DEFAULTS }).base_sepolia
    expect(b.chain_id).toBe(84532)
    expect(b.vault).toBe('0xc58E92A263eA6F783e20A397a9Af6A34ec3D9687')
    expect(b.checkpoint_bridge).toBe('0x37aC3B1e4563Df70FdeCAbB9BA4fD174378BAe03')
    expect(b.usdc_token).toBe('0x036CbD53842c5426634e7929541eC2318f3dCF7e')
    expect(baseVaultReady({ ...BASE_SEPOLIA_DEFAULTS, ...b })).toBe(true)
    expect(baseCheckpointReady({ ...BASE_SEPOLIA_DEFAULTS, ...b })).toBe(true)
    expect(baseVaultReady({ ...BASE_SEPOLIA_DEFAULTS })).toBe(false)
    expect(baseCheckpointReady({ ...BASE_SEPOLIA_DEFAULTS })).toBe(false)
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

  it('parses the exact Rust base_withdrawal_proof JSON shape (epoch, isRefund, non-empty MMR/claim siblings)', () => {
    const rustBundle = {
      found: true,
      ready: true,
      epoch: 3,
      checkpointHeight: 12,
      mmrSize: 12,
      isRefund: true,
      noteId: '0xc2c7c016dd72f2ea7b7a80f11fdc04617b76c803755461a7da8b467414ab4b34',
      dest: '0x00000000000000000000000000000000000a11ce',
      amount: '250000000000000000',
      isUsdc: false,
      header: {
        innerHash: '0x1746356d9f5edd28439e81291856981fc282aa94c8fae99eed7507bbdfe12fc9',
        nextCommitteeRoot: '0x105fea096ac0dcad52bd8e5f784c463d82e19e6c118a70bc8cd87972c5fe7f7e',
        claimRoot: '0x76c07aafa2d6d266ce36532ab5a626f52788d2b1328fa0cde9f56a2ebbca51f7',
        headerMmrRoot: '0x1990aee089d38ba2225781a21679f2c763dcade8e38bb0b90fb4c93f4fcf8743',
      },
      mmrProof: {
        cpIndex: 1,
        index: 7,
        siblings: [h, h, h],
        isRight: '0x010101',
        peakIndex: 0,
        otherPeaks: [h],
      },
      leafCount: 3,
      claimIndex: 1,
      claimSiblings: [h, h],
    }
    const parsed = parseClaimBundle(JSON.stringify(rustBundle))
    expect(parsed.epoch).toBe(3)
    expect(parsed.isRefund).toBe(true)
    expect(parsed.mmrProof.isRight).toBe('0x010101')
    expect(parsed.claimSiblings).toHaveLength(2)
  })
})
