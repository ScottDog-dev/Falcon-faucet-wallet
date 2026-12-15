# Falcon PL: PQ Bridge (N=6) Test Report

**15 December 2026 · Falcon testnet · Research code, not audited, not for production**

This report covers the post-quantum STARK bridge work on Falcon testnet. Falcon testnet validators sign block headers with Falcon-512, a post-quantum lattice signature. A STARK proof shows that at least 4 of the 6 committee members signed, and our own Solidity verifier checks that proof on Ethereum. There is no trusted setup, and no extra committee or multisig vouches for headers on the Ethereum side.

All figures below are measured. There are two gas numbers, and we keep them apart on purpose:

- **Local test figure: 2,536,967 gas per header.** Measured on a local test chain (anvil), which we use for repeatable engineering tests.
- **Live Sepolia cost: 3,083,983 gas per header.** Measured from the receipts of a real deployment on the public Sepolia testnet. This is the number to use when you ask what it costs on a live Ethereum test network today.

Section 3 explains the difference.

## 1. Summary

| Item | Measured result |
|---|---|
| Batch size | 6 headers per proof (N=6, the chosen batch size) |
| Gas per header, including submit: local test chain | **2,536,967** |
| Gas per header, including submit: live on Sepolia | **3,083,983** (about 22% above the local test figure) |
| Proof size | about 124 KB (123,656 B; the verify transaction carries 96,196 B) |
| Proving a batch | about 10 minutes (about 9.7 min), peak about 35 GB of RAM (34.79 GB) |
| Verifier size | 24,567 bytes (9 bytes under the EIP-170 limit) |
| Security, outer proof | 104 claimed / 68 provable bits |
| Security, inner proof | 106 claimed / 66 provable bits |
| Foundry tests | 134 of 134 passing |
| Cheat proofs | 14 of 14 rejected; the honest proof accepted |

## 2. The gas journey (local test chain)

The journey and batching figures in this section are local test-chain measurements.

| Step | Gas per header (incl. submit) |
|---|---|
| First full verifier | 14.09M |
| Later rounds | 8.05M → 4.11M → 3.78M |
| Batching 6 headers per proof | **2,536,967** |

Batching shares the outer STARK verification cost across the headers in a batch:

| Headers per proof | Gas per header (incl. submit) |
|---|---|
| 2 | 3,950,662 |
| 3 | 3,227,267 |
| 4 | 2,905,333 |
| **6 (chosen)** | **2,536,967** |
| 11 | 2,225,046 |

A larger batch lowers gas per header but adds latency and prover memory. (These are local test-chain numbers; the live Sepolia cost at N=6 is 3,083,983.) We chose N=6 as the balance.

At N=6 the local gas splits as: stageHeaders 8,366,418, stageInner 1,880,816, verifyTx 4,129,878 and submitHeaders 844,688.

## 3. Sepolia testnet deployment

On 15 December 2026 we deployed the verifier and the bridge contract to the Ethereum **Sepolia testnet** and submitted a real N=6 honest proof of Falcon testnet headers 353131–353136.

