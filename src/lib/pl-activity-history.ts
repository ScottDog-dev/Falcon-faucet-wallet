// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
// Keep wallet Activity when the node's recent transaction list omits older entries.
import { getSql, isDbConfigured } from '@/lib/db'
import {
  buildPlActivity,
  PL_BLOCK_MS_ESTIMATE,
  type BuildActivityInput,
  type PlActivityRow,
} from '@/lib/pl-activity'

type Obj = Record<string, unknown>
export interface SubmittedActivity {
  tx_id: string
  account: string
  kind: string
  meta: Record<string, string>
  at: number
}
export interface SavedActivity {
  submitted: SubmittedActivity[]
  observed: Obj[]
}

const FIELDS = [
  'tx_id', 'kind', 'height', 'account', 'destination', 'amount', 'fee',
  'asset', 'pool_id', 'market_id', 'token_in', 'token_out', 'amount_in',
  'min_out', 'amt_a', 'amt_b', 'lp_burn', 'shares', 'collateral_fpl',
  'price', 'order_id', 'chain', 'address', 'validator', 'external_to',
  'deposit_id', 'credit_to', 'to',
]
const idOf = (t: Obj | SubmittedActivity) => String(t.tx_id ?? '').toLowerCase()
const num = (v: unknown) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const ripple = (ms: number) => Math.floor(ms / 1000) - 946_684_800

function compact(t: Obj): Obj {
  const out: Obj = {}
  for (const k of FIELDS) {
    const v = t[k]
    if (v != null && (typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint')) {
      out[k] = String(v)
    }
  }
  return out
}

let ready: Promise<void> | null = null
function ensureTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const sql = getSql()
      await sql`CREATE TABLE IF NOT EXISTS wallet_pl_activity (
        viewer TEXT NOT NULL,
        tx_id TEXT NOT NULL,
        height BIGINT NOT NULL,
        data JSONB NOT NULL,
        PRIMARY KEY (viewer, tx_id)
      )`
      await sql`CREATE INDEX IF NOT EXISTS wallet_pl_activity_viewer_height ON wallet_pl_activity (viewer, height DESC)`
    })().catch((e) => {
      ready = null
      throw e
    })
  }
  return ready
}

export async function loadSavedActivity(self: string, current: Obj[]): Promise<SavedActivity> {
  if (!isDbConfigured()) return { submitted: [], observed: [] }
  const sql = getSql()
  const submittedP = (async () => {
    const rows = (await sql`SELECT tx_id, account, kind, meta, at
      FROM wallet_pl_txs
      WHERE account = ${self} OR meta->>'destination' = ${self}
      ORDER BY at DESC
      LIMIT 100`) as Obj[]
    return rows.map((r) => {
      const meta: Record<string, string> = {}
      if (r.meta && typeof r.meta === 'object') {
        for (const [k, v] of Object.entries(r.meta as Obj)) if (v != null) meta[k] = String(v)
      }
      return {
        tx_id: idOf(r),
        account: String(r.account ?? ''),
        kind: String(r.kind ?? 'tx'),
        meta,
        at: num(r.at),
      }
    })
  })().catch((e) => {
    console.error('[pl-activity-history] submitted', e)
    return [] as SubmittedActivity[]
  })

  const observedP = (async () => {
    await ensureTable()
    const rows = (await sql`SELECT tx_id, data FROM wallet_pl_activity
      WHERE viewer = ${self}
      ORDER BY height DESC
      LIMIT 100`) as Obj[]
    const saved = new Map<string, Obj>()
    for (const r of rows) {
      if (r.data && typeof r.data === 'object') saved.set(String(r.tx_id), r.data as Obj)
    }
    const changed = new Map<string, { tx_id: string; height: number; data: Obj }>()
    for (const t of current) {
      const id = idOf(t)
      const height = num(t.height)
      if (!id || !(height > 0)) continue
      const previous = saved.get(id)
      if (previous && String(t.kind ?? 'tx') === 'tx' && String(previous.kind ?? 'tx') !== 'tx') continue
      const data = compact(previous ? { ...previous, ...compact(t) } : t)
      if (!previous || JSON.stringify(compact(previous)) !== JSON.stringify(data)) {
        changed.set(id, { tx_id: id, height, data })
      }
      saved.set(id, data)
    }
    if (changed.size > 0) {
      try {
        const payload = JSON.stringify([...changed.values()])
        await sql`INSERT INTO wallet_pl_activity (viewer, tx_id, height, data)
          SELECT ${self}, x.tx_id, x.height, x.data
          FROM jsonb_to_recordset(${payload}::jsonb)
            AS x(tx_id text, height bigint, data jsonb)
          ON CONFLICT (viewer, tx_id) DO UPDATE
            SET height = EXCLUDED.height, data = EXCLUDED.data`
      } catch (e) {
        console.error('[pl-activity-history] save', e)
      }
    }
    return [...saved.values()]
  })().catch((e) => {
    console.error('[pl-activity-history] observed', e)
    return [] as Obj[]
  })
  const [submitted, observed] = await Promise.all([submittedP, observedP])
  return { submitted, observed }
}

