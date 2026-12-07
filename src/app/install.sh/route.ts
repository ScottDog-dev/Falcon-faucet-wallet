// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
/**
 * https://falcon-fpl.com/install.sh: serves install-falcon-node.sh from the LATEST PUBLISHED release of
 * beartec-jpg/falcon-pl-releases (the same file that is listed in that release's SHA256SUMS).
 * Before a release is published it serves a stub that explains and exits non-zero, so
 * `curl … | bash` never runs anything half-built.
 *
 * This route is force-dynamic so Vercel cannot freeze the installer at build time
 * (a prerendered snapshot would keep serving an old release until the next deploy).
 * The GitHub Latest fetch is uncached; the response may still be cached at the CDN
 * for a few minutes (s-maxage=300).
 */
import { RELEASES_REPO } from '@/lib/pl-validators'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STUB = `#!/usr/bin/env bash
echo "Falcon PL node binaries are not published yet." >&2
echo "Follow https://falcon-fpl.com/validator for the release (public Falcon testnet)." >&2
exit 1
`

export async function GET() {
  const url = `https://github.com/${RELEASES_REPO}/releases/latest/download/install-falcon-node.sh`
  let text = STUB
  let source = 'stub'
  try {
    const r = await fetch(url, { redirect: 'follow', cache: 'no-store' })
    if (r.ok) {
      const t = await r.text()
      if (t.startsWith('#!/usr/bin/env bash') && t.includes('Falcon PL')) {
        text = t
        source = 'release'
      }
    }
  } catch {
    /* stub */
  }
  return new Response(text, {
    status: 200,
    headers: {
      'content-type': 'text/x-shellscript; charset=utf-8',
      'cache-control': 'public, s-maxage=300, stale-while-revalidate=600',
      'x-falcon-installer-source': source,
    },
  })
}