| Step | Contract / transaction | Gas used |
|---|---|---|
| Deploy StarkW2Hdr library | [0x56997538683a5f623ae6c46e001af525cb7ace7e](https://sepolia.etherscan.io/address/0x56997538683a5f623ae6c46e001af525cb7ace7e) · [tx](https://sepolia.etherscan.io/tx/0x2d26df49097f0ff05b597df4f332aef288e84343cf2b420ccf2f074382f3a927) | 10,279,665 |
| Deploy StarkW2Sig library | [0x0084d1ffd91c531b79424fd273d83330cb37c468](https://sepolia.etherscan.io/address/0x0084d1ffd91c531b79424fd273d83330cb37c468) · [tx](https://sepolia.etherscan.io/tx/0x446bea4186b35271e5c7d74397007c0a66efcadc165eba692d673bcad28244ec) | 2,446,445 |
| Deploy StarkW2Sample library | [0x4f1dba00afb23b43ea3061e376530458e7df67b9](https://sepolia.etherscan.io/address/0x4f1dba00afb23b43ea3061e376530458e7df67b9) · [tx](https://sepolia.etherscan.io/tx/0x59b82c8e2e35e73c71d2c56d3e5a23383a2c24519fa4fa7b2d54dd0e7f1ddc8c) | 3,269,964 |
| Deploy StarkW2Ood library | [0x96964a868bbda6f51f80c94c45a944a727e26021](https://sepolia.etherscan.io/address/0x96964a868bbda6f51f80c94c45a944a727e26021) · [tx](https://sepolia.etherscan.io/tx/0x8af0874567add5fb14101fdcc0f44f9a6b66e840e7bc1ae73c51e4fff05b498b) | 10,800,667 |
| Deploy StarkW2Inner library | [0xe075dd41b45aba9ea6b28814b3e09855d6455b7d](https://sepolia.etherscan.io/address/0xe075dd41b45aba9ea6b28814b3e09855d6455b7d) · [tx](https://sepolia.etherscan.io/tx/0x466bd07fcb6dc40025228250de8d511b7ad0d648af44a16105b5aa9cafc56c2b) | 12,316,288 |
| Deploy Helper contract (per-instance A) | [0x36296ac3cc643052be07ba0a25939030269a5c4a](https://sepolia.etherscan.io/address/0x36296ac3cc643052be07ba0a25939030269a5c4a) · [tx](https://sepolia.etherscan.io/tx/0x55b0900d4f21047981dc15b18d556056f0b34fd991e40f82871eda507be97bad) | 19,211,311 |
| Deploy Helper contract (per-instance B) | [0x9a2d2298e27bd90e3f31ddbb87baed310f19edd8](https://sepolia.etherscan.io/address/0x9a2d2298e27bd90e3f31ddbb87baed310f19edd8) · [tx](https://sepolia.etherscan.io/tx/0xac9922de0488ac37811948a157a21b07c389cafe5969950850d2380ccbb70c63) | 19,208,395 |
| Deploy StarkVerifierW2 verifier | [0x2c189d9cf6a8ccf34202ff43c484e37e59a4cb57](https://sepolia.etherscan.io/address/0x2c189d9cf6a8ccf34202ff43c484e37e59a4cb57) · [tx](https://sepolia.etherscan.io/tx/0xc3e3cf6bf4ea197d6b18475ee79173277fd28aae7cb5eb4705e3d1edf2114bed) | 43,221,431 |
| Deploy FalconStarkBridge bridge | [0x5a35febf9d3c19f8397d1ebbccb9c3efd85cde53](https://sepolia.etherscan.io/address/0x5a35febf9d3c19f8397d1ebbccb9c3efd85cde53) · [tx](https://sepolia.etherscan.io/tx/0xfd365d76d8d2c34b0aa2413506967c6fcf1e0b7ab89a614f73298ca5c0f41639) | 15,008,671 |
| stageHeaders | [tx](https://sepolia.etherscan.io/tx/0x1879b84a1e31f6c63ee01acf602554a4a4fb6915ec9b91576e2559fb4b72110c) | 8,712,998 |
| stageInner | [tx](https://sepolia.etherscan.io/tx/0x7b21d6c5ee7d5219ec5dae23a0adeaaec5b11e9ec8a0191310d0a29a02e86de2) | 2,143,128 |
| verifyTx (proof verification) | [tx](https://sepolia.etherscan.io/tx/0xb981940ad26e458674cf01f403ff77c025193db08c51f432fd1371c5127174ad) | 6,171,544 |
| registerKey x 36 (committee keys) | [first tx](https://sepolia.etherscan.io/tx/0xbcde68c3e97b7ecf77e3bfed1404ecebcf66717a759dbc0e88a9c635f17edfb6) | 7,858,120 total |
| submitHeaders (bridge accepts the batch) | [tx](https://sepolia.etherscan.io/tx/0xa59beacbe47dad475980e7fbf67918a1fb05ffe74f35bfef5b2936d4275b56ea) | 1,476,228 |


All 49 transactions succeeded (blocks 12,342,484 to 12,342,538), using 162,124,855 gas in total, including the one-off deploys. The submitHeaders transaction emitted six HeaderAccepted events, one for each Falcon testnet header from 353131 to 353136.

**Gas per header on Sepolia:** (stageHeaders + stageInner + verifyTx + submitHeaders) / 6 = 18,503,898 / 6 = **3,083,983**.

That is higher than the 2,536,967 local test figure for the same four steps. Most of the difference is in verifyTx (6,171,544 on Sepolia against 4,129,878 locally). The contract deployments also cost several times more on Sepolia than locally. Section 3.1 explains why.

### 3.1 Why Sepolia costs more than the local test chain

We found the cause by measuring, not guessing. Sepolia's current fork prices three things higher than the rules our local test chain uses. We checked each with the node's own gas estimates (no extra transactions sent) and against the receipts above:

| Rule | Local test chain | Sepolia today | What it hits |
|---|---|---|---|
| Calldata floor, per byte | 40 gas | 64 gas (plus a 15,000 base cost instead of 21,000) | verifyTx and stageInner |
| Code deposit, per byte of deployed contract | about 200 gas | about 1,543 gas | all contract deployments |
| Creating a new storage slot | about 22,100 gas | about 111,000 gas | constructors, registerKey, submitHeaders |

How these line up with the receipts:

- **verifyTx** carries 96,196 bytes of proof. On Sepolia it is charged purely by the calldata floor: 15,000 + 64 × 96,196 = 6,171,544, exactly what the receipt shows. Its computation is cheaper than that floor, so the floor sets the price. Locally the same call cost 4,129,878.
- **stageInner** works the same way: 15,000 + 64 × 33,252 = 2,143,128, exactly the receipt (1,880,816 locally).
- **stageHeaders and submitHeaders** are dominated by computation and storage rather than calldata, so they moved by less (8,712,998 against 8,366,418, and 1,476,228 against 844,688).
- **Deployments** cost about 6 to 7 times more, mainly because each deployed byte costs about 1,543 gas instead of about 200. The 24,567-byte verifier alone accounts for about 37.9 million gas of its 43.2 million deploy cost. These are one-off costs, not per batch.

Sepolia's node reports a fork activated on 6 October 2026. Its behaviour matches the calldata and state-creation repricing in the proposals for the next Ethereum upgrade, but we measured the numbers and have not tied them to a specific rule set. Our local tool (anvil 1.8.5) does not model these new prices, even when set to its newest fork, so we could not reproduce Sepolia locally. The arithmetic above is how we reconcile the two. Ethereum mainnet's rules at the time of any future deployment may differ again, so we treat Sepolia as our best live reference, not a mainnet forecast.

### 3.2 A possible saving (a plan, not yet live)

The proof's calldata is the main lever, because verifyTx is priced by its byte count on Sepolia.

- **Trimming repeated data in the proof isn't worth it.** Only 53 of the 3,006 32-byte words in verifyTx are repeats, which is about 1,700 bytes, or roughly 110,000 gas (under 2%).
- **Merging transactions looks worthwhile.** The calldata floor is charged per transaction as a minimum, so if verifyTx's computation shares a transaction with stageHeaders (which is computation-heavy), the floor is covered by work we already pay for. From the Sepolia receipts, we estimate that this would save roughly 2 million gas per batch, which is about 0.33 million per header, bringing the live figure towards 2.7 million per header. The merged transaction would carry about 123.6 KB of calldata and roughly 12.8 million gas, inside both the 16.78 million per-transaction gas cap and the usual 128 KB transaction-size limit, although with limited room.

This is an estimate from arithmetic on the receipts. We have **not** built or measured it, it needs a contract change and a fresh review, and nothing has been redeployed. Today's live figure remains 3,083,983 per header.

## 4. Trying to break it: the N=6 cheat matrix

We generated 14 full-size dishonest proofs at N=6 over real Falcon testnet headers, each made by modifying the prover. Each one was sent to a local chain as real transactions, after honest staging.

| # | Cheat (prover side) | Rejected at | Reason |
|---|---|---|---|
| 1 | Wrong opened leaf value in the wiring | verifyTx | ood |
| 2 | Flipped Merkle direction (query index no longer matches the transcript) | verifyTx | ood |
| 3 | Wrong inner OOD value absorbed by the transcript | stageInner | inner ood |
| 4 | Wrong in-circuit challenge (Z + 1) | stageInner | sig terms |
| 5 | Wrong direction bit in the y product | verifyTx | ood |
| 6 | Wrong public inner "fin" coefficient | verifyTx | ood |
| 7 | Wrong inverse hint | verifyTx | ood |
| 8 | Wrong fold-weight hint | verifyTx | ood |
| 9 | Wrong carried register | verifyTx | ood |
| 10 | Wrong Kz value | verifyTx | ood |
| 11 | Wrong leaf with a valid Merkle path | stageInner | inner ood |
| 12 | Wrong inner logup challenge | stageInner | sig terms |
| 13 | Wrong inner OOD copy binding | stageInner | inner ood |
| 14 | Inner trace breaks the AIR, outer proof honest | stageInner | inner ood |

The honest N=6 proof was accepted, and so was an honest 2-chunk N=6 proof. A tampered chunk was rejected.

### Header, signature and bridge cheats

- **Verifier:** each of the 6 headers altered in turn; two middle headers swapped; a header dropped (5 against a proof of 6); a duplicated header; the nonce or public key of the last signature flipped; two signers swapped between headers; staged signature terms tampered. Also a changed height, a non-committee key, a duplicate member, a wrong committee, and wrong signature data or challenge. **All rejected.**
- **Bridge (end to end over the 6 real headers, with committee rotation):** replay, wrong genesis committee, forged next-committee openings (first, middle and last), altered headers, skipped height, wrong network, and too few openings. **All rejected.**

### Totals

134 Foundry tests, 0 failed: StarkVerifierW2 78, bridge unit 20, bridge end-to-end 9, sampled 7, older verifier 19, header gas 1.

## 5. Limitations

- **Not audited.** This is testnet research code, and it isn't on Ethereum mainnet.
- **Provable security floor of 66–68 bits.** The "claimed" figures rely on a conjecture, and some strong forms of that conjecture have recently been shown to fail for certain parameters. Raising the provable level costs more queries, and so more gas and calldata.
- **Proving cost.** About 10 minutes and about 35 GB of RAM per 6-header batch on our machine.
- **Latency.** Batching means waiting for 6 headers.

## 6. Links

- Code (draft PR): https://github.com/ScottDog-dev/Falcon-PL/pull/85
- Licence: the source is public for review and research. All rights are reserved, and no licence to use, copy or deploy it is granted without permission (see the LICENSE file in the repository).
- Sepolia: verifier [StarkVerifierW2](https://sepolia.etherscan.io/address/0x2c189d9cf6a8ccf34202ff43c484e37e59a4cb57) · bridge [FalconStarkBridge](https://sepolia.etherscan.io/address/0x5a35febf9d3c19f8397d1ebbccb9c3efd85cde53) · proof verification [verifyTx](https://sepolia.etherscan.io/tx/0xb981940ad26e458674cf01f403ff77c025193db08c51f432fd1371c5127174ad) · batch accepted [submitHeaders](https://sepolia.etherscan.io/tx/0xa59beacbe47dad475980e7fbf67918a1fb05ffe74f35bfef5b2936d4275b56ea)
- Falcon: https://falcon-fpl.com · Discord: https://discord.gg/rP7M5fG9ja
