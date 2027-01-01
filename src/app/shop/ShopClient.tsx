// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
'use client'

import ShopFront from '@/components/shop/ShopFront'
import { FALCON_THEME } from '@/components/shop/themes'
import type { ShopCatalogue } from '@/lib/shop/types'

export default function ShopClient({ initialCatalogue }: { initialCatalogue: ShopCatalogue }) {
  return <ShopFront theme={FALCON_THEME} initialCatalogue={initialCatalogue} />
}
