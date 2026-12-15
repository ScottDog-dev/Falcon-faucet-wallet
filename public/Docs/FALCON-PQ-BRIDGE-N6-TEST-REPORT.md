# Falcon PL: PQ Bridge (N=6) Test Report

**15 December 2026 · Falcon testnet · Research code, not audited, not for production**

This report covers the post-quantum STARK bridge work on Falcon testnet. Falcon testnet validators sign block headers with Falcon-512, a post-quantum lattice signature. A STARK proof shows that at least 4 of the 6 committee members signed, and our own Solidity verifier checks that proof on Ethereum. There is no trusted setup, and no extra committee or multisig vouches for headers on the Ethereum side.

All figures below are measured. There are two gas numbers, and we keep them apart on purpose:

- **Local test figure: 2,536,967 gas per header.** Measured on a local test chain (anvil), which we use for repeatable engineering tests.
- **First live Sepolia cost: 3,083,983 gas per header.** Measured from the receipts of our first real deployment on the public Sepolia testnet.
- **Current best live cost: 2,777,325 gas per header.** Measured from Sepolia receipts after we merged two steps into one transaction (section 3.2). This is the number to use when you ask what it costs on a live Ethereum test network today.

Section 3 explains why live costs differ from the local figure, and section 3.2 covers the saving.

## 1. Summary

| Item | Measured result |
|---|---|
| Batch size | 6 headers per proof (N=6, the chosen batch size) |
| Gas per header, including submit: local test chain | **2,536,967** |
| Gas per header, including submit: live on Sepolia, first run | **3,083,983** (about 22% above the local test figure) |
| Gas per header, including submit: live on Sepolia, current best | **2,777,325** (about 10% below the first live run) |
| Proof size | about 124 KB (123,656 B; the verify transaction carries 96,196 B) |
| Proving a batch | about 10 minutes (about 9.7 min), peak about 35 GB of RAM (34.79 GB), on a single AMD Ryzen AI MAX+ 395 machine with 120 GB of unified memory, CPU only (no GPU acceleration) |
| Verifier size | 24,567 bytes (9 bytes under the EIP-170 limit) |
| Security, outer proof | 104 claimed / 68 provable bits |
| Security, inner proof | 106 claimed / 66 provable bits |
| Foundry tests | 142 of 142 passing |
| Cheat proofs | 14 of 14 rejected (in both transaction orders); the honest proof accepted |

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

A larger batch lowers gas per header but adds latency and prover memory. (These are local test-chain numbers; the first live Sepolia cost at N=6 was 3,083,983 and the current best live cost is 2,777,325.) We chose N=6 as the balance.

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

**Gas per header on Sepolia, first run:** (stageHeaders + stageInner + verifyTx + submitHeaders) / 6 = 18,503,898 / 6 = **3,083,983**.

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

Sepolia's node reports a fork activated on 6 October 2026. Its behaviour matches the calldata and state-creation repricing in the proposals for the next Ethereum upgrade, but we measured the numbers and have not tied them to a specific rule set. Our local tool (anvil 1.8.5) does not model these new prices, even when set to its newest fork, so a plain local chain cannot reproduce Sepolia. The arithmetic above is how we reconcile the two. A local anvil chain forked from Sepolia does pick up Sepolia's current prices: for the saving in section 3.2 it matched the live receipts to within 12 gas per transaction, so we now use it to check figures before sending anything. Ethereum mainnet's rules at the time of any future deployment may differ again, so we treat Sepolia as our best live reference, not a mainnet forecast.

### 3.2 The saving, built and measured live

The proof's calldata is the main lever, because verifyTx was priced by its byte count on Sepolia.

- **Trimming repeated data in the proof isn't worth it.** Only 53 of the 3,006 32-byte words in verifyTx are repeats, which is about 1,700 bytes, or roughly 110,000 gas (under 2%).
- **Merging transactions is worth it, and we built it.** The calldata floor is charged per transaction as a minimum. stageHeaders is computation-heavy, so when the proof rides in the same transaction, the floor is covered by work we already pay for.

**What changed.** Before, stageInner had to run after stageHeaders, so the proof could not join it. Now stageInner can run first. It does the same checks as before, and its result only counts once stageHeaders has computed exactly the same signature terms on chain from the real headers and signatures. If they differ, verification rejects it. A small stateless router contract, StarkW2Batch, then calls stageHeaders and verifyTx in one transaction, and if either fails the whole transaction reverts. The security checks are the same: 8 new tests cover the new order, including all 14 cheat proofs from section 4 and each of the 6 headers altered in turn, and every one is rejected. The verifier is still 24,567 bytes.

**Measured on Sepolia** (15 December 2026, same N=6 proof of Falcon testnet headers 353131–353136; the libraries and helper contracts from the first deployment were reused unchanged):

