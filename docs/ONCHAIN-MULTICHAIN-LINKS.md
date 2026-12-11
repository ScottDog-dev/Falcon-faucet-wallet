# On-chain multi-chain links (2026-11-29)

Scott: every Falcon wallet should carry a multi-chain link so anybody can send
native BTC, ETH, USDC (and BNB, XRP) to any Falcon user by Falcon name.

## Source of truth

`Account.external_addrs` on Falcon PL (tx `SetExternalAddrs`, live on Falcon testnet
since height 755,000, signed by the account's own Falcon key). Native
send-by-name and the tBTC faucet read **only** this map.

The off-chain walletd / local name store no longer takes or serves links:

- `POST /api/wallet/name {action:"set-addrs"}` is retired (HTTP 410). It was
  authenticated only by the stored Falcon *public* key, which
  `GET /api/wallet/name` returned to anyone, and names with no stored key had
  no owner check at all. Anyone could overwrite a name's ETH/BTC link.
- `externalAddrs` in `reserve` / `activate` bodies is ignored.
- `GET /api/wallet/name` returns `externalAddrs` = on-chain map only, and no
  longer returns `publicKey` or `credentialHash`.
- Faucet BTC-by-name (`resolveLinkedBtcAddress`) no longer falls back to
  walletd `name-status` / the local store.

## Wallet behaviour

1. Dashboard auto-provisions missing EVM / BTC / classic-XRPL keys for
   restored and older wallets (`provisionMultiChainWallets`), once per session.
2. First unlock publishes every chain whose on-chain link is missing or
   differs: `btc`, `eth`, `bnb` (same EVM key), `xrp`; one passkey prompt, one
   `SetExternalAddrs` tx per chain (fee 2 FPL each). Retried opportunistically
   after send / claim unlocks.
3. Failures (cancelled passkey, fee, node error, key-provision error) are
   shown in a visible banner; nothing is swallowed.

USDC sends by name use the `eth` link; BNB uses `bnb`, falling back to `eth`.

## What still uses the off-chain name record

- Name reservation / activation / availability (`name-reserve`,
  `name-activate`, `name-status`) — names are not on-chain on Falcon testnet
  (`name_status` is `none` for every account).
- Faucet `PayToKey` key commitment for a new name (`nameKeyOnFile`,
  `pl-faucet-drip.ts`, faucet route) — reads the stored public key
  server-side only.
- Vault name reserve / activate (`VaultFace.tsx`).

## Known gap: live walletd

Live walletd on falcon1 has `name-set-addrs` (added 2026-10-25) but
`crates/fd-pl/scripts/pl-walletd.py` in Falcon-PL does not, so its auth
behaviour could not be read. This PR stops the site calling it, but the
action is still reachable by anyone holding the server-only gateway key
(`FALCON_PL_WALLET_API_KEY`). Follow-up, needs Scott's OK (server change):
drop `name-set-addrs` from the pl-walletd-gateway allow-list and from live
walletd, and stop `name-status` returning `publicKey` / `externalAddrs`.

## Behaviour change to expect

Until a user opens their wallet once after this deploys and the link txs
seal, native ETH / USDC / BNB / XRP sends to their name fail with "No …
address is linked on-chain". Today nobody has `eth` on-chain (checked
29 Nov: scott.reynolds.123 and galaxy have `btc` only; dave, sally, alice,
mmtreasury01 have nothing). Accounts without browser multi-chain keys (CLI,
seats, faucet, treasury, MM) stay unlinked; links are never forged for them.

## Protocol follow-up

Falcon-PL draft PR: `SetExternalAddrsBatch` (one tx for all chains, can be
an account's first signed tx) and per-chain format checks, height-gated.
Once active, the wallet can switch to one batch tx.
