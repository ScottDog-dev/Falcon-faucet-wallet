// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { NextResponse } from 'next/server'

const NOTE_ID_RE = /^(0x)?[0-9a-fA-F]{64}$/
const ACCOUNT_RE = /^[A-Za-z0-9._-]{2,64}$/
const INT_RE = /^\d+$/

function checkpointHttpBase(): string {
  const raw =
    process.env.FALCON_CHECKPOINT_HTTP_URL?.trim() ||
    process.env.FALCON_BASE_PROOF_URL?.trim() ||
    ''
  return raw.replace(/\/+$/, '')
}

/**
 * Read-only proxy to the Falcon node's --checkpoint-http Base bridge endpoints:
 * - GET /api/bridge/base-proof?note_id=<64-hex>[&epoch=<e>][&cp_index=<idx>]
 * - GET /api/bridge/base-proof?account=<falcon_account>
 */
export async function GET(req: Request) {
  const base = checkpointHttpBase()
  if (!base) {
    return NextResponse.json(
      { found: false, configured: false, error: 'Base proof service is not configured yet' },
      { status: 503 },
    )
  }

  let sp: URLSearchParams
  try {
    sp = new URL(req.url).searchParams
  } catch {
    return NextResponse.json({ found: false, error: 'Invalid request URL' }, { status: 400 })
  }

  const noteId = sp.get('note_id')?.trim() ?? ''
  const account = sp.get('account')?.trim() ?? ''
  const chain = (sp.get('chain')?.trim() ?? 'base').toLowerCase()
  const isEth = chain === 'ethereum' || chain === 'eth'

  let upstream: string
  if (noteId) {
    if (!NOTE_ID_RE.test(noteId)) {
      return NextResponse.json({ found: false, error: 'note_id must be 32-byte hex' }, { status: 400 })
    }
    const clean = noteId.replace(/^0x/i, '').toLowerCase()
    const qs = new URLSearchParams()
    const epoch = sp.get('epoch')?.trim() ?? ''
    const cpIndex = sp.get('cp_index')?.trim() ?? ''
    if (epoch) {
      if (!INT_RE.test(epoch)) {
        return NextResponse.json({ found: false, error: 'epoch must be an integer' }, { status: 400 })
      }
      qs.set('epoch', epoch)
    }
    if (cpIndex) {
      if (!INT_RE.test(cpIndex)) {
        return NextResponse.json({ found: false, error: 'cp_index must be an integer' }, { status: 400 })
      }
      qs.set('cp_index', cpIndex)
    }
    const qstr = qs.toString()
    upstream = base + (isEth ? '/eth-withdrawal-proof/' : '/base-withdrawal-proof/') + clean + (qstr ? '?' + qstr : '')
  } else if (account) {
    if (!ACCOUNT_RE.test(account)) {
      return NextResponse.json({ found: false, error: 'Invalid Falcon account name' }, { status: 400 })
    }
    upstream = base + (isEth ? '/eth-claims?account=' : '/base-claims?account=') + encodeURIComponent(account)
  } else {
    return NextResponse.json(
      { found: false, error: 'Provide note_id or account query parameter' },
      { status: 400 },
    )
  }

  try {
    // The public gateway (port 8790 behind Funnel) requires its shared key on allowlisted GETs.
    // Server-only env; never exposed to the browser.
    const key =
      process.env.FALCON_CHECKPOINT_HTTP_KEY?.trim() ||
      process.env.FALCON_PL_RPC_KEY?.trim() ||
      process.env.FALCON_PL_WALLET_API_KEY?.trim() ||
      ''
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (key) headers.Authorization = 'Bearer ' + key
    const res = await fetch(upstream, { cache: 'no-store', headers, signal: AbortSignal.timeout(10_000) })
    const text = await res.text()
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return NextResponse.json(
        { found: false, error: 'Upstream returned non-JSON response' },
        { status: 502 },
      )
    }
    return NextResponse.json(data, { status: res.ok ? 200 : res.status })
  } catch (e: unknown) {
    return NextResponse.json(
      { found: false, error: e instanceof Error ? e.message : 'Base proof fetch failed' },
      { status: 502 },
    )
  }
}