| Step | Contract / transaction | Gas used |
|---|---|---|
| Deploy StarkVerifierW2 verifier | [0x1935a3bb0d303fade92102b06960f8890adf7873](https://sepolia.etherscan.io/address/0x1935a3bb0d303fade92102b06960f8890adf7873) · [tx](https://sepolia.etherscan.io/tx/0x875fed42cec03518897f6c67a32fb53cb6d37003a43212a4b858f6e4704f6ac9) | 43,221,767 |
| Deploy StarkW2Batch router | [0x871d37d66e89a42ead15a94c5cb1ba2f28253ff4](https://sepolia.etherscan.io/address/0x871d37d66e89a42ead15a94c5cb1ba2f28253ff4) · [tx](https://sepolia.etherscan.io/tx/0xb3cd052007b52ce2a1beb26621ca9895c25f3665b42454e93f3c54a1d3f450cc) | 1,306,678 |
| stageInner (now first) | [tx](https://sepolia.etherscan.io/tx/0x9253549c4246760547bdca1e7e7c4d168d8e677cbd56d6c7e1422d6be83f4322) | 2,143,128 |
| stageHeaders + verifyTx in one transaction | [tx](https://sepolia.etherscan.io/tx/0xd24d50777908a0a712003a73e183aebaf4e646fda20f5b416aabc0461c98faa2) | 13,044,595 |
| Deploy FalconStarkBridge bridge | [0x55438edb8b8cd383f3388051eb35dbb7196d8d8a](https://sepolia.etherscan.io/address/0x55438edb8b8cd383f3388051eb35dbb7196d8d8a) · [tx](https://sepolia.etherscan.io/tx/0x8d7625445d52fa3ec7b5057112aca9860f4052cb1ef7260f06a3a15906f2b022) | 15,008,683 |
| registerKey x 36 (committee keys) | as in the first run | |
| submitHeaders (bridge accepts the batch) | [tx](https://sepolia.etherscan.io/tx/0xacb692e49f3060b324cd536b40d0d9e8474ff819de83587ff2ba57ab74b9c254) | 1,476,228 |

All 42 transactions succeeded.

**Current best live gas per header:** (stageInner + merged transaction + submitHeaders) / 6 = 16,663,951 / 6 = **2,777,325**, down from 3,083,983 in the first live run (306,658 less per header, about 10%). The local test figure stays at 2,536,967.

**Limits.** The merged transaction uses about 13.04 million gas, under the 16.78 million per-transaction gas cap. It carries 123,876 bytes of calldata, under the usual 128 KB transaction-size limit with about 7 KB to spare. The N=6 proof has a fixed shape, so that size does not change from batch to batch, but larger batches would not fit in one transaction this way.

stageInner (33,252 bytes) is still priced by the calldata floor. It cannot share the merged transaction without going over the size limit.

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

With the merged order from section 3.2 (inner work staged first), all 14 are still rejected, at the latest inside the merged transaction.

The honest N=6 proof was accepted, and so was an honest 2-chunk N=6 proof. A tampered chunk was rejected.

### Header, signature and bridge cheats

- **Verifier:** each of the 6 headers altered in turn; two middle headers swapped; a header dropped (5 against a proof of 6); a duplicated header; the nonce or public key of the last signature flipped; two signers swapped between headers; staged signature terms tampered. Also a changed height, a non-committee key, a duplicate member, a wrong committee, and wrong signature data or challenge. **All rejected.**
- **Bridge (end to end over the 6 real headers, with committee rotation):** replay, wrong genesis committee, forged next-committee openings (first, middle and last), altered headers, skipped height, wrong network, and too few openings. **All rejected.**

### Totals

142 Foundry tests, 0 failed: StarkVerifierW2 78, merged order 8, bridge unit 20, bridge end-to-end 9, sampled 7, older verifier 19, header gas 1.

## 5. Limitations

- **Not audited.** This is testnet research code, and it isn't on Ethereum mainnet.
- **Provable security floor of 66–68 bits.** The "claimed" figures rely on a conjecture, and some strong forms of that conjecture have recently been shown to fail for certain parameters. Raising the provable level costs more queries, and so more gas and calldata.
- **Proving cost.** About 10 minutes and about 35 GB of RAM per 6-header batch, on a single AMD Ryzen AI MAX+ 395 machine with 120 GB of unified memory, CPU only (no GPU acceleration).
- **Latency.** Batching means waiting for 6 headers.

## 6. Links

- Code (draft PR): https://github.com/ScottDog-dev/Falcon-PL/pull/85
- Licence: the source is public for review and research. All rights are reserved, and no licence to use, copy or deploy it is granted without permission (see the LICENSE file in the repository).
- Sepolia, current (merged transaction): verifier [StarkVerifierW2](https://sepolia.etherscan.io/address/0x1935a3bb0d303fade92102b06960f8890adf7873) · router [StarkW2Batch](https://sepolia.etherscan.io/address/0x871d37d66e89a42ead15a94c5cb1ba2f28253ff4) · bridge [FalconStarkBridge](https://sepolia.etherscan.io/address/0x55438edb8b8cd383f3388051eb35dbb7196d8d8a) · [merged stageHeaders + verifyTx](https://sepolia.etherscan.io/tx/0xd24d50777908a0a712003a73e183aebaf4e646fda20f5b416aabc0461c98faa2) · batch accepted [submitHeaders](https://sepolia.etherscan.io/tx/0xacb692e49f3060b324cd536b40d0d9e8474ff819de83587ff2ba57ab74b9c254)
- Sepolia, first run: verifier [StarkVerifierW2](https://sepolia.etherscan.io/address/0x2c189d9cf6a8ccf34202ff43c484e37e59a4cb57) · bridge [FalconStarkBridge](https://sepolia.etherscan.io/address/0x5a35febf9d3c19f8397d1ebbccb9c3efd85cde53) · proof verification [verifyTx](https://sepolia.etherscan.io/tx/0xb981940ad26e458674cf01f403ff77c025193db08c51f432fd1371c5127174ad) · batch accepted [submitHeaders](https://sepolia.etherscan.io/tx/0xa59beacbe47dad475980e7fbf67918a1fb05ffe74f35bfef5b2936d4275b56ea)
- Falcon: https://falcon-fpl.com · Discord: https://discord.gg/rP7M5fG9ja
