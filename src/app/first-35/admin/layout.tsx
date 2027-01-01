// Copyright (c) 2025-2026 Scott Thomas Reynolds. All rights reserved. See LICENSE.
import { privatePageMeta } from '@/lib/seo'

export const metadata = privatePageMeta(
  '/first-35/admin',
  'First 35 admin',
  'Operator admin for First 35 applications.',
)

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
