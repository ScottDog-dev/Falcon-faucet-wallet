// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { mockProducts } from '@/components/shop/mockCatalogue'
import { FALCON_THEME } from '@/components/shop/themes'
import { fetchCollectionProducts, getStorefrontConfig } from '@/lib/shop/storefront'
import type { ShopCatalogue } from '@/lib/shop/types'

/**
 * Same catalogue the shop client already loads, resolved on the server so the
 * first HTML response includes product names and prices. Falls back to the
 * bundled mock when Shopify is unset or unreachable.
 */
export async function loadShopCatalogue(): Promise<ShopCatalogue> {
  const collection = FALCON_THEME.collectionHandle
  const mock: ShopCatalogue = { source: 'mock', collection, products: mockProducts(FALCON_THEME.id) }
  const cfg = getStorefrontConfig()
  if (!cfg) return mock
  try {
    const products = await fetchCollectionProducts(cfg, collection)
    if (!products.length) return mock
    return { source: 'shopify', collection, products }
  } catch {
    return mock
  }
}