export function buildSavedPlActivity(input: BuildActivityInput, saved: SavedActivity): PlActivityRow[] {
  const merged = new Map<string, Obj>()
  for (const t of saved.observed) if (idOf(t)) merged.set(idOf(t), t)
  for (const t of input.recentTxs) {
    const id = idOf(t)
    if (!id) continue
    const previous = merged.get(id)
    if (previous && String(t.kind ?? 'tx') === 'tx' && String(previous.kind ?? 'tx') !== 'tx') continue
    merged.set(id, t)
  }

  const times = new Map<string, SubmittedActivity>()
  for (const t of saved.submitted) {
    if (!t.tx_id || !(t.at > 0)) continue
    const id = t.tx_id.toLowerCase()
    times.set(id, t)
    if (!merged.has(id)) {
      merged.set(id, { ...t.meta, tx_id: t.tx_id, account: t.account, kind: t.kind })
    }
  }

  const anchors: Array<{ height: number; at: number }> = []
  for (const [id, t] of merged) {
    const logged = times.get(id)
    const height = num(t.height)
    if (logged && height > 0) anchors.push({ height, at: logged.at })
  }
  anchors.sort((a, b) => a.height - b.height)
  const timeline: typeof anchors = []
  for (const a of anchors) {
    const last = timeline[timeline.length - 1]
    if (!last || (a.height > last.height && a.at > last.at)) timeline.push(a)
  }

  if (timeline.length === 0) {
    const rows = buildPlActivity({ ...input, recentTxs: [...merged.values()] })
    for (const row of rows) {
      const logged = times.get(row.hash.toLowerCase())
      if (logged) row.date = ripple(Math.min(logged.at, input.nowMs))
    }
    return rows
      .map((row, idx) => ({ row, idx }))
      .sort((a, b) => (b.row.date ?? 0) - (a.row.date ?? 0) || a.idx - b.idx)
      .map(({ row }) => row)
  }

  const first = timeline[0]
  const last = timeline[timeline.length - 1]
  const interval =
    last.height > first.height && last.at > first.at
      ? (last.at - first.at) / (last.height - first.height)
      : PL_BLOCK_MS_ESTIMATE

  function timeAt(height: number): number {
    if (height <= first.height) return first.at + (height - first.height) * interval
    if (height >= last.height) return last.at + (height - last.height) * interval
    for (let i = 1; i < timeline.length; i++) {
      const a = timeline[i - 1]
      const b = timeline[i]
      if (height <= b.height) {
        return a.at + ((height - a.height) / (b.height - a.height)) * (b.at - a.at)
      }
    }
    return last.at
  }

  const rows = buildPlActivity({ ...input, recentTxs: [...merged.values()] })
  const order = new Map<PlActivityRow, number>()
  for (const row of rows) {
    const logged = times.get(row.hash.toLowerCase())
    let time: number | undefined
    if (logged) time = logged.at
    else if (row.height) time = timeAt(row.height)
    if (time !== undefined) {
      time = Math.min(time, input.nowMs)
      row.date = ripple(time)
      order.set(row, time)
    } else {
      order.set(row, 0)
    }
  }
  return rows
    .map((row, idx) => ({ row, idx }))
    .sort((a, b) => (order.get(b.row) ?? 0) - (order.get(a.row) ?? 0) || a.idx - b.idx)
    .map(({ row }) => row)
}
