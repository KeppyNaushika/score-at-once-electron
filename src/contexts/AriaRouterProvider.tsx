"use client"

import { RouterProvider } from "react-aria-components"

import { useNavigationGuardContext } from "@/contexts/NavigationGuardContext"

/**
 * react-aria の部品（`LinkButton`・`href` を持つメニュー項目など）が押されたとき、
 * ページを読み直さずに Next.js のルーターで移るようにする土台。
 *
 * これが無いと、react-aria のリンクは素の `<a href>` として動き、文書ごと読み直す
 * （TanStack Query のキャッシュも消える）。移る前に書きかけの確認を挟むため、
 * `router.push` ではなく `guardedNavigate` を渡す
 */
export function AriaRouterProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { guardedNavigate } = useNavigationGuardContext()
  return <RouterProvider navigate={guardedNavigate}>{children}</RouterProvider>
}
